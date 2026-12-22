/**
 * What a list's start is judged by: the unit it is for, and, for a build, the expired cells in
 * service, the ones whose details are not here, and the changes to cells that are held, or, for Preflight, the last build and its age. Today shows it and asks for the
 * acknowledgements it calls for; storage asks for it again in the transaction that stores the start
 * (`issueStart`), and the start goes through only while the two agree. So nothing that changed since
 * the diver read Today, or since a confirmation opened, is ever passed over or acknowledged. Pure.
 */
import type { ChecklistKind } from "../checklists/types";
import { clocksOf } from "./clocks";
import { cellsWithoutDetails, expiredInService } from "./due";
import { localCalendarDate } from "./format";
import { countedStates, isUnresolved } from "./standing";
import { revisionOf, staleThreshold, type LoadedRun, type StartRecords } from "./store";
import { buildFacts, suggestNext, type BuildFacts, type ListChoice, type Suggestion } from "./suggest";
import type { PendingAcknowledgement } from "./start";
import { otherUnit, unitSerialOf } from "./unit";

export const BUILD_KINDS: ReadonlySet<ChecklistKind> = new Set(["assembly", "survival"]);

/** The runs recorded for the unit in Settings, as the unit report counts them too (`otherUnit`). */
export function currentUnitRuns({ runs, settings }: Pick<StartRecords, "runs" | "settings">): readonly LoadedRun[] {
  return runs.filter((run) => !otherUnit(run, settings));
}

/** The next list for the unit in Settings, as Today and a finished list's summary suggest it. */
export function nextList(records: Pick<StartRecords, "runs" | "settings">, nowMs: number): Suggestion {
  const runs = currentUnitRuns(records);
  const unresolved = runs.filter((run) => run.state.status === "completed" && isUnresolved(run)).map((run) => run.state);
  return suggestNext(countedStates(runs), nowMs, staleThreshold(records.settings), unresolved, clocksOf(records.runs, nowMs));
}

/** The last build of this unit whose records count (engine.md rule 5.17), and whether it is stale. */
export function lastBuild(records: Pick<StartRecords, "runs" | "settings">, nowMs: number): BuildFacts {
  // All that do not count are left out first, as in `nextList`: one of them must not show that a build which counts came before it.
  return buildFacts(countedStates(currentUnitRuns(records)), nowMs, staleThreshold(records.settings), clocksOf(records.runs, nowMs));
}

export interface StartBasis {
  /** Equal for two bases that call for the same start and the same acknowledgements. */
  readonly key: string;
  /** What the diver acknowledges before the start. */
  readonly acknowledgements: readonly PendingAcknowledgement[];
  /** For Preflight. */
  readonly build?: BuildFacts;
}

export function startBasis(choice: ListChoice, records: StartRecords, nowMs: number): StartBasis {
  const { settings } = records;
  const unit = [choice.kind, choice.sectionId ?? "", settings?.generation ?? "", unitSerialOf(settings)?.trim() ?? ""];
  if (BUILD_KINDS.has(choice.kind)) {
    const today = localCalendarDate(nowMs);
    const expired = expiredInService(records.cells, today).map(({ entry, expiresOn }) => ({ cellId: entry.record.id, serial: entry.record.serial, position: entry.state.position ?? "", expiresOn, today }));
    // Whether such a cell has expired is not known, so the diver is to have read that before the start.
    const unknown = cellsWithoutDetails(records.cells, records.cellEvents).map(({ cellId, position, suspect, suspectReason }) => [cellId, position, suspect, suspectReason ?? ""]);
    // Nor is what a change that is held here would say of one.
    const held = records.cellsHeld.map(({ kind, id, hlc, deviceId, nth }) => [kind, id, hlc, deviceId, nth]);
    return { key: JSON.stringify([...unit, expired, unknown, held]), acknowledgements: expired.map((detail) => ({ kind: "expired-cell", detail })) };
  }
  if (choice.kind !== "preflight") return { key: JSON.stringify(unit), acknowledgements: [] };
  const staleBuildSeconds = staleThreshold(settings);
  const build = lastBuild(records, nowMs);
  // Every build that may be the last one, as it was read: one that came in meanwhile can be it.
  const read = [build.latest?.runId, ...[...build.others ?? []].sort()].flatMap((runId) => {
    const run = records.runs.find((candidate) => candidate.runId === runId);
    return run === undefined ? [] : [[run.runId, revisionOf(run)]];
  });
  // The build's age moves on by itself. What it is judged by, and what it counts as, may not.
  const age = build.latest === undefined ? "none" : build.latest.ageSeconds === undefined ? "ahead" : build.stale ? "old" : "recent";
  const key = JSON.stringify([...unit, staleBuildSeconds, age, read]);
  if (!build.stale) return { key, acknowledgements: [], build };
  // As the confirmation says it: that another build may be the last one is recorded too.
  const others: PendingAcknowledgement["detail"] = build.others === undefined ? {} : { otherBuilds: build.others.length };
  const detail: PendingAcknowledgement["detail"] = build.latest === undefined
    ? { lastBuild: "none", staleBuildSeconds }
    : { lastBuildRunId: build.latest.runId, lastBuildEndedAt: build.latest.endedAt, ...(build.latest.ageSeconds === undefined ? { lastBuild: "ahead" } : { ageSeconds: build.latest.ageSeconds }), ...others, staleBuildSeconds };
  return { key, acknowledgements: [{ kind: "stale-build", detail }], build };
}
