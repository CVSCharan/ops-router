import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCost, type CurrencyCode, type FinOpsInsightsResponse, type SpendResponse } from "@/lib/api";

interface FinOpsInsightsProps {
  spend: SpendResponse | null;
  insights: FinOpsInsightsResponse | null;
  currency: CurrencyCode;
  rate: number;
}

export function FinOpsInsights({ spend, insights, currency, rate }: FinOpsInsightsProps) {
  function exportMarkdownReport() {
    const today = new Date().toISOString().slice(0, 10);
    const lines = [
      `# ORP Gateway FinOps & Reliability Report (${today})`,
      "",
      `- **Month:** ${spend?.month ?? "—"}`,
      `- **Spent:** ${formatCost(spend?.spent_usd ?? 0, currency, rate)} / ${formatCost(spend?.hard_cap_usd ?? 15, currency, rate)}`,
      `- **Total Requests:** ${spend?.total_requests ?? 0} (${spend?.total_cached_tokens ?? 0} cached tokens)`,
      `- **Daily Burn (30d):** ${formatCost(insights?.burn_rate.avg_daily_usd ?? 0, currency, rate)}/day (30d Est: ${formatCost(insights?.burn_rate.projected_month_usd ?? 0, currency, rate)})`,
      "",
      "## Spend by Workspace / Repo (30d)",
      ...(insights?.by_workspace ?? []).map(
        (w) => `- \`${w.workspace}\`: ${w.requests} reqs · ${formatCost(w.cost_usd, currency, rate)}`,
      ),
      "",
      "## Spend by Role",
      ...(spend?.by_role ?? []).map(
        (r) => `- \`${r.role}\`: ${r.requests} reqs · ${formatCost(r.cost_usd, currency, rate)}`,
      ),
      "",
      "## Model Reliability (30d)",
      ...(insights?.model_reliability ?? []).map(
        (m) =>
          `- \`${m.model}\`: ${m.requests} reqs · avg ${m.avg_latency_ms}ms (p95 ${m.p95_latency_ms}ms) · err ${m.error_rate_pct}%`,
      ),
      "",
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orp-finops-report-${today}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-end">
        <Button variant="outline" size="sm" onClick={exportMarkdownReport}>
          <Download className="mr-1.5 h-3.5 w-3.5" />
          Export Report (.md)
        </Button>
      </div>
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
            {(insights?.by_workspace ?? []).length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Workspace / Repo</TableHead>
                    <TableHead>Requests</TableHead>
                    <TableHead>Cost ({currency})</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(insights?.by_workspace ?? []).map((w) => (
                    <TableRow key={w.workspace}>
                      <TableCell className="font-mono text-xs">{w.workspace}</TableCell>
                      <TableCell className="font-mono">{w.requests}</TableCell>
                      <TableCell className="font-mono">{formatCost(w.cost_usd, currency, rate)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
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
    </div>
  );
}
