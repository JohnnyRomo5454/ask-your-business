import { dayFrom, type Day } from '@ayb/exact';
import { splitCurrency } from './currency.ts';

/**
 * A number as written, read both ways: with "." for the decimals and with ",".
 * One of them is null when it is impossible, and when both give different values the text is ambiguous.
 */
export interface NumberRead {
  readonly dot: string | null;
  readonly comma: string | null;
  readonly currency: string | null;
  readonly percent: boolean;
}

const shapeOf = (group: string, point: string): RegExp =>
  new RegExp(`^(?:(\\d{1,3}(?:([ '’\\u00a0\\u202f]|${group})\\d{3})(?:\\2\\d{3})*)|(\\d*))(?:${point}(\\d*))?$`);
const SHAPES = { '.': shapeOf(',', '\\.'), ',': shapeOf('\\.', ',') };

function digits(body: string, decimal: '.' | ','): string | null {
  const match = SHAPES[decimal].exec(body);
  if (!match) return null;
  const whole = (match[1] ?? match[3] ?? '').replace(/\D/g, '');
  const rest = match[4] ?? '';
  if (whole === '' && rest === '') return null;
  // 0,500 is half, never five hundred.
  if (match[1] && whole.startsWith('0')) return null;
  return `${whole || '0'}${rest ? `.${rest}` : ''}`;
}



export function readNumber(text: string): NumberRead | null {
  if (text.length > 60 || !/\d/.test(text)) return null;
  let body = text.trim().replace(/[−–]/g, '-');
  let negative = false;
  const wrapped = /^\((.+)\)$/.exec(body);
  if (wrapped) {
    body = wrapped[1] ?? '';
    negative = true;
  }
  const sign = (): void => {
    const before = /^([+-])\s*(?=[\d.,$€£¥A-Za-z(])/.exec(body);
    const after = !before && /[\d.,\s$€£¥A-Za-z%]-$/.test(body);
    if (!before && !after) return;
    if (before?.[1] === '-' || after) negative = !negative;
    body = before ? body.slice(before[0].length) : body.slice(0, -1).trim();
  };
  sign();
  const split = splitCurrency(body);
  if (!split) return null;
  body = split.rest;
  if (split.currency) {
    const inner = /^\((.+)\)$/.exec(body);
    if (inner) {
      body = inner[1] ?? '';
      negative = true;
    }
    sign();
  }
  let percent = false;
  if (body.endsWith('%')) {
    percent = true;
    body = body.slice(0, -1).trim();
  }
  if (percent && split.currency) return null;
  const power = /^(\d(?:[.,]\d+)?)[eE]([+-]?\d{1,2})$/.exec(body);
  if (power) {
    const value = shift((power[1] ?? '').replace(',', '.'), Number(power[2]));
    const signed = negative ? `-${value}` : value;
    return { dot: signed, comma: signed, currency: split.currency, percent };
  }
  if (!/^[\d.,'’ \u00a0\u202f]+$/.test(body)) return null;
  const finish = (value: string | null): string | null => (value !== null && negative && /[1-9]/.test(value) ? `-${value}` : value);
  const dot = finish(digits(body, '.'));
  const comma = finish(digits(body, ','));
  return dot === null && comma === null ? null : { dot, comma, currency: split.currency, percent };
}

/** Moves the decimal point of a plain decimal. */
export function shift(text: string, places: number): string {
  const negative = text.startsWith('-');
  const [whole = '0', rest = ''] = (negative ? text.slice(1) : text).split('.');
  const all = whole + rest;
  const point = whole.length + places;
  const padded = point <= 0 ? '0'.repeat(1 - point) + all : all.padEnd(point, '0');
  const at = point <= 0 ? 1 : point;
  const left = padded.slice(0, at).replace(/^0+(?=\d)/, '');
  const right = padded.slice(at);
  return `${negative ? '-' : ''}${left}${right ? `.${right}` : ''}`;
}

/** The number that Excel shows: the file keeps a floating point, and Excel only trusts 15 digits of it. */
export function fromExcel(text: string): string {
  if (/^-?\d+$/.test(text)) return text.replace(/^(-?)0+(?=\d)/, '$1').replace(/^-0$/, '0');
  const value = Number(text);
  if (value === 0) return '0';
  const [mantissa = '0', exponent = '0'] = value.toExponential(14).split('e');
  const plain = shift(mantissa, Number(exponent));
  return plain.includes('.') ? plain.replace(/\.?0+$/, '') : plain;
}

export interface DateRead {
  /** Day first. Null when there is no such day. */
  readonly dmy: Day | null;
  /** Month first. */
  readonly mdy: Day | null;
  readonly minutes: number | null;
  readonly shortYear: boolean;
}

const MONTHS = new Map<string, number>();
[
  ['january', 'jan', 'enero', 'ene'], ['february', 'feb', 'febrero'], ['march', 'mar', 'marzo'], ['april', 'apr', 'abril', 'abr'], ['may', 'mayo'],
  ['june', 'jun', 'junio'], ['july', 'jul', 'julio'], ['august', 'aug', 'agosto', 'ago'], ['september', 'sep', 'sept', 'septiembre', 'setiembre', 'set'],
  ['october', 'oct', 'octubre'], ['november', 'nov', 'noviembre'], ['december', 'dec', 'diciembre', 'dic'],
].forEach((names, index) => names.forEach((name) => MONTHS.set(name, index + 1)));

const TIME = /[\sT,]+(\d{1,2}):(\d{2})(?::\d{2}(?:[.,]\d+)?)?\s*(?:([ap])\.?\s?m\.?)?\s*(?:Z|[+-]\d{2}:?\d{2})?$/i;
const WEEKDAY = /^(?:mon|tue|wed|thu|fri|sat|sun|lun|mar|mi[eé]|jue|vie|s[aá]b|dom)[a-zé]*\.?,?\s+(?=\d|[a-z]{3})/i;

function fullYear(text: string): number {
  const year = Number(text);
  return text.length > 2 ? year : year < 50 ? 2000 + year : 1900 + year;
}

/** Null when the text does not look like a date at all. */
export function readDate(text: string): DateRead | null {
  if (text.length > 60 || text.length < 6 || !/\d/.test(text)) return null;
  let body = text.trim();
  let minutes: number | null = null;
  const time = TIME.exec(body);
  if (time) {
    let hour = Number(time[1]);
    const half = time[3]?.toLowerCase();
    if (half) {
      if (hour < 1 || hour > 12) return null;
      hour = (hour % 12) + (half === 'p' ? 12 : 0);
    }
    if (hour > 23 || Number(time[2]) > 59) return null;
    minutes = hour * 60 + Number(time[2]);
    body = body.slice(0, time.index);
  }
  const sure = (day: Day | null, shortYear = false): DateRead => ({ dmy: day, mdy: day, minutes, shortYear });

  const iso = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/.exec(body);
  if (iso) return sure(dayFrom(Number(iso[1]), Number(iso[3]), Number(iso[4])));
  const plain = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})$/.exec(body);
  if (plain) {
    const [a, b, year] = [Number(plain[1]), Number(plain[3]), fullYear(plain[4] ?? '')];
    return { dmy: dayFrom(year, b, a), mdy: dayFrom(year, a, b), minutes, shortYear: plain[4]?.length === 2 };
  }
  // "mar" is March and also "martes": first as a month, and then as the name of a day.
  const words = body.toLowerCase();
  return readWords(words, sure) ?? readWords(words.replace(WEEKDAY, ''), sure);
}

function readWords(words: string, sure: (day: Day | null, shortYear?: boolean) => DateRead): DateRead | null {
  const dayFirst = /^(\d{1,2})(?:st|nd|rd|th|º|°)?[\s\-/.]+(?:de\s+)?([a-z]{3,10})\.?[\s\-/.,]+(?:del?\s+)?(\d{4}|\d{2})$/.exec(words);
  const monthFirst = /^([a-z]{3,10})\.?[\s\-/.]+(\d{1,2})(?:st|nd|rd|th)?[\s\-/.,]+(?:del?\s+)?(\d{4}|\d{2})$/.exec(words);
  const month = MONTHS.get(dayFirst?.[2] ?? monthFirst?.[1] ?? '');
  if (!month) return null;
  const [day, year] = dayFirst ? [dayFirst[1], dayFirst[3]] : [monthFirst?.[2], monthFirst?.[3]];
  return sure(dayFrom(fullYear(year ?? ''), month, Number(day)), year?.length === 2);
}

const YES = new Set(['yes', 'y', 'true', 'si', 'sí', 's', 'verdadero']);
const NO = new Set(['no', 'n', 'false', 'falso']);
export function readBoolean(text: string): boolean | null {
  const word = text.toLowerCase();
  return YES.has(word) ? true : NO.has(word) ? false : null;
}

/** What people write when there is nothing to write. */
export function isPlaceholder(text: string): boolean {
  return /^(?:[-–—.]+|\?+|n\/?[ad]|n\.[ad]\.?|nan|null|nil|none|ninguno|pending|pendiente|tbd|tba|por definir|sin datos?|s\/[dn]|x{3,})$/i.test(text);
}

/** A name without accents, case or symbols, with the words of "OrderID" apart. */
export function plainWords(text: string): string {
  return text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}#%$€£°º.]+/gu, ' ')
    .trim();
}
