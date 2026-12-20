import { type Point, X, Y, tau } from "./geometry";
import type { Unit } from "./index";
import type { Media } from "../config";

// All positions are illustration coordinates. The electronics end is on the
// diver's left (+X). Inner faces are modeled too so they survive isolation.
export function canister(unit: Unit, y: number, variant: Media) {
  const { scrubber, head, lid, solenoid } = unit;
  const pivot: Point = [0, y, 0];
  scrubber.turn("graphite", pivot, X, [
    [-110, 63], [-110, 69], [-107, 72], [-97, 72], [-95, 69], [95, 69],
    [97, 72], [107, 72], [110, 69], [110, 63], [-110, 63],
  ]);
  scrubber.turn("steel", pivot, X, [[-120, 6], [-120, 8], [102, 8], [102, 6], [-120, 6]]);
  const cartridge = variant === "cartridge";
  const media = scrubber.detail(cartridge ? "Absorbent cartridge" : "Granular absorbent");
  media.turn("ceramic", pivot, X, [
    [-96, 9], [-96, 60], [-95, 62], [95, 62], [96, 60], [96, 9], [-96, 9],
  ]);
  if (cartridge) {
    for (const s of [-1, 1]) media.ring("trim", [s * 90, y, 0], X, 62, 1);
  } else {
    // Represent loose media as a single volume with granules on its cut face.
    for (let i = 0; i < 540; i++) {
      const a = i * 2.39996, r = Math.sqrt(130 + i * 6.25);
      media.cylinder(i % 6 === 0 ? "trim" : "ceramic", [-96, y + r * Math.sin(a), r * Math.cos(a)], X, 1.6, 1 + i % 4, 5);
    }
  }
  const trap = lid.detail("Water trap");
  for (const s of [-1, 1]) {
    const end = s < 0 ? lid : head;
    const axis: Point = [s, 0, 0];
    end.turn("polymer", pivot, axis, [
      [99, 59], [99, 62], [110, 62], [110, 72], [113, 74], [124, 74],
      [127, 71], [150, 71], [156, 68], [161, 59], [161, 56], [155, 56],
      [150, 60], [126, 60], [125, 59], [99, 59],
    ]);
    end.ring("graphite", [s * 116, y, 0], X, 74, 1.4);
    end.ring("gasket", [s * 128, y, 0], X, 71, 1.35);
    (s < 0 ? trap : head).turn("gasket", pivot, axis, [
      [109, 62], [109, 71], [111, 71], [111, 62], [109, 62],
    ]);
    for (const x of [102, 107]) end.ring("rubber", [s * x, y, 0], X, 62, 1.55);
    // Index marks on the cap and shell.
    end.box("ceramic", [s * 118, y, 74.4], [11, 2, 1]);
    scrubber.box("ceramic", [s * 102, y, 72.4], [10, 2, 1]);
    // Grip ribs and recessed screw heads.
    for (let i = 0; i < 20; ++i) {
      const a = i * tau / 20;
      end.cylinder("graphite", [s * 138, y + 70 * Math.sin(a), 70 * Math.cos(a)], X, 3, 19, 8);
      if (i % 4 === 0) {
        const p: Point = [s * 160, y + 61 * Math.sin(a), 61 * Math.cos(a)];
        end.cylinder("steel", p, X, 3.5, 4, 12);
        end.cylinder("gasket", p, X, 1.8, 4.3, 6);
      }
    }
    end.cylinder("polymer", [140 * s, y + 67, -14], Y, 24, 24);
    end.cylinder("graphite", [140 * s, y + 76, -14], Y, 28, 9);
    end.ring("rubber", [140 * s, y + 79, -14], Y, 26, 2);
  }

  const nut = scrubber.detail("Bore plug nut");
  nut.cylinder("polymer", [cartridge ? -102 : -113, y, 0], X, 13, 12, 6);
  nut.turn("alloy", [cartridge ? -96 : -119, y, 0], [cartridge ? 1 : -1, 0, 0],
    [[0, 0], [0, 9], [6, 6], [6, 0]]);
  const screen = scrubber.detail("Mesh screen & filter disc");
  screen.cylinder("trim", [101, y, 0], X, 59, 1.6);
  screen.ring("alloy", [98, y, 0], X, 58, 1.4);
  for (let i = -54; i <= 54; i += 6) {
    const length = 2 * Math.sqrt(58 * 58 - i * i);
    screen.box("alloy", [98, y + i, 0], [.7, .9, length]);
    screen.box("alloy", [98, y, i], [.7, length, .9]);
  }
  if (!cartridge) {
    const plate = scrubber.detail("Top plate");
    plate.turn("graphite", pivot, X, [[-102, 49], [-102, 60], [-100, 60], [-100, 49], [-102, 49]]);
    for (let i = -48; i <= 48; i += 4) {
      const length = 2 * Math.sqrt(50 * 50 - i * i);
      plate.box("alloy", [-100, y + i, 0], [.5, .6, length]);
      plate.box("alloy", [-100, y, i], [.5, length, .6]);
    }
    plate.hose("steel", [[-102, -48 + y, 0], [-111, -35 + y, 0], [-111, 35 + y, 0], [-102, 48 + y, 0]], 1.2);
    const spring = scrubber.detail("Wave spring");
    spring.hose("steel", Array.from({ length: 37 }, (_, i) => {
      const a = tau * i / 36;
      return [-105 + 2 * Math.sin(5 * a), y + 54 * Math.cos(a), 54 * Math.sin(a)];
    }), 1.1);
  }

  lid.turn("graphite", pivot, X, [[-172, 0], [-172, 38], [-169, 50], [-162, 59], [-159, 59], [-159, 0]]);
  lid.ring("rubber", [-171, y, 0], X, 45, 2);
  lid.cylinder("polymer", [-174, y, 0], X, 22, 6, 12);
  trap.turn("polymer", pivot, X, [
    [-160, 0], [-160, 44], [-148, 44], [-120, 21], [-120, 18], [-151, 38], [-155, 38], [-155, 0],
  ]);
  trap.ring("gasket", [-148, y, 0], X, 44, 2);
  trap.turn("polymer", pivot, X, [[-123, 20], [-123, 24], [-113, 63], [-111, 67], [-111, 60], [-120, 20]]);

  const disk = head.detail("Sensor plate");
  disk.cylinder("graphite", [145, y, 0], X, 57, 6);
  disk.cylinder("steel", [138, y, 0], X, 8, 11, 12);
  head.cylinder("polymer", [159, y, 0], X, 57, 8);
  head.ring("rubber", [163, y, 0], X, 47, 3);
  head.cylinder("graphite", [164, y, 0], X, 38, 5);
  const tube = head.detail("Premix tube");
  tube.turn("polymer", pivot, X, [[80, 4], [80, 6], [144, 6], [144, 4], [80, 4]]);
  tube.ring("rubber", [99, y, 0], X, 6, 1.3);
  ["1", "2", "3C", "3H"].forEach((label, i) => {
    const cy = y + 22 * (i < 2 ? 1 : -1), cz = i % 2 ? 22 : -22;
    const cell = unit.cells.detail("Cell " + label);
    cell.turn("ceramic", [130, cy, cz], X, [
      [-20, 0], [-20, 7], [-17, 7], [-16, 12], [-14, 14], [9, 14], [10, 8], [16, 8], [16, 0],
    ], 24);
    cell.ring("rubber", [115, cy, cz], X, 12, 1, 20);
    cell.cylinder("alloy", [110, cy, cz], X, 4, 2, 16);
    const plug = head.motion("cell" + label, [9, 0, 0]);
    plug.box("rubber", [146, cy, cz], [8, 11, 8], 1);
    plug.cylinder("alloy", [141, cy, cz], X, 2.5, 3);
    head.hose("trim", [[149, cy, cz], [155, cy, cz], [154, cy, cz / 2], [151, y, 0]], 1.4);
  });
  for (const s of [-1, 1]) {
    head.cylinder("steel", [169, y, 32 * s], X, 8, 14, 6);
    head.cylinder("rubber", [179, y, 32 * s], X, 7, 10);
    head.ring("alloy", [182, y, 32 * s], X, 7, .9, 12);
  }
  solenoid.box("graphite", [170, y, 0], [17, 34, 21], 3);
  solenoid.cylinder("steel", [179, y, 0], Y, 8, 43, 6);
  solenoid.cylinder("polymer", [179, y + 2, 0], Y, 11, 25);
  solenoid.cylinder("alloy", [183, y - 19, 0], X, 6, 20, 6);
}
