import { PGlite } from '@electric-sql/pglite';
import { partsOf, tableOf, type Column, type ColumnRef, type Dataset, type Filter, type FilterValue, type GroupBy, type GroupKey, type Join, type Plan, type SimpleMeasure, type TableId } from '@ayb/contracts';
import { decimalToString, toIso } from '@ayb/exact';

/** What the database says about one group of one simple measure. */
export interface Verdict {
  /** The keys as text, or "total". */
  readonly key: string;
  readonly side: 'now' | 'before';
  readonly currency: string | null;
  /** The sum, the extreme or the count, as the database writes it. */
  readonly value: string | null;
  readonly count: number;
  readonly rows: string;
}

const id = (name: string): string => `"${name.replaceAll('"', '""')}"`;
const text = (value: string): string => `'${value.replaceAll("'", "''")}'`;
const TYPES = { text: 'text', number: 'numeric', money: 'numeric', percent: 'numeric', date: 'date', boolean: 'boolean' } as const;

/**
 * The other way to the same number: every plan is also written in SQL and run in a real Postgres.
 * It shares no code with the engine: joins, ranges and periods are worked out again here, by the database.
 */
export class Referee {
  readonly #db: PGlite;
  readonly #schema: string;
  readonly #columns = new Map<ColumnRef, Column>();
  readonly #joins: readonly Join[];

  constructor(db: PGlite, schema: string, data: Dataset, joins: readonly Join[]) {
    this.#db = db;
    this.#schema = schema;
    this.#joins = joins;
    for (const table of data.tables) for (const column of table.columns) this.#columns.set(column.ref, column);
  }

  static async load(db: PGlite, schema: string, data: Dataset, joins: readonly Join[]): Promise<Referee> {
    await db.exec(`CREATE SCHEMA ${id(schema)}`);
    for (const table of data.tables) {
      const name = `${id(schema)}.${id(table.id)}`;
      const names = table.columns.flatMap((column) => [`${id(column.ref)} ${TYPES[column.type]}`, `${id(`${column.ref} currency`)} text`]);
      await db.exec(`CREATE TABLE ${name} (_row int, ${names.join(', ')})`);
      const cell = (column: Column, index: number): string | null => {
        const value = column.cells[index] ?? null;
        if (value === null) return null;
        if (typeof value === 'bigint') return decimalToString({ units: value, scale: column.scale });
        return column.type === 'date' ? toIso(value as number) : String(value);
      };
      for (let from = 0; from < table.rowNumbers.length; from += 500) {
        const rows = table.rowNumbers.slice(from, from + 500).map((row, i) => {
          const index = from + i;
          const cells = table.columns.flatMap((column) => [cell(column, index), column.currencies ? (column.currencies[index] ?? null) : column.currency]);
          return `(${row}, ${cells.map((value) => (value === null ? 'NULL' : text(value))).join(', ')})`;
        });
        await db.exec(`INSERT INTO ${name} VALUES ${rows.join(', ')}`);
      }
    }
    return new Referee(db, schema, data, joins);
  }

  async judge(plan: Plan, today: string, weekStart: number): Promise<Verdict[][]> {
    const verdicts: Verdict[][] = [];
    const parts = partsOf(plan.measure);
    for (const [i, part] of parts.entries()) verdicts.push(await this.#part(this.#ownDates(plan.measure.op === 'share' && i === 1 ? { ...plan, filters: [] } : plan, part), part, today, weekStart));
    return verdicts;
  }

  /** Each table with its own date is the same plan with the other date in its place. */
  #ownDates(plan: Plan, part: SimpleMeasure): Plan {
    const base = part.op === 'count' ? part.table : tableOf(part.column);
    const own = <T extends { column: ColumnRef; second?: ColumnRef | undefined }>(one: T): T => (one.second?.startsWith(`${base}.`) ? { ...one, column: one.second } : one);
    return { ...plan, time: plan.time && own(plan.time), groupBy: plan.groupBy.map((group) => (group.by === 'period' ? own(group) : group)) };
  }

  async #part(plan: Plan, part: SimpleMeasure, today: string, weekStart: number): Promise<Verdict[]> {
    const base = part.op === 'count' ? part.table : tableOf(part.column);
    const from = this.#from(base);
    const t = `DATE ${text(today)}`;
    const trunc = (period: string, day: string): string => (period === 'week' ? `(${day} - ((extract(dow from ${day})::int - ${weekStart} + 7) % 7))` : `date_trunc('${period}', ${day})::date`);
    const col = (ref: ColumnRef): string => `${id(tableOf(ref))}.${id(ref)}`;
    const interval = (n: number, unit: string): string => (unit === 'quarter' ? `interval '${n * 3} months'` : `interval '${n} ${unit}s'`);

    let [nowFrom, nowTo, beforeFrom, beforeTo, back] = ['NULL::date', 'NULL::date', 'NULL::date', 'NULL::date', "interval '0 days'"];
    if (plan.time) {
      const { range } = plan.time;
      if (range.kind === 'relative') {
        nowFrom = `(${trunc(range.unit, t)} + ${interval(range.from, range.unit)})::date`;
        nowTo = `(${trunc(range.unit, t)} + ${interval(range.to + 1, range.unit)} - interval '1 day')::date`;
        back = interval(range.to - range.from + 1, range.unit);
      } else {
        nowFrom = `DATE ${text(range.from)}`;
        nowTo = `DATE ${text(range.to)}`;
        const whole = range.from.endsWith('-01') && new Date(Date.parse(range.to) + 86_400_000).getUTCDate() === 1;
        const [a, b] = [new Date(range.from), new Date(Date.parse(range.to) + 86_400_000)];
        back = whole ? interval((b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth(), 'month') : interval((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 + 1, 'day');
      }
      if (plan.compare) {
        if (plan.compare === 'year_before') back = range.kind === 'relative' && range.unit === 'week' ? "interval '364 days'" : "interval '1 year'";
        const running = `(${nowFrom} <= ${t} AND ${t} < ${nowTo})`;
        // The day after the end moves better than the end: 28 February goes with 29 or 31 of another month.
        const wholeEnd = `(((${nowTo} + 1) - ${back})::date - 1)`;
        const end = `(CASE WHEN extract(day from ${nowFrom}) = 1 AND extract(day from ${nowTo} + 1) = 1 THEN ${wholeEnd} ELSE (${nowTo} - ${back})::date END)`;
        beforeFrom = `(${nowFrom} - ${back})::date`;
        beforeTo = `(CASE WHEN ${running} THEN LEAST((${t} - ${back})::date, ${end}) ELSE ${end} END)`;
        nowTo = `(CASE WHEN ${running} THEN ${t} ELSE ${nowTo} END)`;
      }
    }
    const where = plan.filters.map((filter) => this.#filter(filter, col(filter.column)));
    const value = part.op === 'count' ? null : col(part.column);
    if (value) where.push(`${value} IS NOT NULL`);
    const mixed = part.op !== 'count' && part.op !== 'count_distinct' && Boolean(this.#columns.get(part.column)?.currencies);
    const currency = part.op === 'count' || part.op === 'count_distinct' ? 'NULL::text' : `${id(tableOf(part.column))}.${id(`${part.column} currency`)}`;
    if (mixed) where.push(`${currency} IS NOT NULL`);
    if (plan.time) where.push(`${col(plan.time.column)} IS NOT NULL`);
    for (const group of plan.groupBy) if (group.by !== 'column') where.push(`${col(group.column)} IS NOT NULL`);

    const aggregate = { count: 'count(*)', sum: `sum(${value})`, average: `sum(${value})`, min: `min(${value})`, max: `max(${value})`, count_distinct: `count(DISTINCT ${value})` }[part.op];
    const query = (side: 'now' | 'before'): string => {
      const [a, b] = side === 'now' ? ['r.now_from', 'r.now_to'] : ['r.before_from', 'r.before_to'];
      const inside = plan.time ? [`${col(plan.time.column)} BETWEEN ${a} AND ${b}`] : [];
      const keys = plan.groupBy.map((group) => this.#key(group, col(group.column), side, plan, trunc, back));
      const list = keys.map((key, i) => `${key} AS k${i}`).join(', ');
      return `SELECT '${side}' AS side, ${currency} AS currency, GROUPING(${keys.length ? keys.join(', ') : currency}) AS totals, ${keys.length ? `${list}, ` : ''}${aggregate}::text AS value, count(*)::int AS n, array_to_string(array_agg(${id(base)}._row ORDER BY ${id(base)}._row), ',') AS rows
        FROM ${from}, (SELECT ${nowFrom} AS now_from, ${nowTo} AS now_to, ${beforeFrom} AS before_from, ${beforeTo} AS before_to) r
        ${[...where, ...inside].length ? `WHERE ${[...where, ...inside].join(' AND ')}` : ''}
        GROUP BY GROUPING SETS ((${[currency, ...keys].join(', ')})${keys.length ? `, (${currency})` : ''})`;
    };
    const found: Verdict[] = [];
    for (const side of plan.compare ? (['now', 'before'] as const) : (['now'] as const)) {
      const { rows } = await this.#db.query<Record<string, unknown>>(query(side));
      for (const row of rows) {
        const keys = plan.groupBy.map((_, i) => (row[`k${i}`] === null ? '∅' : String(row[`k${i}`])));
        found.push({ key: plan.groupBy.length === 0 || Number(row['totals']) > 0 ? 'total' : JSON.stringify(keys), side, currency: row['currency'] as string | null, value: row['value'] as string | null, count: Number(row['n']), rows: String(row['rows']) });
      }
    }
    return found;
  }

  #key(group: GroupBy, column: string, side: 'now' | 'before', plan: Plan, trunc: (period: string, day: string) => string, back: string): string {
    if (group.by === 'column') return `${column}::text`;
    if (group.by === 'weekday') return `extract(dow from ${column})::int::text`;
    if (side === 'now' || plan.time?.column !== group.column) return `${trunc(group.period, column)}::text`;
    // A day goes with the one in the same place, and a longer period with the same one moved forward.
    if (group.period === 'day') return `LEAST(r.now_from + (${column} - r.before_from), r.now_to)::text`;
    return `${trunc(group.period, `(${column} + ${back})::date`)}::text`;
  }

  #filter(filter: Filter, column: string): string {
    const type = this.#columns.get(filter.column)?.type ?? 'text';
    const value = (one: FilterValue): string => `${text(String(one))}::${TYPES[type]}`;
    const test = ((): string => {
      switch (filter.op) {
        case 'equals': return `${column} = ${value(filter.value)}`;
        case 'one_of': return `${column} IN (${filter.values.map(value).join(', ')})`;
        case 'contains': return `position(lower(${text(filter.text)} COLLATE "und-x-icu") in lower(${column} COLLATE "und-x-icu")) > 0`;
        case 'between': return [filter.min !== null ? `${column} >= ${value(filter.min)}` : '', filter.max !== null ? `${column} <= ${value(filter.max)}` : ''].filter(Boolean).join(' AND ');
        case 'weekday': return `extract(dow from ${column})::int IN (${filter.days.join(', ')})`;
        case 'empty': return `${column} IS NULL`;
      }
    })();
    return filter.not ? `NOT COALESCE((${test}), false)` : `COALESCE((${test}), false)`;
  }

  /** The table and everything it reaches, always through the nearest way. */
  #from(base: TableId): string {
    let sql = `${id(this.#schema)}.${id(base)}`;
    const reached = [base];
    for (const at of reached) {
      for (const join of this.#joins) {
        const to = tableOf(join.to);
        if (tableOf(join.from) !== at || reached.includes(to)) continue;
        reached.push(to);
        sql += ` LEFT JOIN ${id(this.#schema)}.${id(to)} ON ${id(at)}.${id(join.from)} = ${id(to)}.${id(join.to)}`;
      }
    }
    return sql;
  }
}

/** The key of a group of the engine, written like the referee does. */
export function keyText(key: GroupKey): string {
  switch (key.kind) {
    case 'empty': return '∅';
    case 'text':
    case 'number': return key.text;
    case 'boolean': return String(key.value);
    case 'period': return key.from;
    case 'weekday': return String(key.day);
  }
}
