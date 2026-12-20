import { expect, test, type Locator, type Page } from "@playwright/test";
import { acceptAndSetUp, expectFixedRoute, openFresh, runToFinish, SURVIVAL_VALUES, type StepValues } from "./app";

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
