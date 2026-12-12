import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import {
  apiFetch,
  authHeaders,
  type AppNotification,
  type ChatMsg,
  type RunningJob,
  type TabId,
} from "@/lib/api";

export function useParallelTasks(onRefreshAll: () => Promise<void>) {
  const [chatBuffers, setChatBuffers] = useState<Record<string, ChatMsg[]>>({});
  const [streamingSessions, setStreamingSessions] = useState<Record<string, boolean>>({});
  const [runningJobs, setRunningJobs] = useState<RunningJob[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const controllersRef = useRef<Record<string, AbortController>>({});

  const pushNotification = useCallback(
    (entry: Omit<AppNotification, "id" | "timestamp" | "read">) => {
      const item: AppNotification = {
        ...entry,
        id: crypto.randomUUID(),
        timestamp: new Date().toLocaleTimeString(),
        read: false,
      };
      setNotifications((prev) => [item, ...prev].slice(0, 40));
    },
    [],
  );

  const setSessionMessages = useCallback((sessionId: string, msgs: ChatMsg[]) => {
    setChatBuffers((prev) => ({ ...prev, [sessionId]: msgs }));
  }, []);

  const abortChatStream = useCallback((sessionId: string) => {
    controllersRef.current[sessionId]?.abort();
  }, []);

  const startParallelChatStream = useCallback(
    async ({
      sessionId,
      model,
      taskId,
      folderId,
      workspaceName,
      runner = "direct",
      prompt,
      images,
      apiKey,
      onDone,
    }: {
      sessionId: string;
      model: string;
      taskId?: string;
      folderId?: string;
      workspaceName?: string;
      runner?: "direct" | "hermes";
      prompt: string;
      images?: Array<{ name: string; dataUrl: string }>;
      apiKey: string;
      onDone?: () => Promise<void>;
    }) => {
      const userMsg: ChatMsg = {
        id: crypto.randomUUID(),
        role: "user",
        content: prompt,
        images: images && images.length > 0 ? images : undefined,
      };
      const assistantId = crypto.randomUUID();
      const jobId = `chat-${sessionId}-${Date.now()}`;

      type ApiContent =
        | string
        | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
      let historyPayload: Array<{ role: string; content: ApiContent }> = [];
      setChatBuffers((prev) => {
        const existing = prev[sessionId] ?? [];
        historyPayload = [...existing, userMsg].map((m) => {
          if (m.role === "user" && m.images && m.images.length > 0) {
            return {
              role: m.role,
              content: [
                { type: "text" as const, text: m.content },
                ...m.images.map((img) => ({
                  type: "image_url" as const,
                  image_url: { url: img.dataUrl },
                })),
              ],
            };
          }
          return { role: m.role, content: m.content };
        });
        return {
          ...prev,
          [sessionId]: [...existing, userMsg, { id: assistantId, role: "assistant", content: "" }],
        };
      });

      const ctrl = new AbortController();
      controllersRef.current[sessionId] = ctrl;
      setStreamingSessions((prev) => ({ ...prev, [sessionId]: true }));
      setRunningJobs((prev) => [
        ...prev,
        {
          id: jobId,
          label: `${runner === "hermes" ? "Hermes" : "Chat"} (${sessionId}) · ${model}`,
          kind: "chat",
          targetTab: "chat",
          sessionId,
          startedAt: new Date().toLocaleTimeString(),
        },
      ]);

      const persistedText =
        images && images.length > 0
          ? `${images.map((i) => `[Image: ${i.name}]`).join(" ")}\n${prompt}`
          : prompt;

      try {
        if (runner !== "hermes") {
          await apiFetch(`/api/chats/${encodeURIComponent(sessionId)}/messages`, apiKey, {
            method: "POST",
            body: JSON.stringify({ role: "user", content: persistedText, model }),
          }).catch(() => {});
        }

        const headers: Record<string, string> = {
          ...authHeaders(apiKey),
          "X-Orp-Session-Id": sessionId,
          "X-Orp-Mode": runner === "hermes" ? "hermes-agent" : "web-chat",
        };
        if (taskId && taskId !== "none") {
          headers["X-Orp-Task-Id"] = taskId;
        }
        if (workspaceName) {
          headers["X-Orp-Repo"] = workspaceName;
        }

        const resp =
          runner === "hermes"
            ? await fetch("/api/hermes/run", {
                method: "POST",
                headers: { ...headers, "Content-Type": "application/json" },
                body: JSON.stringify({
                  prompt,
                  model,
                  session_id: sessionId,
                  task_id: taskId,
                  folder: folderId,
                }),
                signal: ctrl.signal,
              })
            : await fetch("/v1/chat/completions", {
                method: "POST",
                headers,
                body: JSON.stringify({ model, messages: historyPayload, stream: true }),
                signal: ctrl.signal,
              });

        if (!resp.ok || !resp.body) {
          const errText = await resp.text();
          setChatBuffers((prev) => ({
            ...prev,
            [sessionId]: (prev[sessionId] ?? []).map((m) =>
              m.id === assistantId ? { ...m, content: `Error ${resp.status}: ${errText}` } : m,
            ),
          }));
          pushNotification({
            title: `Chat failed (${sessionId})`,
            detail: `HTTP ${resp.status}`,
            status: "error",
            targetTab: "chat",
            sessionId,
          });
          toast.error(`Chat ${sessionId} failed (HTTP ${resp.status})`);
          return;
        }

        const reader = resp.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let acc = "";
        let meta = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (payload === "[DONE]") continue;
            try {
              const chunk = JSON.parse(payload);
              const delta = chunk.choices?.[0]?.delta?.content;
              if (delta) {
                acc += delta;
                setChatBuffers((prev) => ({
                  ...prev,
                  [sessionId]: (prev[sessionId] ?? []).map((m) =>
                    m.id === assistantId ? { ...m, content: acc } : m,
                  ),
                }));
              }
              if (chunk.usage) {
                const u = chunk.usage;
                const cost = Number(u.cost ?? u.total_cost ?? 0);
                meta = `${chunk.model || model} · ${u.prompt_tokens || 0} in / ${u.completion_tokens || 0} out · $${cost.toFixed(5)}`;
                setChatBuffers((prev) => ({
                  ...prev,
                  [sessionId]: (prev[sessionId] ?? []).map((m) =>
                    m.id === assistantId ? { ...m, meta } : m,
                  ),
                }));
              }
            } catch {
              // ignore partial SSE JSON
            }
          }
        }

        const finalContent = acc || "(empty response)";
        if (!acc) {
          setChatBuffers((prev) => ({
            ...prev,
            [sessionId]: (prev[sessionId] ?? []).map((m) =>
              m.id === assistantId ? { ...m, content: finalContent } : m,
            ),
          }));
        } else {
          await apiFetch(`/api/chats/${encodeURIComponent(sessionId)}/messages`, apiKey, {
            method: "POST",
            body: JSON.stringify({
              role: "assistant",
              content: finalContent,
              meta: meta || undefined,
              model,
            }),
          }).catch(() => {});
        }

        pushNotification({
          title: `Chat completed (${sessionId})`,
          detail: meta || model,
          status: "success",
          targetTab: "chat",
          sessionId,
        });
        toast.success(`Chat "${sessionId}" completed`);
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          setChatBuffers((prev) => ({
            ...prev,
            [sessionId]: (prev[sessionId] ?? []).map((m) =>
              m.id === assistantId ? { ...m, meta: "Stopped by user" } : m,
            ),
          }));
        } else {
          const msg = (err as Error).message;
          pushNotification({
            title: `Chat error (${sessionId})`,
            detail: msg,
            status: "error",
            targetTab: "chat",
            sessionId,
          });
          toast.error(`Stream error (${sessionId}): ${msg}`);
        }
      } finally {
        delete controllersRef.current[sessionId];
        setStreamingSessions((prev) => ({ ...prev, [sessionId]: false }));
        setRunningJobs((prev) => prev.filter((j) => j.id !== jobId));
        if (onDone) await onDone();
        await onRefreshAll();
      }
    },
    [onRefreshAll, pushNotification],
  );

  const runTrackedJob = useCallback(
    async <T,>({
      label,
      kind,
      targetTab,
      fn,
    }: {
      label: string;
      kind: "check" | "sync";
      targetTab: TabId;
      fn: () => Promise<{ ok: boolean; detail: string; data?: T }>;
    }): Promise<T | undefined> => {
      const jobId = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setRunningJobs((prev) => [
        ...prev,
        { id: jobId, label, kind, targetTab, startedAt: new Date().toLocaleTimeString() },
      ]);
      try {
        const res = await fn();
        pushNotification({
          title: res.ok ? `${label} passed` : `${label} failed`,
          detail: res.detail,
          status: res.ok ? "success" : "error",
          targetTab,
        });
        if (res.ok) toast.success(`${label}: ${res.detail}`);
        else toast.error(`${label}: ${res.detail}`);
        return res.data;
      } catch (err) {
        const msg = (err as Error).message;
        pushNotification({
          title: `${label} error`,
          detail: msg,
          status: "error",
          targetTab,
        });
        toast.error(`${label}: ${msg}`);
        return undefined;
      } finally {
        setRunningJobs((prev) => prev.filter((j) => j.id !== jobId));
        await onRefreshAll();
      }
    },
    [onRefreshAll, pushNotification],
  );

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  return {
    chatBuffers,
    streamingSessions,
    runningJobs,
    notifications,
    setSessionMessages,
    startParallelChatStream,
    abortChatStream,
    runTrackedJob,
    markAllRead,
    clearNotifications,
  };
}
