import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FinOpsInsights } from "@/components/finops/FinOpsInsights";
import type { FinOpsInsightsResponse, SpendResponse } from "@/lib/api";

afterEach(() => {
  cleanup();
});

const SPEND: SpendResponse = {
  month: "2026-12",
  spent_usd: 1.25,
  soft_alert_usd: 10,
  hard_cap_usd: 15,
  total_requests: 12,
  total_prompt_tokens: 12000,
  total_completion_tokens: 3000,
  total_cached_tokens: 4000,
  by_role: [{ role: "router/coding", requests: 12, cost_usd: 1.25, cached_tokens: 4000 }],
  by_model: [{ model: "anthropic/claude-sonnet-4", requests: 12, cost_usd: 1.25, cached_tokens: 4000 }],
};

const INSIGHTS: FinOpsInsightsResponse = {
  window_days: 30,
  burn_rate: {
    active_days: 4,
    avg_daily_usd: 0.31,
    projected_month_usd: 9.3,
    days_to_cap: 44,
    high_context_count: 1,
  },
  model_reliability: [
    {
      model: "anthropic/claude-sonnet-4",
      requests: 12,
      avg_latency_ms: 420,
      p95_latency_ms: 780,
      error_rate_pct: 0,
      fallback_rate_pct: 0,
    },
  ],
  by_mode: [{ mode: "web-chat", requests: 12, cost_usd: 1.25 }],
  by_workspace: [{ workspace: "payments-api", requests: 10, cost_usd: 1.1 }],
  top_sessions: [{ session_id: "chat-1", requests: 8, cost_usd: 0.9 }],
};

describe("FinOpsInsights", () => {
  it("renders workspace spend breakdown and triggers Markdown report download", () => {
    const createUrl = vi.fn(() => "blob:mock-report");
    const revokeUrl = vi.fn();
    vi.stubGlobal("URL", { ...URL, createObjectURL: createUrl, revokeObjectURL: revokeUrl });

    render(<FinOpsInsights spend={SPEND} insights={INSIGHTS} currency="USD" rate={84.5} />);

    expect(screen.getByText("payments-api")).toBeInTheDocument();
    expect(screen.getByText("Workspace / Repo")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Export Report/i }));
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(revokeUrl).toHaveBeenCalledWith("blob:mock-report");
  });
});
