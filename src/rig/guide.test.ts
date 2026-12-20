import { Box3, Mesh, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { ASSEMBLY_GEN1, ASSEMBLY_GEN2 } from "../checklists/assembly";
import { defaultUnit } from "./config";
import { cueFor, cues, inTray } from "./guide";
import { canDetach, keyOf, partIds, stepPart, type Selection } from "./parts";
import { bindClip, playback, type Playback } from "./playback";
import { buildUnit } from "./unit";

describe("read-only assembly illustrations", () => {
  it("only offers relevant clips, leaving inspection, readings, loose media and offboard hardware alone", () => {
    expect(cueFor("bore-plug", "cartridge", true, "gen1")).toBeUndefined();
    expect(cueFor("cells-in-air", "cartridge", true, "gen2")).toBeUndefined();
    expect(cueFor("load-scrubber", "granular", true, "gen1")).toBeUndefined();
    expect(cueFor("cover-and-cylinder", "cartridge", false, "gen2")).toBeUndefined();
    expect(cueFor("toString", "cartridge", true, "gen1")).toBeUndefined();
    expect(cueFor("install-head", "granular", false, "gen2")).toBeDefined();
    expect(inTray(cues["install-head"], [{ part: "cells", detail: "Cell 3C" }])).toBe(true);
    expect(inTray(cues["connect-loop-hoses"], [{ part: "loopHoses", detail: "Inhale hose" }])).toBe(true);
    expect(inTray(cues["connect-loop-hoses"], [{ part: "oxygen" }])).toBe(false);
  });

  it.each([ASSEMBLY_GEN1, ASSEMBLY_GEN2])("binds every $generation clip to its step, real joints and seated transforms", definition => {
    const unit = buildUnit(definition.generation, "cartridge", { ...defaultUnit, skidPlate: true });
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
    const steps = definition.sections.flatMap(s => s.steps);
    expect(steps.filter(s => cues[s.id]).map(s => s.officialNumber)).toEqual([9, 11, 12, 16, 17, 19, 20, 21, 22, 23]);
    for (const id of Object.keys(cues)) {
      const cue = cueFor(id, "cartridge", true, definition.generation)!;
      expect(steps.some(s => s.id === id)).toBe(true);
      expect(stepPart(id)).toBeDefined();
      for (const track of cue.tracks) {
        if ("joints" in track) {
          for (const joint of track.joints) expect(joints.some(node => node.userData.motion.id === joint)).toBe(true);
        } else {
          for (const target of track.targets) {
            expect([...tagged.values()].map(keyOf)).toContain(keyOf(target));
            if (target.detail) expect(canDetach(target)).toBe(true);
          }
        }
      }
      const sample = bindClip(cue, tagged, joints);
      const resting = state();
      sample(0);
      expect(state()).not.toEqual(resting);
      if (id === "install-head" || id === "mount-canister") {
        expect(unit.head.position).toEqual(unit.solenoid.position);
        expect(unit.head.position).toEqual(unit.cells.position);
      }
      if (id === "water-trap-tubes") {
        expect(unit.bag.position.length() + unit.counterlungs.position.length()).toBe(0);
        const socket = definition.generation === "gen1" ? -.138 : .015;
        for (const tube of unit.counterlungs.children) {
          const tip = new Box3().setFromObject(tube, true).max.y;
          expect(socket - tip).toBeCloseTo(.009, 3);
        }
      }
      sample(.52);
      const paused = state();
      sample(.14);
      sample(.52);
      expect(state()).toEqual(paused);
      sample(1);
      const final = state();
      expect(final.every((value, i) => Math.abs(value - resting[i]) < 1e-9), id).toBe(true);
    }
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
