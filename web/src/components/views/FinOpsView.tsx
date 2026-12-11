import { useState } from "react";
import { Activity, Bell, Coins, Database, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch, type DailyMetric, type SpendResponse } from "@/lib/api";

interface FinOpsViewProps {
  apiKey: string;
  spend: SpendResponse | null;
  daily: DailyMetric[];
}

export function FinOpsView({ apiKey, spend, daily }: FinOpsViewProps) {
  const [liveStatus, setLiveStatus] = useState<string>(
    "Click 'Sync OpenRouter Balance' to reconcile local SQLite spend with OpenRouter /api/v1/key.",
  );
  const [busy, setBusy] = useState(false);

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

  const orderedDays = [...daily].reverse();
  const maxDayCost = Math.max(0.0001, ...orderedDays.map((d) => d.cost_usd || 0));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Month Spend</CardTitle>
            <Coins className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono">${spent.toFixed(4)}</div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className={`h-full transition-all ${spent >= soft ? "bg-amber-500" : "bg-emerald-500"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Soft ${soft.toFixed(2)} · Hard Cap ${cap.toFixed(2)}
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
            <CardTitle className="text-xs font-medium text-muted-foreground">Cached Share</CardTitle>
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
              ${Math.max(0, cap - spent).toFixed(4)} remaining
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>OpenRouter Billing Ledger & Telegram Alerts</CardTitle>
            <CardDescription className="mt-1 font-mono">{liveStatus}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={syncOpenRouterBalance}>
              <RefreshCw className="h-3.5 w-3.5" />
              Sync OpenRouter Balance
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => sendTelegram("/api/actions/test-telegram", "Test Alert")}
            >
              <Bell className="h-3.5 w-3.5" />
              Test Telegram Alert
            </Button>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => sendTelegram("/api/actions/daily-digest", "Daily Digest")}
            >
              <Send className="h-3.5 w-3.5" />
              Send Daily Digest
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
              <svg viewBox="0 0 680 130" className="h-32 w-full min-w-[460px]">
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
                        className="fill-primary/85 hover:fill-primary transition-colors"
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
                <TableHead>Cost (USD)</TableHead>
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
                  <TableCell className="font-mono">${d.cost_usd.toFixed(4)}</TableCell>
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
                  <TableHead>Reqs</TableHead>
                  <TableHead>Cost</TableHead>
                  <TableHead>Cached</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(spend?.by_role ?? []).map((r) => (
                  <TableRow key={r.role}>
                    <TableCell className="font-mono">{r.role}</TableCell>
                    <TableCell>{r.requests}</TableCell>
                    <TableCell className="font-mono">${r.cost_usd.toFixed(4)}</TableCell>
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
                  <TableHead>Reqs</TableHead>
                  <TableHead>Cost</TableHead>
                  <TableHead>Cached</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(spend?.by_model ?? []).map((m) => (
                  <TableRow key={m.model}>
                    <TableCell className="font-mono">{m.model}</TableCell>
                    <TableCell>{m.requests}</TableCell>
                    <TableCell className="font-mono">${m.cost_usd.toFixed(4)}</TableCell>
                    <TableCell>{m.cached_tokens}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
