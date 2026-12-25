import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { formatHlc, parseHlc, type RunEvent } from "../../src/engine";
import { driveRun, type RunPlan } from "../../src/engine/testing/realRuns";
import { acceptAndSetUp, activeCard, deliverChanges, expectDraftsSaved, expectFixedRoute, fillValues, holdableChanges, holdChanges, openCell, openCells, openFresh, openSetting, openStatusView, runToFinish, runUntil, storedCellEvents, SURVIVAL_VALUES, type StepValues } from "./app";

/** Adds a cell from the Cells screen and returns to the list. Dates are typed as the label prints them. */
async function addCell(page: Page, serial: string, dates: { readonly label?: string; readonly unpackaged?: string; readonly month?: string } = {}): Promise<void> {
  await openCells(page);
  await page.getByRole("button", { name: "Add a cell" }).click();
  await page.getByRole("textbox", { name: /^Serial/ }).fill(serial);
  await page.getByLabel("Sensor type").fill("Test sensor");
  if (dates.month !== undefined) await page.getByLabel("Manufacture month").fill(dates.month);
  if (dates.label !== undefined) await page.getByLabel("Do not use after (label)").fill(dates.label);
  if (dates.unpackaged !== undefined) await page.getByLabel("Left its packaging").fill(dates.unpackaged);
  await page.getByRole("button", { name: "Save the cell" }).click();
  // Saving opens the cell's page.
  await expect(page.getByRole("button", { name: "All cells" })).toBeVisible();
}

async function install(page: Page, serial: string, position: string): Promise<void> {
  await openCell(page, serial);
  await page.getByRole("button", { name: `Install at position ${position}`, exact: true }).click();
  await expect(page.locator(".bf-cell-page__status")).toContainText(`In service at position ${position}`);
}

async function survival(page: Page, values: StepValues = SURVIVAL_VALUES): Promise<void> {
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Run" })).toBeVisible();
  await runToFinish(page, values);
  await page.getByRole("button", { name: "Finish Quick check" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Quick check finished" })).toBeVisible();
}

const LOW_3C: StepValues = { ...SURVIVAL_VALUES, "#5": { "cell-1-mv": "56.0", "cell-2-mv": "55.8", "cell-3c-mv": "53.5" } };

test("names four installed cells in a build, shows each one's readings as typed, and flags a cell 6% low in oxygen", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  for (const [serial, position] of [["C-101", "1"], ["C-102", "2"], ["C-103", "3C"], ["C-104", "3H"]] as const) {
    await addCell(page, serial, { label: "2028-06", unpackaged: "2026-10-01" });
    await install(page, serial, position);
  }
  await survival(page);
  await survival(page, LOW_3C);
  // The summary shows the flag with its threshold beside it.
  const check = page.locator("section", { has: page.locator("#summary-cells") });
  await expect(check).toContainText(/Possible/);
  await expect(check).toContainText("3%");
  // Each cell the list read has both readings exactly as typed, newest first.
  for (const [serial, air, oxygen] of [["C-101", "12.0", "56.0"], ["C-102", "11.9", "55.8"], ["C-103", "12.2", "53.5"]] as const) {
    await openCell(page, serial);
    const readings = page.getByRole("region", { name: "Readings" });
    await expect(readings.locator("tbody tr")).toHaveCount(2);
    await expect(readings.locator("tbody tr").first()).toContainText(`${air}\u00a0mV`);
    await expect(readings.locator("tbody tr").first()).toContainText(`${oxygen}\u00a0mV`);
  }
  // The low cell carries both of its flags on its own page, in the alert treatment: 6% below the
  // median and 8% below the expected ratio. Each keeps its own threshold, possible causes, and
  // action with the replacement rule, though the two share a headline. The earlier clean run
  // carries the cell's own line with the check's reach.
  await openCell(page, "C-103");
  const readingsRegion = page.getByRole("region", { name: "Readings" });
  const flaggedRows = readingsRegion.locator("tbody tr");
  const flags = flaggedRows.first().locator(".bf-readings__flag");
  await expect(flags).toHaveCount(2);
  await expect(flags.locator('.bf-badge[data-tone="alert"]')).toHaveText(["Possible cell problem: Cell 3C", "Possible cell problem: Cell 3C"]);
  await expect(flags.nth(0)).toContainText("below the median");
  await expect(flags.nth(0)).toContainText("Threshold: 3%");
  await expect(flags.nth(1)).toContainText("below the expected ratio");
  await expect(flags.nth(1)).toContainText("Threshold: 5%");
  for (const index of [0, 1]) {
    await expect(flags.nth(index)).toContainText("Possible causes, in order to check");
    await expect(flags.nth(index).locator("ol li").first()).toBeVisible();
    await expect(flags.nth(index)).toContainText("Replace a suspect cell before diving.");
  }
  await expect(flaggedRows.nth(1).locator(".bf-badge")).toHaveText("No flag for Cell 3C up to 1.0 bar (100% oxygen assumed)");
  await expect(flaggedRows.nth(1).locator('.bf-badge[data-tone="alert"]')).toHaveCount(0);
  // The readings are surface checks, and the standing note says what they cannot show.
  await expect(readingsRegion).toContainText("Surface readings cannot rule out");
  const latest = page.getByRole("region", { name: "Latest cell check" });
  await expect(latest).toContainText(/Possible/);
  await expect(latest).toContainText("3%");
  await expect(latest).toContainText("Surface readings cannot rule out");
  // A cell the run did not flag, in a run that flagged another: its own line, never the other cell's flag.
  await openCell(page, "C-101");
  const otherRows = page.getByRole("region", { name: "Readings" }).locator("tbody tr");
  await expect(otherRows.first().locator('.bf-badge[data-tone="info"]')).toHaveText("No flag for Cell 1 up to 1.0 bar (100% oxygen assumed)");
  await expect(otherRows.first().locator('.bf-badge[data-tone="alert"]')).toHaveCount(0);
  await expect(otherRows.nth(1).locator(".bf-badge")).toHaveText("No flag for Cell 1 up to 1.0 bar (100% oxygen assumed)");
  // A cell the list did not read says so.
  await openCell(page, "C-104");
  await expect(page.getByRole("region", { name: "Readings" })).toContainText("No reading of this cell is recorded yet.");
  expectFixedRoute(page);
  expect(page.url()).not.toContain("C-10");
});

test("a reading the run could not measure reads Not checked on the cell's page, never a clean result", async ({ page }) => {
  test.slow();
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  for (const [serial, position] of [["N-1", "1"], ["N-3H", "3H"]] as const) {
    await addCell(page, serial, { label: "2028-06", unpackaged: "2026-10-01" });
    await install(page, serial, position);
  }
  // Cell 3H gets an air reading and no oxygen reading, so the run cannot check it.
  await survival(page, { ...SURVIVAL_VALUES, "#4": { ...SURVIVAL_VALUES["#4"], "cell-3h-mv": "12.1" } });
  await openCell(page, "N-3H");
  const unchecked = page.getByRole("region", { name: "Readings" }).locator("tbody tr").first();
  await expect(unchecked).toContainText("12.1\u00a0mV");
  await expect(unchecked.locator('.bf-badge[data-tone="caution"]')).toHaveText("Not checked");
  await expect(unchecked).not.toContainText("No flag");
  // Unchecked readings are surface readings too: the standing note shows under them.
  await expect(page.getByRole("region", { name: "Readings" })).toContainText("Surface readings cannot rule out");
  // A cell the same run measured, with no flag, reads its own line with the check's reach, as a
  // note: the unchecked reading shows on its own cell's page, not on this one.
  await openCell(page, "N-1");
  const measured = page.getByRole("region", { name: "Readings" }).locator("tbody tr").first();
  await expect(measured.locator('.bf-badge[data-tone="info"]')).toHaveText("No flag for Cell 1 up to 1.0 bar (100% oxygen assumed)");
  await expect(measured.locator('.bf-badge[data-tone="caution"]')).toHaveCount(0);
});

test("a cell's expiry shows the label date as typed beside the computed date, due on the first day of a printed month", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "L-1", { label: "2027-03" });
  const expiry = page.getByRole("region", { name: "Expiry" });
  await expect(expiry).toContainText(/Mar\w* 1, 2027/);
  await expect(expiry).toContainText("label as typed: 2027-03");
});

test("asks to acknowledge an expired cell before a build, and the summary shows it in words", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "X-900", { label: "2026-12-01" });
  // Installing at a position held by another cell names the cell that becomes a spare.
  await addCell(page, "X-901", { label: "2028-06", unpackaged: "2026-10-01" });
  await install(page, "X-901", "1");
  await openCell(page, "X-900");
  await page.getByRole("button", { name: "Install at position 1", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Install at position 1?" });
  await expect(confirm).toContainText("Cell X-901 is in service at position 1 now. Installing this cell there makes cell X-901 a spare.");
  await confirm.getByRole("button", { name: "Install at position 1" }).click();
  // Until the install is stored, the list still has X-901 at position 1, and its button turns into X-900's.
  await expect(page.locator(".bf-cell-page__status")).toContainText("In service at position 1");
  await openCell(page, "X-901");
  await expect(page.getByRole("region", { name: "History" })).toContainText("cell X-900 was installed at position 1");

  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Start with an expired cell?" });
  await expect(dialog).toContainText("X-900");
  await dialog.getByRole("button", { name: "Record the acknowledgement and start" }).click();
  await expect(activeCard(page)).toBeVisible();
  await page.getByRole("button", { name: "All steps" }).click();
  await page.getByRole("button", { name: "Abandon the run" }).click();
  await page.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  const acknowledgements = page.getByRole("region", { name: "Acknowledgements" });
  await expect(acknowledgements).toContainText("X-900");
  await expect(acknowledgements).not.toContainText(/cellId|expiresOn/);
});

test("shows a cell within 60 days of expiry on Today and above the first step of a build", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "D-060", { label: "2027-01-31" });
  await install(page, "D-060", "2");
  await page.goto("/#/today");
  // One short row on Today, which opens the cell's page, where the rest is.
  const row = page.getByRole("region", { name: "Cells due" }).getByRole("button", { name: /^Position 2 Serial D-060 .*Expires within 60 days/ });
  await expect(row).toContainText("Expires on Jan 31, 2027. Plan the replacement.");
  await expect(row).not.toContainText(/Basis|Not entered/);
  await row.click();
  await expect(page.locator(".bf-cell-page__status")).toContainText("In service at position 2");
  await expect(page.getByRole("region", { name: "Expiry" })).toContainText("label as typed: 2027-01-31");
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  const due = page.getByRole("region", { name: "Cells in service that are due" });
  await expect(due).toContainText("D-060");
  // It stays at the top of the list of steps for the whole run.
  await page.getByRole("button", { name: "All steps" }).click();
  await expect(due).toContainText("D-060");
});

test("lists several due cells on Today with the most urgent first, and says once what the undated ones need", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "U-1");
  await install(page, "U-1", "1");
  await addCell(page, "U-2");
  await install(page, "U-2", "2");
  await addCell(page, "S-1", { label: "2028-06", unpackaged: "2026-10-01" });
  await page.getByRole("button", { name: "Mark suspect" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Slow in oxygen");
  await dialog.getByRole("button", { name: "Mark suspect" }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/#/today");
  const due = page.getByRole("region", { name: "Cells due" });
  await expect(due.getByRole("listitem")).toHaveCount(3);
  await expect(due.getByRole("listitem").first()).toContainText("Replace a suspect cell before diving.");
  await expect(due.getByRole("listitem").first()).toContainText("S-1");
  await expect(due.getByText("Enter the dates from the cell label and the day you opened the package.")).toHaveCount(1);
  // The picture's flag names the same cell the list starts with.
  await expect(page.locator(".bf-stage__flag")).toContainText("Spare");
  const { violations } = await new AxeBuilder({ page }).include('[aria-labelledby="today-due"]').analyze();
  expect(violations).toEqual([]);
});

test("suggests a manufacture month from a serial's date code for the diver to confirm", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/cells");
  await page.getByRole("button", { name: "Add a cell" }).click();
  // An eight-digit serial: the first digit is the year's last digit, the next two the month.
  await page.getByRole("textbox", { name: /^Serial/ }).fill("60312345");
  const month = page.getByLabel("Manufacture month");
  // Never filled in on its own: the diver confirms it against the label.
  await expect(month).toHaveValue("");
  await expect(page.getByText(/The serial suggests a manufacture month/)).toBeVisible();
  await page.getByRole("button", { name: "Use 2026-03" }).click();
  await expect(month).toHaveValue("2026-03");
  await expect(page.getByRole("button", { name: "Use 2026-03" })).toHaveCount(0);
});

test("refuses a date that does not exist, in the caution treatment", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/cells");
  await page.getByRole("button", { name: "Add a cell" }).click();
  await page.getByRole("textbox", { name: /^Serial/ }).fill("E-1");
  await page.getByLabel("Left its packaging").fill("2026-02-30");
  await page.getByRole("button", { name: "Save the cell" }).click();
  await expect(page.locator('.bf-field[data-invalid="caution"]')).toHaveCount(1);
  await expect(page.locator('.bf-field[data-invalid="alert"], .bf-field[data-invalid=""]')).toHaveCount(0);
});

test("deletes a cell only after a confirmation with no gold button that opens on Cancel", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "Z-1");
  await page.getByRole("button", { name: "Delete the cell" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete this cell?" });
  await expect(confirm.locator("[data-dialog-cancel]")).toBeFocused();
  await expect(confirm.locator(".bf-button--primary")).toHaveCount(0);
  await expect(confirm).toContainText("Status groups them by position instead of by cell");
  await confirm.getByRole("button", { name: "Delete the cell" }).click();
  // The list returns once the delete is written; a reload before that would abort it.
  await expect(page.getByRole("region", { name: "Spares" })).toContainText("No spare cell is registered.");
  await page.reload();
  await page.goto("/#/cells");
  await expect(page.getByRole("button", { name: /^Serial Z-1 / })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Spares" })).toContainText("No spare cell is registered.");
});

test("a build dated later than the clock asks before a Preflight and says its age is not known", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await survival(page);
  await page.clock.setSystemTime(new Date("2026-12-18T08:00:00-05:00"));
  await page.goto("/#/today");
  await page.reload();
  const last = page.getByRole("region", { name: "Last Build or Quick check" });
  await expect(last).toContainText("Later than now");
  await expect(last).toContainText("The last Build or Quick check is dated later than now");
  await expect(page.locator(".bf-stage")).toContainText("Your last Build or Quick check is dated later than now");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Preflight", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Start Preflight with no recent Build or Quick check?" })).toContainText("the app cannot tell how old it is");
});

test("an action on a cell another tab deleted says nothing was recorded", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await addCell(first, "Z-2");
  const second = await context.newPage();
  await openCell(second, "Z-2");
  // The first tab hears nothing of the delete, so it still shows the cell's page.
  await holdChanges(first);
  await second.getByRole("button", { name: "Delete the cell" }).click();
  await second.getByRole("dialog", { name: "Delete this cell?" }).getByRole("button", { name: "Delete the cell" }).click();
  await expect(second.getByRole("region", { name: "Spares" })).toContainText("No spare cell is registered.");
  await first.getByRole("button", { name: "Install at position 1", exact: true }).click();
  const alert = first.getByRole("alert");
  await expect(alert).toContainText("Not recorded");
  await expect(alert).toContainText("This cell was deleted in another tab or on another device, so nothing was recorded.");
  await expect(first.locator(".bf-cell-page__status")).not.toContainText("In service");
  expect(await storedCellEvents(first)).toEqual([]);
  // Once the first tab reads again, the cell is gone from it too.
  await deliverChanges(first);
  await expect(first.getByRole("button", { name: /^Serial Z-2 / })).toHaveCount(0);
});

test("an action on a cell another tab changed since records nothing and shows the cell as it is now", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await addCell(first, "Z-3");
  const mark = async (page: Page, reason: string) => {
    await page.getByRole("button", { name: "Mark suspect" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill(reason);
    await page.getByRole("dialog").getByRole("button", { name: "Mark suspect" }).click();
  };
  await mark(first, "Reads low");
  await expect(first.getByRole("button", { name: "Clear the suspect mark in this record" })).toBeVisible();
  const second = await context.newPage();
  await openCell(second, "Z-3");
  await holdChanges(first);
  await second.getByRole("button", { name: "Clear the suspect mark in this record" }).click();
  await mark(second, "Wet connector");
  await expect(second.getByText("Wet connector").first()).toBeVisible();
  await first.getByRole("button", { name: "Clear the suspect mark in this record" }).click();
  await expect(first.getByRole("alert")).toContainText("Your cells changed in another tab or on another device, so nothing was recorded.");
  await expect(first.getByText("Wet connector").first()).toBeVisible();
  expect((await storedCellEvents(first)).map((event) => event.type)).toEqual(["cell.marked-suspect", "cell.cleared-suspect", "cell.marked-suspect"]);
});

test("a step that reads the cells records nothing when another tab replaced one", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await addCell(first, "N-1");
  await addCell(first, "N-2");
  await install(first, "N-1", "1");
  await first.goto("/#/today");
  await first.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await runUntil(first, "#5", SURVIVAL_VALUES);
  const second = await context.newPage();
  await holdChanges(first);
  await openCell(second, "N-2");
  await second.getByRole("button", { name: "Install at position 1", exact: true }).click();
  await second.getByRole("dialog").getByRole("button", { name: /^Install/ }).click();
  await expect(second.locator(".bf-cell-page__status")).toContainText("In service at position 1");
  await fillValues(first, SURVIVAL_VALUES["#5"] ?? {});
  const complete = activeCard(first).getByRole("button", { name: /^Complete (step \d+|this step)/ });
  await complete.click();
  await expect(first.getByRole("alert").filter({ hasText: "Your cells changed in another tab or on another device, so nothing was recorded." })).toBeVisible();
  // The reading of the cell that was replaced is not the new one's: it is typed again. The rest is kept.
  await expect(first.getByText("The cell at position 1 is another one now")).toBeVisible();
  await expect(activeCard(first).locator('input[name="cell-1-mv"]')).toHaveValue("");
  await expect(activeCard(first).locator('input[name="cell-2-mv"]')).toHaveValue(SURVIVAL_VALUES["#5"]?.["cell-2-mv"] ?? "");
  expect((await new AxeBuilder({ page: first }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await first.reload();
  await expect(first.getByText("The cell at position 1 is another one now")).toBeVisible();
  await activeCard(first).locator('input[name="cell-1-mv"]').fill("54.4");
  await expect(first.getByText("The cell at position 1 is another one now")).toHaveCount(0);
  await complete.click();
  await expect(first.getByRole("alert")).toHaveCount(0);
  await openCell(second, "N-2");
  await expect(second.getByText("54.4").first()).toBeVisible();
  await openCell(second, "N-1");
  await expect(second.getByText(SURVIVAL_VALUES["#5"]?.["cell-1-mv"] ?? "none")).toHaveCount(0);
});

test("a deletion confirmed after another tab changed the cells deletes nothing, and shows them as they are now", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await addCell(first, "D-1");
  await addCell(first, "D-2");
  await install(first, "D-1", "1");
  const second = await context.newPage();
  await openCell(second, "D-2");
  await openCell(first, "D-1");
  await holdChanges(first);
  await first.getByRole("button", { name: "Delete the cell" }).click();
  await second.getByRole("button", { name: "Install at position 1", exact: true }).click();
  await second.getByRole("dialog").getByRole("button", { name: /^Install/ }).click();
  await expect(second.locator(".bf-cell-page__status")).toContainText("In service at position 1");
  await first.getByRole("dialog").getByRole("button", { name: "Delete the cell" }).click();
  await expect(first.getByRole("alert")).toContainText("Your cells changed in another tab or on another device, so nothing was recorded.");
  await openCell(second, "D-1");
  await expect(second.locator(".bf-cell-page__status")).not.toContainText("In service");
});

test("deleting a cell that took another out of service names that cell and its position first", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "A-1");
  await addCell(page, "B-2");
  await install(page, "A-1", "1");
  await openCell(page, "B-2");
  await page.getByRole("button", { name: "Install at position 1", exact: true }).click();
  const ask = page.getByRole("dialog", { name: "Install at position 1?" });
  await expect(ask).toContainText("Cell A-1 is in service at position 1 now.");
  await ask.getByRole("button", { name: "Install at position 1", exact: true }).click();
  await expect(page.locator(".bf-cell-page__status")).toContainText("In service at position 1");
  await page.getByRole("button", { name: "Delete the cell" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete this cell?" });
  await expect(confirm.locator("[data-dialog-cancel]")).toBeFocused();
  await expect(confirm.locator(".bf-button--primary")).toHaveCount(0);
  await expect(confirm).toContainText("Another cell goes back in service");
  await expect(confirm).toContainText("Cell A-1 goes back in service at position 1");
  await confirm.getByRole("button", { name: "Delete the cell" }).click();
  // The list returns once the delete is written.
  await expect(page.getByRole("region", { name: "Spares" })).toContainText("No spare cell is registered.");
  await openCell(page, "A-1");
  await expect(page.locator(".bf-cell-page__status")).toContainText("In service at position 1");
});

test("installing an expired spare asks in the irreversible form with its alert line, and confirming installs it", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "E-500", { label: "2026-11-30" });
  await page.getByRole("button", { name: "Install at position 2", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Install at position 2?" });
  await expect(confirm.locator('[data-tone="alert"]')).toHaveCount(1);
  await expect(confirm.locator('[data-tone="alert"]')).toContainText("Expired");
  await expect(confirm.locator(".bf-button--primary")).toHaveCount(0);
  await expect(confirm.locator("[data-dialog-cancel]")).toBeFocused();
  await confirm.getByRole("button", { name: "Install at position 2" }).click();
  await expect(page.locator(".bf-cell-page__status")).toContainText("In service at position 2");
});

test("a cell's row is named by its content, expiry headline and suspect mark, in the list of its status", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "K-77", { label: "2026-11-30" });
  await page.getByRole("button", { name: "Mark suspect" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Saved in the cell's history exactly as written.");
  await dialog.getByRole("textbox").fill("  Slow in oxygen  ");
  await dialog.getByRole("button", { name: "Mark suspect" }).click();
  // Exactly as written: the spaces around the reason are kept too.
  await expect.poll(async () => (await storedCellEvents(page)).find((event) => event.type === "cell.marked-suspect")?.reason).toBe("  Slow in oxygen  ");
  await page.goto("/#/cells");
  await page.getByRole("button", { name: "All cells" }).click().catch(() => undefined);
  const card = page.getByRole("region", { name: "Spares" }).getByRole("button", { name: /^Serial K-77 / });
  await expect(card).toHaveAccessibleName(/Expired/);
  await expect(card).toHaveAccessibleName(/Suspect/);
});

test("an older run's coarse readings carry that run's rounding caution on the cell's page", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "R-1", { label: "2028-06", unpackaged: "2026-10-01" });
  await install(page, "R-1", "1");
  // The first run's readings are typed in whole millivolts; the second, later run's in tenths.
  await survival(page, {
    ...SURVIVAL_VALUES,
    "#4": { ...SURVIVAL_VALUES["#4"], "cell-1-mv": "12", "cell-2-mv": "12", "cell-3c-mv": "12" },
    "#5": { "cell-1-mv": "56", "cell-2-mv": "56", "cell-3c-mv": "57" },
  });
  await survival(page);
  await openCell(page, "R-1");
  const rows = page.getByRole("region", { name: "Readings" }).locator("tbody tr");
  await expect(rows).toHaveCount(2);
  // Newest first: the later run has no caution, the older one carries its own.
  await expect(rows.nth(0).locator(".bf-readings__caution")).toHaveCount(0);
  await expect(rows.nth(1).locator(".bf-readings__caution")).toContainText("The readings as typed are coarse.");
});

test("an installed cell whose details have not come here is named on Today, on Cells, and in a build", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const installed = { id: "0194a000-0000-7000-8000-000000000001", cellId: "0194a000-0000-7000-8000-000000000002", hlc: "1766000000000-0000-other1", at: "2025-12-17T19:33:20.000Z", type: "cell.installed", position: "2" };
  const marked = { ...installed, id: "0194a000-0000-7000-8000-000000000003", hlc: "1766000000001-0000-other1", type: "cell.marked-suspect", position: undefined, reason: "Slow to settle" };
  const file = { format: "barefoot-choptima-export", version: 3, exportedAt: "2026-12-19T12:00:00.000Z", sourceDeviceId: "other1", runRecords: [], runEvents: [], cellRecords: [], cellEvents: [installed, marked], drafts: [], reminders: [] };
  await openSetting(page, "Export and import");
  const region = page.getByRole("region", { name: "Import" });
  await region.locator('input[type="file"]').setInputFiles({ name: "records.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(region).toContainText("Imported");
  const caution = page.getByText("The details of the cell at position 2 are missing here");
  const suspect = page.getByText("Position 2: This cell is marked suspect. Replace a suspect cell before diving.");
  await page.goto("/#/today");
  await expect(caution).toBeVisible();
  await expect(suspect).toBeVisible();
  await expect(page.getByText("Slow to settle")).toBeVisible();
  await expect(page.getByText("No cells are registered on this device.")).toHaveCount(0);
  await openCells(page);
  await expect(caution).toBeVisible();
  await expect(suspect).toBeVisible();
  await expect(page.getByRole("button", { name: /Position 2/ })).toContainText("Suspect");
  await expect(page.getByRole("button", { name: /Position 2/ })).toContainText("Details missing");
  // A theme that changes at once: a color halfway between two themes is not one the diver reads.
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const theme of ["dark", "light-hc"]) {
    await page.evaluate((value) => document.documentElement.setAttribute("data-theme", value), theme);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.target.join(" ")} ${node.failureSummary ?? ""}`))).toEqual([]);
  }
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(caution).toBeVisible();
  await expect(suspect).toBeVisible();
});

/** Brings records in as a diver would: by a file. */
async function importRecords(page: Page, records: Readonly<Record<string, readonly unknown[]>>): Promise<void> {
  const file = { format: "barefoot-choptima-export", version: 3, exportedAt: "2026-01-01T23:00:00.000Z", sourceDeviceId: "device1", runRecords: [], runEvents: [], cellRecords: [], cellEvents: [], drafts: [], reminders: [], ...records };
  await openSetting(page, "Export and import");
  const region = page.getByRole("region", { name: "Import" });
  await region.locator('input[type="file"]').setInputFiles({ name: "records.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(region).toContainText("Imported");
}

/** Just after everything that the driven runs below record. */
const DRIVEN_NOW = new Date("2026-01-01T18:00:00.000Z");
const CELL = "0194a000-0000-7000-8000-000000000002";
const early = (id: number, type: string, more: object = {}) => ({ id: `0194a000-0000-7000-8000-0000000000${String(id)}`, cellId: CELL, hlc: `17660000000${String(id)}-0000-other1`, at: "2025-12-17T19:33:20.000Z", type, ...more });
const SURVIVAL: Pick<RunPlan, "kind" | "generation" | "cellsByPosition"> = { kind: "survival", generation: "gen2", cellsByPosition: { "1": CELL } };
const reads = (gas: "air" | "oxygen") => (event: RunEvent) => event.type === "step.completed" && Object.entries(event.values).some(([, value]) => value.kind === "number" && value.unit === "mV" && (Number(value.raw) < 20) === (gas === "air"));

test("a cell read in two runs at once shows the last reading of each gas, and the report says which is from the other run", async ({ page }) => {
  // The first run reads air, the second reads both, and the first then reads oxygen.
  const mV = (raw: string) => ({ kind: "number" as const, raw, unit: "mV" as const });
  const first = driveRun({ ...SURVIVAL, seed: 61, startSeconds: 0 }).events;
  const at = first.findIndex(reads("oxygen"));
  const later = first.map((event, index): RunEvent => {
    if (index < at) return event;
    const stamp = parseHlc(event.hlc);
    if (!stamp.ok) throw new Error("stamp");
    const ms = stamp.value.ms + 5 * 3600_000;
    const hlc = formatHlc({ ...stamp.value, ms });
    if (!hlc.ok) throw new Error("stamp");
    return { ...event, hlc: hlc.value, at: new Date(ms).toISOString(), ...(event.type === "step.completed" ? { values: Object.fromEntries(Object.entries(event.values).map(([id, value]) => [id, value.kind === "number" && value.cellId === CELL ? { ...value, ...mV("53.1") } : value])) } : {}) } as RunEvent;
  });
  const second = driveRun({ ...SURVIVAL, seed: 62, startSeconds: 7200 }).events.map((event): RunEvent => (event.type !== "step.completed" ? event : { ...event, values: Object.fromEntries(Object.entries(event.values).map(([id, value]) => [id, value.kind === "number" && value.cellId === CELL && value.raw === "11.2" ? { ...value, raw: "11.4" } : value])) }));
  await openFresh(page, DRIVEN_NOW);
  await acceptAndSetUp(page, "Second generation");
  const record = { id: CELL, serial: "T-1", sensorType: "R22", doNotUseAfter: "2028-06", notes: "", updated: "1766000000010-0000-other1", deleted: false };
  await importRecords(page, { runEvents: [...later, ...second], cellRecords: [record], cellEvents: [early(11, "cell.installed", { position: "1" })] });
  await page.goto("/#/history");
  await page.getByRole("button", { name: "Unit report" }).click();
  const cell = page.getByRole("region", { name: "Cells" }).locator(".bf-report__cell").filter({ hasText: "T-1" });
  await expect(cell).toContainText("Air 11.4\u00a0mV, oxygen 53.1\u00a0mV");
  await expect(cell).toContainText("The air reading is from another run, at position 1, taken");
  await expect(cell).not.toContainText("The oxygen reading is from another run");
  await expect(page.getByText(/^The ratio is from Quick check/)).toHaveCount(0);
  await openCell(page, "T-1");
  await expect(page.getByText(/^The ratio is from Quick check, .* were not both taken with it\.$/)).toBeVisible();
  // Status: the air chart ends with that reading, and the list gives it as the latest.
  await page.goto("/#/status");
  await expect(page.getByRole("button", { name: /^Air/ })).toContainText("11.4");
  await openStatusView(page, "Cells by position");
  await expect(page.locator(".bf-status__positions")).toContainText("11.4");
});

test("the report says at which position each reading was taken when the cell moved in the middle of a run", async ({ page }) => {
  const moved = driveRun({ ...SURVIVAL, seed: 66, startSeconds: 0 }).events.map((event): RunEvent => {
    if (event.type !== "step.completed" || !reads("oxygen")(event)) return event;
    const values = Object.fromEntries(Object.entries(event.values).map(([id, value]) => {
      const plain = Object.fromEntries(Object.entries(value).filter(([key]) => key !== "cellId"));
      return [id, id === "cell-2-mv" ? { ...plain, cellId: CELL } : plain];
    }));
    return { ...event, values } as RunEvent;
  });
  await openFresh(page, DRIVEN_NOW);
  await acceptAndSetUp(page, "Second generation");
  const record = { id: CELL, serial: "T-1", sensorType: "R22", notes: "", updated: "1766000000010-0000-other1", deleted: false };
  await importRecords(page, { runEvents: moved, cellRecords: [record], cellEvents: [early(11, "cell.installed", { position: "1" })] });
  await page.goto("/#/history");
  await page.getByRole("button", { name: "Unit report" }).click();
  const cell = page.getByRole("region", { name: "Cells" }).locator(".bf-report__cell").filter({ hasText: "T-1" });
  await expect(cell).toContainText("Position 2. Air 11.2\u00a0mV, oxygen 56.3\u00a0mV");
  await expect(cell).toContainText("The air reading is from the same run, at position 1, taken");
  await expect(cell).not.toContainText("another run");
});

test("Today names a spare with no dates, and says nothing of when it expires", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "U-1");
  await page.goto("/#/today");
  await expect(page.getByText("No cell in service or spare with a date is expired or within 60 days of expiry, and none is marked suspect. 1 spare has no dates.")).toBeVisible();
  await expect(page.getByText("No reminder is due or coming up.", { exact: true })).toBeVisible();
});

test("a cell whose details are missing shows no reading of the position from before it, and a suspect spare is named", async ({ page }) => {
  await openFresh(page, DRIVEN_NOW);
  await acceptAndSetUp(page, "Second generation");
  // A run read position 1 with no cell registered there; the one in service now has no details here.
  const run = driveRun({ ...SURVIVAL, cellsByPosition: {}, seed: 63, startSeconds: 0 }).events;
  const later = driveRun({ ...SURVIVAL, seed: 65, startSeconds: 7200 }).events.map((event): RunEvent => (event.type !== "step.completed" ? event : { ...event, values: Object.fromEntries(Object.entries(event.values).map(([id, value]) => [id, value.kind === "number" && value.cellId === CELL && value.raw === "11.2" ? { ...value, raw: "11.6" } : value])) }));
  const [spare, plain] = ["0194a000-0000-7000-8000-000000000003", "0194a000-0000-7000-8000-000000000004"];
  await importRecords(page, { runEvents: [...run, ...later], cellEvents: [{ ...early(10, "cell.installed", { position: "1" }), cellId: plain }, early(11, "cell.installed", { position: "1" }), { ...early(12, "cell.marked-suspect", { reason: "Reads low" }), cellId: spare }] });
  const named = page.getByText("A spare cell marked suspect has no details here");
  await openCells(page);
  await expect(named).toBeVisible();
  const air = page.locator(".bf-position-rows__row").filter({ hasText: "Last air" }).locator("li");
  await expect(air.nth(0)).toContainText("11.6");
  await expect(page.getByText("A spare cell has no details here")).toBeVisible();
  await expect(page.getByRole("region", { name: "Spares" })).toContainText("None with details on this device.");
  await expect(air.nth(1)).toContainText("11.8");
  await page.goto("/#/today");
  await expect(named).toBeVisible();
  await expect(page.getByText("Reads low")).toBeVisible();
  await page.goto("/#/maintenance");
  await expect(named).toBeVisible();
  await expect(page.getByText("Nothing here has a date yet: no reminder has a last-done date, and no cell in service or spare on this device has an expiry date.")).toBeVisible();
  await page.goto("/#/history");
  await page.getByRole("button", { name: "Unit report" }).click();
  await expect(named).toBeVisible();
  await expect(page.getByText("No cells are registered on this device.")).toHaveCount(0);
  await page.goto("/#/status");
  await expect(page.getByText("No cells are registered.")).toHaveCount(0);
  // A line of its own for that cell, apart from the readings taken there with no cell.
  await expect(page.locator(".bf-status__view")).toContainText("Cell at position 1, details missing");
  await expect(page.locator(".bf-status__view")).toContainText("Position 1");
  // A build asks about the cells in service. A spare is not one.
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(page.getByText("The details of the cell at position 1 are missing here")).toBeVisible();
  await expect(named).toHaveCount(0);
});

test("a cell reading typed in an earlier version is asked for again, once", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await runUntil(page, "#5", SURVIVAL_VALUES);
  const readings = SURVIVAL_VALUES["#5"] ?? {};
  await fillValues(page, readings);
  await expectDraftsSaved(page, readings);
  // As that version kept a draft: with nothing on which cells it was typed for.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("barefoot-choptima");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const writing = db.transaction("drafts", "readwrite");
      writing.objectStore("drafts").openCursor().onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (cursor === null) return;
        const { value, ...rest } = cursor.value as { value: Record<string, unknown> };
        const kept = Object.fromEntries(Object.entries(value).filter(([key]) => key !== "cells"));
        cursor.update({ ...rest, value: kept });
        cursor.continue();
      };
      writing.oncomplete = () => { db.close(); resolve(); };
      writing.onerror = () => { db.close(); reject(writing.error); };
    };
  }));
  await page.reload();
  const asked = page.getByText("Type the cell readings again (position 1, 2, 3C)");
  await expect(asked).toBeVisible();
  for (const name of Object.keys(readings)) await expect(activeCard(page).locator(`input[name="${name}"]`)).toHaveValue("");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await fillValues(page, readings);
  await expect(asked).toHaveCount(0);
  await expectDraftsSaved(page, readings);
  await page.reload();
  for (const [name, value] of Object.entries(readings)) await expect(activeCard(page).locator(`input[name="${name}"]`)).toHaveValue(value);
  await expect(asked).toHaveCount(0);
});
