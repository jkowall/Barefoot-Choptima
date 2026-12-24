import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { CellPosition, ChecklistKind, FieldRole } from "../../checklists/types";
import { activity, CELL_POSITIONS, cellExpiry, cellSeries, expiryLevel, positionSeries, pressureSeries, roleSeries, scrubberFacts } from "../../engine";
import type { CellEvent, CellPoint, LinearityThresholds, Moment, RecordedValue, SeriesPoint, StatsRun } from "../../engine";
import { describeExpiry } from "../../engine/cells/messages";
import {
  ACTIVITY_COUNTS_NOTE,
  describeExternalBatteryMinimum,
  GAS_VALUES_NOTE,
  INTERNAL_BATTERY_NOTE,
  SCRUBBER_NOTE,
  SCRUBBER_TIME_NOTE,
} from "../../engine/stats/messages";
import { Button, Callout, ChevronRightIcon, LineChart, ModelIcon, SegmentedChoice, severityTone, Stage, StatusBadge, type ChartSeriesInput, type SeriesSlot } from "../../ui";
import { clocksOf } from "../clocks";
import { latestReadings, newestReading } from "../cells/latest";
import { currentContent, titleOfRun } from "../content";
import { formatDateTime, formatDay, formatSpan, localCalendarDate, secondsBetween } from "../format";
import { navigate, useNow } from "../hooks";
import { Mark } from "../Mark";
import { NoticeLines } from "../NoticeLines";
import { MissingCellDetails } from "../DueCells";
import { cellsUncertain, cellsWithoutDetails, existingCells, othersWithoutDetails } from "../due";
import { hidesRecords, lastOf, latestShownUnknown, newerUnresolvedDiveTime, newerUnresolvedFinish, newerUnresolvedReading } from "../omitted";
import { displayValue } from "../runner/values";
import { partsStill } from "../stills";
import { useUnitModel } from "../unitModel";
import { exploreFrom, selectCell, selectSheet, thresholds, useApp, type CellEntry, type LoadedRun } from "../store";
import { fieldMinimum, rangeWords, runsInRange, seriesPoints, statsRuns, STATUS_RANGES, type FlagWords, type StatusRange } from "../stats";
import { LIST_NAMES, CELLS, DIVE_LOG, NAV, SIBLINGS, STAGE, STATUS } from "../words";
import { BLENDER_URL, PLANNER_URL } from "../siblings";
import { DiveLogPanel } from "./DiveLogPanel";
import { CELL_MEASURES, CellChart, cellSeriesFor, MEASURE_TITLES, type CellLine, type CellMeasure } from "./charts";
import type { RecordGroup } from "../../rig/parts";

const MAX_LINES = 4;
const SLOTS: readonly SeriesSlot[] = [0, 1, 2, 3];

type StatusView = CellMeasure | "positions" | "dive-log" | "batteries" | "cylinder" | "leak" | "mixes" | "bailout" | "scrubber" | "activity";

/** Every view of the records, in the order the list under the open one gives them. */
const GROUPS: readonly { readonly title: string; readonly views: readonly StatusView[] }[] = [
  { title: STATUS.cellsTitle, views: [...CELL_MEASURES, "positions", "dive-log"] },
  { title: STATUS.unitTitle, views: ["batteries", "scrubber", "activity"] },
  { title: STATUS.gasTitle, views: ["cylinder", "leak", "mixes", "bailout"] },
];

const VIEW_TITLES: Readonly<Record<StatusView, string>> = {
  ...MEASURE_TITLES,
  positions: STATUS.positionsTitle,
  "dive-log": DIVE_LOG.title,
  batteries: STATUS.batteriesTitle,
  cylinder: STATUS.cylinderChart,
  leak: STATUS.leakChart,
  mixes: STATUS.mixChart,
  bailout: STATUS.bailoutChart,
  scrubber: STATUS.scrubberTitle,
  activity: STATUS.activityTitle,
};

/** The view the rig explorer's link to a part's records opens. */
const RECORD_VIEWS: Readonly<Record<RecordGroup, StatusView>> = { cells: "positions", electronics: "batteries", gas: "cylinder", scrubber: "scrubber" };

/** The views that show the latest records whatever the period, or none of them. */
const WHOLE_RECORD: ReadonlySet<StatusView> = new Set(["positions", "dive-log", "scrubber"]);

/**
 * Status: what the records show over time, from src/engine/stats/, one chart at a time, with the
 * latest values of the others in a list under it. It reports and never judges: every value is shown
 * as typed, and every caption is the stats or cell wording module's.
 */
export function Status() {
  const { runs, cells, cellEvents, settings, statusRecords } = useApp();
  const uncertain = useApp(cellsUncertain);
  const model = useUnitModel(settings?.generation, settings?.rig, true);
  const now = useNow(60_000);
  const [range, setRange] = useState<StatusRange>("90d");
  const [view, setView] = useState<StatusView>(statusRecords === undefined ? "oxygen" : RECORD_VIEWS[statusRecords]);
  const panel = useRef<HTMLDivElement>(null);
  // A chart chosen from the list opens above it: the focus and the screen go to it.
  const show = (next: StatusView) => {
    flushSync(() => setView(next));
    const heading = panel.current?.querySelector<HTMLElement>("h2");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "start" });
  };
  const all = statsRuns(runs);
  const inRange = runsInRange(all, range, now);
  // Runs in none of the figures: their records do not fit (rule 5.17), or this app does not hold their list.
  const leftOut = runsInRange(runs.filter(hidesRecords), range, now);
  const current = thresholds(settings);
  // Status shows only after first run, which records the generation; there is no fallback.
  const generation = settings?.generation;
  if (generation === undefined) return null;
  const pressureUnit = settings?.pressureUnit ?? "bar";
  const { lines, more } = cellLines(inRange, cells, cellEvents, current);

  return (
    <>
      <Stage
        actions={<Button icon={<ModelIcon />} onClick={() => { exploreFrom("status"); navigate("explorer"); }} variant="secondary">{STAGE.explore}</Button>}
        illustration={STAGE.illustration}
        model={model}
        picture={partsStill(generation)}
        size="short"
        title={NAV.status}
      />
      <div className="bf-screen bf-status">
        <div className="bf-status__view" ref={panel}>
          {!WHOLE_RECORD.has(view) && (
            <div className="bf-status__range">
              <SegmentedChoice
                joined
                hint={STATUS.rangeHint}
                label={STATUS.rangeLabel}
                name="status-range"
                onChange={setRange}
                options={STATUS_RANGES.map((value) => ({ value, label: STATUS.ranges[value] }))}
                value={range}
              />
            </div>
          )}
          {leftOut.length > 0 && <LeftOut runs={leftOut} />}
          {latestShownUnknown(runs, range, now, clocksOf(runs, now), existingCells(cells, cellEvents)) && <Callout title={STATUS.clocksDisagree} tone="caution" />}
          {(view === "oxygen" || view === "air" || view === "ratio") && (
            <section aria-label={VIEW_TITLES[view]} className="bf-status__section">
              {cells.length === 0 && !uncertain && <p className="bf-panel__note">{STATUS.noCells}</p>}
              {more > 0 && <p className="bf-panel__note">{STATUS.moreLines(more)}</p>}
              <CellChart current={current} emptyText={STATUS.cellsEmpty} level={2} lines={lines} measure={view} runs={inRange} />
            </section>
          )}
          {view === "positions" && <PositionsSection all={all} cells={cells} current={current} now={now} />}
          {/* A dive log is held only while Status shows, so its panel stays when another view is open. */}
          <div hidden={view !== "dive-log"}><DiveLogPanel /></div>
          {view === "batteries" && <BatteriesSection generation={generation} inRange={inRange} />}
          {(view === "cylinder" || view === "leak" || view === "mixes" || view === "bailout") && <GasSection inRange={inRange} pressureUnit={pressureUnit} view={view} />}
          {view === "scrubber" && <ScrubberSection all={all} now={now} />}
          {view === "activity" && <ActivitySection all={all} inRange={inRange} now={now} />}
        </div>
        <nav aria-label={STATUS.viewsLabel} className="bf-status__views">
          {GROUPS.map((group) => (
            <section aria-label={group.title} key={group.title}>
              <h2 className="bf-status__group">{group.title}</h2>
              <ul className="bf-rows">
                {group.views.map((item) => (
                  <li key={item}>
                    <button aria-current={item === view ? "true" : undefined} className="bf-row" onClick={() => show(item)} type="button">
                      <span className="bf-row__title">{VIEW_TITLES[item]}</span>
                      <span className="bf-row__value">{item === view ? STATUS.showing : <ViewValue all={all} cells={cells} current={current} inRange={inRange} lines={lines} now={now} pressureUnit={pressureUnit} view={item} />}</span>
                      <ChevronRightIcon className="bf-icon bf-row__chevron" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <p className="bf-panel__note">{STATUS.intro}</p>
      </div>
    </>
  );
}

/** The latest values of a view that is not open, exactly as typed, with a mark when one is flagged or a newer one is left out. */
function ViewValue({ view, lines, all, inRange, cells, current, pressureUnit, now }: {
  readonly view: StatusView;
  readonly lines: readonly CellLine[];
  readonly all: readonly StatsRun[];
  readonly inRange: readonly StatsRun[];
  readonly cells: readonly CellEntry[];
  readonly current: LinearityThresholds;
  readonly pressureUnit: "bar" | "psi";
  readonly now: number;
}) {
  const runs = useApp((state) => state.runs);
  const cellEvents = useApp((state) => state.cellEvents);
  const latest = (series: readonly ChartSeriesInput[], newerLeftOut = false) => {
    const points = series.flatMap((line) => line.points.at(-1) ?? []);
    return (
      <>
        {points.some((point) => point.flagged !== undefined) && <Mark alert words={`${STATUS.flagLegend}. `} />}
        {newerLeftOut && <Mark alert={false} words={`${STATUS.newerUnresolved} `} />}
        {points.length === 0 ? STATUS.noReading : shortList(points.map((point) => point.display))}
      </>
    );
  };
  const outside = rangeWords(inRange);
  const clocks = clocksOf(runs, now);
  const newerBuild = (after: Moment | undefined) => newerUnresolvedFinish(runs, ["assembly"], after, clocks) !== undefined && <Mark alert={false} words={`${STATUS.newerUnresolvedBuild} `} />;
  switch (view) {
    case "oxygen": case "air": case "ratio": {
      return latest(cellSeriesFor(view, lines, inRange, current), (view === "ratio" ? (["air", "oxygen"] as const) : [view]).some((gas) => {
        // When what a line shows was read: its ratio when it is one.
        const shown = (line: CellLine): Moment | undefined => (view === "ratio" ? line.points.filter((point) => point.ratio !== undefined).at(-1) : newestReading(line.points, gas));
        const newestShown = lastOf(lines.flatMap((line) => shown(line) ?? []));
        return lines.some((line) => {
          const [last, position] = [shown(line), line.points[0]?.position];
          return last !== undefined && position !== undefined && newerUnresolvedReading(runs, line.byPosition ? { position } : { cellId: line.id }, gas, last, clocks);
        }) || CELL_POSITIONS.some((position) => newerUnresolvedReading(runs, { position }, gas, newestShown, clocks));
      }));
    }
    case "positions": return STATUS.inServiceCount(cells.filter((entry) => entry.state.status === "in-service").length + cellsWithoutDetails(cells, cellEvents).length);
    case "dive-log": return null;
    case "batteries": return latest([roleLine(inRange, "battery-external-volts", STATUS.externalChart, 0, outside), roleLine(inRange, "battery-internal-volts", STATUS.internalChart, 1, outside)]);
    case "cylinder": case "leak": case "mixes": case "bailout": return latest(gasSeries(view, inRange, pressureUnit));
    case "scrubber": {
      const build = scrubberFacts(all).build;
      return <>{newerBuild(build?.worked)}{build === undefined ? STATUS.noReading : formatDay(build.endedAt, now)}</>;
    }
    case "activity": return <>{newerBuild(activity(all).latestCompleted.assembly?.worked)}{STATUS.diveCount(activity(inRange).dives)}</>;
  }
}

/** Values that share a unit give it once: "56.4, 55.9, 57.0 mV". */
function shortList(displays: readonly string[]): string {
  const parts = displays.map((display) => display.split("\u00a0"));
  const unit = parts[0]?.[1];
  return unit !== undefined && parts.every((part) => part.length === 2 && part[1] === unit) ? `${parts.map((part) => part[0]).join(", ")}\u00a0${unit}` : displays.join(", ");
}

/** Whole days in service; under one day, "Less than a day". It is not a timer. */
function inService(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  return days < 1 ? STATUS.lessThanADay : STATUS.inServiceDays(days);
}

function installedAt(entry: CellEntry): string | undefined {
  return [...entry.state.history].reverse().find((item) => item.type === "cell.installed")?.at;
}

/** Every line with a reading in the range, four at most: each cell, one whose details are not here included, then each position's readings with no cell. */
function cellLines(inRange: readonly StatsRun[], cells: readonly CellEntry[], cellEvents: readonly CellEvent[], current: LinearityThresholds): { readonly lines: readonly CellLine[]; readonly more: number } {
  const byPosition = positionSeries(inRange, current, existingCells(cells, cellEvents));
  const unnamed = [...cellsWithoutDetails(cells, cellEvents), ...othersWithoutDetails(cells, cellEvents, "spare"), ...othersWithoutDetails(cells, cellEvents, "retired")];
  const candidates: (CellLine & { readonly latest: string })[] = [
    ...[...cells.map(({ record }) => ({ id: record.id, label: record.serial })), ...unnamed.map((state) => ({ id: state.cellId, label: STATUS.unnamedLine(state.position ?? state.status) }))].flatMap(({ id, label }) => {
      const points = cellSeries(inRange, id, current);
      const latest = points.at(-1)?.hlc;
      return latest === undefined ? [] : [{ id, label, slot: 0 as SeriesSlot, points, byPosition: false, latest }];
    }),
    ...CELL_POSITIONS.flatMap((position) => {
      const points = byPosition[position] ?? [];
      const latest = points.at(-1)?.hlc;
      return latest === undefined ? [] : [{ id: `position-${position}`, label: STATUS.positionLine(position), slot: 0 as SeriesSlot, points, byPosition: true, latest }];
    }),
  ];
  // The four read most recently, then put in a fixed order (by label) so each keeps its look while the set is the same.
  const chosen = [...candidates].sort((a, b) => (a.latest < b.latest ? 1 : a.latest > b.latest ? -1 : 0)).slice(0, MAX_LINES);
  const lines: CellLine[] = [...chosen]
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
    .map((line, index) => ({ id: line.id, label: line.label, slot: SLOTS[index] ?? 0, points: line.points, byPosition: line.byPosition }));
  return { lines, more: candidates.length - chosen.length };
}

function PositionsSection({ all, cells, current, now }: {
  readonly all: readonly StatsRun[];
  readonly cells: readonly CellEntry[];
  readonly current: LinearityThresholds;
  readonly now: number;
}) {
  const today = localCalendarDate(now);
  const cellEvents = useApp((state) => state.cellEvents);
  const byPosition = positionSeries(all, current, existingCells(cells, cellEvents));
  const missing = cellsWithoutDetails(cells, cellEvents);
  const uncertain = useApp(cellsUncertain);
  const everyCell = [...cells].sort((a, b) => (a.record.serial < b.record.serial ? -1 : a.record.serial > b.record.serial ? 1 : 0));
  return (
    <section aria-labelledby="status-cells" className="bf-panel bf-status__section">
      <h2 className="bf-panel__title" id="status-cells">{STATUS.positionsTitle}</h2>
      <MissingCellDetails />
      {cells.length === 0 && !uncertain && <p className="bf-panel__note">{STATUS.noCells}</p>}
      <ul className="bf-status__positions">
        {CELL_POSITIONS.map((position) => (
          <PositionFacts
            all={all}
            current={current}
            entry={cells.find((entry) => entry.state.status === "in-service" && entry.state.position === position)}
            key={position}
            missing={missing.find((state) => state.position === position)?.cellId}
            now={now}
            position={position}
            positionPoints={byPosition[position] ?? []}
            today={today}
          />
        ))}
      </ul>
      {everyCell.length > 0 && (
        <div className="bf-status__every-cell">
          <h3 className="bf-summary__subhead">{STATUS.everyCellTitle}</h3>
          <p className="bf-panel__note">{STATUS.everyCellNote}</p>
          <ul className="bf-rows">
            {everyCell.map((entry) => (
              <li key={entry.record.id}>
                <button
                  className="bf-row"
                  onClick={() => {
                    selectCell(entry.record.id);
                    navigate("cells");
                  }}
                  type="button"
                >
                  <span className="bf-row__title"><span className="bf-sr-only">{CELLS.serial} </span>{entry.record.serial} </span>
                  <span className="bf-row__value">{entry.state.status === "in-service" ? CELLS.statusInService(entry.state.position ?? "") : entry.state.status === "retired" ? CELLS.statusRetired : CELLS.statusSpare}</span>
                  <ChevronRightIcon className="bf-icon bf-row__chevron" />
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
function PositionFacts({ position, entry, missing, all, current, positionPoints, today, now }: {
  readonly position: CellPosition;
  readonly entry: CellEntry | undefined;
  /** The cell in service here when its details are not on this device. */
  readonly missing: string | undefined;
  readonly all: readonly StatsRun[];
  readonly current: LinearityThresholds;
  readonly positionPoints: readonly CellPoint[];
  readonly today: string;
  readonly now: number;
}) {
  const runs = useApp((state) => state.runs);
  // A cell whose details are missing is in service all the same: what was read here without it is not of it.
  const cellId = entry?.record.id ?? missing;
  const points = cellId === undefined ? positionPoints : cellSeries(all, cellId, current);
  const { air, oxygen, newerLeftOut, orderUnknown } = latestReadings(points, runs, cellId === undefined ? { position } : { cellId }, clocksOf(runs, now));
  const since = entry === undefined ? undefined : installedAt(entry);
  const span = since === undefined ? undefined : secondsBetween(since, now);
  const expiry = entry === undefined ? undefined : describeExpiry(cellExpiry(entry.record), expiryLevel(cellExpiry(entry.record), today), entry.state.status, entry.record.doNotUseAfter);
  return (
    <li className="bf-status__position">
      <h3 className="bf-status__position-name">{STATUS.position(position)}</h3>
      <dl className="bf-facts bf-facts--rows">
        <div>
          <dt>{CELLS.serial}</dt>
          <dd>{entry === undefined ? <span className="bf-cell-page__missing">{missing !== undefined ? CELLS.noDetails : STATUS.noCellAtPosition}</span> : <span className="bf-reading">{entry.record.serial}</span>}</dd>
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
      {newerLeftOut && <Callout title={STATUS.newerUnresolved} tone="caution" />}
      {orderUnknown && <Callout title={STATUS.readingOrder} tone="caution" />}
    </li>
  );
}

function roleLine(runs: readonly StatsRun[], role: FieldRole, label: string, slot: SeriesSlot, outside: FlagWords<SeriesPoint>): ChartSeriesInput {
  return { id: role, label, slot, points: seriesPoints(roleSeries(runs, role), outside) };
}

function BatteriesSection({ inRange, generation }: { readonly inRange: readonly StatsRun[]; readonly generation: "gen1" | "gen2" }) {
  const outside = rangeWords(inRange);
  // The minimum is the one the diver's current Assembly list carries; it is never typed twice.
  const minimum = fieldMinimum(currentContent("assembly", generation).definition, "battery-external-volts");
  return (
    <section aria-labelledby="status-electronics" className="bf-panel bf-status__section">
      <h2 className="bf-panel__title" id="status-electronics">{STATUS.batteriesTitle}</h2>
      <div className="bf-cell-charts__pair">
        <div className="bf-cell-charts__chart">
          <LineChart flagLegend={STATUS.flagLegend}
            axisLabel={STATUS.volts}
            emptyText={STATUS.batteryEmpty}
            {...(minimum === undefined ? {} : { reference: { value: minimum, label: STATUS.minimumLine(String(minimum)) } })}
            series={[roleLine(inRange, "battery-external-volts", STATUS.externalChart, 0, outside)]}
            title={STATUS.externalChart}
          />
          {minimum !== undefined && <NoticeLines quiet notices={[describeExternalBatteryMinimum(minimum)]} />}
        </div>
        <div className="bf-cell-charts__chart">
          <LineChart flagLegend={STATUS.flagLegend} axisLabel={STATUS.volts} emptyText={STATUS.batteryEmpty} series={[roleLine(inRange, "battery-internal-volts", STATUS.internalChart, 1, outside)]} title={STATUS.internalChart} />
          <NoticeLines quiet notices={[INTERNAL_BATTERY_NOTE]} />
        </div>
      </div>
    </section>
  );
}

type GasView = "cylinder" | "leak" | "mixes" | "bailout";

function gasSeries(view: GasView, inRange: readonly StatsRun[], pressureUnit: "bar" | "psi"): readonly ChartSeriesInput[] {
  const outside = rangeWords(inRange);
  // A pressure typed in the other unit is converted only to place its point; the table shows it as typed.
  const pressure = (role: FieldRole, label: string, slot: SeriesSlot): ChartSeriesInput => ({
    id: role,
    label,
    slot,
    points: seriesPoints(pressureSeries(inRange, role, pressureUnit), outside, (point) => point.chartValue),
  });
  switch (view) {
    case "cylinder": return [pressure("oxygen-cylinder-pressure", STATUS.atBuild, 0), pressure("oxygen-pressure-remaining", STATUS.afterDive, 1)];
    case "leak": return [pressure("leakdown-start-pressure", STATUS.leakStart, 0), pressure("leakdown-end-pressure", STATUS.leakEnd, 1)];
    case "mixes": return [
      roleLine(inRange, "oxygen-o2-percent", STATUS.oxygenO2, 0, outside),
      roleLine(inRange, "diluent-o2-percent", STATUS.diluentO2, 1, outside),
      roleLine(inRange, "diluent-he-percent", STATUS.diluentHe, 2, outside),
    ];
    case "bailout": return [roleLine(inRange, "bailout2-o2-percent", STATUS.bailoutO2, 0, outside), roleLine(inRange, "bailout2-he-percent", STATUS.bailoutHe, 2, outside)];
  }
}

const GAS_EMPTY: Readonly<Record<GasView, string>> = { cylinder: STATUS.pressureEmpty, leak: STATUS.leakEmpty, mixes: STATUS.mixEmpty, bailout: STATUS.mixEmpty };

function GasSection({ view, inRange, pressureUnit }: { readonly view: GasView; readonly inRange: readonly StatsRun[]; readonly pressureUnit: "bar" | "psi" }) {
  const pointer = view === "mixes" ? { href: BLENDER_URL, words: SIBLINGS.mixPointer } : view === "bailout" ? { href: PLANNER_URL, words: SIBLINGS.bailoutPointer } : undefined;
  return (
    <section aria-label={VIEW_TITLES[view]} className="bf-status__section">
      <LineChart
        axisLabel={view === "cylinder" || view === "leak" ? STATUS.pressureAxis(pressureUnit) : STATUS.percentAxis}
        emptyText={GAS_EMPTY[view]}
        flagLegend={STATUS.flagLegend}
        level={2}
        series={gasSeries(view, inRange, pressureUnit)}
        title={VIEW_TITLES[view]}
      />
      <NoticeLines quiet notices={[GAS_VALUES_NOTE]} />
      {pointer !== undefined && (
        <p className="bf-sibling-pointer">
          <a href={pointer.href} rel="noopener noreferrer" target="_blank">{pointer.words}<span className="bf-sr-only"> ({SIBLINGS.newTab})</span></a>
        </p>
      )}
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

function ScrubberSection({ all, now }: { readonly all: readonly StatsRun[]; readonly now: number }) {
  const runs = useApp((state) => state.runs);
  const clocks = clocksOf(runs, now);
  const facts = scrubberFacts(all, clocks);
  const build = facts.build;
  const newer = newerUnresolvedFinish(runs, ["assembly"], build?.worked, clocks);
  // The total runs from the build on, whatever the period shown, so it says itself what it leaves out.
  const missingTime = build !== undefined && newerUnresolvedDiveTime(runs, build.worked, clocks);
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
          <dl className="bf-facts bf-facts--rows">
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
          {facts.orderUnknown && <Callout title={STATUS.diveTimeOrder} tone="caution" />}
        </>
      )}
      <NoticeLines quiet notices={build === undefined ? [SCRUBBER_NOTE] : [SCRUBBER_NOTE, SCRUBBER_TIME_NOTE]} />
    </section>
  );
}

const KINDS: readonly ChecklistKind[] = ["assembly", "survival", "preflight", "postDive"];

/** The runs left out of the figures, each a tap away. With more than three, History lists them. */
function LeftOut({ runs }: { readonly runs: readonly LoadedRun[] }) {
  const open = (runId: string | undefined) => {
    selectSheet(runId);
    navigate("history");
  };
  return (
    <Callout
      actions={runs.length > 3
        ? <Button onClick={() => open(undefined)} variant="secondary">{STATUS.openHistory}</Button>
        : runs.map((run) => <Button key={run.runId} onClick={() => open(run.runId)} variant="secondary">{STATUS.openRun(titleOfRun(run), formatDateTime(run.state.startedAt))}</Button>)}
      title={STATUS.unresolvedLeftOut(runs.length)}
      tone="caution"
    >
      <p>{STATUS.unresolvedLeftOutBody(runs.length)}</p>
    </Callout>
  );
}

/** A computed total, shown without float noise. Each value it sums was typed; the total is not stored. */
function total(value: number): string {
  return Number(value.toFixed(2)).toString();
}

function ActivitySection({ all, inRange, now }: { readonly all: readonly StatsRun[]; readonly inRange: readonly StatsRun[]; readonly now: number }) {
  const runs = useApp((state) => state.runs);
  const counts = activity(inRange);
  const lastBuild = activity(all).latestCompleted.assembly;
  // Over every run, whatever the period shown, like the time since it.
  const newerBuild = newerUnresolvedFinish(runs, ["assembly"], lastBuild?.worked, clocksOf(runs, now));
  const since = lastBuild === undefined ? undefined : secondsBetween(lastBuild.endedAt, now);
  const recent = counts.runs.filter((run) => run.kind === "assembly" && run.status === "completed").slice(-5).reverse();
  const title = (runId: string) => {
    const run = runs.find((candidate) => candidate.runId === runId);
    return run === undefined ? runId : titleOfRun(run);
  };
  return (
    <section aria-labelledby="status-activity" className="bf-panel bf-status__section">
      <h2 className="bf-panel__title" id="status-activity">{STATUS.activityTitle}</h2>
      <dl className="bf-counts bf-status__counts">
        {KINDS.map((kind) => (
          <div key={kind}><dt>{LIST_NAMES[kind]}: {STATUS.completedRuns}</dt><dd>{counts.byList[kind].completed}</dd></div>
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
      <NoticeLines quiet notices={[ACTIVITY_COUNTS_NOTE]} />
    </section>
  );
}
