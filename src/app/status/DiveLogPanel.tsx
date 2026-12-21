import { useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  cellUnitConflicts, cellUnitStated, compareCells, DEFAULT_DIVERGENCE_THRESHOLDS, detectColumns, DIVE_LOG_CELL_SLOTS, DIVE_LOG_MAX_CHARACTERS, DIVERGENCE_BAR_DECIMALS, DIVERGENCE_BAR_MAX, DIVERGENCE_BAR_MIN,
  DIVERGENCE_SECONDS_MAX, DIVERGENCE_SECONDS_MIN, gapBefore, logNumber, MalformedCsvError, mappedCellCount, mappingProblem, namedCells, parseCsv, readDiveLog, statedTimeUnit, timeUnitStated,
} from "../../engine";
import type { DiveLog, DiveLogMapping, DivergenceStretch, DivergenceThresholds } from "../../engine";
import { describeComparison, formatDiveTime } from "../../engine/cells/divergenceMessages";
import { niceTicks, scaleLinear } from "../../ui/lineChartModel";
import { thinIndexes } from "./thin";
import { AlertIcon, Button, Callout, DocumentIcon, MarkerShape, NumberField, SeriesKey, type SeriesSlot } from "../../ui";
import { CellCheckReport } from "../cellCheck";
import { DIVE_LOG } from "../words";

/** One empty list, so a log that is not compared keeps the chart's worked-out data between renders. */
const NO_STRETCHES: readonly DivergenceStretch[] = [];

/** The most points a line is drawn with; the comparison always uses every sample. */
const MAX_DRAWN = 720;

interface Loaded {
  readonly name: string;
  readonly rows: readonly (readonly string[])[];
  readonly mapping?: DiveLogMapping;
  /** True when the columns were recognized from the header when the file was opened. */
  readonly recognized: boolean;
  /** True once the unit is known: recognized from the header, or chosen by the diver. Nothing is compared before. */
  readonly unitKnown: boolean;
  /** True once the time unit is known: stated by the header or the clock times, or chosen by the diver. */
  readonly timeKnown: boolean;
}

/** The first row with three or more cells that are not numbers: where a header most likely sits. */
function likelyHeaderRow(rows: readonly (readonly string[])[]): number {
  const index = rows.findIndex((row) => row.filter((cell) => cell !== "" && logNumber(cell) === undefined).length >= 3);
  return index < 0 ? 0 : index;
}

/**
 * Status: a dive log opened from a file, its cells charted against each other, and the possible
 * divergences in the engine's words. Held in this component's state only: nothing is stored, and
 * closing the panel or leaving Status forgets the file.
 */
export function DiveLogPanel() {
  const inputId = useId();
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [barText, setBarText] = useState(String(DEFAULT_DIVERGENCE_THRESHOLDS.bar));
  const [secondsText, setSecondsText] = useState(String(DEFAULT_DIVERGENCE_THRESHOLDS.seconds));
  // Each file read gets a number; only the latest one may show what it read, so a slow read that
  // finishes after Close or after a newer file is opened is dropped.
  const request = useRef(0);

  const open = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) return;
    const mine = ++request.current;
    setError(undefined);
    // The open file's results go as soon as another is chosen, so none stands under a new file's error.
    setLoaded(undefined);
    if (file.size > DIVE_LOG_MAX_CHARACTERS) { setError(DIVE_LOG.tooLarge); return; }
    let text: string;
    try {
      text = await file.text();
    } catch {
      if (mine === request.current) setError(DIVE_LOG.unreadable);
      return;
    }
    if (mine !== request.current) return;
    // The thresholds are for one comparison: a new file starts from the defaults again.
    setBarText(String(DEFAULT_DIVERGENCE_THRESHOLDS.bar));
    setSecondsText(String(DEFAULT_DIVERGENCE_THRESHOLDS.seconds));
    let rows: string[][];
    try {
      rows = parseCsv(text);
    } catch (problem) {
      if (!(problem instanceof MalformedCsvError)) throw problem;
      setLoaded(undefined);
      setError(DIVE_LOG.malformed);
      return;
    }
    const mapping = detectColumns(rows);
    setLoaded({ name: file.name, rows, recognized: mapping !== undefined, unitKnown: mapping !== undefined && cellUnitStated(rows, mapping), timeKnown: mapping !== undefined && timeUnitStated(rows, mapping), ...(mapping === undefined ? {} : { mapping }) });
  };

  const bar = logNumber(barText);
  const seconds = logNumber(secondsText);
  // At most two decimals, so the threshold the report states is exactly the one compared.
  const barDecimals = /[.,](\d+)$/.exec(barText.trim())?.[1]?.length ?? 0;
  const barOk = bar !== undefined && barDecimals <= DIVERGENCE_BAR_DECIMALS && bar >= DIVERGENCE_BAR_MIN && bar <= DIVERGENCE_BAR_MAX;
  const secondsOk = seconds !== undefined && Number.isInteger(seconds) && seconds >= DIVERGENCE_SECONDS_MIN && seconds <= DIVERGENCE_SECONDS_MAX;
  // Nothing is compared with a threshold the diver did not type: an invalid one stops the comparison.
  // Kept by value, and the log by its rows and columns, so Status's minute tick or a range change
  // neither reads the file again nor repeats the comparison.
  const thresholds = useMemo<DivergenceThresholds | undefined>(() => (barOk && secondsOk ? { bar, seconds } : undefined), [barOk, secondsOk, bar, seconds]);
  const rows = loaded?.rows;
  const mapping = loaded?.mapping;
  const log = useMemo(() => (rows === undefined || mapping === undefined ? undefined : readDiveLog(rows, mapping)), [rows, mapping]);
  const conflicts = useMemo(() => (rows === undefined || mapping === undefined ? [] : cellUnitConflicts(rows, mapping)), [rows, mapping]);

  return (
    <section aria-labelledby="status-dive-log" className="bf-panel bf-dive">
      <h2 className="bf-panel__title" id="status-dive-log">{DIVE_LOG.title}</h2>
      <p className="bf-panel__note">{DIVE_LOG.intro}</p>
      <div className="bf-dive__actions">
        <input accept=".csv,text/csv,text/plain" className="bf-sr-only" id={inputId} onChange={(event) => void open(event)} type="file" />
        <label className="bf-button bf-button--secondary bf-dive__file" htmlFor={inputId}>
          <DocumentIcon />
          <span className="bf-button__label">{DIVE_LOG.choose}</span>
        </label>
        {loaded !== undefined && <Button onClick={() => { request.current++; setLoaded(undefined); setError(undefined); }} variant="quiet">{DIVE_LOG.close}</Button>}
      </div>
      {error !== undefined && <Callout announce title={error} tone="caution" />}
      {loaded !== undefined && (
        <>
          <p className="bf-dive__file-name"><span className="bf-sheet__label">{DIVE_LOG.fileLabel}</span> <span className="bf-reading">{loaded.name}</span></p>
          <ColumnPicker loaded={loaded} onChange={(mapping, change) => setLoaded({ ...loaded, mapping, ...known(loaded, mapping, change) })} />
          <div className="bf-dive__thresholds" role="group" aria-label={DIVE_LOG.thresholdsTitle}>
            <p className="bf-panel__note">{DIVE_LOG.thresholdsNote}</p>
            <NumberField flag={barOk ? undefined : DIVE_LOG.refused} flagTone="caution" hint={DIVE_LOG.barHint(String(DIVERGENCE_BAR_MIN), String(DIVERGENCE_BAR_MAX))} label={DIVE_LOG.barLabel} onChange={setBarText} unit="bar" value={barText} />
            <NumberField flag={secondsOk ? undefined : DIVE_LOG.refused} flagTone="caution" hint={DIVE_LOG.secondsHint(String(DIVERGENCE_SECONDS_MIN), String(DIVERGENCE_SECONDS_MAX))} label={DIVE_LOG.secondsLabel} onChange={setSecondsText} unit="s" unitName="seconds" value={secondsText} />
          </div>
          {conflicts.length > 0 && <Callout title={DIVE_LOG.unitConflict(conflicts.map((cell) => `cell ${String(cell + 1)}`).join(" and "))} tone="caution" />}
          {log !== undefined && conflicts.length === 0 && loaded.unitKnown && loaded.timeKnown && mappingProblem(log.mapping) === undefined && (
            // Millivolt logs are never compared, so a threshold being corrected never hides their chart.
            thresholds === undefined && log.mapping.unit === "ppo2" ? <Callout title={DIVE_LOG.thresholdsInvalid} tone="caution" /> : <Comparison log={log} thresholds={thresholds} />
          )}
        </>
      )}
    </section>
  );
}

/**
 * What a change to the columns does to the units the diver confirmed. Choosing a unit confirms it.
 * Changing the header row or a cell column asks for the cell unit again, since the new columns may
 * hold something else; changing the header row or the time column asks for the time unit again
 * unless the new column states it.
 */
function known(loaded: Loaded, mapping: DiveLogMapping, change: Partial<DiveLogMapping>): Pick<Loaded, "unitKnown" | "timeKnown"> {
  const unitKnown = change.unit !== undefined ? true : change.cells !== undefined || change.headerRow !== undefined ? false : loaded.unitKnown;
  const timeKnown = change.time !== undefined || change.headerRow !== undefined ? timeUnitStated(loaded.rows, mapping) : change.timeUnit !== undefined ? true : loaded.timeKnown;
  return { unitKnown, timeKnown };
}

/** The columns the log is read with: recognized from the header, or picked by the diver. */
function ColumnPicker({ loaded, onChange }: { readonly loaded: Loaded; readonly onChange: (mapping: DiveLogMapping, change: Partial<DiveLogMapping>) => void }) {
  const mapping: DiveLogMapping = loaded.mapping ?? { headerRow: likelyHeaderRow(loaded.rows), time: -1, timeUnit: "seconds", cells: [], unit: "ppo2" };
  const headers = loaded.rows[mapping.headerRow] ?? [];
  const options = headers.map((header, index) => ({ index, label: header === "" ? `#${String(index + 1)}` : header }));
  const set = (change: Partial<DiveLogMapping>) => onChange({ ...mapping, ...change }, change);
  // A new time column takes the unit it states, so a "Time (min)" column is never read as seconds;
  // one that states none is asked about before anything is compared.
  const setTime = (time: number) => {
    const stated = statedTimeUnit(loaded.rows, { ...mapping, time });
    set(stated === undefined ? { time } : { time, timeUnit: stated });
  };
  const cell = (slot: number) => mapping.cells[slot] ?? -1;
  // A slot is the log's own cell number, so clearing cell 2 leaves cell 3 named cell 3.
  const setCell = (slot: number, column: number) => {
    const cells = DIVE_LOG_CELL_SLOTS.map((i) => (i === slot ? column : cell(i))).map((value) => (value < 0 ? undefined : value));
    while (cells.length > 0 && cells.at(-1) === undefined) cells.pop();
    set({ cells });
  };
  const problem = mappingProblem(mapping);
  const [opened, setOpened] = useState(false);
  const pickers = (
    <>
      {loaded.recognized ? <p className="bf-panel__note">{DIVE_LOG.columnsNote}</p> : <Callout title={DIVE_LOG.notFound} tone="caution" />}
      <div className="bf-dive__pickers">
        <label className="bf-dive__picker">{DIVE_LOG.headerRow}
          <select onChange={(event) => set({ headerRow: Number(event.target.value), time: -1, cells: [] })} value={mapping.headerRow}>
            {loaded.rows.slice(0, 60).map((row, index) => <option key={index} value={index}>{`${String(index + 1)}: ${row.slice(0, 4).join(", ")}`.slice(0, 60)}</option>)}
          </select>
        </label>
        <label className="bf-dive__picker">{DIVE_LOG.timeColumn}
          <select onChange={(event) => setTime(Number(event.target.value))} value={mapping.time}>
            <option value={-1}>{DIVE_LOG.noColumn}</option>
            {options.map((option) => <option key={option.index} value={option.index}>{option.label}</option>)}
          </select>
        </label>
        <label className="bf-dive__picker">{DIVE_LOG.timeUnit}
          <select onChange={(event) => { if (event.target.value !== "") set({ timeUnit: event.target.value as DiveLogMapping["timeUnit"] }); }} value={loaded.timeKnown ? mapping.timeUnit : ""}>
            {!loaded.timeKnown && <option value="">{DIVE_LOG.timeUnitChoose}</option>}
            {(Object.keys(DIVE_LOG.timeUnits) as DiveLogMapping["timeUnit"][]).map((key) => <option key={key} value={key}>{DIVE_LOG.timeUnits[key]}</option>)}
          </select>
        </label>
        {DIVE_LOG_CELL_SLOTS.map((slot) => (
          <label className="bf-dive__picker" key={slot}>{DIVE_LOG.cellColumn(slot + 1)}
            <select onChange={(event) => setCell(slot, Number(event.target.value))} value={cell(slot)}>
              <option value={-1}>{DIVE_LOG.noColumn}</option>
              {options.map((option) => <option key={option.index} value={option.index}>{option.label}</option>)}
            </select>
          </label>
        ))}
        <label className="bf-dive__picker">{DIVE_LOG.unitLabel}
          <select onChange={(event) => { if (event.target.value !== "") set({ unit: event.target.value as DiveLogMapping["unit"] }); }} value={loaded.unitKnown ? mapping.unit : ""}>
            {!loaded.unitKnown && <option value="">{DIVE_LOG.unitChoose}</option>}
            {(Object.keys(DIVE_LOG.units) as DiveLogMapping["unit"][]).map((key) => <option key={key} value={key}>{DIVE_LOG.units[key]}</option>)}
          </select>
        </label>
      </div>
      {(problem === "time" || problem === "few") && <p className="bf-panel__note">{DIVE_LOG.needTwo}</p>}
      {problem === "repeated" && <Callout title={DIVE_LOG.repeated} tone="caution" />}
      {problem === undefined && !loaded.unitKnown && <p className="bf-panel__note">{DIVE_LOG.needUnit}</p>}
      {problem === undefined && !loaded.timeKnown && <p className="bf-panel__note">{DIVE_LOG.needTimeUnit}</p>}
    </>
  );
  // One container throughout, so the selects keep focus. It is held open while something is
  // missing, and once open (by the diver or because input was needed) it stays open.
  const needsInput = !loaded.recognized || problem !== undefined || !loaded.unitKnown || !loaded.timeKnown;
  return (
    <details className="bf-dive__columns" onToggle={(event) => setOpened(event.currentTarget.open)} open={needsInput || opened}>
      <summary>{DIVE_LOG.columnsTitle}</summary>
      {pickers}
    </details>
  );
}

function Comparison({ log, thresholds }: { readonly log: DiveLog; readonly thresholds: DivergenceThresholds | undefined }) {
  const usable = log.mapping.time >= 0 && log.samples.some((sample) => sample.values.some((value) => value !== undefined));
  const result = useMemo(() => {
    if (log.mapping.unit !== "ppo2" || log.backwardRows > 0 || thresholds === undefined) return undefined;
    const slots = log.mapping.cells.flatMap((column, slot) => (column === undefined ? [] : [slot]));
    return compareCells(log.samples, thresholds, slots);
  }, [log, thresholds]);
  if (!usable) return <Callout title={DIVE_LOG.noSamples} tone="caution" />;
  // A log out of time order is neither charted nor compared: its stretches would have no true length.
  if (log.backwardRows > 0) return <Callout title={DIVE_LOG.backwards(log.backwardRows)} tone="caution" />;
  // A cell the header names but no column is picked for counts as a cell of the log with no reading,
  // so the result says it was not checked instead of speaking for every cell.
  const unmapped = namedCells(log.headers).filter((cell) => log.mapping.cells[cell] === undefined);
  const shown = result === undefined || unmapped.length === 0 ? result
    : { ...result, coverage: [...result.coverage, ...unmapped.map((cell) => ({ cell, readings: 0 }))].sort((a, b) => a.cell - b.cell) };
  const report = describeComparison(shown, log.mapping.unit, mappedCellCount(log.mapping) + unmapped.length, log.skippedRows);
  return (
    <>
      {log.mapping.timeUnit === "timeOfDay" && <p className="bf-panel__note">{DIVE_LOG.timeOfDayNote}</p>}
      <DiveChart log={log} stretches={result?.stretches ?? NO_STRETCHES} />
      {/* A compared log names its rows left out in its summary; this note is for one not compared. */}
      {log.skippedRows > 0 && result === undefined && <p className="bf-panel__note">{DIVE_LOG.skipped(log.skippedRows)}</p>}
      <CellCheckReport report={report} />
    </>
  );
}

/**
 * Which samples each cell's line is drawn with, and the range of every reading. The edges of each
 * flagged stretch, and the ends of each run of a cell's readings between breaks (a gap, or a
 * missing reading), are always drawn, so a reading that stands alone always gets its marker.
 */
function drawn(log: DiveLog, stretches: readonly DivergenceStretch[]) {
  // Each mapped cell by its own number, so its color and name stay with it.
  const slots = log.mapping.cells.flatMap((column, slot) => (column === undefined ? [] : [slot]));
  const edges = new Set(stretches.flatMap((stretch) => [stretch.fromSample, stretch.toSample]));
  // Thinned per cell, from that cell's own readings, so no cell's series drops out of the chart,
  // keeping each bucket's lowest and highest reading so a short excursion stays visible.
  const thinned = new Map(slots.map((cell) => {
    const has = (index: number) => log.samples[index]?.values[cell] !== undefined;
    const present = log.samples.flatMap((sample, index) => (sample.values[cell] === undefined ? [] : [index]));
    const keep = new Set(edges);
    for (const index of present) {
      const starts = !has(index - 1) || gapBefore(log.samples, index);
      const ends = !has(index + 1) || gapBefore(log.samples, index + 1);
      if (starts || ends) keep.add(index);
    }
    return [cell, { all: present.length, indexes: thinIndexes(present, (index) => log.samples[index]?.values[cell] ?? 0, keep, MAX_DRAWN) }] as const;
  }));
  const thinnedAny = [...thinned.values()].some((item) => item.indexes.length < item.all);
  // A loop, not a spread: a long log holds more readings than a call can take as arguments.
  let low = Infinity, high = -Infinity;
  for (const sample of log.samples) for (const cell of slots) {
    const value = sample.values[cell];
    if (value !== undefined) { low = Math.min(low, value); high = Math.max(high, value); }
  }
  return { slots, thinned, thinnedAny, low, high };
}

/** Each cell's flagged sample indexes as sorted, merged [first, last] runs. */
function flaggedRuns(stretches: readonly DivergenceStretch[]): ReadonlyMap<number, readonly (readonly [number, number])[]> {
  const byCell = new Map<number, [number, number][]>();
  for (const stretch of stretches) for (const cell of stretch.cells) {
    const list = byCell.get(cell) ?? [];
    list.push([stretch.fromSample, stretch.toSample]);
    byCell.set(cell, list);
  }
  for (const [cell, list] of byCell) {
    list.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const run of list) {
      const last = merged.at(-1);
      if (last !== undefined && run[0] <= last[1]) last[1] = Math.max(last[1], run[1]);
      else merged.push([run[0], run[1]]);
    }
    byCell.set(cell, merged);
  }
  return byCell;
}

/**
 * The chart's samples as a table, for anyone who cannot read the lines: each drawn sample's time,
 * each cell's reading, and a mark on a reading inside a flagged stretch. Built only once opened.
 */
function ReadingsTable({ log, slots, stretches, thinned }: {
  readonly log: DiveLog;
  readonly slots: readonly number[];
  readonly stretches: readonly DivergenceStretch[];
  readonly thinned: ReadonlyMap<number, { readonly indexes: readonly number[] }>;
}) {
  const [opened, setOpened] = useState(false);
  const indexes = useMemo(() => (opened ? [...new Set([...thinned.values()].flatMap((item) => item.indexes))].sort((a, b) => a - b) : []), [opened, thinned]);
  // Each cell's flagged samples as merged runs of sample indexes, so a reading is looked up by a
  // binary search, and a reading sharing a stretch edge's time but outside it is never marked.
  const runs = useMemo(() => flaggedRuns(stretches), [stretches]);
  const flagged = (cell: number, index: number) => {
    const list = runs.get(cell) ?? [];
    let lo = 0, hi = list.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const run = list[mid];
      if (run === undefined) break;
      if (index < run[0]) hi = mid - 1;
      else if (index > run[1]) lo = mid + 1;
      else return true;
    }
    return false;
  };
  const unit = log.mapping.unit === "ppo2" ? "bar" : "mV";
  return (
    <details className="bf-dive__table" onToggle={(event) => setOpened(event.currentTarget.open)}>
      <summary>{DIVE_LOG.tableTitle}</summary>
      {opened && (
        <>
          <p className="bf-panel__note">{DIVE_LOG.tableNote}</p>
          <div className="bf-table-wrap">
            <div aria-label={DIVE_LOG.tableTitle} className="bf-table-scroll bf-dive__table-scroll" role="region" tabIndex={0}>
              <table className="bf-table">
                <caption className="bf-sr-only">{DIVE_LOG.tableTitle}</caption>
                <thead>
                  <tr>
                    <th scope="col">{log.mapping.timeUnit === "timeOfDay" ? DIVE_LOG.tableTimeFromFirst : DIVE_LOG.tableTime}</th>
                    {slots.map((cell) => <th key={cell} scope="col"><span className="bf-table__series"><SeriesKey slot={cell as SeriesSlot} />{DIVE_LOG.cellLegend(cell + 1)}</span></th>)}
                  </tr>
                </thead>
                <tbody>
                  {indexes.map((index) => {
                    const sample = log.samples[index];
                    if (sample === undefined) return null;
                    return (
                      <tr key={index}>
                        <th scope="row">{formatDiveTime(sample.seconds)}</th>
                        {slots.map((cell) => {
                          const value = sample.values[cell];
                          const mark = value !== undefined && flagged(cell, index);
                          return (
                            <td data-missing={value === undefined ? "" : undefined} key={cell}>
                              <span className="bf-table__reading">
                                <span className="bf-table__value">{value === undefined ? DIVE_LOG.tableNoReading : `${String(value)} ${unit}`}</span>
                                {mark && <span className="bf-table__flag"><AlertIcon /><span>{DIVE_LOG.flagLegend}</span></span>}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </details>
  );
}

const WIDTH = 720;
const HEIGHT = 300;
const MARGIN = { top: 16, right: 16, bottom: 40, left: 52 };

/** The cells against each other through the dive, with each flagged stretch shaded in the alert treatment. */
function DiveChart({ log, stretches }: { readonly log: DiveLog; readonly stretches: readonly DivergenceStretch[] }) {
  // Worked out once per log and comparison, not on every render.
  const { slots, thinned, thinnedAny, low, high } = useMemo(() => drawn(log, stretches), [log, stretches]);
  const end = log.samples.at(-1)?.seconds ?? 0;
  const yTicks = niceTicks(low, high, 5);
  const xTicks = niceTicks(0, Math.max(1, end / 60), 6);
  const x = scaleLinear([0, Math.max(xTicks.at(-1) ?? 1, end / 60)], [MARGIN.left, WIDTH - MARGIN.right]);
  const y = scaleLinear([yTicks[0] ?? 0, yTicks.at(-1) ?? 1], [HEIGHT - MARGIN.bottom, MARGIN.top]);
  // Each cell's line, and the readings that stand alone between breaks: a lone moveto paints
  // nothing, so those get the cell's marker instead.
  const trace = (cell: number) => {
    let d = "";
    let pen = false;
    let run: { x: number; y: number }[] = [];
    const isolated: { x: number; y: number }[] = [];
    const endRun = () => { if (run.length === 1 && run[0] !== undefined) isolated.push(run[0]); run = []; };
    const indexes = thinned.get(cell)?.indexes ?? [];
    let from = indexes[0] ?? 0;
    for (const index of indexes) {
      // The line breaks wherever the log does: a gap, or a missing reading among the samples this point stands for.
      for (let between = from + 1; between <= index && pen; between++) {
        if (gapBefore(log.samples, between) || log.samples[between]?.values[cell] === undefined) { pen = false; endRun(); }
      }
      from = index;
      const sample = log.samples[index];
      const value = sample?.values[cell];
      if (sample === undefined || value === undefined) { pen = false; endRun(); continue; }
      const point = { x: x(sample.seconds / 60), y: y(value) };
      d += `${pen ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
      run.push(point);
      pen = true;
    }
    endRun();
    return { d, isolated };
  };
  const axis = log.mapping.unit === "ppo2" ? DIVE_LOG.chartAxisBar : DIVE_LOG.chartAxisMv;
  return (
    <figure className="bf-chart bf-dive__chart">
      <figcaption className="bf-chart__title">{DIVE_LOG.chartTitle}</figcaption>
      <ul className="bf-chart__legend">
        {slots.map((cell) => <li key={cell}><SeriesKey slot={cell as SeriesSlot} />{DIVE_LOG.cellLegend(cell + 1)}</li>)}
        {stretches.length > 0 && <li><span className="bf-dive__flag-key" /><AlertIcon />{DIVE_LOG.flagLegend}</li>}
      </ul>
      <svg aria-label={DIVE_LOG.chartLabel(slots.length, (end / 60).toFixed(0))} className="bf-dive__svg" role="img" viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}>
        <g className="bf-dive__flags">
          {stretches.map((stretch) => (
            <rect height={HEIGHT - MARGIN.top - MARGIN.bottom} key={`${stretch.kind}-${stretch.cells.join("-")}-${String(stretch.fromSeconds)}`}
              width={Math.max(2, x(stretch.toSeconds / 60) - x(stretch.fromSeconds / 60))} x={x(stretch.fromSeconds / 60)} y={MARGIN.top} />
          ))}
        </g>
        <g className="bf-chart__grid">
          {yTicks.map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(tick)} y2={y(tick)} />
              <text dominantBaseline="middle" textAnchor="end" x={MARGIN.left - 8} y={y(tick)}>{tick}</text>
            </g>
          ))}
        </g>
        <g className="bf-chart__xtick">
          {xTicks.map((tick) => (
            <g key={tick}>
              <line x1={x(tick)} x2={x(tick)} y1={HEIGHT - MARGIN.bottom} y2={HEIGHT - MARGIN.bottom + 5} />
              <text textAnchor="middle" x={x(tick)} y={HEIGHT - MARGIN.bottom + 20}>{tick}</text>
            </g>
          ))}
        </g>
        <line className="bf-chart__baseline" x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={HEIGHT - MARGIN.bottom} y2={HEIGHT - MARGIN.bottom} />
        <g className="bf-chart__series">
          {slots.map((cell) => {
            const { d, isolated } = trace(cell);
            return (
              <g key={cell}>
                <path className={`bf-chart__line bf-chart__line--slot-${String(cell + 1)}`} d={d} />
                {isolated.map((point) => <MarkerShape key={`${String(point.x)}-${String(point.y)}`} size={0.7} slot={cell as SeriesSlot} x={point.x} y={point.y} />)}
              </g>
            );
          })}
        </g>
        <text className="bf-dive__axis" textAnchor="middle" x={(MARGIN.left + WIDTH - MARGIN.right) / 2} y={HEIGHT - 4}>{log.mapping.timeUnit === "timeOfDay" ? DIVE_LOG.chartTimeFromFirst : DIVE_LOG.chartTime}</text>
        <text className="bf-dive__axis" textAnchor="middle" transform={`translate(14 ${String((MARGIN.top + HEIGHT - MARGIN.bottom) / 2)}) rotate(-90)`}>{axis}</text>
      </svg>
      {thinnedAny && <p className="bf-chart__hint">{DIVE_LOG.thinned}</p>}
      <ReadingsTable log={log} slots={slots} stretches={stretches} thinned={thinned} />
    </figure>
  );
}
