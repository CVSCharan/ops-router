import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TopModelInspector } from "@/components/TopModelInspector";
import type { MasterBrainModel } from "@/lib/api";

afterEach(() => {
  cleanup();
});

const SAMPLE_MODELS: MasterBrainModel[] = [
  {
    id: "anthropic/claude-sonnet-4",
    name: "Claude Sonnet 4",
    description: "Frontier coding model with strong reasoning and tool use.",
    categories: ["code", "chat"],
    level: "L5",
    context_length: 200000,
    tokenizer: "Claude",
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

describe("TopModelInspector", () => {
  it("renders dotted battery matrix, switches to radar, and toggles Compare Top 2", () => {
    const onOpenFullPage = vi.fn();
    const onSelectModel = vi.fn();

    render(
      <TopModelInspector
        model={SAMPLE_MODELS[0]}
        rankIndex={0}
        allTopModels={SAMPLE_MODELS}
        currency="USD"
        usdInrRate={84.5}
        inCompare={false}
        onSelectModel={onSelectModel}
        onToggleCompare={vi.fn()}
        onUseInChat={vi.fn()}
        onOpenFullPage={onOpenFullPage}
      />,
    );

    expect(
      screen.getByRole("img", { name: "Claude Sonnet 4 dotted battery matrix chart" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Radar" }));
    expect(
      screen.getByRole("img", { name: "Claude Sonnet 4 4-factor radar chart" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Compare Top 2" }));
    expect(screen.getByText("DeepSeek V3 Free")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Full Specs/i }));
    expect(onOpenFullPage).toHaveBeenCalledWith("anthropic/claude-sonnet-4");
  });
});
