import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsDialog } from "@/components/SettingsDialog";
import { TooltipProvider } from "@/components/ui/tooltip";

afterEach(() => {
  cleanup();
});

vi.mock("@/lib/useGateway", () => ({
  useGateway: () => ({
    apiKey: "",
    currency: "USD",
    setCurrency: vi.fn(),
    selectedChatModel: "router/auto",
    setSelectedChatModel: vi.fn(),
    profiles: { "router/auto": { model: "openrouter/auto" } },
    refreshAll: vi.fn(),
  }),
}));

describe("SettingsDialog", () => {
  it("switches color mode and theme presets cleanly", () => {
    const onDarkChange = vi.fn();
    const onThemePresetChange = vi.fn();

    render(
      <TooltipProvider>
        <SettingsDialog
          open={true}
          onOpenChange={vi.fn()}
          dark={true}
          onDarkChange={onDarkChange}
          themePreset="emerald"
          onThemePresetChange={onThemePresetChange}
        />
      </TooltipProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(onDarkChange).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole("button", { name: "Midnight Slate" }));
    expect(onThemePresetChange).toHaveBeenCalledWith("slate");
  });
});
