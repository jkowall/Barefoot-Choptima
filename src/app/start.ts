/**
 * Starting a list: the engine's `startRun`, then any acknowledgement the diver gave before the
 * start (an expired cell in service for a build, no recent build for Preflight), each through the
 * engine's `acknowledge`, so it is recorded in the run.
 */
import { acknowledge, startRun } from "../engine";
import type { UnitGeneration } from "../checklists/types";
import type { AcknowledgementKind, CommandError } from "../engine";
import type { StorageError } from "../storage";
import { currentContent, textPack } from "./content";
import { issue, newRunId, selectRun, useApp } from "./store";
import type { ListChoice } from "./suggest";

export interface PendingAcknowledgement {
  readonly kind: AcknowledgementKind;
  readonly detail: Readonly<Record<string, string | number>>;
}

export type StartOutcome =
  | { readonly ok: true; readonly runId: string }
  | { readonly ok: false; readonly error?: CommandError; readonly storage?: StorageError; readonly runId?: string };

export async function startList(choice: ListChoice, generation: UnitGeneration, acknowledgements: readonly PendingAcknowledgement[]): Promise<StartOutcome> {
  const { definition } = currentContent(choice.kind, generation);
  const runId = newRunId();
  if (typeof runId !== "string") return { ok: false, storage: runId };
  const started = await issue((context) =>
    startRun(definition, null, { runId, textPack: textPack(), ...(choice.sectionId === undefined ? {} : { sectionIds: [choice.sectionId] }) }, context),
  );
  if (!started.ok) return { ok: false, ...("error" in started ? { error: started.error } : "storage" in started ? { storage: started.storage } : {}) };
  for (const item of acknowledgements) {
    const recorded = await issue((context) => {
      const run = useApp.getState().runs.find((candidate) => candidate.runId === runId);
      if (run === undefined) return { ok: false, error: { code: "invalid-input", field: "runId" } };
      return acknowledge(definition, run.state, item, context);
    });
    // The run exists; the screen shows the failure and the run stays open for the diver.
    if (!recorded.ok) {
      selectRun(runId);
      return { ok: false, runId, ...("error" in recorded ? { error: recorded.error } : "storage" in recorded ? { storage: recorded.storage } : {}) };
    }
  }
  selectRun(runId);
  return { ok: true, runId };
}
