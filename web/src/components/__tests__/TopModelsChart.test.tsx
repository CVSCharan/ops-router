import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TopModelsChart } from "@/components/TopModelsChart";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { MasterBrainModel } from "@/lib/api";

afterEach(() => {
  cleanup();
});

const SAMPLE_MODELS: MasterBrainModel[] = [
  {
    id: "anthropic/claude-sonnet-4",
    name: "Claude Sonnet 4",
    categories: ["code", "chat"],
    level: "L5",
    context_length: 200000,
    supported_parameters: ["tools", "reasoning"],
    prompt_usd_1m: 3.0,
    completion_usd_1m: 15.0,
    prompt_inr_1m: 253.5,
    completion_inr_1m: 1267.5,
    is_free: false,
    master_score: 91.5,
    breakdown: {
      paper_prior: 94,
      local_reliability: 92,
      capability: 95,
      cost_efficiency: 78,
    },
  },
  {
    id: "deepseek/deepseek-chat-v3-0324:free",
    name: "DeepSeek V3 Free",
    categories: ["code", "free"],
    level: "L4",
    context_length: 128000,
    supported_parameters: ["tools"],
    prompt_usd_1m: 0,
    completion_usd_1m: 0,
    prompt_inr_1m: 0,
    completion_inr_1m: 0,
    is_free: true,
    master_score: 86.2,
    breakdown: {
      paper_prior: 84,
      local_reliability: 82,
      capability: 85,
      cost_efficiency: 100,
    },
  },
];

describe("TopModelsChart", () => {
  it("fluctuates graph metrics when metric buttons are clicked", () => {
    render(
      <TooltipProvider>
        <TopModelsChart
          models={SAMPLE_MODELS}
          categoryLabel="Code & Engineering"
          currency="USD"
          usdInrRate={84.5}
          focusedModelId={null}
          onFocusModel={vi.fn()}
          onInspectModel={vi.fn()}
        />
      </TooltipProvider>,
    );

    expect(screen.getByText("91.5 / 100")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Context Window" }));
    expect(screen.getByText("200k ctx")).toBeTruthy();
    expect(screen.getByText("128k ctx")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cost / 1M" }));
    expect(screen.getByText("$0 Free")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "4-Factor Breakdown" }));
    expect(screen.getByText("Paper Prior (35%)")).toBeTruthy();
  });

  it("switches to focused single-model view and triggers Full Specs", () => {
    const onFocusModel = vi.fn();
    const onInspectModel = vi.fn();

    render(
      <TooltipProvider>
        <TopModelsChart
          models={SAMPLE_MODELS}
          categoryLabel="Code & Engineering"
          currency="INR"
          usdInrRate={84.5}
          focusedModelId="anthropic/claude-sonnet-4"
          onFocusModel={onFocusModel}
          onInspectModel={onInspectModel}
        />
      </TooltipProvider>,
    );

    expect(screen.getByText("Claude Sonnet 4 vs. Top-5 Average")).toBeTruthy();
    expect(screen.getByText("In / Out (INR)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Full Specs/i }));
    expect(onInspectModel).toHaveBeenCalledWith("anthropic/claude-sonnet-4");

    fireEvent.click(screen.getByRole("button", { name: /All Top 2/i }));
    expect(onFocusModel).toHaveBeenCalledWith(null);
  });
});
