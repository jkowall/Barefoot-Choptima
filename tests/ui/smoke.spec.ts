import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
const REPOSITORY_URL = "https://github.com/jkowall/Barefoot-Choptima";

test("shows the app name, the development status, the version, and the unofficial notice", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Barefoot Choptima" })).toBeVisible();
  await expect(page.getByText("In development", { exact: true })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("Not affiliated with or endorsed by Dive Rite");
  await expect(page.getByText(`Version ${version}`, { exact: true })).toBeVisible();
});

test("links to the project in new tabs and to the legal pages in place", async ({ page }) => {
  await page.goto("/");
  const projectLinks = page.getByRole("navigation", { name: "Project links" });
  for (const [label, href] of [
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
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Barefoot Choptima" })).toBeVisible();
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
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Barefoot Choptima" })).toBeVisible();
  await context.setOffline(false);
});
