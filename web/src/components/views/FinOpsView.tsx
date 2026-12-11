import { useCallback, useEffect, useState } from "react";
import { BarChart3, LayoutDashboard, ListOrdered, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { FinOpsInsights } from "@/components/finops/FinOpsInsights";
import { FinOpsLedger } from "@/components/finops/FinOpsLedger";
import { FinOpsOverview } from "@/components/finops/FinOpsOverview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  apiFetch,
  authHeaders,
  formatCost,
  type DailyMetric,
  type FinOpsInsightsResponse,
  type LedgerResponse,
  type SpendResponse,
  type SpendSubTab,
} from "@/lib/api";
import { useGateway } from "@/lib/useGateway";

interface FinOpsViewProps {
  apiKey: string;
  spend: SpendResponse | null;
  daily: DailyMetric[];
  onRefresh?: () => Promise<void>;
}

export function FinOpsView({ apiKey, spend, daily, onRefresh }: FinOpsViewProps) {
  const { currency, setCurrency, spendSubTab, setSpendSubTab } = useGateway();
  const [liveStatus, setLiveStatus] = useState<string>(
    "Click 'Sync OpenRouter Balance' to reconcile local SQLite spend with OpenRouter /api/v1/key.",
  );
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState("60");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [ledger, setLedger] = useState<LedgerResponse | null>(null);
  const [insights, setInsights] = useState<FinOpsInsightsResponse | null>(null);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [softInput, setSoftInput] = useState("10");
  const [capInput, setCapInput] = useState("15");
  const [budgetSaving, setBudgetSaving] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!apiKey) return;
    let active = true;
    const ctrl = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/analytics/insights?days=30", {
          headers: authHeaders(apiKey),
          signal: ctrl.signal,
        });
        if (res.ok && active) {
          setInsights((await res.json()) as FinOpsInsightsResponse);
        }
      } catch {
        // ignore abort / disconnect
      }
    })();
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [apiKey]);

  const loadLedger = useCallback(
    async (signal?: AbortSignal) => {
      if (!apiKey) return;
      try {
        const qs = new URLSearchParams({
          days,
          limit: String(pageSize),
          offset: String(page * pageSize),
        });
        if (debouncedSearch) qs.set("search", debouncedSearch);
        const res = await fetch(`/api/ledger?${qs.toString()}`, {
          headers: authHeaders(apiKey),
          signal,
        });
        if (res.ok) {
          setLedger((await res.json()) as LedgerResponse);
        }
      } catch {
        // ignore abort / disconnect
      }
    },
    [apiKey, days, page, pageSize, debouncedSearch],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void (async () => {
      await loadLedger(ctrl.signal);
    })();
    return () => ctrl.abort();
  }, [loadLedger]);

  const rate = ledger?.usd_inr_rate ?? 84.5;
  const soft = spend?.soft_alert_usd ?? 10;
  const cap = spend?.hard_cap_usd ?? 15;

  async function syncOpenRouterBalance() {
    setBusy(true);
    try {
      const data = await apiFetch<SpendResponse>("/api/spend?live=true", apiKey);
      const k = data.openrouter_key;
      if (k) {
        setLiveStatus(
          `OpenRouter Live: total=$${k.usage ?? 0} | monthly=$${k.usage_monthly ?? 0} | limit=$${k.limit ?? "none"} | remaining=$${k.limit_remaining ?? "n/a"}`,
        );
        toast.success("Synced OpenRouter billing ledger");
      } else {
        setLiveStatus("OpenRouter key info unavailable (check OPENROUTER_API_KEY).");
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendTelegram(endpoint: string, label: string) {
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; detail: string }>(endpoint, apiKey, {
        method: "POST",
      });
      if (res.ok) {
        toast.success(`${label} sent to Telegram`);
        setLiveStatus(`${label} sent successfully.`);
      } else {
        toast.warning(`${label} not sent: ${res.detail}`);
        setLiveStatus(`${label}: ${res.detail}`);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveBudget() {
    const s = Number.parseFloat(softInput);
    const c = Number.parseFloat(capInput);
    if (!Number.isFinite(s) || !Number.isFinite(c) || s <= 0 || c <= 0 || s > c || c > 10000) {
      toast.error("Enter valid amounts: 0 < Soft Alert <= Hard Cap <= $10,000");
      return;
    }
    setBudgetSaving(true);
    try {
      const res = await apiFetch<{ soft_alert_usd: number; hard_cap_usd: number; warning?: string | null }>(
        "/api/budget",
        apiKey,
        {
          method: "PUT",
          body: JSON.stringify({
            soft_alert_usd: s,
            hard_cap_usd: c,
            check_openrouter: true,
          }),
        },
      );
      toast.success(`Budget updated: $${res.soft_alert_usd.toFixed(2)} soft / $${res.hard_cap_usd.toFixed(2)} cap`);
      if (res.warning) {
        toast.warning(res.warning);
      }
      setBudgetOpen(false);
      if (onRefresh) await onRefresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBudgetSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="FinOps Spend"
        badge={`$${cap.toFixed(0)}/MO CAP`}
        description="Track monthly budget caps, OpenRouter balance reconciliation, burn rate, and per-call spend."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!apiKey}
                  onClick={() => {
                    setSoftInput(soft.toFixed(2));
                    setCapInput(cap.toFixed(2));
                    setBudgetOpen(true);
                  }}
                >
                  Budget
                </Button>
              </TooltipTrigger>
              <TooltipContent>Adjust monthly soft &amp; hard USD budget caps</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm" disabled={busy} onClick={syncOpenRouterBalance}>
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                  Sync Balance
                </Button>
              </TooltipTrigger>
              <TooltipContent>Reconcile local SQLite spend against OpenRouter /api/v1/key</TooltipContent>
            </Tooltip>
          </div>
        }
      />

      <Tabs value={spendSubTab} onValueChange={(v) => setSpendSubTab(v as SpendSubTab)} className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview" className="gap-1.5">
            <LayoutDashboard className="h-3.5 w-3.5" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="ledger" className="gap-1.5">
            <ListOrdered className="h-3.5 w-3.5" />
            Spend Ledger
          </TabsTrigger>
          <TabsTrigger value="insights" className="gap-1.5">
            <BarChart3 className="h-3.5 w-3.5" />
            Breakdowns
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-0">
          <FinOpsOverview
            spend={spend}
            daily={daily}
            currency={currency}
            rate={rate}
            liveStatus={liveStatus}
            busy={busy}
            onSendTelegram={sendTelegram}
          />
        </TabsContent>

        <TabsContent value="ledger" className="mt-0">
          <FinOpsLedger
            apiKey={apiKey}
            currency={currency}
            setCurrency={setCurrency}
            rate={rate}
            days={days}
            setDays={setDays}
            search={search}
            setSearch={setSearch}
            page={page}
            setPage={setPage}
            pageSize={pageSize}
            setPageSize={setPageSize}
            ledger={ledger}
            busy={busy}
            setBusy={setBusy}
            onReloadLedger={() => loadLedger()}
            onRefresh={onRefresh}
          />
        </TabsContent>

        <TabsContent value="insights" className="mt-0">
          <FinOpsInsights spend={spend} insights={insights} currency={currency} rate={rate} />
        </TabsContent>
      </Tabs>

      <Dialog open={budgetOpen} onOpenChange={setBudgetOpen}>
        <DialogContent aria-label="Adjust monthly budget caps" className="max-w-md p-5 space-y-4">
          <div className="space-y-1 border-b border-border pb-3">
            <h3 className="text-sm font-semibold">Adjust Monthly Budget Caps</h3>
            <p className="text-xs text-muted-foreground">
              Updates .env and live gateway limits immediately without resetting this month&apos;s spend.
            </p>
          </div>
          <div className="space-y-2">
            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Quick Presets (Soft / Hard Cap)
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: "Starter", s: "3.00", c: "5.00" },
                { label: "Solo", s: "10.00", c: "15.00" },
                { label: "Pro", s: "24.00", c: "30.00" },
                { label: "Team", s: "80.00", c: "100.00" },
              ].map((p) => (
                <Button
                  key={p.label}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSoftInput(p.s);
                    setCapInput(p.c);
                  }}
                  className="h-auto flex-col gap-0.5 py-1.5 text-[11px]"
                >
                  <span className="font-medium">{p.label}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    ${Number(p.s)} / ${Number(p.c)}
                  </span>
                </Button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Soft Alert (USD)
              </span>
              <Input
                type="number"
                step="0.5"
                min="0.5"
                value={softInput}
                onChange={(e) => setSoftInput(e.target.value)}
                aria-label="Soft alert USD"
                className="font-mono text-xs"
              />
              <p className="font-mono text-[10px] text-muted-foreground">
                ≈ {formatCost(Number.parseFloat(softInput) || 0, "INR", rate)}
              </p>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Hard Cap (USD)
              </span>
              <Input
                type="number"
                step="1"
                min="1"
                value={capInput}
                onChange={(e) => setCapInput(e.target.value)}
                aria-label="Hard cap USD"
                className="font-mono text-xs"
              />
              <p className="font-mono text-[10px] text-muted-foreground">
                ≈ {formatCost(Number.parseFloat(capInput) || 0, "INR", rate)}
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={() => setBudgetOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={budgetSaving} onClick={() => void saveBudget()}>
              {budgetSaving ? "Saving..." : "Save Budget"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
