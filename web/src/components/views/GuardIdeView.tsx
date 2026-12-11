import { useState } from "react";
import { Loader2, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { ConnectGuide } from "@/components/ConnectGuide";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { apiFetch, type EventsResponse } from "@/lib/api";

interface DoctorCheck {
  name: string;
  ok: boolean;
  detail: string;
}

interface GuardIdeViewProps {
  apiKey: string;
  events: EventsResponse | null;
  mode?: "setup" | "logs";
}

export function GuardIdeView({ apiKey, events, mode = "setup" }: GuardIdeViewProps) {
  const [checks, setChecks] = useState<DoctorCheck[]>([]);
  const [loopPage, setLoopPage] = useState(0);
  const [reqPage, setReqPage] = useState(0);
  const [busy, setBusy] = useState(false);

  const loopList = events?.loop_events ?? [];
  const pagedLoops = loopList.slice(loopPage * 10, (loopPage + 1) * 10);
  const reqList = events?.requests ?? [];
  const pagedReqs = reqList.slice(reqPage * 10, (reqPage + 1) * 10);

  async function runDoctor() {
    setBusy(true);
    try {
      const res = await apiFetch<{ checks: DoctorCheck[] }>("/api/doctor", apiKey);
      setChecks(res.checks || []);
      toast.success("Environment doctor completed");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={mode === "setup" ? "IDE Setup" : "Doctor & Logs"}
        badge="127.0.0.1:4000"
        description={
          mode === "setup"
            ? "Connect VS Code, Claude Code, Hermes, or any OpenAI/Anthropic SDK to your local gateway."
            : "Local environment diagnostics, Loop Guard events, and metadata-only request logs."
        }
        actions={
          mode === "logs" ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm" disabled={busy} onClick={runDoctor}>
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {busy ? "Checking..." : "Doctor"}
                </Button>
              </TooltipTrigger>
              <TooltipContent>Verify Python, .env keys, port 4000, and SQLite dirs</TooltipContent>
            </Tooltip>
          ) : undefined
        }
      />

      {mode === "setup" ? (
        <ConnectGuide />
      ) : (
        <>
          <Card>
        <CardHeader>
          <CardTitle>Environment Doctor</CardTitle>
          <CardDescription>Verify Python &gt;= 3.11, .env keys, port 4000, and writable SQLite directories.</CardDescription>
        </CardHeader>
        <CardContent>
          {checks.length === 0 ? (
            <EmptyState
              icon={Stethoscope}
              title="Ready to inspect your local environment"
              description="Checks Python >= 3.11, .env keys, port 4000 availability, and writable SQLite/log directories."
              action={
                <Button variant="outline" size="sm" disabled={busy} onClick={runDoctor}>
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {busy ? "Checking..." : "Run Doctor"}
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Check</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {checks.map((c) => (
                  <TableRow key={c.name}>
                    <TableCell className="font-mono">{c.name}</TableCell>
                    <TableCell>
                      <Badge variant={c.ok ? "success" : "destructive"}>
                        {c.ok ? "PASS" : "FAIL"}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-muted-foreground">{c.detail}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Loop Guard Events</CardTitle>
          <CardDescription>Trips after 3 repeated tool-call or edit-diff hashes per session.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>Session</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Repeat Hash</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedLoops.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-6 text-center text-xs text-muted-foreground">
                    No loop guard events — your active sessions are loop-free.
                  </TableCell>
                </TableRow>
              ) : (
                pagedLoops.map((l, idx) => (
                  <TableRow key={`${l.timestamp}-${idx}`}>
                    <TableCell className="font-mono">{l.timestamp}</TableCell>
                    <TableCell className="font-mono">{l.session_id}</TableCell>
                    <TableCell>
                      <Badge variant={l.action === "halted" ? "destructive" : "warning"}>
                        {l.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono">{l.role || "—"}</TableCell>
                    <TableCell className="font-mono text-muted-foreground">{l.repeat_hash}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          {loopList.length > 10 && (
            <PaginationBar
              page={loopPage}
              pageSize={10}
              total={loopList.length}
              onPageChange={setLoopPage}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Requests (Metadata Only)</CardTitle>
          <CardDescription>Prompt and response bodies are never stored in SQLite.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Model</TableHead>
                <TableHead>Input / Output / Cached</TableHead>
                <TableHead>Cost</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedReqs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-6 text-center text-xs text-muted-foreground">
                    No recent requests recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                pagedReqs.map((r, idx) => (
                  <TableRow key={`${r.timestamp}-${idx}`}>
                    <TableCell className="font-mono">{r.timestamp}</TableCell>
                    <TableCell className="font-mono">{r.role}</TableCell>
                    <TableCell className="font-mono">{r.model}</TableCell>
                    <TableCell className="font-mono">
                      {r.prompt_tokens} / {r.completion_tokens} / {r.cached_tokens}{" "}
                      {r.prompt_tokens > 32000 && (
                        <Badge variant="warning" className="ml-1 text-[10px]">
                          High Context
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono">${r.cost_usd.toFixed(4)}</TableCell>
                    <TableCell>
                      <Badge variant={r.status < 400 ? "success" : "destructive"}>{r.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          {reqList.length > 10 && (
            <PaginationBar
              page={reqPage}
              pageSize={10}
              total={reqList.length}
              onPageChange={setReqPage}
            />
          )}
        </CardContent>
      </Card>
        </>
      )}
    </div>
  );
}
