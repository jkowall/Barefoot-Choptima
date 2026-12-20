import { expect, test, type Page } from "@playwright/test";
import {
  acceptAndSetUp,
  activeCard,
  AFTER_DIVE_VALUES,
  completeActive,
  expectFixedRoute,
  fillValues,
  openFresh,
  overviewRow,
  runToFinish,
  runUntil,
  SURVIVAL_VALUES,
} from "./app";

function collectProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
  page.on("pageerror", (error) => problems.push(error.message));
  return problems;
}

async function startList(page: Page, name: string): Promise<void> {
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Run" })).toBeVisible();
}

test("first run cannot be bypassed", async ({ page }) => {
  await openFresh(page);
  for (const route of ["#/today", "#/run", "#/settings", "#/history"]) {
    await page.goto(`/${route}`);
    await expect(page.getByRole("heading", { level: 1, name: "Read this first" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
  }
  await page.getByRole("button", { name: "I have read this and accept it" }).click();
  // Setup has no default: saving with nothing chosen keeps the diver on setup.
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your unit" })).toBeVisible();
  await expect(page.getByText("Choose one to continue.")).toHaveCount(2);
  // Nothing is stored until setup is saved, so a reload starts over at the acknowledgement.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Read this first" })).toBeVisible();
  await acceptAndSetUp(page, "Second generation");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
});

for (const generation of ["First generation", "Second generation"] as const) {
  test(`runs a full Assembly, ${generation.toLowerCase()}, with each timer run to its minimum`, async ({ page }) => {
    const problems = collectProblems(page);
    await openFresh(page);
    await acceptAndSetUp(page, generation);
    await startList(page, "Start Assembly");
    // A timed step cannot complete before its minimum: checked on the first timer, step 24.
    await runUntil(page, "24");
    await activeCard(page).getByRole("button", { name: "Start the timer" }).click();
    await page.clock.runFor(10_000);
    await expect(activeCard(page).getByRole("button", { name: "Complete step 24" })).toBeDisabled();
    await expect(activeCard(page).getByRole("timer")).toBeVisible();
    await page.clock.runFor(21_000);
    await expect(activeCard(page).getByText("Minimum reached")).toBeVisible();
    await expect(activeCard(page).getByRole("button", { name: "Complete step 24" })).toBeEnabled();
    await activeCard(page).getByRole("button", { name: "Complete step 24" }).click();
    await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 25:/);
    await runToFinish(page);
    await page.getByRole("button", { name: "Finish Assembly" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Assembly finished" })).toBeVisible();
    const counts = page.locator(".bf-counts");
    await expect(counts.locator("div", { hasText: "Completed" }).locator("dd")).toHaveText("30");
    await expect(counts.locator("div", { hasText: "Skipped" }).locator("dd")).toHaveText("0");
    await expect(counts.locator("div", { hasText: "Timers finished early" }).locator("dd")).toHaveText("0");
    // Values appear exactly as typed, trailing zero included.
    await expect(page.getByText("57.0 mV").first()).toBeVisible();
    // The summary never declares a verdict.
    await expect(page.getByRole("main")).not.toContainText(/safe to dive|\bpass(ed)?\b|\bgood\b|all clear/i);
    expectFixedRoute(page);
    await page.getByRole("button", { name: "Go to Today" }).click();
    await expect(page.getByRole("region", { name: "Last build" })).toContainText(/Assembly\s*\d+ s ago/);
    expect(problems).toEqual([]);
  });
}

test("finishes a timer early only with a reason, and records the override", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Assembly");
  await runUntil(page, "24");
  await activeCard(page).getByRole("button", { name: "Start the timer" }).click();
  await page.clock.runFor(12_000);
  await activeCard(page).getByRole("button", { name: "Finish early" }).click();
  const dialog = page.getByRole("dialog", { name: "Finish the timer early" });
  // A reason under 3 characters is refused: the dialog stays open and nothing is recorded.
  await dialog.getByRole("textbox").fill("ok");
  await dialog.getByRole("button", { name: "Record the override and complete" }).click();
  await expect(dialog).toBeVisible();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 24:/);
  await dialog.getByRole("textbox").fill("Loop flooded at the mouthpiece");
  await dialog.getByRole("button", { name: "Record the override and complete" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 25:/);
  // Abandoning: a neutral button, and a confirmation with no gold button that opens on Cancel.
  await page.getByRole("button", { name: "All steps" }).click();
  await page.getByRole("button", { name: "Abandon the run" }).click();
  const confirm = page.getByRole("dialog", { name: "Abandon this run?" });
  await expect(confirm.locator("[data-dialog-cancel]")).toBeFocused();
  await expect(confirm.locator(".bf-button--primary")).toHaveCount(0);
  await confirm.getByRole("button", { name: "Abandon the run" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Assembly abandoned" })).toBeVisible();
  await expect(page.locator(".bf-counts div", { hasText: "Timers finished early" }).locator("dd")).toHaveText("1");
  await expect(page.getByText("Loop flooded at the mouthpiece").first()).toBeVisible();
});

test("skips a step with a reason, and reopens and corrects a completed step", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "First generation");
  await startList(page, "Start Assembly");
  await activeCard(page).getByRole("button", { name: "Skip" }).click();
  const skip = page.getByRole("dialog", { name: "Skip step 1" });
  await skip.getByRole("textbox").fill("Disinfected after the last dive day");
  await skip.getByRole("button", { name: "Record the skip" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 2:/);
  await completeActive(page);
  // Step 3: a value recorded, then corrected after completion.
  await fillValues(page, { "oxygen-o2": "99.5", "diluent-o2": "21" });
  await activeCard(page).getByRole("button", { name: "Complete step 3" }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 1)).toContainText("Skipped");
  await expect(overviewRow(page, 1)).toContainText("Disinfected after the last dive day");
  await expect(overviewRow(page, 3)).toContainText("21 %");
  await overviewRow(page, 3).locator(".bf-step-row__hit").click();
  await page.getByRole("button", { name: "Reopen to correct" }).click();
  await page.getByRole("dialog", { name: "Reopen step 3" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 3:/);
  await fillValues(page, { "oxygen-o2": "99.5", "diluent-o2": "20.9" });
  await activeCard(page).getByRole("button", { name: "Complete step 3 again" }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 3)).toContainText("20.9 %");
  await expect(overviewRow(page, 3)).not.toContainText("diluent): O2 % 21 %");
});

test("flags a value outside its range at once and still records it as typed", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Assembly");
  await runUntil(page, "4");
  await fillValues(page, { "cell-1-mv": "12.1", "cell-2-mv": "11.8", "cell-3c-mv": "9.40" });
  await expect(activeCard(page).getByText("Below the expected range: 10 to 14 mV, from the manufacturer's checklist. Recorded as typed.")).toBeVisible();
  expectFixedRoute(page);
  expect(page.url()).not.toContain("9.40");
  await activeCard(page).getByRole("button", { name: "Complete step 4" }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 4)).toContainText("9.40 mV");
  await expect(overviewRow(page, 4)).toContainText("Below the expected range");
});

test("keeps what was typed, and a running timer, across a reload", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Assembly");
  await runUntil(page, "3");
  await fillValues(page, { "oxygen-o2": "99.5", "diluent-o2": "18" });
  await page.reload();
  await expect(activeCard(page).locator('input[name="oxygen-o2"]')).toHaveValue("99.5");
  await expect(activeCard(page).locator('input[name="diluent-o2"]')).toHaveValue("18");
  await activeCard(page).getByRole("button", { name: "Complete step 3" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 4:/);
  await runUntil(page, "25");
  await activeCard(page).getByRole("button", { name: "Start the timer" }).click();
  await page.clock.runFor(30_000);
  await page.reload();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 25:/);
  await expect(activeCard(page).getByRole("timer")).toBeVisible();
  await expect(activeCard(page).getByRole("button", { name: "Complete step 25" })).toBeDisabled();
  await page.clock.runFor(91_000);
  await expect(activeCard(page).getByRole("button", { name: "Complete step 25" })).toBeEnabled();
});

test("reloads offline in the middle of a list and finishes it", async ({ page, context }) => {
  await openFresh(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Survival");
  await completeActive(page, SURVIVAL_VALUES);
  await completeActive(page, SURVIVAL_VALUES);
  await context.setOffline(true);
  await page.reload();
  await expect(activeCard(page)).toBeVisible();
  await runToFinish(page, SURVIVAL_VALUES);
  await page.getByRole("button", { name: "Finish Survival" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Survival finished" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Cell check" })).toBeVisible();
  await context.setOffline(false);
});

test("holds a run after an idle gap until the return is recorded and each step is rechecked", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Assembly");
  await runUntil(page, "15");
  // Past the 30 minute default, the engine refuses everything but the return.
  await page.clock.runFor(31 * 60_000);
  await expect(page.getByRole("heading", { name: "This run sat idle" })).toBeVisible();
  await expect(page.locator(".bf-resume__figures")).toContainText("31 min");
  await expect(page.locator(".bf-resume__figures")).toContainText("2");
  await page.getByRole("button", { name: "Record the return" }).click();
  await expect(page.getByRole("heading", { name: "Recheck before you continue" })).toBeVisible();
  // Most recent first: step 14, then step 13.
  await page.getByRole("button", { name: "Confirm step 14 again" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Recheck before you continue" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm step 13 again" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 15:/);
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 13)).toContainText("Done");
});

test("asks for an acknowledgement before a Preflight with no recent build, and records it", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Preflight", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Start Preflight with no recent build?" });
  await expect(dialog.locator("[data-dialog-cancel]")).toBeFocused();
  await dialog.getByRole("button", { name: "Record the acknowledgement and start" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Run" })).toBeVisible();
  await expect(activeCard(page)).toBeVisible();
});

test("marks the step this app added in the second generation Post Dive, in the card and the overview", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Post Dive: Right after the dive");
  await runUntil(page, "#7", AFTER_DIVE_VALUES);
  await expect(activeCard(page)).toContainText("Added by this app");
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(page.locator("li.bf-step-row", { hasText: "Added by this app" })).toHaveCount(1);
  await expect(page.locator(".bf-step-row__origin")).toHaveCount(1);
});
