import type { Language, Unit } from '@ayb/contracts';
import { decimalToString, exactScale, round, toYmd, type Day, type Fraction } from '@ayb/exact';

const SYMBOLS: Record<string, string> = { $: '$', USD: '$', CAD: 'CA$', EUR: '€', GBP: '£', MXN: 'MX$', BRL: 'R$', PEN: 'S/' };
/** Where Spanish writes 1.234,50. In the rest of the Americas, and with dollars, it is 1,234.50 as in English. */
const COMMA = new Set(['EUR', 'COP', 'ARS', 'CLP', 'BRL', 'UYU', 'PYG', 'CRC', 'BOB', 'VES']);

function group(plain: string, comma: boolean): string {
  const negative = plain.startsWith('-');
  const [whole = '0', rest] = (negative ? plain.slice(1) : plain).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, comma ? '.' : ',');
  return `${negative ? '−' : ''}${grouped}${rest ? `${comma ? ',' : '.'}${rest}` : ''}`;
}

/** A value as a person reads it. The only rounding of all is inside `round`. */
export function show(value: Fraction | null, unit: Unit, language: Language, options: { short?: boolean } = {}): string {
  if (!value) return '—';
  if (unit.kind === 'date') return sayDay(Number(value.n / value.d), language);
  if (unit.kind === 'count') return group(decimalToString(round(value, 0)), false);
  if (unit.kind === 'percent') {
    const plain = decimalToString(round({ n: value.n * 100n, d: value.d }, 1));
    return `${group(options.short ? plain.replace(/\.0$/, '') : plain, false)}%`;
  }
  const own = Math.min(unit.scale, 2);
  if (unit.kind === 'number') {
    const exact = exactScale(value, 2);
    // An average with endless decimals: 1.88 and 37.2 say enough.
    const large = value.n >= 10n * value.d || value.n <= -10n * value.d;
    return group(decimalToString(round(value, exact ?? (large ? 1 : 2))), false);
  }
  // Whole dollars stay whole, but an average of them has cents.
  const scale = options.short ? (exactScale(value, 2) ?? own) : own === 0 && exactScale(value, 0) === null ? 2 : own === 1 ? 2 : own;
  const comma = language === 'es' && unit.currency !== null && COMMA.has(unit.currency);
  const text = group(decimalToString(round(value, scale)), comma);
  const [sign, body] = text.startsWith('−') ? ['−', text.slice(1)] : ['', text];
  if (unit.currency === null) return text;
  const symbol = SYMBOLS[unit.currency];
  if (!symbol) return `${sign}${body} ${unit.currency}`;
  return symbol === '€' && language === 'es' ? `${sign}${body} €` : `${sign}${symbol}${body}`;
}

export const MONTHS: Record<Language, readonly string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
};
export const WEEKDAYS: Record<Language, readonly string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
};

export function sayDay(day: Day, language: Language, withYear = true): string {
  const { year, month, day: d } = toYmd(day);
  const name = MONTHS[language][month - 1] ?? '';
  if (language === 'en') return `${name} ${d}${withYear ? `, ${year}` : ''}`;
  return `${d} de ${name}${withYear ? ` de ${year}` : ''}`;
}

/** From one day to another, without repeating what is the same. */
export function saySpan(from: Day, to: Day, language: Language): string {
  const [a, b] = [toYmd(from), toYmd(to)];
  if (from === to) return sayDay(from, language);
  if (a.year !== b.year) return language === 'en' ? `${sayDay(from, language)} to ${sayDay(to, language)}` : `del ${sayDay(from, language)} al ${sayDay(to, language)}`;
  if (a.month !== b.month) return language === 'en' ? `${sayDay(from, language, false)} to ${sayDay(to, language)}` : `del ${sayDay(from, language, false)} al ${sayDay(to, language)}`;
  const name = MONTHS[language][a.month - 1] ?? '';
  return language === 'en' ? `${name} ${a.day} to ${b.day}, ${a.year}` : `del ${a.day} al ${b.day} de ${name} de ${a.year}`;
}
