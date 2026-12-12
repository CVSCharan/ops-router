import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BatteryCharging,
  Check,
  CheckCircle2,
  Copy,
  Layers,
  MessageSquare,
  Radar,
  Scale,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  apiFetch,
  formatPrice1M,
  type CurrencyCode,
  type MasterBrainModel,
  type ModelEndpointItem,
  type ModelEndpointsResponse,
} from "@/lib/api";

type PanelMode = "inspect" | "compare";
type GraphTab = "trading" | "battery" | "radar";

interface TopModelInspectorProps {
  apiKey?: string;
  model: MasterBrainModel;
  rankIndex: number;
  allTopModels: MasterBrainModel[];
  hoveredModelId?: string | null;
  onHoverModel?: (modelId: string | null) => void;
  currency: CurrencyCode;
  usdInrRate: number;
  inCompare: boolean;
  onSelectModel?: (modelId: string) => void;
  onToggleCompare: (modelId: string) => void;
  onUseInChat?: (modelId: string) => void;
  onOpenFullPage: (modelId: string) => void;
}

const RANK_COLORS = [
  {
    stroke: "var(--primary)",
    fill: "color-mix(in oklch, var(--primary) 22%, transparent)",
    dot: "bg-primary",
    badge: "text-primary border-primary/30 bg-primary/10",
  },
  {
    stroke: "#0ea5e9",
    fill: "rgba(14, 165, 233, 0.22)",
    dot: "bg-sky-500",
    badge: "text-sky-500 border-sky-500/30 bg-sky-500/10",
  },
  {
    stroke: "#8b5cf6",
    fill: "rgba(139, 92, 246, 0.22)",
    dot: "bg-violet-500",
    badge: "text-violet-500 border-violet-500/30 bg-violet-500/10",
  },
  {
    stroke: "#f59e0b",
    fill: "rgba(245, 158, 11, 0.22)",
    dot: "bg-amber-500",
    badge: "text-amber-500 border-amber-500/30 bg-amber-500/10",
  },
  {
    stroke: "#f43f5e",
    fill: "rgba(244, 63, 94, 0.22)",
    dot: "bg-rose-500",
    badge: "text-rose-500 border-rose-500/30 bg-rose-500/10",
  },
];

const AXES: Array<{
  key: keyof MasterBrainModel["breakdown"];
  label: string;
  shortLabel: string;
  angleDeg: number;
}> = [
  { key: "paper_prior", label: "Paper Prior", shortLabel: "Paper", angleDeg: -90 },
  { key: "local_reliability", label: "Reliability", shortLabel: "Reliab.", angleDeg: 0 },
  { key: "capability", label: "Capabilities", shortLabel: "Capab.", angleDeg: 90 },
  { key: "cost_efficiency", label: "Cost Eff.", shortLabel: "Cost", angleDeg: 180 },
];

function polarPoint(cx: number, cy: number, radius: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)];
}

function cleanDescription(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function TopModelInspector({
  apiKey,
  model,
  rankIndex,
  allTopModels,
  hoveredModelId,
  onHoverModel,
  currency,
  usdInrRate,
  inCompare,
  onSelectModel,
  onToggleCompare,
  onUseInChat,
  onOpenFullPage,
}: TopModelInspectorProps) {
  const [panelMode, setPanelMode] = useState<PanelMode>("inspect");
  const [graphTab, setGraphTab] = useState<GraphTab>("trading");
  const [copied, setCopied] = useState(false);
  const [endpointState, setEndpointState] = useState<{
    modelId: string;
    items: ModelEndpointItem[];
    loading: boolean;
  }>({ modelId: "", items: [], loading: false });

  // Active model in graph & delta panel fluctuates live on left-list hover
  const activeIdx = useMemo(() => {
    if (hoveredModelId) {
      const hIdx = allTopModels.findIndex((m) => m.id === hoveredModelId);
      if (hIdx >= 0) return hIdx;
    }
    return rankIndex;
  }, [hoveredModelId, allTopModels, rankIndex]);
  const activeModel = allTopModels[activeIdx] ?? model;

  const palette = RANK_COLORS[activeIdx % RANK_COLORS.length];
  const providerSlug = activeModel.id.includes("/")
    ? activeModel.id.split("/")[0]
    : "openrouter";

  useEffect(() => {
    if (!apiKey || !model.id.includes("/")) {
      return;
    }
    const ctrl = new AbortController();
    apiFetch<ModelEndpointsResponse>(
      `/api/master-brain/endpoints?model=${encodeURIComponent(model.id)}`,
      apiKey,
      { signal: ctrl.signal },
    )
      .then((res) => {
        if (!ctrl.signal.aborted) {
          setEndpointState({
            modelId: model.id,
            items: res.endpoints ?? [],
            loading: false,
          });
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setEndpointState({ modelId: model.id, items: [], loading: false });
        }
      });
    return () => ctrl.abort();
  }, [apiKey, model.id]);

  const endpoints = endpointState.modelId === model.id ? endpointState.items : [];
  const loadingEndpoints =
    Boolean(apiKey && model.id.includes("/")) &&
    (endpointState.modelId !== model.id || endpointState.loading);

  const avgBreakdown = useMemo(() => {
    const avg = { paper_prior: 0, local_reliability: 0, capability: 0, cost_efficiency: 0 };
    if (allTopModels.length === 0) return avg;
    for (const m of allTopModels) {
      avg.paper_prior += m.breakdown.paper_prior;
      avg.local_reliability += m.breakdown.local_reliability;
      avg.capability += m.breakdown.capability;
      avg.cost_efficiency += m.breakdown.cost_efficiency;
    }
    for (const k of Object.keys(avg) as Array<keyof typeof avg>) {
      avg[k] = Math.round((avg[k] / allTopModels.length) * 10) / 10;
    }
    return avg;
  }, [allTopModels]);

  const params = new Set(activeModel.supported_parameters);
  const capabilities = [
    (activeModel.input_modalities ?? []).includes("image") ? "Vision" : null,
    params.has("tools") ? "Tools" : null,
    params.has("reasoning") ? "Reasoning" : null,
    params.has("structured_outputs") || params.has("response_format") ? "JSON" : null,
  ].filter((c): c is string => Boolean(c));

  const pulls = activeModel.local_telemetry?.pulls ?? 0;
  const successes = activeModel.local_telemetry?.successes ?? 0;
  const successRate = pulls > 0 ? `${Math.round((successes / pulls) * 100)}%` : "—";
  const smokePassed = activeModel.local_telemetry?.smoke_passed ?? false;

  // Trading Chart SVG dimensions
  const tW = 340;
  const tH = 186;
  const tPadL = 28;
  const tPadR = 14;
  const tPadT = 22;
  const tPadB = 26;
  const tPlotW = tW - tPadL - tPadR;
  const tPlotH = tH - tPadT - tPadB;
  const xStep = AXES.length > 1 ? tPlotW / (AXES.length - 1) : tPlotW;

  // Battery SVG dimensions
  const bW = 320;
  const bH = 186;
  const padL = 28;
  const padR = 8;
  const padT = 22;
  const padB = 28;
  const plotW = bW - padL - padR;
  const plotH = bH - padT - padB;
  const slotW = plotW / AXES.length;
  const barW = Math.min(52, slotW * 0.66);

  // Radar SVG dimensions
  const rCx = 135;
  const rCy = 96;
  const rMax = 64;
  const avgPolygon = AXES.map((ax) => {
    const [x, y] = polarPoint(rCx, rCy, (avgBreakdown[ax.key] / 100) * rMax, ax.angleDeg);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const modelPolygon = AXES.map((ax) => {
    const [x, y] = polarPoint(rCx, rCy, (activeModel.breakdown[ax.key] / 100) * rMax, ax.angleDeg);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  return (
    <Card className="flex h-full flex-col justify-between border-primary/40 bg-card shadow-md">
      <CardHeader className="gap-3 border-b border-border/60 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                {providerSlug}
              </span>
              <Badge variant="outline" className={`font-mono text-[10px] ${palette.badge}`}>
                <Sparkles className="mr-1 h-2.5 w-2.5" />#{activeIdx + 1} Pick
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px]">
                {activeModel.level}
              </Badge>
              {activeModel.is_free && (
                <Badge variant="secondary" className="font-mono text-[10px] text-emerald-500">
                  {currency === "INR" ? "₹0 Free" : "$0 Free"}
                </Badge>
              )}
              {hoveredModelId && hoveredModelId !== model.id && (
                <Badge variant="secondary" className="font-mono text-[9px] text-amber-500">
                  Hover Preview
                </Badge>
              )}
            </div>
            <h3 className="truncate text-xl font-semibold tracking-tight text-foreground">
              {activeModel.name}
            </h3>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(activeModel.id);
                setCopied(true);
                toast.success(`Copied ${activeModel.id}`);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground"
            >
              <span>{activeModel.id}</span>
              {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            </button>
          </div>

          <div
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1"
            role="group"
            aria-label="Right panel view mode"
          >
            <Button
              type="button"
              size="sm"
              variant={panelMode === "inspect" ? "secondary" : "ghost"}
              aria-pressed={panelMode === "inspect"}
              onClick={() => setPanelMode("inspect")}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Inspect
            </Button>
            <Button
              type="button"
              size="sm"
              variant={panelMode === "compare" ? "secondary" : "ghost"}
              aria-pressed={panelMode === "compare"}
              onClick={() => setPanelMode("compare")}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <Layers className="h-3.5 w-3.5" />
              Compare Top {allTopModels.length}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Score</div>
            <div
              className="mt-0.5 font-mono text-base font-bold tabular-nums"
              style={{ color: palette.stroke }}
            >
              {activeModel.master_score}
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Context</div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums">
              {Math.round(activeModel.context_length / 1000)}k
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              In / 1M
            </div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">
              {formatPrice1M(
                activeModel.prompt_usd_1m,
                activeModel.prompt_inr_1m,
                currency,
                usdInrRate,
              )}
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Out / 1M
            </div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">
              {formatPrice1M(
                activeModel.completion_usd_1m,
                activeModel.completion_inr_1m,
                currency,
                usdInrRate,
              )}
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-4">
        {panelMode === "compare" ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Live comparison across Top {allTopModels.length} in this category</span>
              <span className="font-mono text-[11px]">Click a row to inspect</span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-border/70">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>Model</TableHead>
                    <TableHead>Score</TableHead>
                    <TableHead>Ctx</TableHead>
                    <TableHead>In / Out 1M ({currency})</TableHead>
                    <TableHead>Caps</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {allTopModels.map((item, idx) => {
                    const isCurrent = item.id === activeModel.id;
                    const p = new Set(item.supported_parameters);
                    const caps = [
                      (item.input_modalities ?? []).includes("image") ? "Vis" : null,
                      p.has("tools") ? "Tools" : null,
                      p.has("reasoning") ? "Reas" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <TableRow
                        key={item.id}
                        onMouseEnter={() => onHoverModel?.(item.id)}
                        onMouseLeave={() => onHoverModel?.(null)}
                        onClick={() => onSelectModel?.(item.id)}
                        className={`cursor-pointer ${isCurrent ? "bg-primary/10" : ""}`}
                      >
                        <TableCell className="font-mono text-xs font-semibold">#{idx + 1}</TableCell>
                        <TableCell className="max-w-44 truncate text-xs font-medium">
                          {item.name}
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold text-primary">
                          {item.master_score}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {Math.round(item.context_length / 1000)}k
                        </TableCell>
                        <TableCell className="font-mono text-[11px]">
                          {formatPrice1M(item.prompt_usd_1m, item.prompt_inr_1m, currency, usdInrRate)} /{" "}
                          {formatPrice1M(
                            item.completion_usd_1m,
                            item.completion_inr_1m,
                            currency,
                            usdInrRate,
                          )}
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {caps || "Chat"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {graphTab === "trading"
                  ? "5-Model Trading Comparison (Hover any model to highlight)"
                  : "Score Breakdown vs. Top-5 Avg"}
              </span>
              <div
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5"
                role="group"
                aria-label="Inspector graph mode"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={graphTab === "trading" ? "secondary" : "ghost"}
                  aria-pressed={graphTab === "trading"}
                  onClick={() => setGraphTab("trading")}
                  className="h-6 gap-1 px-2 text-[11px]"
                >
                  <Activity className="h-3 w-3" />
                  Trading Chart
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={graphTab === "battery" ? "secondary" : "ghost"}
                  aria-pressed={graphTab === "battery"}
                  onClick={() => setGraphTab("battery")}
                  className="h-6 gap-1 px-2 text-[11px]"
                >
                  <BatteryCharging className="h-3 w-3" />
                  Battery Matrix
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={graphTab === "radar" ? "secondary" : "ghost"}
                  aria-pressed={graphTab === "radar"}
                  onClick={() => setGraphTab("radar")}
                  className="h-6 gap-1 px-2 text-[11px]"
                >
                  <Radar className="h-3 w-3" />
                  Radar
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
              <div className="rounded-xl border border-border/70 bg-muted/20 p-3 xl:col-span-7">
                {graphTab === "trading" && (
                  <div className="space-y-2">
                    <svg
                      viewBox={`0 0 ${tW} ${tH}`}
                      className="h-44 w-full overflow-visible"
                      role="img"
                      aria-label="Top 5 models trading comparison chart"
                    >
                      <defs>
                        <linearGradient id="trading-area-grad" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="0%" stopColor={palette.stroke} stopOpacity={0.32} />
                          <stop offset="100%" stopColor={palette.stroke} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>

                      {[0, 25, 50, 75, 100].map((tick) => {
                        const y = tPadT + tPlotH * (1 - tick / 100);
                        return (
                          <g key={tick}>
                            <line
                              x1={tPadL}
                              x2={tW - tPadR}
                              y1={y}
                              y2={y}
                              stroke="currentColor"
                              strokeOpacity={tick === 0 ? 0.2 : 0.09}
                              strokeDasharray={tick === 0 ? undefined : "3 3"}
                            />
                            <text
                              x={tPadL - 6}
                              y={y + 3}
                              textAnchor="end"
                              className="fill-muted-foreground font-mono text-[9px]"
                            >
                              {tick}
                            </text>
                          </g>
                        );
                      })}

                      {AXES.map((ax, aIdx) => {
                        const x = tPadL + aIdx * xStep;
                        return (
                          <g key={ax.key}>
                            <line
                              x1={x}
                              x2={x}
                              y1={tPadT}
                              y2={tPadT + tPlotH}
                              stroke="currentColor"
                              strokeOpacity={0.06}
                            />
                            <text
                              x={x}
                              y={tH - 6}
                              textAnchor="middle"
                              className="fill-muted-foreground font-mono text-[10px]"
                            >
                              {ax.shortLabel}
                            </text>
                          </g>
                        );
                      })}

                      {/* Area fill for active/hovered model */}
                      {(() => {
                        const pts = AXES.map((ax, aIdx) => {
                          const x = tPadL + aIdx * xStep;
                          const y =
                            tPadT +
                            tPlotH * (1 - Math.max(0, Math.min(100, activeModel.breakdown[ax.key])) / 100);
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        });
                        const areaPts = `${tPadL},${tPadT + tPlotH} ${pts.join(" ")} ${
                          tPadL + (AXES.length - 1) * xStep
                        },${tPadT + tPlotH}`;
                        return (
                          <polygon
                            points={areaPts}
                            fill="url(#trading-area-grad)"
                            className="transition-all duration-300 ease-out"
                          />
                        );
                      })()}

                      {/* All 5 model polylines */}
                      {allTopModels.map((m, idx) => {
                        const isFocused = m.id === activeModel.id;
                        const mColor = RANK_COLORS[idx % RANK_COLORS.length];
                        const pts = AXES.map((ax, aIdx) => {
                          const x = tPadL + aIdx * xStep;
                          const y =
                            tPadT +
                            tPlotH * (1 - Math.max(0, Math.min(100, m.breakdown[ax.key])) / 100);
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        }).join(" ");
                        return (
                          <g
                            key={m.id}
                            className="cursor-pointer transition-opacity duration-200"
                            style={{ opacity: isFocused ? 1 : 0.25 }}
                            onMouseEnter={() => onHoverModel?.(m.id)}
                            onMouseLeave={() => onHoverModel?.(null)}
                            onClick={() => onSelectModel?.(m.id)}
                          >
                            <polyline
                              fill="none"
                              stroke={mColor.stroke}
                              strokeWidth={isFocused ? 2.75 : 1.5}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={pts}
                              className="transition-all duration-300 ease-out"
                            />
                            {isFocused &&
                              AXES.map((ax, aIdx) => {
                                const val = m.breakdown[ax.key];
                                const cx = tPadL + aIdx * xStep;
                                const cy =
                                  tPadT +
                                  tPlotH * (1 - Math.max(0, Math.min(100, val)) / 100);
                                return (
                                  <g key={ax.key}>
                                    <circle
                                      cx={cx}
                                      cy={cy}
                                      r={4}
                                      fill={mColor.stroke}
                                      stroke="var(--card)"
                                      strokeWidth={1.5}
                                    />
                                    <text
                                      x={cx}
                                      y={cy - 8}
                                      textAnchor="middle"
                                      className="fill-foreground font-mono text-[9px] font-semibold"
                                    >
                                      {val}
                                    </text>
                                  </g>
                                );
                              })}
                          </g>
                        );
                      })}
                    </svg>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {allTopModels.map((m, idx) => {
                        const mColor = RANK_COLORS[idx % RANK_COLORS.length];
                        const isFocused = m.id === activeModel.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onMouseEnter={() => onHoverModel?.(m.id)}
                            onMouseLeave={() => onHoverModel?.(null)}
                            onClick={() => onSelectModel?.(m.id)}
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] transition-opacity ${
                              isFocused
                                ? "bg-muted font-semibold text-foreground opacity-100"
                                : "text-muted-foreground opacity-65 hover:opacity-100"
                            }`}
                          >
                            <span className={`h-2 w-2 rounded-full ${mColor.dot}`} />
                            <span>#{idx + 1}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {graphTab === "battery" && (
                  <svg
                    viewBox={`0 0 ${bW} ${bH}`}
                    className="h-44 w-full overflow-visible"
                    role="img"
                    aria-label={`${activeModel.name} dotted battery matrix chart`}
                  >
                    <defs>
                      <pattern
                        id="inspector-dot-fill"
                        width="6"
                        height="6"
                        patternUnits="userSpaceOnUse"
                      >
                        <rect width="6" height="6" fill={palette.stroke} fillOpacity={0.14} />
                        <circle cx="3" cy="3" r="1.45" fill={palette.stroke} fillOpacity={0.92} />
                      </pattern>
                    </defs>

                    {[0, 50, 100].map((tick) => {
                      const y = padT + plotH * (1 - tick / 100);
                      return (
                        <g key={tick}>
                          <line
                            x1={padL}
                            x2={bW - padR}
                            y1={y}
                            y2={y}
                            stroke="currentColor"
                            strokeOpacity={0.1}
                            strokeDasharray={tick === 0 ? undefined : "3 3"}
                          />
                          <text
                            x={padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-muted-foreground font-mono text-[9px]"
                          >
                            {tick}
                          </text>
                        </g>
                      );
                    })}

                    {AXES.map((ax, idx) => {
                      const val = activeModel.breakdown[ax.key];
                      const avg = avgBreakdown[ax.key];
                      const ratio = Math.max(0.05, Math.min(1, val / 100));
                      const barH = plotH * ratio;
                      const x = padL + idx * slotW + (slotW - barW) / 2;
                      const y = padT + plotH - barH;
                      const avgY = padT + plotH * (1 - Math.max(0.05, Math.min(1, avg / 100)));
                      return (
                        <g key={ax.key}>
                          <rect
                            x={x}
                            y={padT}
                            width={barW}
                            height={plotH}
                            rx={7}
                            fill={palette.stroke}
                            fillOpacity={0.04}
                            stroke={palette.stroke}
                            strokeOpacity={0.25}
                            strokeWidth={1}
                          />
                          <rect
                            x={x + 2}
                            y={y + 2}
                            width={Math.max(4, barW - 4)}
                            height={Math.max(4, barH - 4)}
                            rx={5}
                            fill="url(#inspector-dot-fill)"
                            className="transition-all duration-300 ease-out"
                          />
                          <rect
                            x={x + 3}
                            y={y}
                            width={Math.max(4, barW - 6)}
                            height={3}
                            rx={1.5}
                            fill={palette.stroke}
                            className="transition-all duration-300 ease-out"
                          />
                          <line
                            x1={x - 3}
                            x2={x + barW + 3}
                            y1={avgY}
                            y2={avgY}
                            stroke="currentColor"
                            strokeOpacity={0.55}
                            strokeDasharray="2 2"
                          />
                          <text
                            x={x + barW / 2}
                            y={y - 6}
                            textAnchor="middle"
                            className="fill-foreground font-mono text-[10px] font-semibold"
                          >
                            {val}
                          </text>
                          <text
                            x={x + barW / 2}
                            y={bH - 6}
                            textAnchor="middle"
                            className="fill-muted-foreground font-mono text-[10px]"
                          >
                            {ax.shortLabel}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}

                {graphTab === "radar" && (
                  <div className="flex flex-col items-center">
                    <svg
                      viewBox="0 0 270 192"
                      className="h-44 w-full max-w-xs overflow-visible"
                      role="img"
                      aria-label={`${activeModel.name} 4-factor radar chart`}
                    >
                      {[25, 50, 75, 100].map((pct) => {
                        const pts = AXES.map((ax) => {
                          const [x, y] = polarPoint(rCx, rCy, (pct / 100) * rMax, ax.angleDeg);
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        }).join(" ");
                        return (
                          <polygon
                            key={pct}
                            points={pts}
                            fill="none"
                            stroke="currentColor"
                            strokeOpacity={0.14}
                          />
                        );
                      })}
                      {AXES.map((ax) => {
                        const [x2, y2] = polarPoint(rCx, rCy, rMax, ax.angleDeg);
                        const [lx, ly] = polarPoint(rCx, rCy, rMax + 18, ax.angleDeg);
                        return (
                          <g key={ax.key}>
                            <line
                              x1={rCx}
                              y1={rCy}
                              x2={x2}
                              y2={y2}
                              stroke="currentColor"
                              strokeOpacity={0.16}
                            />
                            <text
                              x={lx}
                              y={ly + 3}
                              textAnchor="middle"
                              className="fill-muted-foreground font-mono text-[9px]"
                            >
                              {ax.shortLabel}
                            </text>
                          </g>
                        );
                      })}
                      <polygon
                        points={avgPolygon}
                        fill="rgba(148, 163, 184, 0.14)"
                        stroke="#94a3b8"
                        strokeDasharray="3 3"
                        strokeWidth={1.5}
                      />
                      <polygon
                        points={modelPolygon}
                        fill={palette.fill}
                        stroke={palette.stroke}
                        strokeWidth={2}
                        className="transition-all duration-300 ease-out"
                      />
                    </svg>
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 p-3 xl:col-span-5">
                <div className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Delta vs. Top-5 Avg
                  </div>
                  {AXES.map((ax) => {
                    const val = activeModel.breakdown[ax.key];
                    const diff = Math.round((val - avgBreakdown[ax.key]) * 10) / 10;
                    return (
                      <div key={ax.key} className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">{ax.label}</span>
                        <span className="font-mono tabular-nums">
                          <strong className="text-foreground">{val}</strong>{" "}
                          <span
                            className={`text-[10px] ${
                              diff >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            {diff >= 0 ? `+${diff}` : diff}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-[11px]">
                  <span className="font-mono text-muted-foreground">
                    {pulls} calls · {successRate} ok
                  </span>
                  {smokePassed ? (
                    <Badge variant="success" className="gap-1 px-1.5 py-0 font-mono text-[9px]">
                      <CheckCircle2 className="h-2.5 w-2.5" /> Verified
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="gap-1 px-1.5 py-0 font-mono text-[9px]">
                      <ShieldCheck className="h-2.5 w-2.5" /> Unverified
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {activeModel.description && (
              <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                {cleanDescription(activeModel.description)}
              </p>
            )}

            {(loadingEndpoints || endpoints.length > 0) && (
              <div className="space-y-1.5 rounded-xl border border-border/70 bg-muted/15 p-3">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Server className="h-3 w-3 text-primary" />
                    Live OpenRouter Providers ({endpoints.length})
                  </span>
                  {loadingEndpoints && <span className="font-mono">Syncing...</span>}
                </div>
                {endpoints.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {endpoints.slice(0, 6).map((ep, idx) => (
                      <Badge
                        key={`${ep.provider_name}-${idx}`}
                        variant="outline"
                        className="gap-1.5 font-mono text-[10px]"
                      >
                        <span className="font-semibold text-foreground">{ep.provider_name}</span>
                        <span className="text-muted-foreground">{ep.quantization}</span>
                        <span className="text-primary">
                          {formatPrice1M(ep.prompt_usd_1m, ep.prompt_inr_1m, currency, usdInrRate)}
                        </span>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {capabilities.map((cap) => (
                <Badge key={cap} variant="secondary" className="text-[10px]">
                  {cap}
                </Badge>
              ))}
              {activeModel.tokenizer && (
                <Badge variant="outline" className="font-mono text-[10px]">
                  {activeModel.tokenizer}
                </Badge>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          {onUseInChat && (
            <Button size="sm" onClick={() => onUseInChat(activeModel.id)}>
              <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
              Use in Chat
            </Button>
          )}
          <Button
            size="sm"
            variant={inCompare ? "secondary" : "outline"}
            onClick={() => onToggleCompare(activeModel.id)}
          >
            <Scale className="mr-1.5 h-3.5 w-3.5" />
            {inCompare ? "In Compare" : "Compare"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onOpenFullPage(activeModel.id)}
            className="ml-auto text-primary"
          >
            Full Specs
            <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
