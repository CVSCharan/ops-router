import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  apiFetch,
  getStoredKey,
  setStoredKey,
  type CurrencyCode,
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
import { GatewayContext, type BanditRankings } from "@/lib/useGateway";
import { useParallelTasks } from "@/lib/useParallelTasks";

const VALID_TABS = new Set<TabId>(["chat", "spend", "brain", "profiles", "ide"]);

function readTabFromHash(): TabId {
  if (typeof window === "undefined") return "chat";
  const raw = window.location.hash.replace(/^#/, "") as TabId;
  return VALID_TABS.has(raw) ? raw : "chat";
}

function readStoredCurrency(): CurrencyCode {
  if (typeof window === "undefined") return "USD";
  return localStorage.getItem("orp_currency") === "INR" ? "INR" : "USD";
}

export function GatewayProvider({ children }: { children: ReactNode }) {
  const [tab, setTabState] = useState<TabId>(readTabFromHash);
  const [currency, setCurrencyState] = useState<CurrencyCode>(readStoredCurrency);
  const [apiKey, setApiKey] = useState<string>(() => getStoredKey());
  const [keyInput, setKeyInput] = useState<string>(() => getStoredKey());
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [spend, setSpend] = useState<SpendResponse | null>(null);
  const [daily, setDaily] = useState<DailyMetric[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ProfileEntry>>({});
  const [events, setEvents] = useState<EventsResponse | null>(null);
  const [rankings, setRankings] = useState<BanditRankings>({});
  const [freeModels, setFreeModels] = useState<FreeModel[]>([]);
  const [masterBrain, setMasterBrain] = useState<MasterBrainResponse | null>(null);
  const [worktrees, setWorktrees] = useState<WorktreeItem[]>([]);
  const [activeChatId, setActiveChatId] = useState("web-ui-1");
  const [selectedChatModel, setSelectedChatModel] = useState("router/auto");

  const setTab = useCallback((next: TabId) => {
    setTabState(next);
    if (typeof window !== "undefined" && window.location.hash !== `#${next}`) {
      window.location.hash = next;
    }
  }, []);

  const setCurrency = useCallback((next: CurrencyCode) => {
    setCurrencyState(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("orp_currency", next);
    }
  }, []);

  useEffect(() => {
    const onHash = () => setTabState(readTabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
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
          apiFetch<{ rankings: BanditRankings }>("/api/bandit", k),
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
    let active = true;
    void (async () => {
      if (active) await refreshAll();
    })();
    return () => {
      active = false;
    };
  }, [refreshAll]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") {
        void refreshHealth();
      }
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshHealth();
      }
    }, 30_000);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refreshHealth]);

  const parallel = useParallelTasks(() => refreshAll());

  const refreshFreeModels = useCallback(async () => {
    if (!apiKey) return;
    const [res, mb] = await Promise.all([
      apiFetch<{ models: FreeModel[] }>("/api/free-models?refresh=true", apiKey),
      apiFetch<MasterBrainResponse>("/api/master-brain/refresh", apiKey, { method: "POST" }),
    ]);
    setFreeModels(res.models || []);
    setMasterBrain(mb);
  }, [apiKey]);

  return (
    <GatewayContext.Provider
      value={{
        tab,
        setTab,
        currency,
        setCurrency,
        apiKey,
        setApiKey,
        keyInput,
        setKeyInput,
        connected,
        connecting,
        health,
        spend,
        daily,
        profiles,
        events,
        rankings,
        freeModels,
        masterBrain,
        setMasterBrain,
        worktrees,
        activeChatId,
        setActiveChatId,
        selectedChatModel,
        setSelectedChatModel,
        refreshAll,
        refreshFreeModels,
        parallel,
      }}
    >
      {children}
    </GatewayContext.Provider>
  );
}
