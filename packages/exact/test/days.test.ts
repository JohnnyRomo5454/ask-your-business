import { describe, expect, it } from 'vitest';
import { addMonths, addPeriods, dayFrom, endOf, parseIso, relativeRange, startOf, toIso, toYmd, weekday, type Day, type Period, type WeekStart } from '../src/index.ts';

const day = (iso: string): Day => {
  const value = parseIso(iso);
  if (value === null) throw new Error(iso);
  return value;
};
const span = (range: { from: Day; to: Day }): string => `${toIso(range.from)} ${toIso(range.to)}`;

describe('days', () => {
  it('agrees with the clock of JavaScript for four centuries', () => {
    for (let value = day('1850-01-01'); value < day('2250-01-01'); value++) {
      const date = new Date(value * 86_400_000);
      if (toIso(value) !== date.toISOString().slice(0, 10) || weekday(value) !== date.getUTCDay()) throw new Error(toIso(value));
      const { year, month, day: d } = toYmd(value);
      if (dayFrom(year, month, d) !== value) throw new Error(toIso(value));
    }
  });

  it('knows which days exist', () => {
    expect(parseIso('2024-02-29')).not.toBeNull();
    expect(parseIso('2026-02-29')).toBeNull();
    expect(parseIso('1900-02-29')).toBeNull();
    expect(parseIso('2000-02-29')).not.toBeNull();
    expect(parseIso('2026-04-31')).toBeNull();
    expect(parseIso('2026-13-01')).toBeNull();
    expect(parseIso('2026-1-1')).toBeNull();
    expect(dayFrom(2026, 1.5, 1)).toBeNull();
  });

  it('stays inside the month', () => {
    expect(toIso(addMonths(day('2026-03-31'), -1))).toBe('2026-02-28');
    expect(toIso(addMonths(day('2024-03-31'), -1))).toBe('2024-02-29');
    expect(toIso(addMonths(day('2024-02-29'), 12))).toBe('2025-02-28');
    expect(toIso(addMonths(day('2026-01-15'), -13))).toBe('2024-12-15');
  });

  it.each<[Period, WeekStart, string, string]>([
    ['week', 1, '2024-12-30', '2025-01-05'],
    ['week', 0, '2024-12-29', '2025-01-04'],
    ['week', 6, '2024-12-28', '2025-01-03'],
    ['month', 1, '2025-01-01', '2025-01-31'],
    ['quarter', 1, '2025-01-01', '2025-03-31'],
    ['year', 1, '2025-01-01', '2025-12-31'],
    ['day', 1, '2025-01-01', '2025-01-01'],
  ])('finds the %s (week from %s) of 1 January 2025', (period, weekStart, from, to) => {
    const value = day('2025-01-01');
    expect(toIso(startOf(value, period, weekStart))).toBe(from);
    expect(toIso(endOf(value, period, weekStart))).toBe(to);
  });

  it('sees last month from the 31st of March', () => {
    expect(span(relativeRange({ unit: 'month', from: -1, to: -1 }, day('2026-03-31'), 1))).toBe('2026-02-01 2026-02-28');
    expect(span(relativeRange({ unit: 'month', from: -2, to: 0 }, day('2026-03-31'), 1))).toBe('2026-01-01 2026-03-31');
  });

  it('sees other relative ranges', () => {
    expect(span(relativeRange({ unit: 'week', from: -1, to: -1 }, day('2026-01-01'), 1))).toBe('2025-12-22 2025-12-28');
    expect(span(relativeRange({ unit: 'quarter', from: -1, to: -1 }, day('2026-02-10'), 1))).toBe('2025-10-01 2025-12-31');
    expect(span(relativeRange({ unit: 'year', from: -1, to: -1 }, day('2024-02-29'), 1))).toBe('2023-01-01 2023-12-31');
    expect(span(relativeRange({ unit: 'day', from: -29, to: 0 }, day('2026-03-01'), 1))).toBe('2026-01-31 2026-03-01');
    expect(toIso(addPeriods(day('2025-11-01'), 'quarter', 1))).toBe('2026-02-01');
  });
});
