import type { Layer, Point } from "./geometry";

/**
 * A regulator, drawn in millimetres like the rest of the worn layers: a first stage on a valve's
 * outlet, a hose to a second stage, and a hose to a pressure gauge. Shapes and sizes are
 * approximate. No make, model, logo, or label is depicted.
 */
export interface RegulatorPlan {
  /** The tip of the valve outlet the first stage screws into. */
  readonly outlet: Point;
  /** The unit vector the outlet points along. */
  readonly direction: Point;
  /** Where the hose to the second stage runs, after it leaves the first stage. */
  readonly secondVia: readonly Point[];
  /** Where the second stage sits. */
  readonly second: Point;
  /** Where the hose to the pressure gauge runs. */
  readonly gaugeVia: readonly Point[];
  /** Where the pressure gauge sits. */
  readonly gauge: Point;
}

const along = (p: Point, d: Point, k: number): Point => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
const plus = (p: Point, q: Point): Point => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];

/** A first stage's body, with its yoke nut on the outlet and an end cap. Returns its two hose ports. */
function firstStage(d: Layer, outlet: Point, direction: Point): { low: Point; high: Point } {
  const start = along(outlet, direction, 2);
  d.rod("alloy", start, along(start, direction, 14), 20, 20, 8);
  d.rod("chrome", along(start, direction, 14), along(start, direction, 66), 21);
  d.rod("chrome", along(start, direction, 66), along(start, direction, 72), 23);
  d.rod("seal", along(start, direction, 72), along(start, direction, 76), 18);
  // Turret and ports: the low-pressure port faces up, the high-pressure port down.
  const middle = along(start, direction, 40);
  const low = plus(middle, [0, 30, 0]);
  const high = plus(middle, [0, -30, 0]);
  d.rod("chrome", middle, low, 9);
  d.rod("chrome", middle, high, 8);
  return { low, high };
}

/** A second stage: the case, its purge cover, the exhaust tee, and the mouthpiece, facing the diver's front. */
function secondStage(d: Layer, at: Point) {
  d.rod("seal", plus(at, [0, 0, -16]), plus(at, [0, 0, 16]), 31, 31, 24);
  d.rod("alloy", plus(at, [0, 0, 16]), plus(at, [0, 0, 20]), 26, 22, 24);
  d.box("seal", plus(at, [0, -32, 0]), [48, 20, 26], 8);
  d.rod("seal", plus(at, [0, 0, -16]), plus(at, [0, 0, -40]), 11, 13);
  d.rod("chrome", plus(at, [0, 24, 0]), plus(at, [0, 40, 0]), 7);
}

/** A pressure gauge: case, bezel, and lens. */
function gauge(d: Layer, at: Point) {
  d.rod("seal", plus(at, [0, 0, -14]), plus(at, [0, 0, 10]), 33, 33, 24);
  d.rod("chrome", plus(at, [0, 0, 10]), plus(at, [0, 0, 14]), 31, 31, 24);
  d.rod("lens", plus(at, [0, 0, 14]), plus(at, [0, 0, 16]), 27, 27, 24);
  d.rod("chrome", plus(at, [0, 18, 0]), plus(at, [0, 40, 0]), 7);
}

export function regulator(d: Layer, plan: RegulatorPlan) {
  const { low, high } = firstStage(d, plan.outlet, plan.direction);
  d.tube("seal", 6.5, [low, plus(low, [0, 24, 0]), ...plan.secondVia, plus(plan.second, [0, 52, 0])]);
  secondStage(d, plan.second);
  d.tube("seal", 5, [high, plus(high, [0, -24, 0]), ...plan.gaugeVia, plus(plan.gauge, [0, 52, 0])]);
  gauge(d, plan.gauge);
}
