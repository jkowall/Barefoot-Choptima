/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vitest stubs CSS imports, so the token file is read from disk, as in src/ui/contrast.test.ts.
const tokens = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");
const scene = readFileSync(new URL("./scene.ts", import.meta.url), "utf8");
const block = (selector: RegExp) => selector.exec(tokens)?.[1] ?? "";
const themes = [
  block(/:root,\s*:root\[data-theme="dark"\]\s*\{([^}]*)\}/),
  block(/:root\[data-theme="light-hc"\]\s*\{([^}]*)\}/),
];

describe("3D model colors", () => {
  it("reads its highlight and ghost colors from tokens that both themes define", () => {
    const names = [...scene.matchAll(/getPropertyValue\("(--bf-[a-z-]+)"\)/g)].map(match => match[1]);
    expect(names).toEqual(expect.arrayContaining(["--bf-accent", "--bf-text-muted"]));
    for (const name of names) {
      for (const theme of themes) expect(theme).toMatch(new RegExp(`${name}:\\s*#[0-9a-f]{6};`, "i"));
    }
  });

  it("types in no signal color: gold, green, violet, or red", () => {
    const signals = new Set([...tokens.matchAll(/--bf-(?:accent(?:-hover|-text|-edge)?|safe|caution|danger):\s*(#[0-9a-f]{6})/gi)]
      .map(match => match[1].toLowerCase()));
    const sources = readdirSync(new URL(".", import.meta.url), { recursive: true, encoding: "utf8" })
      .filter(file => /\.(ts|tsx|css)$/.test(file) && !file.includes(".test."));
    const typed = sources.flatMap(file => [...readFileSync(new URL(file, import.meta.url), "utf8").matchAll(/(?:0x|#)([0-9a-f]{6})\b/gi)]
      .map(match => "#" + match[1].toLowerCase()).filter(hex => signals.has(hex)).map(hex => file + ": " + hex));
    expect(signals.size).toBeGreaterThan(8);
    expect(sources).toEqual(expect.arrayContaining(["scene.ts", "unit/geometry.ts", "worn/geometry.ts"]));
    expect(typed).toEqual([]);
  });
});
