import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PromptOptimizeDialog } from "@/components/PromptOptimizeDialog";
import * as api from "@/lib/api";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PromptOptimizeDialog", () => {
  it("loads $0 optimization, allows editing, and triggers Confirm & Send", async () => {
    const spy = vi.spyOn(api, "apiFetch").mockResolvedValue({
      optimized_prompt: "Refactor auth handler with unit tests.",
      clarifying_questions: ["Include 401 header check?"],
      rationale: "Scoped request to auth handler and tests.",
      model_used: "qwen/qwen3-coder:free",
      est_tokens_before: 4,
      est_tokens_after: 9,
    });

    const onApply = vi.fn();
    const onConfirmSend = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <PromptOptimizeDialog
        open={true}
        onOpenChange={onOpenChange}
        apiKey="gw-test"
        draft="fix auth"
        targetModel="router/coding"
        attachedLabels={["src/gateway.py"]}
        onApply={onApply}
        onConfirmSend={onConfirmSend}
      />,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("Refactor auth handler with unit tests.")).toBeInTheDocument();
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Include 401 header check?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Confirm & Send/i }));
    expect(onConfirmSend).toHaveBeenCalledWith("Refactor auth handler with unit tests.");
  });
});
