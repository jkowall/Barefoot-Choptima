import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page, type Request, type Route } from "@playwright/test";
import { acceptAndSetUp, openFresh, openSetting, START } from "./app";

/**
 * Settings: Account. The preview server has no Worker, so by default `/api/health` is not the
 * Worker's answer and accounts read as not available, as in every build today. The other tests
 * route `/api/*` to a fake that answers as the Worker does (documentation/backend.md).
 */

interface FakeAccount {
  accounts: boolean;
  signedIn: boolean;
  /** The session the browser's cookie carries. Another tab signing in changes it. */
  sessionId: string;
  accountId: string;
  /** Whether the session's last sign-in is recent enough to link a method or delete the account. */
  confirmed: boolean;
  /** What signing in again ends as. */
  confirmsAs: "confirmed" | "confirm-other";
  /** When set, the next request to this "METHOD /path" is answered by it instead (once). */
  readonly once: Map<string, (route: Route) => Promise<void>>;
  providers: string[];
  /** The address each provider gave, the choice stored, and every choice sent. */
  emails: Record<string, string>;
  wanted: boolean | null;
  readonly choices: unknown[];
  sessions: { id: string; client: string; createdAt: number; lastSeenAt: number; expiresAt: number; current: boolean }[];
  /** Every request the fake answered, as "METHOD /path", with the Origin it carried. */
  readonly calls: { readonly call: string; readonly origin: string | null }[];
}

const DAY = 86_400_000;
const now = START.getTime();

function signedInAccount(): FakeAccount {
  return {
    accounts: true,
    signedIn: true,
    sessionId: "s-this",
    accountId: "a-this",
    confirmed: true,
    confirmsAs: "confirmed",
    once: new Map(),
    providers: ["google"],
    emails: { google: "sam@dive.example" },
    wanted: true,
    choices: [],
    sessions: [
      { id: "s-this", client: "web", createdAt: now - 2 * DAY, lastSeenAt: now - 3_600_000, expiresAt: now + 88 * DAY, current: true },
      { id: "s-other", client: "web", createdAt: now - 10 * DAY, lastSeenAt: now - 5 * DAY, expiresAt: now + 80 * DAY, current: false },
    ],
    calls: [],
  };
}

/** Another tab signs this browser in to account B, replacing the shared cookie. */
function switchToAccountB(account: FakeAccount): void {
  account.sessionId = "s-b";
  account.accountId = "a-b";
  account.providers = ["apple"];
  account.sessions = [{ id: "s-b", client: "web", createdAt: now - DAY, lastSeenAt: now - DAY, expiresAt: now + 89 * DAY, current: true }];
}

async function fakeApi(page: Page, account: FakeAccount): Promise<void> {
  await page.route("**/api/**", async (route: Route, request: Request) => {
    const url = new URL(request.url());
    const method = request.method();
    account.calls.push({ call: `${method} ${url.pathname}${url.search}`, origin: await request.headerValue("origin") });
    const reply = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json; charset=utf-8", body: JSON.stringify(body) });
    const path = url.pathname;
    const override = account.once.get(`${method} ${path}`);
    if (override !== undefined) {
      account.once.delete(`${method} ${path}`);
      return override(route);
    }
    // Every account write names the session the screen showed; the Worker refuses another.
    const shown = await request.headerValue("x-choptima-session");
    const write = method !== "GET" && !/\/start$/.test(path);
    if (path === "/api/health") return reply({ ok: true, accounts: account.accounts, sync: false });
    if (!account.accounts) return reply({ error: "accounts-disabled" }, 503);
    const start = /^\/api\/auth\/(google|apple)\/start$/.exec(path);
    if (start !== null && method === "GET") {
      // The provider is skipped: the fake signs in or links at once and sends the browser back.
      const provider = start[1] ?? "";
      if (url.searchParams.get("confirm") === "1") {
        if (url.searchParams.get("session") !== account.sessionId) return route.fulfill({ status: 303, headers: { location: "/?account=session-changed" } });
        if (account.confirmsAs === "confirmed") account.confirmed = true;
        return route.fulfill({ status: 303, headers: { location: `/?account=${account.confirmsAs}` } });
      }
      if (url.searchParams.get("link") === "1") {
        // As the Worker: a link starts only for the session the screen showed.
        if (url.searchParams.get("session") !== account.sessionId) return route.fulfill({ status: 303, headers: { location: "/?account=session-changed" } });
        if (!account.confirmed) return route.fulfill({ status: 303, headers: { location: "/?account=confirm-first" } });
        if (!account.providers.includes(provider)) account.providers.push(provider);
        return route.fulfill({ status: 303, headers: { location: "/?account=linked" } });
      }
      account.signedIn = true;
      account.providers = [provider];
      account.sessions = signedInAccount().sessions.slice(0, 1);
      return route.fulfill({ status: 303, headers: { location: `/?account=signed-in&session=${account.sessionId}` } });
    }
    if (path === "/api/auth/session") return reply(account.signedIn ? { signedIn: true, sessionId: account.sessionId, accountId: account.accountId, confirmed: account.confirmed, providers: account.providers } : { signedIn: false });
    if (write && account.signedIn && shown !== account.sessionId) return reply({ error: "session-changed" }, 409);
    if (path === "/api/auth/signout" && method === "POST") {
      account.signedIn = false;
      return reply({ signedIn: false });
    }
    if (!account.signedIn) return reply({ error: "signed-out" }, 401);
    if (path === "/api/account" && method === "DELETE") {
      if (!account.confirmed) return reply({ error: "confirm-first" }, 403);
      account.signedIn = false;
      account.providers = [];
      account.sessions = [];
      return reply({ deleted: true });
    }
    if (path === "/api/account/sessions" && method === "GET") return reply({ sessions: account.sessions });
    if (path === "/api/account/email/choice" && method === "POST") {
      const choice = request.postDataJSON() as { readonly wanted: boolean };
      account.choices.push(choice);
      account.wanted = choice.wanted;
    }
    if (path.startsWith("/api/account/email")) {
      if (shown !== account.sessionId) return reply({ error: "session-changed" }, 409);
      const addresses = account.providers.flatMap((provider) => (account.emails[provider] === undefined ? [] : [{ provider, email: account.emails[provider], verified: true, relay: account.emails[provider].endsWith("@privaterelay.appleid.com") }]));
      return reply({ addresses, used: addresses[0]?.provider ?? null, wanted: account.wanted });
    }
    const session = /^\/api\/account\/sessions\/(.+)$/.exec(path);
    if (session !== null && method === "DELETE") {
      account.sessions = account.sessions.filter((entry) => entry.id !== session[1]);
      return reply({ revoked: true });
    }
    return reply({ error: "not-found" }, 404);
  });
}

async function openAccount(page: Page): Promise<ReturnType<Page["getByRole"]>> {
  await openSetting(page, "Account");
  return page.getByRole("region", { name: "Account" });
}

/** The row of a sign-in method, not the row of the address it gave. */
const method = (account: Locator, name: string) => account.getByRole("listitem").filter({ hasText: new RegExp(`^${name}(Linked|Not linked)`) });

test("with accounts off, the Account group says they are not available and offers nothing to press", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(`${request.method()} ${new URL(request.url()).pathname}`); });
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(account).toContainText("Accounts are not available yet. The app works fully without one.");
  await expect(account.getByRole("button")).toHaveCount(0);
  await expect(account.getByRole("link")).toHaveCount(0);
  // Only the health check: no session is asked for while accounts are off.
  expect(requests).toContain("GET /api/health");
  expect(requests.every((entry) => entry === "GET /api/health")).toBe(true);
});

test("with the Worker answering that accounts are off, the group offers nothing to press", async ({ page }) => {
  const fake = { ...signedInAccount(), accounts: false };
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(account).toContainText("Accounts are not available yet.");
  await expect(account.getByRole("button")).toHaveCount(0);
  // First run asks once, and this group asks again. Neither asks for a session.
  expect(new Set(fake.calls.map((entry) => entry.call))).toEqual(new Set(["GET /api/health"]));
});

test("signed out: signing in goes to the Worker and comes back to Settings with one message", async ({ page }) => {
  const fake: FakeAccount = { ...signedInAccount(), signedIn: false, providers: [], sessions: [] };
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(account).toContainText("An account is optional.");
  await expect(account).toContainText("Signing in does not copy, back up, or sync your records.");
  await expect(account.getByRole("button", { name: "Sign in with Apple" })).toBeVisible();
  // No sign-in button is the gold primary action.
  await expect(account.locator(".bf-button--primary")).toHaveCount(0);

  await account.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page).toHaveURL(/\/#\/settings$/);
  expect(fake.calls.some((entry) => entry.call === "GET /api/auth/google/start")).toBe(true);
  const back = page.getByRole("region", { name: "Account" });
  await expect(back.getByRole("alert")).toHaveText(/Signed in\./);
  await expect(page.getByRole("main")).toContainText("Signed in on this browser.");
  await expect(back.getByRole("button", { name: "Link Apple" })).toBeVisible();

  // The address is clean, so a reload shows the account without the message.
  await page.reload();
  await expect(page.getByRole("button", { name: "Account Signed in", exact: true })).toBeVisible();
  await openAccount(page);
  await expect(page.getByRole("main")).toContainText("Signed in on this browser.");
  await expect(page.getByRole("region", { name: "Account" }).getByRole("alert")).toHaveCount(0);
});

test("an outcome in the address is shown once, then taken out of the address", async ({ page }) => {
  await fakeApi(page, { ...signedInAccount(), signedIn: false, providers: [], sessions: [] });
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/?account=expired");
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeFocused();
  const account = page.getByRole("region", { name: "Account" });
  await expect(account.getByRole("alert")).toHaveText(/That sign-in can no longer finish\. .* Nothing changed\./);
  await expect(account.locator('.bf-callout[data-tone="caution"]')).toHaveCount(1);
  expect(new URL(page.url()).search).toBe("");
  // Another screen and back: the message is not shown again.
  await page.goto("/#/cells");
  await openAccount(page);
  await expect(page.getByRole("region", { name: "Account" })).toContainText("An account is optional.");
  await expect(page.getByRole("region", { name: "Account" }).getByRole("alert")).toHaveCount(0);
});

test("a start the Worker could not send to the provider comes back with an outcome the group shows", async ({ page }) => {
  await fakeApi(page, { ...signedInAccount(), signedIn: false, providers: [], sessions: [] });
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/?account=rate-limited");
  const account = page.getByRole("region", { name: "Account" });
  await expect(account.getByRole("alert")).toHaveText(/Too many sign-in attempts from this connection\. Nothing changed\./);
  await page.goto("/?account=unavailable");
  await expect(page.getByRole("region", { name: "Account" }).getByRole("alert")).toHaveText(/Sign-in with that provider is not available right now\. Nothing changed\./);
});

test("an address that starts with two slashes still opens the app and shows the outcome", async ({ page }) => {
  await fakeApi(page, { ...signedInAccount(), signedIn: false, providers: [], sessions: [] });
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}//example.org?account=signed-in`);
  await expect(page.getByRole("region", { name: "Account" }).getByRole("alert")).toHaveText(/Signed in\./);
  expect(new URL(page.url()).origin).toBe(origin);
  expect(new URL(page.url()).pathname).toBe("/example.org");
  expect(new URL(page.url()).search).toBe("");
  expect(errors).toEqual([]);
});

test("signed in: linked methods, sessions with the current one marked, ending another session, and signing out", async ({ page }) => {
  const fake = signedInAccount();
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(page.getByRole("main")).toContainText("Signed in on this browser.");
  const google = method(account, "Google");
  await expect(google).toContainText("Linked");
  await expect(account.getByRole("button", { name: "Unlink Google" })).toHaveCount(0);
  await expect(account).toContainText("The last sign-in method cannot be unlinked.");
  await expect(method(account, "Apple")).toContainText("Not linked");

  const sessions = account.getByRole("listitem").filter({ hasText: "Last used" });
  await expect(sessions).toHaveCount(2);
  await expect(sessions.filter({ hasText: "Choptima in this browser" })).toHaveCount(1);
  await expect(sessions.filter({ hasText: "Choptima in this browser" }).getByRole("button")).toHaveCount(0);
  await sessions.filter({ hasNotText: "Choptima in this browser" }).getByRole("button", { name: "End this session" }).click();
  await expect(account.getByRole("alert")).toHaveText(/The session is ended\./);
  await expect(account.getByRole("listitem").filter({ hasText: "Last used" })).toHaveCount(1);
  // The pressed control is gone: the focus is on the group's heading.
  await expect(page.getByRole("heading", { level: 1, name: "Account", exact: true })).toBeFocused();

  await account.getByRole("button", { name: "Sign out" }).click();
  await expect(account.getByRole("alert")).toHaveText(/Signed out of Choptima\. Records on this device stay\./);
  await expect(account.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Account", exact: true })).toBeFocused();

  // Every write carried the app's own origin, which the Worker checks.
  const origin = new URL(page.url()).origin;
  const writes = fake.calls.filter((entry) => !entry.call.startsWith("GET "));
  expect(writes.map((entry) => entry.call)).toEqual(["DELETE /api/account/sessions/s-other", "POST /api/auth/signout"]);
  expect(writes.every((entry) => entry.origin === origin)).toBe(true);
});

test("each result mounts its own alert, and the old controls stay out of reach until the account is read again", async ({ page }) => {
  const fake = signedInAccount();
  fake.sessions.push({ id: "s-third", client: "web", createdAt: now - 20 * DAY, lastSeenAt: now - 9 * DAY, expiresAt: now + 70 * DAY, current: false });
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  const others = account.getByRole("listitem").filter({ hasText: "Last used" }).filter({ hasNotText: "Choptima in this browser" });
  await expect(others).toHaveCount(2);
  await others.first().getByRole("button", { name: "End this session" }).click();
  await expect(account.getByRole("alert")).toHaveText(/The session is ended\./);
  const first = await account.getByRole("alert").elementHandle();

  // The next read of the account is held: meanwhile the group says it is reading, offers nothing.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  fake.once.set("GET /api/health", async (route) => {
    await held;
    await route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify({ ok: true, accounts: true, sync: false }) });
  });
  await others.first().getByRole("button", { name: "End this session" }).click();
  await expect(account.getByRole("status")).toHaveText("Reading the account from the server again.");
  await expect(account.getByRole("button")).toHaveCount(0);
  await expect(account.getByRole("alert")).toHaveText(/The session is ended\./);
  // The same words, in a new alert.
  expect(await first?.evaluate((node) => node.isConnected)).toBe(false);
  release();
  await expect(account.getByRole("listitem").filter({ hasText: "Last used" })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: "Account", exact: true })).toBeFocused();
});

test("going back to a page the browser kept shows no old controls until the account is read again", async ({ page }) => {
  const fake = signedInAccount();
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await account.getByRole("button", { name: "Delete the account" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete the account for all three apps?" });
  await expect(dialog).toBeVisible();
  switchToAccountB(fake);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  fake.once.set("GET /api/health", async (route) => {
    await held;
    await route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify({ ok: true, accounts: true, sync: false }) });
  });
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await expect(account.getByRole("status")).toHaveText("Reading the account from the server again.");
  await expect(account.getByRole("button")).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  release();
  // Account B, with its controls free and no confirmation left open from account A.
  await expect(method(account, "Google")).toContainText("Not linked");
  await expect(account.getByRole("button", { name: "Link Google" })).toBeEnabled();
  await expect(account.getByRole("button", { name: "Delete the account" })).toBeEnabled();
  await expect(dialog).toHaveCount(0);
});

test("a session that ends between the two reads shows the group signed out", async ({ page }) => {
  const fake = signedInAccount();
  fake.once.set("GET /api/account/sessions", (route) => route.fulfill({ status: 401, contentType: "application/json; charset=utf-8", body: JSON.stringify({ error: "signed-out" }) }));
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(account.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Signed in on this browser.");
});

test("a sign-in that changes between the two reads shows neither account, and can be read again", async ({ page }) => {
  const fake = signedInAccount();
  // The session read answers for account A; another tab signs in to B before the list is asked for.
  fake.once.set("GET /api/auth/session", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify({ signedIn: true, accountId: "a-this", sessionId: "s-this", providers: ["google"] }) });
    switchToAccountB(fake);
  });
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(account).toContainText("The sign-in changed while the account was being read");
  await expect(page.getByRole("main")).not.toContainText("Signed in on this browser.");
  await expect(account.getByRole("listitem")).toHaveCount(0);
  await expect(account.getByRole("button")).toHaveText(["Try again"]);
  await account.getByRole("button", { name: "Try again" }).click();
  await expect(method(account, "Apple")).toContainText("Linked");
  await expect(method(account, "Google")).toContainText("Not linked");
  await expect(account.getByRole("listitem").filter({ hasText: "Choptima in this browser" })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: "Account", exact: true })).toBeFocused();
});

test("a session list with a time no date can hold reads as a list that failed, and Settings stays up", async ({ page }) => {
  const fake = signedInAccount();
  fake.sessions[1] = { id: "s-other", client: "web", createdAt: 1e20, lastSeenAt: 1e20, expiresAt: 1e20, current: false };
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(account).toContainText("The list of sessions could not be read.");
  await expect(account.getByRole("button", { name: "Sign out" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("linking names the account shown; after another tab signed in to another account it links nothing and asks again", async ({ page }) => {
  const fake = signedInAccount();
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(account.getByRole("button", { name: "Link Apple" })).toBeVisible();
  switchToAccountB(fake);
  await account.getByRole("button", { name: "Link Apple" }).click();
  await expect(account.getByRole("alert")).toHaveText(/another tab since the account was shown, so nothing changed\. Check the account below and choose again\./);
  await expect(page).toHaveURL(/\/#\/settings$/);
  expect(fake.providers).toEqual(["apple"]);
  // The group shows account B now, and a link chosen for it goes through.
  await expect(method(account, "Apple")).toContainText("Linked");
  await account.getByRole("button", { name: "Link Google" }).click();
  await expect(account.getByRole("alert")).toHaveText(/The sign-in method is linked to the account that started the link\./);
  expect(fake.calls.map((entry) => entry.call).filter((call) => call.includes("/start"))).toEqual([
    "GET /api/auth/apple/start?link=1&session=s-this",
    "GET /api/auth/google/start?link=1&session=s-b",
  ]);
});

test("coming back from a provider while the server does not answer offers to ask again, not that accounts are off", async ({ page }) => {
  const fake = signedInAccount();
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  fake.once.set("GET /api/health", (route) => route.abort("connectionreset"));
  await page.goto("/?account=uncertain");
  const account = page.getByRole("region", { name: "Account" });
  await expect(account).toContainText("No answer from the account server");
  await expect(account).not.toContainText("Accounts are not available yet.");
  await account.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("main")).toContainText("Signed in on this browser.");
});

test("a write whose answer is lost says the outcome is unconfirmed, and the group can be read again", async ({ page }) => {
  const fake = signedInAccount();
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(page.getByRole("main")).toContainText("Signed in on this browser.");
  // The server ends the session, but the answer never arrives, and nor does the next health check.
  fake.once.set("DELETE /api/account/sessions/s-other", async (route) => {
    fake.sessions = fake.sessions.filter((entry) => entry.id !== "s-other");
    await route.abort("connectionreset");
  });
  fake.once.set("GET /api/health", (route) => route.abort("connectionreset"));
  await account.getByRole("button", { name: "End this session" }).click();
  await expect(account.getByRole("alert")).toHaveText(/did not answer, so whether this was done is unconfirmed\./);
  await expect(account).toContainText("No answer from the account server");
  await expect(account).not.toContainText("Accounts are not available yet.");
  await account.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("main")).toContainText("Signed in on this browser.");
  await expect(account.getByRole("listitem").filter({ hasText: "Last used" })).toHaveCount(1);
});

test("a delete confirmed after another tab signed in to another account deletes nothing, and asks again", async ({ page }) => {
  const fake = signedInAccount();
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await account.getByRole("button", { name: "Delete the account" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete the account for all three apps?" });
  await expect(dialog).toBeVisible();
  switchToAccountB(fake);
  await dialog.getByRole("button", { name: "Delete the account" }).click();
  await expect(account.getByRole("alert")).toHaveText(/another tab since the account was shown, so nothing was done\./);
  expect(fake.signedIn).toBe(true);
  // The group shows account B now; deleting it takes a new confirmation.
  await expect(method(account, "Apple")).toContainText("Linked");
  await expect(dialog).toBeHidden();
  await account.getByRole("button", { name: "Delete the account" }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Delete the account" }).click();
  await expect(account.getByRole("alert")).toHaveText(/The account is deleted for all three Barefoot apps\./);
  expect(fake.calls.filter((entry) => entry.call === "DELETE /api/account")).toHaveLength(2);
});

test("deleting the account asks first, with no gold button and the focus on Cancel, and leaves this device's records", async ({ page }) => {
  const fake = signedInAccount();
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await account.getByRole("button", { name: "Delete the account" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete the account for all three apps?" });
  await expect(dialog).toContainText("every record synced to it from any of the three apps are deleted from the server. This cannot be undone.");
  await expect(dialog).toContainText("Records on your devices stay as they are.");
  await expect(dialog.locator(".bf-button--primary")).toHaveCount(0);
  await expect(dialog.locator("[data-dialog-cancel]")).toBeFocused();

  // Cancel deletes nothing.
  await dialog.locator("[data-dialog-cancel]").click();
  await expect(dialog).toBeHidden();
  expect(fake.calls.some((entry) => entry.call === "DELETE /api/account")).toBe(false);

  await account.getByRole("button", { name: "Delete the account" }).click();
  await dialog.getByRole("button", { name: "Delete the account" }).click();
  await expect(account.getByRole("alert")).toHaveText(/The account is deleted for all three Barefoot apps\. Records on your devices stay\./);
  await expect(account.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  expect(fake.calls.filter((entry) => entry.call === "DELETE /api/account")).toHaveLength(1);
  // The settings record on this device is still there: the unit's screen shows its generation.
  await openSetting(page, "Unit and rig");
  await expect(page.getByRole("region", { name: "Unit and rig" }).getByRole("radio", { name: "Second generation" })).toBeChecked();
});

test("deleting the account after an older sign-in asks for a new one first, and then for the confirmation", async ({ page }) => {
  const fake = { ...signedInAccount(), confirmed: false };
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  const dialog = page.getByRole("dialog", { name: "Delete the account for all three apps?" });
  const ask = account.getByRole("alert").filter({ hasText: "Sign in again first" });
  await expect(ask).toHaveCount(0);
  await account.getByRole("button", { name: "Delete the account" }).click();
  await expect(ask).toContainText("need a sign-in from the last 10 minutes");
  await expect(dialog).toBeHidden();
  // Only a method that is linked can confirm the account, and nothing here is gold.
  await expect(account.getByRole("button", { name: /^Sign in again with/ })).toHaveText(["Sign in again with Google"]);
  await expect(account.locator(".bf-button--primary")).toHaveCount(0);

  await account.getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toHaveCount(0);
  expect(fake.calls.some((entry) => entry.call.startsWith("DELETE ") || entry.call.includes("/start"))).toBe(false);

  await account.getByRole("button", { name: "Delete the account" }).click();
  await account.getByRole("button", { name: "Sign in again with Google" }).click();
  await expect(account.getByRole("alert")).toHaveText(/You signed in again\. For the next 10 minutes/);
  await expect(page).toHaveURL(/\/#\/settings$/);
  expect(fake.calls.filter((entry) => entry.call.includes("/start")).map((entry) => entry.call)).toEqual(["GET /api/auth/google/start?confirm=1&session=s-this"]);
  // Signing in again deletes nothing by itself.
  expect(fake.signedIn).toBe(true);
  await account.getByRole("button", { name: "Delete the account" }).click();
  await dialog.getByRole("button", { name: "Delete the account" }).click();
  await expect(account.getByRole("alert")).toHaveText(/The account is deleted for all three Barefoot apps\./);
});

test("linking after an older sign-in asks for a new one first, and a sign-in of another account does not count", async ({ page }) => {
  const fake: FakeAccount = { ...signedInAccount(), confirmed: false, confirmsAs: "confirm-other" };
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  const again = account.getByRole("button", { name: "Sign in again with Google" });
  await account.getByRole("button", { name: "Link Apple" }).click();
  await again.click();
  await expect(account.getByRole("alert").filter({ hasText: "That sign-in is not linked to this account. Nothing changed." })).toBeVisible();
  expect(fake.providers).toEqual(["google"]);
  // It asks again at once, and this time the right one signs in.
  fake.confirmsAs = "confirmed";
  await again.click();
  await expect(account.getByRole("alert")).toHaveText(/You signed in again\./);
  await account.getByRole("button", { name: "Link Apple" }).click();
  await expect(account.getByRole("alert")).toHaveText(/The sign-in method is linked/);
  expect(fake.providers).toEqual(["google", "apple"]);
});

test("a sign-in that gets too old while the screen is open changes nothing, and asks for a new one", async ({ page }) => {
  const fake = signedInAccount();
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  const ask = account.getByRole("alert").filter({ hasText: "Sign in again first" });
  await account.getByRole("button", { name: "Delete the account" }).click();
  fake.confirmed = false;
  await page.getByRole("dialog").getByRole("button", { name: "Delete the account" }).click();
  await expect(account.getByRole("alert").filter({ hasText: "Nothing changed, because your last sign-in was not in the last 10 minutes." })).toBeVisible();
  await expect(ask).toBeVisible();
  expect(fake.signedIn).toBe(true);

  // The same for a link, which leaves the page and comes back.
  fake.confirmed = true;
  await page.reload();
  await openAccount(page);
  await expect(account.getByRole("button", { name: "Link Apple" })).toBeEnabled();
  fake.confirmed = false;
  await account.getByRole("button", { name: "Link Apple" }).click();
  await expect(account.getByRole("alert").filter({ hasText: "Nothing was linked, because your last sign-in was not in the last 10 minutes." })).toBeVisible();
  await expect(ask).toBeVisible();
  expect(fake.providers).toEqual(["google"]);
});

for (const theme of ["Dark", "Sunlight"] as const) {
  test(`the signed-in Account group and its delete confirmation pass WCAG 2.2 AA checks in the ${theme} theme`, async ({ page }) => {
    const fake = signedInAccount();
    await fakeApi(page, fake);
    await openFresh(page);
    await acceptAndSetUp(page, "Second generation");
    await openSetting(page, "Global settings");
    await page.getByRole("region", { name: "Global settings" }).getByRole("radio", { name: theme }).click({ force: true });
    const account = await openAccount(page);
    await expect(page.getByRole("main")).toContainText("Signed in on this browser.");
    const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
    const group = await new AxeBuilder({ page }).withTags(tags).include("main").analyze();
    expect(group.violations.map((violation) => violation.id)).toEqual([]);
    await account.getByRole("button", { name: "Delete the account" }).click();
    await expect(page.getByRole("dialog", { name: "Delete the account for all three apps?" })).toBeVisible();
    const dialog = await new AxeBuilder({ page }).withTags(tags).include("dialog").analyze();
    expect(dialog.violations.map((violation) => violation.id)).toEqual([]);
    await page.locator("[data-dialog-cancel]").click();
    fake.confirmed = false;
    await page.reload();
    await openAccount(page);
    await account.getByRole("button", { name: "Delete the account" }).click();
    await expect(account.getByRole("alert").filter({ hasText: "Sign in again first" })).toBeVisible();
    const asking = await new AxeBuilder({ page }).withTags(tags).include("main").analyze();
    expect(asking.violations.map((violation) => violation.id)).toEqual([]);
  });
}

test("the email switch beside the sign-in buttons is on, and what it says goes to the account signed in to", async ({ page }) => {
  const fake = { ...signedInAccount(), signedIn: false, wanted: null };
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  const choice = account.getByRole("switch", { name: "Email me about Barefoot apps" });
  await expect(choice).toBeChecked();
  await account.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(account.getByText("sam@dive.example")).toBeVisible();
  await expect(choice).toBeChecked();
  // Left as it was: the account can tell that it was not chosen.
  expect(fake.choices).toEqual([{ wanted: true, chosen: false, wording: "choptima-1", signIn: true }]);
  await choice.click();
  await expect(choice).not.toBeChecked();
  expect(fake.choices.at(-1)).toEqual({ wanted: false, chosen: true, wording: "choptima-1" });
  await page.reload();
  await openAccount(page);
  await expect(choice).not.toBeChecked();
});

test("turning the email switch off before signing in is kept, and a cancelled sign-in keeps nothing", async ({ page }) => {
  const fake = { ...signedInAccount(), signedIn: false, wanted: null };
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  const choice = account.getByRole("switch", { name: "Email me about Barefoot apps" });
  await choice.click();
  fake.once.set("GET /api/auth/google/start", (route) => route.fulfill({ status: 303, headers: { location: "/?account=cancelled" } }));
  await account.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page.getByText("Sign-in cancelled. Nothing changed.")).toBeVisible();
  await choice.click();
  await account.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(account.getByText("sam@dive.example")).toBeVisible();
  expect(fake.choices).toEqual([{ wanted: false, chosen: true, wording: "choptima-1", signIn: true }]);
});

test("an account from before the email was asked for shows none, is not emailed, and can add it", async ({ page }) => {
  const fake = { ...signedInAccount(), emails: {}, wanted: null } as FakeAccount;
  await fakeApi(page, fake);
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const account = await openAccount(page);
  await expect(account.getByText("No address from Google")).toBeVisible();
  await expect(account.getByRole("switch", { name: "Email me about Barefoot apps" })).not.toBeChecked();
  fake.emails = { google: "sam@dive.example" };
  await account.getByRole("button", { name: "Add your email" }).click();
  await expect(account.getByText("sam@dive.example")).toBeVisible();
  expect(fake.choices).toEqual([]);
});
