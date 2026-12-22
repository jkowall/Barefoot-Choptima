/** Browser tests for the web-only v1.1 items: the Preflight tag and the links to the other Barefoot apps. */
import { expect, test } from "@playwright/test";
import { acceptAndSetUp, openFresh, openSetting, openStatusView } from "./app";

test("a Preflight tag opens Today with a prompt that starts nothing until the diver taps", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-19T08:00:00-05:00") });
  await page.goto("/#/preflight");
  // First run cannot be bypassed: the tag's address shows first run, then the prompt after it.
  await acceptAndSetUp(page, "Second generation");
  const prompt = page.getByRole("region", { name: "Opened from your Preflight tag" });
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText("Nothing has started");
  await expect(page).toHaveURL(/#\/today$/);
  await expect(page.getByRole("region", { name: "In progress" })).toHaveCount(0);
  await prompt.getByRole("button", { name: "Start Preflight" }).click();
  // No build on this device: the stale-build acknowledgement still comes first.
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").locator("[data-dialog-cancel]").click();
  await expect(prompt).toHaveCount(0);
  await expect(page.getByRole("region", { name: "In progress" })).toHaveCount(0);
});

test("closing the tag prompt leaves Today as it was, and Back does not reopen it", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "First generation");
  await page.goto("/#/status");
  await expect(page).toHaveURL(/#\/status$/);
  await page.goto("/#/preflight");
  const prompt = page.getByRole("region", { name: "Opened from your Preflight tag" });
  await expect(prompt).toBeVisible();
  await prompt.getByRole("button", { name: "Not now" }).click();
  await expect(prompt).toHaveCount(0);
  await expect(page).toHaveURL(/#\/today$/);
  // The tag's address was replaced, not added to history: Back returns to Status, with no prompt.
  await page.goBack();
  await expect(page).toHaveURL(/#\/status$/);
  await expect(prompt).toHaveCount(0);
});

test("Settings shows the tag's address and its QR code, and links to the other Barefoot apps", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openSetting(page, "Preflight tag");
  const tag = page.getByRole("region", { name: "Preflight tag" });
  await expect(tag.getByRole("img", { name: "QR code that opens Preflight in this app" })).toBeVisible();
  await expect(tag).toContainText(/http:\/\/[^ ]+\/#\/preflight/);
  await expect(tag.getByRole("button", { name: "Print the tag" })).toBeVisible();
  await openSetting(page, "About");
  const siblings = page.getByRole("region", { name: "Other Barefoot apps" });
  await expect(siblings.getByRole("link", { name: /Barefoot Blender/ })).toHaveAttribute("href", "https://trimix-blender.com/");
  await expect(siblings.getByRole("link", { name: /Barefoot Planner/ })).toHaveAttribute("href", "https://planner.barefootdive.app/");
});

/** A Shearwater-style export: a preamble, then a header and one sample every 10 seconds for 10 minutes. */
function diveCsv(third: (seconds: number) => string): string {
  const rows = ["Dive Number,Product", "7,Petrel 3", "Time (sec),Depth,Sensor 1 PPO2 (bar),Sensor 2 PPO2 (bar),Sensor 3 PPO2 (bar)"];
  for (let t = 0; t <= 600; t += 10) rows.push(`${String(t)},12.0,1.20,1.21,${third(t)}`);
  return rows.join("\n");
}

test("a dive log is compared on the device, a stretch apart is flagged as possible with its threshold, and nothing is saved", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openStatusView(page, "Compare cells from a dive log");
  const panel = page.getByRole("region", { name: "Compare cells from a dive log" });
  await panel.locator('input[type="file"]').setInputFiles({ name: "dive-7.csv", mimeType: "text/csv", buffer: Buffer.from(diveCsv((t) => (t >= 240 && t <= 330 ? "0.85" : "1.19"))) });
  await expect(panel).toContainText("dive-7.csv");
  await expect(panel.getByRole("img", { name: /Line chart of 3 cells/ })).toBeVisible();
  // At the default of ten minutes, the 90-second stretch is not flagged.
  await expect(panel.getByLabel(/PPO2 apart by more than/)).toHaveValue("20");
  await expect(panel.getByLabel(/For at least/)).toHaveValue("600");
  await expect(panel).toContainText("No cell apart by more than 20% of the middle reading for 600 seconds or longer");
  await panel.getByLabel(/For at least/).fill("30");
  await expect(panel).toContainText("1 possible divergence flagged");
  await expect(panel).toContainText("Possible divergence: cell 3 in the log");
  await expect(panel).toContainText("From 4:00 to 5:30 into the dive");
  await expect(panel).toContainText("Threshold: a difference of more than 20% of the middle reading for 30 seconds or longer.");
  await expect(panel).toContainText("Replace a suspect cell before diving.");
  await expect(panel).toContainText("nothing from it was saved");
  // The chart's readings are also a table, with each reading inside the flagged stretch marked.
  await panel.getByText("Readings as a table", { exact: true }).click();
  const table = panel.getByRole("table");
  await expect(table.getByRole("row", { name: /^4:30/ })).toContainText("0.85 bar");
  await expect(table.getByRole("row", { name: /^4:30/ })).toContainText("Possible divergence");
  await expect(table.getByRole("row", { name: /^2:00/ })).not.toContainText("Possible divergence");
  // A longer minimum time drops the 90-second stretch.
  await panel.getByLabel(/For at least/).fill("120");
  await expect(panel).toContainText("No cell apart by more than 20% of the middle reading for 120 seconds or longer");
  // A threshold out of bounds stops the comparison; it never falls back to a default.
  await panel.getByLabel(/For at least/).fill("3601");
  await expect(panel).toContainText("Nothing is compared until both thresholds are inside their bounds");
  await expect(panel).not.toContainText("possible divergence");
  // So does a percentage that is not a whole number.
  await panel.getByLabel(/For at least/).fill("30");
  await panel.getByLabel(/PPO2 apart by more than/).fill("20.5");
  await expect(panel).toContainText("Nothing is compared until both thresholds are inside their bounds");
  // The 90-second stretch is 0.35 bar from a middle reading of 1.20, or 29.2%: flagged at 29%, not at 30%.
  await panel.getByLabel(/PPO2 apart by more than/).fill("29");
  await expect(panel).toContainText("from the middle reading by up to 29.2% (0.35 bar)");
  await panel.getByLabel(/PPO2 apart by more than/).fill("30");
  await expect(panel).toContainText("No cell apart by more than 30% of the middle reading for 30 seconds or longer");
  await panel.getByLabel(/For at least/).fill("120");
  // Changing a cell column asks for the unit again: the new column may hold something else.
  await panel.getByText("Columns", { exact: true }).click();
  await panel.getByLabel("Cell 3 column").selectOption({ index: 0 });
  await panel.getByLabel("Cell 3 column").selectOption("Sensor 3 PPO2 (bar)");
  await expect(panel).toContainText("Nothing is compared until you do");
  await expect(panel.getByRole("img", { name: /Line chart/ })).toHaveCount(0);
  // Another file starts from the default thresholds, and a header that names no unit asks for one.
  await panel.locator('input[type="file"]').setInputFiles({ name: "dive-8.csv", mimeType: "text/csv", buffer: Buffer.from(diveCsv(() => "1.19").replaceAll(" (bar)", "")) });
  await expect(panel).toContainText("dive-8.csv");
  await expect(panel.getByLabel(/PPO2 apart by more than/)).toHaveValue("20");
  await expect(panel.getByLabel(/For at least/)).toHaveValue("600");
  await expect(panel).toContainText("Nothing is compared until you do");
  await panel.getByLabel("Cell readings are").selectOption("ppo2");
  await expect(panel.getByRole("img", { name: /Line chart of 3 cells/ })).toBeVisible();
  // Nothing on the device holds the file: a reload shows the panel empty.
  await page.reload();
  await openStatusView(page, "Compare cells from a dive log");
  await expect(page.getByRole("region", { name: "Compare cells from a dive log" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Compare cells from a dive log" })).not.toContainText("dive-8.csv");
});

test("a log without recognized columns asks for them, and a millivolt log is charted but not compared", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openStatusView(page, "Compare cells from a dive log");
  const panel = page.getByRole("region", { name: "Compare cells from a dive log" });
  // A quoted value that never closes would swallow the rows after it: the file is refused.
  await panel.locator('input[type="file"]').setInputFiles({ name: "broken.csv", mimeType: "text/csv", buffer: Buffer.from('Time (sec),Sensor 1 PPO2,Sensor 2 PPO2,Note\n0,1.2,1.2,"open\n10,1.2,1.2,') });
  await expect(panel).toContainText("a quoted value that is never closed");
  await expect(panel.getByRole("img", { name: /Line chart/ })).toHaveCount(0);
  const rows = ["t,a,b,c"];
  for (let t = 0; t <= 120; t += 10) rows.push(`${String(t)},10.1,9.8,11.2`);
  await panel.locator('input[type="file"]').setInputFiles({ name: "odd.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await expect(panel).toContainText("No time column and cell columns were recognized");
  await panel.getByLabel("Time column").selectOption("t");
  await panel.getByLabel("Cell 1 column").selectOption("a");
  await panel.getByLabel("Cell 2 column").selectOption("b");
  await panel.getByLabel("Cell 3 column").selectOption("c");
  // Nothing is compared until the diver says what the readings are.
  await expect(panel).toContainText("Nothing is compared until you do");
  await expect(panel.getByRole("img", { name: /Line chart/ })).toHaveCount(0);
  await panel.getByLabel("Cell readings are").selectOption("mv");
  // A bare "t" over plain numbers does not say what it counts, so that is asked too.
  await expect(panel).toContainText("Choose what the time column counts in");
  await expect(panel.getByRole("img", { name: /Line chart/ })).toHaveCount(0);
  await panel.getByLabel("Time counts in").selectOption("seconds");
  await expect(panel.getByRole("img", { name: /Line chart of 3 cells/ })).toBeVisible();
  await expect(panel).toContainText("Not compared");
  await expect(panel).toContainText("millivolts scale differently");
  // A threshold out of bounds never hides a millivolt log, which is not compared anyway.
  await panel.getByLabel(/For at least/).fill("3601");
  await expect(panel.getByRole("img", { name: /Line chart of 3 cells/ })).toBeVisible();
  await expect(panel).toContainText("millivolts scale differently");
  await expect(panel).not.toContainText("Nothing is compared until both thresholds");
});

test("a cell column whose header names another unit is never compared as bar, even when the diver confirms bar", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openStatusView(page, "Compare cells from a dive log");
  const panel = page.getByRole("region", { name: "Compare cells from a dive log" });
  const rows = ["Time (sec),Sensor 1 PPO2 (bar),Sensor 2 PPO2 (bar),Sensor 3 PPO2 (kPa)"];
  for (let t = 0; t <= 120; t += 10) rows.push(`${String(t)},1.2,1.2,120`);
  await panel.locator('input[type="file"]').setInputFiles({ name: "kpa.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await expect(panel).toContainText("No time column and cell columns were recognized");
  await panel.getByLabel("Time column").selectOption("Time (sec)");
  await panel.getByLabel("Cell 1 column").selectOption("Sensor 1 PPO2 (bar)");
  await panel.getByLabel("Cell 2 column").selectOption("Sensor 2 PPO2 (bar)");
  await panel.getByLabel("Cell 3 column").selectOption("Sensor 3 PPO2 (kPa)");
  await panel.getByLabel("Cell readings are").selectOption("ppo2");
  await expect(panel).toContainText("The column header for cell 3 names a different unit");
  await expect(panel.getByRole("img", { name: /Line chart/ })).toHaveCount(0);
});

test("a cell the header names but no column is picked for keeps a result with no flag from speaking for every cell", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openStatusView(page, "Compare cells from a dive log");
  const panel = page.getByRole("region", { name: "Compare cells from a dive log" });
  await panel.locator('input[type="file"]').setInputFiles({ name: "dive-9.csv", mimeType: "text/csv", buffer: Buffer.from(diveCsv(() => "1.19")) });
  await expect(panel).toContainText("No cell apart by more than 20% of the middle reading for 600 seconds or longer");
  await panel.getByText("Columns", { exact: true }).click();
  await panel.getByLabel("Cell 3 column").selectOption({ index: 0 });
  await panel.getByLabel("Cell readings are").selectOption("ppo2");
  await expect(panel).toContainText("in the parts of the log that could be compared");
  await expect(panel).toContainText("Cell 3 in the log had a reading in 0 of 61 samples");
});

test("a time column picked by hand takes the unit its header states", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openStatusView(page, "Compare cells from a dive log");
  const panel = page.getByRole("region", { name: "Compare cells from a dive log" });
  const rows = ["Time (min),a,b,c"];
  for (let t = 0; t <= 10; t++) rows.push(`${String(t)},1.20,1.20,1.19`);
  await panel.locator('input[type="file"]').setInputFiles({ name: "minutes.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await panel.getByLabel("Time column").selectOption("Time (min)");
  await expect(panel.getByLabel("Time counts in")).toHaveValue("minutes");
  await expect(panel).not.toContainText("Choose what the time column counts in");
});

test("a reading that stands alone between gaps is drawn as a marker, and the gaps are named", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openStatusView(page, "Compare cells from a dive log");
  const panel = page.getByRole("region", { name: "Compare cells from a dive log" });
  const csv = ["Time (sec),Sensor 1 PPO2 (bar),Sensor 2 PPO2 (bar),Sensor 3 PPO2 (bar)", "0,1.20,1.20,0.80", "600,1.20,1.20,0.80"].join("\n");
  await panel.locator('input[type="file"]').setInputFiles({ name: "sparse.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(panel.locator(".bf-dive__svg .bf-mark")).toHaveCount(6);
  await expect(panel).toContainText("The log has 1 gap");
  await expect(panel).toContainText("No part of the log without a gap lasts 600 seconds");
});
