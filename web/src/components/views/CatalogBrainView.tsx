import { useMemo, useState } from "react";
import { Copy, Eye, RefreshCw, Scale, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { ModelCompareDialog } from "@/components/ModelCompareDialog";
import { ModelDetailDialog } from "@/components/ModelDetailDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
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
import { apiFetch, type CurrencyCode, type MasterBrainModel, type MasterBrainResponse } from "@/lib/api";
import { useGateway } from "@/lib/useGateway";

interface CatalogBrainViewProps {
  apiKey: string;
  onUpdated?: (data: MasterBrainResponse) => void;
  onUseInChat?: (modelId: string) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  code: "Code & Engineering",
  chat: "General Chat & Writing",
  image: "Image Generation & Vision",
  audio: "Audio & Speech",
  video: "Video Generation / Editing",
  free: "Best Free Models ($0)",
};

export function CatalogBrainView({ apiKey, onUpdated, onUseInChat }: CatalogBrainViewProps) {
  const { currency, setCurrency, masterBrain: data, setMasterBrain, brainSubTab } = useGateway();
  const [category, setCategory] = useState("code");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [busy, setBusy] = useState(false);
  const [detailModel, setDetailModel] = useState<MasterBrainModel | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const modelById = useMemo(() => {
    const map = new Map<string, MasterBrainModel>();
    if (!data?.categories) return map;
    for (const block of Object.values(data.categories)) {
      for (const m of block.catalog) {
        if (!map.has(m.id)) map.set(m.id, m);
      }
    }
    return map;
  }, [data]);

  const compareModels = useMemo(
    () => compareIds.map((id) => modelById.get(id)).filter((m): m is MasterBrainModel => Boolean(m)),
    [compareIds, modelById],
  );

  function toggleCompare(modelId: string) {
    setCompareIds((prev) => {
      if (prev.includes(modelId)) return prev.filter((id) => id !== modelId);
      if (prev.length >= 4) {
        toast.info("You can compare up to 4 models at once.");
        return prev;
      }
      return [...prev, modelId];
    });
  }

  function renderModelActions(m: MasterBrainModel) {
    const inCompare = compareIds.includes(m.id);
    return (
      <div className="inline-flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Inspect ${m.id}`}
              onClick={() => setDetailModel(m)}
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Inspect model details &amp; score breakdown</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant={inCompare ? "secondary" : "ghost"}
              size="sm"
              aria-label={inCompare ? `Remove ${m.id} from compare` : `Add ${m.id} to compare`}
              onClick={() => toggleCompare(m.id)}
            >
              <Scale className={`h-3.5 w-3.5 ${inCompare ? "text-emerald-500" : ""}`} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {inCompare ? "Remove from comparison" : "Add to side-by-side comparison (max 4)"}
          </TooltipContent>
        </Tooltip>
        {onUseInChat && (
          <Button variant="outline" size="sm" onClick={() => onUseInChat(m.id)}>
            Use in Chat
          </Button>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Copy ${m.id}`}
              onClick={() => {
                navigator.clipboard.writeText(m.id);
                toast.success(`Copied ${m.id}`);
              }}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Copy model slug</TooltipContent>
        </Tooltip>
      </div>
    );
  }

  async function refreshLive() {
    setBusy(true);
    try {
      const res = await apiFetch<MasterBrainResponse>("/api/master-brain/refresh", apiKey, {
        method: "POST",
      });
      setMasterBrain(res);
      if (onUpdated) onUpdated(res);
      toast.success(`Master Brain scored ${res.total_models} live OpenRouter models`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const catBlock = data?.categories?.[category] ?? { available_count: 0, top: [], catalog: [] };
  const query = search.trim().toLowerCase();
  const filteredCatalog = catBlock.catalog.filter(
    (m) => !query || m.id.toLowerCase().includes(query) || m.name.toLowerCase().includes(query),
  );
  const pagedCatalog = filteredCatalog.slice(page * pageSize, (page + 1) * pageSize);

  function fmtPrice(usd: number, inr: number): string {
    if (usd === 0) return "$0 / ₹0";
    return currency === "INR" ? `₹${inr.toFixed(2)}` : `$${usd.toFixed(2)}`;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={brainSubTab === "catalog" ? "All Models" : "Top Picks"}
        badge={brainSubTab === "catalog" ? "LIVE CATALOG" : "TOP-5 RANKER"}
        description={
          brainSubTab === "catalog"
            ? "Browse, search, and compare every live OpenRouter model by category and USD/INR pricing."
            : "Weighted Top-5 picks per category (Paper Prior 35% · Local Outcomes 35% · Capabilities 15% · Cost 15%)."
        }
        actions={
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="sm" disabled={!apiKey || busy} onClick={refreshLive}>
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                {busy ? "Syncing..." : "Sync Catalog"}
              </Button>
            </TooltipTrigger>
            <TooltipContent>Fetch live OpenRouter models &amp; recalculate Top-5 picks</TooltipContent>
          </Tooltip>
        }
      />
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              {brainSubTab === "catalog" ? "All Live Models" : "Top-5 Ranked Picks"}
              <a
                href="https://openrouter.ai/models"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] font-normal text-emerald-600 hover:underline dark:text-emerald-400"
              >
                openrouter.ai/models ↗
              </a>
            </CardTitle>
            <CardDescription>
              Filter live OpenRouter models by capability category, currency, or slug.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={category}
              onValueChange={(v) => {
                setCategory(v);
                setPage(0);
              }}
            >
              <SelectTrigger className="h-8 w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyCode)}>
              <SelectTrigger className="h-8 w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="USD">$ USD</SelectItem>
                <SelectItem value="INR">₹ INR</SelectItem>
              </SelectContent>
            </Select>
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Filter models..."
              className="h-8 w-40 text-xs"
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary" className="font-mono">
              Total Live: {data?.total_models ?? 0}
            </Badge>
            <Badge variant="outline" className="font-mono">
              {CATEGORY_LABELS[category]}: {catBlock.available_count} available
            </Badge>
            <Badge variant="outline" className="font-mono">
              Last Sync: {data?.refreshed_at ? data.refreshed_at.slice(0, 19) : "Not synced yet"}
            </Badge>
          </div>

          {brainSubTab === "top" &&
            (catBlock.available_count === 0 ? (
              <div className="rounded-md border border-border bg-muted/40 p-4 text-xs text-muted-foreground">
                {data?.total_models === 0
                  ? "Click Sync Catalog above to fetch live OpenRouter models, pricing, and Top-5 picks."
                  : `No live models currently advertised on OpenRouter for "${CATEGORY_LABELS[category]}".`}
              </div>
            ) : (
              <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rank</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Level</TableHead>
                  <TableHead>Context</TableHead>
                  <TableHead>Input / Output (per 1M · {currency})</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {catBlock.top.map((m, idx) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-mono font-semibold">#{idx + 1}</TableCell>
                    <TableCell className="text-xs">
                      <div className="flex items-center gap-1.5 font-medium">
                        {m.is_free && <Sparkles className="h-3 w-3 text-emerald-500 shrink-0" />}
                        <span>{m.name}</span>
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">{m.id}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="font-mono">
                        {m.level}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {Math.round(m.context_length / 1000)}k
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {fmtPrice(m.prompt_usd_1m, m.prompt_inr_1m)} /{" "}
                      {fmtPrice(m.completion_usd_1m, m.completion_inr_1m)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="success" className="font-mono">
                        {m.master_score}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{renderModelActions(m)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              </Table>
            ))}
        </CardContent>
      </Card>

      {brainSubTab === "catalog" && (
        <Card>
          <CardHeader>
            <CardTitle>All Models ({filteredCatalog.length})</CardTitle>
            <CardDescription>
              Live models in {CATEGORY_LABELS[category]} sorted by weighted rank score.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {filteredCatalog.length === 0 ? (
              <div className="rounded-md border border-border bg-muted/40 p-4 text-xs text-muted-foreground">
                {data?.total_models === 0
                  ? "Click Sync Catalog above to fetch live OpenRouter models."
                  : "No models match your current category or search filter."}
              </div>
            ) : (
              <>
                <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <span className="inline-flex items-center gap-1">
                      Model &amp; Slug
                      <InfoTip
                        label="Model slug info"
                        text="Copy any slug (provider/model) to paste into Chat Override Slug or Profiles Smoke Test."
                      />
                    </span>
                  </TableHead>
                  <TableHead>Level</TableHead>
                  <TableHead>Context</TableHead>
                  <TableHead>In / Out per 1M ({currency})</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedCatalog.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="text-xs">
                      <div className="font-medium">{m.name}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">{m.id}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono">
                        {m.level}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {Math.round(m.context_length / 1000)}k
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {fmtPrice(m.prompt_usd_1m, m.prompt_inr_1m)} /{" "}
                      {fmtPrice(m.completion_usd_1m, m.completion_inr_1m)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{m.master_score}</TableCell>
                    <TableCell className="text-right">{renderModelActions(m)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <PaginationBar
              page={page}
              pageSize={pageSize}
              total={filteredCatalog.length}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(0);
              }}
              pageSizeOptions={[25, 50, 100]}
            />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {compareModels.length > 0 && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card/95 px-4 py-2.5 shadow-lg backdrop-blur">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Scale className="h-3.5 w-3.5 text-emerald-500" />
            <span className="font-medium">Compare ({compareModels.length}/4):</span>
            {compareModels.map((m) => (
              <Badge key={m.id} variant="secondary" className="gap-1 font-mono text-[11px]">
                {m.name}
                <button
                  type="button"
                  aria-label={`Remove ${m.id}`}
                  onClick={() => toggleCompare(m.id)}
                  className="ml-0.5 rounded hover:text-destructive"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setCompareIds([])}>
              Clear
            </Button>
            <Button
              size="sm"
              disabled={compareModels.length < 2}
              onClick={() => setCompareOpen(true)}
            >
              Compare Models ({compareModels.length})
            </Button>
          </div>
        </div>
      )}

      <ModelDetailDialog
        model={detailModel}
        open={Boolean(detailModel)}
        onOpenChange={(o) => {
          if (!o) setDetailModel(null);
        }}
        inCompare={detailModel ? compareIds.includes(detailModel.id) : false}
        onToggleCompare={toggleCompare}
        onUseInChat={onUseInChat}
      />

      <ModelCompareDialog
        models={compareModels}
        open={compareOpen}
        onOpenChange={setCompareOpen}
        onRemoveModel={toggleCompare}
        onClearAll={() => setCompareIds([])}
        onUseInChat={onUseInChat}
      />
    </div>
  );
}
