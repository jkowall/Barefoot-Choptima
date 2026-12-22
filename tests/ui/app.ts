/**
 * Shared steps for the app's browser tests: first run, and driving a list one step at a time the
 * way a diver does. Every value is typed into its field; nothing is completed in bulk.
 */
import { expect, type BrowserContext, type Locator, type Page, type test } from "@playwright/test";

export const START = new Date("2026-12-19T08:00:00-05:00");

/** `test.use(withModel)`: the file's tests look at the 3D model, so they run with WebGL (see playwright.config.ts). */
export const withModel: Parameters<typeof test.use>[0] = {
  launchOptions: [async ({ launchOptions }, use) => {
    await use({ ...launchOptions, args: launchOptions.args?.filter((arg) => arg !== "--disable-3d-apis") });
  }, { scope: "worker" }],
};

/** A fresh device: the fake clock is installed before the app loads, so every stamp uses it. */
export async function openFresh(page: Page, time: Date = START): Promise<void> {
  await page.clock.install({ time });
  await page.goto("/");
}

/** `offer`: sync is on, so the offer to bring records here comes in above the choices and moves them down. */
export async function acceptAndSetUp(page: Page, generation: "First generation" | "Second generation", unit: "bar" | "psi" = "bar", { offer = false } = {}): Promise<void> {
  await expect(page.getByRole("heading", { level: 1, name: "Read this first" })).toBeVisible();
  await page.getByRole("button", { name: "I have read this and accept it" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your unit" })).toBeVisible();
  if (offer) await expect(page.getByRole("region", { name: "Already use this app on another device?" })).toBeVisible();
  await page.getByRole("radio", { name: generation }).check({ force: true });
  await page.getByRole("radio", { name: unit, exact: true }).check({ force: true });
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
}

/** Opens a row of Settings as its own screen, from the list or from another row's screen. */
export async function openSetting(page: Page, row: string): Promise<Locator> {
  await page.goto("/#/settings");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  const back = main.getByRole("link", { name: "Settings", exact: true });
  if (await back.isVisible()) await back.click();
  await main.getByRole("button", { name: new RegExp(`^${row}( |$)`) }).click();
  await expect(main.getByRole("heading", { level: 1, name: row, exact: true })).toBeFocused();
  return main;
}

/** Opens one of Status's charts from the list under the one that shows. */
export async function openStatusView(page: Page, title: string): Promise<void> {
  await page.goto("/#/status");
  await page.locator(".bf-status__views").getByRole("button", { name: new RegExp(`^${title}( |$)`) }).click();
}

/** The list of cells, from it or from a cell's page. */
export async function openCells(page: Page): Promise<void> {
  await page.goto("/#/cells");
  if (await page.getByRole("button", { name: "All cells" }).isVisible()) await page.getByRole("button", { name: "All cells" }).click();
  await expect(page.getByRole("button", { name: "Add a cell" })).toBeVisible();
}

/** The way into a cell's page: its row among the spares and the retired, or, once its position is chosen, the button there. */
export async function findCell(page: Page, serial: string): Promise<Locator> {
  const open = page.getByRole("button", { name: new RegExp(`^Serial ${serial} `) });
  for (const position of await page.locator(".bf-positions__item").all()) {
    if (await open.count() > 0) break;
    await position.click();
  }
  return open;
}

export async function openCell(page: Page, serial: string): Promise<void> {
  await openCells(page);
  await (await findCell(page, serial)).click();
  await expect(page.getByRole("button", { name: "All cells" })).toBeVisible();
}

/** The step card in focus while it is pending. */
export function activeCard(page: Page): Locator {
  return page.locator('article.bf-step-card[data-state="active"]');
}

/**
 * The key of the step in focus: its official number ("4"), or for an unnumbered list its place in
 * the list ("#4"), read from the card's "4 of 6".
 */
export async function activeStepKey(page: Page): Promise<string> {
  const number = await activeStepNumber(page);
  if (number !== null) return String(number);
  const place = await activeCard(page).locator(".bf-step-card__position").textContent();
  return `#${/(\d+) of/i.exec(place ?? "")?.[1] ?? "?"}`;
}

export type StepValues = Readonly<Record<string, Readonly<Record<string, string>>>>;

export async function activeStepNumber(page: Page): Promise<number | null> {
  const label = await activeCard(page).getAttribute("aria-label");
  const match = /^Step (\d+):/.exec(label ?? "");
  return match ? Number(match[1]) : null;
}

/** Typed values for the Assembly steps that record readings, all inside their expected ranges. */
export const ASSEMBLY_VALUES: StepValues = {
  "3": { "oxygen-o2": "99.5", "diluent-o2": "21" },
  "4": { "cell-1-mv": "12.1", "cell-2-mv": "11.8", "cell-3c-mv": "12.4" },
  "5": { "external-volts": "9.22", "internal-volts": "6.16" },
  "15": { "cell-1-mv": "56.4", "cell-2-mv": "55.9", "cell-3c-mv": "57.0" },
  "26": { "oxygen-pressure": "196" },
};

/** Survival, second generation: its steps are unnumbered, so they are keyed by place. */
export const SURVIVAL_VALUES: StepValues = {
  "#4": { "internal-volts": "6.10", "external-volts": "9.10", "cell-1-mv": "12.0", "cell-2-mv": "11.9", "cell-3c-mv": "12.2" },
  "#5": { "cell-1-mv": "56.0", "cell-2-mv": "55.8", "cell-3c-mv": "56.9" },
};

/** Post Dive, after-dive items, second generation. */
export const AFTER_DIVE_VALUES: StepValues = {
  "#5": { "oxygen-pressure": "120", "dive-time": "64" },
};

/** The Assembly timers' minimums in seconds, by official step number (the content's values). */
export const TIMER_MINIMUMS: Readonly<Record<number, number>> = { 24: 30, 25: 120, 28: 300 };

export async function fillValues(page: Page, values: Readonly<Record<string, string>>): Promise<void> {
  for (const [name, value] of Object.entries(values)) {
    const input = activeCard(page).locator(`input[name="${name}"]`);
    await input.fill(value);
    // A value that arrives while Playwright types (a draft read from storage, another tab's change)
    // can merge into the field. Fail here, at the field, rather than at a Complete button that stays
    // disabled until the test times out.
    await expect(input).toHaveValue(value);
  }
}

/** The cell events stored in IndexedDB, as written. */
export async function storedCellEvents(page: Page): Promise<readonly Record<string, unknown>[]> {
  return page.evaluate(() => new Promise<Record<string, unknown>[]>((resolve, reject) => {
    const open = indexedDB.open("barefoot-choptima");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction("cellEvents").objectStore("cellEvents").getAll();
      request.onerror = () => { db.close(); reject(request.error); };
      request.onsuccess = () => {
        db.close();
        resolve((request.result as { value: Record<string, unknown> }[]).map((record) => record.value));
      };
    };
  }));
}

/**
 * Waits until the drafts in IndexedDB hold each typed value. A draft is written after every
 * keystroke without holding up the screen, so a reload sent at once could abort the last write.
 */
export async function expectDraftsSaved(page: Page, values: Readonly<Record<string, string>>): Promise<void> {
  await expect.poll(() => page.evaluate(() => new Promise<Record<string, string>>((resolve, reject) => {
    const open = indexedDB.open("barefoot-choptima");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction("drafts").objectStore("drafts").getAll();
      request.onerror = () => { db.close(); reject(request.error); };
      request.onsuccess = () => {
        const typed: Record<string, string> = {};
        for (const record of request.result as { value: { values: Record<string, { raw?: string; text?: string }> } }[]) {
          for (const [field, input] of Object.entries(record.value.values)) {
            const shown = input.raw ?? input.text;
            if (shown !== undefined) typed[field] = shown;
          }
        }
        db.close();
        resolve(typed);
      };
    };
  }))).toMatchObject(values);
}

/** Completes the step in focus: types its values, runs its timer past the minimum, then completes. */
export async function completeActive(page: Page, values: StepValues = ASSEMBLY_VALUES): Promise<void> {
  const card = activeCard(page);
  await expect(card).toBeVisible();
  const number = await activeStepNumber(page);
  const key = await activeStepKey(page);
  const before = await card.getAttribute("aria-label");
  const place = await card.locator(".bf-step-card__position").textContent();
  if (number === 8) {
    await card.getByRole("radio", { name: "EAC" }).check({ force: true });
    await card.getByRole("radio", { name: "New" }).check({ force: true });
  }
  const typed = values[key];
  if (typed) await fillValues(page, typed);
  const startTimer = card.getByRole("button", { name: "Start the timer" });
  if (await startTimer.isVisible()) {
    await startTimer.click();
    await page.clock.runFor(((number === null ? undefined : TIMER_MINIMUMS[number]) ?? 300) * 1000 + 1000);
  }
  const complete = card.getByRole("button", { name: /^Complete (step \d+|this step)( again)?$/ });
  await expect(complete).toBeEnabled();
  await complete.click();
  // Focus moves on: to the next step, a pause point, or the finish panel. The card is read in one
  // snapshot that never waits: reading it with getAttribute after a count could wait forever on a
  // card that unmounted in between (a pause point replaced it), and toPass never retries a wait.
  await expect.poll(async () => {
    const cards = await activeCard(page).evaluateAll((elements) => elements.map((element) => `${element.getAttribute("aria-label") ?? ""} ${element.querySelector(".bf-step-card__position")?.textContent ?? ""}`));
    return cards[0] ?? "moved";
  }).not.toBe(`${String(before)} ${String(place)}`);
}

/** Walks the list in focus to its finish panel, continuing at each pause point. */
export async function runToFinish(page: Page, values?: StepValues): Promise<void> {
  for (let guard = 0; guard < 80; guard += 1) {
    if (await page.getByRole("heading", { name: "Every step is done or skipped" }).isVisible()) return;
    const onward = page.getByRole("button", { name: /^Continue to / });
    if (await onward.isVisible()) {
      await onward.click();
      continue;
    }
    await completeActive(page, values);
  }
  throw new Error("The list did not reach its finish panel.");
}

/** Completes steps until the step with this key is in focus. */
export async function runUntil(page: Page, key: string, values?: StepValues): Promise<void> {
  for (let guard = 0; guard < 80; guard += 1) {
    const onward = page.getByRole("button", { name: /^Continue to / });
    if (await onward.isVisible()) {
      await onward.click();
      continue;
    }
    if (await activeCard(page).count() > 0 && await activeStepKey(page) === key) return;
    await completeActive(page, values);
  }
  throw new Error(`Step ${key} was not reached.`);
}

/** The address bar holds a fixed route name only: never an id, a name, or an entered value. */
export function expectFixedRoute(page: Page): void {
  expect(new URL(page.url()).hash).toMatch(/^(#\/(today|run|cells|status|history|settings|explorer))?$/);
}

/** A row of the overview, by its official number. */
export function overviewRow(page: Page, number: number): Locator {
  return page.locator("li.bf-step-row").filter({ has: page.locator(".bf-step-row__number", { hasText: new RegExp(`^${String(number)}$`) }) });
}

/**
 * Lets a test hold back the change messages a tab gets from the app's other tabs, as a tab in the
 * background can learn of them late, and then deliver them all at once. Call before opening pages.
 */
export async function holdableChanges(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const holding = { held: false, queue: [] as (() => void)[] };
    (window as unknown as { heldChanges: typeof holding }).heldChanges = holding;
    const prototype = BroadcastChannel.prototype;
    const add = prototype.addEventListener;
    const remove = prototype.removeEventListener;
    const wrapped = new WeakMap<object, EventListener>();
    prototype.addEventListener = function (this: BroadcastChannel, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
      if (listener === null) return;
      const deliver = (event: Event): void => {
        if (typeof listener === "function") listener.call(this, event);
        else listener.handleEvent(event);
      };
      const held: EventListener = (event) => {
        if (holding.held) holding.queue.push(() => { deliver(event); });
        else deliver(event);
      };
      wrapped.set(listener, held);
      add.call(this, type, held, options);
    };
    prototype.removeEventListener = function (this: BroadcastChannel, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
      if (listener === null) return;
      remove.call(this, type, wrapped.get(listener) ?? listener, options);
    };
  });
}

/** From now on, the page hears nothing of what the app's other tabs write. */
export async function holdChanges(page: Page): Promise<void> {
  await page.evaluate(() => { (window as unknown as { heldChanges: { held: boolean } }).heldChanges.held = true; });
}

/** Delivers every change message held back, in order, and stops holding them. */
export async function deliverChanges(page: Page): Promise<void> {
  await page.evaluate(() => {
    const holding = (window as unknown as { heldChanges: { held: boolean; queue: (() => void)[] } }).heldChanges;
    holding.held = false;
    for (const deliver of holding.queue.splice(0)) deliver();
  });
}
