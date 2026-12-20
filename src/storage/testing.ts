/**
 * Test helpers for the repository: an isolated in-memory IndexedDB, a controllable clock, a
 * deterministic random source, and the synthetic engine fixture as content. Never imported by
 * application code.
 */
import { IDBFactory } from "fake-indexeddb";
import type { CommandContext, CommandResult, RunEvent } from "../engine";
import { checklistText, definition } from "../engine/testing/fixtures";
import type { Repository } from "./repository";
import { openRepository } from "./repository";
import type { ContentLookup } from "./types";

export const BASE_MS = Date.UTC(2026, 11, 19, 12, 0, 0);

export const contentFor: ContentLookup = (content) =>
  content.checklistId === definition.id && content.structureVersion === definition.structureVersion ? { definition, text: checklistText } : undefined;

export interface TestEnvironment {
  readonly factory: IDBFactory;
  readonly name: string;
  /** Sets the wall clock, in milliseconds after BASE_MS. */
  readonly setClock: (msAfterBase: number) => void;
  readonly open: () => Promise<Repository>;
}

export function testEnvironment(name = "test"): TestEnvironment {
  const factory = new IDBFactory();
  let clock = BASE_MS;
  // A simple deterministic generator, seeded by the database name so each environment differs.
  let seed = [...name].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  const next = () => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
    return seed >>> 24;
  };
  const randomBytes = (length: number) => Uint8Array.from({ length }, next);
  return {
    factory,
    name,
    setClock: (ms) => {
      clock = BASE_MS + ms;
    },
    open: async () => {
      const result = await openRepository({ indexedDB: factory, name, nowMs: () => clock, randomBytes, contentFor });
      if (!result.ok) throw new Error(`open failed: ${result.error.code}`);
      return result.value;
    },
  };
}

/** Issues a command with a context from the repository's clock and appends its event. */
export async function issue(repo: Repository, command: (context: CommandContext) => CommandResult, threshold = 3600): Promise<RunEvent> {
  const context = await repo.commandContext(threshold);
  if (!context.ok) throw new Error(`context failed: ${context.error.code}`);
  const result = command(context.value);
  if (!result.ok) throw new Error(`command rejected: ${result.error.code}`);
  const appended = await repo.appendEvent(result.value);
  if (!appended.ok) throw new Error(`append failed: ${appended.error.code}`);
  return result.value;
}
