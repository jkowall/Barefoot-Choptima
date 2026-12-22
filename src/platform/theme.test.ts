import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { resolveTheme, type ThemeChoice } from "./theme";

const BOOT = readFileSync(new URL("../../public/theme-boot.js", import.meta.url), "utf8");

/** Runs public/theme-boot.js against a stored choice and a device preference; returns the theme it set. */
function boot(choice: string | null, light: boolean): string | null {
  const attributes = new Map<string, string>();
  const window = {
    localStorage: { getItem: (key: string) => (key === "barefoot-choptima.theme" ? choice : null) },
    matchMedia: (query: string) => ({ matches: query === "(prefers-color-scheme: light)" && light }),
  };
  const document = { documentElement: { setAttribute: (name: string, value: string) => attributes.set(name, value) } };
  runInNewContext(BOOT, { window, document });
  return attributes.get("data-theme") ?? null;
}

describe("theme-boot.js", () => {
  it("applies the same theme as resolveTheme for every stored choice and device preference", () => {
    for (const choice of [null, "dark", "light-hc", "system", "junk"] as const) {
      for (const light of [false, true]) {
        const known: ThemeChoice | undefined = choice === "dark" || choice === "light-hc" || choice === "system" ? choice : undefined;
        expect(boot(choice, light) ?? "dark").toBe(resolveTheme(known, light));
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

  it("keep the browser bar and the installed app's title bar on the stage's color", () => {
    const stage = token("--bf-stage");
    expect(stage).toBeDefined();
    expect(read("index.html")).toContain(`<meta name="theme-color" content="${stage ?? ""}" />`);
    expect(read("vite.config.ts")).toContain(`theme_color: "${stage ?? ""}"`);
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
