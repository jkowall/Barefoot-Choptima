import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { acceptAndSetUp, openFresh, openSetting } from "./app";

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
const REPOSITORY_URL = "https://github.com/jkowall/Barefoot-Choptima";
const DOCS_URL = "https://jkowall.github.io/Barefoot-Choptima/";

test("shows the unofficial notice on first run and in Settings, with the version", async ({ page }) => {
  await openFresh(page);
  await expect(page.getByRole("note").first()).toContainText("Not affiliated with or endorsed by Dive Rite");
  await expect(page.getByRole("note").first()).toContainText("The manufacturer’s current checklist is authoritative");
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await openSetting(page, "About");
  const about = page.getByRole("region", { name: "About" });
  await expect(about.getByRole("note").first()).toContainText("Not affiliated with or endorsed by Dive Rite");
  await expect(page.getByText(`Version ${version}`, { exact: true })).toBeVisible();
});

test("links to the project in new tabs and to the legal pages in place", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "First generation");
  await openSetting(page, "About");
  const projectLinks = page.getByRole("navigation", { name: "Project links" });
  for (const [label, href] of [
    ["User guide", `${DOCS_URL}guide/getting-started`],
    ["Release notes", `${DOCS_URL}changelog`],
    ["GitHub", REPOSITORY_URL],
    ["Apache 2.0 license", `${REPOSITORY_URL}/blob/main/LICENSE`],
    ["Report an issue", `${REPOSITORY_URL}/issues/new/choose`],
  ] as const) {
    const link = projectLinks.getByRole("link", { name: `${label} (opens in a new tab)`, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
  const legalLinks = page.getByRole("navigation", { name: "Legal" });
  for (const [label, href] of [["Privacy", "/privacy/"], ["Terms", "/terms/"], ["Support", "/support/"]] as const) {
    await expect(legalLinks.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href);
  }
});

test("loads under the production Content-Security-Policy without errors", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
  page.on("pageerror", (error) => problems.push(error.message));
  // Settings asks /api/health. The preview server has no Worker and answers 404, which the browser
  // logs as an error; the deployed Worker answers with accounts off, as here.
  await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify({ ok: true, accounts: false, sync: false }) }));
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("button", { name: "Start Assembly" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Run" })).toBeVisible();
  await page.getByRole("button", { name: "All steps" }).click();
  await page.goto("/#/settings");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  expect(problems).toEqual([]);
});

test("serves the legal pages as static documents, with and without the service worker", async ({ page }) => {
  for (const [path, heading] of [["/privacy/", /privacy/i], ["/terms/", /terms/i], ["/support/", /support/i]] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.goto("/privacy/");
  await expect(page.getByRole("heading", { level: 1, name: /privacy/i })).toBeVisible();
});

test("reloads the production PWA while offline after first load", async ({ page, context }) => {
  await openFresh(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await acceptAndSetUp(page, "First generation");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await context.setOffline(false);
});

test("the skip link moves focus to the main region and keeps the screen it was used on", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.getByRole("link", { name: "Cells" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Cells" })).toBeVisible();
  await page.getByRole("link", { name: "Skip to content" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#bf-main")).toBeFocused();
  await expect(page).toHaveURL(/#\/cells$/);
  await expect(page.getByRole("heading", { level: 1, name: "Cells" })).toBeVisible();
});

test("every screen starts at the same left edge on a wide window, a run included", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  const edge = async (selector: string) => Math.round((await page.locator(selector).first().boundingBox())!.x);
  const navigation = page.getByRole("navigation", { name: "Primary" });
  const today = await edge("h1");
  const link = (await navigation.getByRole("link", { name: "Cells" }).boundingBox())!.x;
  for (const screen of ["Cells", "Status", "History", "Run"]) {
    await navigation.getByRole("link", { name: screen }).click();
    await expect(page.getByRole("heading", { level: 1, name: screen })).toBeVisible();
    expect(await edge("h1"), screen).toBe(today);
    expect((await navigation.getByRole("link", { name: "Cells" }).boundingBox())!.x, screen).toBe(link);
  }
  await navigation.getByRole("link", { name: "Today" }).click();
  await page.getByRole("region", { name: "All lists" }).getByRole("button", { name: "Start Assembly" }).click();
  await expect(page.getByRole("button", { name: "All steps" })).toBeVisible();
  expect(await edge(".bf-stage__back")).toBe(today);
  expect(await edge(".bf-runner__focus")).toBe(today);
});
