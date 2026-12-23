import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { acceptAndSetUp, openFresh } from "./app";

const menu = (page: Page) => page.getByRole("dialog", { name: "Menu" });
const menuButton = (page: Page) => page.getByRole("button", { name: /^Menu/ });

for (const [size, viewport] of [["phone", { width: 375, height: 812 }], ["desktop", { width: 1440, height: 900 }]] as const) {
  test.describe(size, () => {
    test.use({ viewport });

    test("the menu takes the diver's name, shows their initials, and leads to each screen", async ({ page }) => {
      await openFresh(page);
      await acceptAndSetUp(page, "Second generation");
      await menuButton(page).click();
      await menu(page).getByRole("button", { name: "Add your name" }).click();
      await expect(menu(page)).toBeHidden();
      await expect(page.getByRole("heading", { level: 1, name: "Global settings" })).toBeFocused();
      await page.getByLabel("Diver name").fill("Sam de la Rivera");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("button", { name: "Menu, Sam de la Rivera" })).toHaveText("SR");

      for (const [item, title] of [[/^Sign in and sync/, "Account"], ["Unit and rig", "Unit and rig"], ["Export and import", "Export and import"], ["Settings", "Settings"]] as const) {
        await page.goto("/#/cells");
        await menuButton(page).click();
        await menu(page).getByRole("button", { name: item, exact: true }).click();
        await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
        await expect(menu(page)).toBeHidden();
      }
    });

    test("the menu makes no request, closes three ways, and gives the focus back", async ({ page }) => {
      const requests: string[] = [];
      await openFresh(page);
      await acceptAndSetUp(page, "Second generation");
      page.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url()); });
      await menuButton(page).click();
      await expect(menu(page)).toContainText("This device is not syncing");
      await page.keyboard.press("Escape");
      await expect(menu(page)).toBeHidden();
      await expect(menuButton(page)).toBeFocused();
      await menuButton(page).click();
      await menu(page).getByRole("button", { name: "Close the menu" }).click();
      await expect(menuButton(page)).toBeFocused();
      await menuButton(page).click();
      await page.mouse.click(8, 8);
      await expect(menu(page)).toBeHidden();
      expect(requests).toEqual([]);
    });

    test("the theme changes from the menu, and the menu and the apps pass axe in both themes", async ({ page }) => {
      await openFresh(page);
      await acceptAndSetUp(page, "Second generation");
      const check = async () => expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      await menuButton(page).click();
      await check();
      await menu(page).getByRole("radio", { name: "Sunlight" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light-hc");
      await expect(menu(page).getByRole("radio", { name: "Sunlight" })).toBeChecked();
      await check();
      let apps = menu(page);
      if (size === "desktop") {
        await page.keyboard.press("Escape");
        await page.getByRole("button", { name: "Barefoot apps" }).click();
        apps = page.getByRole("dialog", { name: "Barefoot apps" });
        await check();
      } else await expect(page.getByRole("button", { name: "Barefoot apps" })).toHaveCount(0);
      for (const [name, href] of [["Barefoot Blender", "https://trimix-blender.com/"], ["Barefoot Planner", "https://planner.barefootdive.app/"]] as const) {
        const link = apps.getByRole("link", { name: `${name} (opens in a new tab)` });
        await expect(link).toHaveAttribute("href", href);
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      }
    });

    test("a run and the rig explorer show no menu, and the browser's Back closes an open one", async ({ page }) => {
      await openFresh(page);
      await acceptAndSetUp(page, "Second generation");
      await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Cells" }).click();
      await menuButton(page).click();
      await expect(menu(page)).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
      await expect(menu(page)).toBeHidden();
      // It stays closed on the screen it was opened on, too.
      await page.goForward();
      await expect(page.getByRole("heading", { level: 1, name: "Cells" })).toBeVisible();
      await expect(menu(page)).toBeHidden();
      await page.goBack();
      await page.getByRole("button", { name: "Start Build", exact: true }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: "Run" })).toBeVisible();
      await expect(menuButton(page)).toHaveCount(0);
      await page.goto("/#/explorer");
      await expect(page.getByRole("main")).toBeVisible();
      await expect(menuButton(page)).toHaveCount(0);
    });
  });
}
