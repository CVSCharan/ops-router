import { useMemo, useState } from "react";
import { Calculator, Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/ui/pagination-bar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InfoTip, Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  apiFetch,
  downloadWithAuth,
  formatCost,
  type CurrencyCode,
  type LedgerItem,
  type LedgerResponse,
} from "@/lib/api";
import { useGateway } from "@/lib/useGateway";

interface FinOpsLedgerProps {
  apiKey: string;
  currency: CurrencyCode;
  setCurrency: (next: CurrencyCode) => void;
  rate: number;
  days: string;
  setDays: (next: string) => void;
  search: string;
  setSearch: (next: string) => void;
  page: number;
  setPage: (next: number) => void;
  pageSize: number;
  setPageSize: (next: number) => void;
  ledger: LedgerResponse | null;
  busy: boolean;
  setBusy: (next: boolean) => void;
  onReloadLedger: () => Promise<void>;
  onRefresh?: () => Promise<void>;
}

export function FinOpsLedger({
  apiKey,
  currency,
  setCurrency,
  rate,
  days,
  setDays,
  search,
  setSearch,
  page,
  setPage,
  pageSize,
  setPageSize,
  ledger,
  busy,
  setBusy,
  onReloadLedger,
  onRefresh,
}: FinOpsLedgerProps) {
  const { masterBrain } = useGateway();
  const [simRow, setSimRow] = useState<LedgerItem | null>(null);

  const simCandidates = useMemo(() => {
    const codeTop = masterBrain?.categories?.code?.top ?? [];
    const freeTop = masterBrain?.categories?.free?.top?.slice(0, 2) ?? [];
    const seen = new Set<string>();
    return [...codeTop, ...freeTop]
      .filter((m) => {
        if (seen.has(m.id)) return false;
        seen.add(m.id);
        return true;
      })
      .slice(0, 5);
  }, [masterBrain]);

  return (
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
                    await onReloadLedger();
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
                    <div className="inline-flex items-center gap-1">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Simulate cost for ledger row ${row.id}`}
                            onClick={() => setSimRow(row)}
                          >
                            <Calculator className="h-3.5 w-3.5 text-muted-foreground hover:text-primary" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>What-If Cost Simulator across Top Models</TooltipContent>
                      </Tooltip>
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
                            await onReloadLedger();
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
                    </div>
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

      <Dialog open={Boolean(simRow)} onOpenChange={(o) => !o && setSimRow(null)}>
        <DialogContent aria-label="What-If Cost Simulator" className="max-w-lg p-5 space-y-3">
          <div className="space-y-1 border-b border-border/60 pb-3">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Calculator className="h-4 w-4 text-primary" />
              What-If Cost Simulator
            </h2>
            <p className="text-xs text-muted-foreground">
              {simRow
                ? `Comparing ${simRow.prompt_tokens.toLocaleString()} in / ${simRow.completion_tokens.toLocaleString()} out tokens vs. actual ${formatCost(simRow.cost_usd, currency, rate)} on ${simRow.model}.`
                : ""}
            </p>
          </div>
          {simRow && (
            <div className="space-y-2 pt-2 text-xs">
              {simCandidates.length === 0 ? (
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-muted-foreground">
                  Sync the OpenRouter catalog in Models to compare alternative model pricing.
                </div>
              ) : (
                simCandidates.map((m) => {
                  const estUsd =
                    (m.prompt_usd_1m * simRow.prompt_tokens +
                      m.completion_usd_1m * simRow.completion_tokens) /
                    1_000_000;
                  const delta = simRow.cost_usd - estUsd;
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-foreground">{m.name}</div>
                        <div className="truncate font-mono text-[10px] text-muted-foreground">
                          {m.id}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        <div className="font-semibold text-foreground">
                          {formatCost(estUsd, currency, rate)}
                        </div>
                        <div
                          className={`text-[10px] ${
                            delta >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {delta >= 0
                            ? `Save ${formatCost(delta, currency, rate)}`
                            : `+${formatCost(Math.abs(delta), currency, rate)}`}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
