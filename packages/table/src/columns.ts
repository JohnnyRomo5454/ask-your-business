import { parseDecimal, rescale, toIso } from '@ayb/exact';
import type { Column, IssueCode, Issue } from '@ayb/contracts';
import { CODES, splitCurrency } from './currency.ts';
import type { RawCell } from './raw.ts';
import { fromExcel, isPlaceholder, plainWords, readBoolean, readDate, readNumber, shift, type DateRead, type NumberRead } from './values.ts';

export type DateOrder = 'dmy' | 'mdy';
export type NumberStyle = 'dot' | 'comma';

export type Note = (code: IssueCode, detail: {
  readonly rows?: readonly number[];
  readonly found?: readonly string[];
  readonly action: Issue['action'];
  readonly became?: string;
  readonly options?: Issue['options'];
}) => void;

/** What a cell says, before looking at the rest of its column. */
export interface Reading {
  readonly raw: RawCell;
  /** As a person reads it. */
  readonly text: string;
  readonly number: NumberRead | null;
  readonly date: DateRead | null;
  readonly boolean: boolean | null;
  readonly placeholder: boolean;
}

export function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const ZERO_DASH = { dot: '0', comma: '0', percent: false };

/** Reads cells, remembering the texts already seen: in a real column most of them repeat. */
export function reader(): (raw: RawCell) => Reading | null {
  const known = new Map<string, Reading | null>();
  return (raw) => {
    if (raw === null) return null;
    if (typeof raw === 'string') {
      const seen = known.get(raw);
      if (seen !== undefined) return seen;
      const text = raw.trim();
      // "$ -" is how the accounting format of Excel writes zero.
      const zero = /^(?:[$€£]\s*-|-\s*[$€£])$/.test(text) ? { ...ZERO_DASH, currency: splitCurrency(text)?.currency ?? null } : null;
      const reading = text === '' ? null : {
        raw, text, number: zero ?? readNumber(text), date: readDate(text), boolean: readBoolean(text), placeholder: isPlaceholder(text),
      };
      known.set(raw, reading);
      return reading;
    }
    const base = { raw, number: null, date: null, boolean: null, placeholder: false };
    if (typeof raw === 'boolean') return { ...base, text: raw ? 'TRUE' : 'FALSE', boolean: raw };
    switch (raw.kind) {
      case 'number': {
        const plain = fromExcel(raw.text);
        return {
          ...base,
          text: raw.look === 'percent' ? `${shift(plain, 2)}%` : plain,
          number: { dot: plain, comma: plain, currency: raw.currency, percent: raw.look === 'percent' },
        };
      }
      case 'date': {
        const text = toIso(raw.day) + (raw.minutes === null ? '' : ` ${clock(raw.minutes)}`);
        return { ...base, text, date: { dmy: raw.day, mdy: raw.day, minutes: raw.minutes, shortYear: false } };
      }
      case 'error':
        return { ...base, text: raw.text };
      case 'pending_formula':
        return { ...base, text: '' };
    }
  };
}

const isWord = (reading: Reading): boolean => typeof reading.raw === 'string';
const isBroken = (reading: Reading): boolean => typeof reading.raw === 'object' && reading.raw !== null && (reading.raw.kind === 'error' || reading.raw.kind === 'pending_formula');

const CODE_NAME = /(?:^|\W)(?:ids?|code|codigo|cod|sku|ean|upc|barcode|phone|telefono|tel|movil|celular|cell|mobile|fax|zip|postal|postcode|cp|nit|ruc|rfc|dni|cedula|cuit|folio|serial|ref|reference|referencia|card|tarjeta)(?:\W|$)|[#°º]$|^(?:no|num|number|numero)\.?$/;
const PAPER_NAME = /^(?:invoice|order|factura|pedido|orden|ticket|job|check|receipt|recibo|obra)(?: (?:no|num|number|numero)\.?)?$|^(?:no|num|numero|number|n)\.? (?:de |of )?(?:invoice|order|factura|pedido|orden|ticket|recibo|receipt)$/;
const MONEY_NAME = /(?:^|\W)(?:amount|total|price|cost|paid|balance|revenue|sales|importe|monto|precio|costo|coste|pagado|saldo|valor|venta|ventas|ingreso|gasto|tax|iva|fee|subtotal|discount|descuento|tip|propina|refund)s?(?:\W|$)/;
const DATE_NAME = /(?:^|\W)(?:date|day|fecha|dia|vence|vencimiento|due)(?:\W|$)/;

/** Numbers that name something and are never added up: 00123, a phone, an invoice number. */
function namesThings(header: string, readings: readonly Reading[]): boolean {
  const written = readings.filter((reading) => !reading.placeholder && !isBroken(reading));
  const whole = written.filter((reading) => /^\d+$/.test(reading.text));
  if (written.some((reading) => isWord(reading) && /^0\d+$/.test(reading.text))) return true;
  const words = plainWords(header);
  if (!MONEY_NAME.test(words) && whole.filter((reading) => reading.text.length >= 12).length * 2 > written.length) return true;
  return (CODE_NAME.test(words) || PAPER_NAME.test(words)) && written.every((reading) => reading.number === null || (/^\d+(?:\.0+)?$/.test(reading.text) && reading.number.currency === null));
}

export type Kind = 'date' | 'number' | 'boolean' | 'text';

export function kindOf(header: string, readings: readonly (Reading | null)[]): Kind {
  const written = readings.filter((reading): reading is Reading => reading !== null && !reading.placeholder && !isBroken(reading));
  if (written.length === 0) return 'text';
  const words = plainWords(header);
  const enough = (count: number, named: boolean): boolean => count >= written.length * (named ? 0.5 : 0.6);
  // 20260403 is a date only when the column says so.
  if (enough(written.filter((reading) => reading.date !== null).length, DATE_NAME.test(words))) return 'date';
  if (enough(written.filter((reading) => reading.number !== null).length, MONEY_NAME.test(words))) return namesThings(header, written) ? 'text' : 'number';
  if (written.filter((reading) => reading.boolean !== null).length >= written.length * 0.9 && !loneLetter(written)) return 'boolean';
  return 'text';
}

/** A column where the only word is "Y" may be a size, a supplier or a grade: one letter means yes only next to its no. */
function loneLetter(readings: readonly Reading[]): boolean {
  return readings.every((reading) => reading.text.length === 1) && new Set(readings.map((reading) => reading.boolean)).size < 2;
}

/** How a column writes its decimals, when at least one cell leaves no doubt. */
export function styleEvidence(readings: readonly (Reading | null)[]): { dot: boolean; comma: boolean; unclear: number } {
  let [dot, comma, unclear] = [false, false, 0];
  for (const reading of readings) {
    if (!reading || !isWord(reading) || !reading.number) continue;
    if (reading.number.comma === null) dot = true;
    else if (reading.number.dot === null) comma = true;
    else if (reading.number.dot !== reading.number.comma) unclear++;
  }
  return { dot, comma, unclear };
}

interface Input {
  readonly header: string;
  readonly readings: readonly (Reading | null)[];
  /** Original row of each reading. */
  readonly rows: readonly number[];
  readonly kind: Kind;
  readonly dateOrder: DateOrder | null;
  readonly numberStyle: NumberStyle | null;
  /** The style that the rest of the file shows, when it shows only one. */
  readonly fileStyle: NumberStyle | null;
  readonly note: Note;
}

type Typed = Omit<Column, 'ref' | 'name' | 'position'>;

const EMPTY: Omit<Typed, 'cells' | 'type'> = { scale: 0, currency: null, currencies: null, times: null, unread: {} };

/** Collects rows and examples of the same problem. */
class Tally {
  readonly rows: number[] = [];
  readonly #found = new Set<string>();
  add(row: number, text: string): void {
    this.rows.push(row);
    if (this.#found.size < 5) this.#found.add(text.length > 80 ? `${text.slice(0, 79)}…` : text);
  }
  get found(): string[] {
    return [...this.#found];
  }
  report(note: Note, code: IssueCode, action: Issue['action'], became?: string): void {
    if (this.rows.length > 0) note(code, { rows: this.rows, found: this.found, action, ...(became === undefined ? {} : { became }) });
  }
}

export function typeColumn(input: Input): Typed {
  const { readings, rows, note } = input;
  const spaces = new Tally();
  const errors = new Tally();
  const formulas = new Tally();
  readings.forEach((reading, i) => {
    const row = rows[i] ?? 0;
    if (!reading || typeof reading.raw === 'boolean' || reading.raw === null) return;
    if (typeof reading.raw === 'string') {
      if (reading.raw !== reading.text) spaces.add(row, reading.raw);
    } else if (reading.raw.kind === 'error') errors.add(row, reading.raw.text);
    else if (reading.raw.kind === 'pending_formula') formulas.add(row, '');
  });
  spaces.report(note, 'spaces_removed', 'changed');
  errors.report(note, 'error_cell', 'left_out');
  formulas.report(note, 'formula_without_value', 'left_out');
  switch (input.kind) {
    case 'date': return typeDates(input);
    case 'number': return typeNumbers(input);
    case 'boolean': return typeBooleans(input);
    case 'text': return typeText(input);
  }
}

function typeText({ readings }: Input): Typed {
  const unread: Record<string, string> = {};
  const cells = readings.map((reading, i) => {
    if (reading && isBroken(reading)) {
      unread[i] = reading.text;
      return null;
    }
    return reading?.text ?? null;
  });
  return { ...EMPTY, type: 'text', cells, unread };
}

function typeBooleans({ readings, rows, note }: Input): Typed {
  const lost = new Tally();
  const unread: Record<string, string> = {};
  const cells = readings.map((reading, i) => {
    if (!reading) return null;
    if (reading.boolean === null) {
      unread[i] = reading.text;
      if (!isBroken(reading)) lost.add(rows[i] ?? 0, reading.text);
    }
    return reading.boolean;
  });
  lost.report(note, 'value_not_read', 'left_out');
  return { ...EMPTY, type: 'boolean', cells, unread };
}

function typeDates(input: Input): Typed {
  const { readings, rows, note } = input;
  let [dayFirst, monthFirst] = [0, 0];
  const unclear = new Tally();
  let example: DateRead | null = null;
  for (const [i, reading] of readings.entries()) {
    const date = reading?.date;
    if (!reading || !date || date.dmy === date.mdy) continue;
    if (date.mdy === null) dayFirst++;
    else if (date.dmy === null) monthFirst++;
    else {
      example ??= date;
      unclear.add(rows[i] ?? 0, reading.text);
    }
  }
  let order = input.dateOrder;
  if (unclear.rows.length > 0) {
    if (!order && dayFirst > 0 !== monthFirst > 0) {
      order = dayFirst > 0 ? 'dmy' : 'mdy';
      // Excel turns 3/4 into a real date with the order of the computer, and leaves 25/4 as text: then the real ones may be swapped.
      unclear.report(note, 'date_order_used', 'changed', order);
    } else if (!order) {
      note('date_order_unclear', {
        rows: unclear.rows, found: unclear.found, action: 'asked',
        options: [{ id: 'dmy', example: toIso(example?.dmy ?? 0) }, { id: 'mdy', example: toIso(example?.mdy ?? 0) }],
      });
      // Until somebody answers, the cells stay as they are written.
      return typeText(input);
    } else {
      unclear.report(note, 'date_order_used', 'changed', order);
    }
  }
  suspectSwapped(readings, rows, note);

  const unread: Record<string, string> = {};
  const lost = new Tally();
  const impossible = new Tally();
  const short = new Tally();
  const timed = new Tally();
  const times = readings.map((reading) => reading?.date?.minutes ?? null);
  const cells = readings.map((reading, i) => {
    if (!reading) return null;
    const row = rows[i] ?? 0;
    const { date } = reading;
    const day = date ? (order === 'mdy' ? (date.mdy ?? date.dmy) : (date.dmy ?? date.mdy)) : null;
    if (day === null) {
      unread[i] = reading.text;
      times[i] = null;
      if (!isBroken(reading)) (date ? impossible : lost).add(row, reading.text);
      return null;
    }
    if (date?.shortYear) short.add(row, reading.text);
    if (times[i] !== null) timed.add(row, reading.text);
    return day;
  });
  impossible.report(note, 'date_not_possible', 'left_out');
  lost.report(note, 'value_not_read', 'left_out');
  short.report(note, 'two_digit_year', 'changed');
  timed.report(note, 'time_of_day_kept', 'kept');
  return { ...EMPTY, type: 'date', cells, times: timed.rows.length > 0 ? times : null, unread };
}

/** Real dates that are always 12 or less, next to texts that are always more, are the trace of a file opened with the wrong order. */
function suspectSwapped(readings: readonly (Reading | null)[], rows: readonly number[], note: Note): void {
  const real = new Tally();
  let texts = 0;
  for (const [i, reading] of readings.entries()) {
    if (!reading?.date) continue;
    if (isWord(reading)) {
      if (reading.date.dmy !== null && reading.date.mdy !== null) return;
      texts++;
    } else {
      if (Number(reading.text.slice(8, 10)) > 12) return;
      real.add(rows[i] ?? 0, reading.text);
    }
  }
  if (texts >= 3 && real.rows.length >= 3) real.report(note, 'dates_maybe_swapped', 'kept');
}

function headerCurrency(header: string): string | null {
  const code = /[A-Z]{3}/g;
  for (const match of header.matchAll(code)) if (CODES.has(match[0])) return match[0];
  if (/US\$/.test(header)) return 'USD';
  if (header.includes('€')) return 'EUR';
  if (header.includes('£')) return 'GBP';
  return /\$/.test(header) ? '$' : null;
}

function typeNumbers(input: Input): Typed {
  const { readings, rows, note } = input;
  const evidence = styleEvidence(readings);
  let style = input.numberStyle;
  const unclear = new Tally();
  let example: NumberRead | null = null;
  if (evidence.unclear > 0) {
    let [small, large] = [false, false];
    for (const [i, reading] of readings.entries()) {
      if (!reading?.number || !isWord(reading)) continue;
      const { dot, comma } = reading.number;
      if (dot !== null && comma !== null && dot !== comma) {
        example ??= reading.number;
        unclear.add(rows[i] ?? 0, reading.text);
      } else if (/^-?\d+$/.test(dot ?? '')) {
        if ((dot ?? '').replace('-', '').length > 3) large = true;
        else small = true;
      }
    }
    // 950 next to 1,234: whoever writes thousands with a mark never writes 1234.
    const separator = /[.,]/.exec(unclear.found[0] ?? '')?.[0];
    const thousands = small && !large ? (separator === ',' ? 'dot' : 'comma') : null;
    if (!style) {
      if (evidence.dot !== evidence.comma) style = evidence.dot ? 'dot' : 'comma';
      else if (!evidence.dot) style = input.fileStyle ?? thousands;
    }
    if (!style) {
      note('number_style_unclear', {
        rows: unclear.rows, found: unclear.found, action: 'asked',
        options: [{ id: 'dot', example: example?.dot ?? '' }, { id: 'comma', example: example?.comma ?? '' }],
      });
      return typeText(input);
    }
  }

  const unread: Record<string, string> = {};
  const lost = new Tally();
  const styled = new Tally();
  const dashes = new Tally();
  const values = readings.map((reading, i) => {
    if (!reading) return null;
    const { number } = reading;
    const row = rows[i] ?? 0;
    const text = number ? (style === 'comma' ? (number.comma ?? number.dot) : (number.dot ?? number.comma)) : null;
    const value = text === null ? null : parseDecimal(text);
    if (!number || !value || value.scale > 28) {
      unread[i] = reading.text;
      if (!isBroken(reading)) lost.add(row, reading.text);
      return null;
    }
    if (!/\d/.test(reading.text)) dashes.add(row, reading.text);
    if (isWord(reading) && (number.dot === null || (number.comma !== null && number.dot !== number.comma))) styled.add(row, reading.text);
    return { value, number, row, text: reading.text };
  });

  // A percent needs its sign: 15 next to 15% may be 15 or 1500 %.
  const read = values.filter((entry) => entry !== null);
  const percent = read.filter((entry) => entry.number.percent).length * 2 > read.length;
  values.forEach((entry, i) => {
    if (!entry || entry.number.percent === percent) return;
    unread[i] = entry.text;
    lost.add(entry.row, entry.text);
    values[i] = null;
  });
  lost.report(note, 'value_not_read', 'left_out');
  dashes.report(note, 'dash_is_zero', 'changed', '0');
  styled.report(note, 'number_style_used', 'changed', style === 'comma' || evidence.comma ? 'comma' : 'dot');

  // 15 % written as text is 0.15. Excel already keeps it like that.
  const decimals = values.map((entry, i) => {
    if (!entry) return null;
    const { units, scale } = entry.value;
    return { units, scale: percent && typeof readings[i]?.raw === 'string' ? scale + 2 : scale };
  });
  const scale = decimals.reduce((most, decimal) => Math.max(most, decimal?.scale ?? 0), 0);
  const cells = decimals.map((decimal) => decimal && rescale(decimal, scale));
  const money = percent ? { currency: null, currencies: null } : currenciesOf(input, values.map((entry) => entry && { currency: entry.number.currency, row: entry.row, text: entry.text }));
  const type = percent ? 'percent' : money.currency !== null || money.currencies !== null ? 'money' : 'number';
  return { ...EMPTY, type, scale, cells, ...money, unread };
}

function currenciesOf({ header, note }: Input, cells: readonly ({ currency: string | null; row: number; text: string } | null)[]): Pick<Column, 'currency' | 'currencies'> {
  const seen = new Set(cells.flatMap((cell) => cell?.currency ?? []));
  if (seen.size === 2 && seen.has('$') && seen.has('USD')) seen.delete('$');
  if (seen.size === 0) return { currency: headerCurrency(header), currencies: null };
  const without = new Tally();
  if (seen.size === 1) {
    const [currency = '$'] = seen;
    for (const cell of cells) if (cell && cell.currency !== currency) without.add(cell.row, cell.text);
    without.report(note, 'currency_partly_missing', 'changed', currency);
    return { currency, currencies: null };
  }
  const mixed = new Tally();
  for (const cell of cells) if (cell?.currency) mixed.add(cell.row, cell.text);
  mixed.report(note, 'currencies_mixed', 'kept', [...seen].sort().join(', '));
  return { currency: null, currencies: cells.map((cell) => cell?.currency ?? null) };
}
