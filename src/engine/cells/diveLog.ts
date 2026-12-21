/**
 * Reading a dive log a controller's software exported as CSV: each oxygen cell's reading through
 * the dive. Pure: it takes the file's text and returns samples; nothing is stored. Controller
 * exports name their columns differently, so the columns are found from common names, and a
 * screen can pass a mapping the diver picked instead. See documentation/cells.md.
 */

/** What a cell column holds: millivolts, or a partial pressure of oxygen in bar. */
export type DiveLogUnit = "mv" | "ppo2";

/** Which columns hold what. Indexes are zero-based into the header row. */
export interface DiveLogMapping {
  readonly headerRow: number;
  readonly time: number;
  /** How the time column counts. */
  readonly timeUnit: "seconds" | "minutes" | "clock";
  /** One to three cell columns, in the order the log numbers them. */
  readonly cells: readonly number[];
  readonly unit: DiveLogUnit;
}

export interface DiveLogSample {
  /** Seconds from the first sample's time. */
  readonly seconds: number;
  /** One value per mapped cell column; undefined where the row holds none. */
  readonly values: readonly (number | undefined)[];
}

export interface DiveLog {
  readonly headers: readonly string[];
  readonly mapping: DiveLogMapping;
  readonly samples: readonly DiveLogSample[];
  /** Rows after the header that had no readable time, and so were left out. */
  readonly skippedRows: number;
}

/** The largest file the screen reads, in characters: a long dive at one sample a second is far smaller. */
export const DIVE_LOG_MAX_CHARACTERS = 20_000_000;
/** The most rows read before a header must have been found. */
const HEADER_SEARCH_ROWS = 60;

/** Split CSV text into rows of cells. Quotes, doubled quotes, CRLF, a byte-order mark, and comma, semicolon, or tab separators. */
export function parseCsv(text: string): string[][] {
  const body = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const firstLines = body.split(/\r?\n/, 20).join("\n");
  const counts = [",", ";", "\t"].map((separator) => [separator, firstLines.split(separator).length] as const);
  const separator = counts.reduce((best, item) => (item[1] > best[1] ? item : best))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (quoted) {
      if (char === '"') {
        if (body[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === separator) { row.push(cell.trim()); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && body[i + 1] === "\n") i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some((value) => value !== ""));
}

const TIME_HEADER = /^(sample\s*)?(time|elapsed|run\s*time|runtime|dive\s*time|seconds?)\b/i;
const CELL_HEADER = /\b(?:sensor|cell|o2\s*sensor)\s*#?\s*([1-3])\b|\b(?:pp?o2|mv)\s*#?\s*([1-3])\b/i;

/** Which unit a cell header names, if any. */
function unitOf(header: string): DiveLogUnit | undefined {
  if (/\bm\s*v\b|millivolt/i.test(header)) return "mv";
  if (/pp?o2|po₂|\bbar\b/i.test(header)) return "ppo2";
  return undefined;
}

function timeUnitOf(header: string): DiveLogMapping["timeUnit"] {
  return /\bmin/i.test(header) ? "minutes" : "seconds";
}

/**
 * Find the header row and the columns. Partial-pressure columns are preferred over millivolt
 * columns when a log has both, because only partial pressures can be compared across cells.
 * Undefined when no row names a time column and at least two cell columns.
 */
export function detectColumns(rows: readonly (readonly string[])[]): DiveLogMapping | undefined {
  for (let index = 0; index < Math.min(rows.length, HEADER_SEARCH_ROWS); index++) {
    const headers = rows[index] ?? [];
    const time = headers.findIndex((header) => TIME_HEADER.test(header));
    if (time < 0) continue;
    const byUnit: Record<DiveLogUnit, (number | undefined)[]> = { mv: [], ppo2: [] };
    headers.forEach((header, column) => {
      const match = CELL_HEADER.exec(header);
      const unit = unitOf(header);
      if (match === null || unit === undefined) return;
      const number = Number(match[1] ?? match[2]) - 1;
      byUnit[unit][number] ??= column;
    });
    for (const unit of ["ppo2", "mv"] as const) {
      const cells = byUnit[unit].filter((column): column is number => column !== undefined);
      if (cells.length >= 2) return { headerRow: index, time, timeUnit: timeUnitOf(headers[time] ?? ""), cells, unit };
    }
  }
  return undefined;
}

/** A number as a log writes it: a point or a comma for the decimal. Undefined for anything else. */
export function logNumber(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const text = raw.trim();
  if (!/^-?\d+([.,]\d+)?$/.test(text)) return undefined;
  const value = Number(text.replace(",", "."));
  return Number.isFinite(value) ? value : undefined;
}

/** A time in seconds: a number in the mapped unit, or a clock reading "m:ss" or "h:mm:ss". */
function timeSeconds(raw: string | undefined, unit: DiveLogMapping["timeUnit"]): number | undefined {
  if (raw === undefined) return undefined;
  const clock = /^(?:(\d+):)?(\d{1,3}):(\d{2})(?:[.,]\d+)?$/.exec(raw.trim());
  if (clock !== null) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  const value = logNumber(raw);
  if (value === undefined) return undefined;
  return unit === "minutes" ? value * 60 : value;
}

/** Read the samples under a mapping. Times are moved to start at zero and kept in file order. */
export function readDiveLog(rows: readonly (readonly string[])[], mapping: DiveLogMapping): DiveLog {
  const headers = rows[mapping.headerRow] ?? [];
  const samples: DiveLogSample[] = [];
  let skippedRows = 0;
  let first: number | undefined;
  for (const row of rows.slice(mapping.headerRow + 1)) {
    const time = timeSeconds(row[mapping.time], mapping.timeUnit);
    if (time === undefined) { skippedRows++; continue; }
    first ??= time;
    samples.push({ seconds: time - first, values: mapping.cells.map((column) => logNumber(row[column])) });
  }
  return { headers, mapping, samples, skippedRows };
}
