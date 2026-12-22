import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { BAR_COLORS, resolveTheme, type ThemeChoice } from "./theme";

const BOOT = readFileSync(new URL("../../public/theme-boot.js", import.meta.url), "utf8");

/** Runs public/theme-boot.js against a stored choice and a device preference; returns what it set. */
function boot(choice: string | null, light: boolean): { readonly theme: string | null; readonly color: string } {
  const attributes = new Map<string, string>();
  let color = BAR_COLORS.dark;
  const window = {
    localStorage: { getItem: (key: string) => (key === "barefoot-choptima.theme" ? choice : null) },
    matchMedia: (query: string) => ({ matches: query === "(prefers-color-scheme: light)" && light }),
  };
  const document = {
    documentElement: { setAttribute: (name: string, value: string) => attributes.set(name, value) },
    querySelector: (selector: string) => (selector === 'meta[name="theme-color"]' ? { setAttribute: (_: string, value: string) => { color = value; } } : null),
  };
  runInNewContext(BOOT, { window, document });
  return { theme: attributes.get("data-theme") ?? null, color };
}

describe("theme-boot.js", () => {
  it("applies the same theme as resolveTheme for every stored choice and device preference", () => {
    for (const choice of [null, "dark", "light-hc", "system", "junk"] as const) {
      for (const light of [false, true]) {
        const known: ThemeChoice | undefined = choice === "dark" || choice === "light-hc" || choice === "system" ? choice : undefined;
        const expected = resolveTheme(known, light);
        const result = boot(choice, light);
        expect(result.theme ?? "dark").toBe(expected);
        expect(result.color).toBe(BAR_COLORS[expected]);
      }
    }
  });

  it("leaves the dark first paint when storage is refused", () => {
    const attributes: string[] = [];
    const window = { get localStorage(): never { throw new Error("denied"); } };
    runInNewContext(BOOT, { window, document: { documentElement: { setAttribute: (name: string) => attributes.push(name) } } });
    expect(attributes).toEqual([]);
  });
});

describe("the colors outside the page", () => {
  const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const tokens = read("src/styles/tokens.css");
  /** The first value of a token: the dark theme's, or the one value of a token that has no theme. */
  const token = (name: string) => new RegExp(`${name}: (#[0-9a-f]{6});`).exec(tokens)?.[1];

  it("keep the browser bar on the stage's color in each theme, and the installed app's title bar on the dark one", () => {
    expect([...tokens.matchAll(/--bf-stage: (#[0-9a-f]{6});/g)].map((match) => match[1])).toEqual([BAR_COLORS.dark, BAR_COLORS["light-hc"]]);
    expect(read("index.html")).toContain(`<meta name="theme-color" content="${BAR_COLORS.dark}" />`);
    expect(read("vite.config.ts")).toContain(`theme_color: "${BAR_COLORS.dark}"`);
  });

  it("keep the launch screens and the icons on the app's background", () => {
    const background = token("--bf-bg");
    expect(background).toBeDefined();
    expect(read("vite.config.ts")).toContain(`background_color: "${background ?? ""}"`);
    expect(read("capacitor.config.ts")).toContain(`backgroundColor: "${background ?? ""}"`);
    expect(read("scripts/derive-icons.mjs")).toContain(`const APP_BACKGROUND = "${background ?? ""}"`);
    expect(read("android/app/src/main/res/values/ic_launcher_background.xml").toLowerCase()).toContain(`>${background ?? ""}<`);
  });
});
