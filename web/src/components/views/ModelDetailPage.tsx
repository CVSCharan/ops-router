import { useEffect, useState } from "react";
import {
  BatteryCharging,
  Calculator,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  FlaskConical,
  Loader2,
  MessageSquare,
  Radar,
  Scale,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  apiFetch,
  formatCost,
  formatPrice1M,
  type MasterBrainModel,
  type ModelEndpointItem,
  type ModelEndpointsResponse,
} from "@/lib/api";
import { useGateway } from "@/lib/useGateway";

interface ModelDetailPageProps {
  model: MasterBrainModel | null;
  slug: string | null;
  inCompare: boolean;
  onToggleCompare: (modelId: string) => void;
  onBack: () => void;
  onUseInChat?: (modelId: string) => void;
  onSyncCatalog?: () => void;
}

const TOKEN_PRESETS = [
  { id: "small", label: "Quick Turn (10k / 1k)", inTokens: 10_000, outTokens: 1_000 },
  { id: "coding", label: "Coding Turn (50k / 2k)", inTokens: 50_000, outTokens: 2_000 },
  { id: "repo", label: "Repo Audit (200k / 4k)", inTokens: 200_000, outTokens: 4_000 },
];

function fmtTokens(count?: number | null): string {
  if (!count || count <= 0) return "—";
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1000) return `${Math.round(count / 1000)}k`;
  return String(count);
}

function fmtDate(epochSeconds?: number | null): string | null {
  if (!epochSeconds || epochSeconds <= 0) return null;
  const d = new Date(epochSeconds * 1000);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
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

const SCORE_AXES: Array<{
  key: keyof MasterBrainModel["breakdown"];
  label: string;
  shortLabel: string;
  angleDeg: number;
}> = [
  { key: "paper_prior", label: "Paper Prior (35%)", shortLabel: "Paper", angleDeg: -90 },
  { key: "local_reliability", label: "Reliability (35%)", shortLabel: "Reliab.", angleDeg: 0 },
  { key: "capability", label: "Capabilities (15%)", shortLabel: "Capab.", angleDeg: 90 },
  { key: "cost_efficiency", label: "Cost Eff. (15%)", shortLabel: "Cost", angleDeg: 180 },
];

function polarPoint(cx: number, cy: number, radius: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)];
}

function fmtStat(val: Record<string, number> | number | null | undefined, suffix: string): string {
  if (val == null) return "—";
  if (typeof val === "number") return `${Math.round(val)}${suffix}`;
  const p50 = val.p50 ?? val.median ?? val.avg;
  return p50 != null ? `${Math.round(p50)}${suffix}` : "—";
}

export function ModelDetailPage({
  model,
  slug,
  inCompare,
  onToggleCompare,
  onBack,
  onUseInChat,
  onSyncCatalog,
}: ModelDetailPageProps) {
  const { apiKey, currency, masterBrain, refreshAll, setBrainSubTab } = useGateway();
  const [presetId, setPresetId] = useState("coding");
  const [graphTab, setGraphTab] = useState<"battery" | "radar">("battery");
  const [activeSection, setActiveSection] = useState<
    "overview" | "providers" | "telemetry" | "specs" | "api"
  >("overview");
  const [smokeBusy, setSmokeBusy] = useState(false);
  const [endpointState, setEndpointState] = useState<{
    modelId: string;
    items: ModelEndpointItem[];
    loading: boolean;
  }>({ modelId: "", items: [], loading: false });
  const usdInrRate = masterBrain?.usd_inr_rate ?? 84.5;

  const modelIdForFetch = model?.id ?? "";
  useEffect(() => {
    if (!apiKey || !modelIdForFetch.includes("/")) return;
    const ctrl = new AbortController();
    apiFetch<ModelEndpointsResponse>(
      `/api/master-brain/endpoints?model=${encodeURIComponent(modelIdForFetch)}`,
      apiKey,
      { signal: ctrl.signal },
    )
      .then((res) => {
        if (!ctrl.signal.aborted) {
          setEndpointState({
            modelId: modelIdForFetch,
            items: res.endpoints ?? [],
            loading: false,
          });
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setEndpointState({ modelId: modelIdForFetch, items: [], loading: false });
        }
      });
    return () => ctrl.abort();
  }, [apiKey, modelIdForFetch]);

  useEffect(() => {
    if (!modelIdForFetch || typeof IntersectionObserver === "undefined") return;
    const sectionIds = ["overview", "providers", "telemetry", "specs", "api"] as const;
    const elements = sectionIds
      .map((id) => ({ id, el: document.getElementById(`section-${id}`) }))
      .filter((item): item is { id: (typeof sectionIds)[number]; el: HTMLElement } =>
        Boolean(item.el),
      );
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const hit = visible[0].target.id.replace(
            "section-",
            "",
          ) as (typeof sectionIds)[number];
          setActiveSection(hit);
        }
      },
      { rootMargin: "-18% 0px -65% 0px", threshold: [0, 0.1] },
    );
    for (const item of elements) observer.observe(item.el);
    return () => observer.disconnect();
  }, [modelIdForFetch]);

  const endpoints = endpointState.modelId === modelIdForFetch ? endpointState.items : [];
  const loadingEndpoints =
    Boolean(apiKey && modelIdForFetch.includes("/")) &&
    (endpointState.modelId !== modelIdForFetch || endpointState.loading);

  if (!model) {
    return (
      <div className="space-y-5">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <button
            type="button"
            onClick={onBack}
            className="font-medium transition-colors hover:text-foreground"
          >
            Models
          </button>
          <ChevronRight className="h-3.5 w-3.5 opacity-60" />
          <span aria-current="page" className="truncate font-mono text-foreground">
            {slug ?? "Model"}
          </span>
        </nav>
        <EmptyState
          icon={Sparkles}
          title={slug ? `Model "${slug}" not in synced catalog` : "No model selected"}
          description="Sync the live OpenRouter catalog or open Models to choose another model."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="outline" size="sm" onClick={onBack}>
                Browse Top Picks
              </Button>
              {onSyncCatalog && (
                <Button size="sm" onClick={onSyncCatalog}>
                  Sync Catalog
                </Button>
              )}
            </div>
          }
        />
      </div>
    );
  }

  const releaseDate = fmtDate(model.created);
  const pulls = model.local_telemetry?.pulls ?? 0;
  const successes = model.local_telemetry?.successes ?? 0;
  const successRate = pulls > 0 ? `${Math.round((successes / pulls) * 100)}%` : "—";
  const smokePassed = model.local_telemetry?.smoke_passed ?? false;
  const preset = TOKEN_PRESETS.find((p) => p.id === presetId) ?? TOKEN_PRESETS[1];

  const estInUsd = (model.prompt_usd_1m * preset.inTokens) / 1_000_000;
  const estOutUsd = (model.completion_usd_1m * preset.outTokens) / 1_000_000;
  const estTotalUsd = estInUsd + estOutUsd;
  const estCachedInUsd = ((model.cache_read_usd_1m ?? 0) * preset.inTokens) / 1_000_000;

  const breakdownRows = [
    { label: "Paper Prior (35%)", value: model.breakdown.paper_prior },
    { label: "Local Reliability (35%)", value: model.breakdown.local_reliability },
    { label: "Capabilities (15%)", value: model.breakdown.capability },
    { label: "Cost Efficiency (15%)", value: model.breakdown.cost_efficiency },
  ];

  async function runSmokeTest() {
    if (!model || !apiKey) return;
    setSmokeBusy(true);
    try {
      const res = await apiFetch<{ passed: boolean; summary?: string }>(
        "/api/actions/smoke-test",
        apiKey,
        {
          method: "POST",
          body: JSON.stringify({ model: model.id }),
        },
      );
      if (res.passed) {
        toast.success(`Smoke test passed for ${model.id}`);
      } else {
        toast.warning(res.summary || `Smoke test had failures for ${model.id}`);
      }
      await refreshAll();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSmokeBusy(false);
    }
  }

  const providerSlug = model.id.includes("/") ? model.id.split("/")[0] : "openrouter";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
        >
          <button
            type="button"
            onClick={onBack}
            className="font-medium transition-colors hover:text-foreground"
          >
            Models
          </button>
          <ChevronRight className="h-3.5 w-3.5 opacity-60" />
          <button
            type="button"
            onClick={() => setBrainSubTab?.("catalog")}
            className="font-medium transition-colors hover:text-foreground"
          >
            All Models
          </button>
          <ChevronRight className="h-3.5 w-3.5 opacity-60" />
          <span className="font-mono text-muted-foreground">{providerSlug}</span>
          <ChevronRight className="h-3.5 w-3.5 opacity-60" />
          <span aria-current="page" className="max-w-40 truncate font-medium text-foreground sm:max-w-none">
            {model.name}
          </span>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={inCompare ? "secondary" : "outline"}
            size="sm"
            onClick={() => onToggleCompare(model.id)}
          >
            <Scale className="h-3.5 w-3.5" />
            {inCompare ? "In Compare" : "Compare"}
          </Button>
          {apiKey && (
            <Select
              onValueChange={async (role) => {
                try {
                  await apiFetch(`/api/profiles/${role}`, apiKey, {
                    method: "PUT",
                    body: JSON.stringify({ model: model.id }),
                  });
                  toast.success(`Set ${model.id} as primary for ${role}`);
                  await refreshAll();
                } catch (err) {
                  toast.error((err as Error).message);
                }
              }}
            >
              <SelectTrigger className="h-8 w-44 font-mono text-[11px]" aria-label="Assign to route">
                <SelectValue placeholder="Assign to Route..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="router/coding">router/coding</SelectItem>
                <SelectItem value="router/plan">router/plan</SelectItem>
                <SelectItem value="router/fast">router/fast</SelectItem>
                <SelectItem value="router/autocomplete">router/autocomplete</SelectItem>
              </SelectContent>
            </Select>
          )}
          {onUseInChat && (
            <Button size="sm" onClick={() => onUseInChat(model.id)}>
              <MessageSquare className="h-3.5 w-3.5" />
              Use in Chat
            </Button>
          )}
        </div>
      </div>

      <header className="space-y-4 border-b border-border/60 pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                {providerSlug}
              </span>
              <Badge variant="secondary" className="font-mono text-[10px]">
                {model.level}
              </Badge>
              <Badge variant={model.is_free ? "success" : "outline"} className="font-mono text-[10px]">
                {model.is_free ? (currency === "INR" ? "FREE ₹0" : "FREE $0") : "PAID"}
              </Badge>
              {releaseDate && (
                <span className="font-mono text-[11px] text-muted-foreground">
                  Released {releaseDate}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">{model.name}</h1>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
              <button
                type="button"
                aria-label={`Copy ${model.id}`}
                onClick={() => {
                  navigator.clipboard.writeText(model.id);
                  toast.success(`Copied ${model.id}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-foreground transition-colors hover:bg-accent"
              >
                <span>{model.id}</span>
                <Copy className="h-3 w-3 text-muted-foreground" />
              </button>
              <a
                href={`https://openrouter.ai/${model.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                OpenRouter <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
          <div className="rounded-xl border border-border/70 bg-card px-4 py-2.5 text-right">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Composite Score
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums text-primary">
              {model.master_score}
              <span className="text-xs font-normal text-muted-foreground"> / 100</span>
            </div>
          </div>
        </div>

        {model.description && (
          <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">
            {cleanDescription(model.description)}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
          <div className="rounded-xl border border-border/70 bg-card p-3.5">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Context Window
            </div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums">
              {fmtTokens(model.context_length)}
            </div>
          </div>
          <div className="rounded-xl border border-border/70 bg-card p-3.5">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Max Output
            </div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums">
              {fmtTokens(model.max_completion_tokens)}
            </div>
          </div>
          <div className="rounded-xl border border-border/70 bg-card p-3.5">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Input / 1M ({currency})
            </div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums">
              {formatPrice1M(model.prompt_usd_1m, model.prompt_inr_1m, currency, usdInrRate)}
            </div>
          </div>
          <div className="rounded-xl border border-border/70 bg-card p-3.5">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Output / 1M ({currency})
            </div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums">
              {formatPrice1M(model.completion_usd_1m, model.completion_inr_1m, currency, usdInrRate)}
            </div>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
          <Card className="border-border/80">
            <CardHeader className="pb-3">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                On This Page
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 pt-0">
              {(
                [
                  { id: "overview", label: "Overview & Cost", icon: Calculator },
                  {
                    id: "providers",
                    label: `Hosting Providers${endpoints.length > 0 ? ` (${endpoints.length})` : ""}`,
                    icon: Server,
                  },
                  { id: "telemetry", label: "Gateway Telemetry", icon: ShieldCheck },
                  { id: "specs", label: "Specs & Parameters", icon: Sparkles },
                  { id: "api", label: "API & Code Snippets", icon: Terminal },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      document
                        .getElementById(`section-${item.id}`)
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                      isActive
                        ? "border border-primary/25 bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardHeader className="pb-3">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Quick Routing &amp; Economics
              </CardTitle>
              <CardDescription className="text-[11px]">
                Launch this model directly or append OpenRouter speed/price modifiers.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 pt-0 text-xs">
              <div className="rounded-lg border border-border/70 bg-muted/25 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">{preset.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatCost(estTotalUsd, currency, usdInrRate)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Cache Read / 1M</span>
                  <span className="font-mono">
                    {(model.cache_read_usd_1m ?? 0) > 0
                      ? formatPrice1M(
                          model.cache_read_usd_1m,
                          model.cache_read_inr_1m,
                          currency,
                          usdInrRate,
                        )
                      : "—"}
                  </span>
                </div>
              </div>

              {onUseInChat && (
                <div className="space-y-2">
                  <Button
                    size="sm"
                    className="w-full gap-1.5"
                    onClick={() => onUseInChat(model.id)}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Open in Chat
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 font-mono text-[11px]"
                      onClick={() => onUseInChat(`${model.id}:nitro`)}
                    >
                      <Zap className="h-3 w-3 text-amber-500" />
                      :nitro
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 font-mono text-[11px]"
                      onClick={() => onUseInChat(`${model.id}:floor`)}
                    >
                      <Scale className="h-3 w-3 text-emerald-500" />
                      :floor
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </aside>

        <div className="space-y-6 lg:col-span-8">
          <section id="section-overview" className="scroll-mt-20 space-y-4">
            <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-primary" />
              Turn Cost Calculator ({currency})
            </CardTitle>
            <CardDescription>
              Preview real request cost using current OpenRouter per-1M pricing.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TOKEN_PRESETS.map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant={presetId === p.id ? "secondary" : "outline"}
                onClick={() => setPresetId(p.id)}
                className="h-7 text-[11px]"
              >
                {p.label}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
            <div className="text-muted-foreground">Input ({fmtTokens(preset.inTokens)})</div>
            <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
              {formatCost(estInUsd, currency, usdInrRate)}
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
            <div className="text-muted-foreground">Output ({fmtTokens(preset.outTokens)})</div>
            <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
              {formatCost(estOutUsd, currency, usdInrRate)}
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
            <div className="text-muted-foreground">Total Turn Est.</div>
            <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCost(estTotalUsd, currency, usdInrRate)}
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
            <div className="text-muted-foreground">Cached Input</div>
            <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
              {(model.cache_read_usd_1m ?? 0) > 0
                ? formatCost(estCachedInUsd, currency, usdInrRate)
                : "—"}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <CardTitle>Weighted Score Breakdown</CardTitle>
              <CardDescription>
                4-factor Master Brain profile across priors, local reliability, specs, and cost.
              </CardDescription>
            </div>
            <div
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5"
              role="group"
              aria-label="Detail page score chart mode"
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
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-xl border border-border/70 bg-muted/20 p-3">
              {graphTab === "battery" ? (
                <svg
                  viewBox="0 0 360 184"
                  className="h-44 w-full overflow-visible"
                  role="img"
                  aria-label={`${model.name} dotted battery matrix chart`}
                >
                  <defs>
                    <pattern
                      id="detail-dot-fill"
                      width="6"
                      height="6"
                      patternUnits="userSpaceOnUse"
                    >
                      <rect width="6" height="6" fill="var(--primary)" fillOpacity={0.14} />
                      <circle cx="3" cy="3" r="1.45" fill="var(--primary)" fillOpacity={0.92} />
                    </pattern>
                  </defs>
                  {[0, 50, 100].map((tick) => {
                    const y = 20 + 132 * (1 - tick / 100);
                    return (
                      <g key={tick}>
                        <line
                          x1={28}
                          x2={350}
                          y1={y}
                          y2={y}
                          stroke="currentColor"
                          strokeOpacity={0.1}
                          strokeDasharray={tick === 0 ? undefined : "3 3"}
                        />
                        <text
                          x={22}
                          y={y + 3}
                          textAnchor="end"
                          className="fill-muted-foreground font-mono text-[9px]"
                        >
                          {tick}
                        </text>
                      </g>
                    );
                  })}
                  {SCORE_AXES.map((ax, idx) => {
                    const val = model.breakdown[ax.key];
                    const ratio = Math.max(0.05, Math.min(1, val / 100));
                    const barH = 132 * ratio;
                    const slotW = 322 / SCORE_AXES.length;
                    const barW = 50;
                    const x = 28 + idx * slotW + (slotW - barW) / 2;
                    const y = 20 + 132 - barH;
                    return (
                      <g key={ax.key}>
                        <rect
                          x={x}
                          y={20}
                          width={barW}
                          height={132}
                          rx={7}
                          fill="var(--primary)"
                          fillOpacity={0.04}
                          stroke="var(--primary)"
                          strokeOpacity={0.25}
                        />
                        <rect
                          x={x + 2}
                          y={y + 2}
                          width={barW - 4}
                          height={Math.max(4, barH - 4)}
                          rx={5}
                          fill="url(#detail-dot-fill)"
                        />
                        <rect x={x + 3} y={y} width={barW - 6} height={3} rx={1.5} fill="var(--primary)" />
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
                          y={174}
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
                <div className="flex justify-center">
                  <svg
                    viewBox="0 0 270 190"
                    className="h-44 w-full max-w-xs overflow-visible"
                    role="img"
                    aria-label={`${model.name} 4-factor radar chart`}
                  >
                    {[25, 50, 75, 100].map((pct) => {
                      const pts = SCORE_AXES.map((ax) => {
                        const [px, py] = polarPoint(135, 95, (pct / 100) * 64, ax.angleDeg);
                        return `${px.toFixed(1)},${py.toFixed(1)}`;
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
                    {SCORE_AXES.map((ax) => {
                      const [x2, y2] = polarPoint(135, 95, 64, ax.angleDeg);
                      const [lx, ly] = polarPoint(135, 95, 82, ax.angleDeg);
                      return (
                        <g key={ax.key}>
                          <line
                            x1={135}
                            y1={95}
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
                      points={SCORE_AXES.map((ax) => {
                        const [px, py] = polarPoint(
                          135,
                          95,
                          (model.breakdown[ax.key] / 100) * 64,
                          ax.angleDeg,
                        );
                        return `${px.toFixed(1)},${py.toFixed(1)}`;
                      }).join(" ")}
                      fill="var(--primary)"
                      fillOpacity={0.24}
                      stroke="var(--primary)"
                      strokeWidth={2}
                    />
                  </svg>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {breakdownRows.map((row) => (
                <div
                  key={row.label}
                  className="rounded-lg border border-border/60 bg-muted/20 px-2.5 py-1.5"
                >
                  <div className="truncate text-[10px] text-muted-foreground">{row.label}</div>
                  <div className="font-mono text-xs font-semibold tabular-nums text-foreground">
                    {row.value}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card id="section-specs" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Specifications &amp; Parameters</CardTitle>
            <CardDescription>
              Modalities, tokenizer, and OpenRouter API parameters advertised by this model.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-[11px]">
                Input: {(model.input_modalities ?? ["text"]).join(", ")}
              </Badge>
              <Badge variant="outline" className="font-mono text-[11px]">
                Output: {(model.output_modalities ?? ["text"]).join(", ")}
              </Badge>
              {model.tokenizer && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  Tokenizer: {model.tokenizer}
                </Badge>
              )}
              {(model.cache_read_usd_1m ?? 0) > 0 && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  Cache Read/1M:{" "}
                  {formatPrice1M(model.cache_read_usd_1m, model.cache_read_inr_1m, currency, usdInrRate)}
                </Badge>
              )}
              {model.is_moderated && (
                <Badge variant="secondary" className="font-mono text-[11px]">
                  Moderated
                </Badge>
              )}
            </div>
            {model.supported_parameters.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {model.supported_parameters.map((param) => (
                  <Badge key={param} variant="secondary" className="font-mono text-[10px]">
                    {param}
                  </Badge>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
          </section>

          <section id="section-providers" className="scroll-mt-20 space-y-4">
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-primary" />
                  OpenRouter Routing Variants
                </CardTitle>
                <CardDescription>
                  Append <code className="font-mono">:nitro</code> for highest throughput or{" "}
                  <code className="font-mono">:floor</code> for lowest per-token price.
                </CardDescription>
              </div>
              {onUseInChat && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 font-mono text-xs"
                    onClick={() => onUseInChat(`${model.id}:nitro`)}
                  >
                    <Zap className="h-3.5 w-3.5 text-amber-500" />
                    Use :nitro
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 font-mono text-xs"
                    onClick={() => onUseInChat(`${model.id}:floor`)}
                  >
                    <Scale className="h-3.5 w-3.5 text-emerald-500" />
                    Use :floor
                  </Button>
                </div>
              )}
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Server className="h-4 w-4 text-primary" />
                Live OpenRouter Hosting Providers ({endpoints.length})
              </CardTitle>
              <CardDescription>
                Upstream providers, quantization, context limits, 30m uptime/latency/throughput, and per-1M pricing.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingEndpoints && endpoints.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Fetching live endpoints...
                </div>
              ) : endpoints.length === 0 ? (
                <div className="text-xs text-muted-foreground">
                  No per-provider endpoint breakdown returned by OpenRouter for{" "}
                  <code className="font-mono">{model.id}</code>.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Provider</TableHead>
                        <TableHead>Quantization</TableHead>
                        <TableHead>Context</TableHead>
                        <TableHead>Uptime</TableHead>
                        <TableHead>Latency</TableHead>
                        <TableHead>Throughput</TableHead>
                        <TableHead>In / 1M ({currency})</TableHead>
                        <TableHead>Out / 1M ({currency})</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {endpoints.map((ep, idx) => (
                        <TableRow key={`${ep.provider_name}-${idx}`}>
                          <TableCell className="text-xs font-medium">{ep.provider_name}</TableCell>
                          <TableCell className="font-mono text-xs">{ep.quantization}</TableCell>
                          <TableCell className="font-mono text-xs">{fmtTokens(ep.context_length)}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {fmtStat(ep.uptime_last_30m, "%")}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {fmtStat(ep.latency_last_30m, "ms")}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {fmtStat(ep.throughput_last_30m, " t/s")}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {formatPrice1M(ep.prompt_usd_1m, ep.prompt_inr_1m, currency, usdInrRate)}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {formatPrice1M(
                              ep.completion_usd_1m,
                              ep.completion_inr_1m,
                              currency,
                              usdInrRate,
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
          </section>

          <section id="section-telemetry" className="scroll-mt-20 space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-2">
              <div className="space-y-1">
                <CardTitle>Gateway Telemetry &amp; Verification</CardTitle>
                <CardDescription>
                  Live calls, fallbacks, and 4-case verification recorded in local SQLite.
                </CardDescription>
              </div>
              {smokePassed ? (
                <Badge variant="success" className="gap-1 font-mono text-[10px]">
                  <CheckCircle2 className="h-3 w-3" /> Verified
                </Badge>
              ) : (
                <Badge variant="outline" className="gap-1 font-mono text-[10px]">
                  <ShieldCheck className="h-3 w-3" /> Not Verified
                </Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg bg-muted/35 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">Calls</div>
                  <div className="font-mono text-sm font-semibold tabular-nums">{pulls}</div>
                </div>
                <div className="rounded-lg bg-muted/35 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">Success</div>
                  <div className="font-mono text-sm font-semibold tabular-nums">{successRate}</div>
                </div>
                <div className="rounded-lg bg-muted/35 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">Fallbacks</div>
                  <div className="font-mono text-sm font-semibold tabular-nums">
                    {model.local_telemetry?.fallbacks ?? 0}
                  </div>
                </div>
                <div className="rounded-lg bg-muted/35 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">Loops</div>
                  <div className="font-mono text-sm font-semibold tabular-nums">
                    {model.local_telemetry?.loops ?? 0}
                  </div>
                </div>
              </div>
              {apiKey && (
                <div className="flex justify-end pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={smokeBusy}
                    onClick={() => void runSmokeTest()}
                  >
                    {smokeBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FlaskConical className="h-3.5 w-3.5 text-emerald-500" />
                    )}
                    {smokeBusy ? "Verifying Model..." : "Run Model Verification"}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
          </section>

          <section id="section-api" className="scroll-mt-20 space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="space-y-1">
                <CardTitle>cURL (ORP Gateway)</CardTitle>
                <CardDescription>
                  Route through your local gateway with spend tracking, caching, and Loop Guard.
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                onClick={() => {
                  const snippet = `curl http://127.0.0.1:4000/v1/chat/completions \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer $OPENROUTER_API_KEY" \\\n  -d '{\n    "model": "${model.id}",\n    "messages": [{"role": "user", "content": "Hello"}]\n  }'`;
                  void navigator.clipboard.writeText(snippet);
                  toast.success("Copied cURL snippet");
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-xl border border-border/70 bg-muted/30 p-3.5 font-mono text-[11px] leading-relaxed text-foreground">
{`curl http://127.0.0.1:4000/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer $OPENROUTER_API_KEY" \\
  -d '{
    "model": "${model.id}",
    "messages": [{"role": "user", "content": "Hello"}]
  }'`}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="space-y-1">
                <CardTitle>Python (OpenAI SDK)</CardTitle>
                <CardDescription>
                  Drop-in OpenAI-compatible client pointed at <code className="font-mono">http://127.0.0.1:4000/v1</code>.
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                onClick={() => {
                  const snippet = `from openai import OpenAI\n\nclient = OpenAI(base_url="http://127.0.0.1:4000/v1", api_key="orp-local")\nresp = client.chat.completions.create(\n    model="${model.id}",\n    messages=[{"role": "user", "content": "Hello"}],\n)\nprint(resp.choices[0].message.content)`;
                  void navigator.clipboard.writeText(snippet);
                  toast.success("Copied Python snippet");
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-xl border border-border/70 bg-muted/30 p-3.5 font-mono text-[11px] leading-relaxed text-foreground">
{`from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:4000/v1", api_key="orp-local")
resp = client.chat.completions.create(
    model="${model.id}",
    messages=[{"role": "user", "content": "Hello"}],
)
print(resp.choices[0].message.content)`}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="space-y-1">
                <CardTitle>Claude Code / OpenCode CLI</CardTitle>
                <CardDescription>
                  Run coding agents through your local gateway with spend caps and secret redaction.
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                onClick={() => {
                  const snippet = `ANTHROPIC_BASE_URL=http://127.0.0.1:4000 ANTHROPIC_API_KEY=orp-local claude --model ${model.id}`;
                  void navigator.clipboard.writeText(snippet);
                  toast.success("Copied CLI command");
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-xl border border-border/70 bg-muted/30 p-3.5 font-mono text-[11px] leading-relaxed text-foreground">
{`ANTHROPIC_BASE_URL=http://127.0.0.1:4000 ANTHROPIC_API_KEY=orp-local claude --model ${model.id}`}
              </pre>
            </CardContent>
          </Card>
          </section>
        </div>
      </div>
    </div>
  );
}
