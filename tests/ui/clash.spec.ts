/**
 * Runs whose records do not fit together (engine rule 5.17), brought in as a diver would bring them:
 * by importing a file. The files hold real lists driven by the engine on two devices that had not
 * received each other's records, or on one device with a record missing.
 */
import { expect, test, type Page } from "@playwright/test";
import { getChecklistText } from "../../src/checklists";
import type { ChecklistKind } from "../../src/checklists/types";
import { nextStep, reopenStep, type RunEvent } from "../../src/engine";
import { driveRun } from "../../src/engine/testing/realRuns";
import { as010, finish, handOf, type Hand } from "../../src/engine/testing/release010";
import { acceptAndSetUp, activeCard, openFresh, openSetting, openStatusView } from "./app";

/** Later than everything the driven runs record. */
const NOW = new Date("2026-01-01T06:30:00-05:00");
const same = (event: RunEvent): RunEvent => event;

function twoDevices(kind: ChecklistKind, seed: number, stopBefore?: string): { readonly held: readonly RunEvent[]; readonly phone: Hand; readonly tablet: Hand } {
  const driven = driveRun({ kind, generation: "gen2", seed, startSeconds: 0, ...(stopBefore === undefined ? { end: "none" as const } : { stopBefore }) });
  return { held: driven.events, phone: handOf(driven, driven.events, "device1", seed + 1, same), tablet: handOf(driven, driven.events, "device2", seed + 2, same) };
}

function doNextStep(hand: Hand): string {
  const next = nextStep(hand.definition, hand.state());
  if (next === undefined) throw new Error("no step left");
  hand.complete(next.stepId);
  return next.stepId;
}

function merged(...logs: readonly (readonly RunEvent[])[]): readonly RunEvent[] {
  return [...new Map(logs.flat().map((event) => [event.id, event])).values()];
}

/** The build one device finished without the calibration the other had done again. */
function clashingBuild(seed: number): readonly RunEvent[] {
  const { phone, tablet } = twoDevices("assembly", seed);
  phone.run((c) => reopenStep(phone.definition, phone.state(), { stepId: "calibrate", reason: "cells moved" }, c));
  while (nextStep(phone.definition, phone.state()) !== undefined) doNextStep(phone);
  tablet.wait(3600);
  finish(tablet);
  return merged(phone.events(), tablet.events());
}

/** A run in progress in which both devices recorded the same next step. */
function clashingRun(kind: ChecklistKind, seed: number, stopBefore: string): { readonly events: readonly RunEvent[]; readonly action: string } {
  const { phone, tablet } = twoDevices(kind, seed, stopBefore);
  const stepId = doNextStep(phone);
  tablet.wait(60);
  doNextStep(tablet);
  const action = getChecklistText(phone.definition.id, "original")?.steps[stepId]?.action;
  if (action === undefined) throw new Error("no action");
  return { events: merged(phone.events(), tablet.events()), action };
}

async function importEvents(page: Page, runEvents: readonly RunEvent[]): Promise<void> {
  const file = { format: "barefoot-choptima-export", version: 2, exportedAt: NOW.toISOString(), sourceDeviceId: "device2", runRecords: [], runEvents, cellRecords: [], cellEvents: [], drafts: [], reminders: [] };
  await openSetting(page, "Export and import");
  const region = page.getByRole("region", { name: "Import" });
  await region.locator('input[type="file"]').setInputFiles({ name: "records.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(region).toContainText("Imported");
}

async function openWith(page: Page, events: readonly RunEvent[]): Promise<void> {
  await openFresh(page, NOW);
  await acceptAndSetUp(page, "Second generation");
  await importEvents(page, events);
}

test("a build finished without the other device's recalibration never leads on to Preflight, and says what clashes", async ({ page }) => {
  await openWith(page, clashingBuild(50));
  await page.goto("/#/today");
  await expect(page.getByText("more than one device recorded it separately")).toBeVisible();
  await expect(page.locator(".bf-suggestion__list")).toHaveText(/Build/);
  await page.goto("/#/history");
  const row = page.getByRole("button", { name: /Build/ }).first();
  await expect(page.getByText("Records clash").first()).toBeVisible();
  // Its counts would be those of the entries that happen to stand.
  await expect(row).toContainText("No counts given");
  await expect(row).not.toContainText("Skipped");
  await row.click();
  const notice = page.locator(".bf-callout", { hasText: "More than one device recorded this run separately" });
  await expect(notice).toContainText(/This entry was made on a device that had not received \d+ earlier entries of this run\./);
  await expect(notice).toContainText("Run finished. Applied to this run");
  const cells = page.locator("section", { has: page.locator("#sheet-cells") });
  await expect(cells).toContainText("No result is given, because there is a problem with this run's records");
  await expect(cells.locator("table")).toHaveCount(0);
});

/** Another tab, whose changes the first one never hears of. */
async function importInAnotherTab(page: Page, events: readonly RunEvent[]): Promise<void> {
  const other = await page.context().newPage();
  await other.clock.install({ time: await page.evaluate(() => Date.now()) });
  await importEvents(other, events);
  await other.close();
}

for (const from of ["Today", "the Preflight tag"]) {
  test(`a Preflight started from ${from} on a build that clashes since is not started, and then asks first`, async ({ page }) => {
    await page.addInitScript(() => { Reflect.deleteProperty(window, "BroadcastChannel"); });
    const { phone, tablet } = twoDevices("assembly", 95);
    phone.run((c) => reopenStep(phone.definition, phone.state(), { stepId: "calibrate", reason: "cells moved" }, c));
    finish(tablet);
    await openWith(page, tablet.events());
    await page.goto(from === "Today" ? "/#/today" : "/#/preflight");
    await expect(page.locator(".bf-suggestion__list")).toHaveText(/Preflight/);
    await importInAnotherTab(page, merged(phone.events(), tablet.events()));
    // This tab still shows the build as finished.
    await expect(page.locator(".bf-suggestion__list")).toHaveText(/Preflight/);
    const start = page.getByRole("button", { name: "Start Preflight" }).first();
    await start.click();
    await expect(page.getByText("so this list was not started")).toBeVisible();
    await expect(page.locator(".bf-suggestion__list")).toHaveText(/Build/);
    await expect(page.getByText("more than one device recorded it separately")).toBeVisible();
    await expect(page.getByRole("region", { name: "In progress" })).toHaveCount(0);
    await page.getByRole("button", { name: "Start Preflight" }).first().click();
    await expect(page.getByRole("dialog")).toContainText("Record the acknowledgement and start");
  });
}

for (const hears of [true, false]) test(`a stale build deleted while its acknowledgement is open is not acknowledged, and nothing starts, in a tab that ${hears ? "has read its records again" : "never hears of it"}`, async ({ page }) => {
  if (!hears) await page.addInitScript(() => { Reflect.deleteProperty(window, "BroadcastChannel"); });
  await openWith(page, driveRun({ kind: "assembly", generation: "gen2", seed: 96, startSeconds: -3 * 86_400 }).events);
  await page.goto("/#/today");
  await page.getByRole("button", { name: "Start Preflight" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Start Preflight with no recent Build or Quick check?" });
  await expect(dialog).toBeVisible();

  const other = await page.context().newPage();
  await other.clock.install({ time: NOW });
  await other.goto("/#/history");
  await other.getByRole("button", { name: /Build/ }).first().click();
  await other.getByRole("button", { name: "Delete the run" }).click();
  await other.getByRole("dialog").getByRole("button", { name: /Delete/ }).click();
  // The dialog closes before the delete is stored; the sheet closes once it is.
  await expect(other.getByRole("button", { name: "Delete the run" })).toHaveCount(0);
  await other.reload();
  await expect(other.getByText("No runs")).toBeVisible();
  await other.close();
  if (hears) await expect(page.getByRole("region", { name: "Last Build or Quick check", includeHidden: true })).toContainText("No Build or Quick check is recorded");

  await dialog.getByRole("button", { name: "Record the acknowledgement and start" }).click();
  await expect(page.getByText("so this list was not started")).toBeVisible();
  await expect(page.getByRole("region", { name: "Last Build or Quick check" }).getByText("No Build or Quick check is recorded")).toBeVisible();
  await expect(page.getByRole("region", { name: "In progress" })).toHaveCount(0);
});

test("a build of the other generation is no last build, and a Preflight after it asks first", async ({ page }) => {
  await openWith(page, driveRun({ kind: "assembly", generation: "gen1", seed: 97, startSeconds: 0 }).events);
  await page.goto("/#/today");
  await expect(page.getByRole("region", { name: "Last Build or Quick check" }).getByText("No Build or Quick check is recorded")).toBeVisible();
  await expect(page.locator(".bf-suggestion__list")).toHaveText(/Build/);
  await page.goto("/#/preflight");
  await page.getByRole("region", { name: "Opened from your Preflight tag" }).getByRole("button", { name: "Start Preflight" }).click();
  await expect(page.getByRole("dialog")).toContainText("Record the acknowledgement and start");
});

test("another unit's later runs neither hide this unit's clash nor take the Preflight tag", async ({ page }) => {
  const other = driveRun({ kind: "preflight", generation: "gen1", seed: 98, startSeconds: 12_300 });
  const ongoing = driveRun({ kind: "preflight", generation: "gen1", seed: 99, startSeconds: 14_000, end: "none" });
  await openWith(page, merged(clashingBuild(51), other.events, ongoing.events));
  await page.goto("/#/today");
  await expect(page.getByText("more than one device recorded it separately")).toBeVisible();
  await expect(page.locator(".bf-suggestion__list")).toHaveText(/Build/);
  await expect(page.getByRole("region", { name: "In progress" })).toContainText("Preflight");
  await page.goto("/#/preflight");
  const prompt = page.getByRole("region", { name: "Opened from your Preflight tag" });
  await expect(prompt.getByRole("button", { name: "Start Preflight" })).toBeVisible();
  await expect(prompt.getByRole("button", { name: "Continue Preflight" })).toHaveCount(0);
  // What the finished list suggests next goes by the same unit.
  await page.goto("/#/today");
  await page.getByRole("region", { name: "In progress" }).getByRole("button", { name: /Continue|Open/ }).click();
  await page.getByRole("button", { name: "Abandon the run" }).click();
  await page.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  await expect(page.locator(".bf-summary__next .bf-suggestion__list")).toHaveText(/Build/);
});

test("a Post Dive that does not count still comes between the build and the next Preflight, and its dive time is said to be missing", async ({ page }) => {
  const assembly = driveRun({ kind: "assembly", generation: "gen2", seed: 61, startSeconds: 0 });
  const driven = driveRun({ kind: "postDive", generation: "gen2", seed: 62, startSeconds: 9_000, end: "none" });
  const [phone, tablet] = [handOf(driven, driven.events, "device1", 63, same), handOf(driven, driven.events, "device2", 64, same)];
  finish(phone);
  finish(tablet);
  await openWith(page, merged(assembly.events, phone.events(), tablet.events()));
  await page.goto("/#/today");
  await expect(page.getByText("more than one device recorded it separately")).toBeVisible();
  await expect(page.locator(".bf-suggestion__list")).toHaveText(/Build/);

  // Long after, when the run is outside the period Status shows.
  await page.clock.setSystemTime(new Date(NOW.getTime() + 91 * 86_400_000));
  await page.goto("/#/status");
  await page.reload();
  await openStatusView(page, "Scrubber");
  const scrubber = page.getByRole("region", { name: "Scrubber" });
  await expect(scrubber).toContainText("Not the full total");
  await expect(scrubber).toContainText("Some dive time since this Build is in a run whose records the app cannot use");
});

test("a run in progress whose records clash offers its record and Abandon, and nothing else", async ({ page }) => {
  const { events, action } = clashingRun("assembly", 60, "cells-in-oxygen");
  await openWith(page, events);
  await page.goto("/#/today");
  const progress = page.getByRole("region", { name: "In progress" });
  await expect(progress).toContainText("so it cannot be finished");
  await expect(progress.getByRole("button", { name: /Continue/ })).toHaveCount(0);
  await progress.getByRole("button", { name: "Open" }).click();

  await expect(page.getByText("This run cannot be finished. Abandon it and start the list again.")).toBeVisible();
  // The other device took the run over, so its return and rechecks are listed too; its completion once.
  const clash = page.locator(".bf-clash > li", { hasText: "Step completed" });
  await expect(clash).toHaveCount(1);
  await expect(clash).toContainText("This entry was made on a device that had not received an earlier entry of this run.");
  await expect(clash.locator(".bf-clash__entry", { hasText: action })).toHaveCount(2);
  await expect(clash).toContainText("Replaced by the entry above");
  await expect(activeCard(page)).toHaveCount(0);
  // Nothing in a run that cannot be finished reads as progress.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByText(/done or skipped/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Complete|Skip|Start the timer|Finish)/ })).toHaveCount(0);

  // Its details take no typing either.
  await page.locator("summary", { hasText: "Run details" }).click();
  await expect(page.getByRole("textbox", { name: "Location" })).toHaveAttribute("readonly", "");

  await page.getByRole("button", { name: "Abandon the run" }).click();
  await page.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Build: records clash" })).toBeVisible();
  await expect(page.locator("section", { has: page.locator("#summary-cells") })).toContainText("No result is given, because there is a problem with this run's records");
  await expect(page.getByText("this list may not hold every value outside its expected range")).toBeVisible();
  await expect(page.getByText("No value outside its expected range was recorded.")).toHaveCount(0);
  await expect(page.locator(".bf-counts")).toHaveCount(0);
  await page.goto("/#/today");
  await expect(page.getByRole("region", { name: "In progress" })).toHaveCount(0);
});

test("a run taken over from another device asks for a return and a recheck first, and says the gap is not known", async ({ page }) => {
  const driven = driveRun({ kind: "assembly", generation: "gen2", seed: 90, startSeconds: 0, stopBefore: "oxygen-on" });
  await openWith(page, driven.events);
  await page.goto("/#/today");
  const progress = page.getByRole("region", { name: "In progress" });
  await expect(progress).toContainText("Not known");
  await progress.getByRole("button", { name: /Continue/ }).click();
  await expect(page.getByRole("heading", { name: "How long this run sat is not known" })).toBeVisible();
  await expect(page.getByText("Its last entry was made on another device")).toBeVisible();
  await expect(activeCard(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Record the return" }).click();
  await expect(page.getByRole("heading", { name: "Recheck before you continue" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reopen step 25 to run it again" })).toBeVisible();
  // The return is this device's own entry: a reload goes back to the recheck, not to the hold.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Recheck before you continue" })).toBeVisible();
  await expect(page.getByText("Records clash")).toHaveCount(0);
});

test("a finished build with one step's record missing reads as incomplete, and the whole file puts it right", async ({ page }) => {
  const whole = driveRun({ kind: "assembly", generation: "gen2", seed: 70, startSeconds: 0 }).events;
  await openWith(page, whole.filter((event) => event.type !== "step.completed" || event.stepId !== "cells-in-oxygen"));
  await page.goto("/#/today");
  await expect(page.getByText("some of its records are missing or damaged on this device")).toBeVisible();
  await expect(page.locator(".bf-suggestion__list")).toHaveText(/Build/);
  await importEvents(page, whole);
  await page.goto("/#/today");
  await expect(page.getByText("some of its records are missing or damaged on this device")).toHaveCount(0);
  await expect(page.locator(".bf-suggestion__list")).toHaveText(/Preflight/);
});

test("the Preflight tag offers a new Preflight when the one in progress cannot be finished", async ({ page }) => {
  const driven = driveRun({ kind: "preflight", generation: "gen2", seed: 80, startSeconds: 0 });
  const second = driven.definition.sections.flatMap((section) => section.steps)[1];
  if (second === undefined) throw new Error("no second step");
  await openWith(page, clashingRun("preflight", 80, second.id).events);
  await page.goto("/#/preflight");
  const prompt = page.getByRole("region", { name: "Opened from your Preflight tag" });
  await expect(prompt).toContainText("There is a problem with the records of the Preflight in progress");
  await expect(prompt.getByRole("button", { name: "Continue Preflight" })).toHaveCount(0);
  await expect(prompt.getByRole("button", { name: "Start Preflight" })).toBeVisible();
});

/** The run as a build whose list had other versions recorded it. */
function onListVersion(events: readonly RunEvent[], structureVersion: number): readonly RunEvent[] {
  return events.map((event) => (event.type === "run.started" ? { ...event, content: { ...event.content, structureVersion } } : event));
}

test("a run from an older version of the app can be abandoned from its own screen, and its records stay", async ({ page }) => {
  // Before 0.1.0, no entry said what came before it.
  const old = onListVersion(driveRun({ kind: "assembly", generation: "gen2", seed: 101, startSeconds: 0, stopBefore: "oxygen-on" }).events.map(as010), 3);
  await openWith(page, old);

  // The runner never comes to it by itself.
  await page.goto("/#/run");
  await expect(page.getByText("No run is open")).toBeVisible();

  // Status says what is missing and opens the run.
  await page.goto("/#/status");
  await expect(page.getByText("1 run is left out here")).toBeVisible();
  await page.getByRole("button", { name: /^Open Build, / }).click();
  await expect(page.getByRole("heading", { name: "Build", exact: true })).toBeVisible();
  await expect(page.getByText("This run is from an older version of the app")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Delete the run" })).toBeVisible();

  await page.goto("/#/today");
  const progress = page.getByRole("region", { name: "In progress" });
  await expect(progress).toContainText("It is from an older version of the app, so it cannot be finished.");
  await expect(progress.getByRole("button", { name: /Continue/ })).toHaveCount(0);
  await progress.getByRole("button", { name: "Open" }).click();
  await expect(page.getByText("This run is from an older version of the app")).toHaveCount(1);
  await page.getByRole("button", { name: "Abandon the run" }).click();
  await page.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await expect(page.getByRole("region", { name: "In progress" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await expect(page.getByRole("region", { name: "In progress" })).toHaveCount(0);
  await page.goto("/#/history");
  await page.getByRole("button", { name: /Build/ }).first().click();
  await expect(page.locator(".bf-sheet__facts")).toContainText("Records not checked");
});

test("a run from a newer version of the app says to update, and is not offered an end", async ({ page }) => {
  await openWith(page, onListVersion(driveRun({ kind: "assembly", generation: "gen2", seed: 102, startSeconds: 0, stopBefore: "oxygen-on" }).events, 99));
  await page.goto("/#/today");
  await page.getByRole("region", { name: "In progress" }).getByRole("button", { name: "Open" }).click();
  await expect(page.getByText("This run is from a newer version of the app")).toBeVisible();
  await expect(page.getByRole("button", { name: "Abandon the run" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open it in History" })).toBeVisible();
});

/** A Survival stopped at its oxygen step. */
function survivalAtOxygen(seed: number): readonly RunEvent[] {
  return driveRun({ kind: "survival", generation: "gen2", seed, startSeconds: 0, stopBefore: "oxygen-flush-and-calibration" }).events;
}

/** An imported run counts as having sat, so its return is recorded and its two marked checks confirmed. */
async function continueToOxygen(page: Page): Promise<void> {
  await page.goto("/#/run");
  await page.getByRole("button", { name: "Record the return" }).click();
  const heading = page.getByRole("heading", { name: "Recheck before you continue" });
  for (let left = 2; left > 0; left -= 1) {
    await expect(heading).toBeVisible();
    await page.getByRole("button", { name: /^Confirm .* again$/ }).first().click();
  }
  await expect(heading).toHaveCount(0);
}

test("a Survival started on version 0.1.0's list keeps the slow-to-respond boxes that list had", async ({ page }) => {
  await openWith(page, survivalAtOxygen(103).map((event) => (event.type === "run.started" ? { ...event, content: { ...event.content, structureVersion: 4, textVersion: 4 } } : event)));
  await continueToOxygen(page);
  const boxes = page.getByLabel(/slow to respond/);
  await expect(boxes).toHaveCount(4);
  await boxes.first().check({ force: true });
  await expect(page.getByText("You marked a cell slow to respond")).toBeVisible();
});

test("the oxygen step of a new Survival asks for the readings alone", async ({ page }) => {
  await openWith(page, survivalAtOxygen(104));
  await continueToOxygen(page);
  await expect(page.getByLabel(/^Cell 3H/)).toBeVisible();
  await expect(page.getByText(/slow to respond/)).toHaveCount(0);
});
