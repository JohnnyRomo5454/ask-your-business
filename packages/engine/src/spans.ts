import type { Plan } from '@ayb/contracts';
import { addMonths, addPeriods, endOf, parseIso, relativeRange, startOf, type Day, type DayRange, type Period, type WeekStart } from '@ayb/exact';

type Time = NonNullable<Plan['time']>;

export interface Spans {
  readonly now: DayRange;
  /** Until the reference day, when it falls inside and is not the last one. */
  readonly soFar: DayRange | null;
  readonly before: DayRange | null;
}

/** Moves a day to the same place of the period it is compared with. */
type Move = (day: Day) => Day;

const byDays = (days: number): Move => (day) => day - days;
const byMonths = (months: number): Move => (day) => addMonths(day, -months);

function moveOf(time: Time, now: DayRange, compare: NonNullable<Plan['compare']>): { move: Move; wholeMonths: boolean } {
  const { range } = time;
  const wholeMonths = startOf(now.from, 'month', 1) === now.from && endOf(now.to, 'month', 1) === now.to;
  const byWeeks = range.kind === 'relative' && range.unit === 'week';
  if (compare === 'year_before') {
    // 52 weeks and not a year, so that a Monday is compared with a Monday.
    return byWeeks ? { move: byDays(364), wholeMonths: false } : { move: byMonths(12), wholeMonths };
  }
  if (wholeMonths && !byWeeks) {
    let months = 1;
    while (addMonths(now.from, months) <= now.to) months++;
    return { move: byMonths(months), wholeMonths };
  }
  return { move: byDays(now.to - now.from + 1), wholeMonths: false };
}

export function spansOf(plan: Plan, today: Day, weekStart: WeekStart): Spans | null {
  const { time, compare } = plan;
  if (!time) return null;
  const now = time.range.kind === 'relative'
    ? relativeRange(time.range, today, weekStart)
    : { from: parseIso(time.range.from) as Day, to: parseIso(time.range.to) as Day };
  const soFar = now.from <= today && today < now.to ? { from: now.from, to: today } : null;
  if (!compare) return { now, soFar, before: null };
  const { move, wholeMonths } = moveOf(time, now, compare);
  const from = move(now.from);
  // The month before one of 30 days may have 31, and all of them count.
  const end = wholeMonths ? endOf(move(startOf(now.to, 'month', 1)), 'month', 1) : move(now.to);
  return { now, soFar, before: { from, to: soFar ? Math.min(move(today), end) : end } };
}

/** The starts of every period from one day to another. */
export function periodStarts(range: DayRange, period: Period, weekStart: WeekStart, most: number): Day[] | null {
  const starts: Day[] = [];
  for (let start = startOf(range.from, period, weekStart); start <= range.to; start = addPeriods(start, period, 1)) {
    if (starts.length >= most) return null;
    starts.push(start);
  }
  return starts;
}
