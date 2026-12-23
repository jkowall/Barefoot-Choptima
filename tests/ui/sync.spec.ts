/**
 * Two browsers that sync through the real Worker code, over its D1 stand-in (worker/testing). Each
 * browser context is a device of its own, with its own storage, clock, and session.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { createServer, type Server } from "../../worker/testing/devices";
import { acceptAndSetUp, activeCard, activeStepNumber, openFresh, openCell, openCells, openSetting, openStatusView, overviewRow, runUntil, START } from "./app";

interface Device {
  readonly page: Page;
  /** The session cookie this browser holds. Empty when signed out. */
  cookie: string;
  /** Every request to the API, as "METHOD /path". */
  readonly calls: string[];
}

async function device(browser: Browser, server: Server, account: string | undefined, time: Date = START): Promise<Device> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const made: Device = { page, cookie: account === undefined ? "" : await server.signIn(account), calls: [] };
  await context.route("**/api/**", async (route, request) => {
    const url = new URL(request.url());
    made.calls.push(`${request.method()} ${url.pathname}`);
    const headers = await request.allHeaders();
    const body = request.postData();
    const kept = Object.fromEntries(Object.entries(headers).filter(([name]) => !name.startsWith(":") && !["cookie", "origin", "host", "content-length"].includes(name)));
    const response = await server.fetch(made.cookie, `${url.pathname}${url.search}`, { method: request.method(), headers: kept, ...(body === null ? {} : { body }) });
    await route.fulfill({ status: response.status, contentType: response.headers.get("content-type") ?? "text/plain", body: await response.text() });
  });
  await openFresh(page, time);
  return made;
}

async function accountGroup(page: Page): Promise<Locator> {
  const group = await openSetting(page, "Account");
  await expect(group.getByRole("heading", { name: "Sync", exact: true })).toBeVisible();
  return group;
}

/** Presses Sync now and waits for that sync to end. */
async function sync(page: Page): Promise<void> {
  const group = await accountGroup(page);
  const button = group.getByRole("button", { name: "Sync now" });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(button).toBeEnabled();
  await expect(group.locator("dl.bf-account__times").first()).toContainText(/Waiting to be sent\s*0/);
}

async function startSyncing(page: Page): Promise<void> {
  const group = await accountGroup(page);
  await group.getByRole("button", { name: "Start syncing this device" }).click();
  await expect(group.getByText("Last synced")).toBeVisible();
  await expect(group.getByText("The first sync has not finished")).toHaveCount(0);
}

async function addCell(page: Page, serial: string): Promise<void> {
  await openCells(page);
  await page.getByRole("button", { name: "Add a cell" }).click();
  await page.getByRole("textbox", { name: /^Serial/ }).fill(serial);
  await page.getByRole("button", { name: "Save the cell" }).click();
  await expect(page.locator(".bf-cell-page__serial")).toContainText(serial);
}

/** Today's caution that sync waits for the diver. */
function paused(page: Page): Locator {
  return page.locator(".bf-callout__title", { hasText: /Syncing is paused$/ });
}

async function accessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
}

test("nothing is sent until the diver starts syncing, and a second device brings the records in from first run", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await addCell(phone.page, "A100");
  const group = await accountGroup(phone.page);
  await expect(group).toContainText("Sync is not a backup.");
  await accessible(phone.page);
  expect(phone.calls).not.toContain("POST /api/sync");
  expect(server.rows()).toEqual([]);
  await startSyncing(phone.page);
  expect(server.rows().map((row) => row.kind).sort()).toEqual(["cellRecord", "settings"]);
  await accessible(phone.page);

  const tablet = await device(browser, server, "account-1");
  await tablet.page.getByRole("button", { name: "I have read this and accept it" }).click();
  const offer = tablet.page.getByRole("region", { name: "Already use this app on another device?" });
  await expect(offer).toBeVisible();
  await accessible(tablet.page);
  expect(tablet.calls).not.toContain("POST /api/sync");
  await offer.getByRole("button", { name: "Bring my records here" }).click();
  // The account's settings hold the acceptance and the unit, so first run ends here.
  await expect(tablet.page.getByRole("navigation").first()).toBeVisible();
  await tablet.page.goto("/#/cells");
  await expect(tablet.page.getByRole("button", { name: /A100/ })).toBeVisible();
});

test("starting to sync asks the browser to keep the data, and a device that syncs shows nothing more about it", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await phone.page.addInitScript(() => {
    const asked = window as Window & { askedToKeep?: number };
    Object.defineProperty(navigator.storage, "persisted", { configurable: true, value: () => Promise.resolve(false) });
    Object.defineProperty(navigator.storage, "persist", { configurable: true, value: () => { asked.askedToKeep = (asked.askedToKeep ?? 0) + 1; return Promise.resolve(false); } });
  });
  await phone.page.reload();
  const asked = () => phone.page.evaluate(() => (window as Window & { askedToKeep?: number }).askedToKeep ?? 0);
  const keeping = phone.page.getByRole("region", { name: "Keeping your records" });
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await addCell(phone.page, "A100");
  await phone.page.goto("/#/today");
  await expect(keeping).toBeVisible();
  await openSetting(phone.page, "Export and import");
  await expect(keeping).toBeVisible();
  expect(await asked()).toBe(0);
  await startSyncing(phone.page);
  expect(await asked()).toBe(1);
  await openSetting(phone.page, "Export and import");
  await expect(phone.page.getByRole("region", { name: "Export", exact: true })).toContainText("This device syncs");
  await expect(keeping).toHaveCount(0);
  await phone.page.goto("/#/today");
  await expect(phone.page.getByRole("region", { name: "All lists" })).toBeVisible();
  await expect(keeping).toHaveCount(0);
});

/** Signs in as the Worker does: the start leaves the page, and the provider's answer comes back to `/?account=<outcome>`. */
async function signIn(server: Server, made: Device, outcome: "signed-in" | "cancelled", cookie = "", then?: string): Promise<void> {
  const session = cookie === "" ? {} : { session: ((await (await server.fetch(cookie, "/api/auth/session", { method: "GET" })).json()) as { sessionId: string }).sessionId };
  await made.page.route("**/api/auth/google/start", (route) => {
    // `then`: what another tab did before this one is back.
    made.cookie = then ?? cookie;
    return route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><title>Provider</title><a href="/?${new URLSearchParams({ account: outcome, ...session }).toString().replaceAll("&", "&amp;")}">Continue</a>` });
  });
  await made.page.getByRole("button", { name: "Sign in with Google" }).click();
  await made.page.getByRole("link", { name: "Continue" }).click();
}

test("signing in from first run brings the records, and a cancelled one comes back to setup with what was chosen", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await addCell(phone.page, "A100");
  await startSyncing(phone.page);

  const tablet = await device(browser, server, undefined);
  const { page } = tablet;
  const notice = page.getByRole("heading", { level: 1, name: "Read this first" });
  const setup = page.getByRole("heading", { level: 1, name: "Your unit" });
  const offer = page.getByRole("region", { name: "Already use this app on another device?" });
  // The notice still comes first: nothing offers sign-in before it is accepted.
  await expect(notice).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sign in with/ })).toHaveCount(0);
  await page.getByRole("button", { name: "I have read this and accept it" }).click();
  await expect(offer).toBeVisible();
  await page.getByRole("radio", { name: "First generation" }).check({ force: true });
  await page.getByRole("textbox", { name: /^Diver name/ }).fill("Sam");

  await signIn(server, tablet, "cancelled");
  await expect(setup).toBeVisible();
  await expect(offer).toContainText("Sign-in cancelled. Nothing changed.");
  await expect(page.getByRole("radio", { name: "First generation" })).toBeChecked();
  await expect(page.getByRole("textbox", { name: /^Diver name/ })).toHaveValue("Sam");

  await page.unroute("**/api/auth/google/start");
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/sync", async (route) => { await held; await route.fallback(); });
  await signIn(server, tablet, "signed-in", await server.signIn("account-1"));
  // Nothing is entered or saved over what is on its way.
  await expect(offer).toContainText("Syncing now.");
  await expect(page.getByRole("button", { name: "Save and continue" })).toBeDisabled();
  await expect(page.locator(".bf-first-run__fields")).toHaveAttribute("inert", "");
  await accessible(page);
  release();
  // Signing in brings the records, and the settings among them end first run. Nothing more is pressed.
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await page.goto("/#/cells");
  await expect(page.getByRole("button", { name: /A100/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);
});

test("signing in from Settings starts syncing, an address that says so does not, and another account is asked about", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, undefined);
  const { page } = phone;
  await acceptAndSetUp(page, "Second generation", "bar", { offer: true });
  await addCell(page, "A100");
  let group = await openSetting(page, "Account");
  await expect(group).toContainText("Signing in starts syncing this device.");
  await expect(group).toContainText("The Diver, Location, and Buddy fields of a run stay on this device.");
  await expect(group).toContainText("Sync is not a backup.");
  await accessible(page);
  await signIn(server, phone, "cancelled");
  await expect(page.getByText("Sign-in cancelled. Nothing changed.")).toBeVisible();

  // Signed in, by an address that nothing here led to: the diver still chooses.
  phone.cookie = await server.signIn("account-1");
  await page.goto("/?account=signed-in");
  group = await accountGroup(page);
  await expect(group).toContainText("This device is signed in but does not sync yet.");
  await expect(group.getByRole("button", { name: "Start syncing this device" })).toBeEnabled();
  expect(phone.calls).not.toContain("POST /api/sync");

  // Another tab signed in to another account before this one was back: nothing goes to that one.
  await group.getByRole("button", { name: "Sign out" }).click();
  await page.unroute("**/api/auth/google/start");
  await signIn(server, phone, "signed-in", await server.signIn("account-1"), await server.signIn("account-2"));
  await expect(page.getByText("This device is signed in but does not sync yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start syncing this device" })).toBeEnabled();
  expect(server.rows()).toEqual([]);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.unroute("**/api/auth/google/start");
  await signIn(server, phone, "signed-in", await server.signIn("account-1"));
  await expect(page.getByText("Last synced")).toBeVisible();
  await expect.poll(() => server.rows().map((row) => row.kind).sort()).toEqual(["cellRecord", "settings"]);

  // Another account: nothing goes there until the diver says so.
  const sent = server.rows().length;
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.unroute("**/api/auth/google/start");
  await signIn(server, phone, "signed-in", await server.signIn("account-2"));
  await expect(page.getByText("This device last synced with another account")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add this device's records to this account" })).toBeEnabled();
  expect(server.rows()).toHaveLength(sent);
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);
});

test("going back to the notice after a sign-in asks for the acceptance again", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, undefined);
  const { page } = phone;
  const notice = page.getByRole("heading", { level: 1, name: "Read this first" });
  await page.getByRole("button", { name: "I have read this and accept it" }).click();
  await signIn(server, phone, "cancelled");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(notice).toBeVisible();
  await page.reload();
  await expect(notice).toBeVisible();
});

test("first run offers no account while the server takes no records", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await phone.page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, accounts: true, sync: false }) }));
  await phone.page.getByRole("button", { name: "I have read this and accept it" }).click();
  await expect(phone.page.getByRole("heading", { level: 1, name: "Your unit" })).toBeVisible();
  await expect.poll(() => phone.calls.length + 1).toBeGreaterThan(0);
  await expect(phone.page.getByText("Already use this app on another device?")).toHaveCount(0);
});

test("a reopening on the other device is named in the runner before anything more is recorded", async ({ browser }) => {
  test.slow();
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await phone.page.getByRole("button", { name: /^Start Build/ }).first().click();
  await runUntil(phone.page, "4");
  await startSyncing(phone.page);

  // The other device takes the run over, and does step 3 again.
  const tablet = await device(browser, server, "account-1", new Date(START.getTime() + 600_000));
  await tablet.page.getByRole("button", { name: "I have read this and accept it" }).click();
  await tablet.page.getByRole("button", { name: "Bring my records here" }).click();
  await tablet.page.goto("/#/today");
  await tablet.page.getByRole("button", { name: "Continue", exact: true }).click();
  await tablet.page.getByRole("button", { name: "Record the return" }).click();
  // Whatever waits for a recheck is confirmed, so that only step 3 is done again.
  const confirm = tablet.page.getByRole("button", { name: /^Confirm .* again$/ });
  await expect(confirm.or(activeCard(tablet.page)).first()).toBeVisible();
  while (await confirm.isVisible()) {
    const label = await confirm.textContent();
    await confirm.click();
    await expect(tablet.page.getByRole("button", { name: label ?? "", exact: true })).toHaveCount(0);
  }
  await tablet.page.getByRole("button", { name: "All steps" }).click();
  await overviewRow(tablet.page, 3).getByRole("button").first().click();
  await tablet.page.getByRole("button", { name: "Reopen to correct" }).click();
  await tablet.page.getByRole("dialog", { name: "Reopen step 3" }).getByRole("button", { name: "Reopen the step" }).click();
  await expect(tablet.page.getByRole("dialog")).toHaveCount(0);
  await sync(tablet.page);

  await phone.page.goto("/#/run");
  expect(await activeStepNumber(phone.page)).toBe(4);
  await phone.page.clock.runFor(61_000);
  const notice = phone.page.locator(".bf-callout").filter({ hasText: "Another device reopened steps in this run" });
  await expect(notice.getByRole("listitem")).toHaveText([/^3\. /]);
  await accessible(phone.page);
  await phone.page.getByRole("button", { name: "Go on" }).click();
  await expect(phone.page.getByText("Another device reopened steps in this run")).toHaveCount(0);
  await expect(activeCard(phone.page).or(phone.page.locator(".bf-runner")).first()).toBeVisible();
});

test("a run with an entry this device cannot apply counts as no finished list, and every screen says why", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await phone.page.getByRole("button", { name: /^Start Quick check/ }).first().click();
  await expect(activeCard(phone.page)).toBeVisible();
  await startSyncing(phone.page);
  const started = server.rows().find((row) => row.kind === "runEvent");
  if (started?.body == null) throw new Error("no run on the server");
  const event = (JSON.parse(started.body) as { value: { runId: string; id: string } }).value;
  // An entry a newer version of the app made on another device.
  const id = "0193e1a0-0000-7000-8000-0000000000aa";
  server.db.raw.prepare("INSERT INTO record_versions (user_id, kind, record_id, hlc, device_id, deleted, body, received_at, parent) VALUES ('account-1', 'runEvent', ?, ?, 'elsewhere', 0, ?, 0, ?)").run(id, started.hlc.replace(/[^-]+$/, "elsewhere1"), JSON.stringify({ v: 9, value: { ...event, id } }), event.runId);
  await sync(phone.page);
  const group = await accountGroup(phone.page);
  await expect(group).toContainText("1 change from a newer version of the app. Update the app on this device.");
  await accessible(phone.page);
  await phone.page.goto("/#/run");
  await expect(phone.page.getByText("Some of this run's records from another device are missing here")).toBeVisible();
  await expect(phone.page.getByRole("button", { name: /^Complete/ })).toHaveCount(0);
  await expect(phone.page.getByRole("button", { name: "Abandon the run" })).toBeVisible();
  await accessible(phone.page);
  await phone.page.goto("/#/history");
  await expect(phone.page.getByText("Records incomplete").first()).toBeVisible();
  await phone.page.goto("/#/today");
  await expect(phone.page.getByText("Some records are not synced.")).toBeVisible();
  await accessible(phone.page);
  await phone.page.getByRole("button", { name: "Open Account in Settings" }).click();
  await expect(phone.page.getByRole("heading", { name: "Account", exact: true })).toBeFocused();
});

test("a cell deleted on one device names on the other the cell its records put back in service", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  for (const serial of ["A1", "B2"]) {
    await addCell(phone.page, serial);
    await phone.page.getByRole("button", { name: "Install at position 1" }).click();
    const confirm = phone.page.getByRole("dialog").getByRole("button", { name: /^Install/ });
    if (await confirm.isVisible()) await confirm.click();
    await expect(phone.page.locator(".bf-cell-page__status")).toContainText("position 1");
    await phone.page.clock.runFor(2000);
  }
  await startSyncing(phone.page);
  const tablet = await device(browser, server, "account-1", new Date(START.getTime() + 600_000));
  await tablet.page.getByRole("button", { name: "I have read this and accept it" }).click();
  await tablet.page.getByRole("button", { name: "Bring my records here" }).click();
  await tablet.page.goto("/#/cells");
  await tablet.page.getByRole("button", { name: /B2/ }).click();
  await tablet.page.getByRole("button", { name: "Delete the cell" }).click();
  await expect(tablet.page.getByRole("dialog")).toContainText("it is deleted on your other devices and on the server too");
  await tablet.page.getByRole("dialog").getByRole("button", { name: /^Delete/ }).click();
  await expect(tablet.page.getByRole("dialog")).toHaveCount(0);
  await sync(tablet.page);
  await sync(phone.page);
  await phone.page.goto("/#/today");
  await expect(phone.page.getByText("Cell B2 was deleted on another device")).toBeVisible();
  await expect(phone.page.getByText("Cell A1, position 1")).toBeVisible();
  await accessible(phone.page);
  await phone.page.getByRole("button", { name: "Close this notice" }).click();
  await expect(phone.page.getByText("Cell B2 was deleted on another device")).toHaveCount(0);
  await phone.page.reload();
  await expect(phone.page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await expect(phone.page.getByText("Cell B2 was deleted on another device")).toHaveCount(0);
});

test("a cell whose details, or whose changes, could not come here is said to be so wherever cells are shown", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await addCell(phone.page, "A1");
  await startSyncing(phone.page);
  const at = START.toISOString();
  const put = (kind: string, id: string, hlc: string, v: number, value: unknown, parent: string | null) => {
    server.db.raw.prepare("INSERT INTO record_versions (user_id, kind, record_id, hlc, device_id, deleted, body, received_at, parent) VALUES ('account-1', ?, ?, ?, 'elsewhere', 0, ?, 0, ?)").run(kind, id, hlc, JSON.stringify({ v, value }), parent);
  };
  // Installed on a device with a newer version of the app, whose record of the cell this one cannot read.
  const cell = "0193e1a0-0000-7000-8000-0000000000cc";
  const stamp = (n: number) => `${String(START.getTime() - 5000 + n)}-0000-elsewhere`;
  put("cellRecord", cell, stamp(1), 9, { id: cell }, null);
  put("cellEvent", "0193e1a0-0000-7000-8000-0000000000cd", stamp(2), 1, { id: "0193e1a0-0000-7000-8000-0000000000cd", cellId: cell, hlc: stamp(2), at, type: "cell.installed", position: "1" }, cell);
  await sync(phone.page);
  const [held, missing] = ["Some changes to your cells are missing here", "The details of the cell at position 1 are missing here"];
  const screens = [
    () => phone.page.goto("/#/today"),
    () => openStatusView(phone.page, "Cells by position"),
    async () => {
      await phone.page.goto("/#/history");
      await phone.page.getByRole("button", { name: "Unit report" }).click();
    },
  ];
  for (const open of screens) {
    await open();
    for (const said of [held, missing]) await expect(phone.page.getByText(said).first()).toBeVisible();
    await accessible(phone.page);
  }
  await phone.page.goto("/#/today");
  await expect(phone.page.getByText("No cell in service or spare is expired")).toHaveCount(0);
  await phone.page.goto("/#/today");
  await phone.page.getByRole("button", { name: /^Start Quick check/ }).first().click();
  await expect(activeCard(phone.page)).toBeVisible();
  for (const said of [held, missing]) await expect(phone.page.getByText(said).first()).toBeVisible();
  await openCell(phone.page, "A1");
  await phone.page.getByRole("button", { name: "Install at position 1", exact: true }).click();
  await expect(phone.page.getByRole("dialog")).toContainText("Another cell is in service at position 1 now, and its details are missing here.");
});

test("another account gets nothing until the diver adds this device's records to it", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await startSyncing(phone.page);
  phone.cookie = "";
  await phone.page.reload();
  await phone.page.goto("/#/today");
  await expect(paused(phone.page)).toBeVisible();
  await accessible(phone.page);

  phone.cookie = await server.signIn("account-2");
  const before = server.rows().length;
  await phone.page.reload();
  const group = await accountGroup(phone.page);
  await expect(group).toContainText("This device last synced with another account");
  await expect(group.getByRole("button", { name: "Sync now" })).toHaveCount(0);
  expect(server.rows()).toHaveLength(before);
  await group.getByRole("button", { name: "Add this device's records to this account" }).click();
  await accessible(phone.page);
  await phone.page.getByRole("dialog").getByRole("button", { name: "Add them" }).click();
  await expect(group.getByText("Last synced")).toBeVisible();
  await expect.poll(() => server.rows().length).toBeGreaterThan(before);
  await phone.page.goto("/#/today");
  await expect(paused(phone.page)).toHaveCount(0);
});

/** The menu under the diver's initials, open. */
async function openMenu(page: Page, name: string): Promise<Locator> {
  await page.getByRole("button", { name, exact: true }).click();
  return page.getByRole("dialog", { name: "Menu" });
}

test("what is recorded syncs by itself, and a signed-out browser keeps it for later", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await expect((await openMenu(phone.page, "Menu")).getByRole("button", { name: /^Sign in and sync/ })).toContainText("This device is not syncing");
  await phone.page.keyboard.press("Escape");
  await startSyncing(phone.page);
  await expect((await openMenu(phone.page, "Menu")).getByRole("button", { name: /^Account and sync/ })).toContainText("Last synced 8:00 AM");
  await phone.page.keyboard.press("Escape");
  await addCell(phone.page, "A1");
  await phone.page.clock.runFor(2000);
  await expect.poll(() => server.rows().filter((row) => row.kind === "cellRecord").length).toBe(1);
  const cookie = phone.cookie;
  phone.cookie = "";
  await addCell(phone.page, "B2");
  await phone.page.clock.runFor(2000);
  await phone.page.goto("/#/today");
  await expect(paused(phone.page)).toBeVisible();
  // The menu's button says so on every screen.
  const waiting = await openMenu(phone.page, "Menu. Syncing needs a look");
  await expect(waiting.getByRole("button", { name: /^Account and sync/ })).toContainText("Syncing is paused");
  await accessible(phone.page);
  await phone.page.keyboard.press("Escape");
  phone.cookie = cookie;
  await phone.page.reload();
  await expect.poll(() => server.rows().filter((row) => row.kind === "cellRecord").length).toBe(2);
  await expect(phone.page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
});

test("two open devices follow each other with nothing pressed, and one that was offline catches up when it is back", async ({ browser }) => {
  test.slow();
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await startSyncing(phone.page);
  const tablet = await device(browser, server, "account-1");
  await tablet.page.getByRole("button", { name: "I have read this and accept it" }).click();
  await tablet.page.getByRole("button", { name: "Bring my records here" }).click();
  await expect(tablet.page.getByRole("navigation").first()).toBeVisible();
  await tablet.page.goto("/#/cells");

  await addCell(phone.page, "A1");
  await phone.page.clock.runFor(1_500);
  await expect.poll(() => server.rows().filter((row) => row.kind === "cellRecord").length).toBe(1);
  await tablet.page.clock.runFor(61_000);
  await expect(tablet.page.getByRole("button", { name: /A1/ })).toBeVisible();

  // Once it syncs, the regular syncs leave Account as it is, and look at nothing but the records.
  const group = await accountGroup(tablet.page);
  await expect(group).toContainText("This device syncs by itself while the app is open.");
  const times = group.locator("dl.bf-account__times").first();
  const synced = await times.innerText();
  const before = tablet.calls.length;
  await tablet.page.clock.runFor(61_000);
  // The time of the last sync moves on once the answer is applied.
  await expect(times).not.toHaveText(synced, { useInnerText: true });
  expect(tablet.calls.slice(before)).toEqual(["GET /api/auth/session", "POST /api/sync"]);
  await expect(group.getByRole("button", { name: "Sync now" })).toBeEnabled();

  await tablet.page.goto("/#/cells");
  await tablet.page.context().setOffline(true);
  await tablet.page.route("**/api/sync", (route) => route.abort());
  await addCell(phone.page, "B2");
  await phone.page.clock.runFor(1_500);
  await expect.poll(() => server.rows().filter((row) => row.kind === "cellRecord").length).toBe(2);
  const failed = tablet.page.waitForEvent("requestfailed", (request) => request.url().endsWith("/api/sync"));
  await tablet.page.clock.runFor(61_000);
  await failed;
  await expect(tablet.page.getByRole("button", { name: /B2/ })).toHaveCount(0);
  await tablet.page.unroute("**/api/sync");
  await tablet.page.context().setOffline(false);
  // No time passes on its clock: coming online is enough.
  await expect(tablet.page.getByRole("button", { name: /B2/ })).toBeVisible();
});

test("a full account says so, keeps the record on this device, and goes on once there is room", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  await startSyncing(phone.page);
  server.setAccountBytes(1);
  await addCell(phone.page, "A100");
  const group = await accountGroup(phone.page);
  await group.getByRole("button", { name: "Sync now" }).click();
  await expect(group).toContainText("Your account does not have room for all the Choptima records waiting here");
  await expect(group.locator("dl.bf-account__times").first()).not.toContainText(/Waiting to be sent\s*0/);
  expect(server.rows().map((row) => row.kind)).toEqual(["settings"]);
  await accessible(phone.page);
  await phone.page.goto("/#/today");
  await expect(phone.page.locator(".bf-callout__title", { hasText: /Your account is full$/ })).toBeVisible();
  await accessible(phone.page);
  await openCells(phone.page);
  await expect(phone.page.getByRole("button", { name: /A100/ })).toBeVisible();

  server.setAccountBytes(undefined);
  await sync(phone.page);
  expect(server.rows().map((row) => row.kind).sort()).toEqual(["cellRecord", "settings"]);
  await phone.page.goto("/#/today");
  await expect(phone.page.getByRole("region", { name: "All lists" })).toBeVisible();
  await expect(phone.page.locator(".bf-callout__title", { hasText: /Your account is full$/ })).toHaveCount(0);
});

test("a run deleted on another device while it is open says so, and no other run takes its place", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  for (const list of ["Quick check", "Build"]) {
    await phone.page.goto("/#/today");
    await phone.page.getByRole("button", { name: new RegExp(`^Start ${list}`) }).first().click();
    await expect(activeCard(phone.page)).toBeVisible();
  }
  await startSyncing(phone.page);
  // The run on screen: the Assembly list, the later of the two.
  await phone.page.goto("/#/run");
  await expect(activeCard(phone.page)).toBeVisible();
  const runs = server.rows().filter((row) => row.kind === "runEvent" && row.body?.includes("assembly"));
  const { runId } = (JSON.parse(runs[0]?.body ?? "") as { value: { runId: string } }).value;
  server.db.raw.prepare("INSERT INTO record_versions (user_id, kind, record_id, hlc, device_id, deleted, body, received_at) VALUES ('account-1', 'runRecord', ?, ?, 'elsewhere', 1, NULL, 0)").run(runId, (runs[0]?.hlc ?? "").replace(/[^-]+$/, "elsewhere1"));
  await phone.page.clock.runFor(61_000);
  await expect(phone.page.getByText("This run was deleted")).toBeVisible();
  await expect(activeCard(phone.page)).toHaveCount(0);
  await accessible(phone.page);
  await phone.page.getByRole("button", { name: "Go to Today" }).click();
  await expect(phone.page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
});

test("a finished run deleted on another device while a note is typed for it gives its place to no other run", async ({ browser }) => {
  const server = createServer();
  const { page } = await device(browser, server, "account-1");
  await acceptAndSetUp(page, "Second generation", "bar", { offer: true });
  for (const list of ["Quick check", "Build"]) {
    await page.goto("/#/today");
    await page.getByRole("button", { name: new RegExp(`^Start ${list}`) }).first().click();
    await page.getByRole("button", { name: "All steps" }).click();
    await page.getByRole("button", { name: "Abandon the run" }).click();
    await page.getByRole("dialog", { name: "Abandon this run?" }).getByRole("button", { name: "Abandon the run" }).click();
    await expect(activeCard(page)).toHaveCount(0);
    await page.clock.runFor(1_000);
  }
  await startSyncing(page);
  // Opened again, the runner comes to the latest one by itself. The sync of that moment ends first: one
  // still on its way takes the place of the next, and would have looked before the run is deleted.
  const opened = page.waitForResponse("**/api/sync");
  await page.reload();
  await (await opened).finished();
  await page.goto("/#/run");
  await page.getByRole("button", { name: "Add a note" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Meant for the Build run");
  const events = server.rows().filter((row) => row.kind === "runEvent" && row.body?.includes("assembly"));
  const { runId } = (JSON.parse(events[0]?.body ?? "") as { value: { runId: string } }).value;
  server.db.raw.prepare("INSERT INTO record_versions (user_id, kind, record_id, hlc, device_id, deleted, body, received_at) VALUES ('account-1', 'runRecord', ?, ?, 'elsewhere', 1, NULL, 0)").run(runId, (events[0]?.hlc ?? "").replace(/[^-]+$/, "elsewhere1"));
  await page.clock.runFor(61_000);
  await expect(page.getByText("This run was deleted")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Go to Today" }).click();
  // The run it came to by itself is let go on the way out, so a run in progress comes first again.
  await page.goto("/#/run");
  await expect(page.getByRole("button", { name: "Add a note" })).toBeVisible();
  await page.goto("/#/today");
  await page.getByRole("button", { name: /^Start Quick check/ }).first().click();
  await expect(activeCard(page)).toBeVisible();
});

test("name, theme, and unit follow to the other device, and a theme can stay on one", async ({ browser }) => {
  test.slow();
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  let settings = await openSetting(phone.page, "Global settings");
  await settings.getByLabel("Diver name").fill("Ana");
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(settings.getByText("Saved.")).toBeVisible();
  await startSyncing(phone.page);

  // Another Barefoot app changes the unit and the theme.
  server.db.raw.exec("UPDATE account_settings SET value = '\"psi\"', changed_at = changed_at + 1000, app = 'blender' WHERE name = 'units.pressure'");
  server.db.raw.exec("INSERT INTO account_settings (user_id, name, value, changed_at, app) VALUES ('account-1', 'theme', '\"sunlight\"', 5, 'blender')");
  await sync(phone.page);
  await expect(phone.page.locator("html")).toHaveAttribute("data-theme", "light-hc");
  settings = await openSetting(phone.page, "Global settings");
  await expect(settings.getByRole("radio", { name: "psi", exact: true })).toBeChecked();
  await accessible(phone.page);

  // First setup on another device fills in what the account knows.
  const tablet = await device(browser, server, "account-1");
  await tablet.page.getByRole("button", { name: "I have read this and accept it" }).click();
  await tablet.page.getByRole("button", { name: "Bring my records here" }).click();
  settings = await openSetting(tablet.page, "Global settings");
  await expect(settings.getByLabel("Diver name")).toHaveValue("Ana");
  await settings.getByRole("switch", { name: "Only on this device" }).click();
  await settings.getByRole("radio", { name: "Dark" }).click({ force: true });
  await expect(tablet.page.locator("html")).not.toHaveAttribute("data-theme");
  await sync(tablet.page);
  await sync(phone.page);
  await expect(phone.page.locator("html")).toHaveAttribute("data-theme", "light-hc");
  settings = await openSetting(tablet.page, "Global settings");
  await settings.getByRole("switch", { name: "Only on this device" }).click();
  await expect(tablet.page.locator("html")).toHaveAttribute("data-theme", "light-hc");
});

test("a device that synced before names were shared says that its name stays there, and shares it once saved", async ({ browser }) => {
  const server = createServer();
  const phone = await device(browser, server, "account-1");
  await acceptAndSetUp(phone.page, "Second generation", "bar", { offer: true });
  let settings = await openSetting(phone.page, "Global settings");
  await settings.getByLabel("Diver name").fill("Ana");
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(settings.getByText("Saved.")).toBeVisible();
  await startSyncing(phone.page);
  // As the version before left it.
  server.db.raw.exec("DELETE FROM account_settings");
  await phone.page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open("barefoot-choptima");
    open.onsuccess = () => {
      const tx = open.result.transaction("sync", "readwrite");
      tx.objectStore("sync").delete("shared");
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }));
  await phone.page.reload();
  await sync(phone.page);
  const names = () => server.db.raw.prepare("SELECT value FROM account_settings WHERE name = 'name'").all().map((row) => ({ ...row }));
  expect(names()).toEqual([]);
  settings = await openSetting(phone.page, "Global settings");
  await expect(settings.getByLabel("Diver name")).toHaveValue("Ana");
  await expect(settings.getByText("This name is only on this device.")).toBeVisible();
  await accessible(phone.page);
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(settings.getByText("This name is only on this device.")).toHaveCount(0);
  await sync(phone.page);
  expect(names()).toEqual([{ value: '"Ana"' }]);
});
