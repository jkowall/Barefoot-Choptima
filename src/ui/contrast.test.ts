/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vitest stubs CSS imports, even with ?raw, so the token file is read from disk.
const tokens = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");

/**
 * The contrast floors in design.md, enforced against the token file for both themes and the stage:
 * text 4.5:1 on every surface it sits on, interface boundaries and chart marks 3:1.
 */

type Theme = Record<string, string>;

function readTheme(selector: RegExp): Theme {
  const block = selector.exec(tokens)?.[1] ?? "";
  const theme: Theme = {};
  for (const match of block.matchAll(/--bf-([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)) theme[match[1]] = match[2].toLowerCase();
  return theme;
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

/** The stage's own values, over whichever theme is on. Its ground is --bf-stage; its controls sit on the surfaces. */
const stage = {
  ...readTheme(/:root\s*\{([^}]*--bf-stage:[^}]*)\}/),
  ...readTheme(/\.bf-stage,[^{]*\{([^}]*)\}/),
};

describe("the stage's tokens", () => {
  const ground = ["stage", ...SURFACES];

  it.each(TEXT)("keeps %s at 4.5:1 or more on the stage and on what sits on it", (token) => {
    for (const surface of ground) expect(contrastRatio(stage[token], stage[surface]), `${token} on ${surface}`).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps control boundaries at 3:1 or more, and ink readable on state fills", () => {
    for (const token of ["line-strong", "accent-edge"]) {
      for (const surface of ground) expect(contrastRatio(stage[token], stage[surface]), `${token} on ${surface}`).toBeGreaterThanOrEqual(3);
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
