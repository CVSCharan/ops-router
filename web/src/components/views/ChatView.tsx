import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bot,
  Check,
  Copy,
  Download,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  apiFetch,
  authHeaders,
  downloadWithAuth,
  type ChatSessionDetail,
  type ChatSessionSummary,
  type FreeModel,
  type ProfileEntry,
} from "@/lib/api";

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: string;
}

interface ChatViewProps {
  apiKey: string;
  profiles: Record<string, ProfileEntry>;
  freeModels: FreeModel[];
  onRefreshFree: () => Promise<void>;
  onAfterTurn: () => Promise<void>;
}

const STARTERS = [
  {
    title: "Architecture Review",
    model: "router/plan",
    prompt: "Review our gateway routing architecture and suggest 3 reliability improvements.",
  },
  {
    title: "Python Refactor",
    model: "router/coding",
    prompt: "Write a clean, typed Python helper with pytest unit tests for exponential backoff.",
  },
  {
    title: "Quick Utility ($0)",
    model: "router/free",
    prompt: "Explain the difference between git worktree and git clone in 4 bullet points.",
  },
  {
    title: "Auto-Route Check",
    model: "router/auto",
    prompt: "Generate a concise conventional commit message for adding a FinOps dashboard.",
  },
];

export function ChatView({
  apiKey,
  profiles,
  freeModels,
  onRefreshFree,
  onAfterTurn,
}: ChatViewProps) {
  const [model, setModel] = useState("router/auto");
  const [customModel, setCustomModel] = useState("");
  const [sessionId, setSessionId] = useState("web-ui-1");
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [loadingFree, setLoadingFree] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [chats, setChats] = useState<ChatSessionSummary[]>([]);
  const [maxSessions, setMaxSessions] = useState(25);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const activeModel = customModel.trim() || model;

  const loadChats = useCallback(async () => {
    if (!apiKey) return;
    try {
      const res = await apiFetch<{ max_sessions: number; chats: ChatSessionSummary[] }>(
        "/api/chats",
        apiKey,
      );
      setChats(res.chats || []);
      setMaxSessions(res.max_sessions || 25);
    } catch {
      // ignore if disconnected
    }
  }, [apiKey]);

  useEffect(() => {
    void loadChats();
  }, [loadChats]);

  async function selectChat(id: string) {
    if (!apiKey || streaming) return;
    try {
      const detail = await apiFetch<ChatSessionDetail>(`/api/chats/${encodeURIComponent(id)}`, apiKey);
      setSessionId(detail.id);
      setModel(detail.model || "router/auto");
      setCustomModel("");
      setMessages(
        (detail.messages || []).map((m) => ({
          id: String(m.id),
          role: m.role,
          content: m.content,
          meta: m.meta ?? undefined,
        })),
      );
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function persistTurn(
    targetSession: string,
    role: "user" | "assistant",
    content: string,
    chosenModel: string,
    meta?: string,
  ) {
    if (!apiKey || !content) return;
    try {
      await apiFetch(`/api/chats/${encodeURIComponent(targetSession)}/messages`, apiKey, {
        method: "POST",
        body: JSON.stringify({ role, content, meta, model: chosenModel }),
      });
    } catch {
      // non-fatal persistence failure
    }
  }

  async function sendMessage(overridePrompt?: string, overrideModel?: string) {
    const text = (overridePrompt ?? prompt).trim();
    if (!text || streaming) return;
    if (!apiKey) {
      toast.error("Connect your GATEWAY_API_KEY in the top bar first.");
      return;
    }

    const chosenModel = overrideModel ?? activeModel;
    if (overrideModel) setModel(overrideModel);
    if (!overridePrompt) setPrompt("");

    const userMsg: ChatMsg = { id: crypto.randomUUID(), role: "user", content: text };
    const assistantId = crypto.randomUUID();
    const historyPayload = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg, { id: assistantId, role: "assistant", content: "" }]);
    setStreaming(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const activeSession = sessionId.trim() || "web-ui-1";
    void persistTurn(activeSession, "user", text, chosenModel);

    try {
      const resp = await fetch("/v1/chat/completions", {
        method: "POST",
        headers: { ...authHeaders(apiKey), "X-Orp-Session-Id": activeSession },
        body: JSON.stringify({ model: chosenModel, messages: historyPayload, stream: true }),
        signal: ctrl.signal,
      });

      if (!resp.ok || !resp.body) {
        const errText = await resp.text();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: `Error ${resp.status}: ${errText}` } : m,
          ),
        );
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
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, content: acc } : m)),
              );
            }
            if (chunk.usage) {
              const u = chunk.usage;
              meta = `${chunk.model || chosenModel} · ${u.prompt_tokens || 0} in / ${u.completion_tokens || 0} out · $${Number(u.cost || 0).toFixed(5)}`;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, meta } : m)),
              );
            }
          } catch {
            // ignore partial SSE JSON
          }
        }
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
      }
      if (!acc) {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: "(empty response)" } : m)),
        );
      } else {
        await persistTurn(activeSession, "assistant", acc, chosenModel, meta || undefined);
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, meta: "Stopped by user" } : m)),
        );
      } else {
        toast.error(`Stream error: ${(err as Error).message}`);
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
      await loadChats();
      await onAfterTurn();
    }
  }

  async function handleRefreshFree() {
    setLoadingFree(true);
    try {
      await onRefreshFree();
      toast.success("Loaded $0 OpenRouter free models");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoadingFree(false);
    }
  }

  function copyReply(msg: ChatMsg) {
    navigator.clipboard.writeText(msg.content);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  return (
    <div className="flex h-[calc(100vh-8.5rem)] gap-3">
      <Card className="hidden w-60 shrink-0 flex-col p-2.5 lg:flex">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-xs font-semibold">Saved Chats</span>
          <Badge variant="outline" className="font-mono text-[10px]">
            {chats.length}/{maxSessions}
          </Badge>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="mb-2 w-full justify-start gap-1.5 text-xs"
          onClick={() => {
            setSessionId(`chat-${crypto.randomUUID().slice(0, 8)}`);
            setMessages([]);
            toast.info("Started new chat session");
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          New Chat
        </Button>
        <div className="flex-1 space-y-1 overflow-y-auto">
          {chats.length === 0 ? (
            <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">
              Send a message to save bounded chat history here.
            </p>
          ) : (
            chats.map((c) => (
              <div
                key={c.id}
                className={`group flex items-center gap-1 rounded-md px-1.5 py-1 ${
                  sessionId === c.id ? "bg-accent" : "hover:bg-accent/50"
                }`}
              >
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void selectChat(c.id)}
                  className="h-7 flex-1 justify-start gap-1.5 overflow-hidden px-1.5 text-left text-xs font-normal"
                >
                  <MessageSquare className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="truncate">{c.title}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 opacity-70 hover:opacity-100"
                  aria-label={`Export ${c.title}`}
                  onClick={async () => {
                    try {
                      await downloadWithAuth(
                        `/api/chats/${encodeURIComponent(c.id)}/export?format=md`,
                        apiKey,
                        `${c.id}.md`,
                      );
                      toast.success("Exported chat as Markdown");
                    } catch (err) {
                      toast.error((err as Error).message);
                    }
                  }}
                >
                  <Download className="h-3 w-3" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 opacity-70 hover:text-destructive hover:opacity-100"
                  aria-label={`Delete ${c.title}`}
                  onClick={async () => {
                    try {
                      await apiFetch(`/api/chats/${encodeURIComponent(c.id)}`, apiKey, {
                        method: "DELETE",
                      });
                      if (sessionId === c.id) setMessages([]);
                      await loadChats();
                      toast.success("Deleted chat");
                    } catch (err) {
                      toast.error((err as Error).message);
                    }
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))
          )}
        </div>
      </Card>

      <div className="flex flex-1 flex-col gap-3 min-w-0">
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <Select value={model} onValueChange={setModel}>
          <SelectTrigger className="w-60">
            <SelectValue placeholder="Select routing profile" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Virtual Routing Profiles</SelectLabel>
              {Object.keys(profiles).length > 0 ? (
                Object.entries(profiles).map(([name, cfg]) => (
                  <SelectItem key={name} value={name}>
                    {name} ({cfg.model})
                  </SelectItem>
                ))
              ) : (
                <>
                  <SelectItem value="router/auto">router/auto (Heuristic)</SelectItem>
                  <SelectItem value="router/fast">router/fast (Utility)</SelectItem>
                  <SelectItem value="router/plan">router/plan (Architect)</SelectItem>
                  <SelectItem value="router/coding">router/coding (Code Edit)</SelectItem>
                  <SelectItem value="router/reasoning">router/reasoning (Deep Debug)</SelectItem>
                  <SelectItem value="router/free">router/free ($0 Free Tier)</SelectItem>
                </>
              )}
            </SelectGroup>
            {freeModels.length > 0 && (
              <SelectGroup>
                <SelectLabel>Free Models ($0 Chat Only)</SelectLabel>
                {freeModels.map((fm) => (
                  <SelectItem key={fm.id} value={fm.id}>
                    {fm.id} ({Math.round((fm.context_length || 0) / 1000)}k)
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>

        <Button variant="outline" size="sm" onClick={handleRefreshFree} disabled={loadingFree}>
          {loadingFree ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          Load Free Models
        </Button>

        <Input
          value={customModel}
          onChange={(e) => setCustomModel(e.target.value)}
          placeholder="Optional override (e.g. anthropic/claude-sonnet-4)"
          className="h-9 flex-1 min-w-50 text-xs"
        />

        <Input
          value={sessionId}
          onChange={(e) => setSessionId(e.target.value)}
          placeholder="Session ID"
          className="h-9 w-32 font-mono text-xs"
        />

        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setSessionId(`chat-${crypto.randomUUID().slice(0, 8)}`);
            setMessages([]);
            toast.info("Started new chat session");
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          New Chat
        </Button>
      </Card>

      <Card ref={scrollRef} className="flex-1 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-6 py-8 text-center">
            <div className="space-y-2 max-w-md">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-muted">
                <Bot className="h-5 w-5 text-foreground" />
              </div>
              <h2 className="text-base font-semibold tracking-tight">ORP Gateway Playground</h2>
              <p className="text-xs text-muted-foreground">
                Test virtual routing profiles, prompt caching, and $0 free chat models under your
                local $15/month FinOps guardrail.
              </p>
            </div>
            <div className="grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
              {STARTERS.map((s) => (
                <Button
                  key={s.title}
                  variant="outline"
                  onClick={() => sendMessage(s.prompt, s.model)}
                  className="h-auto flex-col items-start gap-1.5 whitespace-normal bg-background/60 p-3 text-left"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-medium">{s.title}</span>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {s.model}
                    </Badge>
                  </div>
                  <span className="line-clamp-2 text-xs font-normal text-muted-foreground">
                    {s.prompt}
                  </span>
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {m.role === "assistant" && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm ${
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-muted/40 text-foreground"
                  }`}
                >
                  {m.role === "user" ? (
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  ) : (
                    <div className="prose-chat">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {m.content || "..."}
                      </ReactMarkdown>
                    </div>
                  )}
                  {(m.meta || m.role === "assistant") && (
                    <div className="mt-2 flex items-center justify-between gap-3 border-t border-border/50 pt-1.5 text-[11px] text-muted-foreground">
                      <span className="font-mono">{m.meta || activeModel}</span>
                      {m.role === "assistant" && m.content && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => copyReply(m)}
                          className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          {copiedId === m.id ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          Copy
                        </Button>
                      )}
                    </div>
                  )}
                </div>
                {m.role === "user" && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-secondary">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-3">
        <div className="flex items-end gap-2">
          <Textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Ask anything... (Enter to send, Shift+Enter for newline)"
            className="min-h-13 resize-none text-sm"
          />
          {streaming ? (
            <Button variant="destructive" onClick={() => abortRef.current?.abort()}>
              <Square className="h-4 w-4" />
              Stop
            </Button>
          ) : (
            <Button onClick={() => sendMessage()} disabled={!prompt.trim()}>
              <Send className="h-4 w-4" />
              Send
            </Button>
          )}
        </div>
      </Card>
      </div>
    </div>
  );
}
