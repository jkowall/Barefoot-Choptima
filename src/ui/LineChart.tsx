import { AlertIcon, ChartIcon, ChevronRightIcon, TableIcon } from "barefoot-design";
import { type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertRingKey, MarkerShape, SeriesKey } from "./chartMarks";
import {
  buildLineChartModel,
  formatTickNumber,
  nearestColumn,
  type ChartBand,
  type ChartColumn,
  type ChartPointInput,
  type ChartReference,
  type ChartSeriesInput,
  type ColumnEntry,
  type LineChartModel,
  type TimeUnit,
} from "./lineChartModel";
import { useElementWidth } from "./useElementWidth";

export interface LineChartProps {
  readonly title: string;
  readonly description?: ReactNode;
  /** The value axis title with its unit, for example "Millivolts (mV)". */
  readonly axisLabel: string;
  /** Up to four series. Give each a stable `slot` so it keeps its look when others are hidden. */
  readonly series: readonly ChartSeriesInput[];
  readonly reference?: ChartReference;
  readonly band?: ChartBand;
  /** Shown in place of the plot when no series has a point. */
  readonly emptyText?: ReactNode;
  readonly initialView?: "chart" | "table";
  /** The title's heading level: 3 under a section's own heading, 2 where the chart is the section. */
  readonly level?: 2 | 3;
  /**
   * The legend's name for the flag marker, from the caller's words, for example "Flagged reading".
   * One neutral label for every flag on the chart: the readout and the table carry each point's
   * own words. Required, so no chart falls back to flag words of its own.
   */
  readonly flagLegend: string;
}

const FALLBACK_WIDTH = 640;

const stamp = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const rowStamp = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const tickFormats: Record<TimeUnit, Intl.DateTimeFormat> = {
  hour: new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }),
  day: new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }),
  month: new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }),
  year: new Intl.DateTimeFormat(undefined, { year: "numeric" }),
};

function chartHeight(width: number): number {
  if (width < 480) return 232;
  return Math.round(Math.min(340, Math.max(260, width * 0.42)));
}

/** Each point a series has at a column's time, or a single undefined when it has none: shown as "No reading". */
function shownPoints(entry: ColumnEntry): readonly (ChartPointInput | undefined)[] {
  return entry.points.length > 0 ? entry.points : [undefined];
}

function columnText(column: ChartColumn, series: readonly ChartSeriesInput[]): string {
  const parts = column.entries.flatMap((entry, index) => {
    const label = series[index]?.label ?? entry.seriesId;
    return shownPoints(entry).map((point) => {
      if (!point || point.value === null) return `${label}: no reading${point?.note ? `, ${point.note}` : ""}`;
      return `${label}: ${point.display}${point.flagged !== undefined ? `, ${point.flagged}` : ""}${point.note ? `, ${point.note}` : ""}`;
    });
  });
  return `${stamp.format(column.at)}. ${parts.join("; ")}`;
}

/**
 * A time series chart for the Status dashboard. Up to four series, each told apart by marker
 * shape and line pattern as well as color; an optional reference line and shaded band; a docked
 * readout for the selected time that works by tap, drag, mouse, and keyboard; and a table view of
 * the same data. The model (scales, ticks, paths) lives in lineChartModel.ts.
 */
export function LineChart({ title, description, axisLabel, series, reference, band, emptyText, initialView = "chart", level = 3, flagLegend }: LineChartProps) {
  const Title = `h${level}` as const;
  const titleId = useId();
  const hintId = useId();
  const [view, setView] = useState<"chart" | "table">(initialView);
  const [figureRef, measured] = useElementWidth<HTMLElement>(FALLBACK_WIDTH);
  const width = measured || FALLBACK_WIDTH;
  const height = chartHeight(width);
  const model = useMemo(
    () => buildLineChartModel(series, { width, height, reference, band, endLabels: true }),
    [series, width, height, reference, band],
  );
  const [chosen, setChosen] = useState<number | undefined>(undefined);
  const selected = model.columns.length === 0 ? -1 : Math.min(chosen ?? model.columns.length - 1, model.columns.length - 1);
  const dragging = useRef(false);

  const selectAt = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / Math.max(1, bounds.width)) * model.frame.width;
    const index = nearestColumn(model.columns, x);
    if (index >= 0) setChosen(index);
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const last = model.columns.length - 1;
    if (last < 0) return;
    const moves: Record<string, number> = {
      ArrowLeft: Math.max(0, selected - 1),
      ArrowDown: Math.max(0, selected - 1),
      ArrowRight: Math.min(last, selected + 1),
      ArrowUp: Math.min(last, selected + 1),
      PageDown: Math.max(0, selected - 5),
      PageUp: Math.min(last, selected + 5),
      Home: 0,
      End: last,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    setChosen(moves[event.key]);
  };

  const column = selected >= 0 ? model.columns[selected] : undefined;

  return (
    <figure aria-labelledby={titleId} className="bf-chart" ref={figureRef}>
      <div className="bf-chart__header">
        <div className="bf-chart__heading">
          <Title className="bf-chart__title" id={titleId}>{title}</Title>
          {description && <div className="bf-chart__description">{description}</div>}
        </div>
        {!model.empty && (
          <div aria-label={`${title}: view`} className="bf-view-switch" role="group">
            <button aria-pressed={view === "chart"} className="bf-view-switch__option" onClick={() => setView("chart")} type="button"><ChartIcon />Chart</button>
            <button aria-pressed={view === "table"} className="bf-view-switch__option" onClick={() => setView("table")} type="button"><TableIcon />Table</button>
          </div>
        )}
      </div>

      {model.empty && <div className="bf-chart__empty">{emptyText ?? "Nothing recorded yet."}</div>}

      {!model.empty && view === "chart" && (
        <>
          {column && <Readout column={column} series={series} model={model} />}
          <div className="bf-chart__plot">
            <svg
              aria-describedby={hintId}
              aria-label={`${title}. ${axisLabel} over time.`}
              aria-valuemax={model.columns.length}
              aria-valuemin={1}
              aria-valuenow={selected + 1}
              aria-valuetext={column ? columnText(column, series) : "No readings"}
              className="bf-chart__svg"
              height={model.frame.height}
              onKeyDown={onKeyDown}
              onPointerCancel={() => { dragging.current = false; }}
              onPointerDown={(event) => {
                dragging.current = true;
                event.currentTarget.focus({ preventScroll: true });
                if (event.nativeEvent.isTrusted && event.pointerType !== "mouse") event.currentTarget.setPointerCapture(event.pointerId);
                selectAt(event);
              }}
              onPointerLeave={() => { dragging.current = false; }}
              onPointerMove={(event) => { if (event.pointerType === "mouse" || dragging.current) selectAt(event); }}
              onPointerUp={() => { dragging.current = false; }}
              role="slider"
              tabIndex={0}
              viewBox={`0 0 ${model.frame.width} ${model.frame.height}`}
              width={model.frame.width}
            >
              <Plot model={model} selected={selected} axisLabel={axisLabel} />
            </svg>
          </div>
          <Legend flagLegend={flagLegend} model={model} />
          <p className="bf-chart__hint" id={hintId}>Tap or drag across the chart, or focus it and use the arrow keys, to read each recorded time.</p>
        </>
      )}

      {!model.empty && view === "table" && <DataTable model={model} series={series} title={title} />}
    </figure>
  );
}

function Readout({ column, series, model }: { readonly column: ChartColumn; readonly series: readonly ChartSeriesInput[]; readonly model: LineChartModel }) {
  // A note every reading at this time shares, such as the oxygen its run was checked with, shows once.
  const recorded = column.entries.flatMap((entry) => entry.points).filter((point) => point.value !== null);
  const note = recorded.length > 1 && recorded.every((point) => point.note === recorded[0]?.note) ? recorded[0]?.note : undefined;
  return (
    <div className="bf-chart__readout">
      <p className="bf-chart__readout-time">{stamp.format(column.at)}</p>
      <ul className="bf-chart__readout-list">
        {column.entries.flatMap((entry, index) => {
          const slot = model.series[index]?.slot ?? 0;
          return shownPoints(entry).map((point, order) => {
            const missing = !point || point.value === null;
            return (
              <li className="bf-chart__readout-item" data-missing={missing ? "" : undefined} data-flagged={point?.flagged !== undefined ? "" : undefined} key={`${entry.seriesId}-${String(order)}`}>
                <strong className="bf-chart__readout-value">{missing ? "No reading" : point.display}</strong>
                <span className="bf-chart__readout-series"><SeriesKey slot={slot} />{series[index]?.label}</span>
                {point?.flagged !== undefined && <span className="bf-chart__readout-flag"><AlertIcon />{point.flagged}</span>}
                {point?.note && point.note !== note && <span className="bf-chart__readout-note">{point.note}</span>}
              </li>
            );
          });
        })}
      </ul>
      {note !== undefined && <p className="bf-chart__readout-note">{note}</p>}
    </div>
  );
}

/** At most: 12 px labels in IBM Plex Sans run under 7.3 px a character. */
function estimateTextWidth(text: string): number {
  return text.length * 7.3;
}

/**
 * The reference line is named in the row above the plot, beside the axis title, so its label never
 * sits on the data. When the row is too narrow for both, the legend alone names it.
 */
function referenceLabelFits(plotWidth: number, axisLabel: string, label: string): boolean {
  return estimateTextWidth(axisLabel) + estimateTextWidth(label) + 56 <= plotWidth;
}

/**
 * Each x tick with its label anchor. Labels near the plot edges anchor inward; a label that would
 * touch the one before it is left off, and its tick mark stays.
 */
function xTickLabels(model: LineChartModel): { value: number; position: number; anchor: "start" | "middle" | "end"; text?: string }[] {
  const { plot } = model;
  let lastRight = Number.NEGATIVE_INFINITY;
  return model.xTicks.map((tick) => {
    const text = tickFormats[model.xTickUnit].format(tick.value);
    const width = estimateTextWidth(text);
    const anchor = tick.position - plot.left < width / 2 ? "start" : plot.right - tick.position < width / 2 ? "end" : "middle";
    const left = anchor === "start" ? tick.position : anchor === "end" ? tick.position - width : tick.position - width / 2;
    if (left < lastRight + 10) return { value: tick.value, position: tick.position, anchor };
    lastRight = left + width;
    return { value: tick.value, position: tick.position, anchor, text };
  });
}

function Plot({ model, selected, axisLabel }: { readonly model: LineChartModel; readonly selected: number; readonly axisLabel: string }) {
  const { plot } = model;
  const yTickValues = model.yTicks.map((tick) => tick.value);
  const selectedColumn = selected >= 0 ? model.columns[selected] : undefined;
  return (
    <>
      <text className="bf-chart__axis-title" x={plot.left} y={10}>{axisLabel}</text>
      {model.band && (
        <g className="bf-chart__band">
          <rect height={Math.max(1, model.band.bottom - model.band.top)} width={plot.right - plot.left} x={plot.left} y={model.band.top} />
          <line x1={plot.left} x2={plot.right} y1={model.band.top} y2={model.band.top} />
          <line x1={plot.left} x2={plot.right} y1={model.band.bottom} y2={model.band.bottom} />
        </g>
      )}
      {model.yTicks.map((tick) => (
        <g className="bf-chart__grid" key={`y-${tick.value}`}>
          <line x1={plot.left} x2={plot.right} y1={tick.position} y2={tick.position} />
          <text dominantBaseline="middle" textAnchor="end" x={plot.left - 8} y={tick.position}>{formatTickNumber(tick.value, yTickValues)}</text>
        </g>
      ))}
      <line className="bf-chart__baseline" x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} />
      {xTickLabels(model).map((tick) => (
        <g className="bf-chart__xtick" key={`x-${tick.value}`}>
          <line x1={tick.position} x2={tick.position} y1={plot.bottom} y2={plot.bottom + 5} />
          {tick.text !== undefined && (
            <text textAnchor={tick.anchor} x={tick.position} y={plot.bottom + 21}>{tick.text}</text>
          )}
        </g>
      ))}
      {model.band && (
        <text className="bf-chart__band-label" x={plot.left + 6} y={model.band.top + 14}>{model.band.label}</text>
      )}
      {model.reference && (
        <g className="bf-chart__reference">
          <line x1={plot.left} x2={plot.right} y1={model.reference.y} y2={model.reference.y} />
        </g>
      )}
      {model.reference && referenceLabelFits(plot.right - plot.left, axisLabel, model.reference.label) && (
        <g className="bf-chart__reference bf-chart__reference--key">
          <line x1={plot.right - estimateTextWidth(model.reference.label) - 32} x2={plot.right - estimateTextWidth(model.reference.label) - 8} y1={6} y2={6} />
          <text textAnchor="end" x={plot.right} y={10}>{model.reference.label}</text>
        </g>
      )}
      {selectedColumn && <line className="bf-chart__crosshair" x1={selectedColumn.x} x2={selectedColumn.x} y1={plot.top} y2={plot.bottom} />}
      {model.series.map((series) => (
        <g className="bf-chart__series" key={series.id}>
          {series.path && <path className={`bf-chart__line bf-chart__line--slot-${series.slot + 1}`} d={series.path} />}
          {series.points.map((point) => (
            <g key={point.at}>
              {point.flagged !== undefined && <circle className="bf-chart__alert-ring" cx={point.x} cy={point.y} r={10} />}
              <MarkerShape className={point.columnIndex === selected ? "bf-mark--selected" : undefined} size={point.columnIndex === selected ? 1.3 : 1} slot={series.slot} x={point.x} y={point.y} />
            </g>
          ))}
        </g>
      ))}
      {model.endLabels.map((label) => (
        <text className="bf-chart__end-label" dominantBaseline="middle" key={label.seriesId} x={label.x} y={label.y}>{label.label}</text>
      ))}
    </>
  );
}

/** What the readout above the plot does not name: it already gives every series with its marker. */
function Legend({ model, flagLegend }: { readonly model: LineChartModel; readonly flagLegend: string }) {
  const flagged = model.series.some((series) => series.points.some((point) => point.flagged !== undefined));
  if (!model.reference && !model.band && !flagged) return null;
  return (
    <ul aria-label="Legend" className="bf-chart__legend">
      {model.reference && <li><span aria-hidden="true" className="bf-chart__legend-reference" />{model.reference.label}</li>}
      {model.band && <li><span aria-hidden="true" className="bf-chart__legend-band" />{model.band.label}</li>}
      {flagged && <li><AlertRingKey />{flagLegend}</li>}
    </ul>
  );
}

/**
 * Whether a horizontally scrolling element has more to show on its right. Updated on scroll and
 * when its size changes, so a phone's table says that more columns follow.
 */
function useMoreToTheRight<T extends HTMLElement>(): readonly [RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => setMore(element.scrollWidth - element.clientWidth - element.scrollLeft > 2);
    element.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    observer?.observe(element);
    return () => {
      element.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, []);
  return [ref, more] as const;
}

function DataTable({ model, series, title }: { readonly model: LineChartModel; readonly series: readonly ChartSeriesInput[]; readonly title: string }) {
  const rows = [...model.columns].reverse();
  const [scrollRef, more] = useMoreToTheRight<HTMLDivElement>();
  return (
    <div className="bf-table-wrap" data-more={more ? "" : undefined}>
      <div className="bf-table-scroll" ref={scrollRef} role="region" aria-label={`${title}, as a table`} tabIndex={0}>
        <table className="bf-table">
          <caption className="bf-sr-only">{title}, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Recorded</th>
              {model.series.map((entry, index) => (
                <th key={entry.id} scope="col"><span className="bf-table__series"><SeriesKey slot={entry.slot} />{series[index]?.label}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((column) => (
              <tr key={column.at}>
                <th scope="row">{rowStamp.format(column.at)}</th>
                {column.entries.map((entry) => {
                  const shown = shownPoints(entry);
                  const missing = shown.every((point) => !point || point.value === null);
                  return (
                    <td data-flagged={shown.some((point) => point?.flagged !== undefined) ? "" : undefined} data-missing={missing ? "" : undefined} key={entry.seriesId}>
                      {shown.map((point, order) => {
                        const absent = !point || point.value === null;
                        return (
                          <span className="bf-table__reading" data-missing={absent ? "" : undefined} key={order}>
                            <span className="bf-table__value">{absent ? "No reading" : point.display}</span>
                            {point?.flagged !== undefined && <span className="bf-table__flag"><AlertIcon /><span>{point.flagged}</span></span>}
                            {point?.note && <span className="bf-table__note">{point.note}</span>}
                          </span>
                        );
                      })}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        {more && <p aria-hidden="true" className="bf-table__more">More columns<ChevronRightIcon /></p>}
        {(model.reference || model.band) && (
          <p className="bf-table__footnote">
            {[model.reference?.label, model.band?.label].filter(Boolean).join(". ")}.
          </p>
        )}
    </div>
  );
}
