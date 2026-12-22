/**
 * Starting a list: the engine's `startRun`, then any acknowledgement the diver gave before the
 * start (an expired cell in service for a build, no recent build for Preflight), each through the
 * engine's `acknowledge`. They are recorded in the run in the same transaction as its start, with
 * its header taken from Settings.
 */
import { acknowledge, startRun } from "../engine";
import type { UnitGeneration } from "../checklists/types";
import type { AcknowledgementKind } from "../engine";
import { currentContent, textPack } from "./content";
import { startBasis, type StartBasis } from "./startBasis";
import { issueStart, newRunId, selectRun, useApp, type IssueFailure } from "./store";
import type { ListChoice } from "./suggest";

export interface PendingAcknowledgement {
  readonly kind: AcknowledgementKind;
  readonly detail: Readonly<Record<string, string | number>>;
}

export type StartOutcome =
  | { readonly ok: true; readonly runId: string }
  /** What the start was judged by changed since the diver was shown it. Nothing was started. */
  | { readonly ok: false; readonly basisChanged: true }
  | IssueFailure;

/**
 * `shown` is what the diver was shown and, where it calls for acknowledgements, confirmed: its
 * acknowledgements are recorded in the run. The run starts only while storage calls for the same
 * (`startBasis`), and it is stored whole or not at all: the start, each acknowledgement, and the
 * header from the settings it was judged by. Without `shown`, the start is judged by what this tab
 * holds now, and is refused when that calls for an acknowledgement nobody gave.
 */
export async function startList(choice: ListChoice, generation: UnitGeneration, shown?: StartBasis): Promise<StartOutcome> {
  const { definition } = currentContent(choice.kind, generation);
  const runId = newRunId();
  if (typeof runId !== "string") return { ok: false, storage: runId };
  const basis = shown ?? startBasis(choice, useApp.getState(), Date.now());
  if (shown === undefined && basis.acknowledgements.length > 0) return { ok: false, basisChanged: true };
  const started = await issueStart(
    (context) => startRun(definition, null, { runId, textPack: textPack(), ...(choice.sectionId === undefined ? {} : { sectionIds: [choice.sectionId] }) }, context),
    basis.acknowledgements.map((item) => (context, state) => acknowledge(definition, state, item, context)),
    (records, nowMs) => records.settings?.generation === generation && startBasis(choice, records, nowMs).key === basis.key,
  );
  if (!started.ok) return "changed" in started ? { ok: false, basisChanged: true } : started;
  selectRun(runId);
  return { ok: true, runId };
}
