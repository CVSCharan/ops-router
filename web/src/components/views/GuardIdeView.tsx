import { useState } from "react";
import { Copy, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch, type EventsResponse } from "@/lib/api";

interface DoctorCheck {
  name: string;
  ok: boolean;
  detail: string;
}

interface GuardIdeViewProps {
  apiKey: string;
  events: EventsResponse | null;
}

const IDE_SNIPPET = `Base URL: http://127.0.0.1:4000/v1
API Key:  <your GATEWAY_API_KEY from .env>

Roo Code Architect    -> router/plan
Roo Code Code         -> router/coding
Roo Code Ask          -> router/fast (or router/free)
Continue Autocomplete -> router/autocomplete`;

export function GuardIdeView({ apiKey, events }: GuardIdeViewProps) {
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
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Environment Doctor</CardTitle>
              <CardDescription>Verify Python, .env key, and SQLite directories.</CardDescription>
            </div>
            <Button variant="outline" size="sm" disabled={busy} onClick={runDoctor}>
              <Stethoscope className={`h-3.5 w-3.5 ${busy ? "animate-pulse" : ""}`} />
              {busy ? "Checking..." : "Run Doctor"}
            </Button>
          </CardHeader>
          <CardContent>
            {checks.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Click Run Doctor to inspect local environment health.
              </p>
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
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Connect VS Code & Agent Harnesses</CardTitle>
              <CardDescription>Roo Code, Continue, Cline, Aider, and Hermes Agent.</CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText("http://127.0.0.1:4000/v1");
                toast.success("Copied Base URL to clipboard");
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Base URL
            </Button>
          </CardHeader>
          <CardContent>
            <pre className="overflow-x-auto rounded-lg border border-border bg-background/70 p-3 font-mono text-xs leading-relaxed">
              {IDE_SNIPPET}
            </pre>
          </CardContent>
        </Card>
      </div>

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
              {pagedLoops.map((l, idx) => (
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
              ))}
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
              {pagedReqs.map((r, idx) => (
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
              ))}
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
    </div>
  );
}
