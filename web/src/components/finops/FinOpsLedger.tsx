import { Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { apiFetch, downloadWithAuth, formatCost, type CurrencyCode, type LedgerResponse } from "@/lib/api";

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
  );
}
