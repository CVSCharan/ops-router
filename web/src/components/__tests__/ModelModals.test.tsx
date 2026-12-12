import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);
import { ModelCompareDialog } from "@/components/ModelCompareDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ModelDetailPage } from "@/components/views/ModelDetailPage";
import type { MasterBrainModel } from "@/lib/api";

vi.mock("@/lib/useGateway", () => ({
  useGateway: () => ({
    apiKey: "test-key",
    currency: "USD",
    masterBrain: { usd_inr_rate: 85 },
    profiles: { "router/coding": { model: "anthropic/claude-sonnet-4" } },
    refreshAll: vi.fn(),
    setBrainSubTab: vi.fn(),
  }),
}));

const SONNET: MasterBrainModel = {
  id: "anthropic/claude-sonnet-4",
  name: "Claude Sonnet 4",
  description: "Frontier coding and reasoning model.",
  created: 1747872000,
  categories: ["code", "chat"],
  level: "architect",
  context_length: 200000,
  max_completion_tokens: 64000,
  is_moderated: true,
  tokenizer: "Claude",
  input_modalities: ["text", "image"],
  output_modalities: ["text"],
  supported_parameters: ["tools", "reasoning"],
  prompt_usd_1m: 3.0,
  completion_usd_1m: 15.0,
  cache_read_usd_1m: 0.3,
  prompt_inr_1m: 255.0,
  completion_inr_1m: 1275.0,
  cache_read_inr_1m: 25.5,
  is_free: false,
  master_score: 91.2,
  breakdown: {
    paper_prior: 95,
    local_reliability: 88,
    capability: 100,
    cost_efficiency: 72,
  },
  local_telemetry: {
    pulls: 10,
    successes: 9,
    fallbacks: 1,
    loops: 0,
    smoke_passed: true,
  },
};

const FREE_MODEL: MasterBrainModel = {
  id: "qwen/qwen3-coder:free",
  name: "Qwen3 Coder Free",
  categories: ["code", "free"],
  level: "standard",
  context_length: 128000,
  max_completion_tokens: 16000,
  input_modalities: ["text"],
  output_modalities: ["text"],
  supported_parameters: ["tools"],
  prompt_usd_1m: 0,
  completion_usd_1m: 0,
  prompt_inr_1m: 0,
  completion_inr_1m: 0,
  is_free: true,
  master_score: 79.4,
  breakdown: {
    paper_prior: 84,
    local_reliability: 60,
    capability: 90,
    cost_efficiency: 100,
  },
  local_telemetry: {
    pulls: 0,
    successes: 0,
    fallbacks: 0,
    loops: 0,
    smoke_passed: false,
  },
};

describe("ModelDetailPage & ModelCompareDialog", () => {
  it("renders model metadata, breakdown, and local telemetry in ModelDetailPage", () => {
    render(
      <TooltipProvider>
        <ModelDetailPage
          model={SONNET}
          slug={SONNET.id}
          inCompare={false}
          onToggleCompare={() => {}}
          onBack={() => {}}
        />
      </TooltipProvider>,
    );

    expect(screen.getAllByText("Claude Sonnet 4").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Frontier coding and reasoning model.")).toBeInTheDocument();
    expect(screen.getByText("200k")).toBeInTheDocument();
    expect(screen.getByText("64k")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getByText("90%")).toBeInTheDocument();
  });

  it("renders side-by-side comparison with multiple models in ModelCompareDialog", () => {
    render(
      <ModelCompareDialog
        models={[SONNET, FREE_MODEL]}
        open={true}
        onOpenChange={() => {}}
        onRemoveModel={() => {}}
        onClearAll={() => {}}
      />,
    );

    expect(screen.getByText("Side-by-Side Model Comparison (2/4)")).toBeInTheDocument();
    expect(screen.getByText("Weighted Score Comparison")).toBeInTheDocument();
    expect(screen.getByText("Context Window & Est. Turn Cost")).toBeInTheDocument();
    expect(screen.getAllByText("Claude Sonnet 4").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Qwen3 Coder Free").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("91.2 / 100")).toBeInTheDocument();
    expect(screen.getByText("79.4 / 100")).toBeInTheDocument();
  });
});
