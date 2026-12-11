import { memo, useState, type HTMLAttributes, type RefObject } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Bot, Check, Copy, User } from "lucide-react";
import { OrpLogo } from "@/components/OrpLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ChatMsg } from "@/lib/api";

interface StarterItem {
  title: string;
  badge: string;
  desc: string;
  model: string;
  prompt: string;
  attach?: "diff" | "file" | "workspace";
}

const GENERAL_STARTERS: StarterItem[] = [
  {
    title: "Debug an Error",
    badge: "router/coding",
    desc: "Paste a stack trace or error message to find the root cause and fix.",
    model: "router/coding",
    prompt: "Analyze this error / stack trace, explain the root cause, and provide a fix:\n\n",
  },
  {
    title: "Write & Test Code",
    badge: "router/coding",
    desc: "Generate a clean, typed implementation with unit tests.",
    model: "router/coding",
    prompt: "Write a clean, well-typed implementation with unit tests for:\n\n",
  },
  {
    title: "Quick Q&A ($0)",
    badge: "router/free",
    desc: "Compare approaches or ask a technical question at zero cost.",
    model: "router/free",
    prompt: "Explain the tradeoffs and best-practice approach for:\n\n",
  },
  {
    title: "Open Project Workspace",
    badge: "Workspace",
    desc: "Bind a local repo or .code-workspace to unlock @File, @Diff, and Worktrees.",
    model: "router/coding",
    prompt: "",
    attach: "workspace",
  },
];

const WORKSPACE_STARTERS: StarterItem[] = [
  {
    title: "Review Uncommitted @Diff",
    badge: "router/plan",
    desc: "Attaches your live git diff and audits for bugs and edge cases.",
    model: "router/plan",
    prompt: "Review these uncommitted changes for bugs, edge cases, and security issues:",
    attach: "diff",
  },
  {
    title: "Draft Commit Message",
    badge: "router/fast",
    desc: "Reads your live git diff and writes a conventional commit message.",
    model: "router/fast",
    prompt: "Write a concise conventional commit message (feat/fix/refactor) for these changes:",
    attach: "diff",
  },
  {
    title: "Write Tests for @File",
    badge: "router/coding",
    desc: "Pick a repo file and generate hermetic unit tests for it.",
    model: "router/coding",
    prompt: "Write thorough, hermetic unit tests covering happy paths and edge cases for:",
    attach: "file",
  },
  {
    title: "Refactor & Simplify @Diff",
    badge: "router/coding",
    desc: "Attaches your current changes and suggests cleaner structure.",
    model: "router/coding",
    prompt: "Suggest clean refactors to reduce duplication and improve readability in these changes:",
    attach: "diff",
  },
];

function CodeBlockPre({ children, ...props }: HTMLAttributes<HTMLPreElement>) {
  const [copied, setCopied] = useState(false);
  const extractText = (node: unknown): string => {
    if (typeof node === "string") return node;
    if (Array.isArray(node)) return node.map(extractText).join("");
    if (node && typeof node === "object" && "props" in node) {
      const p = (node as { props?: { children?: unknown } }).props;
      return extractText(p?.children);
    }
    return "";
  };
  const codeText = extractText(children).replace(/\n$/, "");
  return (
    <div className="group relative my-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Copy code block"
        onClick={() => {
          navigator.clipboard.writeText(codeText);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="absolute right-2 top-2 h-6 gap-1 px-1.5 text-[10px] opacity-80 hover:opacity-100"
      >
        {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
        {copied ? "Copied" : "Copy"}
      </Button>
      <pre {...props}>{children}</pre>
    </div>
  );
}

const MARKDOWN_COMPONENTS = { pre: CodeBlockPre };

const ChatMessageBubble = memo(function ChatMessageBubble({
  msg,
  activeModel,
  isLast,
  streaming,
  copied,
  onCopy,
  onRetry,
}: {
  msg: ChatMsg;
  activeModel: string;
  isLast: boolean;
  streaming: boolean;
  copied: boolean;
  onCopy: (m: ChatMsg) => void;
  onRetry: () => void;
}) {
  return (
    <div className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
      {msg.role === "assistant" && (
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted">
          <Bot className="h-4 w-4" />
        </div>
      )}
      <div
        className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm ${
          msg.role === "user"
            ? "bg-primary text-primary-foreground"
            : "border border-border bg-muted/40 text-foreground"
        }`}
      >
        {msg.role === "user" ? (
          <div className="space-y-2">
            {msg.images && msg.images.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {msg.images.map((img, i) => (
                  <img
                    key={`${msg.id}-img-${i}`}
                    src={img.dataUrl}
                    alt={img.name}
                    className="max-h-36 rounded-md border border-border/40 object-cover"
                  />
                ))}
              </div>
            )}
            <p className="whitespace-pre-wrap">{msg.content}</p>
          </div>
        ) : (
          <div className="prose-chat">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
              {msg.content || "..."}
            </ReactMarkdown>
          </div>
        )}
        {(msg.meta || msg.role === "assistant") && (
          <div className="mt-2 flex items-center justify-between gap-3 border-t border-border/50 pt-1.5 text-[11px] text-muted-foreground">
            <span className="font-mono">{msg.meta || activeModel}</span>
            {msg.role === "assistant" && msg.content && (
              <div className="flex items-center gap-1">
                {isLast && !streaming && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onRetry}
                    className="h-6 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    Retry
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onCopy(msg)}
                  className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  {copied && <Check className="h-3 w-3 text-emerald-500" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
      {msg.role === "user" && (
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-secondary">
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
});

interface ChatMessageListProps {
  scrollRef: RefObject<HTMLDivElement | null>;
  messages: ChatMsg[];
  activeModel: string;
  streaming: boolean;
  copiedId: string | null;
  workspaceName?: string | null;
  onCopy: (m: ChatMsg) => void;
  onRetry: () => void;
  onSelectStarter: (opts: {
    prompt: string;
    model: string;
    attach?: "diff" | "file" | "workspace";
  }) => void;
}

export function ChatMessageList({
  scrollRef,
  messages,
  activeModel,
  streaming,
  copiedId,
  workspaceName,
  onCopy,
  onRetry,
  onSelectStarter,
}: ChatMessageListProps) {
  const starters = workspaceName ? WORKSPACE_STARTERS : GENERAL_STARTERS;
  return (
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-2 py-4 sm:px-4">
      {messages.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-6 py-8 text-center">
          <div className="space-y-2 max-w-md">
            <OrpLogo className="mx-auto h-11 w-11" />
            <h2 className="text-base font-semibold tracking-tight">
              {workspaceName ? `ORP Gateway · ${workspaceName}` : "ORP Gateway"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {workspaceName
                ? "Pick a workspace-grounded template below to fill the composer with live repo context."
                : "Start a general chat below, or bind a local workspace to attach @File and @Diff."}
            </p>
          </div>
          <div className="grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
            {starters.map((s) => (
              <Button
                key={s.title}
                variant="outline"
                onClick={() =>
                  onSelectStarter({ prompt: s.prompt, model: s.model, attach: s.attach })
                }
                className="h-auto flex-col items-start gap-1.5 whitespace-normal bg-background/60 p-3 text-left"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-medium">{s.title}</span>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {s.badge}
                  </Badge>
                </div>
                <span className="line-clamp-2 text-xs font-normal text-muted-foreground">
                  {s.desc}
                </span>
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          {messages.map((m, idx) => (
            <ChatMessageBubble
              key={m.id}
              msg={m}
              activeModel={activeModel}
              isLast={idx === messages.length - 1}
              streaming={streaming}
              copied={copiedId === m.id}
              onCopy={onCopy}
              onRetry={onRetry}
            />
          ))}
        </div>
      )}
    </div>
  );
}
