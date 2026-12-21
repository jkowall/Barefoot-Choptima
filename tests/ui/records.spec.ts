import { expect, test, type Locator, type Page } from "@playwright/test";
import { acceptAndSetUp, ASSEMBLY_VALUES, expectFixedRoute, openFresh, runToFinish, runUntil, SURVIVAL_VALUES, type StepValues } from "./app";

/**
 * Status and History: what the records show over time, and a run's build sheet. Each list is run
 * one step at a time with typed values; the checks read those values back as typed.
 */

async function addCell(page: Page, serial: string): Promise<void> {
  await page.goto("/#/cells");
  if (await page.getByRole("button", { name: "All cells" }).isVisible()) await page.getByRole("button", { name: "All cells" }).click();
  await page.getByRole("button", { name: "Add a cell" }).click();
  await page.getByRole("textbox", { name: /^Serial/ }).fill(serial);
  await page.getByLabel("Sensor type").fill("Test sensor");
  await page.getByLabel("Do not use after (label)").fill("2028-06");
  await page.getByRole("button", { name: "Save the cell" }).click();
  await expect(page.getByRole("button", { name: "All cells" })).toBeVisible();
}

async function openCell(page: Page, serial: string): Promise<void> {
  await page.goto("/#/cells");
  if (await page.getByRole("button", { name: "All cells" }).isVisible()) await page.getByRole("button", { name: "All cells" }).click();
  await page.getByRole("button", { name: new RegExp(`^Serial ${serial} `) }).click();
}

async function install(page: Page, serial: string, position: string): Promise<void> {
  await openCell(page, serial);
  await page.getByRole("button", { name: `Install at position ${position}`, exact: true }).click();
  const confirm = page.getByRole("dialog", { name: `Install at position ${position}?` });
  if (await confirm.isVisible()) await confirm.getByRole("button", { name: `Install at position ${position}` }).click();
  await expect(page.locator(".bf-cell-page__status")).toContainText(`In service at position ${position}`);
}

async function survival(page: Page, values: StepValues = SURVIVAL_VALUES): Promise<void> {
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Survival", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Run" })).toBeVisible();
  await runToFinish(page, values);
  await page.getByRole("button", { name: "Finish Survival" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Survival finished" })).toBeVisible();
}

/** A chart's table view on Status. */
async function chartTable(page: Page, title: string): Promise<Locator> {
  const chart = page.locator("figure.bf-chart").filter({ has: page.getByRole("heading", { name: title, exact: true }) }).first();
  await chart.getByRole("group", { name: `${title}: view` }).getByRole("button", { name: "Table" }).click();
  return chart.getByRole("region", { name: `${title}, as a table` });
}

async function columnHeaders(table: Locator): Promise<string[]> {
  return (await table.locator("thead th").allTextContents()).map((text) => text.trim());
}

const MOVED: StepValues = {
  "#4": { "internal-volts": "6.10", "external-volts": "9.10", "cell-1-mv": "12.0", "cell-2-mv": "12.30", "cell-3c-mv": "12.2" },
  "#5": { "cell-1-mv": "56.0", "cell-2-mv": "57.10", "cell-3c-mv": "56.9" },
};

test("charts a cell's air, oxygen, and ratio across two runs as typed, and keeps its line after it moves", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "M-1");
  await install(page, "M-1", "1");
  await survival(page);
  await install(page, "M-1", "2");
  await survival(page, MOVED);
  await page.goto("/#/status");
  const air = await chartTable(page, "Air readings");
  const headers = await columnHeaders(air);
  // One line for the cell, whichever position it sat in.
  expect(headers.filter((text) => text.includes("M-1"))).toHaveLength(1);
  await expect(air).toContainText("12.0\u00a0mV");
  await expect(air).toContainText("12.30\u00a0mV");
  const oxygen = await chartTable(page, "Oxygen readings");
  await expect(oxygen).toContainText("56.0\u00a0mV");
  await expect(oxygen).toContainText("57.10\u00a0mV");
  const ratio = await chartTable(page, "Oxygen-to-air ratio");
  await expect(ratio).toContainText((56.0 / 12.0).toFixed(2));
  await expect(ratio).toContainText((57.1 / 12.3).toFixed(2));
  // The position facts show the latest readings as typed.
  await expect(page.locator(".bf-status__position").nth(1)).toContainText("M-1");
  await expect(page.locator(".bf-status__position").nth(1)).toContainText("12.30\u00a0mV");
  // Any cell opens to its full history as a chart and a table.
  await page.getByRole("button", { name: /^Serial M-1 / }).click();
  await expect(page.getByRole("button", { name: "All cells" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Air readings", exact: true })).toBeVisible();
  expectFixedRoute(page);
});

test("with no cells, one line per position; a deleted cell's readings stay on Status by position", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await survival(page);
  await page.goto("/#/status");
  await expect(page.getByText("No cells are registered. The charts follow each position.")).toBeVisible();
  let air = await chartTable(page, "Air readings");
  expect((await columnHeaders(air)).filter((text) => /Position/.test(text))).toEqual(["Position 1", "Position 2", "Position 3C"]);

  await addCell(page, "D-1");
  await install(page, "D-1", "1");
  await survival(page, { ...SURVIVAL_VALUES, "#4": { ...SURVIVAL_VALUES["#4"], "cell-1-mv": "12.55" } });
  await openCell(page, "D-1");
  await page.getByRole("button", { name: "Delete the cell" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete the cell" }).click();
  await expect(page.getByRole("button", { name: "Add a cell" })).toBeVisible();
  // The list shows at once; the cell leaves it, and Status, once the delete has read everything again.
  await expect(page.getByRole("button", { name: /^Serial D-1 / })).toHaveCount(0);

  await page.goto("/#/status");
  air = await chartTable(page, "Air readings");
  const headers = await columnHeaders(air);
  expect(headers.some((text) => text.includes("D-1"))).toBe(false);
  expect(headers).toContain("Position 1");
  await expect(air).toContainText("12.55\u00a0mV");
});

test("the range control changes what the charts and tables hold", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await survival(page);
  await page.clock.fastForward(40 * 24 * 60 * 60 * 1000);
  await survival(page, { ...SURVIVAL_VALUES, "#4": { ...SURVIVAL_VALUES["#4"], "cell-1-mv": "13.05" } });
  await page.goto("/#/status");
  const range = page.getByRole("group", { name: "Showing" });
  await range.getByText("30 days").click();
  let air = await chartTable(page, "Air readings");
  await expect(air).toContainText("13.05\u00a0mV");
  await expect(air).not.toContainText("12.0\u00a0mV");
  await range.getByText("All", { exact: true }).click();
  air = await chartTable(page, "Air readings");
  await expect(air).toContainText("13.05\u00a0mV");
  await expect(air).toContainText("12.0\u00a0mV");
});

const LOW_3C: StepValues = {
  "#4": { "internal-volts": "6.10", "external-volts": "9.10", "cell-1-mv": "12.30", "cell-2-mv": "11.90", "cell-3c-mv": "12.2" },
  "#5": { "cell-1-mv": "56.0", "cell-2-mv": "55.80", "cell-3c-mv": "53.5" },
};

test("History lists runs newest first with counts, and a build sheet shows each value as typed", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await survival(page);
  await survival(page, LOW_3C);
  await page.goto("/#/history");
  const runs = page.locator(".bf-history__run");
  await expect(runs).toHaveCount(2);
  // Newest first: the second run carries the cell flag.
  await expect(runs.nth(0)).toContainText(/Flags [1-9]/);
  await expect(runs.nth(1)).toContainText("Flags 0");
  await expect(runs.nth(0)).toContainText("Skipped 0");
  await runs.nth(0).click();
  await expect(page.getByText("This sheet records what the diver entered in Barefoot Choptima, an unofficial app.")).toBeVisible();
  const shown = (await page.locator(".bf-sheet .bf-record__value").allTextContents()).sort();
  const typed = [...Object.values(LOW_3C["#4"] ?? {}).map((value) => value), ...Object.values(LOW_3C["#5"] ?? {})];
  const units: Record<string, string> = { "6.10": "V", "9.10": "V" };
  expect(shown).toEqual(typed.map((value) => `${value}\u00a0${units[value] ?? "mV"}`).sort());
  expectFixedRoute(page);
});

test("the build sheet prints with no navigation, no buttons, and no dark surfaces", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await survival(page);
  await page.goto("/#/history");
  await page.locator(".bf-history__run").first().click();
  await expect(page.locator(".bf-sheet")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  const report = await page.evaluate(() => {
    const visible = (element: Element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
    const shown = (selector: string) => [...document.querySelectorAll(selector)].filter(visible).length;
    const dark: string[] = [];
    for (const element of [document.documentElement, document.body, ...document.querySelectorAll("body *")]) {
      if (!visible(element)) continue;
      const match = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(getComputedStyle(element).backgroundColor);
      if (match === null) continue;
      const [r, g, b] = [match[1], match[2], match[3]].map((value) => Number(value) / 255);
      const alpha = match[4] === undefined ? 1 : Number(match[4]);
      if (alpha === 0) continue;
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (luminance < 0.5) dark.push(`${element.tagName}.${element.className}`);
    }
    return { nav: shown("nav"), buttons: shown("button"), dark };
  });
  expect(report.nav).toBe(0);
  expect(report.buttons).toBe(0);
  expect(report.dark).toEqual([]);
});

test("deletes a run from History after a confirmation with no gold button, and it is gone everywhere after a reload", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await survival(page);
  await page.goto("/#/today");
  // A Survival counts as a build, so Today names it until the run is deleted.
  await expect(page.getByText("No build is recorded on this device.")).toHaveCount(0);
  await page.goto("/#/history");
  await page.locator(".bf-history__run").first().click();
  await page.getByRole("button", { name: "Delete the run" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete this run?" });
  await expect(confirm.locator(".bf-button--primary")).toHaveCount(0);
  await expect(confirm.locator("[data-dialog-cancel]")).toBeFocused();
  await confirm.getByRole("button", { name: "Delete the run" }).click();
  // History lists no run once the delete is written; a reload before that would abort it.
  await expect(page.getByText("No runs yet")).toBeVisible();
  await page.reload();
  await page.goto("/#/history");
  await expect(page.getByText("No runs yet")).toBeVisible();
  await page.goto("/#/status");
  await expect(page.locator(".bf-status")).not.toContainText("12.0\u00a0mV");
  await expect(page.getByText("Cell readings appear here once Assembly or Survival records them.").first()).toBeVisible();
  await page.goto("/#/today");
  // Today reads from the runs that remain: none.
  await expect(page.getByText("No build is recorded on this device.").first()).toBeVisible();
});

test("no built screen holds a verdict word", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "V-1");
  await install(page, "V-1", "1");
  await survival(page);
  const allowed = "It never says a unit is safe to dive.";
  const verdicts = /\b(safe|ready|pass(ed)?|good|all clear|ok to dive|cleared to dive)\b/i;
  const screens: [string, () => Promise<void>][] = [
    ["summary", async () => undefined],
    ["today", async () => { await page.goto("/#/today"); }],
    ["cells", async () => { await page.goto("/#/cells"); if (await page.getByRole("button", { name: "All cells" }).isVisible()) await page.getByRole("button", { name: "All cells" }).click(); }],
    ["cell page", async () => { await openCell(page, "V-1"); }],
    ["status", async () => { await page.goto("/#/status"); }],
    ["history", async () => { await page.goto("/#/history"); }],
    ["build sheet", async () => { await page.goto("/#/history"); await page.locator(".bf-history__run").first().click(); }],
    ["settings", async () => { await page.goto("/#/settings"); }],
  ];
  for (const [name, open] of screens) {
    await open();
    await page.waitForTimeout(100);
    const text = (await page.locator("body").innerText()).replaceAll(allowed, "");
    expect(verdicts.exec(text)?.[0], name).toBeUndefined();
  }
});

/** Cell 3C rises about 4% less than cells 1 and 2: outside the 3% between-cell threshold, inside the 5% band. */
const BETWEEN_ONLY: StepValues = {
  "#4": { "internal-volts": "6.10", "external-volts": "9.10", "cell-1-mv": "12.0", "cell-2-mv": "12.0", "cell-3c-mv": "12.0" },
  "#5": { "cell-1-mv": "57.3", "cell-2-mv": "57.3", "cell-3c-mv": "55.0" },
};

test("a ratio point flagged only by the between-cell check, inside the band, carries the cell flag's words, not out of range", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await survival(page, BETWEEN_ONLY);
  // The run's own check raised one flag: the between-cell one.
  const check = page.locator("section", { has: page.locator("#summary-cells") });
  await expect(check).toContainText(/Possible/);
  await page.goto("/#/status");
  const ratio = await chartTable(page, "Oxygen-to-air ratio");
  await expect(ratio).toContainText((55.0 / 12.0).toFixed(2));
  await expect(ratio).toContainText(/Possible/);
  await expect(ratio).not.toContainText("Out of range");
  // The chart's readout uses the same words.
  const chart = page.locator("figure.bf-chart").filter({ has: page.getByRole("heading", { name: "Oxygen-to-air ratio", exact: true }) });
  await chart.getByRole("button", { name: "Chart" }).click();
  await expect(chart.locator(".bf-chart__readout")).not.toContainText("Out of range");
  // The legend names the marker with one neutral label; the precise words stay with each point.
  await expect(chart.locator(".bf-chart__legend")).toContainText("Flagged reading");
  await expect(chart.locator(".bf-chart__legend")).not.toContainText("Outside expected range");
});

test("time in service reads in days, and the build sheet carries the unofficial notice and the full delete wording", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "T-1");
  await install(page, "T-1", "1");
  await survival(page);
  await page.goto("/#/status");
  await expect(page.locator(".bf-status__position").first()).toContainText("Less than a day");
  await page.clock.fastForward(3 * 24 * 60 * 60 * 1000);
  await page.goto("/#/status");
  await expect(page.locator(".bf-status__position").first()).toContainText("3 days");
  await page.goto("/#/history");
  await page.locator(".bf-history__run").first().click();
  await expect(page.locator(".bf-sheet__header")).toContainText("Not affiliated with or endorsed by Dive Rite");
  // Survival's fields are all added: each step with values says so once, and no value carries its own mark.
  await expect(page.locator(".bf-sheet .bf-fields-note")).toHaveCount(2);
  await expect(page.locator(".bf-sheet .bf-field-mark")).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".bf-sheet__header .bf-notice")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "Delete the run" }).click();
  await expect(page.getByRole("dialog", { name: "Delete this run?" })).toContainText("Status, History, Today, and each cell's page stop showing this run.");
});

test("a run keeps the details recorded with it: a later change in Settings does not rewrite its build sheet", async ({ page }) => {
  test.setTimeout(180_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/settings");
  const people = page.getByRole("region", { name: "Diver and unit" });
  await people.getByLabel("Diver name").fill("Ana Diver");
  await people.getByLabel("Unit serial").fill("CM-0042");
  await people.getByRole("button", { name: "Save" }).click();
  await expect(people.getByText("Saved.")).toBeVisible();

  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Assembly", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Run" })).toBeVisible();
  await page.getByRole("button", { name: "All steps" }).click();
  const details = page.locator("details.bf-run-details");
  await details.locator("summary").click();
  // Prefilled from Settings when the run started.
  await expect(details.getByRole("textbox", { name: "Diver" })).toHaveValue("Ana Diver");
  await expect(details.getByRole("textbox", { name: "Unit serial" })).toHaveValue("CM-0042");
  await details.getByRole("textbox", { name: "Location" }).fill("Ginnie Springs, Devil's Eye");
  await details.getByRole("textbox", { name: "Buddy" }).fill("  Sam  R.");
  await page.clock.runFor(1_000);
  await page.getByRole("button", { name: "Back to the step" }).click();
  await runToFinish(page);
  await page.getByRole("button", { name: "Finish Assembly" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Assembly finished" })).toBeVisible();
  const header = page.locator(".bf-summary__header");
  await expect(header).toContainText("Ginnie Springs, Devil's Eye");
  // Once the run is completed its details are read only: no field to type into.
  await expect(page.getByRole("textbox", { name: "Location" })).toHaveCount(0);

  await page.goto("/#/settings");
  await people.getByLabel("Unit serial").fill("CM-9999");
  await people.getByRole("button", { name: "Save" }).click();
  await expect(people.getByText("Saved.")).toBeVisible();

  await page.goto("/#/history");
  const row = page.locator(".bf-history__run").first();
  await expect(row.locator(".bf-history__details")).toContainText("CM-0042");
  await row.click();
  const facts = page.locator(".bf-sheet__facts");
  await expect(facts.locator("div", { has: page.locator("dt", { hasText: /^Unit serial$/ }) }).locator("dd")).toHaveText("CM-0042");
  await expect(facts).not.toContainText("CM-9999");
  await expect(facts.locator("div", { has: page.locator("dt", { hasText: /^Diver$/ }) }).locator("dd")).toHaveText("Ana Diver");
  // Exactly as typed, inner and outer spaces included.
  expect(await facts.locator("div", { has: page.locator("dt", { hasText: /^Location$/ }) }).locator("dd").textContent()).toBe("Ginnie Springs, Devil's Eye");
  expect(await facts.locator("div", { has: page.locator("dt", { hasText: /^Buddy$/ }) }).locator("dd").textContent()).toBe("  Sam  R.");
  // Names and places are set as text; the unit serial, an identifier, in the reading font.
  const font = (label: RegExp) => facts.locator("div", { has: page.locator("dt", { hasText: label }) }).locator(".bf-facts__value").evaluate((element) => getComputedStyle(element).fontFamily);
  expect(await font(/^Location$/)).toContain("Plex Sans");
  expect(await font(/^Buddy$/)).toContain("Plex Sans");
  expect(await font(/^Diver$/)).toContain("Plex Sans");
  expect(await font(/^Unit serial$/)).toContain("Plex Mono");
});

test("the unit report lists each cell with its dates, latest reading as typed, and history, and the recent builds", async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "R-1");
  await install(page, "R-1", "1");
  await survival(page);
  await page.goto("/#/history");
  await page.getByRole("button", { name: "Unit report" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Your unit" })).toBeVisible();
  await expect(page.locator(".bf-sheet__record-line")).toContainText("states nothing about whether the unit is fit to dive");
  const cells = page.getByRole("region", { name: "Cells" });
  const cell = cells.locator(".bf-report__cell").filter({ hasText: "R-1" });
  await expect(cell).toContainText("In service at position 1");
  await expect(cell).toContainText("Test sensor");
  await expect(cell).toContainText("Jun 2028");
  await expect(cell).toContainText(`${SURVIVAL_VALUES["#4"]?.["cell-1-mv"] ?? ""}\u00a0mV`);
  await expect(cell).toContainText("Installed at position 1");
  const builds = page.getByRole("region", { name: "Recent builds" });
  await expect(builds.locator("tbody tr")).toHaveCount(1);
  await expect(builds).toContainText("Survival");
  // The latest check carries the engine's whole result, notes included, and says which run it came from.
  const latest = page.getByRole("region", { name: "Latest cell check" });
  await expect(latest).toContainText("From Survival");
  await expect(latest.locator(".bf-callout")).not.toHaveCount(0);
  await expect(cell).toContainText("Checked in the run finished");
  await expect(cell.locator(".bf-callout")).not.toHaveCount(0);
  // This cell's latest check is the one shown in full above, so it is not repeated under the cell.
  await expect(cell.locator(".bf-report__cell-check")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  // Nothing on the report is green: no cell result or summary is.
  await expect(page.locator(".bf-report [data-tone='confirmed']")).toHaveCount(0);
  await page.getByRole("button", { name: "All runs" }).click();
  await expect(page.getByRole("button", { name: "Unit report" })).toBeVisible();
  expectFixedRoute(page);
});

/** An Assembly whose check used 70% oxygen: oxygen readings about 0.7 of a pure oxygen reading. */
const SEVENTY: StepValues = {
  ...ASSEMBLY_VALUES,
  "3": { "oxygen-o2": "70", "diluent-o2": "21" },
  "15": { "cell-1-mv": "39.5", "cell-2-mv": "38.6", "cell-3c-mv": "40.6" },
};

test("a run on 70% oxygen sits below the ratio band drawn for 100% oxygen, with the wording modules' captions", async ({ page }) => {
  test.setTimeout(90_000);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await addCell(page, "S-70");
  await install(page, "S-70", "1");
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Assembly", exact: true }).click();
  await runUntil(page, "16", SEVENTY);
  await page.goto("/#/status");
  const chart = page.locator("figure.bf-chart").filter({ has: page.getByRole("heading", { name: "Oxygen-to-air ratio", exact: true }) }).first();
  // The band and the reference line are for 100% oxygen, whatever oxygen the latest run used.
  await expect(chart.locator(".bf-chart__legend")).toContainText(`Expected ratio ${(1 / 0.2095).toFixed(2)} for 100% oxygen`);
  const notes = page.locator(".bf-cell-charts__chart").filter({ has: chart });
  await expect(notes).toContainText("The reference line and band are drawn for 100% oxygen: expected ratio 4.77, plus or minus 5%. A run on weaker oxygen is expected lower");
  // The 70% point is below the band, is not flagged by its own check, and carries its caption.
  const ratio = await chartTable(page, "Oxygen-to-air ratio");
  await expect(ratio).toContainText((39.5 / 12.1).toFixed(2));
  await expect(ratio).toContainText("This run's check used 70% oxygen from its recorded analysis.");
  await expect(ratio).not.toContainText(/Possible|Out of range/);
  // The cell's page states the reach of that run's check, rounded down to 0.7 bar.
  await openCell(page, "S-70");
  await expect(page.getByRole("region", { name: "Readings" }).locator("tbody tr").first().locator(".bf-badge")).toHaveText("No flag for Cell 1 up to 0.7 bar");
  await expect(page.getByRole("region", { name: "Latest cell check" })).toContainText("The check used 70% oxygen (below 95%), so its nominal sea-level figure is shown rounded down to 0.7 bar.");
});
