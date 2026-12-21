/**
 * The accessibility pass (phase 2): every main screen, in the dark and the sunlight theme, checked
 * with axe against WCAG 2.2 A and AA. Contrast is also enforced on the tokens themselves by
 * src/ui/contrast.test.ts; this catches what only a rendered screen shows (names, roles, landmarks).
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { acceptAndSetUp, openFresh } from "./app";

const SCREENS = ["today", "maintenance", "cells", "status", "history", "settings"] as const;

async function check(page: Page, label: string): Promise<void> {
  // The 3D explorer's canvas is an illustration with its own text alternative; its WebGL frame is left out.
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("canvas").analyze();
  const found = results.violations.map((violation) => `${label}: ${violation.id} (${violation.nodes.map((node) => node.target.join(" ")).slice(0, 3).join(", ")})`);
  expect(found).toEqual([]);
}

for (const theme of ["Dark", "Sunlight"] as const) {
  test(`every main screen passes WCAG 2.2 AA checks in the ${theme} theme`, async ({ page }) => {
    await openFresh(page);
    await acceptAndSetUp(page, "Second generation");
    await page.goto("/#/settings");
    await page.getByRole("region", { name: "Appearance" }).getByRole("radio", { name: theme }).click({ force: true });
    await page.goto("/#/maintenance");
    await page.getByRole("button", { name: "Add a reminder" }).click();
    await check(page, "reminder form");
    const form = page.getByRole("form", { name: /reminder/ });
    await form.getByRole("textbox", { name: /^Job/ }).fill("Annual service");
    await form.getByRole("textbox", { name: /^Every/ }).fill("12");
    await form.getByRole("button", { name: "Save reminder" }).click();
    for (const screen of SCREENS) {
      await page.goto(`/#/${screen}`);
      await expect(page.locator("h1")).toBeVisible();
      await check(page, screen);
    }
  });
}
