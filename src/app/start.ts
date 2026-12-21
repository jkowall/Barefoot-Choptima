/**
 * Starting a list: the engine's `startRun`, then any acknowledgement the diver gave before the
 * start (an expired cell in service for a build, no recent build for Preflight), each through the
 * engine's `acknowledge`, so it is recorded in the run. The run's record is written between the two,
 * with its header taken from Settings.
 */
import { acknowledge, startRun } from "../engine";
import type { UnitGeneration } from "../checklists/types";
import type { AcknowledgementKind } from "../engine";
import { currentContent, textPack } from "./content";
import { startBasis, type StartBasis } from "./startBasis";
import { headerFromSettings, issueOn, issueStart, newRunId, selectRun, useApp, writeRunHeader, type IssueFailure, type IssueOutcome } from "./store";
import type { ListChoice } from "./suggest";

export interface PendingAcknowledgement {
  readonly kind: AcknowledgementKind;
  readonly detail: Readonly<Record<string, string | number>>;
}

/** A failure carries the run id when the run was started but an acknowledgement was not recorded. */
export type StartOutcome =
  | { readonly ok: true; readonly runId: string }
  /** What the start was judged by changed since the diver was shown it. Nothing was started. */
  | { readonly ok: false; readonly basisChanged: true }
  | (IssueFailure & { readonly runId?: string });

/**
 * `shown` is what the diver was shown and, where it calls for acknowledgements, confirmed: its
 * acknowledgements are recorded in the run. The run starts only while storage calls for the same
 * (`startBasis`). Without it, the start is judged by what this tab holds now, and is refused when
 * that calls for an acknowledgement nobody gave.
 */
export async function startList(choice: ListChoice, generation: UnitGeneration, shown?: StartBasis): Promise<StartOutcome> {
  const { definition } = currentContent(choice.kind, generation);
  const runId = newRunId();
  if (typeof runId !== "string") return { ok: false, storage: runId };
  const basis = shown ?? startBasis(choice, useApp.getState(), Date.now());
  if (shown === undefined && basis.acknowledgements.length > 0) return { ok: false, basisChanged: true };
  const started = await issueStart(
    (context) => startRun(definition, null, { runId, textPack: textPack(), ...(choice.sectionId === undefined ? {} : { sectionIds: [choice.sectionId] }) }, context),
    (records, nowMs) => records.settings?.generation === generation && startBasis(choice, records, nowMs).key === basis.key,
  );
  if (!started.ok) return "changed" in started ? { ok: false, basisChanged: true } : started;
  // The run's header, from Settings at this moment: History shows what was recorded with the run.
  const headerError = await writeRunHeader(runId, headerFromSettings(useApp.getState().settings));
  // Another tab may have ended it already: its record then stays as it is.
  if (headerError !== undefined && headerError !== "ended") {
    selectRun(runId);
    return { ok: false, storage: headerError, runId };
  }
  for (const item of basis.acknowledgements) {
    const run = useApp.getState().runs.find((candidate) => candidate.runId === runId);
    const recorded: IssueOutcome = run === undefined
      ? { ok: false, error: { code: "invalid-input", field: "runId" } }
      : await issueOn(run, (context, state) => acknowledge(definition, state, item, context));
    // The run exists; the screen shows the failure and the run stays open for the diver.
    if (!recorded.ok) {
      selectRun(runId);
      return { ...recorded, runId };
    }
  }
  selectRun(runId);
  return { ok: true, runId };
}
