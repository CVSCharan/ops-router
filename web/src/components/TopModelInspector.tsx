import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BatteryCharging,
  Check,
  CheckCircle2,
  Copy,
  MessageSquare,
  Radar,
  Scale,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatPrice1M, type CurrencyCode, type MasterBrainModel } from "@/lib/api";

type GraphTab = "battery" | "radar";

interface TopModelInspectorProps {
  model: MasterBrainModel;
  rankIndex: number;
  allTopModels: MasterBrainModel[];
  currency: CurrencyCode;
  usdInrRate: number;
  inCompare: boolean;
  onToggleCompare: (modelId: string) => void;
  onUseInChat?: (modelId: string) => void;
  onOpenFullPage: (modelId: string) => void;
  onClose: () => void;
}

const RANK_COLORS = [
  {
    stroke: "#10b981",
    fill: "rgba(16, 185, 129, 0.28)",
    badge: "text-emerald-500 border-emerald-500/30 bg-emerald-500/10",
  },
  {
    stroke: "#0ea5e9",
    fill: "rgba(14, 165, 233, 0.26)",
    badge: "text-sky-500 border-sky-500/30 bg-sky-500/10",
  },
  {
    stroke: "#8b5cf6",
    fill: "rgba(139, 92, 246, 0.26)",
    badge: "text-violet-500 border-violet-500/30 bg-violet-500/10",
  },
  {
    stroke: "#f59e0b",
    fill: "rgba(245, 158, 11, 0.26)",
    badge: "text-amber-500 border-amber-500/30 bg-amber-500/10",
  },
  {
    stroke: "#f43f5e",
    fill: "rgba(244, 63, 94, 0.26)",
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
  model,
  rankIndex,
  allTopModels,
  currency,
  usdInrRate,
  inCompare,
  onToggleCompare,
  onUseInChat,
  onOpenFullPage,
  onClose,
}: TopModelInspectorProps) {
  const [graphTab, setGraphTab] = useState<GraphTab>("battery");
  const [copied, setCopied] = useState(false);

  const palette = RANK_COLORS[rankIndex % RANK_COLORS.length];
  const providerSlug = model.id.includes("/") ? model.id.split("/")[0] : "openrouter";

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

  const params = new Set(model.supported_parameters);
  const capabilities = [
    (model.input_modalities ?? []).includes("image") ? "Vision" : null,
    params.has("tools") ? "Tools" : null,
    params.has("reasoning") ? "Reasoning" : null,
    params.has("structured_outputs") || params.has("response_format") ? "JSON" : null,
  ].filter((c): c is string => Boolean(c));

  const pulls = model.local_telemetry?.pulls ?? 0;
  const successes = model.local_telemetry?.successes ?? 0;
  const successRate = pulls > 0 ? `${Math.round((successes / pulls) * 100)}%` : "—";
  const smokePassed = model.local_telemetry?.smoke_passed ?? false;

  // Tight, balanced Battery SVG dimensions (fills sm:col-span-7 cleanly)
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
    const [x, y] = polarPoint(rCx, rCy, (model.breakdown[ax.key] / 100) * rMax, ax.angleDeg);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  return (
    <Card className="animate-in fade-in slide-in-from-right-4 duration-300 border-primary/40 bg-card shadow-md">
      <CardHeader className="gap-3 border-b border-border/60 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                {providerSlug}
              </span>
              <Badge variant="outline" className={`font-mono text-[10px] ${palette.badge}`}>
                <Sparkles className="mr-1 h-2.5 w-2.5" />#{rankIndex + 1} Pick
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px]">
                {model.level}
              </Badge>
              {model.is_free && (
                <Badge variant="secondary" className="font-mono text-[10px] text-emerald-500">
                  {currency === "INR" ? "₹0 Free" : "$0 Free"}
                </Badge>
              )}
            </div>
            <h3 className="truncate text-xl font-semibold tracking-tight text-foreground">
              {model.name}
            </h3>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(model.id);
                setCopied(true);
                toast.success(`Copied ${model.id}`);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground"
            >
              <span>{model.id}</span>
              {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            </button>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close model inspector"
            onClick={onClose}
            className="h-8 w-8 shrink-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Score</div>
            <div
              className="mt-0.5 font-mono text-base font-bold tabular-nums"
              style={{ color: palette.stroke }}
            >
              {model.master_score}
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Context</div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums">
              {Math.round(model.context_length / 1000)}k
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              In / 1M
            </div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">
              {formatPrice1M(model.prompt_usd_1m, model.prompt_inr_1m, currency, usdInrRate)}
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Out / 1M
            </div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">
              {formatPrice1M(model.completion_usd_1m, model.completion_inr_1m, currency, usdInrRate)}
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            Score Breakdown vs. Top-5 Avg
          </span>
          <div
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5"
            role="group"
            aria-label="Inspector graph mode"
          >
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

        {/* Balanced 2-pane Visualization + Delta/Telemetry */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="rounded-xl border border-border/70 bg-muted/20 p-3 sm:col-span-7">
            {graphTab === "battery" ? (
              <svg
                viewBox={`0 0 ${bW} ${bH}`}
                className="h-44 w-full overflow-visible"
                role="img"
                aria-label={`${model.name} dotted battery matrix chart`}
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
                  const val = model.breakdown[ax.key];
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
            ) : (
              <div className="flex flex-col items-center">
                <svg
                  viewBox="0 0 270 192"
                  className="h-44 w-full max-w-xs overflow-visible"
                  role="img"
                  aria-label={`${model.name} 4-factor radar chart`}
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

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 p-3 sm:col-span-5">
            <div className="space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Delta vs. Top-5 Avg
              </div>
              {AXES.map((ax) => {
                const val = model.breakdown[ax.key];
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

        {model.description && (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {cleanDescription(model.description)}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {capabilities.map((cap) => (
            <Badge key={cap} variant="secondary" className="text-[10px]">
              {cap}
            </Badge>
          ))}
          {model.tokenizer && (
            <Badge variant="outline" className="font-mono text-[10px]">
              {model.tokenizer}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          {onUseInChat && (
            <Button size="sm" onClick={() => onUseInChat(model.id)}>
              <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
              Use in Chat
            </Button>
          )}
          <Button
            size="sm"
            variant={inCompare ? "secondary" : "outline"}
            onClick={() => onToggleCompare(model.id)}
          >
            <Scale className="mr-1.5 h-3.5 w-3.5" />
            {inCompare ? "In Compare" : "Compare"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onOpenFullPage(model.id)}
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
