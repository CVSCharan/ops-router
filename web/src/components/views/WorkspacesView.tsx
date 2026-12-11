import { useState } from "react";
import { GitBranch, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { apiFetch, formatCost, type TabId, type WorktreeItem } from "@/lib/api";
import { useGateway } from "@/lib/useGateway";

interface WorkspacesViewProps {
  apiKey: string;
  worktrees: WorktreeItem[];
  onRefresh: () => Promise<void>;
  onRunTrackedJob?: <T>(opts: {
    label: string;
    kind: "check" | "sync";
    targetTab: TabId;
    fn: () => Promise<{ ok: boolean; detail: string; data?: T }>;
  }) => Promise<T | undefined>;
}

export function WorkspacesView({
  apiKey,
  worktrees,
  onRefresh,
  onRunTrackedJob,
}: WorkspacesViewProps) {
  const { currency, masterBrain } = useGateway();
  const [task, setTask] = useState("");
  const [base, setBase] = useState("main");
  const [diffTitle, setDiffTitle] = useState("Diff Preview");
  const [diffText, setDiffText] = useState("Select Diff on an active worktree to inspect changes.");
  const [busy, setBusy] = useState(false);

  async function createWorktree() {
    const clean = task.trim();
    if (!clean) {
      toast.warning("Enter a task slug (e.g. feat-auth).");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ task: string; path: string }>("/api/worktrees", apiKey, {
        method: "POST",
        body: JSON.stringify({ task: clean, base: base.trim() || "main" }),
      });
      toast.success(`Created worktree ${res.task}`);
      setTask("");
      await onRefresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function previewDiff(slug: string) {
    try {
      const res = await apiFetch<{ diff_stat: string; working_tree: string }>(
        `/api/worktrees/${encodeURIComponent(slug)}/diff`,
        apiKey,
      );
      setDiffTitle(`Diff Preview: ${slug}`);
      setDiffText(`${res.diff_stat}\n\nWorking tree:\n${res.working_tree}`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function mergeWorktree(slug: string) {
    setBusy(true);
    try {
      const exec = async () => {
        const res = await apiFetch<{ ok: boolean; detail: string }>(
          `/api/worktrees/${encodeURIComponent(slug)}/merge`,
          apiKey,
          { method: "POST" },
        );
        return { ok: res.ok, detail: res.detail, data: res };
      };
      if (onRunTrackedJob) {
        await onRunTrackedJob({
          label: `Worktree Test & Merge (${slug})`,
          kind: "check",
          targetTab: "chat",
          fn: exec,
        });
      } else {
        const res = await exec();
        if (res.ok) toast.success(res.detail);
        else toast.error(res.detail);
        await onRefresh();
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeWorktree(slug: string) {
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; detail: string }>(
        `/api/worktrees/${encodeURIComponent(slug)}`,
        apiKey,
        { method: "DELETE" },
      );
      if (res.ok) toast.success(res.detail);
      else toast.error(res.detail);
      await onRefresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Create Isolated Git Worktree</CardTitle>
          <CardDescription>
            Isolate parallel coding tasks on agent/&lt;task&gt; branches. Select a worktree in Chat Playground to bind spend and run pytest before merging.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Input
            value={task}
            onChange={(e) => setTask(e.target.value)}
            placeholder="Task slug (e.g. feat-auth)"
            aria-label="Worktree task slug"
            className="w-60 font-mono text-xs"
          />
          <Input
            value={base}
            onChange={(e) => setBase(e.target.value)}
            placeholder="Base branch"
            aria-label="Worktree base branch"
            className="w-32 font-mono text-xs"
          />
          <Button size="sm" disabled={busy} onClick={createWorktree}>
            Create Worktree
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Active Worktrees</CardTitle>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Refresh worktrees"
                className="h-8 w-8"
                onClick={onRefresh}
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Refresh active worktrees</TooltipContent>
          </Tooltip>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Task</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>Requests</TableHead>
                <TableHead>Cost ({currency})</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {worktrees.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground py-6">
                    No active worktrees yet. Create one above to isolate a coding task.
                  </TableCell>
                </TableRow>
              ) : (
                worktrees.map((w) => (
                  <TableRow key={w.task}>
                    <TableCell className="font-mono font-medium">{w.task}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono gap-1">
                        <GitBranch className="h-3 w-3" />
                        {w.branch}
                      </Badge>
                    </TableCell>
                    <TableCell>{w.requests}</TableCell>
                    <TableCell className="font-mono">{formatCost(w.cost_usd, currency, masterBrain?.usd_inr_rate ?? 84.5)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => previewDiff(w.task)}>
                          Diff
                        </Button>
                        <Button size="sm" disabled={busy} onClick={() => mergeWorktree(w.task)}>
                          {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                          Test &amp; Merge
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={busy}
                          onClick={() => removeWorktree(w.task)}
                        >
                          Remove
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{diffTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <pre className="overflow-x-auto rounded-lg border border-border bg-background/70 p-3 font-mono text-xs leading-relaxed">
            {diffText}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
