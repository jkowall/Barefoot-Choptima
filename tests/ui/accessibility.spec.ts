/**
 * The accessibility pass (phase 2): every main screen, in the dark and the sunlight theme, checked
 * with axe against WCAG 2.2 A and AA. Contrast is also enforced on the tokens themselves by
 * src/ui/contrast.test.ts; this catches what only a rendered screen shows (names, roles, landmarks).
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { acceptAndSetUp, openFresh, openSetting, withModel } from "./app";

test.use(withModel);

const SCREENS = ["today", "maintenance", "cells", "status", "history", "settings", "explorer"] as const;
/** The rows of Settings that open as screens in a browser. */
const SETTINGS_ROWS = ["Unit and rig", "Global settings", "Time limits", "Cell check thresholds", "Timer signals", "Account", "Preflight tag", "Export and import", "About"] as const;

for (const width of [375, 1440]) {
  test(`navigation keeps its contrast from the first frame of a theme change at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openFresh(page);
    await acceptAndSetUp(page, "Second generation");
    await openSetting(page, "Global settings");
    const appearance = page.getByRole("region", { name: "Global settings" });
    await appearance.getByRole("radio", { name: "Match device" }).click({ force: true });
    await expect(appearance.getByRole("radio", { name: "Match device" })).toBeChecked();
    await page.goto("/#/today");
    await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();

    // Sample at the attribute mutation. Waiting for a color assertion to pass
    // would miss light text fading out on an already white background.
    const navigation = page.getByRole("navigation", { name: "Primary" });
    await expect(navigation.locator(".bf-nav__label")).toHaveCount(5);
    const samples = await navigation.evaluateHandle(nav => {
      // What the labels are drawn on: the nearest element with a background of its own.
      const opaque = (element: Element) => !/^rgba\(.*, 0\)$|^transparent$/.test(getComputedStyle(element).backgroundColor);
      let surface: Element = nav;
      while (!opaque(surface) && surface.parentElement !== null) surface = surface.parentElement;
      const luminance = (rgb: string) => {
        const [r, g, b] = rgb.match(/[\d.]+/g)!.map(value => {
          const c = Number(value) / 255;
          return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
        });
        return .2126 * r + .7152 * g + .0722 * b;
      };
      const ratios: number[] = [];
      new MutationObserver(() => {
        const bg = luminance(getComputedStyle(surface).backgroundColor);
        const labels = Array.from(nav.querySelectorAll(".bf-nav__label"));
        ratios.push(Math.min(...labels.map(label => {
          const fg = luminance(getComputedStyle(label).color);
          return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
        })));
      }).observe(document.documentElement, { attributeFilter: ["data-theme"] });
      return ratios;
    });
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light-hc");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).not.toHaveAttribute("data-theme");
    const ratios = await samples.jsonValue();
    expect(ratios).toHaveLength(2);
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
}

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
    await openSetting(page, "Global settings");
    await page.getByRole("region", { name: "Global settings" }).getByRole("radio", { name: theme }).click({ force: true });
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
    for (const row of SETTINGS_ROWS) {
      await openSetting(page, row);
      await check(page, `settings, ${row}`);
    }
  });
}
