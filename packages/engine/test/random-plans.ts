import type { Column, ColumnRef, Dataset, FilterValue, Join, PlanInput, SimpleMeasure } from '@ayb/contracts';
import { decimalToString, toIso } from '@ayb/exact';

/** Numbers that look random and are the same every time. */
export function dice(seed: number) {
  let state = seed >>> 0;
  const below = (limit: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  };
  return { below, pick: <T>(list: readonly T[]): T => list[below(list.length)] as T, chance: (percent: number): boolean => below(100) < percent };
}
export type Dice = ReturnType<typeof dice>;

export function randomPlan(data: Dataset, joins: readonly Join[], { below, pick, chance }: Dice): PlanInput {
  const columns = data.tables.flatMap((table) => table.columns);
  // Columns that rows of this table can reach.
  const near = (table: string): Column[] => {
    const reached = [table];
    for (const at of reached) for (const join of joins) if (join.from.startsWith(`${at}.`) && !reached.includes(join.to.split('.')[0] ?? '')) reached.push(join.to.split('.')[0] ?? '');
    return columns.filter((column) => reached.includes(column.ref.split('.')[0] ?? ''));
  };
  const table = pick(data.tables);
  const reachable = near(table.id);
  const simple = (own: readonly Column[]): SimpleMeasure => {
    const numeric = own.filter((column) => column.type === 'number' || column.type === 'money');
    if (chance(20) || numeric.length === 0) return chance(70) ? { op: 'count', table: own[0]?.ref.split('.')[0] ?? '' } : { op: 'count_distinct', column: pick(own).ref };
    return { op: pick(['sum', 'sum', 'sum', 'average', 'min', 'max'] as const), column: pick(numeric).ref };
  };
  const whole = (one: SimpleMeasure, id: string) => (one.op === 'count' || one.op === 'count_distinct' ? { op: 'count' as const, table: id } : { op: 'sum' as const, column: one.column });
  const other = chance(25) ? pick(data.tables) : table;
  const kind = below(11);
  const measure: PlanInput['measure'] = kind === 10 ? { op: 'share', of: whole(simple(table.columns), table.id) } : kind < 7 ? simple(table.columns)
    : kind === 7 ? { op: 'difference', left: simple(table.columns), right: simple(other.columns) }
      : { op: 'ratio', top: chance(50) ? simple(table.columns) : { op: 'difference', left: simple(table.columns), right: simple(table.columns) }, bottom: simple(other.columns) };

  const sample = (column: Column): FilterValue => {
    const cell = pick(column.cells);
    if (cell === null || cell === undefined) return column.type === 'text' ? 'nothing' : column.type === 'date' ? '2026-01-01' : column.type === 'boolean' ? true : '10.5';
    if (typeof cell === 'bigint') return decimalToString({ units: cell, scale: column.scale });
    return typeof cell === 'number' ? toIso(cell) : cell;
  };
  const filters: PlanInput['filters'] = Array.from({ length: pick([kind === 10 ? 1 : 0, kind === 10 ? 1 : 0, 1, 1, 2, 3]) }, () => {
    const column = pick(reachable);
    const not = chance(20);
    const ref: ColumnRef = column.ref;
    if (column.type === 'date' && chance(40)) return { op: 'weekday' as const, column: ref, days: [below(7), below(7)], not };
    switch (below(5)) {
      case 0: return { op: 'one_of' as const, column: ref, values: [sample(column), sample(column), sample(column)], not };
      case 1: return { op: 'empty' as const, column: ref, not };
      case 2:
        if (column.type === 'text') {
          const text = String(sample(column));
          const from = below(Math.max(1, text.length - 1));
          return { op: 'contains' as const, column: ref, text: (chance(50) ? text.toUpperCase() : text).slice(from, from + 1 + below(4)) || 'a', not };
        }
        if (column.type !== 'boolean') return { op: 'between' as const, column: ref, min: chance(80) ? String(sample(column)) : null, max: String(sample(column)), not };
    }
    return { op: 'equals' as const, column: ref, value: sample(column), not };
  });

  const dates = reachable.filter((column) => column.type === 'date');
  // The date of the other table, for the parts that have their own.
  const own = other === table || chance(30) ? undefined : other.columns.find((column) => column.type === 'date')?.ref;
  const second = own ? { second: own } : {};
  const time = dates.length > 0 && chance(60) ? { column: pick(dates).ref, ...second, range: range({ below, pick, chance }) } : null;
  const groupBy: PlanInput['groupBy'] = Array.from({ length: pick([0, 1, 1, 1, 2]) }, () => {
    const date = time && chance(70) ? time.column : dates.length > 0 ? pick(dates).ref : null;
    if (date && chance(50)) return chance(25) ? { by: 'weekday' as const, column: date } : { by: 'period' as const, column: date, ...second, period: pick(['day', 'week', 'month', 'quarter', 'year'] as const) };
    return { by: 'column' as const, column: pick(reachable).ref };
  });
  const compare = time && chance(45) ? pick(['previous_period', 'year_before'] as const) : null;
  const sort = groupBy.length > 0 && chance(40) ? { by: pick(compare ? (['value', 'group', 'change'] as const) : (['value', 'group'] as const)), direction: pick(['asc', 'desc'] as const) } : null;
  return { version: 1, measure, filters, time, groupBy, compare, sort, limit: groupBy.length > 0 && chance(30) ? 1 + below(8) : null };
}

function range({ below, pick, chance }: Dice): NonNullable<PlanInput['time']>['range'] {
  if (chance(65)) {
    const to = pick([0, 0, -1, -1, -2, 1]);
    return { kind: 'relative', unit: pick(['day', 'week', 'month', 'month', 'quarter', 'year'] as const), from: to - pick([0, 0, 0, 1, 2, 5]), to };
  }
  const start = 20423 + below(330);
  if (chance(40)) {
    const month = 1 + below(11);
    const last = new Date(Date.UTC(2026, month + below(2), 0)).toISOString().slice(0, 10);
    return { kind: 'absolute', from: `2026-${String(month).padStart(2, '0')}-01`, to: last };
  }
  return { kind: 'absolute', from: toIso(start), to: toIso(start + below(90)) };
}

/** Two tables that meet, full of holes, negatives, strange names and mixed currencies. */
export function randomData(seed: number): { data: Dataset; joins: Join[] } {
  const { below, pick, chance } = dice(seed);
  const names = ['Ana', 'ana', 'ANA', "O'Neil", '100%', 'a_b', 'Café', 'CAFÉ', '__proto__', 'constructor', '"quoted"', 'ñandú', '=1+1', 'zz', ' x'];
  const column = (table: string, name: string, type: Column['type'], cells: Column['cells'], extra: Partial<Column> = {}): Column =>
    ({ ref: `${table}.${name}`, name, position: 0, type, scale: 0, currency: null, currencies: null, cells, times: null, unread: {}, ...extra });
  const rows = pick([0, 1, 2, 30, 120, 250]);
  const list = <T>(make: () => T): T[] => Array.from({ length: rows }, make);
  const hole = <T>(make: () => T) => (): T | null => (chance(12) ? null : make());
  const keys = names.filter(() => chance(70));
  if (keys.length === 0) keys.push('Ana');
  const money = chance(50);
  const data: Dataset = {
    name: 'random', issues: [], tables: [
      {
        id: 'sales', name: 'Sales', headerRow: 1, rowNumbers: Array.from({ length: rows }, (_, i) => 2 + i * 2), columns: [
          column('sales', 'day', 'date', list(hole(() => 20423 + below(400)))),
          column('sales', 'due', 'date', list(hole(() => 20423 + below(400)))),
          column('sales', 'who', 'text', list(hole(() => pick(names)))),
          column('sales', 'amount', 'money', list(hole(() => BigInt(below(100_000) - 30_000))), { scale: pick([0, 2, 3]), currency: money ? 'USD' : null, currencies: money ? null : list(hole(() => pick(['USD', 'EUR', 'CAD']))) }),
          column('sales', 'cost', 'money', list(hole(() => BigInt(below(5000)))), { scale: 2, currency: 'USD' }),
          column('sales', 'units', 'number', list(hole(() => BigInt(below(9)))), { scale: 0 }),
          column('sales', 'rate', 'percent', list(hole(() => BigInt(below(100)))), { scale: 2 }),
          column('sales', 'paid', 'boolean', list(hole(() => chance(50)))),
        ],
      },
      {
        id: 'people', name: 'People', headerRow: 1, rowNumbers: keys.map((_, i) => 3 + i), columns: [
          column('people', 'name', 'text', keys),
          column('people', 'city', 'text', keys.map(() => (chance(15) ? null : pick(['Lima', 'Quito', 'Loja'])))),
          column('people', 'since', 'date', keys.map(() => 19000 + below(1500))),
          column('people', 'limit', 'money', keys.map(() => BigInt(below(1000))), { scale: 0, currency: 'USD' }),
        ],
      },
    ],
  };
  return { data, joins: [{ from: 'sales.who', to: 'people.name', unmatched: [] }] };
}
