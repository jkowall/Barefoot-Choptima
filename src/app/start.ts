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
import { headerFromSettings, issue, issueOn, newRunId, selectRun, useApp, writeRunHeader, type IssueFailure, type IssueOutcome, type LoadedRun } from "./store";
import type { ListChoice } from "./suggest";

export interface PendingAcknowledgement {
  readonly kind: AcknowledgementKind;
  readonly detail: Readonly<Record<string, string | number>>;
}

/** A failure carries the run id when the run was started but an acknowledgement was not recorded. */
export type StartOutcome =
  | { readonly ok: true; readonly runId: string }
  /** The build the start was judged by changed in storage since the screen read it. Nothing was started. */
  | { readonly ok: false; readonly buildChanged: true }
  | (IssueFailure & { readonly runId?: string });

/**
 * `build` is the build the caller judged the start by, as its screen holds it: the one that makes a
 * Preflight need no stale-build acknowledgement. The run starts only while storage holds that build
 * unchanged, so an import or another tab that made it clash, reopened it, or deleted it is never
 * passed over (engine.md rule 5.17).
 */
export async function startList(choice: ListChoice, generation: UnitGeneration, acknowledgements: readonly PendingAcknowledgement[], build?: LoadedRun): Promise<StartOutcome> {
  const { definition } = currentContent(choice.kind, generation);
  const runId = newRunId();
  if (typeof runId !== "string") return { ok: false, storage: runId };
  const started = await issue((context) =>
    startRun(definition, null, { runId, textPack: textPack(), ...(choice.sectionId === undefined ? {} : { sectionIds: [choice.sectionId] }) }, context),
  null, build);
  // The run is new, so only the build it relies on can have changed.
  if (!started.ok) return "changed" in started ? { ok: false, buildChanged: true } : started;
  // The run's header, from Settings at this moment: History shows what was recorded with the run.
  const headerError = await writeRunHeader(runId, headerFromSettings(useApp.getState().settings));
  if (headerError !== undefined) {
    selectRun(runId);
    return { ok: false, storage: headerError, runId };
  }
  for (const item of acknowledgements) {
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
