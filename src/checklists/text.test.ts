/**
 * Text tests: every structural item has wording, no wording is orphaned, and the wording follows
 * the safety and content rules in AGENTS.md. A failure here means wording changed or drifted.
 */
import { describe, expect, test } from "vitest";
import {
  ADDED_FIELD_MARK,
  ADDED_FIELD_NOTE,
  ADDED_STEP_MARK,
  ALL_FIELDS_ADDED_NOTE,
  CHECKLISTS,
  getChecklist,
  getChecklistText,
  UNIT_GENERATIONS,
  USED_SORB_ALERT,
} from "./index";
import type { ChecklistDefinition, ChecklistKind, ChecklistText, StepDefinition, StepText } from "./types";

const stepsOf = (checklist: ChecklistDefinition): readonly StepDefinition[] =>
  checklist.sections.flatMap((section) => section.steps);

const textOf = (checklist: ChecklistDefinition): ChecklistText => {
  const text = getChecklistText(checklist.id, "original");
  if (text === undefined) throw new Error(`${checklist.id} has no original text`);
  return text;
};

const stepText = (kind: ChecklistKind, generation: "gen1" | "gen2", stepId: string): StepText => {
  const text = textOf(getChecklist(kind, generation)).steps[stepId];
  if (text === undefined) throw new Error(`${kind}.${generation} has no text for ${stepId}`);
  return text;
};

/**
 * Every string a diver can see for one step: action, detail, variants, labels, options, hints, the
 * re-verification text, the timer label, and the origin note.
 */
const stepStrings = (text: StepText): readonly string[] => [
  text.action,
  ...(text.detail === undefined ? [] : [text.detail]),
  ...(text.reverify === undefined ? [] : [text.reverify]),
  ...(text.timerLabel === undefined ? [] : [text.timerLabel]),
  ...(text.originNote === undefined ? [] : [text.originNote]),
  ...(text.variants ?? []).flatMap((variant) => [variant.action, ...(variant.detail === undefined ? [] : [variant.detail])]),
  ...Object.values(text.fields ?? {}).flatMap((field) => [
    field.label,
    ...(field.hint === undefined ? [] : [field.hint]),
    ...Object.values(field.options ?? {}),
  ]),
];

/** Every string a diver can see for one checklist. */
const allStrings = (text: ChecklistText): readonly string[] => [
  text.title,
  text.purpose,
  ...text.reminders,
  ...Object.values(text.sections).map((section) => section.title),
  ...Object.values(text.steps).flatMap(stepStrings),
];

const ALL: readonly (readonly [string, ChecklistDefinition])[] = CHECKLISTS.map((checklist) => [checklist.id, checklist]);

describe("coverage", () => {
  test.each(ALL)("%s: the text belongs to this checklist and has a version, a title, and a purpose", (id, checklist) => {
    const text = textOf(checklist);
    expect(text.checklistId).toBe(id);
    expect(Number.isInteger(text.textVersion)).toBe(true);
    expect(text.textVersion).toBeGreaterThanOrEqual(1);
    expect(text.title.trim()).not.toBe("");
    expect(text.purpose.trim()).not.toBe("");
  });

  test.each(ALL)("%s: every section has a title and no section text is orphaned", (_id, checklist) => {
    const text = textOf(checklist);
    expect(Object.keys(text.sections).sort()).toEqual(checklist.sections.map((section) => section.id).sort());
    for (const section of Object.values(text.sections)) expect(section.title.trim()).not.toBe("");
  });

  test.each(ALL)("%s: every step has text and no step text is orphaned", (_id, checklist) => {
    const text = textOf(checklist);
    expect(Object.keys(text.steps).sort()).toEqual(
      stepsOf(checklist)
        .map((step) => step.id)
        .sort(),
    );
  });

  test.each(ALL)("%s: every field and option has a label and no field text is orphaned", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      const fields = text.steps[step.id]?.fields ?? {};
      expect(Object.keys(fields).sort()).toEqual(step.fields.map((field) => field.id).sort());
      for (const field of step.fields) {
        const fieldText = fields[field.id];
        expect(fieldText?.label.trim()).not.toBe("");
        if (field.kind === "choice") {
          expect(Object.keys(fieldText?.options ?? {}).sort()).toEqual([...field.options].sort());
          for (const label of Object.values(fieldText?.options ?? {})) expect(label.trim()).not.toBe("");
        } else {
          expect(fieldText?.options).toBeUndefined();
        }
      }
    }
  });
});

describe("wording rules", () => {
  test.each(ALL)("%s: no dashes, no exclamation marks, no stray spaces", (_id, checklist) => {
    for (const value of allStrings(textOf(checklist))) {
      expect(value).not.toMatch(/[\u2012\u2013\u2014\u2015]/);
      expect(value).not.toContain("!");
      expect(value).not.toMatch(/\s{2,}/);
      expect(value).toBe(value.trim());
    }
  });

  test.each(ALL)("%s: every action is one short sentence that ends with a period", (_id, checklist) => {
    for (const text of Object.values(textOf(checklist).steps)) {
      for (const action of [text.action, ...(text.variants ?? []).map((variant) => variant.action)]) {
        expect(action.length).toBeLessThanOrEqual(90);
        expect(action.endsWith(".")).toBe(true);
        // One sentence: the only period is the last character.
        expect(action.slice(0, -1).replace(/\d\.\d/g, "")).not.toContain(".");
      }
    }
  });

  test.each(ALL)("%s: details, reminders, and hints are complete sentences", (_id, checklist) => {
    const text = textOf(checklist);
    const sentences = [
      text.purpose,
      ...text.reminders,
      ...Object.values(text.steps).flatMap((step) => [
        ...(step.detail === undefined ? [] : [step.detail]),
        ...(step.reverify === undefined ? [] : [step.reverify]),
        ...(step.originNote === undefined ? [] : [step.originNote]),
        ...(step.variants ?? []).flatMap((variant) => (variant.detail === undefined ? [] : [variant.detail])),
        ...Object.values(step.fields ?? {}).flatMap((field) => (field.hint === undefined ? [] : [field.hint])),
      ]),
    ];
    for (const sentence of sentences) expect(sentence.endsWith(".")).toBe(true);
  });

  test.each(ALL)("%s: no verdict, no reassurance, no hedging", (_id, checklist) => {
    const banned =
      /\b(safe|safely|good|passed|pass|passes|ok|okay|fine|healthy|ready to dive|should|might|maybe|perhaps|probably|simply|just|easy|easily|please)\b/i;
    for (const value of allStrings(textOf(checklist))) expect(value).not.toMatch(banned);
  });

  test("a prebreathe is an oxygen-control check and is never tied to CO2 or the scrubber", () => {
    for (const checklist of CHECKLISTS) {
      for (const [stepId, text] of Object.entries(textOf(checklist).steps)) {
        const words = stepStrings(text).join(" ");
        if (!/prebreathe/i.test(words)) continue;
        expect(stepId).toBe("prebreathe");
        expect(words).toContain("This is an oxygen-control check.");
        expect(words).not.toMatch(/CO2|carbon dioxide|scrubber|sorb|absorbent|hypercapnia/i);
      }
    }
    expect(stepText("assembly", "gen1", "prebreathe").detail).toContain("oxygen-control check");
    expect(stepText("preflight", "gen2", "prebreathe").detail).toContain("oxygen-control check");
  });

  test.each(ALL)("%s: a cell reading hint asks for the decimal as an app recording aid, and no other hint does", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      for (const field of step.fields) {
        const hint = text.steps[step.id]?.fields?.[field.id]?.hint ?? "";
        expect({ field: field.id, asks: /type the decimal when the display shows one/i.test(hint) }).toEqual({
          field: field.id,
          // Assembly shows it once above the four boxes. The hint of cell 3H, under its box, does not repeat it.
          asks: field.role === "cell-mv" && !(checklist.kind === "assembly" && field.id === "cell-3h-mv"),
        });
      }
    }
  });

  test.each(ALL)("%s: a hint states a range exactly when the field has one", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      for (const field of step.fields) {
        const hint = text.steps[step.id]?.fields?.[field.id]?.hint ?? "";
        const expected = field.kind === "number" ? field.expected : undefined;
        if (expected === undefined) {
          expect(hint).not.toMatch(/\d/);
          continue;
        }
        if (expected.min !== undefined && expected.max !== undefined) {
          expect(hint).toContain(`${expected.min} to ${expected.max} mV`);
        } else {
          expect(hint).toContain(`Minimum ${expected.min} V`);
        }
      }
    }
  });
});

describe("re-verification wording", () => {
  test.each(ALL)("%s: a marked step has re-verification text and an unmarked step has none", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      const reverify = text.steps[step.id]?.reverify;
      expect({ step: step.id, hasText: reverify !== undefined }).toEqual({ step: step.id, hasText: step.reverifyOnResume });
      if (reverify !== undefined) expect(reverify.trim()).not.toBe("");
    }
  });

  test.each(ALL)("%s: a re-verification text says when to confirm, or that the step is run again, and adds no number", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      const reverify = text.steps[step.id]?.reverify;
      if (reverify === undefined) continue;
      const saysWhen = /\bConfirm (only|once)\b|Then confirm this step\./.test(reverify);
      // Timed tests and Survival's combined flush/readings/calibration step are reopened and redone, never confirmed.
      const runAgainOnly = step.timer !== undefined || (checklist.kind === "survival" && step.id === "oxygen-flush-and-calibration");
      expect({ stepId: step.id, saysWhen }).toEqual({ stepId: step.id, saysWhen: !runAgainOnly });
      // Step references (such as "step 13" or "steps 13 to 15") are allowed; no physical value, limit, or interval is added.
      expect(
        reverify
          .replace(/PPO2|PO2|O2/g, "")
          .replace(/\bsteps? \d+(?: (?:to|or) \d+)?/g, ""),
      ).not.toMatch(/\d/);
    }
  });

  test.each(ALL)("%s: a step that keeps a value or a timer record says how to do it again", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      const reverify = text.steps[step.id]?.reverify;
      if (reverify === undefined) continue;
      // Confirming never replaces a recorded value or a timer record, so the text names the reopen.
      if (step.timer !== undefined || step.fields.length > 0) expect(reverify.toLowerCase()).toContain("reopen this step");
    }
  });

  test.each(ALL)("%s: a timed test is reopened and run again, and its text has no confirmation and no condition", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      // A timed step the content does not mark has no recheck text at all (the test above).
      if (step.timer === undefined || !step.reverifyOnResume) continue;
      const reverify = text.steps[step.id]?.reverify ?? "";
      const sentences = reverify.split(/(?<=\.) /);
      // Three sentences: what the test showed when it was run, that it shows nothing now, the reopen.
      expect(sentences).toHaveLength(3);
      expect(sentences[0]).toMatch(/ when it was run\.$/);
      expect(sentences[1]).toBe("It shows nothing about the unit now.");
      expect(sentences[2]).toMatch(/^Reopen this step and .+ again\.$/);
      // It stands beside a reopen action alone: no confirmation, and no condition under which the
      // earlier test would still count.
      expect(reverify).not.toMatch(/confirm/i);
      expect(reverify).not.toMatch(/\b(if|unless|only|otherwise|since|still|until|provided|as long as)\b/i);
    }
  });

  test("no re-verification text states a condition under which an earlier loop test or prebreathe still counts", () => {
    const faults: string[] = [];
    let aboutATest = 0;
    for (const checklist of CHECKLISTS) {
      for (const [stepId, step] of Object.entries(textOf(checklist).steps)) {
        if (step.reverify === undefined) continue;
        // What happened to the unit in the gap is never the test: not moved, opened, or left alone.
        if (/unattended|has not been|have not been|lost pressure|since the/i.test(step.reverify)) {
          faults.push(`${checklist.id} ${stepId}: a condition about the gap`);
        }
        // A text about a loop test or a prebreathe has it done again. It never offers "confirm only if".
        if (/prebreathe|pressure test|pressure check|test the loop|loop held/i.test(step.reverify)) {
          aboutATest += 1;
          if (/Confirm only|\bif\b|otherwise/i.test(step.reverify)) faults.push(`${checklist.id} ${stepId}: a condition on a test`);
          if (!/again/.test(step.reverify)) faults.push(`${checklist.id} ${stepId}: does not say again`);
        }
      }
    }
    expect(faults).toEqual([]);
    // The two Assembly pressure tests, the Survival loop checks, and the Preflight prebreathe, in each generation.
    expect(aboutATest).toBe(8);
  });

  test.each(UNIT_GENERATIONS)("assembly %s: the two pressure tests are run again, and the prebreathe has no recheck text", (generation) => {
    expect(stepText("assembly", generation, "negative-test").reverify).toBe(
      "The negative pressure test showed whether the loop held when it was run. It shows nothing about the unit now. Reopen this step and run the test again.",
    );
    expect(stepText("assembly", generation, "positive-test").reverify).toBe(
      "The positive pressure test showed whether the loop held when it was run. It shows nothing about the unit now. Reopen this step and run the test again.",
    );
    expect(stepText("assembly", generation, "prebreathe").reverify).toBeUndefined();
  });

  test.each(UNIT_GENERATIONS)("survival %s: the cylinder and loop checks are done again now, with no condition", (generation) => {
    expect(stepText("survival", generation, "cylinder-contents").reverify).toBe(
      "Check the gas and the pressure in the diluent and oxygen cylinders again now. Then confirm this step.",
    );
    expect(stepText("survival", generation, "valves-and-pressure-checks").reverify).toBe(
      "Check the DSV mushroom valves and run positive and negative loop pressure checks again now. Then confirm this step.",
    );
  });

  test.each(UNIT_GENERATIONS)("assembly %s: the flush is done again, calibration reopens steps 13 to 15 and later finished steps, and Survival redoes flush and readings", (generation) => {
    expect(stepText("assembly", generation, "oxygen-flush").reverify).toBe(
      "Flush with oxygen again until the PPO2 readings stop moving. Confirm once they are steady with the calibration caps still fitted. To record a new flush, reopen step 13; reopening step 13 or step 14 returns steps 13 to 15 and any finished step after step 15 to pending.",
    );
    expect(stepText("assembly", generation, "calibrate").reverify).toBe(
      "Check the PPO2 on the controller and on the HUD with oxygen at the cells. Confirm only if each reads the PPO2 expected for that device and gas; confirming step 14 keeps the calibration made before the gap and reopens nothing. Otherwise, or if you cannot check now, reopen step 13 for a new flush or reopen step 14; reopening step 13 or step 14 returns steps 13 to 15 and any finished step after step 15 to pending.",
    );
    expect(stepText("survival", generation, "oxygen-flush-and-calibration").reverify).toBe(
      "The earlier oxygen flush, cell readings, and calibration check show what held when they were done. Reopen this step to flush with oxygen, check and record each cell, and confirm calibration on the HUD and the controller again.",
    );
  });

  test.each(UNIT_GENERATIONS)("preflight %s: every step is done again, now", (generation) => {
    for (const step of Object.values(textOf(getChecklist("preflight", generation)).steps)) {
      expect(step.reverify).toContain("again now");
    }
  });
});

describe("added steps", () => {
  test.each(ALL)("%s: a step has an origin note exactly when this project added it", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      const note = text.steps[step.id]?.originNote;
      expect({ step: step.id, hasNote: note !== undefined }).toEqual({ step: step.id, hasNote: step.origin === "app" });
    }
  });

  test("the only origin note is on the second generation power-down step", () => {
    const notes = CHECKLISTS.flatMap((checklist) =>
      Object.entries(textOf(checklist).steps).flatMap(([stepId, step]) =>
        step.originNote === undefined ? [] : [[checklist.id, stepId, step.originNote]],
      ),
    );
    expect(notes).toEqual([
      [
        "postDive.gen2",
        "power-off",
        "The printed Gen 2 list has no such item, but the post-dive section of the same manual describes it and the Gen 1 list has it.",
      ],
    ]);
  });

  test("an origin note is one sentence, and it claims no manufacturer backing for the step being in the list", () => {
    for (const checklist of CHECKLISTS) {
      for (const step of Object.values(textOf(checklist).steps)) {
        if (step.originNote === undefined) continue;
        expect(step.originNote.endsWith(".")).toBe(true);
        expect(step.originNote.slice(0, -1)).not.toContain(".");
        expect(step.originNote.length).toBeLessThanOrEqual(160);
        expect(step.originNote).toContain("has no such item");
        expect(step.originNote).not.toMatch(/official|required|recommend|endorse|approved|Dive Rite/i);
      }
    }
  });

  test("the words for the mark are exported, short, and say who added the step", () => {
    expect(ADDED_STEP_MARK).toBe("Added by this app");
    expect(ADDED_STEP_MARK).not.toMatch(/[.!\u2012-\u2015]/);
  });

  test("the words for an added field are exported: the step's mark, where it comes from, and one sentence for a whole step", () => {
    // One mark for a step and for a field, so a diver learns one phrase.
    expect(ADDED_FIELD_MARK).toBe(ADDED_STEP_MARK);
    expect(ADDED_FIELD_NOTE).toBe("The manufacturer's checklist has no blank for this value.");
    expect(ALL_FIELDS_ADDED_NOTE).toBe(
      "Every field in this step is added by this app: the manufacturer's checklist has no blank for these values.",
    );
    for (const words of [ADDED_FIELD_NOTE, ALL_FIELDS_ADDED_NOTE]) {
      // One sentence each, with no dash, and no claim about the manufacturer beyond the missing blank.
      expect(words.endsWith(".")).toBe(true);
      expect(words.slice(0, -1)).not.toContain(".");
      expect(words).not.toMatch(/[!\u2012-\u2015]/);
      expect(words).not.toMatch(/official|required|recommend|endorse|approved|Dive Rite/i);
      expect(words).toMatch(/has no blank for/);
    }
    expect(ALL_FIELDS_ADDED_NOTE).toContain(ADDED_FIELD_MARK.toLowerCase());
  });

  test("the second generation power-down step has its own wording, from that manual's post-dive section", () => {
    expect(stepText("postDive", "gen2", "power-off")).toEqual({
      action: "Switch off the controller and the HUD.",
      detail: "Wet contacts can switch them back on. Check that both stay off.",
      reverify:
        "Look at the controller and the HUD now. Wet contacts can switch the electronics back on. Confirm only if both are still off. If either is on, reopen this step and do it again.",
      originNote:
        "The printed Gen 2 list has no such item, but the post-dive section of the same manual describes it and the Gen 1 list has it.",
    });
    // Drying the HUD contacts is in the first generation list only. The second generation manual does not say it.
    expect(JSON.stringify(stepText("postDive", "gen2", "power-off"))).not.toMatch(/\bdry\b/i);
    expect(stepText("postDive", "gen1", "power-off")).toEqual({
      action: "Dry the HUD electrical contacts, then power down the HUD and controller.",
      reverify:
        "Look at the HUD and the controller now. Wet contacts can switch the electronics back on. Confirm only if both are still off. If either is on, reopen this step and do it again.",
    });
  });
});

describe("timer labels", () => {
  test.each(ALL)("%s: a timed step has a label and an untimed step has none", (_id, checklist) => {
    const text = textOf(checklist);
    for (const step of stepsOf(checklist)) {
      const label = text.steps[step.id]?.timerLabel;
      expect({ step: step.id, hasLabel: label !== undefined }).toEqual({ step: step.id, hasLabel: step.timer !== undefined });
    }
  });

  test.each(UNIT_GENERATIONS)("assembly %s names its three timers", (generation) => {
    const labels = Object.entries(textOf(getChecklist("assembly", generation)).steps)
      .filter(([, step]) => step.timerLabel !== undefined)
      .map(([stepId, step]) => [stepId, step.timerLabel]);
    expect(labels).toEqual([
      ["negative-test", "Negative pressure test"],
      ["positive-test", "Positive pressure test"],
      ["prebreathe", "Prebreathe: oxygen-control check"],
    ]);
  });

  test("a label is short, carries no number, and never mentions CO2 or the scrubber", () => {
    const labels = CHECKLISTS.flatMap((checklist) =>
      Object.values(textOf(checklist).steps).flatMap((step) => (step.timerLabel === undefined ? [] : [step.timerLabel])),
    );
    expect(labels).toHaveLength(6);
    for (const label of labels) {
      expect(label.length).toBeLessThanOrEqual(40);
      expect(label).not.toMatch(/\d/);
      expect(label.endsWith(".")).toBe(false);
      expect(label).not.toMatch(/CO2|carbon dioxide|scrubber|sorb|absorbent|hypercapnia/i);
    }
  });

  test("the prebreathe label carries the words oxygen-control check", () => {
    for (const generation of UNIT_GENERATIONS) {
      expect(stepText("assembly", generation, "prebreathe").timerLabel).toContain("oxygen-control check");
    }
  });
});

describe("official values in the wording", () => {
  test.each(UNIT_GENERATIONS)("assembly %s states every value the official list states", (generation) => {
    const detail = (stepId: string) => stepText("assembly", generation, stepId).detail ?? "";
    const action = (stepId: string) => stepText("assembly", generation, stepId).action;
    // The value of a field is said once, by its box, and not in the step's detail too.
    const hint = (stepId: string, fieldId: string) => stepText("assembly", generation, stepId).fields?.[fieldId]?.hint ?? "";
    for (const cell of ["cell-1-mv", "cell-2-mv", "cell-3c-mv"]) {
      expect(hint("cells-in-air", cell)).toContain("10 to 14 mV for Analytical Industries cells");
      expect(hint("cells-in-oxygen", cell)).toContain("50 to 62 mV for Analytical Industries cells");
    }
    expect(hint("battery-voltages", "external-volts")).toContain("7.6 V");
    expect(hint("battery-voltages", "internal-volts")).toContain("depends on the battery type");
    expect(detail("battery-voltages")).toContain("0.19");
    expect(detail("negative-test")).toContain("at least 30 seconds");
    expect(detail("positive-test")).toContain("at least 2 minutes");
    expect(action("prebreathe")).toContain("5 minutes");
    expect(detail("prebreathe")).toContain("setpoint 0.5");
  });

  test.each(UNIT_GENERATIONS)("assembly %s uses no number the official list does not state", (generation) => {
    const text = textOf(getChecklist("assembly", generation));
    const numbers = new Set<string>();
    for (const [stepId, step] of Object.entries(text.steps)) {
      // Field labels name cell positions and gases ("Cell 1", "Bailout 2", "O2"), not values.
      const words = [step.action, step.detail ?? "", ...(step.variants ?? []).flatMap((v) => [v.action, v.detail ?? ""])];
      for (const word of words) {
        for (const match of word.replace(/PPO2|PO2|O2/g, "").match(/\d+(\.\d+)?/g) ?? []) numbers.add(`${stepId}:${match}`);
      }
    }
    expect([...numbers].sort()).toEqual(
      [
        "battery-voltages:0.19",
        "negative-test:30",
        "positive-test:2",
        "prebreathe:5",
        "prebreathe:0.5",
      ].sort(),
    );
  });

  test("survival and preflight state no values, as their official lists state none", () => {
    for (const kind of ["survival", "preflight"] as const) {
      for (const generation of UNIT_GENERATIONS) {
        for (const step of Object.values(textOf(getChecklist(kind, generation)).steps)) {
          const words = [step.action, step.detail ?? ""].join(" ").replace(/PPO2|PO2|O2/g, "");
          expect(words).not.toMatch(/\d/);
        }
      }
    }
  });

  test.each(UNIT_GENERATIONS)("post dive %s ties the oxygen and dive time record to scrubber usage without saying how", (generation) => {
    expect(stepText("postDive", generation, "oxygen-and-dive-time")).toMatchObject({
      action: "Record the oxygen pressure remaining and the total dive time.",
      detail: "This record is for working out scrubber usage.",
    });
  });

  test.each(UNIT_GENERATIONS)("post dive %s states the one official value", (generation) => {
    expect(stepText("postDive", generation, "setpoint-low").action).toContain("0.19");
    const numbers = Object.values(textOf(getChecklist("postDive", generation)).steps).flatMap(
      (step) => [step.action, step.detail ?? ""].join(" ").replace(/PPO2|PO2|O2/g, "").match(/\d+(\.\d+)?/g) ?? [],
    );
    expect(numbers).toEqual(["0.19"]);
  });
});

describe("what differs between the generations", () => {
  test("assembly wording differs in step 21 only", () => {
    const gen1 = textOf(getChecklist("assembly", "gen1"));
    const gen2 = textOf(getChecklist("assembly", "gen2"));
    const differing = Object.keys(gen1.steps).filter(
      (stepId) => JSON.stringify(gen1.steps[stepId]) !== JSON.stringify(gen2.steps[stepId]),
    );
    expect(differing).toEqual(["route-cables"]);
    expect(gen1.steps["route-cables"]?.detail).toContain("counterlung pockets.");
    expect(gen2.steps["route-cables"]?.detail).toContain("counterlung pocket.");
    expect({ ...gen2, checklistId: "", steps: {} }).toEqual({ ...gen1, checklistId: "", steps: {} });
  });

  test("survival wording is the same in both generations", () => {
    const gen1 = textOf(getChecklist("survival", "gen1"));
    const gen2 = textOf(getChecklist("survival", "gen2"));
    expect({ ...gen2, checklistId: "" }).toEqual({ ...gen1, checklistId: "" });
  });

  test("preflight wording differs in the standing reminders only", () => {
    const gen1 = textOf(getChecklist("preflight", "gen1"));
    const gen2 = textOf(getChecklist("preflight", "gen2"));
    expect({ ...gen2, checklistId: "", reminders: [] }).toEqual({ ...gen1, checklistId: "", reminders: [] });
    expect(gen1.reminders).toEqual(["Do a bubble check on every dive.", "Know your PO2 at all times."]);
    expect(gen2.reminders).toEqual([]);
  });

  test("post dive wording matches wherever both generations have the manufacturer's step", () => {
    const gen1 = textOf(getChecklist("postDive", "gen1"));
    const gen2 = textOf(getChecklist("postDive", "gen2"));
    for (const stepId of Object.keys(gen1.steps)) {
      // The manufacturer's item on a first generation unit; an added step with its own wording on a second.
      if (stepId === "power-off") continue;
      expect(gen2.steps[stepId]).toEqual(gen1.steps[stepId]);
    }
    expect(gen2.steps["power-off"]).not.toEqual(gen1.steps["power-off"]);
    expect(Object.keys(gen2.steps).filter((stepId) => gen1.steps[stepId] === undefined)).toEqual(["cylinder-contents"]);
    expect(gen1.steps["cylinder-contents"]).toBeUndefined();
    expect(gen2.steps["cylinder-contents"]?.action).toBe(
      textOf(getChecklist("survival", "gen2")).steps["cylinder-contents"]?.action,
    );
  });

  test("assembly reminds the diver to run preflight, in both generations", () => {
    for (const generation of UNIT_GENERATIONS) {
      expect(textOf(getChecklist("assembly", generation)).reminders).toEqual([
        "Run Preflight before every dive, without exception.",
      ]);
    }
  });

  test("the scrubber step reads differently for an EAC and for sorb, and USED_SORB_ALERT carries alert severity", () => {
    const text = stepText("assembly", "gen1", "load-scrubber");
    expect(text.action).toBe("Load the scrubber canister.");
    expect(text.detail).toContain("Sorb:");
    expect(text.detail).toContain("EAC:");
    expect(text.variants?.map((variant) => [variant.when.equals, variant.action])).toEqual([
      ["eac", "Check the EAC, mark or note its direction, and install it."],
      ["sorb", "Pack the canister with sorb."],
    ]);
    expect(USED_SORB_ALERT.severity).toBe("alert");
    expect(USED_SORB_ALERT.text).toContain("Used granular absorbent is selected for this step.");
    expect(USED_SORB_ALERT.text).toContain("fresh absorbent");
    expect(USED_SORB_ALERT.text).toContain("does not block it");
    expect(USED_SORB_ALERT.text).not.toMatch(/[\u2012-\u2015\u2212]/);
  });

  test.each(UNIT_GENERATIONS)("assembly %s oxygen-on names the official bar blank and the app unit setting", (generation) => {
    const hint = stepText("assembly", generation, "oxygen-on").fields?.["oxygen-pressure"]?.hint ?? "";
    expect(hint).toContain("manufacturer's checklist prints bar");
    expect(hint).toContain("unit you chose in Settings");
  });

  test.each(UNIT_GENERATIONS)("survival %s internal battery hint names the Assembly list origin", (generation) => {
    const hint = stepText("survival", generation, "voltages-and-cells-air").fields?.["internal-volts"]?.hint ?? "";
    expect(hint).toBe("Minimum depends on the battery type, from the Assembly list (applied by this app).");
  });
});
