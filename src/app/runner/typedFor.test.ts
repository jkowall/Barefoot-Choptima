import { describe, expect, it } from "vitest";
import type { FieldInput } from "../../engine";
import { currentContent } from "../content";
import { inRunUnit, standingTyped, typedIn, withInput } from "./typedFor";

const { definition } = currentContent("survival", "gen2");
const step = definition.sections.flatMap((section) => section.steps).find((candidate) => candidate.fields.some((field) => "cell" in field && field.cell !== undefined));
const fieldAt = (position: string) => step?.fields.find((field) => "cell" in field && field.cell?.position === position)?.id ?? "";
const other = step?.fields.find((field) => !("cell" in field) || field.cell === undefined)?.id ?? "volts";
const number = (raw: string): FieldInput => ({ kind: "number", raw, unit: "mV" });

describe("what is typed for a cell", () => {
  it("stands while that cell is in service at its position, and is dropped once another one is", () => {
    const typed = withInput(step, withInput(step, undefined, { "1": "A", "2": "B" }, fieldAt("1"), number("50.1")), { "1": "A", "2": "B" }, fieldAt("2"), number("51.2"));
    expect(standingTyped(step, typed, { "1": "A", "2": "B" })).toMatchObject({ values: { [fieldAt("1")]: number("50.1"), [fieldAt("2")]: number("51.2") }, replaced: [] });
    const since = standingTyped(step, typed, { "1": "A", "2": "C" });
    expect(since).toEqual({ values: { [fieldAt("1")]: number("50.1") }, cells: { [fieldAt("1")]: "A" }, replaced: ["2"], unknown: [] });
    // Taken out with none in its place, or put in where none was: another one too.
    expect(standingTyped(step, typed, { "1": "A" }).replaced).toEqual(["2"]);
    expect(standingTyped(step, withInput(step, undefined, {}, fieldAt("1"), number("50")), { "1": "A" }).replaced).toEqual(["1"]);
    expect(standingTyped(step, withInput(step, undefined, {}, fieldAt("1"), number("50")), {}).replaced).toEqual([]);
  });

  it("is typed anew for the one there now, and the dropped reading is kept nowhere", () => {
    const typed = withInput(step, undefined, { "1": "A" }, fieldAt("1"), number("50.1"));
    const next = withInput(step, typed, { "1": "B" }, other, { kind: "text", text: "x" });
    expect(Object.keys(next.values)).toEqual([other]);
    expect(withInput(step, typed, { "1": "B" }, fieldAt("1"), number("49"))).toEqual({ values: { [fieldAt("1")]: number("49") }, cells: { [fieldAt("1")]: "B" } });
  });

  it("is asked for again when it was typed before the cells were kept with it, and what is of no cell stands", () => {
    const values = { [fieldAt("1")]: number("50.1"), [fieldAt("2")]: number(" "), [other]: number("8.0") };
    const draft = { runId: "r", stepId: step?.id ?? "", values, updated: "1" };
    for (const installed of [{ "1": "B" }, {}]) {
      const { values: left, replaced, unknown } = standingTyped(step, typedIn(draft), installed);
      expect(left).toEqual({ [fieldAt("2")]: number(" "), [other]: number("8.0") });
      expect([replaced, unknown]).toEqual([[], ["1"]]);
    }
  });
});

describe("a pressure typed in the other unit than the run's", () => {
  const pressure = (raw: string, unit: "bar" | "psi"): FieldInput => ({ kind: "number", raw, unit });

  it("is typed again and never converted, and the rest of the step stands", () => {
    const values = { start: pressure("196", "bar"), end: pressure("", "bar"), volts: number("50") };
    expect(inRunUnit(values, "psi")).toEqual({ values: { end: values.end, volts: values.volts }, other: "bar" });
    expect(inRunUnit(values, "bar")).toEqual({ values });
  });
});
