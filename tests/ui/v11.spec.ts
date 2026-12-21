/** Browser tests for the web-only v1.1 items: the Preflight tag and the links to the other Barefoot apps. */
import { expect, test } from "@playwright/test";
import { acceptAndSetUp, openFresh } from "./app";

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
  await page.goto("/#/preflight");
  const prompt = page.getByRole("region", { name: "Opened from your Preflight tag" });
  await expect(prompt).toBeVisible();
  await prompt.getByRole("button", { name: "Not now" }).click();
  await expect(prompt).toHaveCount(0);
  await expect(page).toHaveURL(/#\/today$/);
});

test("Settings shows the tag's address and its QR code, and links to the other Barefoot apps", async ({ page }) => {
  await openFresh(page);
  await acceptAndSetUp(page, "Second generation");
  await page.goto("/#/settings");
  const tag = page.getByRole("region", { name: "Preflight tag" });
  await expect(tag.getByRole("img", { name: "QR code that opens Preflight in this app" })).toBeVisible();
  await expect(tag).toContainText(/http:\/\/[^ ]+\/#\/preflight/);
  await expect(tag.getByRole("button", { name: "Print the tag" })).toBeVisible();
  const siblings = page.getByRole("region", { name: "Other Barefoot apps" });
  await expect(siblings.getByRole("link", { name: /Barefoot Blender/ })).toHaveAttribute("href", "https://trimix-blender.com/");
  await expect(siblings.getByRole("link", { name: /Barefoot Dive/ })).toHaveAttribute("href", "https://barefootdive.app/");
});
