/// <reference types="node" />
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

/**
 * For the tests: the color tokens as text, the shared ones of barefoot-design and then this app's own,
 * in the order the app loads them. Vitest stubs CSS imports, even with ?raw, so both are read from disk.
 */
export const sharedTokens = readFileSync(createRequire(import.meta.url).resolve("barefoot-design/tokens.css"), "utf8");
export const appTokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
export const tokens = `${sharedTokens}\n${appTokens}`;
