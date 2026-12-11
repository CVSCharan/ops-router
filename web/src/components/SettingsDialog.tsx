import { useEffect, useState } from "react";
import {
  KeyRound,
  Plug,
  Plus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { InfoTip } from "@/components/ui/tooltip";
import {
  apiFetch,
  type CurrencyCode,
  type CustomProviderItem,
  type McpRegistryResponse,
} from "@/lib/api";
import { useGateway } from "@/lib/useGateway";

interface SettingsSnapshot {
  usd_inr_rate: number;
  soft_alert_usd: number;
  monthly_cap_usd: number;
  ledger_retention_days: number;
  max_chat_sessions: number;
  max_messages_per_chat: number;
  rate_limit_rpm: number;
  redact_outbound_secrets: boolean;
  compact_stale_tools: boolean;
  ollama_base_url: string;
  ollama_fallback_model: string;
  openrouter_key_set: boolean;
  openrouter_key_hint: string;
  telegram_configured: boolean;
  telegram_chat_id: string;
}

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dark: boolean;
  onDarkChange: (next: boolean) => void;
  themePreset: "emerald" | "slate" | "amber";
  onThemePresetChange: (next: "emerald" | "slate" | "amber") => void;
}

export function SettingsDialog({
  open,
  onOpenChange,
  dark,
  onDarkChange,
  themePreset,
  onThemePresetChange,
}: SettingsDialogProps) {
  const {
    apiKey,
    currency,
    setCurrency,
    selectedChatModel,
    setSelectedChatModel,
    profiles,
    refreshAll,
  } = useGateway();

  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [usdInr, setUsdInr] = useState("84.5");
  const [softUsd, setSoftUsd] = useState("10.00");
  const [capUsd, setCapUsd] = useState("15.00");
  const [retentionDays, setRetentionDays] = useState("60");
  const [maxChats, setMaxChats] = useState("25");
  const [maxMsgs, setMaxMsgs] = useState("100");
  const [rpm, setRpm] = useState("60");
  const [redactSecrets, setRedactSecrets] = useState(true);
  const [compactTools, setCompactTools] = useState(true);
  const [orKeyInput, setOrKeyInput] = useState("");
  const [tgTokenInput, setTgTokenInput] = useState("");
  const [tgChatId, setTgChatId] = useState("");
  const [ollamaUrl, setOllamaUrl] = useState("");
  const [ollamaModel, setOllamaModel] = useState("qwen2.5-coder:7b");
  const [providers, setProviders] = useState<CustomProviderItem[]>([]);
  const [provId, setProvId] = useState("");
  const [provUrl, setProvUrl] = useState("");
  const [provModels, setProvModels] = useState("");
  const [provKey, setProvKey] = useState("");
  const [mcpData, setMcpData] = useState<McpRegistryResponse | null>(null);
  const [mcpId, setMcpId] = useState("");
  const [mcpCmd, setMcpCmd] = useState("");
  const [mcpArgs, setMcpArgs] = useState("");
  const [mcpUrl, setMcpUrl] = useState("");
  const [mcpJson, setMcpJson] = useState("");
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !apiKey) return;
    let active = true;
    void (async () => {
      try {
        const [res, provRes, mcpRes] = await Promise.all([
          apiFetch<SettingsSnapshot>("/api/settings", apiKey),
          apiFetch<{ providers: CustomProviderItem[] }>("/api/providers", apiKey),
          apiFetch<McpRegistryResponse>("/api/mcp-servers", apiKey),
        ]);
        if (!active) return;
        setSnapshot(res);
        setProviders(provRes.providers || []);
        setMcpData(mcpRes);
        setUsdInr(String(res.usd_inr_rate));
        setSoftUsd(res.soft_alert_usd.toFixed(2));
        setCapUsd(res.monthly_cap_usd.toFixed(2));
        setRetentionDays(String(res.ledger_retention_days));
        setMaxChats(String(res.max_chat_sessions));
        setMaxMsgs(String(res.max_messages_per_chat));
        setRpm(String(res.rate_limit_rpm));
        setRedactSecrets(res.redact_outbound_secrets);
        setCompactTools(res.compact_stale_tools ?? true);
        setTgChatId(res.telegram_chat_id || "");
        setOllamaUrl(res.ollama_base_url || "");
        setOllamaModel(res.ollama_fallback_model || "qwen2.5-coder:7b");
        setOrKeyInput("");
        setTgTokenInput("");
      } catch (err) {
        if (active) toast.error((err as Error).message);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, apiKey]);

  async function saveSettings() {
    if (!apiKey) {
      toast.error("Connect your GATEWAY_API_KEY first.");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        usd_inr_rate: Number.parseFloat(usdInr),
        soft_alert_usd: Number.parseFloat(softUsd),
        monthly_cap_usd: Number.parseFloat(capUsd),
        ledger_retention_days: Number.parseInt(retentionDays, 10),
        max_chat_sessions: Number.parseInt(maxChats, 10),
        max_messages_per_chat: Number.parseInt(maxMsgs, 10),
        rate_limit_rpm: Number.parseInt(rpm, 10),
        redact_outbound_secrets: redactSecrets,
        compact_stale_tools: compactTools,
        telegram_chat_id: tgChatId.trim(),
        ollama_base_url: ollamaUrl.trim(),
        ollama_fallback_model: ollamaModel.trim() || "qwen2.5-coder:7b",
      };
      if (orKeyInput.trim()) payload.openrouter_api_key = orKeyInput.trim();
      if (tgTokenInput.trim()) payload.telegram_bot_token = tgTokenInput.trim();

      const updated = await apiFetch<SettingsSnapshot>("/api/settings", apiKey, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setSnapshot(updated);
      setOrKeyInput("");
      setTgTokenInput("");
      toast.success("Settings saved to .env and applied live");
      await refreshAll();
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-label="Gateway settings"
        className="flex h-[82vh] max-h-[680px] max-w-3xl flex-col gap-0 overflow-hidden p-0"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold">ORP Gateway Settings</h2>
            <p className="text-xs text-muted-foreground">
              Manage UI defaults, budget caps, guardrails, and integrations live without restarting.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>

        <Tabs
          defaultValue="general"
          orientation="vertical"
          className="flex min-h-0 flex-1 flex-col sm:flex-row"
        >
          <TabsList className="flex h-auto w-full shrink-0 flex-row flex-wrap items-stretch justify-start gap-1 rounded-none border-b border-border bg-muted/20 p-2.5 sm:w-52 sm:flex-col sm:flex-nowrap sm:border-b-0 sm:border-r">
            {[
              { value: "general", label: "General", icon: SlidersHorizontal },
              { value: "budget", label: "Budget & Retention", icon: Wallet },
              { value: "guardrails", label: "Guardrails", icon: ShieldAlert },
              { value: "integrations", label: "Integrations & Keys", icon: KeyRound },
              { value: "mcp", label: "MCP Servers", icon: Plug },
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

          <div className="flex-1 overflow-y-auto p-5">
            <TabsContent value="general" className="mt-0 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Default Display Currency
                </span>
                <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyCode)}>
                  <SelectTrigger className="w-full" aria-label="Default currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">$ USD (US Dollar)</SelectItem>
                    <SelectItem value="INR">₹ INR (Indian Rupee)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  USD → INR Exchange Rate
                  <InfoTip
                    label="USD INR rate"
                    text="Conversion multiplier used across FinOps Spend, Model Brain, and Chat Pricing Strip."
                  />
                </span>
                <Input
                  type="number"
                  step="0.1"
                  min="1"
                  value={usdInr}
                  onChange={(e) => setUsdInr(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Default Chat Profile
                </span>
                <Select value={selectedChatModel} onValueChange={setSelectedChatModel}>
                  <SelectTrigger className="w-full" aria-label="Default chat model">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(profiles).length > 0
                      ? Object.keys(profiles)
                      : ["router/auto", "router/coding", "router/plan", "router/fast", "router/free"]
                    ).map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Appearance &amp; Theme Preset
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={dark ? "default" : "outline"}
                    size="sm"
                    onClick={() => onDarkChange(true)}
                  >
                    Dark
                  </Button>
                  <Button
                    variant={!dark ? "default" : "outline"}
                    size="sm"
                    onClick={() => onDarkChange(false)}
                  >
                    Light
                  </Button>
                  <span className="mx-1 self-center text-border">|</span>
                  {(
                    [
                      { id: "emerald", label: "Obsidian Emerald" },
                      { id: "slate", label: "Midnight Slate" },
                      { id: "amber", label: "Amber Studio" },
                    ] as const
                  ).map((preset) => (
                    <Button
                      key={preset.id}
                      variant={themePreset === preset.id ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => onThemePresetChange(preset.id)}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="budget" className="mt-0 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Soft Alert (USD)
                </span>
                <Input
                  type="number"
                  step="0.5"
                  value={softUsd}
                  onChange={(e) => setSoftUsd(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Monthly Hard Cap (USD)
                </span>
                <Input
                  type="number"
                  step="1"
                  value={capUsd}
                  onChange={(e) => setCapUsd(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Ledger Retention (Days)
                </span>
                <Input
                  type="number"
                  min="1"
                  max="365"
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Max Chats
                  </span>
                  <Input
                    type="number"
                    min="1"
                    max="200"
                    value={maxChats}
                    onChange={(e) => setMaxChats(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Msgs / Chat
                  </span>
                  <Input
                    type="number"
                    min="10"
                    max="500"
                    value={maxMsgs}
                    onChange={(e) => setMaxMsgs(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="guardrails" className="mt-0 space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-3">
              <div className="space-y-1">
                <div className="text-xs font-medium">Outbound Secret-Redaction Firewall</div>
                <p className="text-[11px] text-muted-foreground">
                  Automatically redacts sk-, ghp_, AKIA, and PEM private keys before forwarding to OpenRouter.
                </p>
              </div>
              <Button
                variant={redactSecrets ? "default" : "outline"}
                size="sm"
                onClick={() => setRedactSecrets((v) => !v)}
              >
                {redactSecrets ? "Enabled" : "Disabled"}
              </Button>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-3">
              <div className="space-y-1">
                <div className="text-xs font-medium">Compact Stale Tool Outputs</div>
                <p className="text-[11px] text-muted-foreground">
                  Trims oversized tool logs older than recent turns while keeping your system prompt KV-cache intact.
                </p>
              </div>
              <Button
                variant={compactTools ? "default" : "outline"}
                size="sm"
                onClick={() => setCompactTools((v) => !v)}
              >
                {compactTools ? "Enabled" : "Disabled"}
              </Button>
            </div>
            <div className="space-y-1.5 max-w-xs">
              <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Rate Limit (RPM)
                <InfoTip
                  label="Rate limit RPM"
                  text="Sliding-window requests per minute on /v1/chat/completions (0 disables rate limiting)."
                />
              </span>
              <Input
                type="number"
                min="0"
                max="6000"
                value={rpm}
                onChange={(e) => setRpm(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
          </TabsContent>

          <TabsContent value="integrations" className="mt-0 space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  OpenRouter API Key (Write-Only)
                </span>
                <Badge variant={snapshot?.openrouter_key_set ? "success" : "warning"} className="font-mono text-[10px]">
                  {snapshot?.openrouter_key_set ? `Set (${snapshot.openrouter_key_hint})` : "Missing"}
                </Badge>
              </div>
              <Input
                type="password"
                value={orKeyInput}
                onChange={(e) => setOrKeyInput(e.target.value)}
                placeholder="Leave blank to keep existing sk-or-v1-... key"
                className="font-mono text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Local Ollama / LM Studio URL ($0 Fallback)
                </span>
                <Input
                  value={ollamaUrl}
                  onChange={(e) => setOllamaUrl(e.target.value)}
                  placeholder="http://127.0.0.1:11434/v1"
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Local Fallback Model
                </span>
                <Input
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                  placeholder="qwen2.5-coder:7b"
                  className="font-mono text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Telegram Bot Token (Write-Only)
                  </span>
                  <Badge variant={snapshot?.telegram_configured ? "success" : "outline"} className="text-[10px]">
                    {snapshot?.telegram_configured ? "Configured" : "Optional"}
                  </Badge>
                </div>
                <Input
                  type="password"
                  value={tgTokenInput}
                  onChange={(e) => setTgTokenInput(e.target.value)}
                  placeholder="Leave blank to keep existing token"
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Telegram Chat ID
                </span>
                <Input
                  value={tgChatId}
                  onChange={(e) => setTgChatId(e.target.value)}
                  placeholder="e.g. 123456789"
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Custom AI Providers (OpenAI-Compatible)</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  custom:&lt;id&gt;/&lt;model&gt;
                </Badge>
              </div>
              {providers.length > 0 && (
                <div className="space-y-1.5">
                  {providers.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium font-mono">
                          {p.id} <span className="text-muted-foreground">· {p.base_url}</span>
                        </div>
                        <div className="truncate font-mono text-[10px] text-muted-foreground">
                          Models: {p.models.join(", ") || "any"} · {p.key_set ? p.key_hint : "No key"}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete provider ${p.id}`}
                        className="h-7 w-7 shrink-0"
                        onClick={async () => {
                          try {
                            const res = await apiFetch<{ providers: CustomProviderItem[] }>(
                              `/api/providers/${encodeURIComponent(p.id)}`,
                              apiKey,
                              { method: "DELETE" },
                            );
                            setProviders(res.providers);
                            toast.success(`Removed provider ${p.id}`);
                          } catch (err) {
                            toast.error((err as Error).message);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  value={provId}
                  onChange={(e) => setProvId(e.target.value)}
                  placeholder="ID (e.g. groq, vllm)"
                  className="h-8 font-mono text-xs"
                />
                <Input
                  value={provUrl}
                  onChange={(e) => setProvUrl(e.target.value)}
                  placeholder="Base URL (https://api.groq.com/openai/v1)"
                  className="h-8 font-mono text-xs"
                />
                <Input
                  value={provModels}
                  onChange={(e) => setProvModels(e.target.value)}
                  placeholder="Models (comma-separated)"
                  className="h-8 font-mono text-xs"
                />
                <div className="flex gap-1.5">
                  <Input
                    type="password"
                    value={provKey}
                    onChange={(e) => setProvKey(e.target.value)}
                    placeholder="API Key (write-only)"
                    className="h-8 font-mono text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!provId.trim() || !provUrl.trim()}
                    onClick={async () => {
                      try {
                        const res = await apiFetch<{ providers: CustomProviderItem[] }>(
                          "/api/providers",
                          apiKey,
                          {
                            method: "POST",
                            body: JSON.stringify({
                              id: provId.trim(),
                              name: provId.trim(),
                              base_url: provUrl.trim(),
                              models: provModels,
                              api_key: provKey.trim(),
                            }),
                          },
                        );
                        setProviders(res.providers);
                        setProvId("");
                        setProvUrl("");
                        setProvModels("");
                        setProvKey("");
                        toast.success("Saved custom AI provider");
                      } catch (err) {
                        toast.error((err as Error).message);
                      }
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="mcp" className="mt-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
              <div className="flex items-center gap-2 text-xs">
                <Plug className="h-3.5 w-3.5 text-emerald-500" />
                <span className="font-medium">Enabled Tool Schema Overhead:</span>
                <Badge
                  variant={mcpData?.high_overhead_warning ? "warning" : "success"}
                  className="font-mono text-[10px]"
                >
                  ~{mcpData?.total_enabled_schema_tokens ?? 0} tokens/turn
                </Badge>
              </div>
              {mcpData?.high_overhead_warning && (
                <span className="text-[11px] text-amber-600 dark:text-amber-400">
                  High overhead (&gt;2,000 tokens/turn) — disable unused MCPs to save spend.
                </span>
              )}
            </div>

            {(mcpData?.servers ?? []).length > 0 && (
              <div className="space-y-2">
                {(mcpData?.servers ?? []).map((srv) => (
                  <div
                    key={srv.id}
                    className="space-y-1.5 rounded-lg border border-border bg-background p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono font-medium">
                          <span>{srv.id}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {srv.transport}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px]">
                            {srv.tool_count} tools · ~{srv.est_schema_tokens} tok
                          </Badge>
                        </div>
                        <div className="truncate font-mono text-[10px] text-muted-foreground">
                          {srv.transport === "http"
                            ? srv.url
                            : `${srv.command} ${srv.args.join(" ")}`.trim()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant={srv.enabled ? "default" : "outline"}
                          onClick={async () => {
                            try {
                              const next = await apiFetch<McpRegistryResponse>(
                                `/api/mcp-servers/${encodeURIComponent(srv.id)}`,
                                apiKey,
                                {
                                  method: "PATCH",
                                  body: JSON.stringify({ enabled: !srv.enabled }),
                                },
                              );
                              setMcpData(next);
                            } catch (err) {
                              toast.error((err as Error).message);
                            }
                          }}
                        >
                          {srv.enabled ? "Enabled" : "Disabled"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={inspectingId === srv.id}
                          onClick={async () => {
                            setInspectingId(srv.id);
                            try {
                              const next = await apiFetch<McpRegistryResponse>(
                                `/api/mcp-servers/${encodeURIComponent(srv.id)}/inspect`,
                                apiKey,
                                { method: "POST" },
                              );
                              setMcpData(next);
                              toast.success(`Inspected tools on ${srv.id}`);
                            } catch (err) {
                              toast.error((err as Error).message);
                            } finally {
                              setInspectingId(null);
                            }
                          }}
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${inspectingId === srv.id ? "animate-spin" : ""}`}
                          />
                          Inspect
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Delete MCP server ${srv.id}`}
                          className="h-7 w-7"
                          onClick={async () => {
                            try {
                              const next = await apiFetch<McpRegistryResponse>(
                                `/api/mcp-servers/${encodeURIComponent(srv.id)}`,
                                apiKey,
                                { method: "DELETE" },
                              );
                              setMcpData(next);
                              toast.success(`Removed MCP server ${srv.id}`);
                            } catch (err) {
                              toast.error((err as Error).message);
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </div>
                    {srv.tools.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {srv.tools.slice(0, 12).map((t) => (
                          <Badge key={t} variant="outline" className="font-mono text-[10px]">
                            {t}
                          </Badge>
                        ))}
                        {srv.tools.length > 12 && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            +{srv.tools.length - 12} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3">
              <div className="text-xs font-semibold">Add MCP Server (stdio or HTTP)</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  value={mcpId}
                  onChange={(e) => setMcpId(e.target.value)}
                  placeholder="Server ID (e.g. context7)"
                  className="h-8 font-mono text-xs"
                />
                <Input
                  value={mcpUrl}
                  onChange={(e) => setMcpUrl(e.target.value)}
                  placeholder="HTTP URL (optional, http://...)"
                  className="h-8 font-mono text-xs"
                />
                <Input
                  value={mcpCmd}
                  onChange={(e) => setMcpCmd(e.target.value)}
                  placeholder="Command (e.g. npx)"
                  className="h-8 font-mono text-xs"
                />
                <div className="flex gap-1.5">
                  <Input
                    value={mcpArgs}
                    onChange={(e) => setMcpArgs(e.target.value)}
                    placeholder="Args (e.g. -y @upstash/context7-mcp)"
                    className="h-8 font-mono text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!mcpId.trim() || (!mcpCmd.trim() && !mcpUrl.trim())}
                    onClick={async () => {
                      try {
                        const next = await apiFetch<McpRegistryResponse>("/api/mcp-servers", apiKey, {
                          method: "POST",
                          body: JSON.stringify({
                            id: mcpId.trim(),
                            command: mcpCmd.trim(),
                            args: mcpArgs.trim(),
                            url: mcpUrl.trim(),
                          }),
                        });
                        setMcpData(next);
                        setMcpId("");
                        setMcpCmd("");
                        setMcpArgs("");
                        setMcpUrl("");
                        toast.success("Added MCP server");
                      } catch (err) {
                        toast.error((err as Error).message);
                      }
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5 border-t border-border pt-2">
                <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Or Paste Standard mcpServers JSON
                </div>
                <Textarea
                  value={mcpJson}
                  onChange={(e) => setMcpJson(e.target.value)}
                  rows={3}
                  placeholder='{"mcpServers": {"context7": {"command": "npx", "args": ["-y", "@upstash/context7-mcp"]}}}'
                  className="font-mono text-[11px]"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!mcpJson.trim()}
                  onClick={async () => {
                    try {
                      const next = await apiFetch<McpRegistryResponse>("/api/mcp-servers", apiKey, {
                        method: "POST",
                        body: JSON.stringify({ mcp_json: mcpJson }),
                      });
                      setMcpData(next);
                      setMcpJson("");
                      toast.success("Imported mcpServers JSON");
                    } catch (err) {
                      toast.error((err as Error).message);
                    }
                  }}
                >
                  Import JSON
                </Button>
              </div>
            </div>
          </TabsContent>
          </div>
        </Tabs>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-muted/10 px-5 py-3">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" disabled={!apiKey || saving} onClick={() => void saveSettings()}>
            {saving ? "Saving..." : "Save Settings"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
