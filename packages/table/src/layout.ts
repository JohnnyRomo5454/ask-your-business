import { toIso } from '@ayb/exact';
import type { RawCell, RawRow } from './raw.ts';
import { plainWords, readDate, readNumber } from './values.ts';

export interface FoundTable {
  readonly headerRow: number;
  /** Null where the header has no name. */
  readonly header: (string | null)[];
  /** The first row was already data. */
  readonly withoutHeader: boolean;
  readonly rows: RawRow[];
  readonly above: RawRow[];
  readonly totals: RawRow[];
  readonly notes: RawRow[];
  readonly repeatedHeaders: RawRow[];
}

const filledCells = (row: RawRow): number => row.cells.reduce<number>((count, cell) => count + (cell === null || cell === '' ? 0 : 1), 0);

function isValue(cell: RawCell): boolean {
  if (cell === null || typeof cell === 'boolean') return cell !== null;
  if (typeof cell !== 'string') return true;
  return readNumber(cell) !== null || readDate(cell) !== null;
}
/** A year or a month, that can also be the name of a column. */
const isYear = (cell: RawCell): boolean => {
  if (cell !== null && typeof cell === 'object' && cell.kind === 'date') return true;
  const text = typeof cell === 'string' ? cell : cell && typeof cell === 'object' && cell.kind === 'number' ? cell.text : '';
  return /^(19|20)\d{2}$/.test(text);
};

function median(numbers: number[]): number {
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** How much a row looks like the header of the rows below it, from 0 to 1. */
function headerScore(rows: readonly RawRow[], index: number): number {
  const row = rows[index];
  if (!row) return 0;
  const below = rows.slice(index + 1, index + 21);
  const used = new Set<number>();
  const times = new Map<number, number>();
  for (const other of below) other.cells.forEach((cell, c) => { if (cell !== null) times.set(c, (times.get(c) ?? 0) + 1); });
  for (const [c, count] of times) if (count * 4 >= below.length) used.add(c);
  let named = 0;
  let values = 0;
  row.cells.forEach((cell, c) => {
    if (cell === null) return;
    if (isValue(cell) && !(isYear(cell) && !below.some((other) => isYear(other.cells[c] ?? null)))) values++;
    else if (used.has(c) || below.length === 0) named++;
  });
  return Math.max(0, (named - values) / Math.max(1, used.size || named));
}

/** The first row that explains the columns nearly as well as the best one. */
function findHeader(rows: readonly RawRow[]): { index: number; missing: boolean } {
  const scores = rows.slice(0, 40).map((_, index) => headerScore(rows, index));
  const best = Math.max(...scores);
  if (best < 0.5) {
    // Nothing explains the columns: the table starts where its rows start to look alike.
    const width = median(rows.slice(0, 40).map(filledCells));
    return { index: Math.max(0, rows.findIndex((row) => filledCells(row) >= Math.min(width, 2))), missing: true };
  }
  return { index: scores.findIndex((score) => score >= best - 0.3), missing: false };
}

const TOTAL_WORD = /^(?:(?:grand |sub ?|gran )?totale?s?(?: general(?:es)?)?|totals?|suma(?: total)?|sum|average|promedio)\s*:?$/;
const TOTAL_PHRASE = /^(?:(?:grand |sub ?|gran )?totale?s? .+|.+ (?:sub ?)?total(?:es)?)\s*:?$/;

/** Every way to read a cell as a quantity. Only to recognize totals: never for a result. */
function quantities(cell: RawCell): number[] {
  if (cell === null || typeof cell === 'boolean') return [];
  if (typeof cell === 'object') return cell.kind === 'number' ? [Number(cell.text)] : [];
  const read = readNumber(cell);
  return read ? [...new Set([read.dot, read.comma])].filter((text) => text !== null).map(Number) : [];
}

/** Adds up the columns little by little, to know if a row is the total of the ones above. */
class RunningSums {
  readonly #rows: readonly RawRow[];
  readonly #skip: Set<RawRow>;
  #at = 0;
  // Two readings (point and comma) of two sums (all the rows, and since the last total).
  readonly #all = new Map<number, [number, number]>();
  readonly #recent = new Map<number, [number, number]>();
  constructor(rows: readonly RawRow[], skip: Set<RawRow>) {
    this.#rows = rows;
    this.#skip = skip;
  }

  matches(index: number): boolean {
    for (; this.#at < index; this.#at++) {
      const row = this.#rows[this.#at];
      if (!row || this.#skip.has(row)) continue;
      row.cells.forEach((cell, c) => {
        const read = quantities(cell);
        if (read.length === 0) return;
        const [dot = 0, comma = dot] = read;
        for (const sums of [this.#all, this.#recent]) {
          const [a, b] = sums.get(c) ?? [0, 0];
          sums.set(c, [a + dot, b + comma]);
        }
      });
    }
    const cells = this.#rows[index]?.cells ?? [];
    return cells.some((cell, c) => quantities(cell).some((value) => value !== 0 && [this.#all, this.#recent].some((sums) =>
      (sums.get(c) ?? []).some((sum) => Math.abs(sum - value) <= 0.006 + Math.abs(value) * 1e-9))));
  }

  restart(): void {
    this.#recent.clear();
  }
}

function firstText(row: RawRow): string | null {
  for (const cell of row.cells) if (typeof cell === 'string' && cell.trim() !== '' && !isValue(cell)) return cell;
  return null;
}

function sameAsHeader(row: RawRow, header: readonly RawCell[]): boolean {
  const names = header.filter((cell) => cell !== null).length;
  return names > 0 && header.every((cell, c) => {
    const other = row.cells[c] ?? null;
    return cell === null ? other === null : typeof cell === 'string' && typeof other === 'string' ? cell.trim() === other.trim() : false;
  });
}

/** A new header after a blank line: names where the column above had values, and values under it. */
function startsAnother(rows: readonly RawRow[], index: number, from: number): boolean {
  const row = rows[index];
  const next = rows[index + 1];
  if (!row || !next || row.number - (rows[index - 1]?.number ?? 0) < 2 || next.number !== row.number + 1) return false;
  if (filledCells(row) < 2 || row.cells.some((cell) => cell !== null && (typeof cell !== 'string' || isValue(cell)))) return false;
  const above = rows.slice(Math.max(from, index - 20), index).filter((other) => filledCells(other) >= 2);
  const contrast = row.cells.some((cell, c) => {
    if (cell === null) return false;
    const column = above.map((other) => other.cells[c] ?? null).filter((other) => other !== null);
    return column.length >= 1 && column.filter(isValue).length >= column.length * 0.8;
  });
  return contrast && next.cells.some((cell, c) => cell !== null && isValue(cell) && (row.cells[c] ?? null) !== null);
}

/** Finds the tables of a sheet, one below the other, and what is around them. */
export function findTables(rows: readonly RawRow[]): FoundTable[] {
  const tables: FoundTable[] = [];
  let start = 0;
  while (start < rows.length) {
    const rest = rows.slice(start);
    const { index, missing } = findHeader(rest);
    const headerCells = missing ? [] : (rest[index]?.cells ?? []);
    const first = missing ? index : index + 1;
    let end = rest.length;
    for (let i = first + 1; i < rest.length; i++) {
      if (startsAnother(rest, i, first) && !sameAsHeader(rest[i] as RawRow, headerCells)) {
        end = i;
        break;
      }
    }
    const body = rest.slice(first, end);
    const typical = median(body.map(filledCells));
    const skipped = new Set<RawRow>();
    const sums = new RunningSums(body, skipped);
    const totals: RawRow[] = [];
    const notes: RawRow[] = [];
    const repeatedHeaders: RawRow[] = [];
    // After the last full row, and with a blank one between them: what is written there is not data.
    let blankBefore = false;
    let tail = body.length;
    while (tail > 0 && filledCells(body[tail - 1] as RawRow) === 1 && typical >= 2) tail--;
    body.forEach((row, i) => {
      const previous = body[i - 1]?.number ?? row.number - 1;
      if (i >= tail && row.number - previous > 1) blankBefore = true;
      const filled = filledCells(row);
      const text = firstText(row);
      const words = text === null ? null : plainWords(text).replace(/[.]+$/, '');
      const emptier = filled < typical;
      if (!missing && sameAsHeader(row, headerCells)) {
        repeatedHeaders.push(row);
        skipped.add(row);
        return;
      }
      const label = text?.trim() ?? '';
      const total = words === null
        ? i > 1 && emptier && row.cells.some((cell) => quantities(cell).length > 0) && row.cells.every((cell) => cell === null || quantities(cell).length > 0) && sums.matches(i)
        : TOTAL_WORD.test(words)
          ? (emptier && filled > 1) || sums.matches(i)
          : TOTAL_PHRASE.test(words) && emptier && sums.matches(i);
      if (total) {
        totals.push(row);
        skipped.add(row);
        sums.restart();
        return;
      }
      const alone = filled === 1 && text !== null && typical >= 2;
      if (alone && ((i >= tail && blankBefore) || label.length > 40 || /^(?:\*|notes?\b|notas?\b|nb\b|source|fuente)/i.test(label))) {
        notes.push(row);
        skipped.add(row);
      }
    });
    const kept = body.filter((row) => !skipped.has(row));
    const width = Math.max(headerCells.length, kept.reduce((most, row) => Math.max(most, row.cells.length), 0));
    tables.push({
      headerRow: rest[index]?.number ?? 1,
      header: Array.from({ length: width }, (_, c) => headerName(headerCells[c] ?? null)),
      withoutHeader: missing,
      rows: kept,
      above: rest.slice(0, index),
      totals,
      notes,
      repeatedHeaders,
    });
    start += end;
  }
  return tables;
}

function headerName(cell: RawCell): string | null {
  if (cell === null) return null;
  if (typeof cell === 'string') return cell;
  if (typeof cell === 'boolean') return String(cell);
  if (cell.kind === 'number' || cell.kind === 'error') return cell.text;
  if (cell.kind === 'date') return toIso(cell.day).replace(/-01$/, '');
  return null;
}
