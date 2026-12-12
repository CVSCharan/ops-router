import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FinOpsLedger } from "@/components/finops/FinOpsLedger";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { LedgerResponse } from "@/lib/api";

afterEach(() => {
  cleanup();
});

vi.mock("@/lib/useGateway", () => ({
  useGateway: () => ({
    masterBrain: {
      categories: {
        code: {
          top: [
            {
              id: "deepseek/deepseek-chat-v3",
              name: "DeepSeek V3",
              prompt_usd_1m: 0.27,
              completion_usd_1m: 1.1,
              prompt_inr_1m: 22.8,
              completion_inr_1m: 93,
              is_free: false,
            },
          ],
        },
        free: {
          top: [
            {
              id: "qwen/qwen3-coder:free",
              name: "Qwen3 Coder Free",
              prompt_usd_1m: 0,
              completion_usd_1m: 0,
              prompt_inr_1m: 0,
              completion_inr_1m: 0,
              is_free: true,
            },
          ],
        },
      },
    },
  }),
}));

const LEDGER: LedgerResponse = {
  total: 1,
  window_cost_usd: 0.05,
  prompt_tokens: 10000,
  completion_tokens: 2000,
  cached_tokens: 0,
  usd_inr_rate: 84.5,
  retention_days: 60,
  items: [
    {
      id: 42,
      timestamp: "2026-12-12T10:00:00Z",
      role: "router/coding",
      model: "anthropic/claude-sonnet-4",
      prompt_tokens: 10000,
      completion_tokens: 2000,
      cached_tokens: 0,
      cost_usd: 0.05,
      latency_ms: 420,
      status: 200,
      fallback_used: 0,
      generation_id: "gen-abc123",
    },
  ],
};

describe("FinOpsLedger", () => {
  it("opens What-If Cost Simulator and shows alternative savings", () => {
    render(
      <TooltipProvider>
        <FinOpsLedger
          apiKey="test-key"
          currency="USD"
          setCurrency={vi.fn()}
          rate={84.5}
          days="30"
          setDays={vi.fn()}
          search=""
          setSearch={vi.fn()}
          page={0}
          setPage={vi.fn()}
          pageSize={25}
          setPageSize={vi.fn()}
          ledger={LEDGER}
          busy={false}
          setBusy={vi.fn()}
          onReloadLedger={vi.fn(async () => {})}
        />
      </TooltipProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Simulate cost for ledger row 42" }));
    expect(screen.getByText("What-If Cost Simulator")).toBeInTheDocument();
    expect(screen.getByText("DeepSeek V3")).toBeInTheDocument();
    expect(screen.getByText("Qwen3 Coder Free")).toBeInTheDocument();
  });
});
