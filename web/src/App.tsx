import { useCallback, useEffect, useState } from "react";
import { Command } from "cmdk";
import {
  Activity,
  GitBranch,
  KeyRound,
  Layers,
  Menu,
  MessageSquare,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  Terminal,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  type ProfileEntry,
  type SpendResponse,
  type WorktreeItem,
} from "@/lib/api";

type TabId = "chat" | "spend" | "profiles" | "ide" | "worktrees";

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof MessageSquare }> = [
  { id: "chat", label: "Chat Playground", icon: MessageSquare },
  { id: "spend", label: "FinOps Spend", icon: Activity },
  { id: "profiles", label: "Profiles & Smoke", icon: Layers },
  { id: "ide", label: "Guard & IDE", icon: ShieldCheck },
  { id: "worktrees", label: "Workspaces", icon: GitBranch },
];

export default function App() {
  const [tab, setTab] = useState<TabId>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(true);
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
  const [worktrees, setWorktrees] = useState<WorktreeItem[]>([]);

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
      const k = (overrideKey ?? apiKey).trim();
      if (!k) {
        setConnected(false);
        return;
      }
      try {
        const [sp, prof, ev, ban, fm, dy, wt] = await Promise.all([
          apiFetch<SpendResponse>("/api/spend", k),
          apiFetch<{ profiles: Record<string, ProfileEntry> }>("/api/profiles", k),
          apiFetch<EventsResponse>("/api/events", k),
          apiFetch<{ rankings: Record<string, Array<{ model: string; ucb_score: number; mean_reward: number; pulls: number }>> }>("/api/bandit", k),
          apiFetch<{ models: FreeModel[] }>("/api/free-models", k),
          apiFetch<{ days: DailyMetric[] }>("/api/analytics/daily?days=14", k),
          apiFetch<{ worktrees: WorktreeItem[] }>("/api/worktrees", k),
        ]);
        setSpend(sp);
        setProfiles(prof.profiles || {});
        setEvents(ev);
        setRankings(ban.rankings || {});
        setFreeModels(fm.models || []);
        setDaily(dy.days || []);
        setWorktrees(wt.worktrees || []);
        setConnected(true);
      } catch (err) {
        setConnected(false);
        toast.error(`Auth/API error: ${(err as Error).message}`);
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
    refreshAll(clean);
  }

  async function refreshFreeModels() {
    const res = await apiFetch<{ models: FreeModel[] }>("/api/free-models?refresh=true", apiKey);
    setFreeModels(res.models || []);
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === tab);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Toaster richColors position="bottom-right" />

      {sidebarOpen && (
        <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-card/60">
          <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight">ORP Gateway</div>
              <div className="text-[10px] font-mono text-muted-foreground">127.0.0.1:4000</div>
            </div>
          </div>

          <nav className="flex-1 space-y-1 p-2.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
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
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="flex w-full items-center justify-between rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5" />
                Quick Jump
              </span>
              <kbd className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono">Ctrl K</kbd>
            </button>
          </div>
        </aside>
      )}

      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-14 items-center justify-between gap-3 border-b border-border bg-card/40 px-4">
          <div className="flex items-center gap-2.5">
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
            <Badge variant={connected ? "secondary" : "outline"} className="text-[11px]">
              {connected ? "Connected" : "Not connected"}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex items-center">
              <KeyRound className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleConnect()}
                placeholder="GATEWAY_API_KEY"
                className="h-8 w-52 pl-8 font-mono text-xs"
              />
            </div>
            <Button size="sm" onClick={handleConnect}>
              Connect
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

        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          {tab === "chat" && (
            <ChatView
              apiKey={apiKey}
              freeModels={freeModels}
              onRefreshFree={refreshFreeModels}
              onAfterTurn={() => refreshAll()}
            />
          )}
          {tab === "spend" && <FinOpsView apiKey={apiKey} spend={spend} daily={daily} />}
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
            <WorkspacesView apiKey={apiKey} worktrees={worktrees} onRefresh={() => refreshAll()} />
          )}
        </main>
      </div>

      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-24"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-xl border border-border bg-popover shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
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
          </div>
        </div>
      )}
    </div>
  );
}
