import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  FileCode2,
  FolderPlus,
  GitBranch,
  ImagePlus,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ChatMessageList } from "@/components/chat/ChatMessageList";
import { PromptOptimizeDialog } from "@/components/PromptOptimizeDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InfoTip, Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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
  type HermesStatus,
  type ActiveWorkspace,
  type ChatMsg,
  type ChatSessionDetail,
  type ChatSessionSummary,
  type CustomProviderItem,
  type FreeModel,
  type MasterBrainModel,
  type MasterBrainResponse,
  type ProfileEntry,
  type TabId,
  type WorktreeItem,
} from "@/lib/api";
import { useGateway } from "@/lib/useGateway";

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
    folderId?: string;
    runner?: "direct" | "hermes";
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

const SLASH_COMMANDS = [
  { cmd: "/diff", desc: "Attach @Git Diff and review uncommitted changes", prompt: "Review these uncommitted changes for bugs, edge cases, and code quality:", attachDiff: true },
  { cmd: "/review", desc: "Principal engineer code & architecture review", prompt: "Review the attached code/context for correctness, security, and maintainability improvements:" },
  { cmd: "/test", desc: "Generate thorough pytest / unit tests", prompt: "Write comprehensive, hermetic unit tests covering happy paths and edge cases for:" },
  { cmd: "/explain", desc: "Explain code or markdown spec concisely", prompt: "Summarize and explain the key behavior, tradeoffs, and structure of:" },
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
  const { currency } = useGateway();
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
  const [previewCtx, setPreviewCtx] = useState<{ label: string; content: string } | null>(null);
  const [attachedImages, setAttachedImages] = useState<
    Array<{ id: string; name: string; dataUrl: string }>
  >([]);
  const [dragOver, setDragOver] = useState(false);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [chatsOpen, setChatsOpen] = useState(false);
  const [wtOpen, setWtOpen] = useState(false);
  const [optimizeOpen, setOptimizeOpen] = useState(false);
  const [slugOpen, setSlugOpen] = useState(false);
  const [newFolderPath, setNewFolderPath] = useState("");
  const [addingFolder, setAddingFolder] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [newWsPath, setNewWsPath] = useState("");
  const [customProviders, setCustomProviders] = useState<CustomProviderItem[]>([]);
  const [runner, setRunner] = useState<"direct" | "hermes">("direct");
  const [hermesStatus, setHermesStatus] = useState<HermesStatus | null>(null);
  const attachedLabels = useMemo(() => attachedCtx.map((c) => c.label), [attachedCtx]);
  const [fileQuery, setFileQuery] = useState("");
  const [repoFiles, setRepoFiles] = useState<string[]>([]);
  const [loadingCtx, setLoadingCtx] = useState(false);
  const [workspace, setWorkspace] = useState<ActiveWorkspace | null>(null);
  const hasWorkspace = Boolean(workspace?.active);
  const [useRules, setUseRules] = useState(true);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionFiles, setMentionFiles] = useState<string[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileUploadRef = useRef<HTMLInputElement | null>(null);
  const imageUploadRef = useRef<HTMLInputElement | null>(null);
  const wsUploadRef = useRef<HTMLInputElement | null>(null);

  const activeModel = customModel.trim() || model;
  const messages = chatBuffers[sessionId] ?? [];
  const streaming = Boolean(streamingSessions[sessionId]);

  const allCatalogModels = useMemo(() => {
    const map = new Map<string, MasterBrainModel>();
    if (!masterBrain?.categories) return map;
    for (const block of Object.values(masterBrain.categories)) {
      for (const m of block.catalog) {
        if (!map.has(m.id)) map.set(m.id, m);
      }
    }
    return map;
  }, [masterBrain]);

  const slugSearch = customModel.trim().toLowerCase();
  const slugMatchedModel = customModel.trim() ? allCatalogModels.get(customModel.trim()) : undefined;
  const slugIsProfile = Boolean(customModel.trim() && profiles[customModel.trim()]);
  const slugState: "empty" | "profile" | "found" | "not_found" | "unverified" = !customModel.trim()
    ? "empty"
    : slugIsProfile
      ? "profile"
      : slugMatchedModel
        ? "found"
        : (masterBrain?.total_models ?? 0) > 0
          ? "not_found"
          : "unverified";

  const slugSuggestions = useMemo(() => {
    if (!slugSearch || slugMatchedModel || slugIsProfile) return [];
    const matches: MasterBrainModel[] = [];
    for (const m of allCatalogModels.values()) {
      if (m.id.toLowerCase().includes(slugSearch) || m.name.toLowerCase().includes(slugSearch)) {
        matches.push(m);
        if (matches.length >= 8) break;
      }
    }
    return matches;
  }, [allCatalogModels, slugSearch, slugMatchedModel, slugIsProfile]);

  const estInputTokens = useMemo(
    () =>
      Math.max(
        0,
        Math.ceil((prompt.length + attachedCtx.reduce((acc, c) => acc + c.content.length, 0)) / 4),
      ),
    [prompt, attachedCtx],
  );

  const preflightHint = useMemo(() => {
    if (!masterBrain?.categories) return null;
    const allModels = new Map<string, MasterBrainModel>();
    for (const block of Object.values(masterBrain.categories)) {
      for (const m of block.catalog) {
        if (!allModels.has(m.id)) allModels.set(m.id, m);
      }
    }
    const resolvedId = profiles[activeModel]?.model ?? activeModel;
    const current = allModels.get(resolvedId);
    if (!current) return null;

    const estOutTokens = 1000;
    const estUsd =
      (current.prompt_usd_1m * estInputTokens + current.completion_usd_1m * estOutTokens) / 1_000_000;
    const rate = masterBrain.usd_inr_rate || 84.5;
    const label =
      estUsd === 0
        ? "$0"
        : currency === "INR"
          ? `₹${(estUsd * rate).toFixed(2)}`
          : `$${estUsd.toFixed(4)}`;

    let cheaper: { id: string; name: string; savePct: number } | null = null;
    if (estInputTokens > 0 && estUsd >= 0.005) {
      const codePool = masterBrain.categories.code?.top ?? [];
      for (const cand of codePool) {
        if (cand.id === current.id || cand.master_score < 75) continue;
        if (!cand.supported_parameters.includes("tools")) continue;
        const candUsd =
          (cand.prompt_usd_1m * estInputTokens + cand.completion_usd_1m * estOutTokens) / 1_000_000;
        if (candUsd <= estUsd * 0.25) {
          const savePct = Math.round((1 - candUsd / estUsd) * 100);
          cheaper = { id: cand.id, name: cand.name, savePct };
          break;
        }
      }
    }
    return { label, cheaper };
  }, [masterBrain, profiles, activeModel, estInputTokens, currency]);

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
    if (!apiKey || mentionQuery === null) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const qs = new URLSearchParams({ q: mentionQuery, limit: "8" });
          if (taskId.startsWith("folder:")) {
            qs.set("folder", taskId.slice(7));
          } else if (taskId !== "none") {
            qs.set("task", taskId);
          }
          const res = await apiFetch<{ files: string[] }>(`/api/context/files?${qs.toString()}`, apiKey);
          if (active) setMentionFiles(res.files || []);
        } catch {
          if (active) setMentionFiles([]);
        }
      })();
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [apiKey, mentionQuery, taskId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (active) await loadChats();
    })();
    return () => {
      active = false;
    };
  }, [loadChats]);

  useEffect(() => {
    if (!apiKey) return;
    let active = true;
    void (async () => {
      try {
        const [ws, prov, hermes] = await Promise.all([
          apiFetch<ActiveWorkspace>("/api/workspace", apiKey),
          apiFetch<{ providers: CustomProviderItem[] }>("/api/providers", apiKey),
          apiFetch<HermesStatus>("/api/hermes/status", apiKey).catch(() => null),
        ]);
        if (active) {
          setWorkspace(ws);
          setCustomProviders(prov.providers || []);
          setHermesStatus(hermes);
        }
      } catch {
        // ignore when disconnected
      }
    })();
    return () => {
      active = false;
    };
  }, [apiKey]);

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

    let rulesPrefix = "";
    if (useRules && workspace?.rules_file && !overridePrompt) {
      try {
        const qs = new URLSearchParams({ kind: "rules" });
        if (taskId.startsWith("folder:")) qs.set("folder", taskId.slice(7));
        else if (taskId !== "none") qs.set("task", taskId);
        const rRes = await apiFetch<{ label: string; content: string }>(
          `/api/context/snippet?${qs.toString()}`,
          apiKey,
        );
        rulesPrefix = `### Workspace Rules (${rRes.label})\n\`\`\`\n${rRes.content}\n\`\`\`\n\n`;
      } catch {
        // ignore if rules unavailable
      }
    }

    const ctxBlock =
      attachedCtx.length > 0 && !overridePrompt
        ? `${rulesPrefix}${attachedCtx
            .map((c) => `### Context: ${c.label}\n\`\`\`\n${c.content}\n\`\`\``)
            .join("\n\n")}\n\n${text || "Analyze the attached context."}`
        : `${rulesPrefix}${text || "Analyze the attached image(s)."}`;
    const imgsToSend = !overridePrompt ? attachedImages.map(({ name, dataUrl }) => ({ name, dataUrl })) : [];
    if (!overridePrompt && attachedCtx.length > 0) setAttachedCtx([]);
    if (!overridePrompt && attachedImages.length > 0) setAttachedImages([]);

    const activeSession = sessionId.trim() || "web-ui-1";
    const boundTask = taskId !== "none" && !taskId.startsWith("folder:") ? taskId : undefined;
    const boundFolder = taskId.startsWith("folder:") ? taskId.slice(7) : undefined;
    await onStartStream({
      sessionId: activeSession,
      model: chosenModel,
      taskId: boundTask,
      folderId: boundFolder,
      runner,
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
      if (taskId.startsWith("folder:")) {
        qs.set("folder", taskId.slice(7));
      } else if (taskId !== "none") {
        qs.set("task", taskId);
      }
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
      if (taskId.startsWith("folder:")) {
        qs.set("folder", taskId.slice(7));
      } else if (taskId !== "none") {
        qs.set("task", taskId);
      }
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
      <Card className="flex shrink-0 flex-wrap items-end gap-2 p-2.5 sm:p-3">
        <div className="flex w-full flex-col gap-1 sm:w-64">
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Model / Profile
          </span>
          <Select value={model} onValueChange={setModel}>
            <SelectTrigger className="w-full">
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
            {customProviders.some((p) => p.models.length > 0) && (
              <>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel>Custom AI Providers</SelectLabel>
                  {customProviders.flatMap((p) =>
                    p.models.map((m) => (
                      <SelectItem key={`custom:${p.id}/${m}`} value={`custom:${p.id}/${m}`}>
                        {p.name}: {m}
                      </SelectItem>
                    )),
                  )}
                </SelectGroup>
              </>
            )}
          </SelectContent>
        </Select>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              onClick={handleRefreshFree}
              disabled={loadingFree}
              aria-label="Sync OpenRouter models"
              className="h-9 w-9 shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingFree ? "animate-spin" : ""}`} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Sync live OpenRouter models &amp; USD/INR pricing</TooltipContent>
        </Tooltip>

        <div className="relative flex flex-1 min-w-48 flex-col gap-1">
          <div className="flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Override Slug
              <InfoTip
                label="What is Override Slug?"
                text="Search or paste any OpenRouter model slug (provider/model). Green check = found in synced catalog; amber = not found."
              />
            </span>
            {slugState === "found" && slugMatchedModel ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3 w-3" />
                Found · {Math.round(slugMatchedModel.context_length / 1000)}k
              </span>
            ) : slugState === "profile" ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3 w-3" />
                Profile
              </span>
            ) : slugState === "not_found" ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3 w-3" />
                Not found
              </span>
            ) : (
              <a
                href="https://openrouter.ai/models"
                target="_blank"
                rel="noreferrer"
                className="text-[10px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Slugs ↗
              </a>
            )}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={customModel}
              onFocus={() => setSlugOpen(true)}
              onBlur={() => window.setTimeout(() => setSlugOpen(false), 150)}
              onChange={(e) => {
                setCustomModel(e.target.value);
                setSlugOpen(true);
              }}
              placeholder="Search model or paste slug..."
              aria-label="Custom OpenRouter model slug"
              className="h-9 pl-8 pr-7 font-mono text-xs"
            />
            {customModel && (
              <button
                type="button"
                aria-label="Clear override slug"
                onClick={() => setCustomModel("")}
                className="absolute right-2 top-2.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {slugOpen && customModel.trim().length > 0 && !slugMatchedModel && !slugIsProfile && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">
              {slugSuggestions.length === 0 ? (
                <div className="px-2.5 py-2 text-[11px] text-muted-foreground">
                  {(masterBrain?.total_models ?? 0) > 0
                    ? `No model matching "${customModel.trim()}" in synced catalog.`
                    : "Sync Catalog to search live OpenRouter models."}
                </div>
              ) : (
                slugSuggestions.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setCustomModel(m.id);
                      setSlugOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-accent"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{m.name}</div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">{m.id}</div>
                    </div>
                    <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                      {m.is_free ? "$0" : `$${m.prompt_usd_1m.toFixed(2)}/1M`}
                    </Badge>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Session
          </span>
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
        </div>

        <div className="flex flex-col gap-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Runner
            <InfoTip
              label="Execution runner"
              text="Direct Chat sends single-turn/tool prompts straight to OpenRouter. Hermes Agent runs multi-step autonomous tasks locally using your active workspace and gateway cap."
            />
          </span>
          <Select
            value={runner}
            onValueChange={(val) => setRunner(val as "direct" | "hermes")}
          >
            <SelectTrigger className="w-40" aria-label="Select chat runner">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="direct">Direct Chat</SelectItem>
              <SelectItem value="hermes" disabled={!hermesStatus?.connected}>
                {hermesStatus?.connected
                  ? "Hermes Agent (Connected)"
                  : "Hermes Agent (Not installed)"}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex w-full flex-col gap-1 sm:w-52">
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Workspace
          </span>
          <Select
            value={taskId}
            onValueChange={async (val) => {
              if (val === "ws:__create__") {
                setWtOpen(true);
                return;
              }
              if (val.startsWith("ws:")) {
                const targetId = val.slice(3);
                try {
                  const ws = await apiFetch<ActiveWorkspace>(
                    `/api/workspaces/${encodeURIComponent(targetId)}/activate`,
                    apiKey,
                    { method: "POST" },
                  );
                  setWorkspace(ws);
                  setTaskId("none");
                  toast.success(
                    ws.active ? `Switched to workspace: ${ws.name}` : "Detached to General Chat",
                  );
                } catch (err) {
                  toast.error((err as Error).message);
                }
                return;
              }
              setTaskId(val);
            }}
          >
            <SelectTrigger className="w-full" aria-label="Select workspace, repo, or worktree">
              <SelectValue placeholder="No Workspace (General Chat)" />
            </SelectTrigger>
            <SelectContent>
              {hasWorkspace && workspace ? (
                <SelectGroup>
                  <SelectLabel>Active: {workspace.name}</SelectLabel>
                  <SelectItem value="none">
                    {workspace.folders[0]
                      ? `${workspace.folders[0].name}${workspace.folders[0].branch ? ` (${workspace.folders[0].branch})` : ""}`
                      : workspace.name}
                  </SelectItem>
                  {workspace.folders.slice(1).map((f) => (
                    <SelectItem key={f.id} value={`folder:${f.id}`}>
                      {f.name}
                      {f.branch ? ` (${f.branch})` : ""}
                    </SelectItem>
                  ))}
                  <SelectItem value="ws:none">Detach (No Workspace)</SelectItem>
                </SelectGroup>
              ) : (
                <SelectItem value="none">No Workspace (General Chat)</SelectItem>
              )}
              {(workspace?.workspaces ?? []).length > 0 && (
                <>
                  <SelectSeparator />
                  <SelectGroup>
                    <SelectLabel>Saved Workspaces</SelectLabel>
                    {(workspace?.workspaces ?? []).map((w) => (
                      <SelectItem key={w.id} value={`ws:${w.id}`}>
                        {w.name} ({w.folder_count}) {w.active ? "· Active" : ""}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </>
              )}
              {worktrees.length > 0 && (
                <>
                  <SelectSeparator />
                  <SelectGroup>
                    <SelectLabel>Isolated Worktrees (.worktrees)</SelectLabel>
                    {worktrees.map((w) => (
                      <SelectItem key={w.task} value={w.task}>
                        {w.task}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </>
              )}
              <SelectSeparator />
              <SelectItem value="ws:__create__">+ Create / Open Workspace...</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setWtOpen(true)}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Workspaces
              {((workspace?.workspaces?.length ?? 0) > 0 || worktrees.length > 0) && (
                <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 font-mono text-[10px]">
                  {(workspace?.workspaces?.length ?? 0) + worktrees.length}
                </Badge>
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>Create, switch, import/export workspaces &amp; manage .worktrees/</TooltipContent>
        </Tooltip>

        <Button
          variant="outline"
          size="sm"
          className="lg:hidden"
          onClick={() => setChatsOpen(true)}
        >
          Chats ({chats.length})
        </Button>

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

      <ChatMessageList
        scrollRef={scrollRef}
        messages={messages}
        activeModel={activeModel}
        streaming={streaming}
        copiedId={copiedId}
        onCopy={copyReply}
        onRetry={regenerateLast}
        onSelectStarter={(p, m) => void sendMessage(p, m)}
      />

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
              <span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!apiKey || loadingCtx || !hasWorkspace}
                  onClick={() => void openFilePicker(fileQuery)}
                  className="h-7 px-2.5 text-[11px]"
                >
                  @File
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {hasWorkspace
                ? "Attach a git-tracked file (blocks .env/secrets, max 16 KB)"
                : "Create or select a Workspace first to attach repository files"}
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!apiKey || loadingCtx || !hasWorkspace}
                  onClick={() => void attachContext("diff")}
                  className="h-7 px-2.5 text-[11px]"
                >
                  @Git Diff
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {hasWorkspace
                ? "Attach uncommitted git diff from active workspace or worktree"
                : "Create or select a Workspace first to attach git diff"}
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!apiKey || loadingCtx || !hasWorkspace}
                  onClick={() => void attachContext("github")}
                  className="h-7 px-2.5 text-[11px]"
                >
                  @GitHub
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {hasWorkspace
                ? "Attach open GitHub PRs and issues via gh CLI"
                : "Create or select a Workspace first to inspect GitHub PRs"}
            </TooltipContent>
          </Tooltip>
          {workspace?.rules_file && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant={useRules ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => setUseRules((r) => !r)}
                  className={`h-7 px-2.5 font-mono text-[10px] ${
                    useRules ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" : "opacity-65"
                  }`}
                >
                  Rules: {workspace.rules_file} {useRules ? "ON" : "OFF"}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                Automatically prepend {workspace.rules_file} project rules to prompts
              </TooltipContent>
            </Tooltip>
          )}
          {attachedCtx.map((c) => (
            <Badge key={c.id} variant="secondary" className="gap-1 font-mono text-[10px]">
              <Button
                variant="ghost"
                size="sm"
                className="h-auto p-0 font-mono text-[10px] hover:underline"
                onClick={() => setPreviewCtx({ label: c.label, content: c.content })}
              >
                {c.label}
              </Button>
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
        {mentionQuery !== null && (
          <div className="rounded-lg border border-border bg-popover p-1.5 shadow-md space-y-0.5">
            {("diff".includes(mentionQuery.toLowerCase()) || mentionQuery === "") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPrompt((p) => p.replace(/(^|\s)@[^\s]*$/, "$1"));
                  setMentionQuery(null);
                  void attachContext("diff");
                }}
                className="w-full justify-between px-2.5 text-xs"
              >
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">@Git Diff</span>
                <span className="text-muted-foreground">Attach uncommitted changes</span>
              </Button>
            )}
            {("github".includes(mentionQuery.toLowerCase()) || mentionQuery === "") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPrompt((p) => p.replace(/(^|\s)@[^\s]*$/, "$1"));
                  setMentionQuery(null);
                  void attachContext("github");
                }}
                className="w-full justify-between px-2.5 text-xs"
              >
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">@GitHub</span>
                <span className="text-muted-foreground">Attach open PRs &amp; issues</span>
              </Button>
            )}
            {mentionFiles.map((f) => (
              <Button
                key={f}
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPrompt((p) => p.replace(/(^|\s)@[^\s]*$/, "$1"));
                  setMentionQuery(null);
                  void attachContext("file", f);
                }}
                className="w-full justify-start gap-2 px-2.5 font-mono text-xs font-normal"
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{f}</span>
              </Button>
            ))}
          </div>
        )}
        {prompt.startsWith("/") && !prompt.includes(" ") && (
          <div className="rounded-lg border border-border bg-popover p-1.5 shadow-md">
            {SLASH_COMMANDS.filter((s) => s.cmd.startsWith(prompt.toLowerCase())).map((s) => (
              <Button
                key={s.cmd}
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPrompt(`${s.prompt} `);
                  if (s.attachDiff && apiKey) void attachContext("diff");
                }}
                className="w-full justify-between px-2.5 text-xs"
              >
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  {s.cmd}
                </span>
                <span className="truncate text-muted-foreground">{s.desc}</span>
              </Button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <Textarea
            rows={2}
            value={prompt}
            onChange={(e) => {
              const val = e.target.value;
              setPrompt(val);
              const match = val.match(/(?:^|\s)@([^\s]*)$/);
              setMentionQuery(match ? match[1] : null);
            }}
            onPaste={(e) => {
              const items = Array.from(e.clipboardData?.files ?? []);
              if (items.length > 0) {
                e.preventDefault();
                void handleLocalFiles(items);
                return;
              }
              const pasted = e.clipboardData?.getData("text/plain") || "";
              const lineCount = pasted.split("\n").length;
              if (pasted.length > 2500 || lineCount > 40) {
                e.preventDefault();
                const looksMd = /(^#{1,3}\s|```|^\s*[-*]\s)/m.test(pasted);
                const ext = looksMd ? "md" : "txt";
                const kb = (pasted.length / 1024).toFixed(1);
                const label = `pasted-${ext === "md" ? "notes" : "text"}.${ext} (${lineCount}L · ${kb} KB)`;
                setAttachedCtx((prev) => [
                  ...prev,
                  { id: crypto.randomUUID(), kind: "paste", label, content: pasted.slice(0, 65_536) },
                ]);
                toast.success(`Folded long paste into ${label}`);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && streaming) {
                e.preventDefault();
                onAbortStream(sessionId);
                return;
              }
              if (e.key === "ArrowUp" && !prompt.trim()) {
                const lastUser = [...messages].reverse().find((m) => m.role === "user");
                if (lastUser) {
                  e.preventDefault();
                  setPrompt(lastUser.content);
                }
                return;
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder={
              runner === "hermes"
                ? `Assign an autonomous task to Hermes${hasWorkspace && workspace ? ` in ${workspace.name}` : ""}...`
                : "Ask anything... (/ for commands, paste .md/images, Enter to send)"
            }
            className="min-h-13 resize-none text-sm"
          />
          {streaming ? (
            <Button variant="destructive" onClick={() => onAbortStream(sessionId)}>
              <Square className="h-4 w-4" />
              Stop
            </Button>
          ) : (
            <div className="flex items-center gap-1.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Optimize prompt with free model"
                    onClick={() => setOptimizeOpen(true)}
                    disabled={!apiKey || !prompt.trim()}
                    className="h-9 w-9 shrink-0"
                  >
                    <Wand2 className="h-4 w-4 text-emerald-500" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Optimize prompt ($0 free model) &amp; review before sending</TooltipContent>
              </Tooltip>
              <Button
                onClick={() => sendMessage()}
                disabled={!prompt.trim() && attachedImages.length === 0 && attachedCtx.length === 0}
              >
                {runner === "hermes" ? (
                  <>
                    <Bot className="h-4 w-4" />
                    Run Agent
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Send
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-[10px] text-muted-foreground">
          <span>Type <code className="rounded bg-muted px-1 font-mono">/</code> for prompts · <kbd className="rounded bg-muted px-1 font-mono">↑</kbd> recall · <kbd className="rounded bg-muted px-1 font-mono">Esc</kbd> stop</span>
          <div className="flex flex-wrap items-center gap-2 font-mono">
            {preflightHint && (
              <span>
                Est. {preflightHint.label}
                {preflightHint.cheaper && (
                  <span className="ml-1.5 inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300">
                    Save ~{preflightHint.cheaper.savePct}% with {preflightHint.cheaper.name}
                    <button
                      type="button"
                      onClick={() => setCustomModel(preflightHint.cheaper!.id)}
                      className="underline hover:text-foreground"
                    >
                      Use
                    </button>
                  </span>
                )}
              </span>
            )}
            <span>~{estInputTokens.toLocaleString()} est. input tokens</span>
          </div>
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 p-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium">
                <span>VS Code / Antigravity (.code-workspace)</span>
                <Badge variant={workspace?.imported ? "success" : "outline"} className="font-mono text-[10px]">
                  {workspace?.name || "orp-gateway"} ({workspace?.folders.length ?? 1} folders)
                </Badge>
              </div>
              {workspace?.detected_files && workspace.detected_files.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span>Detected:</span>
                  {workspace.detected_files.map((fname) => (
                    <Button
                      key={fname}
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 font-mono text-[10px]"
                      onClick={async () => {
                        try {
                          const ws = await apiFetch<ActiveWorkspace>("/api/workspace/import", apiKey, {
                            method: "POST",
                            body: JSON.stringify({ filename: fname }),
                          });
                          setWorkspace(ws);
                          setTaskId("none");
                          toast.success(`Opened ${fname}`);
                        } catch (err) {
                          toast.error((err as Error).message);
                        }
                      }}
                    >
                      {fname}
                    </Button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Input
                ref={wsUploadRef}
                type="file"
                accept=".code-workspace,.json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  try {
                    const content = await file.text();
                    const ws = await apiFetch<ActiveWorkspace>("/api/workspace/import", apiKey, {
                      method: "POST",
                      body: JSON.stringify({ content, name: file.name }),
                    });
                    setWorkspace(ws);
                    setTaskId("none");
                    toast.success(`Imported ${ws.name} (${ws.folders.length} folders)`);
                  } catch (err) {
                    toast.error((err as Error).message);
                  }
                }}
              />
              <Button variant="outline" size="sm" onClick={() => wsUploadRef.current?.click()}>
                Import .code-workspace
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    await downloadWithAuth(
                      "/api/workspace/export",
                      apiKey,
                      `${workspace?.name || "orp-gateway"}.code-workspace`,
                    );
                    toast.success("Exported .code-workspace for VS Code / Antigravity");
                  } catch (err) {
                    toast.error((err as Error).message);
                  }
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Export .code-workspace
              </Button>
              {workspace?.imported && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    try {
                      const ws = await apiFetch<ActiveWorkspace>("/api/workspace", apiKey, {
                        method: "DELETE",
                      });
                      setWorkspace(ws);
                      setTaskId("none");
                      toast.info("Reset to default repository root");
                    } catch (err) {
                      toast.error((err as Error).message);
                    }
                  }}
                >
                  Reset
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-3 rounded-lg border border-border bg-background p-3">
            <div className="text-xs font-semibold">Create New Workspace</div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="Workspace name (e.g. my-app)"
                className="h-8 w-44 text-xs"
              />
              <Input
                value={newWsPath}
                onChange={(e) => setNewWsPath(e.target.value)}
                placeholder="Local repo / folder path (e.g. /Users/.../my-app)"
                className="h-8 flex-1 min-w-52 font-mono text-xs"
              />
              <Button
                size="sm"
                disabled={!newWsPath.trim() || addingFolder}
                onClick={async () => {
                  setAddingFolder(true);
                  try {
                    const ws = await apiFetch<ActiveWorkspace>("/api/workspaces", apiKey, {
                      method: "POST",
                      body: JSON.stringify({
                        name: newWsName.trim(),
                        path: newWsPath.trim(),
                      }),
                    });
                    setWorkspace(ws);
                    setTaskId("none");
                    setNewWsName("");
                    setNewWsPath("");
                    toast.success(`Created & activated workspace: ${ws.name}`);
                  } catch (err) {
                    toast.error((err as Error).message);
                  } finally {
                    setAddingFolder(false);
                  }
                }}
              >
                Create Workspace
              </Button>
            </div>
            {(workspace?.workspaces ?? []).length > 0 && (
              <div className="space-y-1.5 border-t border-border pt-2.5">
                <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Saved Workspaces
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(workspace?.workspaces ?? []).map((w) => (
                    <div
                      key={w.id}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                        w.active ? "border-emerald-500/50 bg-emerald-500/10" : "border-border"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const ws = await apiFetch<ActiveWorkspace>(
                              `/api/workspaces/${encodeURIComponent(w.id)}/activate`,
                              apiKey,
                              { method: "POST" },
                            );
                            setWorkspace(ws);
                            setTaskId("none");
                          } catch (err) {
                            toast.error((err as Error).message);
                          }
                        }}
                        className="font-medium hover:underline"
                      >
                        {w.name} ({w.folder_count})
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove workspace ${w.name}`}
                        onClick={async () => {
                          try {
                            const ws = await apiFetch<ActiveWorkspace>(
                              `/api/workspaces/${encodeURIComponent(w.id)}`,
                              apiKey,
                              { method: "DELETE" },
                            );
                            setWorkspace(ws);
                            setTaskId("none");
                          } catch (err) {
                            toast.error((err as Error).message);
                          }
                        }}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          {hasWorkspace && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
              <FolderPlus className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <Input
                value={newFolderPath}
                onChange={(e) => setNewFolderPath(e.target.value)}
                placeholder="Add another repo/folder to active workspace..."
                className="h-8 flex-1 min-w-48 font-mono text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!newFolderPath.trim() || addingFolder}
                onClick={async () => {
                  setAddingFolder(true);
                  try {
                    const ws = await apiFetch<ActiveWorkspace>("/api/workspace/folders", apiKey, {
                      method: "POST",
                      body: JSON.stringify({ path: newFolderPath.trim() }),
                    });
                    setWorkspace(ws);
                    setNewFolderPath("");
                    toast.success(`Added folder to ${ws.name} (${ws.folders.length} roots)`);
                  } catch (err) {
                    toast.error((err as Error).message);
                  } finally {
                    setAddingFolder(false);
                  }
                }}
              >
                Add Folder
              </Button>
            </div>
          )}
          <WorkspacesView
            apiKey={apiKey}
            worktrees={worktrees}
            onRefresh={onAfterTurn}
            onRunTrackedJob={onRunTrackedJob}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(previewCtx)} onOpenChange={(o) => !o && setPreviewCtx(null)}>
        <DialogContent aria-label="Context snippet preview" className="max-w-2xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <h3 className="font-mono text-xs font-semibold">{previewCtx?.label}</h3>
            <Button variant="ghost" size="sm" onClick={() => setPreviewCtx(null)}>
              Close
            </Button>
          </div>
          <pre className="max-h-96 overflow-auto rounded-md border border-border bg-muted/30 p-3 font-mono text-xs leading-relaxed">
            {previewCtx?.content}
          </pre>
        </DialogContent>
      </Dialog>

      <Dialog open={chatsOpen} onOpenChange={setChatsOpen}>
        <DialogContent aria-label="Saved chats" className="max-w-md p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <h3 className="text-sm font-semibold">Saved Chats ({chats.length}/{maxSessions})</h3>
            <Button variant="ghost" size="sm" onClick={() => setChatsOpen(false)}>
              Close
            </Button>
          </div>
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {chats.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Send a message to save bounded chat history here.
              </p>
            ) : (
              chats.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center gap-1 rounded-md px-1.5 py-1 ${
                    sessionId === c.id ? "bg-accent" : "hover:bg-accent/50"
                  }`}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      void selectChat(c.id);
                      setChatsOpen(false);
                    }}
                    className="h-8 flex-1 justify-start truncate text-xs font-normal"
                  >
                    {c.title}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    aria-label={`Delete ${c.title}`}
                    onClick={async () => {
                      try {
                        await apiFetch(`/api/chats/${encodeURIComponent(c.id)}`, apiKey, {
                          method: "DELETE",
                        });
                        await loadChats();
                      } catch (err) {
                        toast.error((err as Error).message);
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <PromptOptimizeDialog
        open={optimizeOpen}
        onOpenChange={setOptimizeOpen}
        apiKey={apiKey}
        draft={prompt}
        targetModel={activeModel}
        attachedLabels={attachedLabels}
        onApply={(optimized) => setPrompt(optimized)}
        onConfirmSend={(optimized) => {
          setPrompt("");
          void sendMessage(optimized);
        }}
      />
    </div>
  );
}
