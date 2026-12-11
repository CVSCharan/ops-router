import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bot,
  Check,
  Copy,
  Download,
  FileCode2,
  GitBranch,
  GitCompare,
  GitPullRequest,
  ImagePlus,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { OrpLogo } from "@/components/OrpLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { WorkspacesView } from "@/components/views/WorkspacesView";
import {
  apiFetch,
  downloadWithAuth,
  type ChatMsg,
  type ChatSessionDetail,
  type ChatSessionSummary,
  type FreeModel,
  type MasterBrainResponse,
  type ProfileEntry,
  type TabId,
  type WorktreeItem,
} from "@/lib/api";

interface ChatViewProps {
  apiKey: string;
  profiles: Record<string, ProfileEntry>;
  freeModels: FreeModel[];
  masterBrain: MasterBrainResponse | null;
  worktrees: WorktreeItem[];
  selectedModel?: string;
  onSelectedModelChange?: (model: string) => void;
  sessionId: string;
  onSessionIdChange: (id: string) => void;
  chatBuffers: Record<string, ChatMsg[]>;
  streamingSessions: Record<string, boolean>;
  onSetMessages: (sessionId: string, msgs: ChatMsg[]) => void;
  onStartStream: (opts: {
    sessionId: string;
    model: string;
    taskId?: string;
    prompt: string;
    images?: Array<{ name: string; dataUrl: string }>;
    apiKey: string;
    onDone?: () => Promise<void>;
  }) => Promise<void>;
  onAbortStream: (sessionId: string) => void;
  onRefreshFree: () => Promise<void>;
  onAfterTurn: () => Promise<void>;
  onRunTrackedJob?: <T>(opts: {
    label: string;
    kind: "check" | "sync";
    targetTab: TabId;
    fn: () => Promise<{ ok: boolean; detail: string; data?: T }>;
  }) => Promise<T | undefined>;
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

const PROFILE_LABELS: Record<string, string> = {
  "router/auto": "Auto Smart Router",
  "router/coding": "Coding Agent",
  "router/plan": "Architect & Plan",
  "router/reasoning": "Deep Reasoning",
  "router/fast": "Fast Utility ($0)",
  "router/autocomplete": "Autocomplete FIM",
  "router/free": "Free Tier ($0)",
};

export function ChatView({
  apiKey,
  profiles,
  freeModels,
  masterBrain,
  worktrees,
  selectedModel,
  onSelectedModelChange,
  sessionId,
  onSessionIdChange,
  chatBuffers,
  streamingSessions,
  onSetMessages,
  onStartStream,
  onAbortStream,
  onRefreshFree,
  onAfterTurn,
  onRunTrackedJob,
}: ChatViewProps) {
  const [localModel, setLocalModel] = useState("router/auto");
  const model = selectedModel ?? localModel;
  const setModel = (next: string) => {
    setLocalModel(next);
    if (onSelectedModelChange) onSelectedModelChange(next);
  };
  const [customModel, setCustomModel] = useState("");
  const [taskId, setTaskId] = useState("none");
  const [prompt, setPrompt] = useState("");
  const [loadingFree, setLoadingFree] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [chats, setChats] = useState<ChatSessionSummary[]>([]);
  const [maxSessions, setMaxSessions] = useState(25);
  const [attachedCtx, setAttachedCtx] = useState<
    Array<{ id: string; kind: string; label: string; content: string }>
  >([]);
  const [attachedImages, setAttachedImages] = useState<
    Array<{ id: string; name: string; dataUrl: string }>
  >([]);
  const [dragOver, setDragOver] = useState(false);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [wtOpen, setWtOpen] = useState(false);
  const [fileQuery, setFileQuery] = useState("");
  const [repoFiles, setRepoFiles] = useState<string[]>([]);
  const [loadingCtx, setLoadingCtx] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileUploadRef = useRef<HTMLInputElement | null>(null);
  const imageUploadRef = useRef<HTMLInputElement | null>(null);

  const activeModel = customModel.trim() || model;
  const messages = chatBuffers[sessionId] ?? [];
  const streaming = Boolean(streamingSessions[sessionId]);

  const codeTop = masterBrain?.categories?.code?.top ?? [];
  const seenIds = new Set(codeTop.map((m) => m.id));
  const chatTop = (masterBrain?.categories?.chat?.top ?? []).filter((m) => {
    if (seenIds.has(m.id)) return false;
    seenIds.add(m.id);
    return true;
  });
  const imageTop = (masterBrain?.categories?.image?.top ?? []).filter((m) => {
    if (seenIds.has(m.id)) return false;
    seenIds.add(m.id);
    return true;
  });
  const audioTop = (masterBrain?.categories?.audio?.top ?? []).filter((m) => {
    if (seenIds.has(m.id)) return false;
    seenIds.add(m.id);
    return true;
  });
  const mergedFree: Array<{ id: string; name?: string; context_length?: number }> = [];
  const freeSeen = new Set<string>();
  for (const m of masterBrain?.categories?.free?.top ?? []) {
    if (!freeSeen.has(m.id)) {
      freeSeen.add(m.id);
      mergedFree.push({ id: m.id, name: m.name, context_length: m.context_length });
    }
  }
  for (const fm of freeModels) {
    if (!freeSeen.has(fm.id)) {
      freeSeen.add(fm.id);
      mergedFree.push(fm);
    }
  }

  const allBrainModels = Object.values(masterBrain?.categories ?? {}).flatMap((c) => c.catalog);
  const selectedProfileCfg = profiles[activeModel];
  const lookupSlug = selectedProfileCfg?.model || activeModel;
  const activeMeta = allBrainModels.find((m) => m.id === lookupSlug);
  const slugLower = lookupSlug.toLowerCase();
  const supportsVision = activeMeta?.input_modalities
    ? activeMeta.input_modalities.includes("image")
    : ["vision", "claude", "gpt-4o", "gpt-5", "gemini"].some((k) => slugLower.includes(k));
  const supportsTools = Boolean(activeMeta?.supported_parameters?.includes("tools"));
  const supportsReasoning = Boolean(
    activeMeta?.supported_parameters?.includes("reasoning") || activeMeta?.level === "reasoning",
  );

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
    let active = true;
    void (async () => {
      if (active) await loadChats();
    })();
    return () => {
      active = false;
    };
  }, [loadChats]);

  async function selectChat(id: string) {
    onSessionIdChange(id);
    if (!apiKey || streamingSessions[id] || chatBuffers[id]?.length) return;
    try {
      const detail = await apiFetch<ChatSessionDetail>(`/api/chats/${encodeURIComponent(id)}`, apiKey);
      setModel(detail.model || "router/auto");
      setCustomModel("");
      onSetMessages(
        id,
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

  async function handleLocalFiles(files: FileList | File[]) {
    for (const file of Array.from(files)) {
      if (file.type.startsWith("image/")) {
        if (!supportsVision) {
          toast.error("Selected model is text-only. Switch to a Vision model to attach images.");
          continue;
        }
        if (file.size > 1_400_000) {
          toast.error(`${file.name} exceeds 1.4 MB limit.`);
          continue;
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
          reader.readAsDataURL(file);
        });
        setAttachedImages((prev) => [
          ...prev.slice(-3),
          { id: crypto.randomUUID(), name: file.name || "pasted-image.png", dataUrl },
        ]);
        toast.success(`Attached image ${file.name || "from clipboard"}`);
        continue;
      }
      if (file.size > 65_536) {
        toast.error(`${file.name} exceeds 64 KB text upload limit.`);
        continue;
      }
      const text = await file.text();
      setAttachedCtx((prev) => [
        ...prev.filter((item) => item.label !== `upload:${file.name}`),
        { id: crypto.randomUUID(), kind: "upload", label: `upload:${file.name}`, content: text },
      ]);
      toast.success(`Attached ${file.name}`);
    }
  }

  async function sendMessage(overridePrompt?: string, overrideModel?: string) {
    const text = (overridePrompt ?? prompt).trim();
    if ((!text && attachedImages.length === 0) || streaming) return;
    if (!apiKey) {
      toast.error("Connect your GATEWAY_API_KEY in the top bar first.");
      return;
    }

    const chosenModel = overrideModel ?? activeModel;
    if (overrideModel) setModel(overrideModel);
    if (!overridePrompt) setPrompt("");

    const ctxBlock =
      attachedCtx.length > 0 && !overridePrompt
        ? `${attachedCtx
            .map((c) => `### Context: ${c.label}\n\`\`\`\n${c.content}\n\`\`\``)
            .join("\n\n")}\n\n${text || "Analyze the attached context."}`
        : text || "Analyze the attached image(s).";
    const imgsToSend = !overridePrompt ? attachedImages.map(({ name, dataUrl }) => ({ name, dataUrl })) : [];
    if (!overridePrompt && attachedCtx.length > 0) setAttachedCtx([]);
    if (!overridePrompt && attachedImages.length > 0) setAttachedImages([]);

    const activeSession = sessionId.trim() || "web-ui-1";
    await onStartStream({
      sessionId: activeSession,
      model: chosenModel,
      taskId: taskId !== "none" ? taskId : undefined,
      prompt: ctxBlock,
      images: imgsToSend,
      apiKey,
      onDone: async () => {
        await loadChats();
        await onAfterTurn();
      },
    });
  }

  function regenerateLast() {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser || streaming) return;
    void sendMessage(lastUser.content);
  }

  async function handleRefreshFree() {
    setLoadingFree(true);
    try {
      await onRefreshFree();
      toast.success("Synced Code, Chat, Image, Audio & $0 Free models");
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

  async function attachContext(kind: "file" | "diff" | "github", path?: string) {
    if (!apiKey) {
      toast.error("Connect your GATEWAY_API_KEY first.");
      return;
    }
    setLoadingCtx(true);
    try {
      const qs = new URLSearchParams({ kind });
      if (path) qs.set("path", path);
      if (taskId !== "none") qs.set("task", taskId);
      const res = await apiFetch<{ kind: string; label: string; content: string }>(
        `/api/context/snippet?${qs.toString()}`,
        apiKey,
      );
      setAttachedCtx((prev) => [
        ...prev.filter((item) => item.label !== res.label),
        { id: crypto.randomUUID(), ...res },
      ]);
      toast.success(`Attached ${res.label}`);
      setFilePickerOpen(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoadingCtx(false);
    }
  }

  async function openFilePicker(query = "") {
    if (!apiKey) {
      toast.error("Connect your GATEWAY_API_KEY first.");
      return;
    }
    setFilePickerOpen(true);
    setLoadingCtx(true);
    try {
      const qs = new URLSearchParams({ q: query, limit: "40" });
      if (taskId !== "none") qs.set("task", taskId);
      const res = await apiFetch<{ files: string[] }>(`/api/context/files?${qs.toString()}`, apiKey);
      setRepoFiles(res.files || []);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoadingCtx(false);
    }
  }

  return (
    <div className="flex flex-1 min-h-0 gap-3">
      <Card className="hidden w-60 shrink-0 flex-col p-2.5 lg:flex min-h-0">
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
            onSessionIdChange(`chat-${crypto.randomUUID().slice(0, 8)}`);
            toast.info("Started new parallel chat session");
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
                  {streamingSessions[c.id] ? (
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin text-amber-500" />
                  ) : (
                    <MessageSquare className="h-3 w-3 shrink-0 text-muted-foreground" />
                  )}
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
                      if (sessionId === c.id) onSetMessages(c.id, []);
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

      <div className="flex flex-1 flex-col gap-3 min-w-0 min-h-0">
      <Card className="flex shrink-0 flex-wrap items-center gap-2 p-2.5 sm:p-3">
        <Select value={model} onValueChange={setModel}>
          <SelectTrigger className="w-full sm:w-64">
            <SelectValue placeholder="Select routing profile or model" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Smart Routing Profiles</SelectLabel>
              {Object.keys(profiles).length > 0 ? (
                Object.entries(profiles).map(([name]) => (
                  <SelectItem key={name} value={name}>
                    {PROFILE_LABELS[name] || name} ({name})
                  </SelectItem>
                ))
              ) : (
                <>
                  <SelectItem value="router/auto">Auto Smart Router (router/auto)</SelectItem>
                  <SelectItem value="router/coding">Coding Agent (router/coding)</SelectItem>
                  <SelectItem value="router/plan">Architect &amp; Plan (router/plan)</SelectItem>
                  <SelectItem value="router/reasoning">Deep Reasoning (router/reasoning)</SelectItem>
                  <SelectItem value="router/fast">Fast Utility ($0) (router/fast)</SelectItem>
                  <SelectItem value="router/free">Free Tier ($0) (router/free)</SelectItem>
                </>
              )}
            </SelectGroup>
            {codeTop.length > 0 && (
              <>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel>Code &amp; Engineering (Top Picks)</SelectLabel>
                  {codeTop.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </>
            )}
            {chatTop.length > 0 && (
              <>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel>General Chat &amp; Writing</SelectLabel>
                  {chatTop.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </>
            )}
            {imageTop.length > 0 && (
              <>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel>Image Generation</SelectLabel>
                  {imageTop.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </>
            )}
            {audioTop.length > 0 && (
              <>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel>Audio &amp; Speech</SelectLabel>
                  {audioTop.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </>
            )}
            {mergedFree.length > 0 && (
              <>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel>Free Models ($0 Chat Only)</SelectLabel>
                  {mergedFree.map((fm) => (
                    <SelectItem key={fm.id} value={fm.id}>
                      {fm.name || fm.id} ({Math.round((fm.context_length || 0) / 1000)}k)
                    </SelectItem>
                  ))}
                </SelectGroup>
              </>
            )}
          </SelectContent>
        </Select>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="sm" onClick={handleRefreshFree} disabled={loadingFree}>
              {loadingFree ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {loadingFree ? "Syncing..." : "Sync Models"}
            </Button>
          </TooltipTrigger>
          <TooltipContent>Fetch live OpenRouter models and update USD/INR pricing</TooltipContent>
        </Tooltip>

        <Input
          value={customModel}
          onChange={(e) => setCustomModel(e.target.value)}
          placeholder="Custom model ID (optional)"
          aria-label="Custom OpenRouter model ID"
          className="h-9 flex-1 min-w-44 text-xs"
        />

        <Tooltip>
          <TooltipTrigger asChild>
            <Input
              value={sessionId}
              onChange={(e) => onSessionIdChange(e.target.value)}
              placeholder="Session ID"
              aria-label="Chat session ID"
              className="h-9 w-28 font-mono text-xs"
            />
          </TooltipTrigger>
          <TooltipContent>Isolates Loop Guard &amp; chat history per thread</TooltipContent>
        </Tooltip>

        <Select value={taskId} onValueChange={setTaskId}>
          <SelectTrigger className="w-full sm:w-40" aria-label="Bind chat to git worktree">
            <SelectValue placeholder="Worktree" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Main Repo</SelectItem>
            {worktrees.map((w) => (
              <SelectItem key={w.task} value={w.task}>
                Worktree: {w.task}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setWtOpen(true)}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Worktrees
            </Button>
          </TooltipTrigger>
          <TooltipContent>Manage isolated .worktrees/&lt;task&gt; branches &amp; pytest merges</TooltipContent>
        </Tooltip>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            onSessionIdChange(`chat-${crypto.randomUUID().slice(0, 8)}`);
            toast.info("Started new parallel chat session");
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          New Chat
        </Button>
      </Card>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card/60 px-3 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-foreground">
            {activeMeta?.name || PROFILE_LABELS[activeModel] || activeModel}
          </span>
          <Badge variant="outline" className="font-mono text-[10px]">
            {lookupSlug}
          </Badge>
          {activeMeta && (
            <>
              <Badge variant="secondary" className="font-mono text-[10px]">
                {activeMeta.level}
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px]">
                {Math.round(activeMeta.context_length / 1000)}k ctx
              </Badge>
            </>
          )}
          <Badge variant={supportsVision ? "success" : "outline"} className="font-mono text-[10px]">
            {supportsVision ? "Vision" : "Text-only"}
          </Badge>
          {supportsTools && (
            <Badge variant="outline" className="font-mono text-[10px]">
              Tools
            </Badge>
          )}
          {supportsReasoning && (
            <Badge variant="outline" className="font-mono text-[10px]">
              Reasoning
            </Badge>
          )}
        </div>
        <div className="font-mono text-muted-foreground">
          {activeMeta ? (
            activeMeta.is_free || (activeMeta.prompt_usd_1m === 0 && activeMeta.completion_usd_1m === 0) ? (
              <span className="text-emerald-500 font-medium">Free ($0 / ₹0 per 1M tokens)</span>
            ) : (
              <span>
                In: ${activeMeta.prompt_usd_1m.toFixed(2)} (₹{activeMeta.prompt_inr_1m.toFixed(1)}) · Out: ${activeMeta.completion_usd_1m.toFixed(2)} (₹{activeMeta.completion_inr_1m.toFixed(1)}) / 1M tokens
              </span>
            )
          ) : (
            <span>Click Sync All Models to load live per-token USD/INR pricing</span>
          )}
        </div>
      </div>

      <Card ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-6 py-8 text-center">
            <div className="space-y-2 max-w-md">
              <OrpLogo className="mx-auto h-11 w-11" />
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
                    <div className="space-y-2">
                      {m.images && m.images.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {m.images.map((img, i) => (
                            <img
                              key={`${m.id}-img-${i}`}
                              src={img.dataUrl}
                              alt={img.name}
                              className="max-h-36 rounded-md border border-border/40 object-cover"
                            />
                          ))}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    </div>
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
                        <div className="flex items-center gap-1">
                          {m.id === messages[messages.length - 1]?.id && !streaming && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={regenerateLast}
                              className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Retry
                            </Button>
                          )}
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
                        </div>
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

      <Card
        className={`shrink-0 p-2.5 sm:p-3 space-y-2 transition-colors ${
          dragOver ? "border-emerald-500 ring-1 ring-emerald-500/40" : ""
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.length) {
            void handleLocalFiles(e.dataTransfer.files);
          }
        }}
      >
        <Input
          ref={fileUploadRef}
          type="file"
          accept=".txt,.md,.py,.ts,.tsx,.js,.jsx,.json,.yaml,.yml,.csv,.log,.sql,.toml"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void handleLocalFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <Input
          ref={imageUploadRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void handleLocalFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileUploadRef.current?.click()}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <Paperclip className="h-3 w-3" />
                Upload File
              </Button>
            </TooltipTrigger>
            <TooltipContent>Upload text, code, JSON, CSV, or logs (max 64 KB)</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  variant={supportsVision ? "outline" : "ghost"}
                  size="sm"
                  disabled={!supportsVision}
                  onClick={() => imageUploadRef.current?.click()}
                  className={`h-7 gap-1 px-2 text-[11px] ${
                    supportsVision ? "border-emerald-500/40 text-emerald-500 hover:text-emerald-400" : "opacity-60"
                  }`}
                >
                  <ImagePlus className="h-3 w-3" />
                  Upload Image
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {supportsVision
                ? "Upload or paste PNG/JPG/WEBP/GIF (max 1.4 MB) for this vision model"
                : "Selected model is text-only — switch to a Vision model to upload images"}
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={!apiKey || loadingCtx}
                onClick={() => void openFilePicker(fileQuery)}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <FileCode2 className="h-3 w-3" />
                @File
              </Button>
            </TooltipTrigger>
            <TooltipContent>Attach a git-tracked file (blocks .env/secrets, max 16 KB)</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={!apiKey || loadingCtx}
                onClick={() => void attachContext("diff")}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <GitCompare className="h-3 w-3" />
                @Git Diff
              </Button>
            </TooltipTrigger>
            <TooltipContent>Attach uncommitted git diff from active repo or worktree</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={!apiKey || loadingCtx}
                onClick={() => void attachContext("github")}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <GitPullRequest className="h-3 w-3" />
                @GitHub
              </Button>
            </TooltipTrigger>
            <TooltipContent>Attach open GitHub PRs and issues via gh CLI</TooltipContent>
          </Tooltip>
          {attachedCtx.map((c) => (
            <Badge key={c.id} variant="secondary" className="gap-1 font-mono text-[10px]">
              {c.label}
              <Button
                variant="ghost"
                size="sm"
                className="h-3.5 w-3.5 p-0"
                aria-label={`Remove ${c.label}`}
                onClick={() => setAttachedCtx((prev) => prev.filter((x) => x.id !== c.id))}
              >
                <X className="h-2.5 w-2.5" />
              </Button>
            </Badge>
          ))}
        </div>
        {attachedImages.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {attachedImages.map((img) => (
              <div
                key={img.id}
                className="relative flex items-center gap-2 rounded-md border border-border bg-muted/40 p-1 pr-2"
              >
                <img src={img.dataUrl} alt={img.name} className="h-9 w-9 rounded object-cover" />
                <span className="max-w-28 truncate font-mono text-[10px]">{img.name}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-4 w-4 p-0"
                  aria-label={`Remove ${img.name}`}
                  onClick={() => setAttachedImages((prev) => prev.filter((x) => x.id !== img.id))}
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <Textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onPaste={(e) => {
              const items = Array.from(e.clipboardData?.files ?? []);
              if (items.length > 0) {
                e.preventDefault();
                void handleLocalFiles(items);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Ask anything... (Enter to send, Shift+Enter for newline, drop files or paste images)"
            className="min-h-13 resize-none text-sm"
          />
          {streaming ? (
            <Button variant="destructive" onClick={() => onAbortStream(sessionId)}>
              <Square className="h-4 w-4" />
              Stop
            </Button>
          ) : (
            <Button
              onClick={() => sendMessage()}
              disabled={!prompt.trim() && attachedImages.length === 0}
            >
              <Send className="h-4 w-4" />
              Send
            </Button>
          )}
        </div>
      </Card>
      </div>

      <Dialog open={filePickerOpen} onOpenChange={setFilePickerOpen}>
        <DialogContent aria-label="Attach workspace file" className="max-w-md p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h3 className="text-sm font-semibold">Attach Workspace File</h3>
              <p className="text-[11px] text-muted-foreground">
                Git-tracked non-sensitive files (max 200 lines per snippet).
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setFilePickerOpen(false)}>
              Close
            </Button>
          </div>
          <Input
            value={fileQuery}
            onChange={(e) => {
              setFileQuery(e.target.value);
              void openFilePicker(e.target.value);
            }}
            placeholder="Search files (e.g. src/gateway.py)..."
            className="h-8 font-mono text-xs"
          />
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {repoFiles.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                {loadingCtx ? "Searching workspace..." : "No matching files found."}
              </p>
            ) : (
              repoFiles.map((f) => (
                <Button
                  key={f}
                  variant="ghost"
                  size="sm"
                  onClick={() => void attachContext("file", f)}
                  className="w-full justify-start font-mono text-xs font-normal"
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{f}</span>
                </Button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={wtOpen} onOpenChange={setWtOpen}>
        <DialogContent
          aria-label="Manage Git Worktrees"
          className="max-w-4xl max-h-[85vh] overflow-y-auto p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h3 className="text-sm font-semibold">Parallel Git Worktrees</h3>
              <p className="text-[11px] text-muted-foreground">
                Isolate parallel coding tasks in .worktrees/&lt;task&gt; and run pytest before merging.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setWtOpen(false)}>
              Close
            </Button>
          </div>
          <WorkspacesView
            apiKey={apiKey}
            worktrees={worktrees}
            onRefresh={onAfterTurn}
            onRunTrackedJob={onRunTrackedJob}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
