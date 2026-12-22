import { describe, expect, it } from "vitest";
import { DEFAULT_SETUP_NAME, initialRig, isRig, MAX_SETUPS, SETUP_NAME_MAX, type Rig } from "./config";
import { addSetup, checkName, deleteSetup, putSetup, renameSetup, setupName, setupNames, switchSetup } from "./setups";

const single: Rig = { ...initialRig, mount: "single", bcd: "jacket" };
const two = { ...addSetup(initialRig, "Travel"), mount: "single", bcd: "jacket" } as Rig;

describe("saved rig setups", () => {
  it("starts with one unnamed setup, and names it when a second is saved", () => {
    expect(setupNames(initialRig)).toEqual([DEFAULT_SETUP_NAME]);
    const added = addSetup(initialRig, "Travel");
    expect(added).toEqual({ ...initialRig, name: "Travel", others: [{ ...initialRig, name: DEFAULT_SETUP_NAME }] });
    expect(isRig(added)).toBe(true);
  });

  it("switches there and back without losing either, with the names in one order", () => {
    const back = switchSetup(two, DEFAULT_SETUP_NAME);
    expect(back).toMatchObject({ mount: "doubles", bcd: "wing", name: DEFAULT_SETUP_NAME });
    expect(setupNames(back)).toEqual(setupNames(two));
    expect(isRig(back)).toBe(true);
    expect(switchSetup(back, "Travel")).toEqual(two);
    expect(switchSetup(two, "Unknown")).toBe(two);
  });

  it("deletes only the setup in use, puts another in use, and keeps the last", () => {
    const three = addSetup(two, "Sidemount");
    expect(deleteSetup(three, "Travel")).toBe(three);
    const left = deleteSetup(three, "Sidemount");
    expect(setupName(left)).toBe(DEFAULT_SETUP_NAME);
    expect(setupNames(left)).toEqual([DEFAULT_SETUP_NAME, "Travel"]);
    const last = deleteSetup(left, DEFAULT_SETUP_NAME);
    expect(last).toMatchObject({ name: "Travel", mount: "single" });
    expect(last).not.toHaveProperty("others");
    expect(deleteSetup(last, "Travel")).toBe(last);
  });

  it("refuses an empty name and one in use, whatever its case, and lets a setup keep its own", () => {
    expect(checkName(two, "   ")).toEqual({ refused: "empty" });
    expect(checkName(two, " travel ")).toEqual({ refused: "taken" });
    expect(checkName(two, "travel", "Travel")).toEqual({ name: "travel" });
    expect(checkName(initialRig, DEFAULT_SETUP_NAME)).toEqual({ refused: "taken" });
    expect(checkName(two, " Cave ")).toEqual({ name: "Cave" });
    expect(setupNames(renameSetup(two, "Cave"))).toEqual(["Cave", DEFAULT_SETUP_NAME]);
    // Another one can be in use by the time the name is stored.
    expect(setupName(renameSetup(two, "Cave", DEFAULT_SETUP_NAME))).toBe(setupName(two));
    expect(setupNames(renameSetup(two, "Cave", DEFAULT_SETUP_NAME))).toEqual(["Cave", setupName(two)].sort());
  });

  it("stores a late edit in the setup it was made on, not in the one in use by then", () => {
    const edited: Rig = { ...two, bcd: "halcyon" };
    const switched = switchSetup(two, DEFAULT_SETUP_NAME);
    const stored = putSetup(switched, edited);
    expect(stored).toMatchObject({ name: DEFAULT_SETUP_NAME, bcd: "wing" });
    expect(switchSetup(stored, "Travel").bcd).toBe("halcyon");
    // One made on the setup in use keeps the others as stored, not as the edit last saw them.
    expect(putSetup(two, { ...two, bcd: "wing", others: undefined }).others).toEqual(two.others);
    // One on a setup deleted meanwhile brings nothing back.
    const gone = deleteSetup(two, "Travel");
    expect(putSetup(gone, edited)).toEqual(gone);
    // The first setup has no name until a second is saved.
    expect(switchSetup(putSetup(two, { ...initialRig, bcd: "backInflate" }), DEFAULT_SETUP_NAME).bcd).toBe("backInflate");
    expect(putSetup(undefined, single)).toBe(single);
  });

  it("refuses stored setups with a bad name, a bad rig, setups of their own, or too many", () => {
    const other = { ...single, name: "Travel" };
    expect(isRig({ ...initialRig, others: [other] })).toBe(true);
    for (const name of ["", " Travel", "x".repeat(SETUP_NAME_MAX + 1), 4]) {
      expect(isRig({ ...initialRig, name })).toBe(false);
      expect(isRig({ ...initialRig, others: [{ ...single, name }] })).toBe(false);
    }
    expect(isRig({ ...initialRig, others: [single] })).toBe(false);
    expect(isRig({ ...initialRig, others: [{ ...other, bcd: "none" }] })).toBe(false);
    expect(isRig({ ...initialRig, others: [{ ...other, others: [other] }] })).toBe(false);
    const many = (count: number) => Array.from({ length: count }, (_, index) => ({ ...single, name: `Rig ${String(index)}` }));
    expect(isRig({ ...initialRig, others: many(MAX_SETUPS - 1) })).toBe(true);
    expect(isRig({ ...initialRig, others: many(MAX_SETUPS) })).toBe(false);
  });
});
