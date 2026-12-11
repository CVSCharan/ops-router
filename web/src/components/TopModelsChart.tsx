import { useMemo, useState } from "react";
import { ArrowUpRight, BarChart3, Layers, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatPrice1M, type CurrencyCode, type MasterBrainModel } from "@/lib/api";

type ChartMetric = "score" | "factors" | "context" | "cost";

interface TopModelsChartProps {
  models: MasterBrainModel[];
  categoryLabel: string;
  currency: CurrencyCode;
  usdInrRate: number;
  focusedModelId: string | null;
  onFocusModel: (modelId: string | null) => void;
  onInspectModel: (modelId: string) => void;
}

const METRIC_OPTIONS: Array<{ id: ChartMetric; label: string; hint: string }> = [
  { id: "score", label: "Overall Score", hint: "Weighted Master Brain score (0–100)" },
  { id: "factors", label: "4-Factor Breakdown", hint: "Paper, Local Outcomes, Capabilities & Cost" },
  { id: "context", label: "Context Window", hint: "Maximum supported context tokens" },
  { id: "cost", label: "Cost / 1M", hint: "Input + output price per 1M tokens" },
];

const FACTOR_META: Array<{
  key: keyof MasterBrainModel["breakdown"];
  label: string;
  weight: string;
  barClass: string;
}> = [
  { key: "paper_prior", label: "Paper Prior", weight: "35%", barClass: "bg-emerald-500" },
  { key: "local_reliability", label: "Local Reliability", weight: "35%", barClass: "bg-sky-500" },
  { key: "capability", label: "Capabilities", weight: "15%", barClass: "bg-violet-500" },
  { key: "cost_efficiency", label: "Cost Efficiency", weight: "15%", barClass: "bg-amber-500" },
];

function shortModelName(name: string): string {
  const cleaned = name.replace(/\s*\(free\)\s*$/i, "").trim();
  return cleaned.length > 26 ? `${cleaned.slice(0, 24)}…` : cleaned;
}

export function TopModelsChart({
  models,
  categoryLabel,
  currency,
  usdInrRate,
  focusedModelId,
  onFocusModel,
  onInspectModel,
}: TopModelsChartProps) {
  const [metric, setMetric] = useState<ChartMetric>("score");

  const topModels = useMemo(() => models.slice(0, 5), [models]);

  const focusedModel = useMemo(
    () => (focusedModelId ? (topModels.find((m) => m.id === focusedModelId) ?? null) : null),
    [focusedModelId, topModels],
  );

  const scales = useMemo(() => {
    const maxContext = Math.max(1, ...topModels.map((m) => m.context_length || 0));
    const maxCost = Math.max(
      0.0001,
      ...topModels.map((m) =>
        currency === "INR"
          ? (m.prompt_inr_1m || m.prompt_usd_1m * usdInrRate) +
            (m.completion_inr_1m || m.completion_usd_1m * usdInrRate)
          : m.prompt_usd_1m + m.completion_usd_1m,
      ),
    );
    const avgBreakdown = {
      paper_prior: 0,
      local_reliability: 0,
      capability: 0,
      cost_efficiency: 0,
    };
    if (topModels.length > 0) {
      for (const m of topModels) {
        avgBreakdown.paper_prior += m.breakdown.paper_prior;
        avgBreakdown.local_reliability += m.breakdown.local_reliability;
        avgBreakdown.capability += m.breakdown.capability;
        avgBreakdown.cost_efficiency += m.breakdown.cost_efficiency;
      }
      for (const key of Object.keys(avgBreakdown) as Array<keyof typeof avgBreakdown>) {
        avgBreakdown[key] = Math.round((avgBreakdown[key] / topModels.length) * 10) / 10;
      }
    }
    return { maxContext, maxCost, avgBreakdown };
  }, [topModels, currency, usdInrRate]);

  if (topModels.length === 0) return null;

  return (
    <Card className="border-border/80">
      <CardHeader className="gap-3 border-b border-border/60 pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-emerald-500" />
              <span>
                {focusedModel ? `${focusedModel.name} vs. Top-5 Average` : `${categoryLabel} Benchmark Graph`}
              </span>
              <Badge variant="outline" className="font-mono text-[10px]">
                TOP {topModels.length}
              </Badge>
            </CardTitle>
            <CardDescription>
              {focusedModel
                ? `Focused inspection of ${focusedModel.id} across all 4 Master Brain scoring dimensions.`
                : "Click any metric or model button below to fluctuate the graph dynamically."}
            </CardDescription>
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1"
            role="group"
            aria-label="Benchmark chart metric"
          >
            {METRIC_OPTIONS.map((opt) => {
              const active = !focusedModel && metric === opt.id;
              return (
                <Tooltip key={opt.id}>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="sm"
                      variant={active ? "secondary" : "ghost"}
                      aria-pressed={active}
                      onClick={() => {
                        setMetric(opt.id);
                        if (focusedModel) onFocusModel(null);
                      }}
                      className="h-7 px-2.5 text-xs"
                    >
                      {opt.label}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{opt.hint}</TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Focus model in graph">
          <Button
            type="button"
            size="sm"
            variant={focusedModel === null ? "default" : "outline"}
            aria-pressed={focusedModel === null}
            onClick={() => onFocusModel(null)}
            className="h-7 px-2.5 text-xs"
          >
            <Layers className="mr-1 h-3 w-3" />
            All Top {topModels.length}
          </Button>
          {topModels.map((m, idx) => {
            const isSelected = focusedModel?.id === m.id;
            return (
              <Button
                key={m.id}
                type="button"
                size="sm"
                variant={isSelected ? "default" : "outline"}
                aria-pressed={isSelected}
                onClick={() => onFocusModel(isSelected ? null : m.id)}
                className="h-7 gap-1.5 px-2.5 text-xs"
              >
                <span className="font-mono text-[10px] opacity-80">#{idx + 1}</span>
                <span>{shortModelName(m.name)}</span>
              </Button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="pt-5">
        {focusedModel ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-muted/25 p-3 sm:grid-cols-4">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Master Score</div>
                <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {focusedModel.master_score}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Context</div>
                <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
                  {Math.round(focusedModel.context_length / 1000)}k
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  In / Out ({currency})
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                  {formatPrice1M(focusedModel.prompt_usd_1m, focusedModel.prompt_inr_1m, currency, usdInrRate)} /{" "}
                  {formatPrice1M(
                    focusedModel.completion_usd_1m,
                    focusedModel.completion_inr_1m,
                    currency,
                    usdInrRate,
                  )}
                </div>
              </div>
              <div className="flex items-center justify-end">
                <Button size="sm" variant="outline" onClick={() => onInspectModel(focusedModel.id)}>
                  Full Specs
                  <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              {FACTOR_META.map((factor) => {
                const val = focusedModel.breakdown[factor.key];
                const avg = scales.avgBreakdown[factor.key];
                const diff = Math.round((val - avg) * 10) / 10;
                return (
                  <div key={factor.key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground">{factor.label}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">({factor.weight})</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <span className="font-semibold text-foreground">{val}</span>
                        <span className="text-[11px] text-muted-foreground">vs avg {avg}</span>
                        <span
                          className={`text-[11px] font-medium ${
                            diff >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {diff >= 0 ? `+${diff}` : diff}
                        </span>
                      </div>
                    </div>
                    <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ease-out ${factor.barClass}`}
                        style={{ width: `${Math.max(2, Math.min(100, val))}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-foreground/60 transition-all duration-300 ease-out"
                        style={{ left: `${Math.max(1, Math.min(99, avg))}%` }}
                        title={`Category Top-5 avg: ${avg}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {metric === "factors" && (
              <div className="flex flex-wrap items-center gap-3 pb-1 text-[11px] text-muted-foreground">
                {FACTOR_META.map((f) => (
                  <span key={f.key} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-sm ${f.barClass}`} />
                    <span>
                      {f.label} ({f.weight})
                    </span>
                  </span>
                ))}
              </div>
            )}

            {topModels.map((m, idx) => {
              const isWinner = idx === 0;
              const promptPrice = formatPrice1M(m.prompt_usd_1m, m.prompt_inr_1m, currency, usdInrRate);
              const completionPrice = formatPrice1M(
                m.completion_usd_1m,
                m.completion_inr_1m,
                currency,
                usdInrRate,
              );
              const totalCostNumeric =
                currency === "INR"
                  ? (m.prompt_inr_1m || m.prompt_usd_1m * usdInrRate) +
                    (m.completion_inr_1m || m.completion_usd_1m * usdInrRate)
                  : m.prompt_usd_1m + m.completion_usd_1m;

              const barPct =
                metric === "score"
                  ? Math.max(4, Math.min(100, m.master_score))
                  : metric === "context"
                    ? Math.max(4, Math.round((m.context_length / scales.maxContext) * 100))
                    : metric === "cost"
                      ? m.is_free
                        ? 3
                        : Math.max(5, Math.round((totalCostNumeric / scales.maxCost) * 100))
                      : 100;

              return (
                <div
                  key={m.id}
                  className="group rounded-lg border border-border/60 bg-card/60 p-3 transition-colors hover:border-emerald-500/40"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          isWinner ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => onFocusModel(m.id)}
                        className="truncate text-left font-medium text-foreground hover:text-emerald-600 hover:underline dark:hover:text-emerald-400"
                      >
                        {m.name}
                      </button>
                      {isWinner && (
                        <Badge variant="secondary" className="gap-1 px-1.5 py-0 text-[10px] text-emerald-600 dark:text-emerald-400">
                          <Sparkles className="h-2.5 w-2.5" />
                          Leader
                        </Badge>
                      )}
                    </div>

                    <div className="font-mono text-xs font-semibold tabular-nums text-foreground">
                      {metric === "score" && `${m.master_score} / 100`}
                      {metric === "context" && `${Math.round(m.context_length / 1000)}k ctx`}
                      {metric === "cost" && (m.is_free ? (currency === "INR" ? "₹0 Free" : "$0 Free") : `${promptPrice} / ${completionPrice}`)}
                      {metric === "factors" && `Score ${m.master_score}`}
                    </div>
                  </div>

                  {metric === "factors" ? (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4">
                      {FACTOR_META.map((f) => {
                        const fVal = m.breakdown[f.key];
                        return (
                          <div key={f.key} className="space-y-1">
                            <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                              <span>{f.label.split(" ")[0]}</span>
                              <span className="tabular-nums text-foreground">{fVal}</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ease-out ${f.barClass}`}
                                style={{ width: `${Math.max(3, Math.min(100, fVal))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ease-out ${
                          metric === "cost"
                            ? m.is_free
                              ? "bg-emerald-500"
                              : "bg-amber-500"
                            : metric === "context"
                              ? "bg-sky-500"
                              : isWinner
                                ? "bg-emerald-500"
                                : "bg-emerald-500/70"
                        }`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
