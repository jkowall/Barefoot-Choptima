import { describe, expect, it } from "vitest";
import { headerFromSettings, settingsWith } from "../app/store";
import { settingsProblems, type Settings } from "../storage";
import { testEnvironment } from "../storage/testing";
import {
  changeLayout, defaultUnit, initialRig, isRig, layout, matchTo, MAX_STAGES, profile, rigLabel, setCylinder, STAGE_LABEL_MAX, stageProfile,
  type Cylinder, type Layout, type Rig,
} from "./config";
import { assemblyOf, canDetach, isRemoved, partIds, togglePart, type Selection } from "./parts";

const layouts: Layout[] = ["single", "manifold", "independent", "sidemount"];
const cylinders: Cylinder[] = [
  { material: "steel", size: 50 }, { material: "steel", size: 80 }, { material: "steel", size: 100 },
  { material: "aluminum", size: 50 }, { material: "aluminum", size: 80 }, { material: "aluminum", size: 100 },
];
const aluminum80: Cylinder = { material: "aluminum", size: 80 };
const mixed: Rig = { ...initialRig, matched: false, right: aluminum80 };
const legacy: Settings = {
  pressureUnit: "bar", generation: "gen1", idleGapThresholdSeconds: 1800,
  updated: "1797000000000-0000-device1", unitSerial: "CM-7",
};

describe("cylinder selection", () => {
  it("distinguishes all 84 visual setups, counting left and right in diver order", () => {
    expect(cylinders.map(c => profile(c).name)).toEqual(["LP50", "HP80", "HP100", "AL50", "AL80", "AL100"]);
    const labels = new Set<string>();
    for (const mode of layouts) {
      const split = mode === "independent" || mode === "sidemount";
      for (const left of cylinders) {
        for (const right of split ? cylinders : [left]) {
          const rig = { ...changeLayout(initialRig, mode), left, right, matched: !split };
          expect(isRig(rig)).toBe(true);
          expect(settingsProblems({ ...legacy, rig })).toEqual([]);
          labels.add(rigLabel(rig));
        }
      }
    }
    expect(labels.size).toBe(84);
    expect(rigLabel(mixed)).toBe("Independent doubles · L LP50 / R AL80");
  });

  it("edits both cylinders while linked and only the chosen side while unlinked", () => {
    for (const side of ["left", "right"] as const) {
      const linked = matchTo(mixed, side);
      expect(linked).toEqual({ ...mixed, left: mixed[side], right: mixed[side], matched: true });
      const next: Cylinder = { material: "steel", size: 100 };
      expect(setCylinder(linked, side, next)).toEqual({ ...linked, left: next, right: next });
      expect(setCylinder(mixed, side, next)).toEqual({ ...mixed, [side]: next });
    }
    expect(mixed.right).toEqual(aluminum80);
  });

  it("starts a new layout matched to the left, with a bridge only for manifolded doubles", () => {
    for (const source of layouts) {
      const base = changeLayout(initialRig, source);
      const from = source === "independent" || source === "sidemount" ? { ...base, matched: false, right: aluminum80 } : base;
      for (const target of layouts) {
        if (target === source) continue;
        const next = changeLayout(from, target);
        expect(layout(next)).toBe(target);
        expect(isRig(next)).toBe(true);
        expect(next).toMatchObject({
          left: from.left, right: from.left, matched: true,
          manifold: target === "manifold", bcd: target === "sidemount" ? "sidemount" : "wing",
        });
      }
    }
    expect(changeLayout({ ...initialRig, bcd: "jacket" }, "single").bcd).toBe("jacket");
  });

  it("retains the Halcyon BCD across back mounts and switches to the harness for sidemount", () => {
    const rig: Rig = { ...initialRig, bcd: "halcyon" };
    for (const target of layouts) {
      expect(changeLayout(rig, target).bcd).toBe(target === "sidemount" ? "sidemount" : "halcyon");
    }
  });

  it("rejects invalid profiles, conflicting options and inherited BCD names", () => {
    const invalid = [
      ...[null, {}, { ...defaultUnit, fitting: "alt" }, { ...defaultUnit, oxygen: "AL80" },
        { ...defaultUnit, display: "toString" }, { ...defaultUnit, bagColor: "invalid" },
        { ...defaultUnit, controller: "unknown" }, { ...defaultUnit, skidPlate: 1 }].map(unit => ({ ...mixed, unit })),
      null, {}, { ...initialRig, mount: "other" }, { ...initialRig, bcd: "toString" }, { ...initialRig, media: "unknown" },
      { ...initialRig, manifold: 0 }, { ...initialRig, matched: "true" },
      { ...mixed, right: null }, { ...mixed, left: { material: "carbon", size: 50 } },
      { ...mixed, right: { material: "steel", size: "80" } }, { ...mixed, left: { material: "steel", size: 85 } },
      { ...initialRig, right: { material: "steel", size: 100 } },
      { ...initialRig, right: { material: "aluminum", size: 50 } },
      { ...initialRig, mount: "single", manifold: true }, { ...initialRig, mount: "sidemount", manifold: true },
      { ...initialRig, mount: "single", matched: false }, { ...initialRig, manifold: true, matched: false },
    ];
    for (const rig of invalid) {
      expect(isRig(rig)).toBe(false);
      expect(settingsProblems({ ...legacy, rig })).toEqual(["settings.rig is invalid"]);
    }
  });
});

describe("parts tray", () => {
  it("keeps fixed hardware with its parent even when asked to detach it", () => {
    for (const part of ["bag", "opv", "oxygenMav", "diluent", "counterlungs", "mounts"] as const) {
      expect(assemblyOf(part)).toBe("bag");
      expect(togglePart([], { part })).toEqual([]);
    }
    expect(assemblyOf("solenoid")).toBe("head");
    expect(togglePart([], { part: "solenoid" })).toEqual([]);
    expect(canDetach({ part: "scrubber", detail: "Granular absorbent" })).toBe(false);
    expect(canDetach({ part: "head", detail: "Premix tube O-ring" })).toBe(false);
    const tray = togglePart([], { part: "head" });
    expect(isRemoved({ part: "solenoid" }, tray)).toBe(true);
    expect(isRemoved({ part: "power", detail: "SOLO cap" }, tray)).toBe(true);
    expect(isRemoved({ part: "power", detail: "Controller cap" }, tray)).toBe(false);
  });

  it("keeps a detached detail when its parent is removed and restored", () => {
    expect(partIds).toHaveLength(20);
    const parent: Selection = { part: "head", detail: "Sensor plate" };
    const child = { part: "cells", detail: "Cell 1" } as const;
    const sibling = { part: "cells", detail: "Cell 2" } as const;
    const oneOut = togglePart([], child);
    expect(isRemoved(parent, oneOut)).toBe(false);
    expect(isRemoved(sibling, oneOut)).toBe(false);
    const allOut = togglePart(oneOut, parent);
    expect(isRemoved(sibling, allOut)).toBe(true);
    expect(isRemoved({ part: "power", detail: child.detail }, allOut)).toBe(false);
    expect(togglePart(allOut, sibling)).toEqual(allOut);
    expect(togglePart(allOut, child)).toEqual(allOut);
    const restored = togglePart(allOut, parent);
    expect(restored).toEqual([child]);
    expect(isRemoved(sibling, restored)).toBe(false);
    expect(togglePart(restored, child)).toEqual([]);
  });
});

function value<T>(result: { ok: true; value: T } | { ok: false; error: { code: string } }): T {
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

describe("offline rig preference", () => {
  it("reads legacy settings without adding a default rig on import", async () => {
    const repo = await testEnvironment().open();
    const doc = value(await repo.exportAll());
    value(await repo.importAll({ ...doc, settings: legacy }));
    expect(value(await repo.readSettings())).toStrictEqual(legacy);
    expect(value(await repo.exportAll()).settings).toStrictEqual(legacy);
  });

  it("round-trips only the latest rig across reload and JSON import, keeping it out of run headers", async () => {
    const env = testEnvironment("source");
    const repo = await env.open();
    const first = settingsWith(legacy, { rig: initialRig }, value(await repo.nextStamp()));
    value(await repo.writeSettings(first));
    const unit = { ...defaultUnit, bagColor: "olive", controller: "nerd2", fitting: "qc6", oxygen: "LP27", skidPlate: true } as const;
    const rig: Rig = { ...mixed, unit, bcd: "halcyon" };
    const latest = settingsWith(first, { rig }, value(await repo.nextStamp()));
    value(await repo.writeSettings(latest));
    const changed = settingsWith(latest, { pressureUnit: "psi", generation: "gen2" }, value(await repo.nextStamp()));
    value(await repo.writeSettings(changed));
    repo.close();
    const reopened = await env.open();
    const expected = { ...legacy, generation: "gen2", pressureUnit: "psi", rig, updated: changed.updated };
    expect(value(await reopened.readSettings())).toStrictEqual(expected);
    const doc = value(await reopened.exportAll());
    expect(doc.settings).toStrictEqual(expected);
    const target = await testEnvironment("target").open();
    value(await target.importAll(JSON.parse(JSON.stringify(doc))));
    const imported = value(await target.readSettings());
    expect(imported).toStrictEqual(expected);
    expect(headerFromSettings(imported)).toStrictEqual(headerFromSettings(legacy));
  });

  it("refuses malformed writes and imports without changing the saved rig", async () => {
    const repo = await testEnvironment().open();
    const saved = { ...legacy, rig: mixed };
    value(await repo.writeSettings(saved));
    const bad = { ...saved, updated: value(await repo.nextStamp()), rig: { ...mixed, manifold: true } };
    const problems = ["settings.rig is invalid"];
    expect(await repo.writeSettings(bad)).toMatchObject({ ok: false, error: { code: "invalid-input", problems } });
    const doc = value(await repo.exportAll());
    expect(await repo.importAll({ ...doc, settings: bad })).toEqual({ ok: false, error: { code: "invalid-import", problems } });
    expect(value(await repo.readSettings())).toStrictEqual(saved);
  });
});

describe("regulators and stage cylinders in the saved rig", () => {
  it("accepts a rig without the new fields, with regulators off, and with up to three labeled stages", () => {
    expect(isRig(initialRig)).toBe(true);
    expect(isRig({ ...initialRig, regulators: false })).toBe(true);
    expect(isRig({ ...initialRig, stages: [{ size: 40, label: "EAN50" }, { size: 80, label: "21/35" }, { size: 40, label: "" }] })).toBe(true);
  });

  it("refuses a fourth stage, an unknown size, a label too long or with surrounding space, and a non-boolean regulators", () => {
    const stage = { size: 40, label: "O2" };
    expect(isRig({ ...initialRig, stages: [stage, stage, stage, stage] })).toBe(false);
    expect(isRig({ ...initialRig, stages: [{ size: 50, label: "O2" }] })).toBe(false);
    expect(isRig({ ...initialRig, stages: [{ size: 40, label: "x".repeat(STAGE_LABEL_MAX + 1) }] })).toBe(false);
    expect(isRig({ ...initialRig, stages: [{ size: 40, label: " O2" }] })).toBe(false);
    expect(isRig({ ...initialRig, regulators: "yes" })).toBe(false);
    expect(MAX_STAGES).toBe(3);
  });

  it("keeps regulators and stages through a change of layout", () => {
    const rig: Rig = { ...initialRig, regulators: false, stages: [{ size: 80, label: "EAN50" }] };
    for (const target of layouts) {
      const next = changeLayout(rig, target);
      expect(next.regulators).toBe(false);
      expect(next.stages).toEqual(rig.stages);
      expect(isRig(next)).toBe(true);
    }
  });

  it("uses the AL40 and AL80 bodies for stages", () => {
    expect(stageProfile(40).name).toBe("AL40");
    expect(stageProfile(40).diameter).toBeCloseTo(5.25 * 0.0254, 6);
    expect(stageProfile(80).length).toBeCloseTo(25.9 * 0.0254, 6);
  });
});
