import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { resolveTheme, THEME_COLORS, type ThemeChoice } from "./theme";

const BOOT = readFileSync(new URL("../../public/theme-boot.js", import.meta.url), "utf8");

/** Runs public/theme-boot.js against a stored choice and a device preference; returns what it set. */
function boot(choice: string | null, light: boolean): { readonly theme: string | null; readonly color: string } {
  const attributes = new Map<string, string>();
  let color = THEME_COLORS.dark;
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
        expect(result.color).toBe(THEME_COLORS[expected]);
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
