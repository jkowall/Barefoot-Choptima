/** Browser tests for phase 2: maintenance reminders, the cell order lead time, the calendar file, themes, and cell trends. */
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { acceptAndSetUp, openCell, openFresh, openSetting, runToFinish, SURVIVAL_VALUES } from "./app";

async function addReminder(page: Page, fields: { readonly title: string; readonly count: string; readonly unit: "Days" | "Months"; readonly lastDone?: string; readonly notice?: string }): Promise<void> {
  await page.getByRole("button", { name: "Add a reminder" }).click();
  const form = page.getByRole("form", { name: /reminder/ });
  await form.getByRole("textbox", { name: /^Job/ }).fill(fields.title);
  await form.getByRole("textbox", { name: /^Every/ }).fill(fields.count);
  await form.getByRole("radio", { name: fields.unit }).check({ force: true });
  if (fields.lastDone !== undefined) await form.getByRole("textbox", { name: "Last done" }).fill(fields.lastDone);
  if (fields.notice !== undefined) await form.getByRole("textbox", { name: /Show on Today/ }).fill(fields.notice);
  await form.getByRole("button", { name: "Save reminder" }).click();
  await expect(form).toHaveCount(0);
}

test("a reminder the diver sets shows on Today when due, Done today moves it on, and delete asks first", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const due = page.getByRole("region", { name: "Maintenance due" });
  await expect(due).toContainText("No reminder is due");
  await due.getByRole("button", { name: "Maintenance" }).click();
  await expect(page).toHaveURL(/#\/maintenance$/);
  await expect(page.getByRole("heading", { level: 1, name: "Maintenance" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Reminders", exact: true })).toContainText("No reminders yet");
  await expect(page.getByRole("main")).toContainText("This app supplies no maintenance schedule");

  // A form that is missing its name or has an interval out of bounds is refused, in the caution treatment.
  await page.getByRole("button", { name: "Add a reminder" }).click();
  const form = page.getByRole("form", { name: /reminder/ });
  await form.getByRole("textbox", { name: /^Every/ }).fill("0");
  await form.getByRole("button", { name: "Save reminder" }).click();
  await expect(form).toContainText("Enter a name for the job.");
  await expect(form).toContainText("Enter a whole number from 1 to 999.");
  await form.getByRole("button", { name: "Cancel" }).click();

  // Done six months and a day ago: overdue by one day.
  await addReminder(page, { title: "Service the first stages", count: "6", unit: "Months", lastDone: "2026-06-18" });
  await addReminder(page, { title: "Replace mushroom valves", count: "90", unit: "Days" });
  const reminders = page.getByRole("region", { name: "Reminders", exact: true });
  await expect(reminders.locator(".bf-reminders__item").first()).toContainText("Overdue");
  await expect(reminders.locator(".bf-reminders__item").first()).toContainText("Was due on Dec 18, 2026, 1 day ago.");
  await expect(reminders).toContainText("No last-done date");

  await page.goto("/#/today");
  await expect(due).toContainText("Service the first stages");
  await expect(due).toContainText("Overdue");
  await expect(due).toContainText("No last-done date");
  // A due reminder is a caution, never an alert.
  await expect(due.locator('.bf-callout[data-tone="alert"]')).toHaveCount(0);

  await due.getByRole("button", { name: "Maintenance" }).click();
  const first = reminders.locator(".bf-reminders__item").filter({ hasText: "Service the first stages" });
  await first.getByRole("button", { name: "Done today" }).click();
  await expect(first).toContainText("Next due Jun 19, 2027");
  await expect(first.getByRole("button", { name: "Done today" })).toBeDisabled();

  const second = reminders.locator(".bf-reminders__item").filter({ hasText: "Replace mushroom valves" });
  await second.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("[data-dialog-cancel]")).toBeFocused();
  await expect(dialog.locator(".bf-button--primary")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Delete reminder" }).click();
  await expect(second).toHaveCount(0);
});

test("an edit form opened before another tab's Done today cannot undo it, and Edit again shows the newer date", async ({ page, context }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/maintenance");
  await addReminder(page, { title: "Service the first stages", count: "6", unit: "Months", lastDone: "2026-06-18" });
  const item = (p: Page) => p.getByRole("region", { name: "Reminders", exact: true }).locator(".bf-reminders__item").filter({ hasText: "Service the first stages" });
  await item(page).getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("form", { name: /reminder/ });
  await expect(form.getByRole("textbox", { name: "Last done" })).toHaveValue("2026-06-18");

  const other = await context.newPage();
  await other.clock.install({ time: await page.evaluate(() => Date.now()) });
  await other.goto("/#/maintenance");
  await item(other).getByRole("button", { name: "Done today" }).click();
  await expect(item(other)).toContainText("Next due Jun 19, 2027");
  await expect(item(page)).toContainText("Next due Jun 19, 2027");

  // The stale form's save is refused and says so; the completion stays.
  await form.getByRole("textbox", { name: "Notes" }).fill("New O-rings");
  await form.getByRole("button", { name: "Save reminder" }).click();
  await expect(form).toContainText("This reminder was changed in another tab");
  await expect(item(page)).toContainText("Next due Jun 19, 2027");

  // Edit again opens the newer version, and its save keeps the completion.
  await item(page).getByRole("button", { name: "Edit" }).click();
  await expect(form.getByRole("textbox", { name: "Last done" })).toHaveValue("2026-12-19");
  await form.getByRole("textbox", { name: "Notes" }).fill("New O-rings");
  await form.getByRole("button", { name: "Save reminder" }).click();
  await expect(form).toHaveCount(0);
  await expect(item(page)).toContainText("Next due Jun 19, 2027");
  await expect(item(page)).toContainText("New O-rings");
  await other.close();
});

test("Done today just after midnight records the new day, before the display clock ticks", async ({ page }) => {
  // 23:59:40 in the browser time zone the config sets (America/New_York).
  await openFresh(page, new Date("2026-12-20T04:59:40Z"));
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/maintenance");
  await addReminder(page, { title: "Replace mushroom valves", count: "90", unit: "Days", lastDone: "2026-12-01" });
  await page.clock.fastForward(30_000);
  const item = page.getByRole("region", { name: "Reminders", exact: true }).locator(".bf-reminders__item").filter({ hasText: "Replace mushroom valves" });
  await item.getByRole("button", { name: "Done today" }).click();
  await expect(item).toContainText("Dec 20, 2026");
});

test("a double click on Done today saves once and reports no failure", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/maintenance");
  await addReminder(page, { title: "Replace mushroom valves", count: "90", unit: "Days", lastDone: "2026-12-01" });
  const item = page.getByRole("region", { name: "Reminders", exact: true }).locator(".bf-reminders__item").filter({ hasText: "Replace mushroom valves" });
  await item.getByRole("button", { name: "Done today" }).dblclick();
  await expect(item).toContainText("Next due Mar 19, 2027");
  await expect(page.getByText("Not saved")).toHaveCount(0);
});

test("saving a reminder another tab deleted says it was deleted, not to try again", async ({ page, context }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/maintenance");
  await addReminder(page, { title: "Service the first stages", count: "6", unit: "Months", lastDone: "2026-06-18" });
  const item = (p: Page) => p.getByRole("region", { name: "Reminders", exact: true }).locator(".bf-reminders__item").filter({ hasText: "Service the first stages" });
  await item(page).getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("form", { name: /reminder/ });

  const other = await context.newPage();
  await other.clock.install({ time: await page.evaluate(() => Date.now()) });
  await other.goto("/#/maintenance");
  await item(other).getByRole("button", { name: "Delete" }).click();
  await other.getByRole("dialog").getByRole("button", { name: "Delete reminder" }).click();
  await expect(item(other)).toHaveCount(0);

  await form.getByRole("textbox", { name: "Notes" }).fill("New O-rings");
  await form.getByRole("button", { name: "Save reminder" }).click();
  await expect(form).toContainText("This reminder was deleted in another tab");
  await expect(form).not.toContainText("Try again");
  await other.close();
});

test("the order lead time lists a cell before it expires, and the calendar file carries every date", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/cells");
  await page.getByRole("button", { name: "Add a cell" }).click();
  await page.getByRole("textbox", { name: /^Serial/ }).fill("R22-0090");
  await page.getByLabel("Left its packaging").fill("2026-02-15");
  await page.getByRole("button", { name: "Save the cell" }).click();

  await page.goto("/#/maintenance");
  const order = page.getByRole("region", { name: "Cell order reminders" });
  await expect(order).toContainText("Off: no cell is listed for ordering.");
  await order.getByRole("textbox", { name: /Order lead time/ }).fill("400");
  await order.getByRole("button", { name: "Save" }).click();
  await expect(order).toContainText("Enter a whole number from 1 to 365.");
  await order.getByRole("textbox", { name: /Order lead time/ }).fill("90");
  await order.getByRole("button", { name: "Save" }).click();
  await expect(order).toContainText("Now 90 days.");

  await page.goto("/#/today");
  const due = page.getByRole("region", { name: "Maintenance due" });
  await expect(due).toContainText("Cell R22-0090");
  await expect(due).toContainText("Time to order a replacement");
  await expect(due).toContainText("Expires on Feb 15, 2027, in 58 days. Your order lead time is 90 days.");

  await page.goto("/#/maintenance");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download calendar file" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("barefoot-choptima-reminders-2026-12-19.ics");
  const text = await readFile(await file.path(), "utf8");
  expect(text).toContain("DTSTART;VALUE=DATE:20270215");
  expect(text).toContain("DTSTART;VALUE=DATE:20261117");
  expect(text).toContain("SUMMARY:Order a cell to replace R22-0090");
});

test("the theme setting switches the whole app, and Match device follows the device", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const root = page.locator("html");
  await expect(root).not.toHaveAttribute("data-theme");
  await openSetting(page, "Global settings");
  const appearance = page.getByRole("region", { name: "Global settings" });
  await appearance.getByRole("radio", { name: "Sunlight" }).click({ force: true });
  await expect(root).toHaveAttribute("data-theme", "light-hc");
  // The browser bar takes the color of the stage under it.
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#cfd8d7");
  // The choice is kept: a reload paints in it before the records open.
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "light-hc");
  await openSetting(page, "Global settings");
  await appearance.getByRole("radio", { name: "Match device" }).click({ force: true });
  await expect(root).not.toHaveAttribute("data-theme");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light-hc");
  await appearance.getByRole("radio", { name: "Dark" }).click({ force: true });
  await expect(root).not.toHaveAttribute("data-theme");
});

test("a surface pressure is optional, typed in the run details, and one the trend cannot use is said so", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Run" })).toBeVisible();
  await page.getByRole("button", { name: "All steps" }).click();
  const details = page.locator(".bf-run-details");
  await details.locator("summary").click();
  const field = details.getByRole("textbox", { name: /Surface pressure/ });
  await field.fill("2000");
  await expect(details).toContainText("Not used for trends: enter a number of millibar from 500 to 1100.");
  await field.fill("1009");
  await expect(details).not.toContainText("Not used for trends");
  // The input stops at the stored length, as a text field does, rather than rewriting what was kept.
  await expect(field).toHaveAttribute("maxlength", "12");
});

test("a cell read in three builds over a month shows a trend, normalized when each build has a surface pressure", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/cells");
  await page.getByRole("button", { name: "Add a cell" }).click();
  await page.getByRole("textbox", { name: /^Serial/ }).fill("R22-0100");
  await page.getByRole("button", { name: "Save the cell" }).click();
  await page.getByRole("button", { name: "Install at position 1", exact: true }).click();

  // Three builds, two weeks apart, with cell 1 reading lower each time and a surface pressure each time.
  const builds: readonly (readonly [string, string, string])[] = [["2026-12-19T09:00:00-05:00", "56.0", "1013"], ["2027-01-02T09:00:00-05:00", "55.0", "1013"], ["2027-01-16T09:00:00-05:00", "54.0", "1013"]];
  for (const [time, oxygen, pressure] of builds) {
    await page.clock.setSystemTime(new Date(time));
    await page.goto("/#/today");
    await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
    await page.getByRole("button", { name: "All steps" }).click();
    const details = page.locator(".bf-run-details");
    await details.locator("summary").click();
    await details.getByRole("textbox", { name: /Surface pressure/ }).fill(pressure);
    await page.waitForTimeout(600);
    await page.locator(".bf-overview").getByRole("button").first().click();
    await runToFinish(page, { ...SURVIVAL_VALUES, "#5": { ...SURVIVAL_VALUES["#5"], "cell-1-mv": oxygen } });
    await page.getByRole("button", { name: "Finish Quick check" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Quick check finished" })).toBeVisible();
  }

  await page.goto("/#/cells");
  if (!(await page.getByRole("button", { name: "All cells" }).isVisible())) await openCell(page, "R22-0100");
  const trend = page.getByRole("region", { name: "Trend" });
  await expect(trend).toContainText("Oxygen reading: falling about 2.1 mV per 30 days");
  await expect(trend).toContainText("A straight-line fit through 3 oxygen readings");
  await expect(trend).toContainText("Each reading is scaled to 1013 mbar");
  await expect(trend).toContainText("does not say when a cell will fail");
  await expect(trend.locator('.bf-callout[data-tone="alert"], .bf-callout[data-tone="caution"]')).toHaveCount(0);
  if (process.env.PHASE2_SHOTS) await trend.screenshot({ path: `${process.env.PHASE2_SHOTS}/trend.png` });
});
