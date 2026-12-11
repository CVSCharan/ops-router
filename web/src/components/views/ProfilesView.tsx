import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InfoTip, Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { apiFetch, type EventsResponse, type ProfileEntry } from "@/lib/api";

interface BanditItem {
  model: string;
  ucb_score: number;
  mean_reward: number;
  pulls: number;
}

interface ProfilesViewProps {
  apiKey: string;
  profiles: Record<string, ProfileEntry>;
  events: EventsResponse | null;
  rankings: Record<string, BanditItem[]>;
  onRefresh: () => Promise<void>;
}

export function ProfilesView({
  apiKey,
  profiles,
  events,
  rankings,
  onRefresh,
}: ProfilesViewProps) {
  const [smokeModel, setSmokeModel] = useState("");
  const [smokePage, setSmokePage] = useState(0);
  const [busy, setBusy] = useState(false);
  const smokeRuns = events?.smoke_runs ?? [];
  const pagedSmoke = smokeRuns.slice(smokePage * 10, (smokePage + 1) * 10);

  async function runSmokeTest() {
    const model = smokeModel.trim();
    if (!model) {
      toast.warning("Enter an OpenRouter model ID first.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ passed: boolean }>("/api/actions/smoke-test", apiKey, {
        method: "POST",
        body: JSON.stringify({ model }),
      });
      if (res.passed) {
        toast.success(`Smoke test PASSED for ${model}`);
      } else {
        toast.error(`Smoke test FAILED for ${model}`);
      }
      await onRefresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function syncCatalog() {
    setBusy(true);
    try {
      const res = await apiFetch<{ model_count?: number }>("/api/actions/sync-models", apiKey, {
        method: "POST",
      });
      toast.success(`Catalog synced (${res.model_count ?? 0} models checked)`);
      await onRefresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Profiles & Smoke"
        badge="ROUTING & GATES"
        description="Inspect virtual routing profiles, run the 4-case smoke gate, and review UCB1 bandit rankings."
      />
      <Card>
        <CardHeader>
          <CardTitle>Virtual Routing Profiles (config/profiles.yaml)</CardTitle>
          <CardDescription>
            Coding and planning routes stay strictly on vetted models with reliability-first fallbacks.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Profile</TableHead>
                <TableHead>Primary Model</TableHead>
                <TableHead>Fallbacks</TableHead>
                <TableHead>Max Tokens</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(profiles).map(([name, cfg]) => (
                <TableRow key={name}>
                  <TableCell>
                    <Badge variant="secondary" className="font-mono">
                      {name}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono">{cfg.model}</TableCell>
                  <TableCell className="font-mono text-muted-foreground">
                    {(cfg.fallbacks || []).join(", ") || "—"}
                  </TableCell>
                  <TableCell className="font-mono">{cfg.max_tokens}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle>4-Case Smoke-Test Promotion Gate</CardTitle>
            <CardDescription>
              Validate tool_call, diff_edit, json_mode, and reasoning before promoting any model.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <InfoTip
              label="Candidate slug help"
              text="Paste any OpenRouter model slug (e.g. anthropic/claude-sonnet-4) from Model Brain or openrouter.ai/models."
            />
            <Input
              value={smokeModel}
              onChange={(e) => setSmokeModel(e.target.value)}
              placeholder="e.g. anthropic/claude-sonnet-4"
              aria-label="Candidate model slug"
              className="h-8 w-64 font-mono text-xs"
            />
            <Button size="sm" disabled={busy} onClick={runSmokeTest}>
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {busy ? "Testing..." : "Smoke Test"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Model</TableHead>
                <TableHead>Tool Call</TableHead>
                <TableHead>Diff Edit</TableHead>
                <TableHead>JSON Mode</TableHead>
                <TableHead>Reasoning</TableHead>
                <TableHead>Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedSmoke.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-6 text-center text-xs text-muted-foreground">
                    No smoke tests run yet. Enter a candidate model above and click Run Smoke Test.
                  </TableCell>
                </TableRow>
              ) : (
                pagedSmoke.map((r, i) => (
                  <TableRow key={`${r.model}-${i}`}>
                    <TableCell className="font-mono">{r.model}</TableCell>
                    <TableCell>{r.tool_call_ok ? "PASS" : "FAIL"}</TableCell>
                    <TableCell>{r.diff_edit_ok ? "PASS" : "FAIL"}</TableCell>
                    <TableCell>{r.json_mode_ok ? "PASS" : "FAIL"}</TableCell>
                    <TableCell>{r.reasoning_ok ? "PASS" : "FAIL"}</TableCell>
                    <TableCell>
                      <Badge variant={r.passed ? "success" : "destructive"}>
                        {r.passed ? "PASS" : "FAIL"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          {smokeRuns.length > 10 && (
            <PaginationBar
              page={smokePage}
              pageSize={10}
              total={smokeRuns.length}
              onPageChange={setSmokePage}
            />
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              UCB1 Bandit Rankings (Telemetry Feedback)
              <InfoTip
                label="UCB1 bandit explanation"
                text="Upper Confidence Bound score balancing historical success rate, latency, and cost per role."
              />
            </CardTitle>
            <CardDescription>
              Higher UCB score means stronger observed reliability and cost-efficiency for that role.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>UCB</TableHead>
                  <TableHead>Reward</TableHead>
                  <TableHead>Pulls</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Object.keys(rankings).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-xs text-muted-foreground">
                      No telemetry rankings yet — scores populate automatically as requests complete.
                    </TableCell>
                  </TableRow>
                ) : (
                  Object.entries(rankings).flatMap(([role, items]) =>
                    items.map((it) => (
                      <TableRow key={`${role}-${it.model}`}>
                        <TableCell className="font-mono">{role}</TableCell>
                        <TableCell className="font-mono">{it.model}</TableCell>
                        <TableCell className="font-mono">{it.ucb_score.toFixed(4)}</TableCell>
                        <TableCell className="font-mono">{it.mean_reward.toFixed(4)}</TableCell>
                        <TableCell>{it.pulls}</TableCell>
                      </TableRow>
                    )),
                  )
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Catalog Snapshots</CardTitle>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  disabled={busy}
                  aria-label="Sync OpenRouter catalog"
                  className="h-8 w-8"
                  onClick={syncCatalog}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Check OpenRouter for new models &amp; price changes</TooltipContent>
            </Tooltip>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Models</TableHead>
                  <TableHead>Diff Summary</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(events?.catalog_snapshots ?? []).map((s, idx) => (
                  <TableRow key={`${s.timestamp}-${idx}`}>
                    <TableCell className="font-mono">{s.timestamp}</TableCell>
                    <TableCell>{s.model_count}</TableCell>
                    <TableCell>{s.diff_summary}</TableCell>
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
