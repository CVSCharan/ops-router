import { useCallback, useEffect, useState } from "react";
import { Command } from "cmdk";
import {
  Activity,
  Bell,
  Brain,
  CheckCircle2,
  GitBranch,
  HelpCircle,
  KeyRound,
  Layers,
  Loader2,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  XCircle,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import { OrpLogo } from "@/components/OrpLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CatalogBrainView } from "@/components/views/CatalogBrainView";
import { ChatView } from "@/components/views/ChatView";
import { FinOpsView } from "@/components/views/FinOpsView";
import { GuardIdeView } from "@/components/views/GuardIdeView";
import { ProfilesView } from "@/components/views/ProfilesView";
import { WorkspacesView } from "@/components/views/WorkspacesView";
import {
  apiFetch,
  getStoredKey,
  setStoredKey,
  type DailyMetric,
  type EventsResponse,
  type FreeModel,
  type HealthResponse,
  type MasterBrainResponse,
  type ProfileEntry,
  type SpendResponse,
  type TabId,
  type WorktreeItem,
} from "@/lib/api";
import { useParallelTasks } from "@/lib/useParallelTasks";

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof MessageSquare }> = [
  { id: "chat", label: "Chat Playground", icon: MessageSquare },
  { id: "spend", label: "FinOps Spend", icon: Activity },
  { id: "brain", label: "Model Brain", icon: Brain },
  { id: "profiles", label: "Profiles & Smoke", icon: Layers },
  { id: "ide", label: "Guard & IDE", icon: ShieldCheck },
  { id: "worktrees", label: "Parallel Tasks", icon: GitBranch },
];

export default function App() {
  const [tab, setTab] = useState<TabId>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true,
  );
  const [cmdOpen, setCmdOpen] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem("orp_theme") !== "light");
  const [apiKey, setApiKey] = useState(() => getStoredKey());
  const [keyInput, setKeyInput] = useState(() => getStoredKey());
  const [connected, setConnected] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [spend, setSpend] = useState<SpendResponse | null>(null);
  const [daily, setDaily] = useState<DailyMetric[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ProfileEntry>>({});
  const [events, setEvents] = useState<EventsResponse | null>(null);
  const [rankings, setRankings] = useState<Record<string, Array<{ model: string; ucb_score: number; mean_reward: number; pulls: number }>>>({});
  const [freeModels, setFreeModels] = useState<FreeModel[]>([]);
  const [masterBrain, setMasterBrain] = useState<MasterBrainResponse | null>(null);
  const [worktrees, setWorktrees] = useState<WorktreeItem[]>([]);
  const [activeChatId, setActiveChatId] = useState("web-ui-1");
  const [selectedChatModel, setSelectedChatModel] = useState("router/auto");
  const [notifOpen, setNotifOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [showKeyEdit, setShowKeyEdit] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("orp_theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const r = await fetch("/health");
      if (r.ok) setHealth((await r.json()) as HealthResponse);
    } catch {
      setHealth(null);
    }
  }, []);

  const refreshAll = useCallback(
    async (overrideKey?: string) => {
      await refreshHealth();
      let k = (overrideKey ?? apiKey).trim();
      if (!k) {
        try {
          const localRes = await fetch("/api/local-session");
          if (localRes.ok) {
            const ls = (await localRes.json()) as {
              auto_connect?: boolean;
              gateway_api_key?: string;
            };
            if (ls.auto_connect && ls.gateway_api_key) {
              k = ls.gateway_api_key.trim();
              setStoredKey(k);
              setApiKey(k);
              setKeyInput(k);
            }
          }
        } catch {
          // ignore local-session fallback failure
        }
      }
      if (!k) {
        setConnected(false);
        return;
      }
      setConnecting(true);
      try {
        const [sp, prof, ev, ban, fm, dy, wt, mb] = await Promise.all([
          apiFetch<SpendResponse>("/api/spend", k),
          apiFetch<{ profiles: Record<string, ProfileEntry> }>("/api/profiles", k),
          apiFetch<EventsResponse>("/api/events", k),
          apiFetch<{ rankings: Record<string, Array<{ model: string; ucb_score: number; mean_reward: number; pulls: number }>> }>("/api/bandit", k),
          apiFetch<{ models: FreeModel[] }>("/api/free-models", k),
          apiFetch<{ days: DailyMetric[] }>("/api/analytics/daily?days=14", k),
          apiFetch<{ worktrees: WorktreeItem[] }>("/api/worktrees", k),
          apiFetch<MasterBrainResponse>("/api/master-brain", k),
        ]);
        setSpend(sp);
        setProfiles(prof.profiles || {});
        setEvents(ev);
        setRankings(ban.rankings || {});
        setFreeModels(fm.models || []);
        setDaily(dy.days || []);
        setWorktrees(wt.worktrees || []);
        setMasterBrain(mb);
        setConnected(true);
      } catch (err) {
        if (!overrideKey) {
          try {
            const localRes = await fetch("/api/local-session");
            if (localRes.ok) {
              const ls = (await localRes.json()) as {
                auto_connect?: boolean;
                gateway_api_key?: string;
              };
              if (ls.auto_connect && ls.gateway_api_key && ls.gateway_api_key.trim() !== k) {
                const healed = ls.gateway_api_key.trim();
                setStoredKey(healed);
                setApiKey(healed);
                setKeyInput(healed);
                return;
              }
            }
          } catch {
            // ignore
          }
        }
        setConnected(false);
        toast.error(`Auth/API error: ${(err as Error).message}`);
      } finally {
        setConnecting(false);
      }
    },
    [apiKey, refreshHealth],
  );

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  function handleConnect() {
    const clean = keyInput.trim();
    setStoredKey(clean);
    setApiKey(clean);
    setShowKeyEdit(false);
    refreshAll(clean);
  }

  async function refreshFreeModels() {
    const [fm, mb] = await Promise.all([
      apiFetch<{ models: FreeModel[] }>("/api/free-models?refresh=true", apiKey),
      apiFetch<MasterBrainResponse>("/api/master-brain/refresh", apiKey, { method: "POST" }),
    ]);
    setFreeModels(fm.models || []);
    setMasterBrain(mb);
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === tab);
  const parallel = useParallelTasks(refreshAll);
  const unreadCount = parallel.notifications.filter((n) => !n.read).length;

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <Toaster richColors position="bottom-right" />

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {sidebarOpen && (
        <aside className="fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r border-border bg-card md:static md:z-auto md:bg-card/60">
          <div className="flex h-14 items-center justify-between border-b border-border px-4">
            <div className="flex items-center gap-2.5">
              <OrpLogo className="h-7 w-7 shrink-0" />
              <div>
                <div className="text-sm font-semibold tracking-tight">ORP Gateway</div>
                <div className="text-[10px] font-mono text-muted-foreground">127.0.0.1:4000</div>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              v0.5
            </Badge>
          </div>

          <nav className="flex-1 space-y-1 p-2.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <Button
                  key={item.id}
                  variant={active ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => {
                    setTab(item.id);
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  className={
                    active
                      ? "w-full justify-start gap-2.5 text-xs font-medium"
                      : "w-full justify-start gap-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                  }
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Button>
              );
            })}
          </nav>

          <div className="border-t border-border p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">Monthly Cap</span>
              <span className="font-mono font-medium">
                ${(health?.month_spend_usd ?? 0).toFixed(4)} / ${health?.monthly_cap_usd ?? 15}
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCmdOpen(true)}
              className="w-full justify-between px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <span className="inline-flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5" />
                Quick Jump
              </span>
              <kbd className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono">Ctrl K</kbd>
            </Button>
          </div>
        </aside>
      )}

      <div className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
        <header className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card/40 px-3 py-2 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSidebarOpen((s) => !s)}
              aria-label="Toggle sidebar"
            >
              <Menu className="h-4 w-4" />
            </Button>
            <h1 className="text-sm font-semibold">{activeNav?.label}</h1>
            <Badge variant={health ? "success" : "destructive"} className="font-mono text-[11px]">
              {health ? `OK · $${health.month_spend_usd.toFixed(4)}` : "Offline"}
            </Badge>
            <Badge variant={connected ? "secondary" : "outline"} className="hidden sm:inline-flex text-[11px]">
              {connected ? "Connected" : "Not connected"}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {parallel.runningJobs.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setNotifOpen(true)}
                className="h-8 gap-1.5 font-mono text-xs"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
                {parallel.runningJobs.length} running
              </Button>
            )}
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                setNotifOpen(true);
                parallel.markAllRead();
              }}
              aria-label="Notifications"
              className="relative h-8 w-8"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                  {unreadCount}
                </span>
              )}
            </Button>
            {!connected || showKeyEdit ? (
              <>
                <div className="relative flex items-center">
                  <KeyRound className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    type="password"
                    value={keyInput}
                    onChange={(e) => setKeyInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleConnect()}
                    placeholder="GATEWAY_API_KEY"
                    className="h-8 w-32 sm:w-44 md:w-52 pl-8 font-mono text-xs"
                  />
                </div>
                <Button size="sm" disabled={connecting} onClick={handleConnect}>
                  {connecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {connecting ? "Connecting..." : "Connect"}
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowKeyEdit(true)}
                className="h-8 gap-1.5 text-xs"
                title="Change GATEWAY_API_KEY"
              >
                <KeyRound className="h-3.5 w-3.5 text-emerald-500" />
                <span className="hidden sm:inline">Key Set</span>
              </Button>
            )}
            {connected && (
              <Button
                variant="outline"
                size="icon"
                disabled={connecting}
                onClick={() => void refreshAll()}
                aria-label="Refresh telemetry"
                className="h-8 w-8"
              >
                <RefreshCw className={`h-4 w-4 ${connecting ? "animate-spin" : ""}`} />
              </Button>
            )}
            <Button
              variant="outline"
              size="icon"
              onClick={() => setHelpOpen(true)}
              aria-label="Help guide"
              className="h-8 w-8"
            >
              <HelpCircle className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle theme"
              className="h-8 w-8"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </header>

        <main className="flex flex-1 flex-col min-h-0 overflow-y-auto p-3 sm:p-4 md:p-6">
          {!connected && (
            <div className="mb-3 shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-xs">
              <span>
                <strong>Initial Login:</strong> Paste your <code className="rounded bg-muted px-1 py-0.5 font-mono">GATEWAY_API_KEY</code> from <code className="rounded bg-muted px-1 py-0.5 font-mono">.env</code> into the top bar and click <strong>Connect</strong>.
              </span>
              <Button variant="outline" size="sm" onClick={() => setHelpOpen(true)}>
                <HelpCircle className="h-3.5 w-3.5" />
                Open Help Guide
              </Button>
            </div>
          )}
          {tab === "chat" && (
            <ChatView
              apiKey={apiKey}
              profiles={profiles}
              freeModels={freeModels}
              masterBrain={masterBrain}
              worktrees={worktrees}
              selectedModel={selectedChatModel}
              onSelectedModelChange={setSelectedChatModel}
              sessionId={activeChatId}
              onSessionIdChange={setActiveChatId}
              chatBuffers={parallel.chatBuffers}
              streamingSessions={parallel.streamingSessions}
              onSetMessages={parallel.setSessionMessages}
              onStartStream={parallel.startParallelChatStream}
              onAbortStream={parallel.abortChatStream}
              onRefreshFree={refreshFreeModels}
              onAfterTurn={() => refreshAll()}
            />
          )}
          {tab !== "chat" && (
            <div className="mx-auto w-full max-w-7xl space-y-5">
              {tab === "spend" && (
                <FinOpsView
                  apiKey={apiKey}
                  spend={spend}
                  daily={daily}
                  onRefresh={() => refreshAll()}
                />
              )}
              {tab === "brain" && (
                <CatalogBrainView
                  apiKey={apiKey}
                  onUpdated={(mb) => setMasterBrain(mb)}
                  onUseInChat={(id) => {
                    setSelectedChatModel(id);
                    setTab("chat");
                  }}
                />
              )}
              {tab === "profiles" && (
                <ProfilesView
                  apiKey={apiKey}
                  profiles={profiles}
                  events={events}
                  rankings={rankings}
                  onRefresh={() => refreshAll()}
                />
              )}
              {tab === "ide" && <GuardIdeView apiKey={apiKey} events={events} />}
              {tab === "worktrees" && (
                <WorkspacesView
                  apiKey={apiKey}
                  worktrees={worktrees}
                  onRefresh={() => refreshAll()}
                  onRunTrackedJob={parallel.runTrackedJob}
                />
              )}
            </div>
          )}
        </main>
      </div>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent aria-label="ORP Gateway help guide" className="max-w-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h2 className="text-sm font-semibold">ORP Gateway — Quick Help &amp; Login Guide</h2>
              <p className="text-[11px] text-muted-foreground">
                How to connect, pick models, and use every button in the cockpit.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setHelpOpen(false)}>
              Close
            </Button>
          </div>
          <div className="space-y-2.5 text-xs leading-relaxed">
            <div className="rounded-md border border-border bg-muted/40 p-3 space-y-1">
              <div className="font-semibold">1. Initial Login (GATEWAY_API_KEY)</div>
              <p className="text-muted-foreground">
                Run <code className="rounded bg-muted px-1 font-mono">uv run orp-gateway init</code> once, then copy <code className="rounded bg-muted px-1 font-mono">GATEWAY_API_KEY</code> from <code className="rounded bg-muted px-1 font-mono">.env</code> (e.g. <code className="rounded bg-muted px-1 font-mono">grep GATEWAY_API_KEY .env</code>), paste it in the top-right box, and click <strong>Connect</strong>.
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3 space-y-1">
              <div className="font-semibold">2. Models &amp; Chat Playground</div>
              <p className="text-muted-foreground">
                Use the profile dropdown (<code className="font-mono">router/auto</code>, <code className="font-mono">router/coding</code>, <code className="font-mono">router/free</code>) or click <strong>Load Free Models</strong> for <code className="font-mono">$0</code> chat models. Start multiple chats in parallel—active streams keep running when you switch tabs and notify you in the top-bar Bell.
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3 space-y-1">
              <div className="font-semibold">3. Tabs &amp; Buttons</div>
              <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                <li><strong>FinOps Spend:</strong> Toggle <code className="font-mono">$ USD</code> / <code className="font-mono">₹ INR</code>, export CSV/JSON ledger, prune &gt;60d rows, or sync live OpenRouter balance.</li>
                <li><strong>Model Brain:</strong> Click <strong>Urgent Refresh</strong> to rank all live OpenRouter models by category with USD/INR pricing.</li>
                <li><strong>Profiles &amp; Smoke:</strong> Inspect <code className="font-mono">profiles.yaml</code>, UCB1 rankings, and run 4-case smoke tests.</li>
                <li><strong>Guard &amp; IDE:</strong> Run <strong>Doctor</strong> and copy Roo Code / Continue / Hermes setup snippets.</li>
                <li><strong>Parallel Tasks:</strong> Create isolated <code className="font-mono">.worktrees/&lt;task&gt;</code> branches, bind chats via <strong>Bind Task</strong>, and run <code className="font-mono">pytest</code>-gated merges.</li>
              </ul>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={notifOpen} onOpenChange={setNotifOpen}>
        <DialogContent aria-label="Parallel tasks and notifications" className="max-w-lg p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div>
              <h2 className="text-sm font-semibold">Parallel Tasks &amp; Notifications</h2>
              <p className="text-[11px] text-muted-foreground">
                Live background chats, checks, and completion alerts.
              </p>
            </div>
            <div className="flex gap-1.5">
              <Button variant="ghost" size="sm" onClick={parallel.markAllRead}>
                Mark read
              </Button>
              <Button variant="ghost" size="sm" onClick={parallel.clearNotifications}>
                Clear
              </Button>
            </div>
          </div>

          {parallel.runningJobs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-muted-foreground">Running Now</div>
              {parallel.runningJobs.map((j) => (
                <div
                  key={j.id}
                  className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-2.5 py-2 text-xs"
                >
                  <span className="inline-flex items-center gap-2 font-mono">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
                    {j.label}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (j.sessionId) setActiveChatId(j.sessionId);
                      setTab(j.targetTab);
                      setNotifOpen(false);
                    }}
                  >
                    View
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="max-h-72 space-y-1.5 overflow-y-auto">
            {parallel.notifications.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No notifications yet. Parallel chats and checks will notify you here on completion.
              </p>
            ) : (
              parallel.notifications.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-2 text-xs"
                >
                  <div className="flex items-start gap-2">
                    {n.status === "success" ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
                    )}
                    <div>
                      <div className="font-medium">{n.title}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">{n.detail}</div>
                      <div className="text-[10px] text-muted-foreground">{n.timestamp}</div>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (n.sessionId) setActiveChatId(n.sessionId);
                      setTab(n.targetTab);
                      setNotifOpen(false);
                    }}
                  >
                    Open
                  </Button>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={cmdOpen} onOpenChange={setCmdOpen}>
        <DialogContent aria-label="Command palette">
          <Command className="w-full">
            <Command.Input
              autoFocus
              placeholder="Jump to view or action..."
              className="w-full border-b border-border bg-transparent px-4 py-3 text-sm outline-none"
            />
            <Command.List className="max-h-64 overflow-y-auto p-2">
              <Command.Empty className="py-6 text-center text-xs text-muted-foreground">
                No matching commands.
              </Command.Empty>
              {NAV_ITEMS.map((item) => (
                <Command.Item
                  key={item.id}
                  value={item.label}
                  onSelect={() => {
                    setTab(item.id);
                    setCmdOpen(false);
                  }}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-xs hover:bg-accent aria-selected:bg-accent"
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Command.Item>
              ))}
              <Command.Item
                value="Toggle Theme"
                onSelect={() => {
                  setDark((d) => !d);
                  setCmdOpen(false);
                }}
                className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-xs hover:bg-accent aria-selected:bg-accent"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                Toggle Light / Dark Theme
              </Command.Item>
            </Command.List>
          </Command>
        </DialogContent>
      </Dialog>
    </div>
  );
}
