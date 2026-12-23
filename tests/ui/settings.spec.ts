import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { acceptAndSetUp, activeCard, completeActive, deliverChanges, expectDraftsSaved, fillValues, holdableChanges, holdChanges, openFresh, openSetting, overviewRow, runToFinish, runUntil, START, SURVIVAL_VALUES } from "./app";

async function openSettings(page: Page): Promise<void> {
  await page.goto("/#/settings");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
}

/** Saves one number setting on its own screen. */
async function saveNumber(page: Page, group: string, label: string, value: string): Promise<void> {
  await openSetting(page, group);
  const region = page.getByRole("region", { name: group });
  await region.getByLabel(label).fill(value);
  await region.getByLabel(label).locator("xpath=ancestor::div[contains(@class,'bf-setting')][1]").getByRole("button", { name: "Save" }).click();
}

/** Browser answers about storage, set before the app loads. */
async function stubStorage(page: Page, persisted: boolean): Promise<void> {
  await page.addInitScript((value) => {
    Object.defineProperty(navigator.storage, "persisted", { configurable: true, value: () => Promise.resolve(value) });
    Object.defineProperty(navigator.storage, "persist", { configurable: true, value: () => Promise.resolve(false) });
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => (query.includes("display-mode") ? { ...original(query), matches: false, media: query } : original(query));
  }, persisted);
}

/** Stores the settings with these fields changed, as nothing in this tab does. */
async function writeSettings(page: Page, change: Record<string, unknown>): Promise<void> {
  await page.evaluate((fields) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("barefoot-choptima");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("settings", "readwrite");
      const store = tx.objectStore("settings");
      const request = store.get("settings");
      request.onsuccess = () => {
        const wrapped = request.result as { value: Record<string, unknown> };
        store.put({ ...wrapped, value: { ...wrapped.value, ...fields } }, "settings");
      };
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }), change);
}

async function settingsRecord(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => new Promise<Record<string, unknown>>((resolve, reject) => {
    const open = indexedDB.open("barefoot-choptima");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction("settings").objectStore("settings").get("settings");
      request.onsuccess = () => { resolve((request.result as { value: Record<string, unknown> }).value); open.result.close(); };
    };
  }));
}

test("keeps every setting across a reload, stores a name trimmed, and refuses a threshold out of bounds at its field", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openSetting(page, "Unit and rig");
  const unit = page.getByRole("region", { name: "Unit and rig" });
  // A change of generation asks first; the stored generation stays until the diver confirms.
  await unit.getByRole("radio", { name: "First generation" }).click({ force: true });
  const confirm = page.getByRole("dialog", { name: "Use the first generation lists?" });
  await expect(confirm).toContainText("Runs already started keep theirs.");
  await expect(unit.getByRole("radio", { name: "Second generation" })).toBeChecked();
  expect((await settingsRecord(page)).generation).toBe("gen2");
  await confirm.locator("[data-dialog-cancel]").click();
  await expect(unit.getByRole("radio", { name: "Second generation" })).toBeChecked();
  expect((await settingsRecord(page)).generation).toBe("gen2");
  await unit.getByRole("radio", { name: "First generation" }).click({ force: true });
  await confirm.getByRole("button", { name: "Use the first generation lists" }).click();
  await expect(unit.getByRole("radio", { name: "First generation" })).toBeChecked();
  await unit.getByLabel("Unit serial").fill(" CM-0042 ");
  await unit.getByRole("button", { name: "Save" }).click();
  await expect(unit.getByText("Saved.")).toBeVisible();
  await openSetting(page, "Global settings");
  const people = page.getByRole("region", { name: "Global settings" });
  // The pressure unit writes on one tap.
  await people.getByRole("radio", { name: "psi", exact: true }).click({ force: true });
  await expect(people.getByRole("radio", { name: "psi", exact: true })).toBeChecked();
  // Nothing is shared here, so there is nothing to keep apart.
  await expect(people.getByRole("switch", { name: "Only on this device" })).toHaveCount(0);
  await people.getByLabel("Diver name").fill("  Ana Diver  ");
  await people.getByRole("button", { name: "Save" }).click();
  await expect(people.getByText("Saved.")).toBeVisible();
  await saveNumber(page, "Time limits", "Idle gap before a recheck", "45");
  await saveNumber(page, "Time limits", "Age limit for a Build or Quick check", "12");
  await saveNumber(page, "Cell check thresholds", "Between cells", "4");
  await saveNumber(page, "Cell check thresholds", "Against the expected ratio", "6.5");
  await openSetting(page, "Timer signals");
  const signals = page.getByRole("region", { name: "Timer signals" });
  await signals.getByRole("switch", { name: "Sound" }).click();
  await expect(signals.getByRole("switch", { name: "Sound" })).not.toBeChecked();
  await signals.getByRole("switch", { name: "Vibration" }).click();
  await expect(signals.getByRole("switch", { name: "Vibration" })).not.toBeChecked();

  // Out of bounds: refused at the field with the bounds, in the caution treatment, and nothing written.
  await saveNumber(page, "Cell check thresholds", "Between cells", "12");
  const thresholds = page.getByRole("region", { name: "Cell check thresholds" });
  await expect(thresholds.locator('.bf-field[data-flagged="caution"]')).toHaveCount(1);
  await expect(thresholds.locator('.bf-field[data-flagged="alert"]')).toHaveCount(0);
  await expect(thresholds).toContainText("Not saved. Type a percentage from 1 to 10");

  await page.reload();
  await openSettings(page);
  // The list says what each row is set to.
  for (const row of ["Unit and rig Gen 1, Independent doubles · 2 × LP50", "Global settings Ana Diver, Dark, psi", "Time limits 45 min, 12 h", "Cell check thresholds 4%, 6.5%", "Timer signals Off"]) {
    await expect(page.getByRole("button", { name: row, exact: true })).toBeVisible();
  }
  await openSetting(page, "Unit and rig");
  await expect(unit.getByRole("radio", { name: "First generation" })).toBeChecked();
  await expect(unit.getByLabel("Unit serial")).toHaveValue("CM-0042");
  await openSetting(page, "Global settings");
  await expect(people.getByLabel("Diver name")).toHaveValue("Ana Diver");
  await expect(people.getByRole("radio", { name: "psi", exact: true })).toBeChecked();
  await openSetting(page, "Time limits");
  await expect(page.getByRole("region", { name: "Time limits" }).getByLabel("Idle gap before a recheck")).toHaveValue("45");
  await expect(page.getByRole("region", { name: "Time limits" }).getByLabel("Age limit for a Build or Quick check")).toHaveValue("12");
  await openSetting(page, "Cell check thresholds");
  await expect(thresholds.getByLabel("Between cells")).toHaveValue("4");
  await expect(thresholds.getByLabel("Against the expected ratio")).toHaveValue("6.5");
  await openSetting(page, "Timer signals");
  await expect(signals.getByRole("switch", { name: "Sound" })).not.toBeChecked();
  await expect(signals.getByRole("switch", { name: "Vibration" })).not.toBeChecked();
  const stored = await settingsRecord(page);
  expect(stored.diverName).toBe("Ana Diver");
  expect(stored.linearityThresholds).toEqual({ betweenCells: 0.04, absolute: 0.065 });
  expect(stored.staleBuildThresholdSeconds).toBe(43_200);
});

test("a row of Settings opens as its own screen, and going back returns to the list at that row", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openSettings(page);
  await page.getByRole("button", { name: /^Time limits / }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Time limits" })).toBeFocused();
  // The row is never in the address, and leaving Settings closes it.
  await expect(page).toHaveURL(/#\/settings$/);
  await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Time limits / })).toBeFocused();
  await page.getByRole("button", { name: /^Global settings / }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Global settings" })).toBeFocused();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
});

test("goes straight to Today once the notice is accepted, and shows it again for a record without an acceptance", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "First generation", "psi");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  const stored = await settingsRecord(page);
  expect(stored.acknowledgement).toMatchObject({ noticeVersion: 1 });
  // Remove the acceptance from the stored record, as a record from an older build would be.
  await page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open("barefoot-choptima");
    open.onsuccess = () => {
      const store = open.result.transaction("settings", "readwrite").objectStore("settings");
      const request = store.get("settings");
      request.onsuccess = () => {
        const record = request.result as { v: number; value: Record<string, unknown> };
        delete record.value.acknowledgement;
        store.put(record, "settings").onsuccess = () => { open.result.close(); resolve(); };
      };
    };
  }));
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Read this first" })).toBeVisible();
  await expect(page.getByText("Your unit settings on this device are kept.")).toBeVisible();
  await page.getByRole("button", { name: "I have read this and accept it" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await openSetting(page, "Unit and rig");
  await expect(page.getByRole("region", { name: "Unit and rig" }).getByRole("radio", { name: "First generation" })).toBeChecked();
  await openSetting(page, "Global settings");
  await expect(page.getByRole("region", { name: "Global settings" }).getByRole("radio", { name: "psi", exact: true })).toBeChecked();
});

test("exports everything, and an import on a cleared device restores the same runs, cells, and settings", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/cells");
  await page.getByRole("button", { name: "Add a cell" }).click();
  await page.getByRole("textbox", { name: /^Serial/ }).fill("R-1");
  await page.getByRole("button", { name: "Save the cell" }).click();
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await completeActive(page, SURVIVAL_VALUES);
  await openSetting(page, "Export and import");
  const exportRegion = page.getByRole("region", { name: "Export" });
  await expect(exportRegion).toContainText("None yet on this device.");
  const downloading = page.waitForEvent("download");
  await exportRegion.getByRole("button", { name: "Export everything (JSON)" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("barefoot-choptima-2026-12-19.json");
  const path = await download.path();
  const before = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  await expect(exportRegion).not.toContainText("None yet on this device.");

  // Clear the site's storage, as a browser can.
  await page.evaluate(() => new Promise<void>((resolve) => {
    localStorage.clear();
    const request = indexedDB.deleteDatabase("barefoot-choptima");
    request.onsuccess = () => resolve();
    request.onblocked = () => resolve();
  }));
  await page.goto("/");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Read this first" })).toBeVisible();
  await page.getByRole("button", { name: "I have read this and accept it" }).click();
  await page.getByText("Restoring records?").click();
  await page.locator('input[type="file"]').setInputFiles(path);
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await expect(page.getByRole("region", { name: "In progress" })).toContainText("Quick check");

  await openSetting(page, "Export and import");
  const again = page.waitForEvent("download");
  await page.getByRole("region", { name: "Export" }).getByRole("button", { name: "Export everything (JSON)" }).click();
  const after = JSON.parse(readFileSync(await (await again).path(), "utf8")) as Record<string, unknown>;
  for (const key of ["runRecords", "runEvents", "cellRecords", "cellEvents", "settings"]) expect(after[key]).toEqual(before[key]);
});

test("refuses a file stamped two days ahead, changes nothing, and imports it only after the confirmation", async ({ browser }) => {
  // A device whose clock runs two days ahead makes the file.
  const ahead = await browser.newContext();
  const maker = await ahead.newPage();
  await openFresh(maker, new Date(START.getTime() + 2 * 86_400_000));
  await acceptAndSetUp(maker, "Second generation");
  await maker.goto("/#/cells");
  await maker.getByRole("button", { name: "Add a cell" }).click();
  await maker.getByRole("textbox", { name: /^Serial/ }).fill("F-2");
  await maker.getByRole("button", { name: "Save the cell" }).click();
  await openSetting(maker, "Export and import");
  const downloading = maker.waitForEvent("download");
  await maker.getByRole("button", { name: "Export everything (JSON)" }).click();
  const file = await (await downloading).path();

  const here = await browser.newContext();
  const page = await here.newPage();
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await openSetting(page, "Export and import");
  const importRegion = page.getByRole("region", { name: "Import" });
  await importRegion.locator('input[type="file"]').setInputFiles(file);
  await expect(importRegion).toContainText("Times ahead of this device's clock");
  await expect(importRegion).toContainText("Check this device's date and time first.");
  await expect(importRegion).toContainText("Nothing on this device was changed.");
  await page.goto("/#/cells");
  await expect(page.getByRole("button", { name: /^Serial F-2 / })).toHaveCount(0);

  await openSetting(page, "Export and import");
  await importRegion.locator('input[type="file"]').setInputFiles(file);
  await importRegion.getByRole("button", { name: "Import anyway" }).click();
  const confirm = page.getByRole("dialog", { name: "Import with times ahead of this device?" });
  await expect(confirm.locator("[data-dialog-cancel]")).toBeFocused();
  await expect(confirm.locator(".bf-button--primary")).toHaveCount(0);
  await confirm.getByRole("button", { name: "Import anyway" }).click();
  await expect(importRegion).toContainText("Imported");
  await page.goto("/#/cells");
  await expect(page.getByRole("button", { name: /^Serial F-2 / })).toBeVisible();
  await ahead.close();
  await here.close();
});

test("shows the storage line on Today while not installed and not persistent, and Export and import asks the browser", async ({ page }) => {
  await stubStorage(page, false);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  // Nothing recorded yet: no line.
  await expect(page.getByRole("region", { name: "Keeping your records" })).toHaveCount(0);
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(activeCard(page)).toBeVisible();
  await page.goto("/#/today");
  const line = page.getByRole("region", { name: "Keeping your records" });
  await expect(line).toContainText("Your records are kept only in this browser");
  await expect(line.locator('[data-tone="caution"], [data-tone="alert"]')).toHaveCount(0);
  await line.getByRole("link", { name: "Keeping your records" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Export and import" })).toBeFocused();
  const storage = page.getByRole("region", { name: "Keeping your records" });
  await expect(storage).toContainText("The browser can remove this app's records");
  await expect(storage).toContainText("Installing the app");
  await storage.getByRole("button", { name: "Ask the browser to keep this data" }).click();
  await expect(storage).toContainText("The browser did not agree.");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.locator("#settings-row-records")).toBeVisible();
  await expect(page.locator("#settings-row-storage")).toHaveCount(0);
});

test("shows no storage line when storage is persistent", async ({ page }) => {
  await stubStorage(page, true);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(activeCard(page)).toBeVisible();
  await page.goto("/#/today");
  await expect(page.getByRole("region", { name: "Suggested next" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Keeping your records" })).toHaveCount(0);
  await openSetting(page, "Export and import");
  const storage = page.getByRole("region", { name: "Keeping your records" });
  await expect(storage).toContainText("The browser has agreed to keep this app's records.");
  await expect(storage.getByRole("button")).toHaveCount(0);
});

test("shows a step completed in one tab in a second tab without a reload", async ({ context }) => {
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await first.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(activeCard(first)).toBeVisible();
  const second = await context.newPage();
  await second.goto("/#/run");
  const progress = second.locator(".bf-runner__count");
  await expect(progress).toContainText(/^0 of/);
  await completeActive(first, SURVIVAL_VALUES);
  await expect(progress).toContainText(/^1 of/);
});

test("what a tab typed for a step that another tab completes is dropped, so reopening it asks again", async ({ context }) => {
  const typed = { "oxygen-o2": "99.5", "diluent-o2": "21" };
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await first.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Build", exact: true }).click();
  await runUntil(first, "3");
  await fillValues(first, typed);
  await expectDraftsSaved(first, typed);
  const second = await context.newPage();
  await second.goto("/#/run");
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 3:/);
  // The second tab reads the first tab's drafts after it shows the step. Typing before they arrive
  // races them: the stored value lands in the field between Playwright's select-all and its typing,
  // and the field ends up holding both, so the step can never complete.
  await expect(activeCard(second).locator('input[name="oxygen-o2"]')).toHaveValue(typed["oxygen-o2"]);
  await fillValues(second, { "oxygen-o2": "98.0", "diluent-o2": "21" });
  await activeCard(second).getByRole("button", { name: "Complete step 3" }).click();
  await expect(activeCard(first)).toHaveAttribute("aria-label", /^Step 4:/);
  await first.getByRole("button", { name: "All steps" }).click();
  await overviewRow(first, 3).locator(".bf-step-row__hit").click();
  await first.getByRole("button", { name: "Reopen to correct" }).click();
  await first.getByRole("dialog", { name: "Reopen step 3" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(first)).toHaveAttribute("aria-label", /^Step 3:/);
  await expect(activeCard(first).locator('input[name="oxygen-o2"]')).toHaveValue("");
  await expect(activeCard(first).locator('input[name="diluent-o2"]')).toHaveValue("");
  await expect(activeCard(first).getByRole("button", { name: "Complete step 3 again" })).toBeDisabled();
  // What is typed after the reopen stays when another step's completion in the other tab reloads the run.
  await fillValues(first, { "oxygen-o2": "99.6" });
  await expectDraftsSaved(first, { "oxygen-o2": "99.6" });
  // The second tab acts once it has read the reopening: an action checked against the run as it
  // was before that would be refused, since the run changed in another tab.
  await expect(second.locator(".bf-runner__count")).toContainText(/^2 of/);
  await second.getByRole("button", { name: "All steps" }).click();
  await overviewRow(second, 4).locator(".bf-step-row__hit").click();
  await completeActive(second);
  await expect(first.locator(".bf-runner__count")).toContainText(/^3 of/);
  await expect(activeCard(first)).toHaveAttribute("aria-label", /^Step 3:/);
  await expect(activeCard(first).locator('input[name="oxygen-o2"]')).toHaveValue("99.6");
});

test("a tab that learns late of a completion keeps what another tab typed after reopening the step", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await first.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Build", exact: true }).click();
  await runUntil(first, "3");
  const second = await context.newPage();
  await second.goto("/#/run");
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 3:/);
  // The first tab hears nothing of what the second writes, as a tab in the background can.
  await holdChanges(first);
  await fillValues(second, { "oxygen-o2": "98.0", "diluent-o2": "21" });
  await activeCard(second).getByRole("button", { name: "Complete step 3" }).click();
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 4:/);
  await second.getByRole("button", { name: "All steps" }).click();
  await overviewRow(second, 3).locator(".bf-step-row__hit").click();
  await second.getByRole("button", { name: "Reopen to correct" }).click();
  await second.getByRole("dialog", { name: "Reopen step 3" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 3:/);
  await fillValues(second, { "oxygen-o2": "99.7" });
  await expectDraftsSaved(second, { "oxygen-o2": "99.7" });
  // The first tab reads the completion and the reopen at once. What was typed after the reopen is
  // newer than the completion: it stays stored, and the first tab shows it as a reload would.
  await deliverChanges(first);
  await expect(activeCard(first)).toHaveAttribute("aria-label", /^Step 3:/);
  await expect(activeCard(first).locator('input[name="oxygen-o2"]')).toHaveValue("99.7");
  await expectDraftsSaved(first, { "oxygen-o2": "99.7" });
  await second.reload();
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 3:/);
  await expect(activeCard(second).locator('input[name="oxygen-o2"]')).toHaveValue("99.7");
});

test("run details show a field changed in another tab, and an edit here keeps it", async ({ context }) => {
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await first.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(activeCard(first)).toBeVisible();
  await first.getByRole("button", { name: "All steps" }).click();
  await first.locator("summary", { hasText: "Run details" }).click();
  const second = await context.newPage();
  await second.goto("/#/run");
  await second.getByRole("button", { name: "All steps" }).click();
  await second.locator("summary", { hasText: "Run details" }).click();
  await second.getByRole("textbox", { name: "Buddy" }).fill("Sam");
  await expect(first.getByRole("textbox", { name: "Buddy" })).toHaveValue("Sam");
  await first.getByRole("textbox", { name: "Location" }).fill("Ginnie Springs");
  // The edit is written once typing pauses.
  await first.clock.runFor(1_000);
  await expect(second.getByRole("textbox", { name: "Location" })).toHaveValue("Ginnie Springs");
  await expect(second.getByRole("textbox", { name: "Buddy" })).toHaveValue("Sam");
  await second.reload();
  await second.getByRole("button", { name: "All steps" }).click();
  await second.locator("summary", { hasText: "Run details" }).click();
  await expect(second.getByRole("textbox", { name: "Buddy" })).toHaveValue("Sam");
  await expect(second.getByRole("textbox", { name: "Location" })).toHaveValue("Ginnie Springs");
});

test("run details typed for a run that another tab ended are not added, and the screen says so", async ({ page }) => {
  await page.addInitScript(() => { Reflect.deleteProperty(window, "BroadcastChannel"); });
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(activeCard(page)).toBeVisible();
  await page.getByRole("button", { name: "All steps" }).click();
  await page.locator("summary", { hasText: "Run details" }).click();

  const other = await page.context().newPage();
  await other.goto("/#/run");
  await other.getByRole("button", { name: "All steps" }).click();
  await other.getByRole("button", { name: "Abandon the run" }).click();
  await other.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  // The summary shows only once the end is stored.
  await expect(other.getByRole("heading", { level: 2, name: /abandoned/ })).toBeVisible();
  await other.close();

  // This tab has not heard of it, and still takes typing.
  await page.getByRole("textbox", { name: "Location" }).fill("Ginnie Springs");
  await page.getByRole("textbox", { name: "Location" }).blur();
  await expect(page.getByText("before the details you typed were saved")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /abandoned/ })).toBeVisible();
  await expect(page.getByText("Ginnie Springs")).toHaveCount(0);
});

test("run details still waiting to be written when the run is abandoned are written with it", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(activeCard(page)).toBeVisible();
  await page.getByRole("button", { name: "All steps" }).click();
  await page.locator("summary", { hasText: "Run details" }).click();
  await page.getByRole("textbox", { name: "Location" }).fill("Ginnie Springs");
  // At once, without waiting for the pause that writes it.
  await page.getByRole("button", { name: "Abandon the run" }).click();
  await page.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  await expect(page.getByRole("heading", { level: 2, name: /abandoned/ })).toBeVisible();
  await expect(page.getByText("Ginnie Springs")).toBeVisible();
  await expect(page.getByText("before the details you typed were saved")).toHaveCount(0);
});

test("run details keep a field whose save failed, and save it with the next change", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await expect(activeCard(page)).toBeVisible();
  await page.getByRole("button", { name: "All steps" }).click();
  await page.locator("summary", { hasText: "Run details" }).click();
  // The device refuses run record writes while the flag is set, as a full disk would.
  await page.evaluate(() => {
    const flag = window as unknown as { refuseRunRecords: boolean };
    flag.refuseRunRecords = true;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "runRecords" && flag.refuseRunRecords) throw new DOMException("The device is full.", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await page.getByRole("textbox", { name: "Location" }).fill("Ginnie Springs");
  await page.clock.runFor(1_000);
  const alert = page.getByRole("alert").filter({ hasText: "Not saved" });
  await expect(alert).toBeVisible();
  await page.evaluate(() => { (window as unknown as { refuseRunRecords: boolean }).refuseRunRecords = false; });
  await page.getByRole("textbox", { name: "Buddy" }).fill("Sam");
  await page.clock.runFor(1_000);
  // Leaving Location saves it, and the warning goes; Buddy is saved by a write of its own after it.
  await expect(alert).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open("barefoot-choptima");
    open.onsuccess = () => {
      const all = open.result.transaction("runRecords").objectStore("runRecords").getAll();
      all.onsuccess = () => { open.result.close(); resolve(all.result.map((record: { value: { header: { buddy: string } } }) => record.value.header.buddy)); };
    };
  }))).toEqual(["Sam"]);
  await page.reload();
  await page.getByRole("button", { name: "All steps" }).click();
  await page.locator("summary", { hasText: "Run details" }).click();
  await expect(page.getByRole("textbox", { name: "Location" })).toHaveValue("Ginnie Springs");
  await expect(page.getByRole("textbox", { name: "Buddy" })).toHaveValue("Sam");
});

test("after a Preflight on a stale build, the summary and Today both suggest the after-dive items", async ({ page }) => {
  test.slow();
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Quick check", exact: true }).click();
  await runToFinish(page, SURVIVAL_VALUES);
  await page.getByRole("button", { name: "Finish Quick check" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Quick check finished" })).toBeVisible();
  // Two days later the build is stale; the diver still runs Preflight and dives.
  await page.clock.fastForward("48:00:00");
  await page.goto("/#/today");
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Preflight", exact: true }).click();
  await page.getByRole("dialog", { name: "Start Preflight with no recent Build or Quick check?" }).getByRole("button", { name: "Record the acknowledgement and start" }).click();
  await runToFinish(page);
  await page.getByRole("button", { name: "Finish Preflight" }).click();
  const reason = "A Preflight run was finished. After the dive, run the after-dive items.";
  const summaryNext = page.getByRole("region", { name: "Suggested next" });
  await expect(summaryNext).toContainText(reason);
  const suggested = (await summaryNext.locator(".bf-suggestion__list, .bf-summary__next-list").first().textContent()) ?? "";
  await page.getByRole("button", { name: "Go to Today" }).click();
  const todayNext = page.getByRole("region", { name: "Suggested next" });
  await expect(todayNext).toContainText(reason);
  await expect(todayNext.locator(".bf-suggestion__list")).toHaveText(suggested);
});

test("a reopening of step 14 in another tab moves this tab's focus to step 13, away from the step it had chosen", async ({ context }) => {
  test.slow();
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await first.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Build", exact: true }).click();
  await runUntil(first, "18");
  // This tab picks step 20, still pending, from the list.
  await first.getByRole("button", { name: "All steps" }).click();
  await overviewRow(first, 20).locator(".bf-step-row__hit").click();
  await expect(activeCard(first)).toHaveAttribute("aria-label", /^Step 20:/);
  const second = await context.newPage();
  await second.goto("/#/run");
  await second.getByRole("button", { name: "All steps" }).click();
  await overviewRow(second, 14).locator(".bf-step-row__hit").click();
  await second.getByRole("button", { name: "Reopen to correct" }).click();
  await second.getByRole("dialog", { name: "Reopen step 14" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 13:/);
  await expect(activeCard(first)).toHaveAttribute("aria-label", /^Step 13:/);
});

test("a tab that has not yet heard of a recalibration in another tab cannot complete step 15 with the readings it held", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await first.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Build", exact: true }).click();
  await runUntil(first, "15");
  await fillValues(first, { "cell-1-mv": "56.4", "cell-2-mv": "55.9", "cell-3c-mv": "57.0" });
  await expectDraftsSaved(first, { "cell-1-mv": "56.4", "cell-2-mv": "55.9", "cell-3c-mv": "57.0" });
  const second = await context.newPage();
  await second.goto("/#/run");
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 15:/);
  // The first tab hears nothing of what the second writes, as a tab in the background can.
  await holdChanges(first);
  await second.getByRole("button", { name: "All steps" }).click();
  await overviewRow(second, 14).locator(".bf-step-row__hit").click();
  await second.getByRole("button", { name: "Reopen to correct" }).click();
  await second.getByRole("dialog", { name: "Reopen step 14" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 13:/);
  // The first tab still shows step 15 with its readings. Completing it is refused, and nothing is stored.
  await activeCard(first).getByRole("button", { name: "Complete step 15" }).click();
  await expect(first.getByText("This run changed in another tab or on another device, so nothing was recorded.")).toBeVisible();
  await expect(activeCard(first)).toHaveAttribute("aria-label", /^Step 13:/);
  await deliverChanges(first);
  await second.reload();
  await second.getByRole("button", { name: "All steps" }).click();
  for (const number of [13, 14, 15]) await expect(overviewRow(second, number)).not.toContainText("Done");
});

test("readings a tab types for step 15 before it hears of a recalibration in another tab are not saved, and it says so", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await first.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Build", exact: true }).click();
  await runUntil(first, "15");
  const second = await context.newPage();
  await second.goto("/#/run");
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 15:/);
  await holdChanges(first);
  await second.getByRole("button", { name: "All steps" }).click();
  await overviewRow(second, 14).locator(".bf-step-row__hit").click();
  await second.getByRole("button", { name: "Reopen to correct" }).click();
  await second.getByRole("dialog", { name: "Reopen step 14" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 13:/);
  // The first tab still shows step 15. What it types now was typed before it heard of the reset.
  // Not by fillValues, which checks that the field keeps the value: here the app is meant to clear it, at once.
  await activeCard(first).locator('input[name="cell-1-mv"]').fill("56.4");
  await expect(first.getByText("This step changed in another tab or on another device, so what you typed was not saved.")).toBeVisible();
  await expect(activeCard(first)).toHaveAttribute("aria-label", /^Step 13:/);
  await deliverChanges(first);
  await second.reload();
  await second.getByRole("button", { name: "All steps" }).click();
  await overviewRow(second, 15).locator(".bf-step-row__hit").click();
  await expect(activeCard(second)).toContainText("Step 13 comes before this step and is still pending.");
  await first.reload();
  await first.getByRole("button", { name: "All steps" }).click();
  await overviewRow(first, 13).locator(".bf-step-row__hit").click();
  await runUntil(first, "15");
  await expect(activeCard(first).locator('input[name="cell-1-mv"]')).toHaveValue("");
});

test("an action refused because another tab abandoned the run still says so on the run's summary", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await first.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Build", exact: true }).click();
  await expect(activeCard(first)).toHaveAttribute("aria-label", /^Step 1:/);
  const second = await context.newPage();
  await second.goto("/#/run");
  await expect(activeCard(second)).toHaveAttribute("aria-label", /^Step 1:/);
  await holdChanges(first);
  await second.getByRole("button", { name: "All steps" }).click();
  await second.getByRole("button", { name: "Abandon the run" }).click();
  await second.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
  await expect(second.getByRole("region", { name: "Flags" })).toBeVisible();
  // The first tab still shows step 1. Its completion is refused, and the summary that replaces the
  // active run says that nothing was recorded.
  await activeCard(first).getByRole("button", { name: "Complete step 1" }).click();
  await expect(first.getByText("This run changed in another tab or on another device, so nothing was recorded.")).toBeVisible();
  await expect(activeCard(first)).toHaveCount(0);
  await deliverChanges(first);
});

test("a name saved in a tab that has not heard of a new unit serial leaves the serial as it is", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  const people = await openSetting(first, "Unit and rig");
  await people.getByLabel("Unit serial").fill("CM-0001");
  await people.getByRole("button", { name: "Save" }).click();
  await expect(people.getByText("Saved")).toBeVisible();
  const second = await context.newPage();
  await second.goto("/#/settings");
  const there = await openSetting(second, "Unit and rig");
  await expect(there.getByLabel("Unit serial")).toHaveValue("CM-0001");
  await holdChanges(first);
  await there.getByLabel("Unit serial").fill("CM-0002");
  await there.getByRole("button", { name: "Save" }).click();
  await expect(there.getByText("Saved")).toBeVisible();
  // This tab still shows the first serial. A space after it is no change to it, so it writes none.
  await expect(people.getByLabel("Unit serial")).toHaveValue("CM-0001");
  await people.getByLabel("Unit serial").fill("CM-0001 ");
  await people.getByRole("button", { name: "Save" }).click();
  await expect(people.getByLabel("Unit serial")).toHaveValue("CM-0002");
  await openSetting(first, "Global settings");
  await people.getByLabel("Diver name").fill("Ana");
  await people.getByRole("button", { name: "Save" }).click();
  await expect(people.getByText("Saved.")).toBeVisible();
  await second.reload();
  await openSetting(second, "Unit and rig");
  await expect(there.getByLabel("Unit serial")).toHaveValue("CM-0002");
  await openSetting(second, "Global settings");
  await expect(there.getByLabel("Diver name")).toHaveValue("Ana");
});

test("a serial typed for one unit is not saved for another that was chosen in another tab meanwhile", async ({ context }) => {
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "First generation");
  const people = await openSetting(first, "Unit and rig");
  await people.getByLabel("Unit serial").fill("CM-0001");
  const second = await context.newPage();
  await second.goto("/#/settings");
  await expect(second.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  const unit = await openSetting(second, "Unit and rig");
  await expect(unit.getByRole("radio", { name: "First generation" })).toBeChecked();
  await unit.getByRole("radio", { name: "Second generation" }).click({ force: true });
  await second.getByRole("dialog").getByRole("button", { name: "Use the second generation lists" }).click();
  await expect(unit.getByRole("radio", { name: "Second generation" })).toBeChecked();
  // The first tab hears of it and drops what was typed.
  await expect(people.getByLabel("Unit serial")).toHaveValue("");
  await people.getByRole("button", { name: "Save", exact: true }).click();
  expect((await settingsRecord(first)).unitSerial).toBeUndefined();
});

test("a serial saved before the tab hears of another unit is refused", async ({ context }) => {
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "First generation");
  const people = await openSetting(first, "Unit and rig");
  await people.getByLabel("Unit serial").fill("CM-0001");
  const second = await context.newPage();
  await second.goto("/#/settings");
  await expect(second.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  const unit = await openSetting(second, "Unit and rig");
  await expect(unit.getByRole("radio", { name: "First generation" })).toBeChecked();
  await holdChanges(first);
  await unit.getByRole("radio", { name: "Second generation" }).click({ force: true });
  await second.getByRole("dialog").getByRole("button", { name: "Use the second generation lists" }).click();
  await expect(unit.getByRole("radio", { name: "Second generation" })).toBeChecked();
  // The first tab still shows what was typed for the first generation.
  await expect(people.getByLabel("Unit serial")).toHaveValue("CM-0001");
  await people.getByRole("button", { name: "Save", exact: true }).click();
  await expect(people.getByText("The unit was changed in another tab or on another device, so the serial was not saved.")).toBeVisible();
  await expect(people.getByLabel("Unit serial")).toHaveValue("");
  expect(await settingsRecord(first)).toMatchObject({ generation: "gen2" });
  expect((await settingsRecord(first)).unitSerial).toBeUndefined();
});

test("a change of generation is refused when a serial came in while its question was open", async ({ context }) => {
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "First generation");
  const unit = await openSetting(first, "Unit and rig");
  const second = await context.newPage();
  await second.goto("/#/settings");
  const there = await openSetting(second, "Unit and rig");
  await unit.getByRole("radio", { name: "Second generation" }).click({ force: true });
  const question = first.getByRole("dialog");
  await expect(question).toBeVisible();
  await there.getByLabel("Unit serial").fill("CM-0001");
  await there.getByRole("button", { name: "Save", exact: true }).click();
  await expect(there.getByText("Saved.")).toBeVisible();
  await question.getByRole("button", { name: "Use the second generation lists" }).click();
  await expect(unit.getByText("The unit was changed in another tab or on another device, so the generation was not changed.")).toBeVisible();
  await expect(unit.getByLabel("Unit serial")).toHaveValue("CM-0001");
  expect(await settingsRecord(first)).toMatchObject({ generation: "gen1", unitSerial: "CM-0001" });
  // Asked again with the serial in view, the change goes through and the serial goes along.
  await unit.getByRole("radio", { name: "Second generation" }).click({ force: true });
  await question.getByRole("button", { name: "Use the second generation lists" }).click();
  await expect(unit.getByRole("radio", { name: "Second generation" })).toBeChecked();
  expect(await settingsRecord(first)).toMatchObject({ generation: "gen2", unitSerial: "CM-0001", unitSerialGeneration: "gen2" });
});

test("a change of generation is refused when a serial of that generation came in while its question was open", async ({ context }) => {
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "First generation");
  const unit = await openSetting(first, "Unit and rig");
  await unit.getByRole("radio", { name: "Second generation" }).click({ force: true });
  const question = first.getByRole("dialog");
  await expect(question).toBeVisible();
  // As a merge leaves it: this device's generation, and the serial another entered for its own.
  await writeSettings(first, { unitSerial: "CM-0001", unitSerialGeneration: "gen2" });
  await question.getByRole("button", { name: "Use the second generation lists" }).click();
  await expect(unit.getByText("The unit was changed in another tab or on another device, so the generation was not changed.")).toBeVisible();
  await expect(unit.getByText("Serial CM-0001 was entered on another device")).toBeVisible();
  expect(await settingsRecord(first)).toMatchObject({ generation: "gen1" });
});

test("a change of generation goes through when only the form of a serial from version 0.1.0 changed meanwhile", async ({ context }) => {
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "First generation");
  const unit = await openSetting(first, "Unit and rig");
  await unit.getByLabel("Unit serial").fill("CM-0001");
  await unit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(unit.getByText("Saved.")).toBeVisible();
  // Version 0.1.0 stored no generation with the serial. Any later write of the settings adds it.
  await writeSettings(first, { unitSerialGeneration: undefined });
  await first.reload();
  await openSetting(first, "Unit and rig");
  await expect(unit.getByLabel("Unit serial")).toHaveValue("CM-0001");
  await unit.getByRole("radio", { name: "Second generation" }).click({ force: true });
  const question = first.getByRole("dialog");
  await expect(question).toBeVisible();
  await writeSettings(first, { unitSerialGeneration: "gen1" });
  await question.getByRole("button", { name: "Use the second generation lists" }).click();
  await expect(unit.getByRole("radio", { name: "Second generation" })).toBeChecked();
  expect(await settingsRecord(first)).toMatchObject({ generation: "gen2", unitSerial: "CM-0001", unitSerialGeneration: "gen2" });
});
