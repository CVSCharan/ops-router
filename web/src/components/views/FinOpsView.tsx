import { useCallback, useEffect, useState } from "react";
import { Activity, Bell, Coins, Database, Download, RefreshCw, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InfoTip, Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  apiFetch,
  authHeaders,
  downloadWithAuth,
  formatCost,
  type CurrencyCode,
  type DailyMetric,
  type FinOpsInsightsResponse,
  type LedgerResponse,
  type SpendResponse,
} from "@/lib/api";
import { useGateway } from "@/lib/useGateway";

interface FinOpsViewProps {
  apiKey: string;
  spend: SpendResponse | null;
  daily: DailyMetric[];
  onRefresh?: () => Promise<void>;
}

export function FinOpsView({ apiKey, spend, daily, onRefresh }: FinOpsViewProps) {
  const { currency, setCurrency } = useGateway();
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

  const spent = spend?.spent_usd ?? 0;
  const soft = spend?.soft_alert_usd ?? 10;
  const cap = spend?.hard_cap_usd ?? 15;
  const pct = Math.min(100, cap > 0 ? (spent / cap) * 100 : 0);
  const cacheShare =
    spend && spend.total_prompt_tokens > 0
      ? Math.round((spend.total_cached_tokens / spend.total_prompt_tokens) * 100)
      : 0;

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

  const orderedDays = [...daily].reverse();
  const maxDayCost = Math.max(0.0001, ...orderedDays.map((d) => d.cost_usd || 0));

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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              Month Spend
              <InfoTip
                label="Budget cap details"
                text={`$${soft.toFixed(2)} Soft Alert sends a Telegram warning; $${cap.toFixed(2)} Hard Cap blocks new paid calls.`}
              />
            </CardTitle>
            <Coins className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono">{formatCost(spent, currency, rate)}</div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className={`h-full transition-all ${spent >= soft ? "bg-amber-500" : "bg-emerald-500"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Soft {formatCost(soft, currency, rate)} · Hard Cap {formatCost(cap, currency, rate)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Total Requests</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono">{spend?.total_requests ?? 0}</div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Month {spend?.month ?? "current"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              Cached Share
              <InfoTip
                label="Prompt cache details"
                text="Percentage of prompt tokens served from provider prompt cache, reducing input cost."
              />
            </CardTitle>
            <Database className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono">{cacheShare}%</div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {(spend?.total_cached_tokens ?? 0).toLocaleString()} cached tokens
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Budget Status</CardTitle>
            <Bell className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <Badge variant={spent >= cap ? "destructive" : spent >= soft ? "warning" : "success"}>
              {spent >= cap ? "HARD CAP" : spent >= soft ? "BUFFER ACTIVE" : "HEALTHY"}
            </Badge>
            <p className="mt-2 text-[11px] text-muted-foreground font-mono">
              {formatCost(Math.max(0, cap - spent), currency, rate)} remaining
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle>OpenRouter Billing Ledger & Telegram Alerts</CardTitle>
            <CardDescription className="font-mono">{liveStatus}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => sendTelegram("/api/actions/test-telegram", "Test Alert")}
                >
                  Test Alert
                </Button>
              </TooltipTrigger>
              <TooltipContent>Send a test alert to your configured Telegram chat</TooltipContent>
            </Tooltip>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => sendTelegram("/api/actions/daily-digest", "Daily Digest")}
            >
              <Send className="h-3.5 w-3.5" />
              Daily Digest
            </Button>
          </div>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Daily Spend (Last 14 Days)</CardTitle>
          <CardDescription>UTC daily spend, cache hit rate, fallbacks, and loop events.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="w-full overflow-x-auto rounded-lg border border-border bg-background/50 p-3">
            {orderedDays.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No daily request telemetry recorded yet.
              </p>
            ) : (
              <svg viewBox="0 0 680 130" className="h-32 w-full min-w-115">
                <line x1="8" y1="100" x2="672" y2="100" className="stroke-border/60" strokeWidth="1" />
                {orderedDays.map((d, idx) => {
                  const slot = 660 / orderedDays.length;
                  const h = Math.max(4, Math.round((d.cost_usd / maxDayCost) * 90));
                  return (
                    <g key={d.date}>
                      <rect
                        x={10 + idx * slot + 3}
                        y={100 - h}
                        width={Math.max(10, slot - 8)}
                        height={h}
                        rx={4}
                        className="fill-emerald-500/80 hover:fill-emerald-400 transition-colors"
                      >
                        <title>{`${d.date}: $${d.cost_usd.toFixed(4)} (${d.requests} reqs)`}</title>
                      </rect>
                      <text
                        x={10 + idx * slot + 3}
                        y={118}
                        fontSize="9"
                        className="fill-muted-foreground font-mono"
                      >
                        {d.date.slice(5)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Requests</TableHead>
                <TableHead>Cost ({currency})</TableHead>
                <TableHead>Cached %</TableHead>
                <TableHead>Fallbacks</TableHead>
                <TableHead>Loops</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {daily.map((d) => (
                <TableRow key={d.date}>
                  <TableCell className="font-mono">{d.date}</TableCell>
                  <TableCell>{d.requests}</TableCell>
                  <TableCell className="font-mono">{formatCost(d.cost_usd, currency, rate)}</TableCell>
                  <TableCell>{d.cache_hit_pct}%</TableCell>
                  <TableCell>{d.fallbacks}</TableCell>
                  <TableCell>{d.loops}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Spend by Role</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead>Requests</TableHead>
                  <TableHead>Cost ({currency})</TableHead>
                  <TableHead>Cached</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(spend?.by_role ?? []).map((r) => (
                  <TableRow key={r.role}>
                    <TableCell className="font-mono">{r.role}</TableCell>
                    <TableCell>{r.requests}</TableCell>
                    <TableCell className="font-mono">{formatCost(r.cost_usd, currency, rate)}</TableCell>
                    <TableCell>{r.cached_tokens}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Spend by Model</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Model</TableHead>
                  <TableHead>Requests</TableHead>
                  <TableHead>Cost ({currency})</TableHead>
                  <TableHead>Cached</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(spend?.by_model ?? []).map((m) => (
                  <TableRow key={m.model}>
                    <TableCell className="font-mono">{m.model}</TableCell>
                    <TableCell>{m.requests}</TableCell>
                    <TableCell className="font-mono">{formatCost(m.cost_usd, currency, rate)}</TableCell>
                    <TableCell>{m.cached_tokens}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>Request Spend Ledger (1–2 Month Live Data)</CardTitle>
            <CardDescription>
              Penny-accurate per-call tokens, OpenRouter generation IDs, export, and retention cleanup.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyCode)}>
              <SelectTrigger className="h-8 w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="USD">$ USD</SelectItem>
                <SelectItem value="INR">₹ INR</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={days}
              onValueChange={(v) => {
                setDays(v);
                setPage(0);
              }}
            >
              <SelectTrigger className="h-8 w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="30">Last 30d</SelectItem>
                <SelectItem value="60">Last 60d</SelectItem>
                <SelectItem value="0">All Rows</SelectItem>
              </SelectContent>
            </Select>
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Filter model / gen ID..."
              className="h-8 w-44 text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={!apiKey}
              onClick={async () => {
                try {
                  await downloadWithAuth(`/api/ledger/export?format=csv&days=${days}`, apiKey, "orp-spend-ledger.csv");
                  toast.success("Exported CSV ledger");
                } catch (err) {
                  toast.error((err as Error).message);
                }
              }}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!apiKey}
              onClick={async () => {
                try {
                  await downloadWithAuth(`/api/ledger/export?format=json&days=${days}`, apiKey, "orp-spend-ledger.json");
                  toast.success("Exported JSON ledger");
                } catch (err) {
                  toast.error((err as Error).message);
                }
              }}
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={!apiKey || busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await apiFetch<{ deleted: number }>("/api/ledger?older_than_days=60", apiKey, {
                        method: "DELETE",
                      });
                      toast.success(`Pruned ${res.deleted} rows older than 60 days`);
                      await loadLedger();
                      if (onRefresh) await onRefresh();
                    } catch (err) {
                      toast.error((err as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Prune &gt;60d
                </Button>
              </TooltipTrigger>
              <TooltipContent>Deletes ledger rows older than 60 days without resetting monthly budget totals</TooltipContent>
            </Tooltip>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary" className="font-mono">
              {ledger?.total ?? 0} calls
            </Badge>
            <Badge variant="outline" className="font-mono">
              Window Total: {formatCost(ledger?.window_cost_usd ?? 0, currency, rate)}
            </Badge>
            <Badge variant="outline" className="font-mono">
              Tokens: {(ledger?.prompt_tokens ?? 0) + (ledger?.completion_tokens ?? 0)}
            </Badge>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time (UTC)</TableHead>
                <TableHead>
                  <span className="inline-flex items-center gap-1">
                    Gen ID
                    <InfoTip
                      label="OpenRouter generation ID"
                      text="OpenRouter generation_id for cross-verifying exact spend on openrouter.ai/activity."
                    />
                  </span>
                </TableHead>
                <TableHead>Role / Model</TableHead>
                <TableHead>Tokens (In / Out / Cache)</TableHead>
                <TableHead>Cost ({currency})</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(ledger?.items ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground">
                    No ledger entries in this window.
                  </TableCell>
                </TableRow>
              ) : (
                (ledger?.items ?? []).map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-[11px]">{row.timestamp.slice(0, 19)}</TableCell>
                    <TableCell className="font-mono text-[11px]" title={row.generation_id ?? ""}>
                      {row.generation_id ? row.generation_id.slice(0, 14) : "—"}
                    </TableCell>
                    <TableCell className="font-mono text-[11px]">
                      <div>{row.role}</div>
                      <div className="text-muted-foreground">{row.model}</div>
                    </TableCell>
                    <TableCell className="font-mono text-[11px]">
                      {row.prompt_tokens} / {row.completion_tokens} / {row.cached_tokens}
                    </TableCell>
                    <TableCell className="font-mono text-[11px]">
                      {formatCost(row.cost_usd, currency, rate)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.status >= 400 ? "destructive" : "success"}>
                        {row.status} · {row.latency_ms}ms
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        aria-label={`Delete ledger row ${row.id}`}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiFetch("/api/ledger", apiKey, {
                              method: "DELETE",
                              body: JSON.stringify({ ids: [row.id] }),
                            });
                            toast.success("Deleted ledger entry");
                            await loadLedger();
                            if (onRefresh) await onRefresh();
                          } catch (err) {
                            toast.error((err as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={ledger?.total ?? 0}
            onPageChange={setPage}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(0);
            }}
            pageSizeOptions={[25, 50, 100]}
          />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Model Reliability &amp; Latency (30d)</CardTitle>
            <CardDescription>
              Daily Burn: {formatCost(insights?.burn_rate.avg_daily_usd ?? 0, currency, rate)}/d · 30d Est.:{" "}
              {formatCost(insights?.burn_rate.projected_month_usd ?? 0, currency, rate)} ·{" "}
              {insights?.burn_rate.days_to_cap != null
                ? `${insights.burn_rate.days_to_cap}d to cap`
                : "—"}
              {" · "}
              {insights?.burn_rate.high_context_count ?? 0} &gt;32k ctx
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Model</TableHead>
                  <TableHead>Requests</TableHead>
                  <TableHead>Avg / p95</TableHead>
                  <TableHead>Errors</TableHead>
                  <TableHead>Fallback</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(insights?.model_reliability ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground">
                      No reliability telemetry yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  (insights?.model_reliability ?? []).slice(0, 10).map((m) => (
                    <TableRow key={m.model}>
                      <TableCell className="font-mono text-[11px]">{m.model}</TableCell>
                      <TableCell className="font-mono">{m.requests}</TableCell>
                      <TableCell className="font-mono text-[11px]">
                        {m.avg_latency_ms}ms / {m.p95_latency_ms}ms
                      </TableCell>
                      <TableCell className="font-mono">{m.error_rate_pct}%</TableCell>
                      <TableCell className="font-mono">{m.fallback_rate_pct}%</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Spend by Client / Mode &amp; Top Sessions (30d)</CardTitle>
            <CardDescription>Separates web-chat, IDE/direct, and top-cost sessions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client / Mode</TableHead>
                  <TableHead>Requests</TableHead>
                  <TableHead>Cost ({currency})</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(insights?.by_mode ?? []).map((m) => (
                  <TableRow key={m.mode}>
                    <TableCell className="font-mono text-xs">{m.mode}</TableCell>
                    <TableCell className="font-mono">{m.requests}</TableCell>
                    <TableCell className="font-mono">{formatCost(m.cost_usd, currency, rate)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {(insights?.top_sessions ?? []).length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Top Session</TableHead>
                    <TableHead>Requests</TableHead>
                    <TableHead>Cost ({currency})</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(insights?.top_sessions ?? []).map((s) => (
                    <TableRow key={s.session_id}>
                      <TableCell className="font-mono text-xs">{s.session_id}</TableCell>
                      <TableCell className="font-mono">{s.requests}</TableCell>
                      <TableCell className="font-mono">{formatCost(s.cost_usd, currency, rate)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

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
