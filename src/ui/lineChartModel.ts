/**
 * The pure model behind LineChart and Sparkline: scales, ticks, paths, columns for the readout,
 * and direct labels. No React and no DOM, so every rule here is unit tested.
 *
 * Values arrive twice: `value` is the parsed number, used only to place a point; `display` is the
 * value exactly as recorded, with its unit, and is the only thing a screen ever shows.
 */

export type SeriesSlot = 0 | 1 | 2 | 3;

export const MAX_SERIES = 4;

export interface ChartPointInput {
  /** When the value was recorded, in epoch milliseconds. */
  readonly at: number;
  /** The parsed number, for position only. `null` records a gap: nothing was recorded then. */
  readonly value: number | null;
  /** Exactly as recorded, with its unit, for example "10.6 mV". Never reformatted. */
  readonly display: string;
  /**
   * Present only on a flagged point, which is drawn with the alert treatment: the flag's words, from
   * the caller's wording module (a range flag's short line, a cell flag's headline). A flagged point
   * always carries its words, so the chart writes no flag words of its own.
   */
  readonly flagged?: string;
  /** A short fact about the point, for example "Abandoned run". */
  readonly note?: string;
}

export interface ChartSeriesInput {
  readonly id: string;
  readonly label: string;
  /**
   * The color, marker, and line pattern slot. Give it explicitly so a series keeps its look when
   * others are filtered out: identity follows the entity, never its position in the list.
   */
  readonly slot?: SeriesSlot;
  readonly points: readonly ChartPointInput[];
}

export interface ChartReference {
  readonly value: number;
  readonly label: string;
}

export interface ChartBand {
  readonly from: number;
  readonly to: number;
  readonly label: string;
}

export interface ChartFrame {
  readonly width: number;
  readonly height: number;
  readonly marginTop: number;
  readonly marginRight: number;
  readonly marginBottom: number;
  readonly marginLeft: number;
}

export interface PlottedPoint extends ChartPointInput {
  readonly value: number;
  readonly x: number;
  readonly y: number;
  readonly columnIndex: number;
}

export interface PlottedSeries {
  readonly id: string;
  readonly label: string;
  readonly slot: SeriesSlot;
  /** Every point that has a value, oldest first. */
  readonly points: readonly PlottedPoint[];
  /** SVG path data: one subpath per unbroken run of values. Empty when no two values touch. */
  readonly path: string;
  /** Points with no neighbor in their run: drawn as a marker with no line. */
  readonly isolated: readonly PlottedPoint[];
  /** Times this series has no value in a column where another series has one. */
  readonly gaps: number;
}

export interface ColumnEntry {
  readonly seriesId: string;
  /**
   * Every point the series has at this time, in recorded order, and empty when it has none. Two
   * readings can share a time (two imported runs, for example), and each stays. A value may be
   * null (a recorded gap).
   */
  readonly points: readonly ChartPointInput[];
}

export interface ChartColumn {
  readonly at: number;
  readonly x: number;
  readonly entries: readonly ColumnEntry[];
}

export interface EndLabel {
  readonly seriesId: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
}

export interface Tick {
  readonly value: number;
  readonly position: number;
}

export type TimeUnit = "hour" | "day" | "month" | "year";

export interface LineChartModel {
  readonly frame: ChartFrame;
  readonly plot: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
  readonly empty: boolean;
  readonly xDomain: readonly [number, number];
  readonly yDomain: readonly [number, number];
  readonly xTicks: readonly Tick[];
  readonly xTickUnit: TimeUnit;
  readonly yTicks: readonly Tick[];
  readonly series: readonly PlottedSeries[];
  readonly columns: readonly ChartColumn[];
  /** Direct labels at the line ends, present only when every one fits without colliding. */
  readonly endLabels: readonly EndLabel[];
  readonly reference?: ChartReference & { readonly y: number };
  readonly band?: ChartBand & { readonly top: number; readonly bottom: number };
}

export interface LineChartOptions {
  readonly width: number;
  readonly height: number;
  readonly reference?: ChartReference;
  readonly band?: ChartBand;
  /** Try to name each line at its end. Dropped when labels would collide or the chart is narrow. */
  readonly endLabels?: boolean;
  /** Width reserved for end labels, in pixels. */
  readonly endLabelWidth?: number;
}

const EPSILON = 1e-9;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A single time is shown centered in a window this wide, so its ticks are dated days, not hours. */
const SINGLE_TIME_WINDOW = 6 * DAY;
/** Points never sit on the plot edge, so a marker is never cut off. */
const EDGE_INSET = 14;
/** End labels closer than this, in pixels, collide. */
const END_LABEL_MIN_GAP = 18;
const MIN_WIDTH_FOR_END_LABELS = 480;

export function scaleLinear(domain: readonly [number, number], range: readonly [number, number]) {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  return (value: number) => (Math.abs(span) <= EPSILON ? (r0 + r1) / 2 : r0 + ((value - d0) / span) * (r1 - r0));
}

function niceStep(span: number, targetCount: number): number {
  const rough = span / Math.max(1, targetCount - 1);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return factor * magnitude;
}

/** Round tick values that cover [minimum, maximum], first tick at or below, last at or above. */
export function niceTicks(minimum: number, maximum: number, targetCount = 5): readonly number[] {
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) return [];
  if (maximum < minimum) return niceTicks(maximum, minimum, targetCount);
  if (Math.abs(maximum - minimum) <= EPSILON) return [minimum];
  const step = niceStep(maximum - minimum, targetCount);
  const first = Math.floor(minimum / step + EPSILON) * step;
  const last = Math.ceil(maximum / step - EPSILON) * step;
  const precision = Math.max(0, -Math.floor(Math.log10(step)) + 2);
  const ticks: number[] = [];
  for (let index = 0; first + index * step <= last + step * EPSILON; index += 1) {
    ticks.push(Number((first + index * step).toFixed(precision)));
  }
  return ticks;
}

const TIME_STEPS: readonly { readonly unit: TimeUnit; readonly count: number; readonly approx: number }[] = [
  { unit: "hour", count: 1, approx: HOUR },
  { unit: "hour", count: 3, approx: 3 * HOUR },
  { unit: "hour", count: 6, approx: 6 * HOUR },
  { unit: "hour", count: 12, approx: 12 * HOUR },
  { unit: "day", count: 1, approx: DAY },
  { unit: "day", count: 2, approx: 2 * DAY },
  { unit: "day", count: 7, approx: 7 * DAY },
  { unit: "day", count: 14, approx: 14 * DAY },
  { unit: "month", count: 1, approx: 30.44 * DAY },
  { unit: "month", count: 3, approx: 91.3 * DAY },
  { unit: "month", count: 6, approx: 182.6 * DAY },
  { unit: "year", count: 1, approx: 365.25 * DAY },
];

/**
 * Calendar-aligned time ticks inside [start, end], in the device's time zone: whole hours, local
 * midnights, or the first of a month. Steps advance by calendar, so daylight saving never skews them.
 */
export function timeTicks(start: number, end: number, targetCount = 5): { readonly ticks: readonly number[]; readonly unit: TimeUnit } {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return { ticks: [], unit: "day" };
  const span = Math.max(end - start, HOUR);
  const target = Math.max(1, targetCount);
  const years = Math.max(1, Math.round(span / target / (365.25 * DAY)));
  const candidates = [...TIME_STEPS, { unit: "year" as const, count: years, approx: years * 365.25 * DAY }];
  // The step whose tick count lands closest to the target; a tie goes to the larger step.
  const step = candidates.reduce((best, candidate) =>
    Math.abs(span / candidate.approx - target) <= Math.abs(span / best.approx - target) ? candidate : best);
  const cursor = new Date(start);
  cursor.setMinutes(0, 0, 0);
  if (step.unit === "hour") {
    cursor.setHours(Math.ceil(cursor.getHours() / step.count) * step.count);
  } else {
    cursor.setHours(0);
    if (step.unit === "month" || step.unit === "year") cursor.setDate(1);
    if (step.unit === "year") cursor.setMonth(0);
    if (step.unit === "month") cursor.setMonth(Math.ceil(cursor.getMonth() / step.count) * step.count);
  }
  const ticks: number[] = [];
  let guard = 0;
  while (cursor.getTime() < start) {
    advance(cursor, step.unit, step.count);
    if ((guard += 1) > 1000) break;
  }
  while (cursor.getTime() <= end && ticks.length < 200) {
    ticks.push(cursor.getTime());
    advance(cursor, step.unit, step.count);
  }
  return { ticks, unit: step.unit };
}

function advance(date: Date, unit: TimeUnit, count: number): void {
  if (unit === "hour") date.setHours(date.getHours() + count);
  else if (unit === "day") date.setDate(date.getDate() + count);
  else if (unit === "month") date.setMonth(date.getMonth() + count);
  else date.setFullYear(date.getFullYear() + count);
}

function slotOf(series: ChartSeriesInput, index: number): SeriesSlot {
  return (series.slot ?? Math.min(index, MAX_SERIES - 1)) as SeriesSlot;
}

function sortedPoints(points: readonly ChartPointInput[]): readonly ChartPointInput[] {
  return [...points].filter((point) => Number.isFinite(point.at)).sort((a, b) => a.at - b.at);
}

function valueDomain(values: readonly number[], targetCount: number): readonly [number, number] {
  if (values.length === 0) return [0, 1];
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (Math.abs(high - low) <= EPSILON) {
    const pad = Math.abs(low) > EPSILON ? Math.abs(low) * 0.1 : 1;
    low -= pad;
    high += pad;
  } else {
    const pad = (high - low) * 0.08;
    low -= pad;
    high += pad;
  }
  const ticks = niceTicks(low, high, targetCount);
  return [ticks[0] ?? low, ticks.at(-1) ?? high];
}

function timeDomain(times: readonly number[]): readonly [number, number] {
  const first = Math.min(...times);
  const last = Math.max(...times);
  if (last - first <= EPSILON) return [first - SINGLE_TIME_WINDOW / 2, last + SINGLE_TIME_WINDOW / 2];
  return [first, last];
}

/** SVG path data for runs of consecutive values; a null value breaks the line. */
export function linePath(points: readonly { readonly x: number; readonly y: number; readonly gap?: boolean }[]): { readonly path: string; readonly isolatedIndexes: readonly number[] } {
  const commands: string[] = [];
  const isolatedIndexes: number[] = [];
  let run: number[] = [];
  const flush = () => {
    if (run.length === 1) isolatedIndexes.push(run[0]);
    if (run.length > 1) {
      commands.push(run.map((index, order) => `${order === 0 ? "M" : "L"}${round(points[index].x)} ${round(points[index].y)}`).join(" "));
    }
    run = [];
  };
  points.forEach((point, index) => {
    if (point.gap) flush();
    else run.push(index);
  });
  flush();
  return { path: commands.join(" "), isolatedIndexes };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The index of the column nearest to an x position, or -1 when there are none. */
export function nearestColumn(columns: readonly { readonly x: number }[], x: number): number {
  if (columns.length === 0) return -1;
  let best = 0;
  for (let index = 1; index < columns.length; index += 1) {
    if (Math.abs(columns[index].x - x) < Math.abs(columns[best].x - x)) best = index;
  }
  return best;
}

export function buildLineChartModel(input: readonly ChartSeriesInput[], options: LineChartOptions): LineChartModel {
  const width = Math.max(160, options.width);
  const height = Math.max(120, options.height);
  const seriesInput = input.slice(0, MAX_SERIES);
  const sorted = seriesInput.map((series) => sortedPoints(series.points));
  const times = [...new Set(sorted.flatMap((points) => points.map((point) => point.at)))].sort((a, b) => a - b);
  const values = sorted.flatMap((points) => points.flatMap((point) => (point.value === null || !Number.isFinite(point.value) ? [] : [point.value])));
  const referenceValues = [
    ...(options.reference ? [options.reference.value] : []),
    ...(options.band ? [options.band.from, options.band.to] : []),
  ];

  const marginTop = 16;
  const marginBottom = 34;
  const yTickTarget = Math.max(3, Math.min(6, Math.round(height / 60)));
  const roughDomain = valueDomain([...values, ...referenceValues], yTickTarget);
  const yTickValues = niceTicks(roughDomain[0], roughDomain[1], yTickTarget);
  // The ticks can reach past the rough domain when their step is coarser; the scale covers every
  // tick, so none is drawn above the plot, where the readout sits.
  const yDomain: readonly [number, number] = [Math.min(roughDomain[0], yTickValues[0] ?? roughDomain[0]), Math.max(roughDomain[1], yTickValues.at(-1) ?? roughDomain[1])];
  const marginLeft = Math.max(40, 14 + 8 * Math.max(...yTickValues.map((tick) => formatTickNumber(tick, yTickValues).length), 1));
  const top = marginTop;
  const bottom = height - marginBottom;
  const yScale = scaleLinear(yDomain, [bottom, top]);

  // Direct end labels are decided before the right margin, because they need its room.
  const lastPoints = sorted.map((points) => [...points].reverse().find((point) => point.value !== null && Number.isFinite(point.value)));
  const wantEndLabels = Boolean(options.endLabels) && width >= MIN_WIDTH_FOR_END_LABELS && seriesInput.length >= 2;
  const endYs = lastPoints.map((point) => (point && point.value !== null ? yScale(point.value) : undefined));
  const placed = endYs.filter((y): y is number => y !== undefined).sort((a, b) => a - b);
  const endLabelsFit = wantEndLabels && placed.length === seriesInput.length &&
    placed.every((y, index) => index === 0 || y - placed[index - 1] >= END_LABEL_MIN_GAP);
  const marginRight = endLabelsFit ? (options.endLabelWidth ?? 76) : 16;
  const left = marginLeft;
  const right = width - marginRight;

  const frame: ChartFrame = { width, height, marginTop, marginRight, marginBottom, marginLeft };
  const plot = { left, right, top, bottom };

  if (times.length === 0) {
    return {
      frame, plot, empty: true, xDomain: [0, 1], yDomain, xTicks: [], xTickUnit: "day",
      yTicks: yTickValues.map((value) => ({ value, position: yScale(value) })),
      series: [], columns: [], endLabels: [],
    };
  }

  const xDomain = timeDomain(times);
  const xScale = scaleLinear(xDomain, [left + EDGE_INSET, right - EDGE_INSET]);
  const xTickTarget = Math.max(2, Math.min(7, Math.floor((right - left) / 96)));
  const { ticks: xTickValues, unit: xTickUnit } = timeTicks(xDomain[0], xDomain[1], xTickTarget);
  const columnIndex = new Map(times.map((time, index) => [time, index]));

  const series: PlottedSeries[] = seriesInput.map((entry, index) => {
    const points = sorted[index];
    const located = points.map((point) => ({
      x: xScale(point.at),
      y: point.value === null || !Number.isFinite(point.value) ? 0 : yScale(point.value),
      gap: point.value === null || !Number.isFinite(point.value),
    }));
    const { path, isolatedIndexes } = linePath(located);
    const plotted: PlottedPoint[] = [];
    // By place in the series, not by time: points that share a time are told apart.
    const placed: (PlottedPoint | undefined)[] = [];
    points.forEach((point, order) => {
      if (located[order].gap || point.value === null) return;
      const entry: PlottedPoint = { ...point, value: point.value, x: located[order].x, y: located[order].y, columnIndex: columnIndex.get(point.at) ?? 0 };
      plotted.push(entry);
      placed[order] = entry;
    });
    const isolated = isolatedIndexes.map((order) => placed[order]).filter((point): point is PlottedPoint => point !== undefined);
    const present = new Set(plotted.map((point) => point.at));
    return { id: entry.id, label: entry.label, slot: slotOf(entry, index), points: plotted, path, isolated, gaps: times.filter((time) => !present.has(time)).length };
  });

  const byTime = sorted.map((points) => {
    const grouped = new Map<number, ChartPointInput[]>();
    for (const point of points) grouped.set(point.at, [...(grouped.get(point.at) ?? []), point]);
    return grouped;
  });
  const columns: ChartColumn[] = times.map((at) => ({
    at,
    x: xScale(at),
    entries: seriesInput.map((entry, index) => ({ seriesId: entry.id, points: byTime[index].get(at) ?? [] })),
  }));

  const endLabels: EndLabel[] = endLabelsFit
    ? seriesInput.map((entry, index) => ({ seriesId: entry.id, label: entry.label, x: xScale(lastPoints[index]!.at) + 10, y: endYs[index]! }))
    : [];

  return {
    frame,
    plot,
    empty: false,
    xDomain,
    yDomain,
    xTicks: xTickValues.map((value) => ({ value, position: xScale(value) })),
    xTickUnit,
    yTicks: yTickValues.map((value) => ({ value, position: yScale(value) })),
    series,
    columns,
    endLabels,
    ...(options.reference ? { reference: { ...options.reference, y: yScale(options.reference.value) } } : {}),
    ...(options.band
      ? { band: { ...options.band, top: yScale(Math.max(options.band.from, options.band.to)), bottom: yScale(Math.min(options.band.from, options.band.to)) } }
      : {}),
  };
}

/** Axis tick text with as many decimals as the step needs, and no more. */
export function formatTickNumber(value: number, ticks: readonly number[]): string {
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : Math.abs(value) || 1;
  let decimals = 0;
  while (decimals < 4 && Math.abs(step * 10 ** decimals - Math.round(step * 10 ** decimals)) > 1e-6) decimals += 1;
  return value.toFixed(decimals);
}

export interface SparklineModel {
  readonly path: string;
  readonly points: readonly { readonly x: number; readonly y: number; readonly flagged: boolean; readonly isolated: boolean }[];
  readonly last?: { readonly x: number; readonly y: number; readonly flagged: boolean };
  readonly referenceY?: number;
}

/** A compact trend: no axes, the same gap and single-point rules as the full chart. */
export function buildSparklineModel(points: readonly ChartPointInput[], options: { readonly width: number; readonly height: number; readonly reference?: number }): SparklineModel {
  const inset = 5;
  const ordered = sortedPoints(points);
  const valued = ordered.filter((point) => point.value !== null && Number.isFinite(point.value)) as (ChartPointInput & { value: number })[];
  if (valued.length === 0) return { path: "", points: [] };
  const values = [...valued.map((point) => point.value), ...(options.reference === undefined ? [] : [options.reference])];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const yScale = scaleLinear([low, high], [options.height - inset, inset]);
  const times = ordered.map((point) => point.at);
  const xScale = scaleLinear([Math.min(...times), Math.max(...times)], [inset, options.width - inset]);
  const located = ordered.map((point) => ({
    x: xScale(point.at),
    y: point.value === null || !Number.isFinite(point.value) ? 0 : yScale(point.value),
    gap: point.value === null || !Number.isFinite(point.value),
    flagged: point.flagged !== undefined,
  }));
  const { path, isolatedIndexes } = linePath(located);
  const plotted = located.flatMap((point, index) => (point.gap ? [] : [{ x: point.x, y: point.y, flagged: point.flagged, isolated: isolatedIndexes.includes(index) }]));
  const last = plotted.at(-1);
  return {
    path,
    points: plotted,
    ...(last ? { last: { x: last.x, y: last.y, flagged: last.flagged } } : {}),
    ...(options.reference === undefined ? {} : { referenceY: yScale(options.reference) }),
  };
}
