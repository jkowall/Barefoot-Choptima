/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appTokens, sharedTokens, tokens } from "../styles/readTokens";

/**
 * The contrast floors in design.md, enforced against the token files for both themes and
 * their stages: text 4.5:1 on every surface it sits on, interface boundaries and chart marks 3:1.
 */

type Theme = Record<string, string>;

function readTheme(selector: RegExp, source = tokens): Theme {
  const block = selector.exec(source)?.[1] ?? "";
  const theme: Theme = {};
  for (const match of block.matchAll(/--bf-([a-z0-9-]+):\s*(#[0-9a-f]{6}|var\(--bf-[a-z0-9-]+\))\s*;/gi)) theme[match[1]] = match[2].toLowerCase();
  return theme;
}

/** Follows a token that names another one to its color. */
function resolved(theme: Theme): Theme {
  const color = (value: string): string => { const name = /^var\(--bf-(.+)\)$/.exec(value)?.[1]; return name === undefined ? value : color(theme[name]); };
  return Object.fromEntries(Object.entries(theme).map(([name, value]) => [name, color(value)]));
}

const dark = readTheme(/:root,\s*:root\[data-theme="dark"\]\s*\{([^}]*)\}/);
const light = { ...dark, ...readTheme(/:root\[data-theme="light-hc"\]\s*\{([^}]*)\}/) };

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const SURFACES = ["bg", "surface-1", "surface-2", "surface-3"];
const TEXT = ["text", "text-muted", "text-faint", "accent-text", "safe", "caution", "danger"];
const BOUNDARIES = ["line-strong", "accent-edge", "series-1", "series-2", "series-3", "series-4"];

/** Each theme's values inside the stage. */
const stages = {
  dark: resolved({
    ...dark,
    ...readTheme(/:root\[data-theme="dark"\]\s*\{([^}]*--bf-stage:[^}]*)\}/),
    ...readTheme(/\n\.bf-stage \{([^}]*)\}/),
  }),
  light: resolved({
    ...light,
    ...readTheme(/:root\[data-theme="light-hc"\]\s*\{([^}]*--bf-stage:[^}]*)\}/),
    ...readTheme(/:root\[data-theme="light-hc"\] \.bf-stage \{([^}]*)\}/),
  }),
};

describe("the interactive model's ground", () => {
  it.each([
    ["dark", /\n\.bf-stage \{([^}]*)\}/, /\n\.rig-studio,\s*\.rig-preview \{([^}]*)\}/],
    ["light-hc", /\n:root\[data-theme="light-hc"\] \.bf-stage \{([^}]*)\}/, /\n:root\[data-theme="light-hc"\] \.rig-studio,[^{]*\.rig-preview \{([^}]*)\}/],
  ])("takes the stage's values in the %s theme", (_name, stage, model) => {
    const values = readTheme(stage, sharedTokens);
    expect(values).not.toEqual({});
    expect(readTheme(model, appTokens)).toEqual(values);
  });
});

// The ground runs from --bf-stage at its edge to --bf-stage-light behind the picture; controls sit on the surfaces.
describe.each([
  ["dark", stages.dark],
  ["light-hc", stages.light],
])("the %s theme's stage", (_name, stage) => {
  const NEUTRAL = ["text", "text-muted", "text-faint"];

  it("defines both ends of its ground", () => {
    for (const token of ["stage", "stage-light"]) expect(stage[token], token).toMatch(/^#[0-9a-f]{6}$/);
  });

  it.each(NEUTRAL)("keeps %s at 4.5:1 or more wherever it falls on the ground and on what sits on it", (token) => {
    for (const surface of ["stage", "stage-light", ...SURFACES]) expect(contrastRatio(stage[token], stage[surface]), `${token} on ${surface}`).toBeGreaterThanOrEqual(4.5);
  });

  // Words in a state's color sit on a surface or at the ground's edge. Its marks can stand in the light.
  it.each(TEXT.filter((token) => !NEUTRAL.includes(token)))("keeps %s at 4.5:1 or more as text and 3:1 as a mark", (token) => {
    for (const surface of ["stage", ...SURFACES]) expect(contrastRatio(stage[token], stage[surface]), `${token} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(stage[token], stage["stage-light"]), `${token} on stage-light`).toBeGreaterThanOrEqual(3);
  });

  it("keeps state text and plain text readable on a state's tint", () => {
    for (const state of ["caution", "danger"]) {
      for (const token of [state, "text"]) expect(contrastRatio(stage[token], stage[`${state}-bg`]), `${token} on ${state}-bg`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps control boundaries at 3:1 or more, and ink readable on state fills", () => {
    for (const token of ["line-strong", "accent-edge"]) {
      for (const surface of ["stage", "stage-light", ...SURFACES]) expect(contrastRatio(stage[token], stage[surface]), `${token} on ${surface}`).toBeGreaterThanOrEqual(3);
    }
    for (const state of ["safe", "caution", "danger"]) expect(contrastRatio(stage[`${state}-ink`], stage[state]), state).toBeGreaterThanOrEqual(4.5);
  });
});

describe.each([
  ["dark", dark],
  ["light-hc", light],
])("%s theme tokens", (_name, theme) => {
  it("defines every role token", () => {
    for (const token of [...SURFACES, ...TEXT, ...BOUNDARIES, "accent-ink", "safe-ink", "caution-ink", "danger-ink"]) {
      expect(theme[token], token).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it.each(TEXT)("keeps %s at 4.5:1 or more on every surface", (token) => {
    for (const surface of SURFACES) {
      expect(contrastRatio(theme[token], theme[surface]), `${token} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(BOUNDARIES)("keeps %s at 3:1 or more on every surface", (token) => {
    for (const surface of SURFACES) {
      expect(contrastRatio(theme[token], theme[surface]), `${token} on ${surface}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps the chosen one of several readable, with an edge that stands out", () => {
    expect(contrastRatio(theme["chosen-ink"], theme.chosen)).toBeGreaterThanOrEqual(4.5);
    for (const surface of SURFACES) expect(contrastRatio(theme["chosen-edge"], theme[surface]), surface).toBeGreaterThanOrEqual(3);
  });

  it("keeps state text readable on its own tint", () => {
    for (const state of ["safe", "caution", "danger"]) {
      expect(contrastRatio(theme[state], theme[`${state}-bg`]), state).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(theme.text, theme[`${state}-bg`]), `text on ${state}-bg`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(theme["accent-text"], theme["accent-bg"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme.text, theme["accent-bg"])).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps glyphs and labels readable on solid state fills", () => {
    expect(contrastRatio(theme["accent-ink"], theme.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme["safe-ink"], theme.safe)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme["caution-ink"], theme.caution)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme["danger-ink"], theme.danger)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the diver's initials", () => {
  const value = (name: string) => new RegExp(`--bf-${name}: (#[0-9a-f]{6});`).exec(tokens)?.[1] ?? "";

  it.each([
    ["avatar-light", "avatar-black"],
    ["avatar-light", "rig-blue"],
    ["avatar-light", "rig-olive"],
    ["avatar-dark", "rig-pink"],
    ["avatar-dark", "rig-white"],
  ])("%s reads on %s", (ink, fill) => {
    expect(contrastRatio(value(ink), value(fill))).toBeGreaterThanOrEqual(4.5);
  });

  it("never stand on red, which is for a failed or out-of-range state and never for a button", () => {
    const menu = readFileSync(new URL("../styles/menu.css", import.meta.url), "utf8");
    expect(menu).not.toMatch(/rig-red|brand-red|--bf-danger/);
  });
});
