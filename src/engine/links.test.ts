import { describe, expect, it } from "vitest";
import { getChecklistText } from "../checklists";
import { addNote } from "./commands";
import { runConflicts, runStanding } from "./conflicts";
import type { ConflictContent } from "./conflicts";
import { foldRun } from "./fold";
import { LINK_MAX_IDS, linkCount, linkEntries, uncoveredEntries } from "./links";
import { testId } from "./testing/fixtures";
import { as010, assemblySteps, finish, reopenedAssembly, returnAndConfirm } from "./testing/release010";
import type { RunEvent, RunState } from "./types";

const { hand } = reopenedAssembly("gen2", 60, as010);
const inProgress = hand.events();
for (const stepId of assemblySteps(hand.definition, 24, 28)) hand.complete(stepId);
returnAndConfirm(hand);
for (const stepId of assemblySteps(hand.definition, 29, 30)) hand.complete(stepId);
finish(hand);
const finished = hand.events();
const text = getChecklistText(hand.definition.id, "original");
if (text === undefined) throw new Error("text");
const content: ConflictContent = { definition: hand.definition, text };

/** Contexts for a chain, on another device than the run's, after everything in it. */
function contexts(count: number, first = 9000) {
  const ms = Date.parse(finished[finished.length - 1]?.at ?? "") + 60_000;
  return Array.from({ length: count }, (_, index) => ({ now: new Date(ms).toISOString(), hlc: `${new Date(ms).toISOString()}-${String(index).padStart(4, "0")}-device9`, newId: testId(first + index) }));
}
function chain(ids: readonly string[], first?: number): readonly RunEvent[] {
  return linkEntries(finished[0]?.runId ?? "", ids, contexts(linkCount(ids.length), first));
}
function folded(events: readonly RunEvent[]): RunState {
  const state = foldRun(events);
  if (state === null) throw new Error("no run");
  return state;
}

describe("linking entries (sync.md 8.4)", () => {
  it("a link changes nothing of a run, in progress or finished, but what its next entry names", () => {
    for (const events of [inProgress, finished]) {
      const link = chain(events.map((event) => event.id));
      expect(link).toHaveLength(1);
      const [before, after] = [folded(events), folded([...events, ...link])];
      expect(after).toEqual({ ...before, lastHlc: link[0]?.hlc, heads: [link[0]?.id] });
      expect(runConflicts([...events, ...link], content)).toEqual([]);
      expect(uncoveredEntries([...events, ...link])).toEqual([]);
    }
  });

  it("a receiver that lacks an entry a link names holds the run incomplete, whichever entry it is", () => {
    const link = chain(finished.map((event) => event.id));
    for (const lacking of finished.slice(1)) {
      const part = [...finished.filter((event) => event !== lacking), ...link];
      expect(runStanding(part, content)).toMatchObject({ kind: "incomplete" });
    }
  });

  it("two devices' links over different parts of one run stand side by side", () => {
    const ids = finished.map((event) => event.id);
    const links = [...chain(ids.slice(0, 20)), ...chain(ids.slice(10), 9100)];
    expect(runConflicts([...finished, ...links], content)).toEqual([]);
    expect(runStanding([...finished.slice(0, 20), ...links], content).kind).toBe("incomplete");
  });

  it("splits what it names into a chain of at most 500 ids each, the last one marked", () => {
    for (const [count, links] of [[0, 0], [1, 1], [499, 1], [500, 1], [501, 2], [999, 2], [1000, 3], [1700, 4]] as const) {
      const ids = Array.from({ length: count }, (_, index) => testId(10_000 + index));
      const made = chain(ids);
      expect(linkCount(count)).toBe(links);
      expect(made).toHaveLength(links);
      expect(made.flatMap((link, index) => (link.after ?? []).slice(index === 0 ? 0 : 1))).toEqual(ids);
      expect(made.every((link) => (link.after?.length ?? 0) <= LINK_MAX_IDS)).toBe(true);
      expect(made.map((link) => link.type === "run.linked" && link.last === true)).toEqual(made.map((_, index) => index === links - 1));
      made.slice(1).forEach((link, index) => expect(link.after?.[0]).toBe(made[index]?.id));
    }
  });

  it("a chain without its last link leaves the run incomplete until it arrives", () => {
    const ids = finished.map((event) => event.id);
    // A short chain by hand: the first link says that another follows.
    const [whole] = chain(ids);
    if (whole === undefined) throw new Error("link");
    const { last: _, ...first } = whole as Extract<RunEvent, { type: "run.linked" }>;
    const second: RunEvent = { ...(chain(ids, 9200)[0] as RunEvent), hlc: `${whole.hlc.slice(0, -13)}0001-device9`, after: [first.id] };
    expect(runConflicts([...finished, first], content)).toEqual([{ eventId: first.id, kind: "chain-cut" }]);
    expect(runStanding([...finished, first], content).kind).toBe("incomplete");
    expect(runStanding([...finished, first, second], content).kind).toBe("clear");
  });

  it("an ordinary entry covers what it names; a note and an abandonment cover nothing", () => {
    const state = folded(inProgress);
    const context = { ...hand.context(), newId: testId(9300) };
    const note = addNote(hand.definition, state, { text: "n" }, context);
    if (!note.ok) throw new Error("note");
    expect(note.value.after).toHaveLength(inProgress.length);
    expect(uncoveredEntries([...inProgress, note.value])).toHaveLength(inProgress.length);
    const abandoned: RunEvent = { ...note.value, type: "run.abandoned" } as RunEvent;
    expect(uncoveredEntries([...inProgress, abandoned])).toHaveLength(inProgress.length);
    const ordinary: RunEvent = { id: note.value.id, runId: note.value.runId, hlc: note.value.hlc, at: note.value.at, after: note.value.after ?? [], type: "run.resumed" };
    expect(uncoveredEntries([...inProgress, ordinary])).toEqual([]);
  });
});
