import { useMemo, useState } from "react";
import { Copy, Eye, RefreshCw, Scale, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { ModelCompareDialog, ModelCompareMatrix } from "@/components/ModelCompareDialog";
import { ModelDetailDialog } from "@/components/ModelDetailDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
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
  const { currency, setCurrency, masterBrain: data, setMasterBrain, brainSubTab, setBrainSubTab } =
    useGateway();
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

  const allCatalogList = useMemo(() => Array.from(modelById.values()), [modelById]);

  const compareModels = useMemo(
    () => compareIds.map((id) => modelById.get(id)).filter((m): m is MasterBrainModel => Boolean(m)),
    [compareIds, modelById],
  );

  function applyPreset(catKey: string) {
    const picks = data?.categories?.[catKey]?.top?.slice(0, 3).map((m) => m.id) ?? [];
    if (picks.length === 0) {
      toast.info("Sync Catalog first to load category models.");
      return;
    }
    setCompareIds(picks);
  }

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
        title={
          brainSubTab === "catalog"
            ? "All Models"
            : brainSubTab === "compare"
              ? "Compare Models"
              : "Top Picks"
        }
        badge={
          brainSubTab === "catalog"
            ? "LIVE CATALOG"
            : brainSubTab === "compare"
              ? "SIDE-BY-SIDE"
              : "TOP-5 RANKER"
        }
        description={
          brainSubTab === "catalog"
            ? "Browse, search, and compare every live OpenRouter model by category and USD/INR pricing."
            : brainSubTab === "compare"
              ? "Compare up to 4 models side-by-side across score, context, pricing, capabilities, and local telemetry."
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
      {brainSubTab !== "compare" && (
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
              <EmptyState
                icon={Sparkles}
                title="No Top Picks loaded yet"
                description={
                  data?.total_models === 0
                    ? "Sync the OpenRouter catalog to score and rank Top-5 models for each category."
                    : `No live models currently advertised on OpenRouter for "${CATEGORY_LABELS[category]}".`
                }
                action={
                  data?.total_models === 0 ? (
                    <Button size="sm" disabled={!apiKey || busy} onClick={refreshLive}>
                      <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                      Sync Catalog
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {catBlock.top.map((m, idx) => {
                  const params = new Set(m.supported_parameters);
                  const hasVision = (m.input_modalities ?? []).includes("image");
                  const hasTools = params.has("tools");
                  const hasReasoning = params.has("reasoning");
                  const isWinner = idx === 0;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors ${
                        isWinner
                          ? "md:col-span-2 border-emerald-500/35 bg-emerald-500/[0.03]"
                          : "border-border bg-card/70 hover:border-border/80"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={isWinner ? "success" : "secondary"}
                              className="font-mono text-[10px]"
                            >
                              #{idx + 1} {isWinner ? "· Top Pick" : ""}
                            </Badge>
                            {m.is_free && (
                              <Badge variant="outline" className="border-emerald-500/40 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                                FREE $0
                              </Badge>
                            )}
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {m.level}
                            </span>
                          </div>
                          <h4 className="truncate text-sm font-semibold tracking-tight">{m.name}</h4>
                          <div className="truncate font-mono text-[11px] text-muted-foreground">
                            {m.id}
                          </div>
                        </div>
                        <Badge variant="success" className="font-mono text-xs tabular-nums">
                          {m.master_score} / 100
                        </Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-xs">
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                            Context
                          </div>
                          <div className="font-mono font-semibold tabular-nums">
                            {Math.round(m.context_length / 1000)}k
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                            In / 1M ({currency})
                          </div>
                          <div className="font-mono font-semibold tabular-nums">
                            {fmtPrice(m.prompt_usd_1m, m.prompt_inr_1m)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                            Out / 1M ({currency})
                          </div>
                          <div className="font-mono font-semibold tabular-nums">
                            {fmtPrice(m.completion_usd_1m, m.completion_inr_1m)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          {hasVision && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              Vision
                            </Badge>
                          )}
                          {hasTools && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              Tools
                            </Badge>
                          )}
                          {hasReasoning && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              Reasoning
                            </Badge>
                          )}
                        </div>
                        {renderModelActions(m)}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
        </CardContent>
      </Card>
      )}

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

      {brainSubTab === "compare" && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              <CardTitle>Side-by-Side Comparison ({compareModels.length}/4)</CardTitle>
              <CardDescription>
                Pick up to 4 models or load a quick preset to compare pricing, context, and telemetry.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={() => applyPreset("code")}>
                Top 3 Code
              </Button>
              <Button variant="outline" size="sm" onClick={() => applyPreset("chat")}>
                Top 3 Chat
              </Button>
              <Button variant="outline" size="sm" onClick={() => applyPreset("free")}>
                Top 3 Free ($0)
              </Button>
              {compareIds.length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setCompareIds([])}>
                  Clear
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((slotIdx) => {
                const selectedId = compareIds[slotIdx] ?? "";
                return (
                  <Select
                    key={slotIdx}
                    value={selectedId || "__empty__"}
                    onValueChange={(val) => {
                      if (val === "__empty__") {
                        if (selectedId) toggleCompare(selectedId);
                        return;
                      }
                      setCompareIds((prev) => {
                        const next = prev.filter((id) => id !== val);
                        if (slotIdx < next.length) {
                          next[slotIdx] = val;
                        } else {
                          next.push(val);
                        }
                        return next.slice(0, 4);
                      });
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs" aria-label={`Compare slot ${slotIdx + 1}`}>
                      <SelectValue placeholder={`Select Model ${slotIdx + 1}`} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__empty__">— Slot {slotIdx + 1} (Empty) —</SelectItem>
                      {allCatalogList.slice(0, 120).map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name} ({m.is_free ? "$0" : `$${m.prompt_usd_1m.toFixed(2)}`})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                );
              })}
            </div>

            {compareModels.length === 0 ? (
              <EmptyState
                icon={Scale}
                title="Select models to compare"
                description="Choose 2–4 models from the slots above or click a preset like Top 3 Code."
                action={
                  <Button variant="outline" size="sm" onClick={() => applyPreset("code")}>
                    Load Top 3 Code
                  </Button>
                }
              />
            ) : (
              <ModelCompareMatrix
                models={compareModels}
                onRemoveModel={toggleCompare}
                onUseInChat={onUseInChat}
              />
            )}
          </CardContent>
        </Card>
      )}

      {brainSubTab !== "compare" && compareModels.length > 0 && (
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
              variant="outline"
              size="sm"
              disabled={compareModels.length < 2}
              onClick={() => setBrainSubTab("compare")}
            >
              Open Compare Page
            </Button>
            <Button
              size="sm"
              disabled={compareModels.length < 2}
              onClick={() => setCompareOpen(true)}
            >
              Quick Modal ({compareModels.length})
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
