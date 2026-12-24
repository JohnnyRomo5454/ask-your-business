import { dateFor, partsOf, tableOf, type Block, type Cell, type ColumnRef, type Filter, type FilterValue, type Group, type GroupBy, type GroupKey, type LeftOut, type Measure, type Plan, type Result, type RowSet, type SimpleMeasure, type Unit, type Value } from '@ayb/contracts';
import { addPeriods, compare, decimalToString, divide, fraction, parseDecimal, parseIso, pow10, startOf, subtract, toIso, weekday, ZERO, type Day, type Fraction, type WeekStart } from '@ayb/exact';
import { baseOf, unitOf } from './check.ts';
import type { Path, Source } from './source.ts';
import { periodStarts, spansOf, type Spans } from './spans.ts';

export class TooManyGroups extends Error {
  readonly column: ColumnRef;
  constructor(column: ColumnRef) {
    super(`Too many groups in ${column}`);
    this.column = column;
  }
}
export class UnevenPeriods extends Error {
  readonly column: ColumnRef;
  constructor(column: ColumnRef) {
    super(`Periods do not line up in ${column}`);
    this.column = column;
  }
}

const MOST_GROUPS = 20_000;

/** What is being added up for one group. */
class Sum {
  units = 0n;
  count = 0;
  min: bigint | null = null;
  max: bigint | null = null;
  distinct: Set<number> | null = null;
  readonly rows: number[] = [];
}

function addTo(sum: Sum, op: SimpleMeasure['op'], cell: Cell, row: number, code: number | null): void {
  sum.count++;
  sum.rows.push(row);
  if (code !== null) (sum.distinct ??= new Set()).add(code);
  else if (cell !== null) {
    const units = typeof cell === 'bigint' ? cell : BigInt(cell as number);
    if (op === 'min') sum.min = sum.min === null || units < sum.min ? units : sum.min;
    else if (op === 'max') sum.max = sum.max === null || units > sum.max ? units : sum.max;
    else sum.units += units;
  }
}

/** Why a row does not count: the column where it is empty. */
interface Missing {
  readonly why: LeftOut['why'];
  readonly column: ColumnRef;
}

/** The groups of one simple measure in one currency. */
interface Tally {
  readonly total: { now: Sum; before: Sum };
  /** By the place of the group: with two of them, first × width + second. */
  readonly groups: Map<number, { now: Sum; before: Sum }>;
}
const newPair = (): { now: Sum; before: Sum } => ({ now: new Sum(), before: new Sum() });

/** Turns the row of a table into the key of its group. Null when it has no date, and then it belongs to none. */
interface Grouper extends Reader {
  readonly keys: GroupKey[];
  /** For the rows of the table that brings its own date. */
  readonly second?: Reader | undefined;
}
interface Reader {
  readonly column: ColumnRef;
  /** The position in `keys` for a row of the table of the group; the second one is for the period before. */
  readonly now: (row: number) => number | null;
  readonly before: (row: number) => number | null;
}

type Test = (row: number) => boolean | null;

export class Calculation {
  readonly #plan: Plan;
  readonly #source: Source;
  readonly #today: Day;
  readonly #weekStart: WeekStart;
  readonly #spans: Spans | null;
  readonly #leftOut = new Map<string, { why: LeftOut['why']; column: ColumnRef; table: string; rows: Set<number> }>();

  constructor(plan: Plan, source: Source, today: Day, weekStart: WeekStart) {
    this.#plan = plan;
    this.#source = source;
    this.#today = today;
    this.#weekStart = weekStart;
    this.#spans = spansOf(plan, today, weekStart);
  }

  result(): Result {
    const plan = this.#plan;
    const parts = partsOf(plan.measure);
    const groupers = plan.groupBy.map((group) => this.#grouper(group, parts));
    // The whole of a share is everything that happened in the same time.
    const tallies = parts.map((part, i) => this.#tally(part, groupers, plan.measure.op === 'share' && i === 1 ? [] : plan.filters));
    const blocks = this.#currencies(parts, tallies).map((currency) => this.#block(currency, parts, tallies, groupers));
    const span = (range: { from: Day; to: Day } | null | undefined): Result['span'] => (range ? { from: toIso(range.from), to: toIso(range.to) } : null);
    return {
      plan,
      today: toIso(this.#today),
      blocks,
      span: span(this.#spans?.now),
      soFar: span(this.#stillOpen() ? this.#spans?.soFar : null),
      spanBefore: span(this.#spans?.before),
      leftOut: [...this.#leftOut.values()].map(({ why, column, table, rows }) => ({ why, column, rows: { table, rows: [...rows].sort((a, b) => a - b) } })),
    };
  }

  /** With a comparison, "this month" stops at the reference day on both sides. */
  get #now(): { from: Day; to: Day } | null {
    return this.#spans && this.#plan.compare ? (this.#spans.soFar ?? this.#spans.now) : (this.#spans?.now ?? null);
  }

  // ---- one simple measure

  /** Goes once through the rows of a measure and puts each one where it belongs. */
  #tally(part: SimpleMeasure, groupers: readonly Grouper[], filters: readonly Filter[]): Map<string | null, Tally> {
    const base = baseOf(part);
    const time = this.#plan.time && { column: dateFor(this.#plan.time, base) };
    const table = this.#source.table(base);
    const found = new Map<string | null, Tally>();
    if (!table) return found;
    const through = (ref: ColumnRef): Path => this.#source.path(base, tableOf(ref)) ?? null;
    const tests = filters.map((filter) => ({ column: filter.column, path: through(filter.column), test: this.#test(filter) }));
    const groups = groupers.map(({ keys, second, ...first }) => {
      const reader = second && tableOf(second.column) === base ? second : first;
      return { ...reader, keys, path: through(reader.column) };
    });
    const dates = time && { cells: this.#source.column(time.column)?.cells ?? [], path: through(time.column) };
    const [now, before] = [this.#now, this.#spans?.before ?? null];
    const column = part.op === 'count' ? undefined : this.#source.column(part.column);
    const codes = part.op === 'count_distinct' ? this.#source.codes(part.column).of : null;
    const currencies = part.op === 'count_distinct' ? null : (column?.currencies ?? null);
    const currency = part.op === 'count_distinct' ? null : (column?.currency ?? null);

    const put = (row: number, side: 'now' | 'before', missing: Missing | null): void => {
      let empty = missing;
      const number = table.rowNumbers[row] ?? 0;
      let key = 0;
      for (const group of groups) {
        const at = group.path ? (group.path[row] ?? -1) : row;
        const position = side === 'now' ? group.now(at) : group.before(at);
        if (position === null) empty ??= { why: 'no_date', column: group.column };
        else key = key * group.keys.length + position;
      }
      const cell = column ? (column.cells[row] ?? null) : null;
      if (!empty && column && cell === null) empty = { why: 'no_value', column: column.ref };
      if (!empty && currencies && column && currencies[row] === null) empty = { why: 'no_currency', column: column.ref };
      if (empty) {
        if (side === 'now') this.#leave(empty, base, number);
        return;
      }
      const block = currencies ? (currencies[row] ?? null) : currency;
      let tally = found.get(block);
      if (!tally) found.set(block, (tally = { total: newPair(), groups: new Map() }));
      let group = tally.groups.get(key);
      if (!group && groups.length > 0) tally.groups.set(key, (group = newPair()));
      addTo(tally.total[side], part.op, cell, number, codes ? (codes[row] ?? 0) : null);
      if (group) addTo(group[side], part.op, cell, number, codes ? (codes[row] ?? 0) : null);
    };

    rows: for (let row = 0; row < table.rowNumbers.length; row++) {
      let empty: Missing | null = null;
      for (const { column: ref, path, test } of tests) {
        const at = path ? (path[row] ?? -1) : row;
        const passed = test(at);
        if (passed === false) continue rows;
        if (passed === null) empty ??= { why: 'no_filter_value', column: ref };
      }
      // Three years compared with the three before a year ago share two of them: a row can be on both sides.
      let [isNow, isBefore] = [true, false];
      if (dates && time) {
        const at = dates.path ? (dates.path[row] ?? -1) : row;
        const day = at < 0 ? null : (dates.cells[at] as Day | null);
        if (day === null) empty ??= { why: 'no_date', column: time.column };
        else {
          isNow = !now || (day >= now.from && day <= now.to);
          isBefore = before !== null && day >= before.from && day <= before.to;
        }
      }
      if (isNow) put(row, 'now', empty);
      if (isBefore && !empty) put(row, 'before', null);
    }
    return found;
  }

  #leave({ why, column }: Missing, table: string, row: number): void {
    const key = `${why} ${column} ${table}`;
    let left = this.#leftOut.get(key);
    if (!left) this.#leftOut.set(key, (left = { why, column, table, rows: new Set() }));
    left.rows.add(row);
  }

  /** True, false, or null when the cell is empty and the filter needs it. */
  #test(filter: Filter): Test {
    const column = this.#source.column(filter.column);
    if (!column) return () => false;
    const { of, values } = this.#source.codes(filter.column);
    const same = (value: FilterValue): ((cell: Cell) => boolean) => {
      if (column.type === 'text' || column.type === 'boolean') return (cell) => cell === value;
      if (column.type === 'date') return (cell) => cell === parseIso(String(value));
      const number = parseDecimal(String(value)) ?? { units: 0n, scale: 0 };
      return (cell) => typeof cell === 'bigint' && cell * pow10(number.scale) === number.units * pow10(column.scale);
    };
    const holds = ((): ((cell: Cell) => boolean) => {
      switch (filter.op) {
        case 'equals': return same(filter.value);
        case 'one_of': {
          const tests = filter.values.map(same);
          return (cell) => tests.some((test) => test(cell));
        }
        case 'contains': {
          const text = filter.text.toLowerCase();
          return (cell) => typeof cell === 'string' && cell.toLowerCase().includes(text);
        }
        case 'between': {
          const end = (value: string | null): Fraction | null => {
            if (value === null) return null;
            if (column.type === 'date') return fraction(BigInt(parseIso(value) ?? 0));
            const number = parseDecimal(value) ?? { units: 0n, scale: 0 };
            return fraction(number.units, pow10(number.scale));
          };
          const [min, max] = [end(filter.min), end(filter.max)];
          const scale = column.type === 'date' ? 1n : pow10(column.scale);
          return (cell) => {
            const value = fraction(typeof cell === 'bigint' ? cell : BigInt(Number(cell)), scale) ?? ZERO;
            return (min === null || compare(value, min) >= 0) && (max === null || compare(value, max) <= 0);
          };
        }
        case 'weekday': return (cell) => filter.days.includes(weekday(cell as Day));
        case 'empty': return (cell) => cell === null;
      }
    })();
    // Each different value is tested once, however many rows have it.
    const verdicts = values.map((cell): boolean | null => {
      if (filter.op === 'empty') return holds(cell) !== filter.not;
      if (cell === null) return filter.not ? true : null;
      return holds(cell) !== filter.not;
    });
    return (row) => verdicts[row < 0 ? 0 : (of[row] ?? 0)] ?? null;
  }

  // ---- groups

  #grouper(group: GroupBy, parts: readonly SimpleMeasure[]): Grouper {
    const column = this.#source.column(group.column);
    if (!column) throw new RangeError(group.column);
    if (group.by === 'column') {
      const { of, values } = this.#source.codes(group.column);
      if (values.length > MOST_GROUPS) throw new TooManyGroups(group.column);
      const keys = values.map((cell): GroupKey => {
        if (cell === null) return { kind: 'empty' };
        if (typeof cell === 'boolean') return { kind: 'boolean', value: cell };
        if (typeof cell === 'bigint') return { kind: 'number', text: decimalToString({ units: cell, scale: column.scale }) };
        if (typeof cell === 'number') return { kind: 'period', period: 'day', from: toIso(cell), to: toIso(cell) };
        return { kind: 'text', text: cell };
      });
      const at = (row: number): number => (row < 0 ? 0 : (of[row] ?? 0));
      return { column: group.column, keys, now: at, before: at };
    }
    const cells = column.cells as readonly (Day | null)[];
    if (group.by === 'weekday') {
      const keys = Array.from({ length: 7 }, (_, i): GroupKey => ({ kind: 'weekday', day: (this.#weekStart + i) % 7 }));
      const at = (row: number): number | null => {
        const day = row < 0 ? null : (cells[row] ?? null);
        return day === null ? null : (weekday(day) - this.#weekStart + 7) % 7;
      };
      return { column: group.column, keys, now: at, before: at };
    }
    return this.#periods(group, cells, parts);
  }

  /** Every period from the first to the last, also the ones where nothing happened. */
  #periods(group: Extract<GroupBy, { by: 'period' }>, cells: readonly (Day | null)[], parts: readonly SimpleMeasure[]): Grouper {
    const { column: ref, period } = group;
    const range = this.#plan.time?.column === ref ? this.#now : null;
    const seen = this.#daysInUse(group, parts);
    // The weeks of this year that have not come yet are not weeks without sales.
    const last = range && range.from <= this.#today ? Math.max(this.#today, seen?.to ?? this.#today) : Infinity;
    const shown = range ? { from: range.from, to: Math.min(range.to, last) } : seen;
    const starts = shown ? periodStarts(shown, period, this.#weekStart, MOST_GROUPS) : [];
    if (!starts) throw new TooManyGroups(ref);
    const position = new Map(starts.map((start, index) => [start, index]));
    const keys = starts.map((start): GroupKey => ({ kind: 'period', period, from: toIso(start), to: toIso(addPeriods(start, period, 1) - 1) }));
    const cache = new Map<Day, number | null>();
    const now = (day: Day | null): number | null => {
      if (day === null) return null;
      let at = cache.get(day);
      if (at === undefined) cache.set(day, (at = position.get(startOf(day, period, this.#weekStart)) ?? null));
      return at;
    };
    const reading = (earlier: (day: Day | null) => number | null): Grouper => {
      const reader = (column: ColumnRef, days: readonly (Day | null)[]): Reader => ({ column, now: (row) => now(row < 0 ? null : (days[row] ?? null)), before: (row) => earlier(row < 0 ? null : (days[row] ?? null)) });
      return { ...reader(ref, cells), keys, second: group.second ? reader(group.second, (this.#source.column(group.second)?.cells ?? []) as readonly (Day | null)[]) : undefined };
    };
    const { before } = this.#spans ?? {};
    if (!before || !range) return reading(now);

    // The first month of this year goes with the first month of the last one, and so on.
    const old = periodStarts(before, period, this.#weekStart, MOST_GROUPS) ?? [];
    const starting = (day: Day): boolean => startOf(day, period, this.#weekStart) === day;
    const whole = period === 'day' || (starting(range.from) && starting(before.from) && Math.abs(old.length - starts.length) <= (this.#spans?.soFar ? 1 : 0));
    if (!whole) throw new UnevenPeriods(ref);
    const earlier = new Map(old.map((start, index) => [start, index]));
    return reading((day) => {
      if (day === null) return null;
      // 29, 30 and 31 January have no partner in February: they go with the last one.
      const at = earlier.get(startOf(day, period, this.#weekStart)) ?? 0;
      return Math.min(at, Math.max(0, starts.length - 1));
    });
  }

  /** First and last day of the rows that pass the filters. */
  #daysInUse(group: Extract<GroupBy, { by: 'period' }>, parts: readonly SimpleMeasure[]): { from: Day; to: Day } | null {
    let [from, to] = [Infinity, -Infinity];
    for (const base of new Set(parts.map(baseOf))) {
      const ref = dateFor(group, base);
      const cells = this.#source.column(ref)?.cells ?? [];
      const path = this.#source.path(base, tableOf(ref));
      // The whole of a share goes from its own first day to its own last one.
      const filters = this.#plan.measure.op === 'share' ? [] : this.#plan.filters;
      const tests = filters.map((filter) => ({ path: this.#source.path(base, tableOf(filter.column)), test: this.#test(filter) }));
      const time = this.#plan.time && { column: dateFor(this.#plan.time, base) };
      const timePath = time ? this.#source.path(base, tableOf(time.column)) : null;
      const timeCells = time ? this.#source.column(time.column)?.cells : null;
      const now = this.#now;
      const count = this.#source.table(base)?.rowNumbers.length ?? 0;
      for (let row = 0; row < count; row++) {
        const at = path ? (path[row] ?? -1) : row;
        const day = at < 0 ? null : (cells[at] as Day | null);
        if (day === null || (day >= from && day <= to)) continue;
        if (time && now) {
          const when = timePath ? (timePath[row] ?? -1) : row;
          const other = when < 0 ? null : (timeCells?.[when] as Day | null);
          if (other === null || other < now.from || other > now.to) continue;
        }
        if (tests.some(({ path: way, test }) => test(way ? (way[row] ?? -1) : row) !== true)) continue;
        from = Math.min(from, day);
        to = Math.max(to, day);
      }
    }
    return from > to ? null : { from, to };
  }

  // ---- putting the parts together

  #currencies(parts: readonly SimpleMeasure[], tallies: readonly Map<string | null, Tally>[]): (string | null)[] {
    const weight = new Map<string | null, number>();
    parts.forEach((part, i) => {
      if (unitOf(part, this.#source).kind !== 'money') return;
      const { currency = null, currencies = null } = ('column' in part ? this.#source.column(part.column) : undefined) ?? {};
      if (!currencies) weight.set(currency, (weight.get(currency) ?? 0) + 1);
      for (const [key, tally] of tallies[i] ?? []) weight.set(key, (weight.get(key) ?? 0) + tally.total.now.count + tally.total.before.count);
    });
    if (weight.size === 0) return [null];
    return [...weight].sort((a, b) => b[1] - a[1] || ((a[0] ?? '') < (b[0] ?? '') ? -1 : 1)).map(([currency]) => currency);
  }

  #block(currency: string | null, parts: readonly SimpleMeasure[], tallies: readonly Map<string | null, Tally>[], groupers: readonly Grouper[]): Block {
    const { compare: compared, groupBy, limit } = this.#plan;
    const own = parts.map((part, i) => tallies[i]?.get(unitOf(part, this.#source).kind === 'money' ? currency : null));
    const value = (side: 'now' | 'before', key: number | null): Value =>
      this.#value(parts, own.map((tally) => (key === null ? tally?.total[side] : tally?.groups.get(key)?.[side])));
    const total = value('now', null);
    const before = compared ? value('before', null) : null;
    const unit = this.#unit(currency);
    if (groupBy.length === 0) return { currency, unit, total, before, groups: [], groupCount: 0 };

    const width = groupers[1]?.keys.length ?? 1;
    const keys = this.#keys(own, groupers, width);
    const groups = keys.map((key): Group => {
      const positions = groupers.length > 1 ? [Math.floor(key / width), key % width] : [key];
      const names = positions.map((position, i) => groupers[i]?.keys[position] ?? { kind: 'empty' as const });
      return { keys: names, now: value('now', key), before: compared ? value('before', key) : null, incomplete: names.some((name, i) => this.#incomplete(name, this.#plan.groupBy[i]?.column ?? '')) };
    });
    if (groupBy.length === 1) {
      this.#order(groups, groupBy[0] as GroupBy);
      return { currency, unit, total, before, groups: limit === null ? groups : groups.slice(0, limit), groupCount: groups.length };
    }
    // With two groups, each one follows the order it has alone, and the limit counts products, not products in each month.
    const ranks = this.#ranks(currency);
    const rank = (group: Group, i: number): number => ranks[i]?.get(JSON.stringify(group.keys[i])) ?? Infinity;
    const kept = groups.filter((group) => rank(group, 0) !== Infinity && rank(group, 1) !== Infinity);
    kept.sort((a, b) => rank(a, 0) - rank(b, 0) || rank(a, 1) - rank(b, 1));
    return { currency, unit, total, before, groups: kept, groupCount: groups.length };
  }

  /** The order of the keys of each group when it is alone. */
  #ranks(currency: string | null): Map<string, number>[] {
    const { groupBy, sort, limit } = this.#plan;
    const main = Math.max(0, groupBy.findIndex((group) => group.by === 'column'));
    return groupBy.map((group, i) => {
      const plan: Plan = { ...this.#plan, groupBy: [group], sort: i === main ? sort : null, limit: i === main ? limit : null };
      const alone = new Calculation(plan, this.#source, this.#today, this.#weekStart).result();
      const block = alone.blocks.find((one) => one.currency === currency) ?? alone.blocks[0];
      return new Map(block?.groups.map((one, rank) => [JSON.stringify(one.keys[0]), rank]));
    });
  }

  /** The groups with rows, plus the periods and days of the week without them. */
  #keys(tallies: readonly (Tally | undefined)[], groupers: readonly Grouper[], width: number): number[] {
    const keys = new Set(tallies.flatMap((tally) => [...(tally?.groups.keys() ?? [])]));
    const all = (i: number): number[] => {
      const { by } = this.#plan.groupBy[i] ?? { by: 'column' };
      const used = new Set([...keys].map((key) => (i === 0 ? Math.floor(key / width) : key % width)));
      if (by !== 'column') return groupers[i]?.keys.flatMap((key, position) => (!used.has(position) && this.#never(key, groupers[i]?.column ?? '') ? [] : [position])) ?? [];
      return [...used];
    };
    if (this.#plan.groupBy.every((group) => group.by === 'column')) return [...keys];
    const [first, second] = [all(0), groupers.length > 1 ? all(1) : null];
    if (first.length * (second?.length ?? 1) > MOST_GROUPS) throw new TooManyGroups(groupers[0]?.column ?? '');
    return first.flatMap((a) => (second ? second.map((b) => a * width + b) : [a]));
  }

  /** "Sales by day, on Saturdays" has no Mondays without sales: they were not asked about. */
  #never(key: GroupKey, column: ColumnRef): boolean {
    const day = key.kind === 'weekday' ? key.day : key.kind === 'period' && key.period === 'day' ? weekday(parseIso(key.from) ?? 0) : null;
    return day !== null && this.#plan.measure.op !== 'share' && this.#plan.filters.some((filter) => filter.op === 'weekday' && filter.column === column && filter.days.includes(day) === filter.not);
  }

  /** Due dates go past today. If rows after today were counted, saying "up to today" would be false. */
  #stillOpen(): boolean {
    const { time, compare } = this.#plan;
    const now = this.#spans?.now;
    return !time || !now || compare !== null || ![time.column, time.second].some((ref) => ref && this.#goesPast(ref, now.to));
  }
  /** Whether a date column has something between today and a later day. */
  #goesPast(column: ColumnRef, to: Day): boolean {
    let later = this.#later.get(column);
    if (!later) {
      later = (this.#source.column(column)?.cells ?? []).filter((cell): cell is Day => typeof cell === 'number' && cell > this.#today);
      this.#later.set(column, later);
    }
    return later.some((day) => day <= to);
  }
  readonly #later = new Map<ColumnRef, readonly Day[]>();

  #incomplete(key: GroupKey, column: ColumnRef): boolean {
    if (key.kind !== 'period' || key.period === 'day') return false;
    const [from, to] = [parseIso(key.from) ?? 0, parseIso(key.to) ?? 0];
    if (from <= this.#today && this.#today < to && !this.#goesPast(column, to)) return true;
    const cut = this.#spans?.now;
    return cut !== undefined && (from < cut.from || to > cut.to);
  }

  #order(groups: Group[], group: GroupBy): void {
    const { sort } = this.#plan;
    const by = sort?.by ?? (group.by === 'column' ? 'value' : 'group');
    const sign = (sort?.direction ?? (by === 'group' ? 'asc' : 'desc')) === 'asc' ? 1 : -1;
    const place = new Map(groups.map((one, index) => [one, index]));
    const byKey = (a: Group, b: Group): number => (group.by === 'column' ? compareKeys(a.keys[0], b.keys[0]) : (place.get(a) ?? 0) - (place.get(b) ?? 0));
    const measured = (one: Group): Fraction | null => {
      if (by === 'value') return one.now.value;
      return one.now.value && one.before?.value ? subtract(one.now.value, one.before.value) : null;
    };
    groups.sort((a, b) => {
      if (by === 'group') {
        // An empty name goes last in both directions.
        const [left, right] = [a.keys[0]?.kind === 'empty', b.keys[0]?.kind === 'empty'];
        return left === right ? sign * byKey(a, b) : left ? 1 : -1;
      }
      const [left, right] = [measured(a), measured(b)];
      if (!left || !right) return left ? -1 : right ? 1 : byKey(a, b);
      return sign * compare(left, right) || byKey(a, b);
    });
  }

  #value(parts: readonly SimpleMeasure[], sums: readonly (Sum | undefined)[]): Value {
    const simple = parts.map((part, i) => ({ value: this.#simple(part, sums[i]), rows: rowsOf(baseOf(part), sums[i]) }));
    const [first] = simple;
    if (parts.length === 1 && first) return { ...first, parts: [] };
    if (this.#plan.measure.op === 'share') {
      // The rows to look at are the ones of the part. The whole is everything.
      const [part, whole] = simple;
      return { value: part?.value && whole?.value ? divide(part.value, whole.value) : null, rows: part?.rows ?? [], parts: simple };
    }
    let next = 0;
    const evaluate = (measure: Measure): Fraction | null => {
      if (measure.op === 'difference' || measure.op === 'ratio') {
        const [a, b] = measure.op === 'difference' ? [evaluate(measure.left), evaluate(measure.right)] : [evaluate(measure.top), evaluate(measure.bottom)];
        if (!a || !b) return null;
        return measure.op === 'difference' ? subtract(a, b) : divide(a, b);
      }
      return simple[next++]?.value ?? null;
    };
    return { value: evaluate(this.#plan.measure), rows: union(simple.flatMap((part) => part.rows)), parts: simple };
  }

  #simple(part: SimpleMeasure, sum: Sum | undefined): Fraction | null {
    const scale = pow10(unitOf(part, this.#source).scale);
    switch (part.op) {
      case 'count': return fraction(BigInt(sum?.count ?? 0));
      case 'count_distinct': return fraction(BigInt(sum?.distinct?.size ?? 0));
      case 'sum': return fraction(sum?.units ?? 0n, scale);
      case 'average': return sum ? fraction(sum.units, scale * BigInt(sum.count)) : null;
      case 'min':
      case 'max': {
        const units = sum?.[part.op] ?? null;
        return units === null ? null : fraction(units, scale);
      }
    }
  }

  #unit(currency: string | null): Unit {
    const { measure } = this.#plan;
    const own = (part: SimpleMeasure): Unit => {
      const unit = unitOf(part, this.#source);
      return unit.kind === 'money' ? { ...unit, currency } : unit;
    };
    const difference = (left: SimpleMeasure, right: SimpleMeasure): Unit => {
      const [a, b] = [own(left), own(right)];
      return { ...a, scale: Math.max(a.scale, b.scale) };
    };
    if (measure.op === 'difference') return difference(measure.left, measure.right);
    if (measure.op === 'share') return { kind: 'percent', currency: null, scale: 3 };
    if (measure.op !== 'ratio') return own(measure);
    const top = measure.top.op === 'difference' ? difference(measure.top.left, measure.top.right) : own(measure.top);
    const bottom = own(measure.bottom);
    // Money over money, or a count over a count, is a part of a whole. Money over sales is money.
    if ((top.kind === 'money' || top.kind === 'count') && top.kind === bottom.kind) return { kind: 'percent', currency: null, scale: 3 };
    return top.kind === 'money' ? top : { kind: 'number', currency: null, scale: Math.max(top.scale, 2) };
  }
}

function rowsOf(table: string, sum: Sum | undefined): RowSet[] {
  return sum && sum.rows.length > 0 ? [{ table, rows: sum.rows }] : [];
}

function union(sets: readonly RowSet[]): RowSet[] {
  const tables = new Map<string, Set<number>>();
  for (const { table, rows } of sets) {
    const known = tables.get(table);
    if (known) for (const row of rows) known.add(row);
    else tables.set(table, new Set(rows));
  }
  return [...tables].map(([table, rows]) => ({ table, rows: [...rows].sort((a, b) => a - b) }));
}

function compareKeys(a: GroupKey | undefined, b: GroupKey | undefined): number {
  const rank = (key: GroupKey | undefined): number => (!key || key.kind === 'empty' ? 1 : 0);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (a?.kind === 'number' && b?.kind === 'number') {
    const [left, right] = [parseDecimal(a.text), parseDecimal(b.text)];
    return left && right ? (left.units < right.units ? -1 : left.units > right.units ? 1 : 0) : 0;
  }
  const text = (key: GroupKey | undefined): string => (key?.kind === 'text' ? key.text : key?.kind === 'boolean' ? String(key.value) : key?.kind === 'period' ? key.from : '');
  return text(a) < text(b) ? -1 : text(a) > text(b) ? 1 : 0;
}
