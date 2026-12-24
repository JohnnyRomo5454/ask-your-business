import type { TimeRange } from '@ayb/contracts';
import { addMonths, addPeriods, dayFrom, endOf, parseIso, relativeRange, startOf, toIso, toYmd, weekday, type Day, type DayRange, type Period, type WeekStart } from '@ayb/exact';
import type { Concept } from './lexicon.ts';
import type { Line } from './line.ts';

const UNITS: Partial<Record<Concept, Period>> = { unit_day: 'day', unit_week: 'week', unit_month: 'month', unit_quarter: 'quarter', unit_year: 'year' };
const WEEK_START: WeekStart = 1;

/** A moment of the question, and every way to read it when there is more than one. */
export interface Moment {
  readonly readings: readonly TimeRange[];
  /** Place of its first piece. */
  readonly at: number;
}
export interface Times {
  readonly moments: readonly Moment[];
  /** "on Saturdays", "los fines de semana": the same days of every week. */
  readonly days: Days | null;
  /** "on Friday" without more: every one of them, or the last one. */
  readonly either: { readonly days: readonly number[]; readonly last: TimeRange } | null;
  /** Two groups of days in one question. */
  readonly mixed?: true;
  /** "in the morning", in whole hours. */
  readonly hours: { readonly min: number | null; readonly max: number | null } | null;
  /** Understood, and the plan has no way to say it. */
  readonly loose: 'part_of_day' | 'tomorrow' | null;
}

export interface Days {
  readonly days: readonly number[];
  readonly not: boolean;
  /** "Saturdays or Sundays": they are wanted one by one. */
  readonly apart: boolean;
}
const HOURS = { morning: { min: null, max: 11 }, afternoon: { min: 12, max: 17 }, night: { min: 18, max: null } } as const;

export function daysOf(range: TimeRange, today: Day): DayRange {
  if (range.kind === 'relative') return relativeRange(range, today, WEEK_START);
  return { from: parseIso(range.from) ?? 0, to: parseIso(range.to) ?? 0 };
}

const absolute = (from: Day, to: Day): TimeRange => ({ kind: 'absolute', from: toIso(from), to: toIso(to) });
const relative = (unit: Period, from: number, to: number): TimeRange => ({ kind: 'relative', unit, from, to });
const whole = (day: Day, period: Period): TimeRange => absolute(startOf(day, period, WEEK_START), endOf(day, period, WEEK_START));

/** "in May" is the month. "sales of May" can also be something called May. */
export const saysMonth = (before: string | undefined): boolean => /^(?:in|en|since|desde|until|hasta|during|durante|last|this|between|entre|to|a|and|y)$/i.test(before ?? '');

/** Finds the times of a question and marks their pieces as read. `known` is where the data starts and ends. */
export class TimeReader {
  readonly #line: Line;
  readonly #today: Day;
  readonly #known: DayRange;

  constructor(line: Line, today: Day, known: DayRange | null) {
    this.#line = line;
    this.#today = today;
    this.#known = known ?? { from: today, to: today };
  }

  read(): Times {
    const moments: Moment[] = [];
    let loose: Times['loose'] = null;
    let hours: Times['hours'] = null;
    for (let i = 0; i < this.#line.items.length; i++) {
      const found = this.#range(i) ?? this.#moment(i);
      if (found) {
        this.#line.use(...found.used);
        if (found.readings.length > 0) moments.push({ readings: found.readings, at: i });
        continue;
      }
      const part = (['morning', 'afternoon', 'night'] as const).find((one) => this.#line.is(i, one));
      if (part && !hours) {
        hours = HOURS[part];
        // "this morning" is the one of today.
        const today = /^est[ae] /i.test(this.#line.items[i]?.text ?? '') || this.#line.is(i - 1, 'this');
        if (today) moments.push({ readings: [relative('day', 0, 0)], at: i });
        this.#line.use(i, ...(this.#line.is(i - 1, 'this') ? [i - 1] : []));
      } else if (part || this.#line.is(i, 'noon')) loose = 'part_of_day';
      else if (this.#line.is(i, 'tomorrow') && !this.#spokenHour(i)) loose = 'tomorrow';
    }
    return { moments, hours, loose, ...this.#week(moments) };
  }

  /** "8 de la mañana" is an hour, and not tomorrow. */
  #spokenHour(i: number): boolean {
    return this.#line.items[i - 3]?.kind === 'number' && /^de$/i.test(this.#line.items[i - 2]?.text ?? '');
  }

  /** The days of the week that are left once the dates are read. */
  #week(moments: Moment[]): Pick<Times, 'days' | 'either' | 'mixed'> {
    const line = this.#line;
    const named = line.items.flatMap((item, i) => (line.at(i) && (item.kind === 'weekday' || line.is(i, 'weekend', 'workdays')) ? [i] : []));
    const [first] = named;
    if (first === undefined) return { days: null, either: null };
    // "The week against the weekend" are two sums, and all the days together would be a third one.
    if (named.length > 1 && named.some((i) => line.is(i, 'weekend', 'workdays'))) return { days: null, either: null, mixed: true };
    const last = named.at(-1) ?? first;
    const of = (i: number): readonly number[] => {
      const item = line.items[i];
      return item?.kind === 'weekday' ? [item.day] : line.is(i, 'weekend') ? [6, 0] : [1, 2, 3, 4, 5];
    };
    let days = [...new Set(named.flatMap(of))];
    const between = line.items.slice(first + 1, last);
    // "from Monday to Friday", "de lunes a viernes".
    const [from = 0, to = 0] = days;
    const range = named.length === 2 && days.length === 2 && between.length === 1 && /^(?:to|through|a|al|hasta)$/i.test(between[0]?.text ?? '');
    if (range) days = Array.from({ length: ((to - from + 7) % 7) + 1 }, (_, i) => (from + i) % 7);
    const before = [first - 1, first - 2].find((i) => line.is(i, 'except'));
    const apart = !range && named.length > 1 && line.items.some((_, i) => i > first && i < last && line.is(i, 'or_and', 'compared')) && !/^(?:ni|nor)$/i.test(between.find((item) => item.kind !== 'silent')?.text ?? '');
    const text = (line.items[first]?.text ?? '').toLowerCase();
    const word = (line.items[first - 1]?.text ?? '').toLowerCase();
    const weekend = line.is(first, 'weekend');
    const one = named.length === 1 && !before && !line.is(first, 'workdays') && !line.is(first - 1, 'each');
    const every = weekend ? /^(?:weekends|fines de semana)$/.test(text) : /^(?:los|un|a)$/.test(word) || /(?:[a-z]days|sabados|domingos)$/.test(text);
    // "Weekend sales last month" are all the ones of that month.
    const inside = moments.length > 0 && !/^(?:el|on|this|este|last)$/.test(word) && !line.is(first + 1, 'last');
    if (one && !every && !inside) {
      const day = days[0] ?? 0;
      const back = (weekday(this.#today) - day + 7) % 7 || 7;
      const monday = startOf(this.#today, 'week', WEEK_START);
      const now = line.is(first - 1, 'this');
      const saturday = monday + (now ? 5 : -2);
      const range = weekend ? absolute(saturday, saturday + 1) : absolute(this.#today - back, this.#today - back);
      const said = now || line.is(first - 1, 'last') || line.is(first + 1, 'last');
      const past = /^(?:el|on)$/.test(word) && !weekend && !line.has('most', 'least', 'which', 'average', 'best_seller', 'busiest');
      const used = [first, ...(now || line.is(first - 1, 'last') ? [first - 1] : line.is(first + 1, 'last') ? [first + 1] : [])];
      line.use(...used);
      if (said || past) {
        moments.push({ readings: [range], at: first });
        return { days: null, either: null };
      }
      return { days: null, either: { days, last: range } };
    }
    line.use(...named, ...(before === undefined ? [] : [before]), ...line.items.flatMap((_, i) => (i > first && i < last && line.is(i, 'also', 'or_and', 'compared', 'each', 'until') ? [i] : [])), ...(line.is(first - 1, 'each') ? [first - 1] : []));
    return { days: { days: days.sort((a, b) => a - b), not: before !== undefined, apart: apart && before === undefined }, either: null };
  }

  /** "del 1 al 15 de marzo": the first day borrows the month of the second one. */
  #sharedMonth(i: number): Found | null {
    const day = this.#dayNumber(i);
    const other = this.#moment(this.#line.next(i + 1));
    const [end] = other?.readings ?? [];
    if (day === null || end?.kind !== 'absolute' || end.from !== end.to) return null;
    const from = `${end.from.slice(0, 8)}${String(day).padStart(2, '0')}`;
    return parseIso(from) === null || from > end.to ? null : { readings: [{ kind: 'absolute', from, to: from }], used: [i] };
  }

  /** "from March to May", "since March", "before June". */
  #range(i: number): Found | null {
    const line = this.#line;
    const ends = (first: number): { a: Found; b: Found; used: number[] } | null => {
      const a = this.#moment(first) ?? this.#sharedMonth(first);
      if (!a) return null;
      const link = Math.max(...a.used) + 1;
      const joined = line.is(link, 'until', 'also') || line.at(link)?.kind === 'silent' ? link : null;
      if (joined === null || !/^(?:to|until|till|through|and|y|a|al|hasta|up to)$/.test(line.items[joined]?.text.toLowerCase() ?? '')) return null;
      const b = this.#moment(line.next(joined));
      return b ? { a, b, used: [...a.used, joined, ...b.used] } : null;
    };
    const both = line.is(i, 'between', 'since') ? ends(line.next(i)) : /^(?:de|del)$/i.test(line.items[i]?.text ?? '') ? ends(i + 1) : null;
    if (both) {
      const used = [i, ...both.used];
      // The latest end, and the latest start that comes before it: from November to February crosses the year.
      const to = Math.max(...both.b.readings.map((reading) => daysOf(reading, this.#today).to));
      const starts = both.a.readings.flatMap((reading) => [0, 12].map((back) => addMonths(daysOf(reading, this.#today).from, -back)));
      const from = Math.max(...starts.filter((start) => start <= to));
      return { readings: Number.isFinite(from) ? [absolute(from, to)] : [], used };
    }
    if (line.is(i, 'since', 'after', 'until')) {
      const one = this.#moment(line.next(i));
      if (!one || one.readings.length === 0) return null;
      const used = [i, ...one.used];
      const readings = one.readings.map((reading) => {
        const days = daysOf(reading, this.#today);
        const end = Math.max(this.#today, this.#known.to);
        if (line.is(i, 'since')) return days.from <= end ? absolute(days.from, end) : reading;
        if (line.is(i, 'after')) return days.to + 1 <= end ? absolute(days.to + 1, end) : reading;
        // "before June" leaves June out, and "until June" does not.
        const last = /^(?:before|antes)/.test(line.items[i]?.text.toLowerCase() ?? '') ? days.from - 1 : days.to;
        return this.#known.from <= last ? absolute(this.#known.from, last) : reading;
      });
      return { readings, used };
    }
    return null;
  }

  #moment(i: number): Found | null {
    const line = this.#line;
    const item = line.at(i);
    if (!item) return null;
    const one = (reading: TimeRange, ...used: number[]): Found => ({ readings: [reading], used });
    if (line.is(i, 'today')) return one(relative('day', 0, 0), i);
    if (line.is(i, 'yesterday')) return one(relative('day', -1, -1), i);
    if (line.is(i, 'before_yesterday')) return one(relative('day', -2, -2), i);
    if (line.is(i, 'so_far')) {
      // "so far this month", "year to date", "en lo que va del año".
      const next = line.next(i);
      const unit = this.#unit(next) ?? (/^(?:month|mtd)/.test(item.text) ? 'month' : /^(?:year|ytd)/.test(item.text) ? 'year' : null);
      if (this.#unit(next) && unit) return one(relative(unit, 0, 0), i, next);
      return /^(?:month|mtd|year|ytd)/.test(item.text) && unit ? one(relative(unit, 0, 0), i) : { readings: [], used: [i] };
    }

    const place = this.#calendar(i);
    if (place) return place;
    if (line.is(i, 'black_friday', 'cyber_monday')) {
      // The day after the fourth Thursday of November, and the Monday that follows.
      const year = this.#yearAfter(i);
      const make = (one: number): TimeRange => {
        const start = dayFrom(one, 11, 1) ?? 0;
        const day = start + ((4 - weekday(start) + 7) % 7) + 22 + (line.is(i, 'cyber_monday') ? 3 : 0);
        return absolute(day, day);
      };
      return found(year ? [make(year.year)] : this.#recent(make), [i, ...(year?.used ?? [])]);
    }

    const n = this.#count(i);
    const last = (at: number): boolean => line.is(at, 'last');
    if (last(i) || line.is(i, 'this') || line.is(i, 'next') || line.is(i, 'hace')) {
      const after = line.next(i, 1);
      const many = this.#count(after);
      const unit = this.#unit(many === null ? after : line.next(after, 1));
      const used = many === null ? [i, after] : [i, after, line.next(after, 1)];
      if (unit) {
        if (line.is(i, 'hace')) return many === null ? null : one(relative(unit, -many, -many), ...used);
        if (last(i)) return one(many === null ? relative(unit, -1, -1) : relative(unit, 1 - many, 0), ...used);
        if (line.is(i, 'next')) return one(many === null ? relative(unit, 1, 1) : relative(unit, 1, many), ...used);
        // "esta semana pasada" is the last one.
        const tail = used.at(-1) ?? i;
        if (many === null) return last(tail + 1) ? one(relative(unit, -1, -1), ...used, tail + 1) : one(relative(unit, 0, 0), ...used);
      }
      const named = line.at(after);
      if (named?.kind === 'weekday' && !line.is(i, 'hace')) return one(this.#weekday(named.day, line.is(i, 'next')), i, after);
      if (named?.kind === 'month') return this.#calendar(after, last(i)) && { ...(this.#calendar(after, last(i)) as Found), used: [i, ...(this.#calendar(after, last(i)) as Found).used] };
      return null;
    }
    // "3 weeks ago", "el mes pasado", "la semana que viene", "los 3 meses anteriores"
    const unitAt = n === null ? i : line.next(i, 1);
    const unit = this.#unit(unitAt);
    if (unit) {
      const tail = unitAt + 1;
      // "the week of November 9", "la semana del 9 de noviembre".
      const named = n === null && /^(?:del?|of)$/i.test(line.items[tail]?.text ?? '') ? this.#calendar(line.next(unitAt, 2)) : null;
      const inside = named?.readings.map((reading) => daysOf(reading, this.#today)).filter((days) => days.from === days.to) ?? [];
      if (named && unit !== 'day' && inside.length > 0) return { readings: inside.map((days) => whole(days.from, unit)), used: [i, ...named.used] };
      // In "by week last month", the "last" belongs to the month.
      const free = !this.#unit(tail + 1) && line.at(tail + 1)?.kind !== 'number' && line.at(tail + 1)?.kind !== 'month';
      if (n !== null && line.is(tail, 'ago')) return one(relative(unit, -n, -n), i, unitAt, tail);
      if (free && last(tail)) return one(n === null ? relative(unit, -1, -1) : relative(unit, 1 - n, 0), i, unitAt, tail);
      if (free && n === null && line.is(tail, 'this')) return one(relative(unit, 0, 0), i, tail);
      if (free && n === null && line.is(tail, 'next')) return one(relative(unit, 1, 1), i, tail);
      // "sales of the month", "las ventas del año": the one that is running. "The day of the month" is another thing.
      const of = line.items[i - 1]?.text.toLowerCase() === 'del' ? i - 1 : /^(?:de la|of the)$/i.test(`${line.items[i - 2]?.text} ${line.items[i - 1]?.text}`) ? i - 2 : null;
      const measured = of !== null && line.items.slice(0, of).some((_, at) => line.is(at, 'sales', 'spend', 'orders', 'invoices', 'payments', 'tickets', 'profit', 'units', 'product', 'customer', 'category', 'busiest', 'best_seller'));
      const other = of !== null && (this.#unit(of - 1) !== null || line.is(of - 1, 'unit_half', 'weekday', 'hour', 'first', 'last'));
      if (measured && !other && n === null) return one(relative(unit, 0, 0), i);
    }
    if (item.kind === 'weekday' && last(i + 1)) return one(this.#weekday(item.day, false), i, i + 1);
    return null;
  }

  /** Something with a place in the calendar: a day, a month, a quarter, a year. */
  #calendar(i: number, lastYear = false): Found | null {
    const line = this.#line;
    const item = line.at(i);
    if (!item) return null;
    if (item.kind === 'iso') {
      const day = parseIso(item.day);
      return day === null ? null : { readings: [absolute(day, day)], used: [i] };
    }
    if (item.kind === 'slashed') {
      const read = (month: number, day: number): Day | null => (item.year === null ? this.#nearest((year) => dayFrom(year, month, day)) : dayFrom(item.year, month, day));
      const days = [...new Set([read(item.first, item.second), read(item.second, item.first)])].filter((day) => day !== null);
      return days.length > 0 ? { readings: days.map((day) => absolute(day, day)), used: [i] } : null;
    }
    // "5 de marzo", "March 5", "marzo", "March 2026", "marzo del año pasado"
    const before = item.kind === 'number' ? this.#dayNumber(i) : null;
    const monthAt = before === null ? i : line.next(i, 2);
    const month = line.at(monthAt) ?? null;
    const named = month?.kind === 'month' ? month.month : (month?.kind === 'value' || month?.kind === 'column') && month.also?.kind === 'month' ? month.also.month : null;
    if (named !== null) {
      const used = before === null ? [i] : [i, monthAt];
      const day = before ?? this.#dayNumber(monthAt + 1);
      if (before === null && day !== null) used.push(monthAt + 1);
      const year = this.#yearAfter(monthAt + (used.includes(monthAt + 1) ? 1 : 0));
      // A month that is also a name of the file is only a month when the sentence says so.
      if (month?.kind === 'value' && day === null && !year && !lastYear && !saysMonth(line.items[i - 1]?.text)) return null;
      if (year) used.push(...year.used);
      const make = (one: number): TimeRange | null => {
        const start = dayFrom(one, named, day ?? 1);
        return start === null ? null : day === null ? whole(start, 'month') : absolute(start, start);
      };
      if (year) return found([make(year.year)], used);
      if (lastYear) return found([make(toYmd(this.#today).year - 1)], used);
      return found(this.#recent((one) => make(one)), used);
    }
    const quarter = this.#quarter(i);
    if (quarter) {
      const year = this.#yearAfter(Math.max(...quarter.used));
      const used = [...quarter.used, ...(year?.used ?? [])];
      const make = (one: number): TimeRange => {
        const start = dayFrom(one, quarter.months * (quarter.index - 1) + 1, 1) ?? 0;
        return absolute(start, addMonths(start, quarter.months) - 1);
      };
      return found(year ? [make(year.year)] : this.#recent(make), used);
    }
    const year = this.#year(i);
    return year === null ? null : { readings: [whole(dayFrom(year, 1, 1) ?? 0, 'year')], used: [i] };
  }

  /** Without a year, every one inside the data that is not in the future; and if there is none, the nearest. */
  #recent(make: (year: number) => TimeRange | null): (TimeRange | null)[] {
    const [first, last] = [toYmd(this.#known.from).year, toYmd(Math.min(this.#known.to, this.#today)).year];
    const inside: TimeRange[] = [];
    for (let year = last; year >= first; year--) {
      const range = make(year);
      if (!range) continue;
      const days = daysOf(range, this.#today);
      if (days.from <= Math.min(this.#known.to, this.#today) && days.to >= this.#known.from) inside.push(range);
    }
    if (inside.length > 0) return inside.slice(0, 3);
    const now = toYmd(this.#today).year;
    const [thisYear, yearBefore] = [make(now), make(now - 1)];
    return [thisYear && daysOf(thisYear, this.#today).from <= this.#today ? thisYear : yearBefore];
  }

  #nearest(make: (year: number) => Day | null): Day | null {
    const year = toYmd(this.#today).year;
    const day = make(year);
    return day !== null && day <= this.#today ? day : make(year - 1);
  }

  #weekday(day: number, next: boolean): TimeRange {
    const back = (weekday(this.#today) - day + 7) % 7 || 7;
    const when = next ? addPeriods(this.#today, 'day', 7 - (back % 7)) : this.#today - back;
    return absolute(when, when);
  }

  #unit(i: number): Period | null {
    const item = this.#line.at(i);
    return item?.kind === 'concept' ? (UNITS[item.id] ?? null) : null;
  }

  /** A small whole number, in digits or in words. */
  #count(i: number): number | null {
    const item = this.#line.at(i);
    return item?.kind === 'number' && /^\d{1,3}$/.test(item.digits) && item.digits !== '0' ? Number(item.digits) : null;
  }

  #dayNumber(i: number): number | null {
    const item = this.#line.at(i);
    const match = item?.kind === 'number' ? /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(item.digits) : null;
    const day = match ? Number(match[1]) : this.#line.is(i, 'first') ? 1 : 0;
    return day >= 1 && day <= 31 ? day : null;
  }

  #year(i: number): number | null {
    const item = this.#line.at(i);
    return item?.kind === 'number' && /^(?:19|20)\d{2}$/.test(item.digits) ? Number(item.digits) : null;
  }

  /** The year after a month: "March 2025", "marzo de 2025", "March last year", "marzo del año pasado". */
  #yearAfter(i: number): { year: number; used: number[] } | null {
    const line = this.#line;
    const at = line.next(i, 2);
    const year = this.#year(at);
    if (year !== null) return { year, used: [at] };
    const now = toYmd(this.#today).year;
    const pair = (a: number, b: number): { year: number; used: number[] } | null => {
      if (this.#unit(b) !== 'year') return null;
      return line.is(a, 'last') ? { year: now - 1, used: [a, b] } : line.is(a, 'this') ? { year: now, used: [a, b] } : null;
    };
    return pair(at, at + 1) ?? pair(at + 1, at);
  }

  #quarter(i: number): { index: number; months: number; used: number[] } | null {
    const line = this.#line;
    const item = line.at(i);
    if (item?.kind === 'quarter') return { index: item.quarter, months: 3, used: [i] };
    const index = line.is(i, 'first') ? 1 : line.is(i, 'second') ? 2 : line.is(i, 'third') ? 3 : line.is(i, 'fourth') ? 4 : 0;
    if (index === 0) return null;
    if (line.is(i + 1, 'unit_quarter')) return { index, months: 3, used: [i, i + 1] };
    return line.is(i + 1, 'unit_half') && index <= 2 ? { index, months: 6, used: [i, i + 1] } : null;
  }
}

interface Found {
  readonly readings: readonly TimeRange[];
  readonly used: number[];
}

function found(readings: readonly (TimeRange | null)[], used: number[]): Found | null {
  const real = readings.filter((reading) => reading !== null);
  return real.length > 0 ? { readings: real, used } : null;
}

/** The same length of time, just before. */
export function previousRange(range: TimeRange, today: Day): TimeRange {
  if (range.kind === 'relative') {
    const length = range.to - range.from + 1;
    return { ...range, from: range.from - length, to: range.to - length };
  }
  const { from, to } = daysOf(range, today);
  if (startOf(from, 'month', 1) !== from || endOf(to, 'month', 1) !== to) return absolute(from - (to - from + 1), from - 1);
  let months = 1;
  while (addMonths(from, months) <= to) months++;
  return absolute(addMonths(from, -months), from - 1);
}

/** How a second time relates with the first: the one just before, the same one a year ago, or neither. */
export function relation(now: TimeRange, other: TimeRange, today: Day): 'previous_period' | 'year_before' | null {
  const [a, b] = [daysOf(now, today), daysOf(other, today)];
  const months = startOf(a.from, 'month', 1) === a.from && endOf(a.to, 'month', 1) === a.to;
  if (!months) {
    const length = a.to - a.from + 1;
    return b.to === a.from - 1 && b.to - b.from + 1 === length ? 'previous_period' : b.from === addMonths(a.from, -12) && b.to === addMonths(a.to, -12) ? 'year_before' : null;
  }
  let count = 1;
  while (addMonths(a.from, count) <= a.to) count++;
  const same = (back: number): boolean => b.from === addMonths(a.from, -back) && b.to === addMonths(a.to + 1, -back) - 1;
  return same(count) ? 'previous_period' : same(12) ? 'year_before' : null;
}
