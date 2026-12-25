import { expect, test, type Page } from "@playwright/test";
import {
  acceptAndSetUp,
  activeCard,
  activeStepKey,
  AFTER_DIVE_VALUES,
  completeActive,
  expectDraftsSaved,
  expectFixedRoute,
  fillValues,
  openFresh,
  openSetting,
  overviewRow,
  runToFinish,
  runUntil,
  SURVIVAL_VALUES,
} from "./app";
import { ALL_FIELDS_ADDED_NOTE } from "../../src/checklists";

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
  // A message with an icon on each group, tied to it, and focus on the first group without a choice.
  await expect(page.getByText("Choose one to continue.")).toHaveCount(2);
  await expect(page.locator('.bf-choice__message [data-tone="caution"]')).toHaveCount(2);
  await expect(page.getByRole("radio", { name: "First generation" })).toBeFocused();
  await expect(page.getByRole("group", { name: "Unit generation" })).toHaveAccessibleDescription(/Choose one to continue\./);
  await page.getByRole("radio", { name: "Second generation" }).check({ force: true });
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("radio", { name: "bar", exact: true })).toBeFocused();
  // Nothing is stored until setup is saved, so a reload starts over at the acknowledgement.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Read this first" })).toBeVisible();
  await acceptAndSetUp(page, "Second generation");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
});

test("Back in setup returns to the notice and keeps what was chosen and typed", async ({ page }) => {
  await openFresh(page);
  const accept = page.getByRole("button", { name: "I have read this and accept it" });
  await accept.click();
  await page.getByRole("radio", { name: "First generation" }).check({ force: true });
  await page.getByRole("radio", { name: "psi", exact: true }).check({ force: true });
  await page.getByRole("textbox", { name: /Diver name/ }).fill("Sam");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Read this first" })).toBeVisible();
  await accept.click();
  await expect(page.getByRole("radio", { name: "First generation" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "psi", exact: true })).toBeChecked();
  await expect(page.getByRole("textbox", { name: /Diver name/ })).toHaveValue("Sam");
});

test("Back looks at the steps before, records nothing, and keeps what was typed", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  const card = page.locator(".bf-step-card");
  const place = card.locator(".bf-step-card__position");
  const back = page.getByRole("button", { name: /^Back to step \d+$/ });
  const next = card.getByRole("button", { name: "Next step" });
  // The first step has nothing before it, and a step still to do offers no way past it but its own actions.
  await expect(place).toHaveText("Step 1 of 30");
  await expect(back).toHaveCount(0);
  await expect(next).toHaveCount(0);
  await runUntil(page, "4");
  await fillValues(page, { "cell-1-mv": "12.1" });

  await page.getByRole("button", { name: "Back to step 3" }).click();
  await expect(place).toHaveText("Step 3 of 30");
  await expect(card).toHaveAttribute("data-state", "completed");
  await expect(card.locator(".bf-recorded")).toBeVisible();
  await expect(card.getByRole("textbox")).toHaveCount(0);
  await expect(page.locator(".bf-runner__count").first()).toHaveText("3 of 30 done or skipped");
  await back.click();
  await back.click();
  await expect(place).toHaveText("Step 1 of 30");
  await expect(back).toHaveCount(0);

  for (const step of [2, 3, 4]) {
    await next.click();
    await expect(place).toHaveText(`Step ${String(step)} of 30`);
  }
  await expect(card).toHaveAttribute("data-state", "active");
  await expect(card.locator('input[name="cell-1-mv"]')).toHaveValue("12.1");
  await expect(page.locator(".bf-runner__count").first()).toHaveText("3 of 30 done or skipped");

  // A mistake found by going back is corrected there, by reopening the step.
  await page.getByRole("button", { name: "Back to step 3" }).click();
  await card.getByRole("button", { name: "Reopen to correct" }).click();
  await page.getByRole("button", { name: "Reopen the step" }).click();
  await expect(card).toHaveAttribute("data-state", "active");
  await expect(place).toHaveText("Step 3 of 30");
});

test("Back works across sections and at the finish panel", async ({ page }) => {
  test.slow();
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  const card = page.locator(".bf-step-card");
  const back = page.getByRole("button", { name: /^Back to step \d+$/ });
  const next = card.getByRole("button", { name: "Next step" });
  const finish = page.getByRole("heading", { name: "Every step is done or skipped" });
  // Step 6 ends the first section. The run goes straight on to step 7, in the next one.
  await runUntil(page, "6");
  await completeActive(page);
  await expect(card).toHaveAttribute("data-state", "active");
  await expect(card.locator(".bf-step-card__context")).toHaveText("Build, Scrubber canister");
  await expect(card.locator(".bf-step-card__position")).toHaveText("Step 7 of 30");
  await back.click();
  await expect(card).toHaveAttribute("data-state", "completed");
  await next.click();
  await expect(card).toHaveAttribute("data-state", "active");
  await runToFinish(page);
  await back.click();
  await expect(card).toHaveAttribute("data-state", "completed");
  await next.click();
  await expect(finish).toBeVisible();
});

test("on a phone the main action stays in view at every step, and covers no field reached by keyboard", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  for (let step = 1; step <= 30; step += 1) {
    await runUntil(page, String(step));
    const main = activeCard(page).locator(".bf-action-row .bf-button--primary");
    await expect(main, `step ${String(step)}`).toBeInViewport({ ratio: 1 });
    if (step === 4) {
      const row = activeCard(page).locator(".bf-action-row");
      const last = activeCard(page).locator('input[name="cell-3h-mv"]');
      for (let presses = 0; presses < 12 && !(await last.evaluate((input) => input === document.activeElement)); presses += 1) await page.keyboard.press("Tab");
      await expect(last).toBeFocused();
      const field = await last.boundingBox();
      const cover = await row.boundingBox();
      expect((field?.y ?? 0) + (field?.height ?? 0)).toBeLessThanOrEqual(cover?.y ?? 0);
    }
  }
});

for (const generation of ["First generation", "Second generation"] as const) {
  test(`runs a full Build, ${generation.toLowerCase()}, with each timer run to its minimum`, async ({ page }) => {
    const problems = collectProblems(page);
    // First run asks whether accounts are on. The live site's Worker answers; the preview server has none.
    await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, accounts: false, sync: false }) }));
    await openFresh(page);
    await acceptAndSetUp(page, generation);
    await startList(page, "Start Build");
    // A timed step cannot complete before its minimum: checked on the first timer, step 24.
    await runUntil(page, "24");
    await activeCard(page).getByRole("button", { name: "Start the timer" }).click();
    await page.clock.runFor(10_000);
    await expect(activeCard(page).getByRole("timer")).toBeVisible();
    await page.clock.runFor(21_000);
    await expect(activeCard(page).getByText("Minimum reached")).toBeVisible();
    await expect(activeCard(page).getByRole("button", { name: "Complete step 24" })).toBeEnabled();
    await activeCard(page).getByRole("button", { name: "Complete step 24" }).click();
    await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 25:/);
    await runToFinish(page);
    await page.getByRole("button", { name: "Finish Build" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Build finished" })).toBeVisible();
    const counts = page.locator(".bf-counts");
    await expect(counts.locator("div", { hasText: "Completed" }).locator("dd")).toHaveText("30");
    await expect(counts.locator("div", { hasText: "Skipped" }).locator("dd")).toHaveText("0");
    await expect(counts.locator("div", { hasText: "Timers finished early" }).locator("dd")).toHaveText("0");
    // Values appear exactly as typed, trailing zero included.
    await expect(page.getByText("57.0 mV").first()).toBeVisible();
    // The summary never declares a verdict.
    await expect(page.getByRole("main")).not.toContainText(/safe to dive|\bpass(ed)?\b|\bgood\b|all clear/i);
    // With no flags, the suggested next list is within the first three phone screens, and the
    // list of every step is closed until the diver opens it.
    await page.setViewportSize({ width: 375, height: 812 });
    const suggestionTop = await page.getByRole("region", { name: "Suggested next" }).evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
    expect(suggestionTop).toBeLessThan(3 * 812);
    const steps = page.locator("details.bf-disclosure");
    await expect(steps).not.toHaveAttribute("open");
    await expect(steps.locator("summary")).toHaveText("All 30 steps");
    await steps.locator("summary").click();
    await expect(steps.locator("li.bf-step-row")).toHaveCount(30);
    await page.setViewportSize({ width: 1440, height: 1024 });
    expectFixedRoute(page);
    await page.getByRole("button", { name: "Go to Today" }).click();
    await expect(page.getByRole("region", { name: "Last Build or Quick check" })).toContainText(/Build\s*\d+ s ago/);
    expect(problems).toEqual([]);
  });
}

test("finishes a timer early only with a reason, and records the override", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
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
  await expect(page.getByRole("heading", { level: 2, name: "Build abandoned" })).toBeVisible();
  await expect(page.locator(".bf-counts div", { hasText: "Timers finished early" }).locator("dd")).toHaveText("1");
  await expect(page.getByText("Loop flooded at the mouthpiece").first()).toBeVisible();
  // The override records how long the timer ran and its minimum, not only the reason.
  await expect(page.getByText("Ran 0:12 of the 0:30 minimum")).toBeVisible();
});

test("a timer another device started, finished here with a reason, never reads as done or as a time", async ({ browser }) => {
  // Walking 23 steps, on one device and then to a second one, is long under a loaded machine.
  test.slow();
  const reason = "Counted the minimum on a watch";
  const phone = await (await browser.newContext()).newPage();
  await openFresh(phone);
  await acceptAndSetUp(phone, "Second generation");
  await startList(phone, "Start Build");
  await runUntil(phone, "24");
  await activeCard(phone).getByRole("button", { name: "Start the timer" }).click();
  await expect(activeCard(phone).locator(".bf-timer")).toHaveAttribute("data-phase", "running");
  await openSetting(phone, "Export and import");
  const downloading = phone.waitForEvent("download");
  await phone.getByRole("button", { name: "Export everything (JSON)" }).click();
  const file = await (await downloading).path();

  // The second device's clock reads five minutes later, so the two clocks' instants are far more
  // than the 0:30 minimum apart: subtracted, they would read as a timer that met it.
  const tablet = await (await browser.newContext()).newPage();
  await openFresh(tablet, new Date(await phone.evaluate(() => Date.now()) + 5 * 60_000));
  await acceptAndSetUp(tablet, "Second generation");
  await openSetting(tablet, "Export and import");
  await tablet.getByRole("region", { name: "Import" }).locator('input[type="file"]').setInputFiles(file);
  await expect(tablet.getByRole("region", { name: "Import" })).toContainText("Imported");
  await tablet.goto("/#/today");
  await tablet.getByRole("region", { name: "In progress" }).getByRole("button").first().click();
  // The second device takes the run over, so it records a return and confirms what that lists.
  await expect(tablet.getByRole("heading", { name: "How long this run sat is not known" })).toBeVisible();
  await tablet.getByRole("button", { name: "Record the return" }).click();
  const recheck = tablet.getByRole("heading", { name: "Recheck before you continue" });
  await expect(recheck).toBeVisible();
  const toConfirm = Number(await tablet.locator(".bf-resume__figures dd").last().textContent());
  for (let left = toConfirm; left > 0; left -= 1) {
    await expect(tablet.locator(".bf-resume__figures dd").last()).toHaveText(String(left));
    await tablet.getByRole("button", { name: /^Confirm .* again$/ }).click();
  }
  await expect(recheck).toHaveCount(0);
  await expect(activeCard(tablet)).toHaveAttribute("aria-label", /^Step 24:/);
  await expect(activeCard(tablet)).toContainText("This timer was started on another device");
  await activeCard(tablet).getByRole("button", { name: "Finish early" }).click();
  const dialog = tablet.getByRole("dialog", { name: "Finish the timer early" });
  await dialog.getByRole("textbox").fill(reason);
  await dialog.getByRole("button", { name: "Record the override and complete" }).click();
  await expect(activeCard(tablet)).toHaveAttribute("aria-label", /^Step 25:/);

  // The runner: the completed step gives the override, and no time, no countdown, and no Done.
  await tablet.getByRole("button", { name: "All steps" }).click();
  await overviewRow(tablet, 24).locator(".bf-step-row__hit").click();
  const card = tablet.locator('article.bf-step-card[aria-label^="Step 24:"]');
  await expect(card).toContainText("How long this timer ran is not known");
  await expect(card.locator(".bf-timer__override")).toHaveText(`Override reason${reason}`);
  await expect(card.locator(".bf-timer")).toHaveCount(0);
  await expect(card.getByRole("timer")).toHaveCount(0);

  // The summary.
  const unknown = "Time run not known: the records do not show its start and its end on one device's clock. Minimum 0:30";
  await tablet.getByRole("button", { name: "All steps" }).click();
  await tablet.getByRole("button", { name: "Abandon the run" }).click();
  await tablet.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  await expect(tablet.getByRole("heading", { level: 2, name: "Build abandoned" })).toBeVisible();
  await expect(tablet.locator(".bf-counts div", { hasText: "Timers finished early" }).locator("dd")).toHaveText("1");
  const listed = tablet.locator(".bf-summary__list li", { hasText: reason });
  await expect(listed).toContainText(unknown);
  await expect(listed).not.toContainText("Ran ");

  // The build sheet, on the screen and as printed.
  await tablet.goto("/#/history");
  await tablet.locator(".bf-history__run").first().click();
  for (const media of ["screen", "print"] as const) {
    await tablet.emulateMedia({ media });
    const line = tablet.locator(".bf-sheet__line", { hasText: "Time run not known" });
    await expect(line).toBeVisible();
    await expect(line).toContainText(unknown);
    await expect(line).not.toContainText("Ran ");
    await expect(tablet.locator(".bf-sheet__line", { hasText: "Finished early" })).toContainText(reason);
  }
  await phone.context().close();
  await tablet.context().close();
});

test("Build gas analysis checks each cylinder live and carries cautions into the record", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "3");
  const card = activeCard(page);
  const complete = card.getByRole("button", { name: "Complete step 3" });
  await fillValues(page, { "oxygen-o2": "100", "diluent-o2": "21" });
  await expect(complete).toBeEnabled();
  await expect(card.locator(".bf-gas .bf-flag")).toHaveCount(0);
  await fillValues(page, { "oxygen-o2": "0", "diluent-he": "80", "bailout2-he": "0" });
  await expect(complete).toBeDisabled();
  await expect(card).toContainText("above 0% and at most 100%");
  await expect(card).toContainText("add up to more than 100%");
  await expect(card).toContainText("no matching O₂ analysis");
  await fillValues(page, { "oxygen-o2": "99,50", "diluent-o2": "16", "diluent-he": "65", "bailout2-o2": "50" });
  await expect(card).toContainText("Low oxygen for surface use");
  await fillValues(page, { "diluent-o2": "12" });
  await expect(card).not.toContainText("Low oxygen for surface use");
  await expect(card.locator('input[name="diluent-o2"]')).toHaveAccessibleDescription(/Hypoxic mix/);
  await expect(card).toContainText("12% O₂ · 65% He · 23% balance (estimated N₂)");
  await expect(card).toContainText("loss of consciousness");
  await expect(card.locator('.bf-gas [data-tone="caution"]')).toHaveCount(3);
  await expect(card.locator('.bf-gas [data-tone="alert"]')).toHaveCount(0);
  const why = card.locator("summary", { hasText: "Hypoxic mix" });
  await why.click();
  await expect(card.getByText(/Oxygen pressure falls as you ascend/)).toBeVisible();
  await why.click();
  await expect(complete).toBeEnabled();
  await complete.click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 4:/);
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 3)).toContainText("Hypoxic mix");
  await overviewRow(page, 3).locator(".bf-step-row__hit").click();
  await expect(page.locator('article.bf-step-card[data-state="completed"]')).toContainText("Hypoxic mix");
  await page.getByRole("button", { name: "All steps" }).click();
  await page.getByRole("button", { name: "Abandon the run" }).click();
  await page.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  const flags = page.getByRole("region", { name: "Flags" });
  await expect(flags).toContainText("99,50% O₂");
  await expect(flags).toContainText("Calibration gas below 100%");
  await expect(flags).toContainText("Bailout 1 (diluent) · Hypoxic mix");
  await expect(flags).toContainText("Bailout 2 · Oxygen-enriched mix");
  await expect(flags).not.toContainText("No value outside");
  await page.goto("/#/history");
  await page.locator(".bf-history__run").first().click();
  await expect(page.locator(".bf-sheet__step").filter({ hasText: "Hypoxic mix" })).toContainText("12% O₂ · 65% He");
});

test("skips a step with a reason, and reopens and corrects a completed step", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "First generation");
  await startList(page, "Start Build");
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

test("reopening a completed step asks for its readings again, as after a reload", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "3");
  await fillValues(page, { "oxygen-o2": "99.5", "diluent-o2": "21" });
  await activeCard(page).getByRole("button", { name: "Complete step 3" }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 3).locator(".bf-step-row__hit").click();
  await page.getByRole("button", { name: "Reopen to correct" }).click();
  await page.getByRole("dialog", { name: "Reopen step 3" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 3:/);
  await expect(activeCard(page).locator('input[name="oxygen-o2"]')).toHaveValue("");
  await expect(activeCard(page).locator('input[name="diluent-o2"]')).toHaveValue("");
  await expect(activeCard(page).getByRole("button", { name: "Complete step 3 again" })).toBeDisabled();
});

test("the build sheet marks a step to redo when an answer it depends on changed after it was completed", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  // Steps 8 and 9 are completed with an EAC; then step 8 is corrected to sorb, which step 9's wording depends on.
  await runUntil(page, "10");
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 8).locator(".bf-step-row__hit").click();
  await page.getByRole("button", { name: "Reopen to correct" }).click();
  await page.getByRole("dialog", { name: "Reopen step 8" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 8:/);
  await activeCard(page).getByRole("radio", { name: "Sorb" }).check({ force: true });
  await activeCard(page).getByRole("radio", { name: "New" }).check({ force: true });
  await fillValues(page, { "sorb-type": "Sofnolime 797" });
  await activeCard(page).getByRole("button", { name: "Complete step 8 again" }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 9)).toContainText("Redo");
  await page.goto("/#/history");
  await page.locator(".bf-history__run").first().click();
  const sheetStep = (number: number) => page.locator("li.bf-sheet__step").filter({ has: page.locator(".bf-sheet__number", { hasText: new RegExp(`^${String(number)}$`) }) });
  await expect(sheetStep(9)).toHaveAttribute("data-status", "stale");
  await expect(sheetStep(9).locator(".bf-sheet__status")).toHaveText("Redo");
  await expect(sheetStep(9)).toContainText("An earlier answer changed after this step was completed");
  await expect(sheetStep(8).locator(".bf-sheet__status")).toHaveText("Done");
  await expect(sheetStep(8)).toContainText("Sofnolime 797");
});

test("flags a value outside its range at once and still records it as typed", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "4");
  await fillValues(page, { "cell-1-mv": "12.1", "cell-2-mv": "11.8", "cell-3c-mv": "9.40" });
  await expect(activeCard(page).getByText(/Below the expected range: 10 to 14 mV/)).toBeVisible();
  expectFixedRoute(page);
  expect(page.url()).not.toContain("9.40");
  await activeCard(page).getByRole("button", { name: "Complete step 4" }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 4)).toContainText("9.40 mV");
  await expect(overviewRow(page, 4)).toContainText("Below the expected range");
});

test("says when what was typed could not be saved, and keeps it on screen", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "3");
  // The device refuses every draft write, as a full disk would.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "drafts") throw new DOMException("The device is full.", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await fillValues(page, { "oxygen-o2": "99.5" });
  const alert = page.getByRole("alert").filter({ hasText: "Not saved" });
  await expect(alert).toContainText("What you typed is still on screen but was not saved on this device");
  await expect(activeCard(page).locator('input[name="oxygen-o2"]')).toHaveValue("99.5");
});

test("keeps saying a step's typing is not saved until that step's draft is, whatever another step saves", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "3");
  // The device refuses draft writes until the test lets them through.
  await page.evaluate(() => {
    const device = { full: true };
    (window as unknown as { device: typeof device }).device = device;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "drafts" && device.full) throw new DOMException("The device is full.", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await fillValues(page, { "oxygen-o2": "99.5" });
  const alert = page.getByRole("alert").filter({ hasText: "Not saved" });
  await expect(alert).toContainText("What you typed is still on screen but was not saved on this device");
  await page.evaluate(() => { (window as unknown as { device: { full: boolean } }).device.full = false; });
  // Step 4's draft saves, but what was typed for step 3 is still only on screen.
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 4).locator(".bf-step-row__hit").click();
  await fillValues(page, { "cell-1-mv": "12.1" });
  await expectDraftsSaved(page, { "cell-1-mv": "12.1" });
  await expect(alert).toBeVisible();
  // Step 3's next keystroke saves its draft, and the alert goes.
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 3).locator(".bf-step-row__hit").click();
  await expect(activeCard(page).locator('input[name="oxygen-o2"]')).toHaveValue("99.5");
  await fillValues(page, { "diluent-o2": "21" });
  await expectDraftsSaved(page, { "oxygen-o2": "99.5", "diluent-o2": "21" });
  await expect(alert).toHaveCount(0);
});

test("signals a timer's minimum once, also while the list of steps is open", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: unknown[] = [];
    Object.defineProperty(window, "vibrations", { value: calls });
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: (pattern: unknown) => { calls.push(pattern); return true; } });
  });
  const vibrations = () => page.evaluate(() => (window as unknown as { vibrations: unknown[] }).vibrations.length);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "24");
  await activeCard(page).getByRole("button", { name: "Start the timer" }).click();
  await expect(activeCard(page).locator(".bf-timer")).toHaveAttribute("data-phase", "running");
  await page.getByRole("button", { name: "All steps" }).click();
  await page.clock.runFor(31_000);
  await expect.poll(vibrations).toBe(1);
  await page.getByRole("button", { name: "Back to the step" }).click();
  await expect(activeCard(page).getByRole("button", { name: "Complete step 24" })).toBeEnabled();
  await page.clock.runFor(5_000);
  expect(await vibrations()).toBe(1);
});

test("keeps what was typed, and a running timer, across a reload", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "3");
  await fillValues(page, { "oxygen-o2": "99.5", "diluent-o2": "18" });
  await expectDraftsSaved(page, { "oxygen-o2": "99.5", "diluent-o2": "18" });
  await page.reload();
  await expect(activeCard(page).locator('input[name="oxygen-o2"]')).toHaveValue("99.5");
  await expect(activeCard(page).locator('input[name="diluent-o2"]')).toHaveValue("18");
  await activeCard(page).getByRole("button", { name: "Complete step 3" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 4:/);
  await runUntil(page, "25");
  await activeCard(page).getByRole("button", { name: "Start the timer" }).click();
  // The timer runs once its start is written; a reload before that would abort the write.
  await expect(activeCard(page).locator(".bf-timer")).toHaveAttribute("data-phase", "running");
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
  await startList(page, "Start Quick check");
  await completeActive(page, SURVIVAL_VALUES);
  await completeActive(page, SURVIVAL_VALUES);
  await context.setOffline(true);
  await page.reload();
  await expect(activeCard(page)).toBeVisible();
  await runToFinish(page, SURVIVAL_VALUES);
  await page.getByRole("button", { name: "Finish Quick check" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Quick check finished" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Cell check" })).toBeVisible();
  await context.setOffline(false);
});

test("holds a run after an idle gap until the return is recorded and each step is rechecked", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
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
  // Step 13 is offered once the confirmation of step 14 is written; a reload before that would abort it.
  await expect(page.getByRole("button", { name: "Confirm step 13 again" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Recheck before you continue" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm step 14 again" })).toHaveCount(0);
  await page.getByRole("button", { name: "Confirm step 13 again" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 15:/);
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 13)).toContainText("Done");
});

test("a return once asked for stays when the clock is corrected, across a reload", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "15");
  // The gap passes while another screen is open, and the clock is set back before the run is.
  await page.goto("/#/cells");
  await page.clock.runFor(31 * 60_000);
  await page.clock.setSystemTime(new Date(await page.evaluate(() => Date.now() - 25 * 60_000)));
  await page.clock.runFor(2_000);
  await page.goto("/#/run");
  await expect(page.getByRole("heading", { name: "How long this run sat is not known" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "How long this run sat is not known" })).toBeVisible();
  await expect(page.locator(".bf-resume__figures")).toContainText("Not known");
  await page.getByRole("button", { name: "Record the return" }).click();
  await expect(page.getByRole("heading", { name: "Recheck before you continue" })).toBeVisible();
});

test("the build sheet marks a step awaiting a recheck after a gap, and keeps what it recorded", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "15");
  await page.clock.runFor(31 * 60_000);
  await page.getByRole("button", { name: "Record the return" }).click();
  await expect(page.getByRole("heading", { name: "Recheck before you continue" })).toBeVisible();
  await page.goto("/#/history");
  await page.locator(".bf-history__run").first().click();
  const sheetStep = (number: number) => page.locator("li.bf-sheet__step").filter({ has: page.locator(".bf-sheet__number", { hasText: new RegExp(`^${String(number)}$`) }) });
  for (const number of [13, 14]) {
    await expect(sheetStep(number)).toHaveAttribute("data-status", "reverify");
    await expect(sheetStep(number).locator(".bf-sheet__status")).toHaveText("Recheck");
    await expect(sheetStep(number)).toContainText("Awaits a recheck after an idle gap");
    await expect(sheetStep(number)).toContainText("Done at");
  }
  await expect(sheetStep(12).locator(".bf-sheet__status")).toHaveText("Done");
});

test("after a gap a step with a timer is reopened and run again, never confirmed", async ({ page }) => {
  // Walking 26 steps with three timers is long under a loaded machine; the default 30 s is not enough.
  test.slow();
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "26");
  await page.clock.runFor(31 * 60_000);
  await page.getByRole("button", { name: "Record the return" }).click();
  const heading = page.getByRole("heading", { name: "Recheck before you continue" });
  await expect(heading).toBeVisible();
  const card = page.locator('article.bf-step-card[data-state="reverify"]');
  // A definite state, read without waiting: the label of the step being rechecked, "done" once the
  // recheck is over and a step is in focus, or "" while the screen is between the two.
  const recheckState = async (): Promise<string> => {
    const labels = await card.evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label") ?? ""));
    if (labels.length > 0) return labels[0] ?? "";
    if (!(await heading.isVisible()) && (await activeCard(page).count()) > 0) return "done";
    return "";
  };
  let current = "";
  await expect.poll(async () => (current = await recheckState()), { timeout: 15_000 }).not.toBe("");
  // Work through the list: a timed step offers only the reopen; any other is confirmed.
  const reopened: string[] = [];
  for (let guard = 0; guard < 20 && current !== "done"; guard += 1) {
    const number = /^Step (\d+):/.exec(current)?.[1] ?? "";
    expect(number).not.toBe("");
    if (number === "24" || number === "25") {
      await expect(card.getByRole("button", { name: /again$/ }).filter({ hasText: /^Confirm/ })).toHaveCount(0);
      await card.getByRole("button", { name: `Reopen step ${number} to run it again` }).click();
      await page.getByRole("dialog").getByRole("button", { name: /^Reopen/ }).click();
      reopened.push(number);
    } else {
      await card.getByRole("button", { name: `Confirm step ${number} again` }).click();
    }
    // Wait for the next definite state: another step to recheck, or the recheck over.
    const before = current;
    await expect.poll(async () => { current = await recheckState(); return current !== "" && current !== before; }, { timeout: 15_000 }).toBe(true);
  }
  expect(current).toBe("done");
  expect(reopened.sort()).toEqual(["24", "25"]);
  // The first reopened step is back in the runner with its timer not started, and the run cannot finish yet.
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 24:/);
  await expect(activeCard(page).getByRole("button", { name: "Start the timer" })).toBeVisible();
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 25)).not.toContainText("Done");
  await expect(page.getByRole("heading", { name: "Every step is done or skipped" })).toHaveCount(0);
});

test("asks for an acknowledgement before a Preflight with no recent build, and records it", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Preflight", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Start Preflight with no recent Build or Quick check?" });
  await expect(dialog.locator("[data-dialog-cancel]")).toBeFocused();
  await dialog.getByRole("button", { name: "Record the acknowledgement and start" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Run" })).toBeVisible();
  await expect(activeCard(page)).toBeVisible();
  // The summary shows the acknowledgement in words, never its raw keys or a count of seconds.
  await page.getByRole("button", { name: "All steps" }).click();
  await page.getByRole("button", { name: "Abandon the run" }).click();
  await page.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  const acknowledgements = page.getByRole("region", { name: "Acknowledgements" });
  await expect(acknowledgements).toContainText("Started with no recent Build or Quick check");
  await expect(acknowledgements).toContainText("No Build or Quick check was recorded on this device. The age limit in Settings was 24 h.");
  await expect(acknowledgements).not.toContainText(/staleBuildSeconds|86400|lastBuild/);
});

test("asks before Stop or Restart throws away a timer that has run 10 seconds", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "25");
  const card = activeCard(page);
  await card.getByRole("button", { name: "Start the timer" }).click();
  // Under 10 seconds, Stop acts at once.
  await page.clock.runFor(4_000);
  await card.getByRole("button", { name: "Stop the timer" }).click();
  await expect(card.getByRole("button", { name: "Start the timer" })).toBeVisible();
  await card.getByRole("button", { name: "Start the timer" }).click();
  await page.clock.runFor(75_000);
  for (const [action, title, confirmLabel] of [["Stop the timer", "Stop the timer?", "Stop the timer"], ["Restart", "Restart the timer?", "Restart the timer"]] as const) {
    await card.getByRole("button", { name: action, exact: true }).click();
    const confirm = page.getByRole("dialog", { name: title });
    await expect(confirm).toContainText("The timer has run 1:15");
    await expect(confirm).toContainText("will not count");
    await expect(confirm.locator("[data-dialog-cancel]")).toBeFocused();
    await expect(confirm.locator(".bf-button--primary")).toHaveCount(0);
    // The elapsed time in the body changes every second; a screen reader must not announce it each time.
    expect(await confirm.evaluate((dialog) => {
      const live = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"], [role="marquee"]';
      return dialog.querySelector(live) === null && dialog.closest(live) === null;
    })).toBe(true);
    await expect(confirm.getByRole("button", { name: confirmLabel })).toBeVisible();
    await confirm.locator("[data-dialog-cancel]").click();
    // Cancel keeps the timer running.
    await expect(card.getByRole("button", { name: "Finish early" })).toBeVisible();
  }
  await card.getByRole("button", { name: "Restart", exact: true }).click();
  await page.getByRole("dialog", { name: "Restart the timer?" }).getByRole("button", { name: "Restart the timer" }).click();
  await expect(card.getByRole("timer")).toHaveText("2:00");
});

test("keeps the sample Build summary short at phone width", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await completeActive(page);
  await activeCard(page).getByRole("button", { name: "Skip" }).click();
  await page.getByRole("dialog", { name: "Skip step 2" }).getByRole("textbox").fill("Cylinders filled and labeled yesterday");
  await page.getByRole("dialog", { name: "Skip step 2" }).getByRole("button", { name: "Record the skip" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 3:/);
  await runUntil(page, "15", {
    "3": { "oxygen-o2": "99.5", "diluent-o2": "21" },
    "4": { "cell-1-mv": "12.1", "cell-2-mv": "11.8", "cell-3c-mv": "9.40" },
    "5": { "external-volts": "9.22", "internal-volts": "6.16" },
  });
  await fillValues(page, { "cell-1-mv": "56.4", "cell-2-mv": "55.9", "cell-3c-mv": "47.0" });
  await activeCard(page).getByRole("button", { name: "Complete step 15" }).click();
  await expect(page.locator('article.bf-step-card[data-state="active"][aria-label^="Step 15:"]')).toHaveCount(0);
  await runUntil(page, "24");
  await activeCard(page).getByRole("button", { name: "Start the timer" }).click();
  await page.clock.runFor(18_000);
  await activeCard(page).getByRole("button", { name: "Finish early" }).click();
  await page.getByRole("dialog", { name: "Finish the timer early" }).getByRole("textbox").fill("Loop vented at the mouthpiece; repeated by hand");
  await page.getByRole("dialog", { name: "Finish the timer early" }).getByRole("button", { name: "Record the override and complete" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 25:/);
  await runToFinish(page);
  await page.getByRole("button", { name: "Finish Build" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Build finished" })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  // The budget grew from 5000 when the standing cell note gained the nominal sea-level wording
  // and the unrecorded air pressure (third wording review).
  expect(height).toBeLessThan(5400);
});

test("the last step of a section hands over to the next section's first step, and shows nothing between", async ({ page }) => {
  type Probe = { screens: string[]; sampling: boolean; holding: boolean; held: boolean };
  const typed = { "cell-1-mv": "56.4", "cell-2-mv": "55.9", "cell-3c-mv": "57.0" };
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "15");
  await fillValues(page, typed);
  await expectDraftsSaved(page, typed);
  // Sample what the runner shows once per task, the grain at which a screen can be painted, and
  // hold the drafts store once the completion is on its way, so the runner's later work on the
  // step's stored draft waits for as long as the hold lasts. The completion deletes that draft in its
  // own transaction, so the hold is queued right behind it. The hold is a read: it holds back a write
  // to the drafts store and nothing else. Recent Chrome (159 on GitHub's runner) runs one write at a
  // time across a database, so a held write would also hold back other writes.
  await page.evaluate(() => {
    const probe = window as unknown as Probe;
    probe.screens = [];
    probe.sampling = true;
    probe.holding = true;
    probe.held = false;
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      const card = document.querySelector('article.bf-step-card[data-state="active"]');
      const screen = (card?.getAttribute("aria-label") ?? "none").split(":")[0] ?? "none";
      if (probe.screens.at(-1) !== screen) probe.screens.push(screen);
      if (probe.sampling) channel.port2.postMessage(null);
    };
    channel.port2.postMessage(null);
    const begin = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      const transaction = begin.call(this, stores, mode, options);
      if (!probe.held && mode === "readwrite" && [stores].flat().includes("runEvents")) {
        probe.held = true;
        const store = begin.call(this, "drafts", "readonly").objectStore("drafts");
        const spin = () => { store.count().onsuccess = () => { if (probe.holding) spin(); }; };
        spin();
      }
      return transaction;
    };
  });
  await activeCard(page).getByRole("button", { name: "Complete step 15" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as Probe).screens.includes("Step 16"))).toBe(true);
  expect(await page.evaluate(() => (window as unknown as Probe).held)).toBe(true);
  await page.evaluate(() => { (window as unknown as Probe).holding = false; });
  await expect(page.locator(".bf-step-card__context")).toHaveText("Build, Loop and oxygen supply");
  const screens = await page.evaluate(() => {
    const probe = window as unknown as Probe;
    probe.sampling = false;
    return probe.screens;
  });
  expect(screens).toEqual(["Step 15", "Step 16"]);
});

test("a completion saved after the list of steps opens leaves the list open", async ({ page }) => {
  type Probe = { holding: boolean };
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 1:/);
  // Hold the run events store with a read, so recording the completion waits for as long as the
  // hold lasts, and open the list of steps in that time. The store update and the runner's
  // handling of the completion land in one task, so a list closed by that handling never shows
  // the step as completed.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const probe = window as unknown as Probe;
    probe.holding = true;
    const open = indexedDB.open("barefoot-choptima");
    open.onerror = () => { reject(open.error ?? new Error("open failed")); };
    open.onsuccess = () => {
      const db = open.result;
      const store = db.transaction("runEvents", "readonly").objectStore("runEvents");
      store.transaction.oncomplete = () => { db.close(); };
      let held = false;
      const spin = () => {
        store.count().onsuccess = () => {
          if (!held) { held = true; resolve(); }
          if (probe.holding) spin();
        };
      };
      spin();
    };
  }));
  await activeCard(page).getByRole("button", { name: /^Complete step 1$/ }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 1)).toBeVisible();
  await page.evaluate(() => { (window as unknown as Probe).holding = false; });
  await expect(overviewRow(page, 1)).toHaveAttribute("data-state", "completed");
  await expect(page.getByRole("button", { name: "Back to the step" })).toBeVisible();
  await page.getByRole("button", { name: "Back to the step" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 2:/);
});

test("marks the step this app added in the second generation Post Dive, in the card and the overview", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Post Dive: Right after the dive");
  await runUntil(page, "#7", AFTER_DIVE_VALUES);
  await expect(activeCard(page)).toContainText("Added by this app");
  await page.getByRole("button", { name: "All steps" }).click();
  // One step carries the step mark; the after-dive values step says its fields are added, which is a different mark.
  await expect(page.locator("li.bf-step-row .bf-step-row__added")).toHaveCount(1);
  await expect(page.locator("li.bf-step-row", { has: page.locator(".bf-step-row__added") })).toContainText("Added by this app");
  await expect(page.locator(".bf-step-row__origin")).toHaveCount(1);
});

// The start of the origin note on the second generation power-down step.
const POWER_OFF_ORIGIN = "The printed Gen 2 list has no such item";

test("marks the added step on Today, at the hold point after an idle gap, and when it awaits a recheck", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Post Dive: Right after the dive");
  await runUntil(page, "#7", AFTER_DIVE_VALUES);
  // Today names the run's next step, which is the added one.
  await page.goto("/#/today");
  const run = page.locator("li.bf-run-card");
  await expect(run).toContainText("Switch off the controller and the HUD.");
  await expect(run).toContainText("Added by this app");
  await expect(run.locator(".bf-origin-note")).toContainText(POWER_OFF_ORIGIN);
  await run.getByRole("button", { name: "Continue" }).click();
  await expect(activeCard(page)).toBeVisible();
  // After an idle gap the hold point names it too.
  await page.clock.runFor(31 * 60_000);
  await page.getByRole("button", { name: "Record the return" }).click();
  const held = page.locator(".bf-resume-held");
  await expect(held).toContainText("Switch off the controller and the HUD.");
  await expect(held).toContainText("Added by this app");
  await expect(held.locator(".bf-origin-note")).toContainText(POWER_OFF_ORIGIN);
  // Items 6 and 1 await a recheck, most recent first. Neither is an added step.
  await expect(page.locator("li.bf-step-row .bf-step-row__added")).toHaveCount(0);
  await page.getByRole("button", { name: "Confirm item 6 again" }).click();
  await page.getByRole("button", { name: "Confirm item 1 again" }).click();
  // Once done, the added step is the first to recheck after the next gap.
  await completeActive(page, AFTER_DIVE_VALUES);
  await expect(page.getByRole("heading", { name: "Every step is done or skipped" })).toBeVisible();
  await page.clock.runFor(31 * 60_000);
  await page.getByRole("button", { name: "Record the return" }).click();
  const recheck = page.locator('article.bf-step-card[data-state="reverify"]');
  await expect(recheck).toContainText("Switch off the controller and the HUD.");
  await expect(recheck).toContainText("Added by this app");
  await expect(recheck).toContainText(POWER_OFF_ORIGIN);
  await expect(page.getByRole("button", { name: "Confirm item 7 again" })).toBeVisible();
});

test("marks the added step in the rows that await a recheck below the step in focus", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Post Dive: Right after the dive");
  await runUntil(page, "#6", AFTER_DIVE_VALUES);
  // The added step is done before item 6, so after a gap item 6 comes first and the added step waits below it.
  await page.getByRole("button", { name: "All steps" }).click();
  await page.locator("li.bf-step-row", { has: page.locator(".bf-step-row__added") }).locator("button.bf-step-row__hit").click();
  await expect(activeCard(page)).toContainText("Switch off the controller and the HUD.");
  await completeActive(page, AFTER_DIVE_VALUES);
  await expect.poll(() => activeStepKey(page)).toBe("#6");
  await completeActive(page, AFTER_DIVE_VALUES);
  await expect(page.getByRole("heading", { name: "Every step is done or skipped" })).toBeVisible();
  await page.clock.runFor(31 * 60_000);
  await page.getByRole("button", { name: "Record the return" }).click();
  await expect(page.getByRole("button", { name: "Confirm item 6 again" })).toBeVisible();
  const row = page.locator("li.bf-step-row", { has: page.locator(".bf-step-row__added") });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Switch off the controller and the HUD.");
  await expect(row.locator(".bf-step-row__origin")).toContainText(POWER_OFF_ORIGIN);
});

test("marks the added step beside a note on it, in the summary and on the build sheet", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Post Dive: Right after the dive");
  await runUntil(page, "#7", AFTER_DIVE_VALUES);
  await activeCard(page).getByRole("button", { name: "Add a note" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a note" });
  await dialog.getByRole("textbox").fill("The HUD stayed dark.");
  await dialog.getByRole("button", { name: "Add the note" }).click();
  await expect(dialog).toBeHidden();
  await completeActive(page, AFTER_DIVE_VALUES);
  await page.getByRole("button", { name: /^Finish / }).click();
  const notes = page.locator('section[aria-labelledby="summary-notes"]');
  await expect(notes).toContainText("Switch off the controller and the HUD.");
  await expect(notes).toContainText(`Added by this app. ${POWER_OFF_ORIGIN}`);
  await expect(notes).toContainText("The HUD stayed dark.");
  await page.goto("/#/history");
  await page.locator(".bf-history__run").first().click();
  const sheet = page.locator('section[aria-labelledby="sheet-notes"]');
  await expect(sheet).toContainText(`Added by this app. ${POWER_OFF_ORIGIN}`);
  await expect(sheet).toContainText("The HUD stayed dark.");
});

test("an added field is marked beside its label and explains itself on request", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "4");
  // Step 4: cell 3H is added; cells 1, 2, and 3C are the manufacturer's.
  const marks = activeCard(page).locator(".bf-field-mark");
  await expect(marks).toHaveCount(1);
  const field = activeCard(page).locator(".bf-field").filter({ has: page.locator(".bf-field-mark") });
  await expect(field).toContainText("3H");
  const note = field.locator(".bf-field-mark__note");
  await expect(note).toBeHidden();
  await field.locator(".bf-field-mark__summary").click();
  await expect(note).toBeVisible();
  await expect(note).not.toHaveText("");
});

test("a step whose fields are all added says so once, and no field carries its own mark", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Quick check");
  await runUntil(page, "#4", SURVIVAL_VALUES);
  await expect(activeCard(page).locator(".bf-fields-note")).toHaveCount(1);
  await expect(activeCard(page).locator(".bf-fields-note")).toHaveText(ALL_FIELDS_ADDED_NOTE);
  await expect(activeCard(page).locator(".bf-field-mark")).toHaveCount(0);
});

test("recording used sorb at step 8 shows the content's alert on the card, in the summary, and on the build sheet, and records as entered", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "8");
  const card = activeCard(page);
  const alert = card.locator('.bf-callout[data-tone="alert"]', { hasText: "Used granular absorbent is selected for this step." });
  await card.getByRole("radio", { name: "Sorb" }).check({ force: true });
  await card.locator('input[name="sorb-type"]').fill("Sofnolime 797");
  await card.getByRole("radio", { name: "New" }).check({ force: true });
  await expect(alert).toHaveCount(0);
  // Sorb and used together raise the alert at once, before anything is recorded; it blocks nothing.
  await card.getByRole("radio", { name: "Used" }).check({ force: true });
  await expect(alert).toBeVisible();
  await card.locator('input[name="minutes-used"]').fill("45");
  // EAC and used together do not.
  await card.getByRole("radio", { name: "EAC" }).check({ force: true });
  await expect(alert).toHaveCount(0);
  await card.getByRole("radio", { name: "Sorb" }).check({ force: true });
  await expect(alert).toBeVisible();
  await card.getByRole("button", { name: "Complete step 8" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 9:/);
  // The completed card shows it on what was recorded.
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 8).locator(".bf-step-row__hit").click();
  const done = page.locator('article.bf-step-card[data-state="completed"]');
  await expect(done.locator('.bf-callout[data-tone="alert"]')).toContainText("Used granular absorbent is selected for this step.");
  await expect(done).toContainText("Sofnolime 797");
  // The summary lists it under Flags, in the alert treatment.
  await page.getByRole("button", { name: "All steps" }).click();
  await page.getByRole("button", { name: "Abandon the run" }).click();
  await page.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  const flags = page.getByRole("region", { name: "Flags" });
  await expect(flags.locator('.bf-callout[data-tone="alert"]')).toContainText("Used granular absorbent is selected for this step.");
  await expect(flags).toContainText("8. Record the scrubber.");
  // The build sheet shows it on step 8, with the values as typed.
  await page.goto("/#/history");
  await page.locator(".bf-history__run").first().click();
  const sheetStep = page.locator("li.bf-sheet__step").filter({ has: page.locator(".bf-sheet__number", { hasText: /^8$/ }) });
  await expect(sheetStep.locator('.bf-callout[data-tone="alert"]')).toContainText("Used granular absorbent is selected for this step.");
  await expect(sheetStep).toContainText("45");
  await expect(page.locator(".bf-sheet .bf-callout", { hasText: "Used granular absorbent is selected for this step." })).toHaveCount(1);
});

test("step 15 takes no readings while step 13 is pending: it names step 13, and nothing can be completed or recorded", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "13");
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 15).locator(".bf-step-row__hit").click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 15:/);
  // Readings typed before the unit is calibrated would not describe it, so none can be entered.
  await expect(activeCard(page)).toContainText("Step 13 comes before this step and is still pending. Do it first, then enter what this step asks for.");
  await expect(activeCard(page).locator('input[name="cell-1-mv"]')).toHaveCount(0);
  await expect(activeCard(page).getByRole("button", { name: "Complete step 15" })).toBeDisabled();
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 15)).not.toContainText("Done");
  await expect(overviewRow(page, 13)).not.toContainText("Done");
  // Once steps 13 and 14 are done, step 15 takes its readings.
  await overviewRow(page, 13).locator(".bf-step-row__hit").click();
  await runUntil(page, "15");
  await expect(activeCard(page).locator('input[name="cell-1-mv"]')).toHaveCount(1);
});

test("reopening step 14 says it takes steps 13 and 15 along, and all three are back at pending together", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "16");
  await page.getByRole("button", { name: "All steps" }).click();
  for (const number of [13, 14, 15]) await expect(overviewRow(page, number)).toContainText("Done");
  await overviewRow(page, 14).locator(".bf-step-row__hit").click();
  await page.getByRole("button", { name: "Reopen to correct" }).click();
  const dialog = page.getByRole("dialog", { name: "Reopen step 14" });
  await expect(dialog).toContainText("Reopening this step also returns step 13 and step 15 to pending.");
  await dialog.getByRole("button", { name: "Reopen the step" }).click();
  // The earliest of the three takes the focus, and the run continues from there in order.
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 13:/);
  await page.getByRole("button", { name: "All steps" }).click();
  for (const number of [13, 14, 15]) {
    await expect(overviewRow(page, number)).not.toContainText("Done");
    await expect(overviewRow(page, number).locator(".bf-step-row__time")).toHaveCount(0);
  }
  await expect(overviewRow(page, 12)).toContainText("Done");
  await expect(overviewRow(page, 16)).not.toContainText("Done");
  // A step outside the sequence reopens alone and says nothing more.
  await overviewRow(page, 12).locator(".bf-step-row__hit").click();
  await page.getByRole("button", { name: "Reopen to correct" }).click();
  await expect(page.getByRole("dialog", { name: "Reopen step 12" })).not.toContainText("also returns");
});

test("reopening step 14 after step 17 says how many later steps come back, and returns them to pending with 13 to 15", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "18");
  await page.getByRole("button", { name: "All steps" }).click();
  for (const number of [13, 14, 15, 16, 17]) await expect(overviewRow(page, number)).toContainText("Done");
  await overviewRow(page, 14).locator(".bf-step-row__hit").click();
  await page.getByRole("button", { name: "Reopen to correct" }).click();
  const dialog = page.getByRole("dialog", { name: "Reopen step 14" });
  await expect(dialog).toContainText("Reopening this step also returns step 13 and step 15 to pending, along with 2 later steps from step 16 on.");
  await dialog.getByRole("button", { name: "Reopen the step" }).click();
  // The run goes on from step 13, in list order.
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 13:/);
  await page.getByRole("button", { name: "All steps" }).click();
  for (const number of [13, 14, 15, 16, 17]) await expect(overviewRow(page, number)).not.toContainText("Done");
  await expect(overviewRow(page, 12)).toContainText("Done");
});

test("after a gap Quick check's calibration is offered only a redo, with its recheck text, never a confirmation", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Quick check");
  await runUntil(page, "#6", SURVIVAL_VALUES);
  await page.clock.runFor(31 * 60_000);
  await page.getByRole("button", { name: "Record the return" }).click();
  await expect(page.getByRole("heading", { name: "Recheck before you continue" })).toBeVisible();
  const card = page.locator('article.bf-step-card[data-state="reverify"]');
  await expect(card).toContainText("Flush with oxygen, check and record each cell, and confirm calibration.");
  await expect(card.locator(".bf-step-card__reverify")).toContainText("The earlier oxygen flush, cell readings, and calibration check show what held when they were done.");
  await expect(card.getByRole("button", { name: /^Confirm/ })).toHaveCount(0);
  await card.getByRole("button", { name: "Reopen item 5 to run it again" }).click();
  await page.getByRole("dialog", { name: "Reopen item 5" }).getByRole("button", { name: "Reopen the step" }).click();
  // The other listed steps are untimed and are confirmed again; then the calibration is run again from the start.
  for (const item of ["3", "2"]) await card.getByRole("button", { name: `Confirm item ${item} again` }).click();
  await expect(activeCard(page)).toBeVisible();
  await expect(activeCard(page).locator(".bf-step-card__position")).toHaveText(/^Item 5 of /);
  await expect(activeCard(page).locator('input[name="cell-1-mv"]')).toHaveValue("");
});

test("readings typed for step 15 before step 14 is reopened are cleared, and stay cleared after a reload", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "15");
  await fillValues(page, { "cell-1-mv": "40.1", "cell-2-mv": "40.2", "cell-3c-mv": "40.3" });
  await expectDraftsSaved(page, { "cell-1-mv": "40.1", "cell-2-mv": "40.2", "cell-3c-mv": "40.3" });
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 14).locator(".bf-step-row__hit").click();
  await page.getByRole("button", { name: "Reopen to correct" }).click();
  await page.getByRole("dialog", { name: "Reopen step 14" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 13:/);
  await completeActive(page);
  await completeActive(page);
  // Calibrated again: step 15 asks for fresh readings, and a reload brings none back.
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 15:/);
  for (const field of ["cell-1-mv", "cell-2-mv", "cell-3c-mv"]) await expect(activeCard(page).locator(`input[name="${field}"]`)).toHaveValue("");
  await page.reload();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 15:/);
  for (const field of ["cell-1-mv", "cell-2-mv", "cell-3c-mv"]) await expect(activeCard(page).locator(`input[name="${field}"]`)).toHaveValue("");
});

test("reopening step 14 from the recheck after a gap moves the focus to step 13, away from the step chosen before the gap", async ({ page }) => {
  // Walking 27 steps with two timers is long under a loaded machine; the default 30 s is not enough.
  test.slow();
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "28");
  // The diver picks the prebreathe from the list, so the runner holds it as the chosen step.
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 28).locator(".bf-step-row__hit").click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 28:/);
  await page.clock.runFor(31 * 60_000);
  await page.getByRole("button", { name: "Record the return" }).click();
  await expect(page.getByRole("heading", { name: "Recheck before you continue" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm step 22 again" }).click();
  await page.getByRole("button", { name: "Reopen to redo" }).click();
  await page.getByRole("dialog", { name: "Reopen step 14" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(page)).toHaveAttribute("aria-label", /^Step 13:/);
  await page.getByRole("button", { name: "All steps" }).click();
  for (const number of [13, 14, 15, 16, 27]) await expect(overviewRow(page, number)).not.toContainText("Done");
  await expect(overviewRow(page, 12)).toContainText("Done");
});

test("a run keeps the unit of its first pressure when the setting changes, also once that step is reopened", async ({ page }) => {
  test.slow();
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "26");
  await fillValues(page, { "oxygen-pressure": "196" });
  const settings = await openSetting(page, "Global settings");
  await settings.getByRole("radio", { name: "psi", exact: true }).click({ force: true });
  await expect(settings.getByRole("radio", { name: "psi", exact: true })).toBeChecked();
  await page.goto("/#/run");
  await expect(activeCard(page)).toContainText("bar");
  await expect(activeCard(page)).not.toContainText("psi");
  await activeCard(page).getByRole("button", { name: "Complete step 26" }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 26).locator(".bf-step-row__hit").click();
  await page.getByRole("button", { name: /Reopen/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /Reopen/ }).click();
  await expect(activeCard(page).locator('input[name="oxygen-pressure"]')).toBeVisible();
  await expect(activeCard(page)).toContainText("bar");
  await expect(activeCard(page)).not.toContainText("psi");
});

test("a pressure typed in the other unit than the run records in is asked for again, not recorded", async ({ page }) => {
  test.slow();
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Start Build");
  await runUntil(page, "26");
  await completeActive(page);
  await page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(page, 26).locator(".bf-step-row__hit").click();
  await page.getByRole("button", { name: "Reopen to correct" }).click();
  await page.getByRole("button", { name: "Reopen the step" }).click();
  await fillValues(page, { "oxygen-pressure": "2850" });
  await expectDraftsSaved(page, { "oxygen-pressure": "2850" });
  // As when it was typed in psi before the run's first pressure arrived from another device, in bar.
  await page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open("barefoot-choptima");
    open.onsuccess = () => {
      const tx = open.result.transaction("drafts", "readwrite");
      tx.objectStore("drafts").openCursor().onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (cursor === null) return;
        cursor.update(JSON.parse(JSON.stringify(cursor.value).replaceAll('"unit":"bar"', '"unit":"psi"')));
        cursor.continue();
      };
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }));
  await page.reload();
  await expect(page.getByText("Type the pressure again in bar")).toBeVisible();
  const field = activeCard(page).locator('input[name="oxygen-pressure"]');
  await expect(field).toHaveValue("");
  await expect(activeCard(page).getByRole("button", { name: "Complete step 26" })).toBeDisabled();
  await field.fill("196");
  await expect(page.getByText("Type the pressure again in bar")).toHaveCount(0);
  await activeCard(page).getByRole("button", { name: "Complete step 26" }).click();
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(overviewRow(page, 26)).toContainText("196 bar");
});
