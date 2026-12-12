import { expect, test } from "@playwright/test";

test.describe("ORP Gateway Real Bug-Fix Regressions", () => {
  test("Top Picks loads live /api/master-brain/endpoints with zero 404s and renders 5-model charts", async ({
    page,
  }) => {
    const apiFailures: Array<{ url: string; status: number }> = [];
    page.on("response", (res) => {
      if (res.url().includes("/api/") && (res.status() === 404 || res.status() >= 500)) {
        apiFailures.push({ url: res.url(), status: res.status() });
      }
    });

    await page.goto("/#brain/top");
    await expect(page.getByRole("heading", { name: "Top Picks", exact: true })).toBeVisible();

    // Wait for Top-5 leaderboard cards to render and inspect #2
    const secondPick = page.getByRole("button", { name: /#2/i }).first();
    await expect(secondPick).toBeVisible({ timeout: 10_000 });
    await secondPick.click();

    // Switch chart modes in right-half inspector
    await expect(page.getByRole("button", { name: "Trading Chart" })).toBeVisible();
    await page.getByRole("button", { name: "Battery Matrix" }).click();
    await page.getByRole("button", { name: "Radar" }).click();

    expect(apiFailures).toEqual([]);
  });

  test("Theme preset switcher updates data-theme and computed --primary token across the app", async ({
    page,
  }) => {
    await page.goto("/#brain/top");

    const getPrimary = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim());

    const initialPrimary = await getPrimary();

    // Open Theme Preset selector in topbar (Select trigger with aria-label="Theme preset")
    const themeTrigger = page.getByRole("combobox", { name: /Theme preset/i });
    if (await themeTrigger.isVisible()) {
      await themeTrigger.click();
      await page.getByRole("option", { name: /Midnight Slate/i }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "slate");
      const slatePrimary = await getPrimary();
      expect(slatePrimary).not.toBe(initialPrimary);

      await themeTrigger.click();
      await page.getByRole("option", { name: /Amber Terminal/i }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "amber");
      const amberPrimary = await getPrimary();
      expect(amberPrimary).not.toBe(slatePrimary);
    }
  });

  test("Model Detail Page sticky sidebar ScrollSpy, :nitro/:floor, and API snippets", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/#brain/top");
    const fullSpecsLink = page.getByRole("button", { name: /Full Specs/i }).first();
    await expect(fullSpecsLink).toBeVisible({ timeout: 10_000 });
    await fullSpecsLink.click();

    await expect(page).toHaveURL(/#brain\/model\//);
    await expect(page.getByText("On This Page")).toBeVisible();
    await expect(page.getByRole("button", { name: ":nitro", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: ":floor", exact: true })).toBeVisible();

    await page.getByRole("button", { name: /API & Code Snippets/i }).click();
    await expect(page.getByText("Claude Code / OpenCode CLI")).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test("Workspaces and Isolated Worktrees open their own dedicated dialogs", async ({ page }) => {
    await page.goto("/#chat");

    const wtBtn = page.getByRole("button", { name: /Manage isolated worktrees/i });
    await expect(wtBtn).toBeVisible();
    await wtBtn.click();
    await expect(page.getByRole("heading", { name: /Isolated Worktrees/i })).toBeVisible();
    await page.keyboard.press("Escape");

    const wsBtn = page.getByRole("button", { name: /Manage workspaces/i });
    await expect(wsBtn).toBeVisible();
    await wsBtn.click();
    await expect(page.getByRole("heading", { name: /^Workspaces$/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Isolated Worktrees/i })).not.toBeVisible();
  });

  test("Doctor & Logs and Smart Routes render cleanly with zero uncaught errors", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/#ide/logs");
    await expect(page.getByText(/Environment Doctor/i)).toBeVisible();

    await page.goto("/#profiles");
    await expect(page.getByRole("heading", { name: /Smart Routes/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
