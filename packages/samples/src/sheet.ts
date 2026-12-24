import { dayFrom, parseIso, toYmd, type Day } from '@ayb/exact';
import type { Language } from '@ayb/contracts';

/** The same shape that `writer` understands. */
export type SampleCell = null | string | boolean | { readonly number: string; readonly format?: string };

export interface SampleSheet {
  readonly name: string;
  readonly rows: SampleCell[][];
}

export interface Sample {
  readonly fileName: string;
  readonly sheets: SampleSheet[];
}

export type SampleId = 'cafe' | 'builder' | 'shop';

export const day = (iso: string): Day => parseIso(iso) as Day;
/** The first and the last day of the three businesses: a year, and half of a month that is not over. */
export const FIRST = day('2025-12-01');
export const LAST = day('2026-12-13');

const EPOCH = dayFrom(1899, 12, 30) as Day;
export const dateCell = (value: Day | null, format = 'yyyy-mm-dd'): SampleCell => (value === null ? null : { number: String(value - EPOCH), format });
export const plainMoney = (cents: number): string => {
  const size = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}${Math.floor(size / 100)}.${String(size % 100).padStart(2, '0')}`;
};
export const moneyCell = (cents: number): SampleCell => ({ number: plainMoney(cents), format: '"$"#,##0.00' });
export const count = (value: number): SampleCell => ({ number: String(value) });

/** $1,234.50, as somebody types it. */
export const typedMoney = (cents: number): string => `$${plainMoney(cents).replace(/\B(?=(\d{3})+(?!\d)\.)/g, ',')}`;

const two = (value: number): string => String(value).padStart(2, '0');
/** 04/25/2026 in English, 25/04/2026 in Spanish. */
export function typedDate(value: Day, language: Language): string {
  const { year, month, day: d } = toYmd(value);
  return language === 'en' ? `${two(month)}/${two(d)}/${year}` : `${two(d)}/${two(month)}/${year}`;
}

export type Words = Readonly<Record<Language, string>>;
export const w = (en: string, es: string): Words => ({ en, es });

const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
};
export const monthOf = (value: Day): number => toYmd(value).year * 12 + toYmd(value).month;
export const monthName = (value: Day, language: Language): string => MONTHS[language][toYmd(value).month - 1] ?? '';
