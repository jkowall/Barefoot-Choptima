import { useState } from "react";
import type { CellPosition, ChecklistKind, FieldRole } from "../../checklists/types";
import { activity, CELL_POSITIONS, cellExpiry, cellSeries, compareInstants, expiryLevel, positionSeries, pressureSeries, roleSeries, scrubberFacts } from "../../engine";
import type { CellPoint, LinearityThresholds, RecordedValue, SeriesPoint, StatsRun } from "../../engine";
import { describeExpiry } from "../../engine/cells/messages";
import {
  ACTIVITY_COUNTS_NOTE,
  describeExternalBatteryMinimum,
  GAS_VALUES_NOTE,
  INTERNAL_BATTERY_NOTE,
  SCRUBBER_NOTE,
  SCRUBBER_TIME_NOTE,
} from "../../engine/stats/messages";
import { Callout, ChevronRightIcon, LineChart, SegmentedChoice, severityTone, StatusBadge, type ChartSeriesInput, type SeriesSlot } from "../../ui";
import { currentContent, runTitle } from "../content";
import { formatDateTime, formatSpan, localCalendarDate, secondsBetween } from "../format";
import { navigate, useNow } from "../hooks";
import { newerUnresolvedDiveTime, newerUnresolvedFinish, newerUnresolvedReading } from "../omitted";
import { displayValue } from "../runner/values";
import { isUnresolved } from "../standing";
import { selectCell, thresholds, useApp, type CellEntry } from "../store";
import { fieldMinimum, rangeWords, runsInRange, seriesPoints, statsRuns, STATUS_RANGES, type FlagWords, type StatusRange } from "../stats";
import { CELLS, STATUS, SIBLINGS } from "../words";
import { BLENDER_URL, PLANNER_URL } from "../siblings";
import { DiveLogPanel } from "./DiveLogPanel";
import { CellCharts, NoticeLines, type CellLine } from "./charts";
import { RigViewer } from "../../rig/RigViewer";

const MAX_LINES = 4;
const SLOTS: readonly SeriesSlot[] = [0, 1, 2, 3];

/**
 * Status: what the records show over time, from src/engine/stats/. It reports and never judges:
 * every value is shown as typed, and every caption is the stats or cell wording module's.
 */
export function Status() {
  const { runs, cells, settings } = useApp();
  const now = useNow(60_000);
  const [range, setRange] = useState<StatusRange>("90d");
  const all = statsRuns(runs);
  const inRange = runsInRange(all, range, now);
  // Rule 5.17: runs whose merged records clash or could not be checked are in none of the figures.
  const leftOut = runsInRange(runs.filter((run) => isUnresolved(run)), range, now).length;
  const current = thresholds(settings);
  // Status shows only after first run, which records the generation; there is no fallback.
  const generation = settings?.generation;
  if (generation === undefined) return null;

  return (
    <div className="bf-screen bf-status">
      <RigViewer generation={generation} key={generation} />
      <div className="bf-status__top">
        <p className="bf-panel__note">{STATUS.intro}</p>
        <div className="bf-status__range">
          <SegmentedChoice
            hint={STATUS.rangeHint}
            label={STATUS.rangeLabel}
            name="status-range"
            onChange={setRange}
            options={STATUS_RANGES.map((value) => ({ value, label: STATUS.ranges[value] }))}
            value={range}
          />
        </div>
      </div>
      {leftOut > 0 && <Callout title={STATUS.unresolvedLeftOut(leftOut)} tone="caution">{STATUS.unresolvedLeftOutBody}</Callout>}
      <CellsSection all={all} cells={cells} current={current} inRange={inRange} now={now} />
      <DiveLogPanel />
      <ElectronicsSection generation={generation} inRange={inRange} />
      <GasSection inRange={inRange} pressureUnit={settings?.pressureUnit ?? "bar"} />
      <ScrubberSection all={all} />
      <ActivitySection all={all} generation={generation} inRange={inRange} now={now} />
    </div>
  );
}

/** Whole days in service; under one day, "Less than a day". It is not a timer. */
function inService(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  return days < 1 ? STATUS.lessThanADay : STATUS.inServiceDays(days);
}

function latestWith(points: readonly CellPoint[], gas: "air" | "oxygen"): CellPoint | undefined {
  return [...points].reverse().find((point) => (gas === "air" ? point.air : point.oxygen) !== undefined);
}

function installedAt(entry: CellEntry): string | undefined {
  return [...entry.state.history].reverse().find((item) => item.type === "cell.installed")?.at;
}

function CellsSection({ all, inRange, cells, current, now }: {
  readonly all: readonly StatsRun[];
  readonly inRange: readonly StatsRun[];
  readonly cells: readonly CellEntry[];
  readonly current: LinearityThresholds;
  readonly now: number;
}) {
  const today = localCalendarDate(now);
  const existing = new Set(cells.map((entry) => entry.record.id));
  const byPositionAll = positionSeries(all, current, existing);
  const byPositionInRange = positionSeries(inRange, current, existing);

  // Every line with a reading in the range: each registered cell, then each position's readings with no cell.
  const candidates: (CellLine & { readonly latest: string })[] = [
    ...cells.flatMap((entry) => {
      const points = cellSeries(inRange, entry.record.id, current);
      const latest = points.at(-1)?.at;
      return latest === undefined ? [] : [{ id: entry.record.id, label: entry.record.serial, slot: 0 as SeriesSlot, points, byPosition: false, latest }];
    }),
    ...CELL_POSITIONS.flatMap((position) => {
      const points = byPositionInRange[position] ?? [];
      const latest = points.at(-1)?.at;
      return latest === undefined ? [] : [{ id: `position-${position}`, label: STATUS.positionLine(position), slot: 0 as SeriesSlot, points, byPosition: true, latest }];
    }),
  ];
  // The four read most recently, then put in a fixed order (by label) so each keeps its look while the set is the same.
  const chosen = [...candidates].sort((a, b) => compareInstants(b.latest, a.latest)).slice(0, MAX_LINES);
  const lines: CellLine[] = [...chosen]
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
    .map((line, index) => ({ id: line.id, label: line.label, slot: SLOTS[index] ?? 0, points: line.points, byPosition: line.byPosition }));
  const more = candidates.length - chosen.length;
  const everyCell = [...cells].sort((a, b) => (a.record.serial < b.record.serial ? -1 : a.record.serial > b.record.serial ? 1 : 0));

  return (
    <section aria-labelledby="status-cells" className="bf-panel bf-status__section">
      <h2 className="bf-panel__title" id="status-cells">{STATUS.cellsTitle}</h2>
      {cells.length === 0 && <p className="bf-panel__note">{STATUS.noCells}</p>}
      <ul className="bf-status__positions">
        {CELL_POSITIONS.map((position) => (
          <PositionFacts
            all={all}
            current={current}
            entry={cells.find((entry) => entry.state.status === "in-service" && entry.state.position === position)}
            key={position}
            now={now}
            position={position}
            positionPoints={byPositionAll[position] ?? []}
            today={today}
          />
        ))}
      </ul>
      {more > 0 && <p className="bf-panel__note">{STATUS.moreLines(more)}</p>}
      <CellCharts current={current} emptyText={STATUS.cellsEmpty} lines={lines} runs={inRange} />
      {everyCell.length > 0 && (
        <div className="bf-status__every-cell">
          <h3 className="bf-summary__subhead">{STATUS.everyCellTitle}</h3>
          <p className="bf-panel__note">{STATUS.everyCellNote}</p>
          <ul className="bf-status__cell-links">
            {everyCell.map((entry) => (
              <li key={entry.record.id}>
                <button
                  className="bf-status__cell-link"
                  onClick={() => {
                    selectCell(entry.record.id);
                    navigate("cells");
                  }}
                  type="button"
                >
                  <span className="bf-reading"><span className="bf-sr-only">{CELLS.serial} </span>{entry.record.serial}</span>
                  <span className="bf-status__cell-status">{entry.state.status === "in-service" ? CELLS.statusInService(entry.state.position ?? "") : entry.state.status === "retired" ? CELLS.statusRetired : CELLS.statusSpare}</span>
                  <ChevronRightIcon className="bf-icon" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** One position: the cell in it (serial, time in service, expiry headline in its own severity) and the latest readings as typed. */
function PositionFacts({ position, entry, all, current, positionPoints, today, now }: {
  readonly position: CellPosition;
  readonly entry: CellEntry | undefined;
  readonly all: readonly StatsRun[];
  readonly current: LinearityThresholds;
  readonly positionPoints: readonly CellPoint[];
  readonly today: string;
  readonly now: number;
}) {
  const runs = useApp((state) => state.runs);
  const points = entry === undefined ? positionPoints : cellSeries(all, entry.record.id, current);
  const air = latestWith(points, "air")?.air;
  const oxygen = latestWith(points, "oxygen")?.oxygen;
  // A newer reading of either gas may be in a run left out: judged from the older of the two shown,
  // and from the start while either has none.
  const shownSince = air === undefined || oxygen === undefined ? undefined : compareInstants(air.at, oxygen.at) < 0 ? air.at : oxygen.at;
  const newer = newerUnresolvedReading(runs, entry === undefined ? { position } : { cellId: entry.record.id }, shownSince);
  const since = entry === undefined ? undefined : installedAt(entry);
  const span = since === undefined ? undefined : secondsBetween(since, now);
  const expiry = entry === undefined ? undefined : describeExpiry(cellExpiry(entry.record), expiryLevel(cellExpiry(entry.record), today), entry.state.status, entry.record.doNotUseAfter);
  return (
    <li className="bf-status__position" id={"status-cell-" + position}>
      <p className="bf-cell-grid__position">{STATUS.position(position)}</p>
      <dl className="bf-facts">
        <div>
          <dt>{CELLS.serial}</dt>
          <dd>{entry === undefined ? <span className="bf-cell-page__missing">{STATUS.noCellAtPosition}</span> : <span className="bf-reading">{entry.record.serial}</span>}</dd>
        </div>
        {entry !== undefined && (
          <div>
            <dt>{STATUS.inServiceFor}</dt>
            <dd>{span === undefined ? <span className="bf-cell-page__missing">{STATUS.notRecorded}</span> : <span className="bf-facts__value">{inService(span)}</span>}</dd>
          </div>
        )}
        {expiry !== undefined && (
          <div>
            <dt>{STATUS.expiry}</dt>
            <dd><StatusBadge tone={severityTone(expiry.severity)}>{expiry.headline}</StatusBadge></dd>
          </div>
        )}
        <div>
          <dt>{STATUS.latestAir}</dt>
          <dd>{air === undefined ? <span className="bf-cell-page__missing">{STATUS.noReading}</span> : <span className="bf-reading">{air.raw}{"\u00a0"}mV</span>}</dd>
        </div>
        <div>
          <dt>{STATUS.latestOxygen}</dt>
          <dd>{oxygen === undefined ? <span className="bf-cell-page__missing">{STATUS.noReading}</span> : <span className="bf-reading">{oxygen.raw}{"\u00a0"}mV</span>}</dd>
        </div>
      </dl>
      {newer && <Callout title={STATUS.newerUnresolved} tone="caution" />}
    </li>
  );
}

function roleLine(runs: readonly StatsRun[], role: FieldRole, label: string, slot: SeriesSlot, outside: FlagWords<SeriesPoint>): ChartSeriesInput {
  return { id: role, label, slot, points: seriesPoints(roleSeries(runs, role), outside) };
}

function ElectronicsSection({ inRange, generation }: { readonly inRange: readonly StatsRun[]; readonly generation: "gen1" | "gen2" }) {
  const outside = rangeWords(inRange);
  // The minimum is the one the diver's current Assembly list carries; it is never typed twice.
  const minimum = fieldMinimum(currentContent("assembly", generation).definition, "battery-external-volts");
  return (
    <section aria-labelledby="status-electronics" className="bf-panel bf-status__section">
      <h2 className="bf-panel__title" id="status-electronics">{STATUS.electronicsTitle}</h2>
      <div className="bf-cell-charts__pair">
        <div className="bf-cell-charts__chart">
          <LineChart flagLegend={STATUS.flagLegend}
            axisLabel={STATUS.volts}
            emptyText={STATUS.batteryEmpty}
            {...(minimum === undefined ? {} : { reference: { value: minimum, label: STATUS.minimumLine(String(minimum)) } })}
            series={[roleLine(inRange, "battery-external-volts", STATUS.externalChart, 0, outside)]}
            title={STATUS.externalChart}
          />
          {minimum !== undefined && <NoticeLines notices={[describeExternalBatteryMinimum(minimum)]} />}
        </div>
        <div className="bf-cell-charts__chart">
          <LineChart flagLegend={STATUS.flagLegend} axisLabel={STATUS.volts} emptyText={STATUS.batteryEmpty} series={[roleLine(inRange, "battery-internal-volts", STATUS.internalChart, 1, outside)]} title={STATUS.internalChart} />
          <NoticeLines notices={[INTERNAL_BATTERY_NOTE]} />
        </div>
      </div>
    </section>
  );
}

function GasSection({ inRange, pressureUnit }: { readonly inRange: readonly StatsRun[]; readonly pressureUnit: "bar" | "psi" }) {
  const outside = rangeWords(inRange);
  // A pressure typed in the other unit is converted only to place its point; the table shows it as typed.
  const pressure = (role: FieldRole, label: string, slot: SeriesSlot): ChartSeriesInput => ({
    id: role,
    label,
    slot,
    points: seriesPoints(pressureSeries(inRange, role, pressureUnit), outside, (point) => point.chartValue),
  });
  return (
    <section aria-labelledby="status-gas" className="bf-panel bf-status__section">
      <h2 className="bf-panel__title" id="status-gas">{STATUS.gasTitle}</h2>
      <NoticeLines notices={[GAS_VALUES_NOTE]} />
      <div className="bf-cell-charts__pair">
        <LineChart flagLegend={STATUS.flagLegend}
          axisLabel={STATUS.pressureAxis(pressureUnit)}
          emptyText={STATUS.pressureEmpty}
          series={[pressure("oxygen-cylinder-pressure", STATUS.atBuild, 0), pressure("oxygen-pressure-remaining", STATUS.afterDive, 1)]}
          title={STATUS.cylinderChart}
        />
        <LineChart flagLegend={STATUS.flagLegend}
          axisLabel={STATUS.pressureAxis(pressureUnit)}
          emptyText={STATUS.leakEmpty}
          series={[pressure("leakdown-start-pressure", STATUS.leakStart, 0), pressure("leakdown-end-pressure", STATUS.leakEnd, 1)]}
          title={STATUS.leakChart}
        />
      </div>
      <div className="bf-cell-charts__pair">
        <LineChart flagLegend={STATUS.flagLegend}
          axisLabel={STATUS.percentAxis}
          emptyText={STATUS.mixEmpty}
          series={[
            roleLine(inRange, "oxygen-o2-percent", STATUS.oxygenO2, 0, outside),
            roleLine(inRange, "diluent-o2-percent", STATUS.diluentO2, 1, outside),
            roleLine(inRange, "diluent-he-percent", STATUS.diluentHe, 2, outside),
          ]}
          title={STATUS.mixChart}
        />
        <LineChart flagLegend={STATUS.flagLegend}
          axisLabel={STATUS.percentAxis}
          emptyText={STATUS.mixEmpty}
          series={[roleLine(inRange, "bailout2-o2-percent", STATUS.bailoutO2, 0, outside), roleLine(inRange, "bailout2-he-percent", STATUS.bailoutHe, 2, outside)]}
          title={STATUS.bailoutChart}
        />
      </div>
      <p className="bf-sibling-pointer">
        <a href={BLENDER_URL} rel="noopener noreferrer" target="_blank">{SIBLINGS.mixPointer}<span className="bf-sr-only"> ({SIBLINGS.newTab})</span></a>
        {" · "}
        <a href={PLANNER_URL} rel="noopener noreferrer" target="_blank">{SIBLINGS.bailoutPointer}<span className="bf-sr-only"> ({SIBLINGS.newTab})</span></a>
      </p>
    </section>
  );
}

/** A value recorded under a role in one run, shown the way the run's record shows it. */
function shownValue(run: StatsRun | undefined, role: FieldRole, value: RecordedValue | undefined, text: ReturnType<typeof currentContent>["text"] | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (run === undefined || text === undefined) return value.kind === "number" ? `${value.raw}\u00a0${value.unit}` : undefined;
  for (const section of run.definition.sections) {
    for (const step of section.steps) {
      const field = step.fields.find((candidate) => candidate.role === role);
      if (field !== undefined) return displayValue(field, value, text, step.id);
    }
  }
  return undefined;
}

function ScrubberSection({ all }: { readonly all: readonly StatsRun[] }) {
  const runs = useApp((state) => state.runs);
  const facts = scrubberFacts(all);
  const build = facts.build;
  const newer = newerUnresolvedFinish(runs, ["assembly"], build?.endedAt);
  // The total runs from the build on, whatever the period shown, so it says itself what it leaves out.
  const missingTime = build !== undefined && newerUnresolvedDiveTime(runs, build.endedAt);
  const run = build === undefined ? undefined : all.find((candidate) => candidate.state.runId === build.runId);
  const text = build === undefined ? undefined : runs.find((candidate) => candidate.runId === build.runId)?.content?.text;
  const fact = (label: string, role: FieldRole, value: RecordedValue | undefined) => {
    const shown = shownValue(run, role, value, text);
    return (
      <div>
        <dt>{label}</dt>
        <dd>{shown === undefined ? <span className="bf-cell-page__missing">{STATUS.notRecorded}</span> : <span className="bf-facts__value">{shown}</span>}</dd>
      </div>
    );
  };
  return (
    <section aria-labelledby="status-scrubber" className="bf-panel bf-status__section">
      <h2 className="bf-panel__title" id="status-scrubber">{STATUS.scrubberTitle}</h2>
      {newer !== undefined && <Callout title={STATUS.newerUnresolvedBuild} tone="caution" />}
      {build === undefined ? <p className="bf-panel__empty">{STATUS.scrubberNone}</p> : (
        <>
          <dl className="bf-facts bf-facts--inline">
            <div>
              <dt>{STATUS.scrubberBuild}</dt>
              <dd><span className="bf-facts__value">{formatDateTime(build.endedAt)}</span></dd>
            </div>
            {fact(STATUS.scrubberKind, "scrubber-kind", build.kind)}
            {fact(STATUS.scrubberSorb, "scrubber-sorb-type", build.sorbType)}
            {fact(STATUS.scrubberCondition, "scrubber-condition", build.condition)}
            {fact(STATUS.scrubberMinutes, "scrubber-minutes-used", build.minutesUsed)}
            <div>
              <dt>{STATUS.diveTimeSince}</dt>
              <dd>
                <span className="bf-facts__value bf-reading">{total(facts.diveMinutesSince)}{"\u00a0"}min</span>
                <span className="bf-summary__mark">{STATUS.diveCount(facts.diveTimesSince.length)}</span>
                {missingTime && <span className="bf-summary__mark">{STATUS.diveTimePartial}</span>}
              </dd>
            </div>
          </dl>
          {missingTime && <Callout title={STATUS.diveTimeUnresolved} tone="caution" />}
        </>
      )}
      <NoticeLines notices={build === undefined ? [SCRUBBER_NOTE] : [SCRUBBER_NOTE, SCRUBBER_TIME_NOTE]} />
    </section>
  );
}

const KINDS: readonly ChecklistKind[] = ["assembly", "survival", "preflight", "postDive"];

/** A computed total, shown without float noise. Each value it sums was typed; the total is not stored. */
function total(value: number): string {
  return Number(value.toFixed(2)).toString();
}

function ActivitySection({ all, inRange, now, generation }: { readonly all: readonly StatsRun[]; readonly inRange: readonly StatsRun[]; readonly now: number; readonly generation: "gen1" | "gen2" }) {
  const runs = useApp((state) => state.runs);
  const counts = activity(inRange);
  const lastBuild = activity(all).latestCompleted.assembly;
  // Over every run, whatever the period shown, like the time since it.
  const newerBuild = newerUnresolvedFinish(runs, ["assembly"], lastBuild?.endedAt);
  const since = lastBuild === undefined ? undefined : secondsBetween(lastBuild.endedAt, now);
  const recent = counts.runs.filter((run) => run.kind === "assembly" && run.status === "completed").slice(-5).reverse();
  const title = (runId: string) => {
    const run = runs.find((candidate) => candidate.runId === runId);
    return run?.content === undefined ? runId : runTitle(run.content.text, run.state.sectionIds);
  };
  return (
    <section aria-labelledby="status-activity" className="bf-panel bf-status__section">
      <h2 className="bf-panel__title" id="status-activity">{STATUS.activityTitle}</h2>
      <dl className="bf-counts bf-status__counts">
        {KINDS.map((kind) => (
          <div key={kind}><dt>{currentContent(kind, generation).text.title}: {STATUS.completedRuns}</dt><dd>{counts.byList[kind].completed}</dd></div>
        ))}
        <div><dt>{STATUS.dives}</dt><dd>{counts.dives}</dd></div>
        <div><dt>{STATUS.diveTime}</dt><dd>{total(counts.diveMinutes)}<span className="bf-counts__unit">{"\u00a0"}min</span></dd></div>
        <div><dt>{STATUS.sinceBuild}</dt><dd>{since === undefined ? <span className="bf-counts__none">{STATUS.noBuild}</span> : formatSpan(since)}</dd></div>
      </dl>
      {newerBuild !== undefined && <Callout title={STATUS.newerUnresolvedBuild} tone="caution" />}
      <h3 className="bf-summary__subhead">{STATUS.recentBuilds}</h3>
      {recent.length === 0 ? <p className="bf-panel__empty">{STATUS.noBuilds}</p> : (
        <div className="bf-table-wrap">
          <div className="bf-table-scroll">
            <table className="bf-table bf-table--stack">
              <thead>
                <tr>
                  <th scope="col">{STATUS.columnWhen}</th>
                  <th scope="col">{STATUS.columnList}</th>
                  <th className="bf-table__number" scope="col">{STATUS.columnSkipped}</th>
                  <th className="bf-table__number" scope="col">{STATUS.columnEarly}</th>
                  <th className="bf-table__number" scope="col">{STATUS.columnFlags}</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((run) => (
                  <tr key={run.runId}>
                    <td className="bf-table__lead">{formatDateTime(run.startedAt)}</td>
                    <td className="bf-table__lead">{title(run.runId)}</td>
                    <td className="bf-table__number bf-reading" data-label={STATUS.columnSkipped}>{run.skippedSteps}</td>
                    <td className="bf-table__number bf-reading" data-label={STATUS.columnEarly}>{run.timersFinishedEarly}</td>
                    <td className="bf-table__number bf-reading" data-label={STATUS.columnFlags}>{run.valuesOutOfRange}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <NoticeLines notices={[ACTIVITY_COUNTS_NOTE]} />
    </section>
  );
}
