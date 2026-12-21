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
  /**
   * "clock": an elapsed time written as m:ss or h:mm:ss, kept as stated. "timeOfDay": a time of
   * day written the same way, counted from the log's first sample.
   */
  readonly timeUnit: "seconds" | "milliseconds" | "minutes" | "clock" | "timeOfDay";
  /**
   * The column of each cell, by the log's own cell number: index 0 is cell 1, and a cell the log
   * does not hold is undefined. A cell keeps its number whichever others are mapped, so a log with
   * cells 1 and 3 still names cell 3.
   */
  readonly cells: readonly (number | undefined)[];
  readonly unit: DiveLogUnit;
}

export interface DiveLogSample {
  /**
   * Seconds into the dive: the elapsed time the log states, or for a clock-time log the seconds
   * since its first sample.
   */
  readonly seconds: number;
  /** One value per cell number, as in the mapping; undefined where the row holds none or the cell is not mapped. */
  readonly values: readonly (number | undefined)[];
  /** True when rows were left out just before this one, so it does not continue the sample before it. */
  readonly afterGap?: true;
}

export interface DiveLog {
  readonly headers: readonly string[];
  readonly mapping: DiveLogMapping;
  readonly samples: readonly DiveLogSample[];
  /** Rows after the header that had no readable time, and so were left out. */
  readonly skippedRows: number;
  /** Rows whose time is earlier than the row before: a log out of time order, which is not compared. */
  readonly backwardRows: number;
}

const DAY_SECONDS = 24 * 3600;

/** The largest file the screen reads, in characters: a long dive at one sample a second is far smaller. */
export const DIVE_LOG_MAX_CHARACTERS = 20_000_000;
/** The most rows read before a header must have been found. */
const HEADER_SEARCH_ROWS = 60;

const SEPARATORS = [",", ";", "\t"] as const;
export type CsvSeparator = (typeof SEPARATORS)[number];

/**
 * The separator a CSV most likely uses. A separator under which a header with a time column and
 * two cell columns is found wins. Otherwise, the one that splits the most of the first rows into
 * the same number of cells, more than one, and then the one whose cells read as numbers. Counting raw characters would misread a semicolon file
 * whose numbers use a decimal comma, so each candidate is tried by splitting rows, quotes kept.
 */
export function detectSeparator(text: string): CsvSeparator {
  const body = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const head = body.split(/\r?\n/, HEADER_SEARCH_ROWS + 20).join("\n");
  const tried = SEPARATORS.map((separator) => ({ separator, rows: splitCsv(head, separator) }));
  const found = tried.find(({ rows }) => detectColumns(rows) !== undefined);
  if (found !== undefined) return found.separator;
  // Rows that split evenly come first; between equals, the one whose cells read as numbers more often.
  const score = (rows: readonly (readonly string[])[]) => {
    const counts = new Map<number, number>();
    for (const row of rows) if (row.length > 1) counts.set(row.length, (counts.get(row.length) ?? 0) + 1);
    const numbers = rows.reduce((sum, row) => sum + row.filter((cell) => logNumber(cell) !== undefined).length, 0);
    return [Math.max(0, ...counts.values()), numbers] as const;
  };
  const better = (a: readonly [number, number], b: readonly [number, number]) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  return tried.reduce((best, item) => (better(score(item.rows), score(best.rows)) ? item : best)).separator;
}

/** A file whose quotes never close: the rest of it would read as one cell, so its samples would silently drop out. */
export class MalformedCsvError extends Error {
  constructor() {
    super("A quoted value in the file is never closed.");
    this.name = "MalformedCsvError";
  }
}

/**
 * Split CSV text into rows of cells. Quotes, doubled quotes, CRLF, a byte-order mark, and comma,
 * semicolon, or tab separators, detected unless given. Throws `MalformedCsvError` when a quoted
 * value is never closed.
 */
export function parseCsv(text: string, separator: CsvSeparator = detectSeparator(text)): string[][] {
  const { rows, unclosed } = splitCsvParts(text.startsWith("\uFEFF") ? text.slice(1) : text, separator);
  if (unclosed) throw new MalformedCsvError();
  return rows;
}

function splitCsv(body: string, separator: string): string[][] {
  return splitCsvParts(body, separator).rows;
}

/** The rows, and whether the text ended inside a quoted value. */
function splitCsvParts(body: string, separator: string): { rows: string[][]; unclosed: boolean } {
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
    // A quote opens a quoted value only at the start of a cell; inside one (12"3) it is just a character.
    } else if (char === '"' && cell.trim() === "") quoted = true;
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
  // Blank lines and rows of empty cells (",,,") are kept, so a reader sees the gap they mark.
  return { rows, unclosed: quoted };
}

const TIME_HEADER = /^(sample\s*)?(time|elapsed|run\s*time|runtime|dive\s*time|seconds?)\b/i;
/** The most cells a log can name: a unit holds four (positions 1, 2, 3C and 3H). */
export const DIVE_LOG_MAX_CELLS = 4;
/** The slots a mapping can fill, one per cell the log can name (0 is cell 1). */
export const DIVE_LOG_CELL_SLOTS: readonly number[] = Array.from({ length: DIVE_LOG_MAX_CELLS }, (_, slot) => slot);

const CELL_HEADER = /\b(?:sensor|cell|o2\s*sensor)\s*#?\s*([1-4])\b|\b(?:pp?o2|mv)\s*#?\s*([1-4])\b/i;

/** Which unit a cell header names, if any. */
/** A header with underscores read as spaces, so "PPO2_kPa" names its unit like "PPO2 (kPa)" does. */
function words(header: string): string {
  return header.replace(/_+/g, " ");
}

/** Pressure units other than bar, which are never read as bar. */
const OTHER_PRESSURE = /\b(k\s*pa|h\s*pa|pa|m\s*bar|psi|atm|ata|mm\s*hg|in\s*hg|torr|cm\s*h2o|[mf]sw|m\s*pa)\b/i;

function unitOf(raw: string): DiveLogUnit | undefined {
  const header = words(raw);
  if (/\bm\s*v\b|millivolt/i.test(header)) return "mv";
  // A partial pressure in another unit is not read as bar: the diver maps it, or it is not compared.
  if (OTHER_PRESSURE.test(header)) return undefined;
  if (/pp?o2|po₂|\bbar\b/i.test(header)) return "ppo2";
  return undefined;
}

function timeUnitOf(raw: string): DiveLogMapping["timeUnit"] {
  const header = words(raw);
  if (/\bms\b|millisec/i.test(header)) return "milliseconds";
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
    const time = headers.findIndex((header) => TIME_HEADER.test(words(header)));
    if (time < 0) continue;
    const byUnit: Record<DiveLogUnit, (number | undefined)[]> = { mv: [], ppo2: [] };
    // Every cell number a header names, in any unit, read or not.
    const named = new Set<number>();
    headers.forEach((header, column) => {
      const match = CELL_HEADER.exec(words(header));
      if (match === null) return;
      const number = Number(match[1] ?? match[2]) - 1;
      named.add(number);
      const unit = unitOf(header);
      if (unit === undefined) return;
      byUnit[unit][number] ??= column;
    });
    for (const unit of ["ppo2", "mv"] as const) {
      const cells = DIVE_LOG_CELL_SLOTS.map((number) => byUnit[unit][number]);
      while (cells.length > 0 && cells.at(-1) === undefined) cells.pop();
      // A unit that leaves out a cell the header names (cell 3 in kPa beside cells 1 and 2 in bar)
      // is not taken: the comparison would leave that cell out without a word. The diver maps it.
      if ([...named].some((number) => byUnit[unit][number] === undefined)) continue;
      if (cells.filter((column) => column !== undefined).length < 2) continue;
      // The unit the header or the times state, else the header's guess.
      const found: DiveLogMapping = { headerRow: index, time, timeUnit: timeUnitOf(headers[time] ?? ""), cells, unit };
      return { ...found, timeUnit: statedTimeUnit(rows, found) ?? found.timeUnit };
    }
  }
  return undefined;
}

/** The cell numbers (0 for cell 1) any header names, in any unit, in order. */
export function namedCells(headers: readonly string[]): readonly number[] {
  const named = new Set<number>();
  for (const header of headers) {
    const match = CELL_HEADER.exec(words(header));
    if (match !== null) named.add(Number(match[1] ?? match[2]) - 1);
  }
  return [...named].sort((a, b) => a - b);
}

/** How many cells a mapping reads. */
export function mappedCellCount(mapping: DiveLogMapping): number {
  return mapping.cells.filter((column) => column !== undefined).length;
}

/**
 * Why a mapping cannot be compared, or undefined when it can: no time column, fewer than two
 * cells, or a column used twice (two cells on one column, or a cell on the time column), which
 * would give one sensor two votes.
 */
export function mappingProblem(mapping: DiveLogMapping): "time" | "few" | "repeated" | undefined {
  if (mapping.time < 0) return "time";
  const columns = mapping.cells.filter((column): column is number => column !== undefined);
  if (columns.length < 2) return "few";
  if (new Set(columns).size < columns.length || columns.includes(mapping.time)) return "repeated";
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
  const clock = /^(?:(\d+):)?(\d{1,3}):(\d{2}(?:[.,]\d+)?)$/.exec(raw.trim());
  // A time of day needs its hours: "12:10" could be 12 minutes or 12 hours, so only h:mm:ss is read.
  if (unit === "timeOfDay" && clock !== null && clock[1] === undefined) return undefined;
  if (clock !== null) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number((clock[3] ?? "0").replace(",", "."));
  // In a clock column a plain number is ambiguous, so its row is left out like any unreadable time.
  if (unit === "clock" || unit === "timeOfDay") return undefined;
  const value = logNumber(raw);
  // A time into the dive is never negative: such a row is left out as unreadable, not compared.
  if (value === undefined || value < 0) return undefined;
  return unit === "minutes" ? value * 60 : unit === "milliseconds" ? value / 1000 : value;
}

/**
 * True when every mapped cell header names its unit: bar for PPO2, or mV for millivolts. A bare
 * "PPO2" could be in another unit, so the diver confirms it before anything is compared.
 */
export function cellUnitStated(rows: readonly (readonly string[])[], mapping: DiveLogMapping): boolean {
  const headers = rows[mapping.headerRow] ?? [];
  const stated = mapping.unit === "ppo2" ? /\bbar\b/i : /\bm\s*v\b|millivolt/i;
  const columns = mapping.cells.filter((column): column is number => column !== undefined);
  return columns.length > 0 && columns.every((column) => stated.test(words(headers[column] ?? "")));
}

/**
 * The cell columns (by the log's cell number, 0 for cell 1) whose header names a unit other than
 * the mapping's: another pressure unit such as kPa or mbar, millivolts for a PPO2 mapping, or a
 * partial pressure for a millivolt one. Confirming the unit never overrides such a header, since
 * its values would be compared unconverted. A header that names no unit is not counted.
 */
export function cellUnitConflicts(rows: readonly (readonly string[])[], mapping: DiveLogMapping): readonly number[] {
  const headers = rows[mapping.headerRow] ?? [];
  return mapping.cells.flatMap((column, cell) => {
    if (column === undefined) return [];
    const header = words(headers[column] ?? "");
    const stated = /\bm\s*v\b|millivolt/i.test(header) ? "mv" : OTHER_PRESSURE.test(header) ? "other" : /pp?o2|po₂|\bbar\b/i.test(header) ? "ppo2" : undefined;
    return stated === undefined || stated === mapping.unit ? [] : [cell];
  });
}

/**
 * True when the time column's unit is stated: its header names seconds, milliseconds, or minutes,
 * or every time in it is a clock reading. A bare "Time" over plain numbers could count seconds or
 * minutes, so the diver says which before anything is compared.
 */
export function timeUnitStated(rows: readonly (readonly string[])[], mapping: DiveLogMapping): boolean {
  return statedTimeUnit(rows, mapping) !== undefined;
}

/** The time unit the time column states, by its header or its clock times; undefined when it states none. */
export function statedTimeUnit(rows: readonly (readonly string[])[], mapping: DiveLogMapping): DiveLogMapping["timeUnit"] | undefined {
  const header = words(rows[mapping.headerRow]?.[mapping.time] ?? "");
  if (/\bms\b|millisec/i.test(header)) return "milliseconds";
  if (/\bmins?\b|minutes?/i.test(header)) return "minutes";
  if (/\b(?:s|secs?|seconds?)\b/i.test(header)) return "seconds";
  const times = rows.slice(mapping.headerRow + 1).map((row) => row[mapping.time]?.trim() ?? "").filter((value) => value !== "");
  if (times.length === 0 || !times.every((value) => /^(?:\d+:)?\d{1,3}:\d{2}(?:[.,]\d+)?$/.test(value))) return undefined;
  // Clock-style times can be a time into the dive or a time of day; only the header tells them apart.
  if (/\b(?:elapsed|run\s*time|runtime|dive\s*time|duration)\b/i.test(header)) return "clock";
  // A time of day is read only with its hours (h:mm:ss); without them the diver is asked.
  if (/\b(?:time\s*of\s*day|clock|local|wall)\b/i.test(header)) return times.every((value) => /^\d+:\d{1,3}:\d{2}/.test(value)) ? "timeOfDay" : undefined;
  return undefined;
}

/** Read the samples under a mapping, kept in file order: elapsed times as stated, a time of day from the first sample. */
export function readDiveLog(rows: readonly (readonly string[])[], mapping: DiveLogMapping): DiveLog {
  const headers = rows[mapping.headerRow] ?? [];
  const samples: DiveLogSample[] = [];
  let skippedRows = 0;
  let backwardRows = 0;
  let gap = false;
  let first: number | undefined;
  let previous: number | undefined;
  // An empty row (a blank line or ",,,") counts only between samples: one before the first sample
  // or after the last breaks nothing. Any other row without a readable time is always counted.
  let emptyRows = 0;
  // A time of day that drops by more than half a day has passed midnight (23:59:50, then 00:00:00):
  // each such drop adds a day. A smaller drop is a row out of time order.
  let days = 0;
  for (const row of rows.slice(mapping.headerRow + 1)) {
    if (row.every((value) => value === "")) { if (samples.length > 0) emptyRows++; continue; }
    const read = timeSeconds(row[mapping.time], mapping.timeUnit);
    if (read === undefined) { skippedRows++; gap = true; continue; }
    if (mapping.timeUnit === "timeOfDay" && previous !== undefined && previous - (read + days * DAY_SECONDS) > DAY_SECONDS / 2) days++;
    const time = mapping.timeUnit === "timeOfDay" ? read + days * DAY_SECONDS : read;
    if (emptyRows > 0) { skippedRows += emptyRows; emptyRows = 0; gap = true; }
    if (previous !== undefined && time < previous) backwardRows++;
    previous = time;
    // An elapsed time (a number or m:ss) already counts from the start of the dive, so an export
    // that begins partway through keeps its offset. A time of day counts from the first sample.
    first ??= mapping.timeUnit === "timeOfDay" ? time : 0;
    // A partial pressure cannot be negative: a negative PPO2 (often -1 for a missing sensor) is missing.
    const values = mapping.cells.map((column) => {
      const value = column === undefined ? undefined : logNumber(row[column]);
      return value !== undefined && mapping.unit === "ppo2" && value < 0 ? undefined : value;
    });
    samples.push(gap && samples.length > 0 ? { seconds: time - first, values, afterGap: true } : { seconds: time - first, values });
    gap = false;
  }
  return { headers, mapping, samples, skippedRows, backwardRows };
}
