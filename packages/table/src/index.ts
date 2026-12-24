import type { Column, ColumnRef, Dataset, Issue, IssueCode, Table } from '@ayb/contracts';
import { kindOf, reader, styleEvidence, typeColumn, type DateOrder, type Kind, type Note, type NumberStyle, type Reading } from './columns.ts';
import { readCsv } from './csv.ts';
import { CODES } from './currency.ts';
import { findTables, type FoundTable } from './layout.ts';
import { LIMITS, Unreadable, type FileProblem, type Limits, type RawRow, type RawSheet } from './raw.ts';
import { plainWords } from './values.ts';
import { readXlsx } from './xlsx.ts';

export { LIMITS, type FileProblem, type Limits } from './raw.ts';
export { type DateOrder, type NumberStyle } from './columns.ts';

export interface ReadOptions {
  readonly limits?: Partial<Limits>;
  /** The answers of the person to the questions of a previous reading. */
  readonly choices?: Readonly<Record<ColumnRef, DateOrder | NumberStyle>>;
}

export type ReadOutcome = { readonly ok: true; readonly data: Dataset } | { readonly ok: false; readonly problem: FileProblem };

/** Bytes of a CSV or XLSX become typed tables, with a list of every repair and doubt. */
export function readFile(bytes: Uint8Array, fileName: string, options: ReadOptions = {}): ReadOutcome {
  const limits: Limits = { ...LIMITS, ...options.limits };
  try {
    if (bytes.length === 0) throw new Unreadable('empty');
    if (bytes.length > limits.fileBytes) throw new Unreadable('too_big');
    const sheets = open(bytes, fileName, limits);
    return { ok: true, data: build(sheets, fileName, new Map(Object.entries(options.choices ?? {}))) };
  } catch (error) {
    if (error instanceof Unreadable) return { ok: false, problem: error.problem };
    throw error;
  }
}

function startsWith(bytes: Uint8Array, ...magic: number[]): boolean {
  return magic.every((byte, index) => bytes[index] === byte);
}

/** The content decides, not the name: many ".xls" are really something else. */
function open(bytes: Uint8Array, fileName: string, limits: Limits): RawSheet[] {
  if (startsWith(bytes, 0x50, 0x4b)) return readXlsx(bytes, limits);
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) {
    // The old container. A new file with a password travels inside it, under this name in UTF-16.
    const mark = [...'EncryptedPackage'].flatMap((letter) => [letter.charCodeAt(0), 0]);
    throw new Unreadable(includes(bytes, mark) ? 'password' : 'old_excel');
  }
  return [readCsv(bytes, fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, ''), limits)];
}

function includes(bytes: Uint8Array, mark: readonly number[]): boolean {
  const [first = 0] = mark;
  for (let at = bytes.indexOf(first); at >= 0; at = bytes.indexOf(first, at + 1)) {
    if (mark.every((byte, index) => bytes[at + index] === byte)) return true;
  }
  return false;
}

/** A short name for plans: "Fecha de pago" is fecha_de_pago. Always different from the ones already taken. */
function slug(name: string, fallback: string, taken: Set<string>): string {
  const base = plainWords(name).replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 48) || fallback;
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
  taken.add(id);
  return id;
}

function letters(position: number): string {
  let text = '';
  for (let n = position + 1; n > 0; n = Math.floor((n - 1) / 26)) text = String.fromCharCode(65 + ((n - 1) % 26)) + text;
  return text;
}

const written = (row: RawRow): string => row.cells.flatMap((cell) => (typeof cell === 'string' ? cell.trim() : cell && typeof cell === 'object' && 'text' in cell ? cell.text : [])).join(' ').slice(0, 80);

interface Draft {
  readonly found: FoundTable;
  readonly id: string;
  readonly name: string;
  readonly sheet: string;
  readonly rows: readonly number[];
  readonly columns: { readonly ref: ColumnRef; readonly name: string; readonly position: number; readonly readings: (Reading | null)[]; readonly kind: Kind }[];
}

function build(sheets: readonly RawSheet[], fileName: string, choices: ReadonlyMap<string, DateOrder | NumberStyle>): Dataset {
  const issues: Issue[] = [];
  const noteFor = (sheet: string, table: string | null, column: ColumnRef | null): Note => (code: IssueCode, detail) => {
    issues.push({
      code, sheet, table, column,
      rows: [...(detail.rows ?? [])], found: [...(detail.found ?? [])].slice(0, 5),
      action: detail.action, became: detail.became ?? null, options: [...(detail.options ?? [])],
    });
  };
  const read = reader();
  const drafts: Draft[] = [];
  const ids = new Set<string>();
  let anyCell = false;
  for (const sheet of sheets) {
    const about = noteFor(sheet.name, null, null);
    if (sheet.encodingAssumed) about('encoding_assumed', { action: 'changed', became: 'Windows-1252' });
    const rows = sheet.rows.filter((row) => row.cells.some((cell) => read(cell) !== null));
    if (rows.length > 0) anyCell = true;
    const tables = findTables(rows).filter((table) => table.rows.length > 0);
    if (tables.length === 0) {
      about('sheet_empty', { action: 'left_out' });
      continue;
    }
    const first = drafts.length;
    for (const found of tables) {
      const name = drafts.length > first ? `${sheet.name} (${drafts.length - first + 1})` : sheet.name;
      drafts.push(draft(found, name, sheet.name, slug(name, 'table', ids), read, (table, column) => noteFor(sheet.name, table, column)));
    }
    aboutSheet(sheet, drafts.slice(first), noteFor);
  }
  if (!anyCell) throw new Unreadable('empty');
  if (drafts.length === 0) throw new Unreadable('no_rows');

  // One computer writes all its numbers in the same way.
  const evidence = drafts.flatMap((table) => table.columns.filter((column) => column.kind === 'number').map((column) => styleEvidence(column.readings)));
  const [dot, comma] = [evidence.some((one) => one.dot), evidence.some((one) => one.comma)];
  const fileStyle = dot === comma ? null : dot ? 'dot' : 'comma';

  const tables = drafts.map((table): Table => {
    const columns = table.columns.map(({ ref, name, position, readings, kind }): Column => {
      const choice = choices.get(ref);
      const typed = typeColumn({
        header: name, readings, rows: table.rows, kind,
        dateOrder: choice === 'dmy' || choice === 'mdy' ? choice : null,
        numberStyle: choice === 'dot' || choice === 'comma' ? choice : null,
        fileStyle, note: noteFor(table.sheet, table.id, ref),
      });
      return { ref, name, position, ...typed };
    });
    useCurrencyColumn(columns, table, noteFor(table.sheet, table.id, null));
    noteDuplicates(columns, table.rows, noteFor(table.sheet, table.id, null));
    return { id: table.id, name: table.name, headerRow: table.found.headerRow, rowNumbers: [...table.rows], columns };
  });
  return { name: fileName, tables, issues };
}

type NoteFor = (table: string | null, column: ColumnRef | null) => Note;

function draft(found: FoundTable, name: string, sheet: string, id: string, read: (raw: RawRow['cells'][number]) => Reading | null, noteFor: NoteFor): Draft {
  const about = noteFor(id, null);
  const rowsOf = (rows: readonly RawRow[]): { rows: number[]; found: string[] } => ({ rows: rows.map((row) => row.number), found: rows.slice(0, 5).map(written) });
  if (found.withoutHeader) about('header_missing', { rows: [found.headerRow], action: 'changed' });
  if (found.above.length > 0) about('text_above_skipped', { ...rowsOf(found.above), action: 'left_out' });
  if (found.repeatedHeaders.length > 0) about('repeated_header_skipped', { ...rowsOf(found.repeatedHeaders), action: 'left_out' });
  if (found.totals.length > 0) about('total_skipped', { ...rowsOf(found.totals), action: 'left_out' });
  if (found.notes.length > 0) about('note_skipped', { ...rowsOf(found.notes), action: 'left_out' });

  const taken = new Set<string>();
  const names = new Set<string>();
  const columns: Draft['columns'] = [];
  found.header.forEach((header, position) => {
    const readings = found.rows.map((row) => read(row.cells[position] ?? null));
    const clean = (header ?? '').replace(/\s+/gu, ' ').trim();
    if (clean === '' && readings.every((reading) => reading === null)) return;
    let shown = clean || letters(position);
    for (let i = 2; names.has(shown.toLowerCase()); i++) shown = `${clean || letters(position)} (${i})`;
    names.add(shown.toLowerCase());
    const ref: ColumnRef = `${id}.${slug(shown, `column_${letters(position).toLowerCase()}`, taken)}`;
    const note = noteFor(id, ref);
    if (clean === '') {
      if (!found.withoutHeader) note('header_missing', { rows: [found.headerRow], action: 'changed', became: shown });
    } else if (shown !== clean) note('header_repeated', { rows: [found.headerRow], found: [clean], action: 'changed', became: shown });
    else if (header !== clean) note('header_cleaned', { rows: [found.headerRow], found: [header ?? ''], action: 'changed', became: shown });
    columns.push({ ref, name: shown, position, readings, kind: kindOf(shown, readings) });
  });
  return { found, id, name, sheet, rows: found.rows.map((row) => row.number), columns };
}

function aboutSheet(sheet: RawSheet, drafts: readonly Draft[], noteFor: (sheet: string, table: string | null, column: ColumnRef | null) => Note): void {
  const about = noteFor(sheet.name, drafts[0]?.id ?? null, null);
  const inTable = new Set(drafts.flatMap((table) => table.rows));
  if (drafts.length > 1) about('several_tables_in_sheet', { rows: drafts.map((table) => table.found.headerRow), action: 'kept' });
  if (sheet.hidden) about('hidden_sheet_included', { action: 'kept' });
  const hidden = sheet.hiddenRows.filter((row) => inTable.has(row));
  if (hidden.length > 0) about('hidden_rows_included', { rows: hidden, action: 'kept' });
  if (sheet.hiddenColumns.length > 0) about('hidden_columns_included', { found: sheet.hiddenColumns.slice(0, 5).map(letters), action: 'kept' });
  const filled = [...new Set(sheet.merged.filled.map((cell) => cell.row))].filter((row) => inTable.has(row)).sort((a, b) => a - b);
  if (filled.length > 0) about('merged_cells', { rows: filled, action: 'changed' });
  const numbers = sheet.merged.numbers.filter((row) => inTable.has(row));
  if (numbers.length > 0) about('merged_cells', { rows: numbers, action: 'kept' });
}

/** A column that only says USD or EUR gives its currency to the amounts next to it. */
function useCurrencyColumn(columns: Column[], table: Draft, note: Note): void {
  const source = columns.find((column) => column.type === 'text' && /^(?:currency|moneda|divisa)$/.test(plainWords(column.name))
    && column.cells.some((cell) => cell !== null) && column.cells.every((cell) => cell === null || CODES.has(String(cell).toUpperCase())));
  if (!source) return;
  const codes = source.cells.map((cell) => (cell === null ? null : String(cell).toUpperCase()));
  const seen = new Set(codes.filter((code) => code !== null));
  columns.forEach((column, index) => {
    const amount = column.type === 'money' ? column.currency === '$' : column.type === 'number' && /(?:^|\W)(?:amount|total|price|cost|paid|importe|monto|precio|costo|pagado|valor|subtotal|balance|saldo)s?(?:\W|$)/.test(plainWords(column.name));
    if (!amount) return;
    const single = seen.size === 1 && !codes.includes(null);
    columns[index] = { ...column, type: 'money', currency: single ? (codes[0] ?? null) : null, currencies: single ? null : codes };
    note('currency_from_column', { rows: single ? [] : [...table.rows], found: [source.name, column.name], action: 'changed', became: [...seen].sort().join(', ') });
  });
}

function noteDuplicates(columns: readonly Column[], rows: readonly number[], note: Note): void {
  if (columns.length < 3) return;
  const seen = new Set<string>();
  const repeated: number[] = [];
  rows.forEach((row, i) => {
    const key = columns.map((column) => `${String(column.cells[i])}\u0001${column.times?.[i] ?? ''}${column.unread[i] ?? ''}`).join('\u0002');
    if (seen.has(key)) repeated.push(row);
    seen.add(key);
  });
  if (repeated.length > 0) note('duplicate_rows', { rows: repeated, action: 'kept' });
}
