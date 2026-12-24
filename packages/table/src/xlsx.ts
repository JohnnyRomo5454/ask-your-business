import { dayFrom } from '@ayb/exact';
import { Unreadable, type Limits, type NumberLook, type RawCell, type RawRow, type RawSheet } from './raw.ts';
import { currencyInFormat } from './currency.ts';
import { attribute, readXml } from './xml.ts';
import { Zip } from './zip.ts';

interface Style {
  readonly look: NumberLook;
  readonly currency: string | null;
  /** Digits of a code such as 00000. */
  readonly digits: number;
  /** An elapsed time, that may pass 24 hours. */
  readonly elapsed: boolean;
}

const PLAIN: Style = { look: 'plain', currency: null, digits: 0, elapsed: false };

// The formats that a file uses without describing them (ECMA-376, part 1, 18.8.30).
const BUILT_IN = new Map<number, string>([
  [9, '0%'], [10, '0.00%'], [14, 'd/m/yyyy'], [15, 'd-mmm-yy'], [16, 'd-mmm'], [17, 'mmm-yy'], [18, 'h:mm AM/PM'], [19, 'h:mm:ss AM/PM'],
  [20, 'h:mm'], [21, 'h:mm:ss'], [22, 'd/m/yyyy h:mm'], [45, 'mm:ss'], [46, '[h]:mm:ss'], [47, 'mm:ss.0'],
]);
for (const id of [27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 57, 58]) BUILT_IN.set(id, 'yyyy/m/d');
for (const id of [32, 33, 55, 56]) BUILT_IN.set(id, 'h:mm');

function styleOf(code: string): Style {
  const first = code.split(';')[0] ?? '';
  const currency = currencyInFormat(first);
  const bare = first.replace(/"[^"]*"|\\.|_.|\*./g, '');
  const elapsed = /\[(h+|m+|s+)\]/i.test(bare);
  const letters = bare.replace(/\[[^\]]*\]/g, '');
  if (!/General/i.test(letters)) {
    const day = /[yd]/i.test(letters) || (/m/i.test(letters) && !/[hs]/i.test(letters) && !elapsed);
    const time = elapsed || /[hs]/i.test(letters);
    if (day) return { ...PLAIN, look: time ? 'datetime' : 'date' };
    if (time) return { ...PLAIN, look: 'time', elapsed };
  }
  if (letters.includes('%')) return { ...PLAIN, look: 'percent' };
  if (currency) return { ...PLAIN, look: 'money', currency };
  if (/^0{2,}$/.test(letters.trim())) return { ...PLAIN, look: 'code', digits: letters.trim().length };
  return PLAIN;
}

function readStyles(xml: string | null): Style[] {
  if (!xml) return [];
  const codes = new Map(BUILT_IN);
  const styles: Style[] = [];
  let inside = false;
  readXml(xml, {
    open: (name, attributes) => {
      if (name === 'numFmt') codes.set(Number(attribute(attributes, 'numFmtId')), attribute(attributes, 'formatCode') ?? '');
      else if (name === 'cellXfs') inside = true;
      else if (name === 'xf' && inside) styles.push(styleOf(codes.get(Number(attribute(attributes, 'numFmtId') ?? 0)) ?? 'General'));
    },
    close: (name) => {
      if (name === 'cellXfs') inside = false;
    },
  });
  return styles;
}

/** Excel writes the characters that XML forbids as _x000D_. */
function unescapeExcel(text: string): string {
  return text.includes('_x') ? text.replace(/_x([0-9A-Fa-f]{4})_/g, (_whole, code: string) => String.fromCharCode(parseInt(code, 16))) : text;
}

function readSharedStrings(xml: string | null): string[] {
  const strings: string[] = [];
  if (!xml) return strings;
  let current = '';
  let taking = false;
  let phonetic = false;
  readXml(xml, {
    open: (name) => {
      if (name === 'si') current = '';
      else if (name === 't') taking = !phonetic;
      else if (name === 'rPh') phonetic = true;
    },
    text: (text) => {
      if (taking) current += text;
    },
    close: (name) => {
      if (name === 't') taking = false;
      else if (name === 'rPh') phonetic = false;
      else if (name === 'si') strings.push(unescapeExcel(current));
    },
  });
  return strings;
}

function position(ref: string): { column: number; row: number } | null {
  const match = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/.exec(ref);
  if (!match) return null;
  let column = 0;
  for (const letter of match[1] ?? '') column = column * 26 + letter.charCodeAt(0) - 64;
  return { column: column - 1, row: Number(match[2]) };
}

/** Excel counts days from 1900 and believes that 29 February 1900 existed; old Mac files count from 1904. */
export function daySerial(serial: number, date1904: boolean): number | null {
  const whole = Math.floor(serial);
  if (date1904) return whole < 0 ? null : (dayFrom(1904, 1, 1) ?? 0) + whole;
  if (whole < 1 || whole === 60) return null;
  return (dayFrom(1899, 12, 31) ?? 0) + (whole > 60 ? whole - 1 : whole);
}

const LAST_DAY = dayFrom(9999, 12, 31) ?? 0;

function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function numberCell(text: string, style: Style, date1904: boolean): RawCell {
  const value = Number(text);
  if (text.trim() === '' || !Number.isFinite(value)) return text === '' ? null : text;
  if (style.look === 'time' && value >= 0) return clock(Math.round((style.elapsed ? value : value % 1) * 1440) % (style.elapsed ? Infinity : 1440));
  if (style.look === 'date' || style.look === 'datetime') {
    // Rounding to the minute can reach midnight of the next day.
    const total = Math.round((value - Math.floor(value)) * 1440);
    const day = daySerial(Math.floor(value) + (total === 1440 ? 1 : 0), date1904);
    if (day !== null && day <= LAST_DAY) {
      const minutes = total % 1440;
      return { kind: 'date', day, minutes: style.look === 'datetime' || minutes > 0 ? minutes : null };
    }
    return { kind: 'number', text, look: 'plain', currency: null, digits: 0 };
  }
  if (style.look === 'code') return /^\d+$/.test(text) ? text.padStart(style.digits, '0') : { kind: 'number', text, look: 'plain', currency: null, digits: 0 };
  return { kind: 'number', text, look: style.look, currency: style.currency, digits: 0 };
}

interface SheetFile {
  readonly name: string;
  readonly hidden: boolean;
  readonly xml: string;
}

function readSheet(file: SheetFile, strings: readonly string[], styles: readonly Style[], date1904: boolean, limits: Limits): RawSheet {
  const rows: RawRow[] = [];
  const hiddenRows: number[] = [];
  const hiddenColumns: number[] = [];
  const merges: string[] = [];
  let cells: RawCell[] = [];
  let rowNumber = 0;
  let column = -1;
  let type = 'n';
  let style = PLAIN;
  let value = '';
  let hasValue = false;
  let hasFormula = false;
  let taking = false;
  let phonetic = false;
  let filled = false;

  const finish = (): RawCell => {
    if (!hasValue) return hasFormula ? { kind: 'pending_formula' } : null;
    if (type === 's') return strings[Number(value)] ?? null;
    if (type === 'str' || type === 'inlineStr') return unescapeExcel(value);
    if (type === 'b') return value.trim() === '1' || value.trim() === 'true';
    if (type === 'e') return { kind: 'error', text: value };
    if (type === 'd') return value;
    return numberCell(value.trim(), style, date1904);
  };

  readXml(file.xml, {
    open: (name, attributes) => {
      switch (name) {
        case 'col':
          if (/^(1|true)$/.test(attribute(attributes, 'hidden') ?? '')) {
            const from = Number(attribute(attributes, 'min'));
            const to = Math.min(Number(attribute(attributes, 'max')), limits.columns);
            for (let c = from; c <= to; c++) hiddenColumns.push(c - 1);
          }
          break;
        case 'row': {
          rowNumber = Number(attribute(attributes, 'r') ?? rowNumber + 1);
          if (!Number.isInteger(rowNumber) || rowNumber < 1) throw new Unreadable('damaged');
          if (/^(1|true)$/.test(attribute(attributes, 'hidden') ?? '')) hiddenRows.push(rowNumber);
          cells = [];
          filled = false;
          column = -1;
          break;
        }
        case 'c': {
          const ref = attribute(attributes, 'r');
          column = ref ? (position(ref)?.column ?? column + 1) : column + 1;
          type = attribute(attributes, 't') ?? 'n';
          style = styles[Number(attribute(attributes, 's') ?? -1)] ?? PLAIN;
          value = '';
          hasValue = false;
          hasFormula = false;
          break;
        }
        case 'f':
          hasFormula = true;
          break;
        case 'v':
          hasValue = true;
          taking = true;
          break;
        case 'rPh':
          phonetic = true;
          break;
        case 't':
          hasValue = true;
          taking = !phonetic;
          break;
        case 'mergeCell':
          merges.push(attribute(attributes, 'ref') ?? '');
          break;
        default:
      }
    },
    text: (text) => {
      if (taking) value += text;
    },
    close: (name) => {
      if (name === 'v' || name === 't') taking = false;
      else if (name === 'rPh') phonetic = false;
      else if (name === 'c') {
        const cell = finish();
        if (cell === null || cell === '') return;
        if (column >= limits.columns) throw new Unreadable('too_many_columns');
        while (cells.length <= column) cells.push(null);
        cells[column] = cell;
        filled = true;
      } else if (name === 'row' && filled) {
        rows.push({ number: rowNumber, cells });
        if (rows.length > limits.rows) throw new Unreadable('too_many_rows');
      }
    },
  });
  rows.sort((a, b) => a.number - b.number);
  if (rows.some((row, index) => row.number === rows[index - 1]?.number)) throw new Unreadable('damaged');
  const present = new Set(rows.map((row) => row.number));
  return {
    name: file.name,
    hidden: file.hidden,
    rows,
    hiddenRows: hiddenRows.filter((row) => present.has(row)),
    hiddenColumns: hiddenColumns.filter((c) => rows.some((row) => (row.cells[c] ?? null) !== null)),
    merged: fillMerges(rows, merges),
    encodingAssumed: false,
  };
}

/**
 * A name merged over five rows belongs to the five, so it is repeated.
 * A number is not: repeating it would count it five times.
 */
function fillMerges(rows: RawRow[], merges: readonly string[]): RawSheet['merged'] {
  const byNumber = new Map(rows.map((row) => [row.number, row]));
  const filled: { row: number; column: number }[] = [];
  const numbers: number[] = [];
  for (const ref of merges) {
    const [from, to] = ref.split(':').map((part) => position(part));
    if (!from || !to || to.row <= from.row) continue;
    const value = byNumber.get(from.row)?.cells[from.column] ?? null;
    if (value === null) continue;
    if (typeof value === 'object' && value.kind !== 'date') {
      if (value.kind === 'number') numbers.push(from.row);
      continue;
    }
    for (const row of rows) {
      if (row.number <= from.row || row.number > to.row) continue;
      if ((row.cells[from.column] ?? null) !== null) continue;
      while (row.cells.length <= from.column) row.cells.push(null);
      row.cells[from.column] = value;
      filled.push({ row: row.number, column: from.column });
    }
  }
  return { filled, numbers };
}

function resolve(target: string): string {
  const parts: string[] = target.startsWith('/') ? [] : ['xl'];
  for (const part of target.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

export function readXlsx(bytes: Uint8Array, limits: Limits): RawSheet[] {
  const zip = new Zip(bytes, limits);
  const workbook = zip.text('xl/workbook.xml');
  // Another office file, or a plain zip: it opened well, but there is no sheet to read.
  if (workbook === null) throw new Unreadable('not_a_spreadsheet');
  let date1904 = false;
  const list: { name: string; hidden: boolean; link: string }[] = [];
  readXml(workbook, {
    open: (name, attributes) => {
      if (name === 'workbookPr') date1904 = /^(1|true)$/.test(attribute(attributes, 'date1904') ?? '');
      else if (name === 'sheet') {
        const link = /(?:^|\s)[\w-]+:id=["']([^"']*)["']/.exec(attributes)?.[1] ?? '';
        list.push({ name: attribute(attributes, 'name') ?? '', hidden: (attribute(attributes, 'state') ?? 'visible') !== 'visible', link });
      }
    },
  });
  const targets = new Map<string, string>();
  readXml(zip.text('xl/_rels/workbook.xml.rels') ?? '', {
    open: (name, attributes) => {
      if (name === 'Relationship' && /\/worksheet$/.test(attribute(attributes, 'Type') ?? '')) {
        targets.set(attribute(attributes, 'Id') ?? '', resolve(attribute(attributes, 'Target') ?? ''));
      }
    },
  });
  const strings = readSharedStrings(zip.text('xl/sharedStrings.xml'));
  const styles = readStyles(zip.text('xl/styles.xml'));
  const sheets: RawSheet[] = [];
  let left = limits.rows;
  for (const { name, hidden, link } of list.slice(0, limits.sheets)) {
    const target = targets.get(link);
    if (!target) continue; // A sheet that is only a chart has no cells.
    const xml = zip.text(target);
    if (xml === null) throw new Unreadable('damaged');
    const sheet = readSheet({ name, hidden, xml }, strings, styles, date1904, { ...limits, rows: left });
    left -= sheet.rows.length;
    sheets.push(sheet);
  }
  if (sheets.length === 0) throw new Unreadable('damaged');
  return sheets;
}
