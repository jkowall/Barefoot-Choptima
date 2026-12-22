import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { cellSeries } from "../../engine";
import { TREND_INVALID_OXYGEN } from "../../engine/cells/driftMessages";
import { driveRun, DEFAULT_THRESHOLDS } from "../../engine/testing/realRuns";
import { CELLS } from "../words";
import { CellTrend } from "./Trend";

it("explains a missing normalized point when the pressure is valid and the recorded oxygen is invalid", () => {
  const run = driveRun({ kind: "assembly", generation: "gen2", seed: 120, startSeconds: 0, cellsByPosition: { "1": "one" } });
  const [point] = cellSeries([run], "one", DEFAULT_THRESHOLDS);
  const loaded = { runId: run.state.runId, state: run.state, events: run.events, header: { diver: "", location: "", buddy: "", unitSerial: "", surfacePressure: "1013" } };
  const html = renderToStaticMarkup(<CellTrend points={[{ ...point, oxygenFraction: { origin: "invalid", value: undefined } }]} runs={[loaded]} />);
  expect(html).toContain(TREND_INVALID_OXYGEN);
  expect(html).not.toContain(CELLS.trendNoPressure);
});
