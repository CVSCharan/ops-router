import {
  BarChart3,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  MessageSquare,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiFetch, type MasterBrainModel } from "@/lib/api";
import { useGateway } from "@/lib/useGateway";

interface ModelDetailDialogProps {
  model: MasterBrainModel | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inCompare: boolean;
  onToggleCompare: (modelId: string) => void;
  onUseInChat?: (modelId: string) => void;
}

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

export function ModelDetailDialog({
  model,
  open,
  onOpenChange,
  inCompare,
  onToggleCompare,
  onUseInChat,
}: ModelDetailDialogProps) {
  const { apiKey, currency, refreshAll } = useGateway();

  if (!model) return null;

  function fmtPrice(usd?: number, inr?: number): string {
    const u = usd ?? 0;
    const i = inr ?? 0;
    if (u === 0) return "$0 / ₹0";
    return currency === "INR" ? `₹${i.toFixed(2)}` : `$${u.toFixed(2)}`;
  }

  const releaseDate = fmtDate(model.created);
  const pulls = model.local_telemetry?.pulls ?? 0;
  const successes = model.local_telemetry?.successes ?? 0;
  const successRate = pulls > 0 ? `${Math.round((successes / pulls) * 100)}%` : "—";
  const smokePassed = model.local_telemetry?.smoke_passed ?? false;

  const breakdownRows = [
    { label: "Paper Prior (35%)", value: model.breakdown.paper_prior },
    { label: "Local Reliability (35%)", value: model.breakdown.local_reliability },
    { label: "Capabilities (15%)", value: model.breakdown.capability },
    { label: "Cost Efficiency (15%)", value: model.breakdown.cost_efficiency },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-label={`Model details for ${model.name}`}
        className="flex h-[78vh] max-h-[600px] max-w-3xl flex-col gap-0 overflow-hidden p-0"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {model.is_free && <Sparkles className="h-4 w-4 shrink-0 text-emerald-500" />}
              <h2 className="truncate text-base font-semibold tracking-tight">{model.name}</h2>
              <Badge variant="secondary" className="font-mono text-[10px]">
                {model.level}
              </Badge>
              <Badge variant={model.is_free ? "success" : "outline"} className="font-mono text-[10px]">
                {model.is_free ? "FREE $0" : "PAID"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-mono">{model.id}</span>
              <button
                type="button"
                aria-label={`Copy ${model.id}`}
                onClick={() => {
                  navigator.clipboard.writeText(model.id);
                  toast.success(`Copied ${model.id}`);
                }}
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] hover:bg-accent hover:text-foreground"
              >
                <Copy className="h-3 w-3" />
                Copy
              </button>
              <a
                href={`https://openrouter.ai/${model.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-emerald-600 hover:underline dark:text-emerald-400"
              >
                OpenRouter <ExternalLink className="h-3 w-3" />
              </a>
              {releaseDate && <span className="font-mono text-[11px]">· Released {releaseDate}</span>}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close model details"
            onClick={() => onOpenChange(false)}
            className="h-8 w-8 shrink-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <Tabs
          defaultValue="overview"
          orientation="vertical"
          className="flex min-h-0 flex-1 flex-col sm:flex-row"
        >
          <TabsList className="flex h-auto w-full shrink-0 flex-row flex-wrap items-stretch justify-start gap-1 rounded-none border-b border-border bg-muted/20 p-2.5 sm:w-48 sm:flex-col sm:flex-nowrap sm:border-b-0 sm:border-r">
            {[
              { value: "overview", label: "Overview & Pricing", icon: SlidersHorizontal },
              { value: "capabilities", label: "Capabilities", icon: Cpu },
              { value: "telemetry", label: "Rank & Telemetry", icon: BarChart3 },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <TabsTrigger
                  key={item.value}
                  value={item.value}
                  className="w-auto justify-start gap-2.5 rounded-md border border-transparent px-2.5 py-2 text-xs font-medium text-muted-foreground hover:text-foreground data-[state=active]:border-emerald-500/25 data-[state=active]:bg-emerald-500/10 data-[state=active]:text-foreground data-[state=active]:shadow-none sm:w-full"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </TabsTrigger>
              );
            })}
          </TabsList>

          <div className="flex-1 overflow-y-auto p-5 text-xs">
            <TabsContent value="overview" className="mt-0 space-y-4">
              {model.description && (
                <p className="leading-relaxed text-muted-foreground">{model.description}</p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Context Window
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold">
                    {fmtTokens(model.context_length)}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Max Output
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold">
                    {fmtTokens(model.max_completion_tokens)}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Input / 1M ({currency})
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold">
                    {fmtPrice(model.prompt_usd_1m, model.prompt_inr_1m)}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Output / 1M ({currency})
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold">
                    {fmtPrice(model.completion_usd_1m, model.completion_inr_1m)}
                  </div>
                </div>
              </div>

              {(model.cache_read_usd_1m ?? 0) > 0 && (
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <span className="text-muted-foreground">Prompt Cache Read / 1M ({currency})</span>
                  <span className="font-mono font-semibold">
                    {fmtPrice(model.cache_read_usd_1m, model.cache_read_inr_1m)}
                  </span>
                </div>
              )}
            </TabsContent>

            <TabsContent value="capabilities" className="mt-0 space-y-4">
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5">
                <span className="text-[11px] font-medium text-muted-foreground">Specs:</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  In: {(model.input_modalities ?? ["text"]).join(", ")}
                </Badge>
                <Badge variant="outline" className="font-mono text-[10px]">
                  Out: {(model.output_modalities ?? ["text"]).join(", ")}
                </Badge>
                {model.tokenizer && (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    Tokenizer: {model.tokenizer}
                  </Badge>
                )}
                {model.is_moderated && (
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    Moderated
                  </Badge>
                )}
              </div>

              {model.supported_parameters.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    Supported Parameters
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {model.supported_parameters.map((param) => (
                      <Badge key={param} variant="secondary" className="font-mono text-[10px]">
                        {param}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-muted-foreground">No additional parameter metadata advertised.</p>
              )}
            </TabsContent>

            <TabsContent value="telemetry" className="mt-0 space-y-4">
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium">Weighted Rank Score</span>
                  <Badge variant="success" className="font-mono">
                    {model.master_score} / 100
                  </Badge>
                </div>
                <div className="space-y-1.5">
                  {breakdownRows.map((row) => (
                    <div key={row.label} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] text-muted-foreground">
                        <span>{row.label}</span>
                        <span className="font-mono text-foreground">{row.value}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.min(100, Math.max(0, row.value))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium">Local Gateway Telemetry</span>
                  {smokePassed ? (
                    <Badge variant="success" className="gap-1 font-mono text-[10px]">
                      <CheckCircle2 className="h-3 w-3" /> Smoke Passed
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="gap-1 font-mono text-[10px]">
                      <ShieldCheck className="h-3 w-3" /> Not Smoke-Tested
                    </Badge>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="rounded bg-muted/40 px-2.5 py-1.5">
                    <div className="text-muted-foreground">Local Calls</div>
                    <div className="font-mono text-sm font-semibold">{pulls}</div>
                  </div>
                  <div className="rounded bg-muted/40 px-2.5 py-1.5">
                    <div className="text-muted-foreground">Success Rate</div>
                    <div className="font-mono text-sm font-semibold">{successRate}</div>
                  </div>
                  <div className="rounded bg-muted/40 px-2.5 py-1.5">
                    <div className="text-muted-foreground">Fallbacks</div>
                    <div className="font-mono text-sm font-semibold">
                      {model.local_telemetry?.fallbacks ?? 0}
                    </div>
                  </div>
                  <div className="rounded bg-muted/40 px-2.5 py-1.5">
                    <div className="text-muted-foreground">Loop Guards</div>
                    <div className="font-mono text-sm font-semibold">
                      {model.local_telemetry?.loops ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            </TabsContent>
          </div>
        </Tabs>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={inCompare ? "secondary" : "outline"}
              size="sm"
              onClick={() => onToggleCompare(model.id)}
            >
              <Scale className="h-3.5 w-3.5" />
              {inCompare ? "Remove from Compare" : "Add to Compare"}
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
                <SelectTrigger className="h-8 w-36 font-mono text-[11px]">
                  <SelectValue placeholder="Set for Profile..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="router/coding">router/coding</SelectItem>
                  <SelectItem value="router/plan">router/plan</SelectItem>
                  <SelectItem value="router/fast">router/fast</SelectItem>
                  <SelectItem value="router/autocomplete">router/autocomplete</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            {onUseInChat && (
              <Button
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onUseInChat(model.id);
                }}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Use in Chat
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
