import { Box3, Mesh, Vector3, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { CHECKLISTS, UNIT_GENERATIONS } from "../checklists";
import { defaultUnit, type Media } from "./config";
import { focusAngle, projectedBounds } from "./framing";
import { benchFor, cueFor, cueLabel, cues, hiddenForLoading, inTray, seatedAt } from "./guide";
import { canDetach, keyOf, partIds, stepPart, type Selection } from "./parts";
import { bindClip, playback, type Playback } from "./playback";
import { markingFor } from "./marking";
import { buildUnit } from "./unit";

/** The unit with everything a clip can move, as the scene tags it. */
function rigged(generation: (typeof UNIT_GENERATIONS)[number], media: Media = "cartridge") {
  const unit = buildUnit(generation, media, { ...defaultUnit, skidPlate: true });
  const tagged = new Map<Object3D, Selection>();
  const joints: Object3D[] = [];
  for (const part of partIds) {
    tagged.set(unit[part], { part });
    unit[part].traverse(node => {
      if (node.userData.detail) tagged.set(node, { part, detail: node.userData.detail });
      if (node.userData.motion) joints.push(node);
    });
  }
  const state = () => [...tagged.keys(), ...joints].flatMap(node =>
    [...node.position.toArray(), ...node.quaternion.toArray(), ...(node instanceof Mesh ? node.morphTargetInfluences ?? [] : [])]);
  return { unit, tagged, joints, state };
}

describe("read-only assembly illustrations", () => {
  it("only offers relevant clips, leaving inspection, readings, loose media and offboard hardware alone", () => {
    for (const media of ["cartridge", "granular"] as const) {
      expect(cueFor("bore-plug", media, true, "gen1")?.bench).toEqual(["scrubber"]);
    }
    expect(cueFor("cells-in-air", "cartridge", true, "gen2")).toBeUndefined();
    expect(cueFor("load-scrubber", "granular", true, "gen1")).toBeUndefined();
    expect(cueFor("cover-and-cylinder", "cartridge", false, "gen2")).toBeUndefined();
    expect(cueFor("toString", "cartridge", true, "gen1")).toBeUndefined();
    expect(cueFor("install-head", "granular", false, "gen2")).toBeDefined();
    expect(inTray(cues["install-head"], [{ part: "cells", detail: "Cell 3C" }])).toBe(true);
    expect(inTray(cues["connect-loop-hoses"], [{ part: "loopHoses", detail: "Inhale hose" }])).toBe(true);
    expect(inTray(cues["connect-loop-hoses"], [{ part: "oxygen" }])).toBe(false);
  });

  it("has a clip for the steps that put parts together, look into the canister or test the loop, and no others", () => {
    for (const generation of UNIT_GENERATIONS) {
      const shipped = CHECKLISTS.filter(list => list.generation === generation);
      expect(Object.fromEntries(shipped.map(list => [list.kind, list.sections.flatMap(s => s.steps).filter(s => cues[s.id]).map(s => s.officialNumber ?? s.id)]))).toEqual({
        assembly: [7, 8, 9, 10, 11, 12, 16, 17, 19, 20, 21, 22, 23, 24, 25],
        survival: ["scrubber-installed", "valves-and-pressure-checks"],
        preflight: [],
        postDive: ["scrubber-out", "disassemble-loop"],
      });
      const ids = new Set(shipped.flatMap(list => list.sections.flatMap(s => s.steps.map(step => step.id))));
      expect(Object.keys(cues).filter(id => !ids.has(id))).toEqual([]);
    }
  });

  it.each(UNIT_GENERATIONS)("binds every %s clip to its step, real joints and seated transforms", generation => {
    const { unit, tagged, joints, state } = rigged(generation);
    // Sorb is held by a plate and a spring that an EAC does without.
    const sorbOnly = ["scrubber/Top plate", "scrubber/Wave spring"];
    expect([...rigged(generation, "granular").tagged.values()].map(keyOf)).toEqual(expect.arrayContaining(sorbOnly));
    for (const id of Object.keys(cues)) {
      const cue = cueFor(id, "cartridge", true, generation)!;
      expect(stepPart(id)).toBeDefined();
      for (const track of cue.tracks) {
        if ("joints" in track) {
          for (const joint of track.joints) expect(joints.some(node => node.userData.motion.id === joint)).toBe(true);
        } else {
          for (const target of track.targets) {
            expect([...sorbOnly, ...[...tagged.values()].map(keyOf)]).toContain(keyOf(target));
            if (target.detail) expect(canDetach(target)).toBe(true);
          }
        }
      }
      const sample = bindClip(cue, tagged, joints);
      const resting = state();
      const seated = seatedAt(cue);
      sample(1 - seated);
      // A swell bends the surfaces and moves no part.
      expect(cue.tracks.length === 0).toBe(!!cue.breath);
      if (cue.breath) expect(state()).toEqual(resting);
      else expect(state()).not.toEqual(resting);
      if (id === "install-head" || id === "install-lid" || id === "mount-canister") {
        expect(unit.head.position).toEqual(unit.solenoid.position);
        expect(unit.head.position).toEqual(unit.cells.position);
      }
      if (id === "water-trap-tubes") {
        expect(unit.bag.position.length() + unit.counterlungs.position.length()).toBe(0);
        const socket = generation === "gen1" ? -.138 : .015;
        for (const tube of unit.counterlungs.children) {
          const tip = new Box3().setFromObject(tube, true).max.y;
          expect(socket - tip).toBeCloseTo(.009, 3);
        }
      }
      if (id === "install-head" || id === "install-lid") {
        expect(cue.bench).toEqual(["scrubber", "head", "cells", "solenoid", "lid"]);
        expect(inTray(cue, [{ part: id === "install-head" ? "lid" : "head" }])).toBe(true);
        unit.head.updateMatrixWorld(true);
        const tube = unit.head.getObjectByName("Premix tube")!;
        expect(new Box3().setFromObject(tube).min.x).toBeGreaterThan(new Box3().setFromObject(unit.scrubber).max.x);
        for (const t of [0, .25, .5, .72, .86, 1]) {
          sample(t);
          const x = unit.head.position.x;
          expect(x).toBeCloseTo(-unit.lid.position.x, 10);
          expect(x > 0).toBe(t < .72);
          expect(unit.head.position).toEqual(unit.cells.position);
          expect(unit.head.position).toEqual(unit.solenoid.position);
          const angle = unit.head.children[0].rotation.x;
          expect(angle).toBeCloseTo(-unit.lid.children[0].rotation.x, 10);
          expect(angle).toBeCloseTo(t <= .72 ? .58 : t === 1 ? 0 : .29, 8);
        }
      }
      sample(.52);
      const paused = state();
      sample(.14);
      sample(.52);
      expect(state()).toEqual(paused);
      sample(seated);
      const final = state();
      expect(final.every((value, i) => Math.abs(value - resting[i]) < 1e-9), id).toBe(true);
    }
  });

  it.each(UNIT_GENERATIONS.flatMap(generation => (["cartridge", "granular"] as const).map(media => [generation, media] as const)))(
    "lays the parts of the %s canister with its %s out clear of each other", (generation, media) => {
      const { unit, tagged, joints } = rigged(generation, media);
      const sample = bindClip(cueFor("scrubber-record", media, true, generation)!, tagged, joints);
      const named = (name: string) => [...tagged].find(([, { detail }]) => detail === name)![0];
      const box = (node: Object3D) => new Box3().setFromObject(node, true);
      const tube = named("Premix tube");
      const rim = box(unit.scrubber).max.x;
      for (let percent = 0; percent <= 100; percent++) {
        sample(percent / 100);
        if (tube.position.y === 0) continue;
        unit.head.updateMatrixWorld(true);
        const bounds = box(tube);
        expect(bounds.min.x).toBeGreaterThan(rim);
        expect(bounds.max.x).toBeLessThan(box(named("Sensor plate")).min.x);
      }
      sample(1);
      for (const part of partIds) unit[part].updateMatrixWorld(true);
      const inside = media === "cartridge" ? ["Absorbent cartridge"] : ["Wave spring", "Top plate"];
      const below = [unit.lid, named("Bore plug nut"), ...inside.map(named), named("Premix tube")].map(box);
      below.slice(1).forEach((part, i) => expect(part.min.x - below[i].max.x).toBeGreaterThan(.015));
      // They lie in a row under the canister and the head. Loose sorb stays where it is held, in the canister.
      const mesh = box(named("Mesh screen & filter disc"));
      for (const part of below) expect(part.max.y).toBeLessThan(mesh.min.y);
      expect(box(named("Sensor plate")).min.x - mesh.max.x).toBeGreaterThan(.05);
      if (media === "granular") expect(named("Granular absorbent").position.length()).toBe(0);
    });

  it("shows the canister as it is at each step: empty to inspect, and with its scrubber highlighted to record it", () => {
    const inspect = cueFor("inspect-canister", "cartridge", true, "gen2")!;
    const record = cueFor("scrubber-record", "cartridge", true, "gen2")!;
    for (const scrubber of ["Absorbent cartridge", "Granular absorbent"]) {
      expect(hiddenForLoading("inspect-canister", scrubber, inspect)).toBe(true);
      expect(hiddenForLoading("scrubber-record", scrubber, record)).toBe(false);
      for (const step of ["scrubber-record", "scrubber-installed", "scrubber-out"]) {
        expect(cues[step].lit).toContainEqual({ part: "scrubber", detail: scrubber });
      }
    }
    expect(hiddenForLoading("inspect-canister", "Bore plug nut", inspect)).toBe(false);
    expect(hiddenForLoading("inspect-canister", undefined, inspect)).toBe(false);
    // The flush is done on the closed canister, off the unit and without a motion.
    expect(cueFor("oxygen-flush", "cartridge", true, "gen2")).toBeUndefined();
    expect(benchFor("oxygen-flush")).toEqual(["scrubber", "head", "cells", "solenoid", "lid"]);
  });

  it("swells the loop for the positive check, draws it in for the negative one, and says which it shows", () => {
    const positive = cues["positive-test"], negative = cues["negative-test"], both = cues["valves-and-pressure-checks"];
    expect([0, .4, 1].map(positive.breath!)).toEqual([0, .5, 1]);
    expect([0, .4, 1].map(t => negative.breath!(t) + 0)).toEqual([0, -.5, -1]);
    expect([cueLabel(positive, 0), cueLabel(negative, 0)]).toEqual(["Positive", "Negative"]);
    // The Survival step names the positive check first. The loop comes to rest between the two.
    expect([0, .36, .6, 1].map(t => both.breath!(t) + 0)).toEqual([0, 1, 0, -1]);
    expect([0, 36, 59, 60, 100].map(percent => cueLabel(both, percent))).toEqual(["Positive", "Positive", "Positive", "Negative", "Negative"]);
    for (let t = 0; t <= 1; t += .01) expect(Math.abs(both.breath!(t))).toBeLessThanOrEqual(1);
    // The camera is set for the largest swell, wherever in the clip it comes.
    expect(both.extremes?.map(both.breath!)).toEqual([1]);
    expect([cueLabel(cues["bore-plug"], 50), cueLabel(cues["scrubber-record"], 50)]).toEqual(["Assembly", "Parts"]);
  });

  it("puts the parts back before anything else moves them, whichever end of the clip that is", () => {
    for (const step of ["scrubber-record", "positive-test", "install-head"]) {
      let position = -1;
      const cue = cues[step];
      const player = playback(value => { position = value; }, () => {}, true, 0, 0, cue);
      // With reduced motion the clip stands at its end: apart, swollen or put together.
      expect(position, step).toBe(1);
      player.restore();
      expect(position, step).toBe(step === "install-head" ? 1 : 0);
    }
  });

  it("shows the loose fill alone on the bench without a timeline or marking props", () => {
    const { scrubber } = buildUnit("gen1", "granular");
    const step = "load-scrubber";
    const cue = cueFor(step, "granular", true, "gen1");
    expect(cue).toBeUndefined();
    expect(benchFor(step, cue)).toEqual(["scrubber"]);
    expect(markingFor(step, scrubber)).toBeUndefined();
    expect(scrubber.getObjectByName("Absorbent cartridge")).toBeUndefined();
    expect(hiddenForLoading(step)).toBe(false);
    expect(hiddenForLoading(step, "Granular absorbent")).toBe(false);
    for (const name of ["Bore plug nut", "Top plate", "Wave spring"]) {
      expect(hiddenForLoading(step, name)).toBe(true);
      expect(hiddenForLoading("bore-plug", name)).toBe(false);
    }
  });

  it.each(["gen1", "gen2"] as const)("keeps the %s felt tip on each growing stroke and the core clear", generation => {
    const { scrubber } = buildUnit(generation);
    const cartridge = scrubber.getObjectByName("Absorbent cartridge")!;
    const before = new Box3().setFromObject(scrubber);
    for (const step of [undefined, ...Object.keys(cues).filter(key => key !== "load-scrubber")]) {
      expect(markingFor(step, scrubber)).toBeUndefined();
    }
    const cue = cues["load-scrubber"];
    const sample = bindClip(cue, new Map([[cartridge, { part: "scrubber", detail: cartridge.name }]]), []);
    const mark = markingFor("load-scrubber", scrubber)!;
    const { marker, lines, props } = mark;
    const position = (t: number) => {
      sample(t);
      mark.sample(t);
      scrubber.updateMatrixWorld(true);
    };
    for (const t of [.36, .02, .13, .16, .31, .4, .06, .26]) {
      position(t);
      const line = lines[t <= .16 ? 0 : 1];
      const tip = marker.getWorldPosition(new Vector3());
      expect(line.visible && marker.visible).toBe(true);
      expect(new Box3().setFromObject(marker, true).max.x).toBeCloseTo(tip.x, 8);
      expect(tip.distanceTo(line.localToWorld(new Vector3(0, 1, 0)))).toBeLessThan(1e-8);
      expect(tip.x).toBeCloseTo(cartridge.position.x - .096, 8);
      expect(cartridge.position.x + .096).toBeLessThan(-.12);
    }
    for (const t of [.18, .19, .2, .21, .22]) {
      position(t);
      expect(marker.position.x).toBeLessThan(-.004);
      expect(lines[1].visible).toBe(false);
      expect(lines[0].position.y + lines[0].scale.y).toBeLessThan(-.014);
    }
    // Measure once as the scene does, then seek through the entire stroke,
    // including the raised pen, from both the camera and the shadow light.
    const clip = playback(position, () => {}, false, 0, 0, cue);
    for (const direction of [focusAngle({ part: "scrubber" }, "load-scrubber"), new Vector3(3.6, 4.4, 4.1)]) {
      const bounds = new Box3();
      clip.measure(() => bounds.union(projectedBounds(props, direction)));
      bounds.expandByScalar(1e-7);
      for (let percent = 0; percent <= 100; percent++) {
        clip.control(percent, 0);
        expect(bounds.containsBox(projectedBounds(props, direction)), String(percent)).toBe(true);
      }
    }
    position(.5);
    expect(marker.position.x).toBeLessThan(-.04);
    const outside = cartridge.position.x;
    for (const t of [.52, .75, 1]) {
      position(t);
      expect(marker.visible).toBe(false);
      expect(lines.every(line => line.visible)).toBe(true);
      expect(lines[1].position.y).toBeGreaterThan(.014);
      expect(cartridge.position.x > outside).toBe(t > .54);
      expect(lines[0].getWorldPosition(new Vector3()).x).toBeCloseTo(cartridge.position.x - .096, 8);
    }
    expect(cartridge.position.x).toBe(0);
    props.removeFromParent();
    expect(new Box3().setFromObject(scrubber)).toEqual(before);
  });

  it("includes the lifted pen in measurements and restores the custom clock position", () => {
    let t = 0;
    const cue = cues["load-scrubber"];
    const player = playback(value => { t = value; }, () => {}, false, 0, 0, cue);
    player.tick(2300);
    const poses: number[] = [];
    player.measure(() => poses.push(t));
    expect(poses).toEqual([0, .16, .18, .22, .24, .4, .5, 1]);
    expect(t).toBe(.5);
    player.preference(true);
    expect(t).toBe(1);
  });

  it("pauses, samples bounds without changing progress, replays and responds to reduced motion", () => {
    const frames: Playback[] = [];
    let position = 0;
    const player = playback(value => { position = value; }, frame => frames.push(frame), false, 0, 500);
    expect(player.tick(300)).toBe(true);
    expect(position).toBe(0);
    player.tick(1625);
    expect(position).toBe(.5);
    player.control("toggle", 1625);
    expect(player.tick(4000)).toBe(false);
    const endpoints: number[] = [];
    player.measure(() => endpoints.push(position));
    expect(endpoints).toEqual([0, 1]);
    expect(position).toBe(.5);
    player.control(25, 5000);
    player.control("toggle", 5010);
    expect(player.tick(8000)).toBe(false);
    expect(position).toBe(1);
    player.control("toggle", 9000);
    expect(position).toBe(0);
    player.preference(true);
    expect(frames.at(-1)).toEqual({ reduced: true, playing: false, percent: 100 });
    player.control(40, 9100);
    expect(player.tick(11000)).toBe(false);
    expect(position).toBe(.4);
    player.restore();
    expect(position).toBe(1);
  });

  it("keeps the clip at its starting pose below the fold and pauses it offscreen", () => {
    let position = 0;
    const player = playback(value => { position = value; }, () => {}, false, 0, 250);
    player.visible(false, 0);
    expect(player.tick(9000)).toBe(false);
    expect(position).toBe(0);
    player.visible(true, 10000);
    player.tick(11375);
    expect(position).toBe(.5);
    player.visible(false, 11375);
    player.visible(true, 15375);
    player.tick(15375);
    expect(position).toBe(.5);
  });
});
