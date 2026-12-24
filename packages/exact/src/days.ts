/** A calendar day without time zone: how many days after 1970-01-01. */
export type Day = number;

export type Period = 'day' | 'week' | 'month' | 'quarter' | 'year';

/** 0 is Sunday, 1 is Monday. */
export type WeekStart = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Ymd {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

export interface DayRange {
  readonly from: Day;
  readonly to: Day;
}

export const MIN_YEAR = 1000;
export const MAX_YEAR = 9999;

export function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeap(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

// Counting from March puts the leap day at the end of the year (Howard Hinnant, "chrono-compatible date algorithms").
function count(year: number, month: number, day: number): Day {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  return era * 146097 + yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear - 719468;
}

/** The day, or null when it is not in the calendar (30 February). */
export function dayFrom(year: number, month: number, day: number): Day | null {
  if (![year, month, day].every(Number.isInteger)) return null;
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12 || day < 1) return null;
  return day > daysInMonth(year, month) ? null : count(year, month, day);
}

export function toYmd(value: Day): Ymd {
  const z = value + 719468;
  const era = Math.floor(z / 146097);
  const dayOfEra = z - era * 146097;
  const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365);
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shifted = Math.floor((5 * dayOfYear + 2) / 153);
  const month = shifted < 10 ? shifted + 3 : shifted - 9;
  return {
    year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0),
    month,
    day: dayOfYear - Math.floor((153 * shifted + 2) / 5) + 1,
  };
}

export function parseIso(text: string): Day | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return match ? dayFrom(Number(match[1]), Number(match[2]), Number(match[3])) : null;
}

export function toIso(value: Day): string {
  const { year, month, day } = toYmd(value);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 0 is Sunday. */
export function weekday(value: Day): WeekStart {
  return ((((value + 4) % 7) + 7) % 7) as WeekStart;
}

/** Moves by months and stays in the month: 31 March minus one is 28 or 29 February. */
export function addMonths(value: Day, months: number): Day {
  const { year, month, day } = toYmd(value);
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = index - y * 12 + 1;
  return count(y, m, Math.min(day, daysInMonth(y, m)));
}

export function startOf(value: Day, period: Period, weekStart: WeekStart): Day {
  if (period === 'day') return value;
  if (period === 'week') return value - ((weekday(value) - weekStart + 7) % 7);
  const { year, month } = toYmd(value);
  if (period === 'month') return count(year, month, 1);
  if (period === 'quarter') return count(year, month - ((month - 1) % 3), 1);
  return count(year, 1, 1);
}

/** Moves whole periods from the start of one. */
export function addPeriods(value: Day, period: Period, amount: number): Day {
  if (period === 'day') return value + amount;
  if (period === 'week') return value + 7 * amount;
  return addMonths(value, amount * (period === 'month' ? 1 : period === 'quarter' ? 3 : 12));
}

export function endOf(value: Day, period: Period, weekStart: WeekStart): Day {
  return addPeriods(startOf(value, period, weekStart), period, 1) - 1;
}

/** "Last month" is relative({ unit: 'month', from: -1, to: -1 }) seen from a reference day that is always given. */
export function relativeRange(range: { unit: Period; from: number; to: number }, today: Day, weekStart: WeekStart): DayRange {
  const start = startOf(today, range.unit, weekStart);
  return {
    from: addPeriods(start, range.unit, range.from),
    to: addPeriods(start, range.unit, range.to + 1) - 1,
  };
}
