import { PGlite } from '@electric-sql/pglite';
import { partsOf, Result, type Block, type Dataset, type Join, type Plan, type SimpleMeasure, type Value } from '@ayb/contracts';
import { compare, divide, fromDecimal, parseDecimal, subtract, type Fraction, type WeekStart } from '@ayb/exact';
import { understand } from '@ayb/meaning';
import { makeSample, SAMPLE_IDS } from '@ayb/samples';
import { readFile } from '@ayb/table';
import { writeXlsx } from '@ayb/writer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createEngine } from '../src/index.ts';
import { dice, randomData, randomPlan } from './random-plans.ts';
import { keyText, Referee, type Verdict } from './referee.ts';

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
}, 60_000);
afterAll(() => db.close());

const number = (text: string): Fraction => {
  const value = parseDecimal(text);
  if (!value) throw new Error(text);
  return fromDecimal(value);
};
const same = (a: Fraction | null, b: Fraction | null): boolean => (a === null || b === null ? a === b : compare(a, b) === 0);

/** One simple value of the engine against what the database said. */
function comparePart(part: SimpleMeasure, value: Pick<Value, 'value' | 'rows'>, verdict: Verdict | undefined, where: string): void {
  const rows = value.rows[0]?.rows ?? [];
  if (rows.join(',') !== (verdict?.rows ?? '')) throw new Error(`${where}: rows ${rows.slice(0, 20).join(',')} and the referee says ${verdict?.rows.slice(0, 100)}`);
  if (part.op === 'min' || part.op === 'max' || part.op === 'average') {
    const expected = !verdict || verdict.value === null ? null
      : part.op === 'average' ? divide(number(verdict.value), number(String(verdict.count)))
        : number(verdict.value);
    if (!same(value.value, expected)) throw new Error(`${where}: ${part.op} ${String(value.value?.n)}/${String(value.value?.d)} and the referee says ${verdict?.value}`);
    return;
  }
  if (!same(value.value, number(verdict?.value ?? '0'))) throw new Error(`${where}: ${part.op} ${String(value.value?.n)}/${String(value.value?.d)} and the referee says ${verdict?.value}`);
}

/** The whole measure, put together again from its parts. */
function expected(plan: Plan, values: (Fraction | null)[]): Fraction | null {
  const { measure } = plan;
  const minus = (a: Fraction | null | undefined, b: Fraction | null | undefined): Fraction | null => (a && b ? subtract(a, b) : null);
  if (measure.op === 'difference') return minus(values[0], values[1]);
  if (measure.op === 'share') return values[0] && values[1] ? divide(values[0], values[1]) : null;
  if (measure.op !== 'ratio') return values[0] ?? null;
  const top = measure.top.op === 'difference' ? minus(values[0], values[1]) : (values[0] ?? null);
  const bottom = values.at(-1) ?? null;
  return top && bottom ? divide(top, bottom) : null;
}

async function check(referee: Referee, data: Dataset, joins: readonly Join[], input: unknown, today: string, weekStart: WeekStart): Promise<boolean> {
  const engine = createEngine(data, joins, { weekStart });
  const outcome = engine.run(input, today);
  if (!outcome.ok) return false;
  const { result } = outcome;
  const { plan } = result;
  expect(Result.safeParse(result).error).toBeUndefined();
  // Everything, before cutting: then the limit must be the beginning of it.
  const whole = plan.limit === null ? outcome : engine.run({ ...plan, limit: null }, today);
  if (!whole.ok) throw new Error('The limit cannot decide whether a plan runs');
  const parts = partsOf(plan.measure);
  const verdicts = await referee.judge(plan, today, weekStart);

  const isMoney = (part: SimpleMeasure): boolean => part.op !== 'count' && part.op !== 'count_distinct' && data.tables.some((table) => table.columns.some((column) => column.ref === part.column && column.type === 'money'));
  const find = (i: number, block: Block, side: 'now' | 'before', key: string): Verdict | undefined =>
    verdicts[i]?.find((one) => one.side === side && one.key === key && (!isMoney(parts[i] as SimpleMeasure) || one.currency === block.currency));
  const checkValue = (value: Value, block: Block, side: 'now' | 'before', key: string): void => {
    const pieces = parts.length === 1 ? [value] : value.parts;
    expect(pieces).toHaveLength(parts.length);
    parts.forEach((part, i) => comparePart(part, pieces[i] as Value, find(i, block, side, key), `${side} ${key}`));
    if (!same(value.value, expected(plan, pieces.map((piece) => piece.value)))) throw new Error(`${side} ${key}: the parts do not give the whole`);
  };

  // No currency of the database is missing.
  const currencies = new Set(verdicts.flatMap((list, i) => (isMoney(parts[i] as SimpleMeasure) ? list.map((one) => one.currency) : [])));
  for (const currency of currencies) expect(whole.result.blocks.map((block) => block.currency)).toContain(currency);

  for (const block of whole.result.blocks) {
    checkValue(block.total, block, 'now', 'total');
    if (plan.compare) checkValue(block.before as Value, block, 'before', 'total');
    const seen = new Set<string>();
    for (const group of block.groups) {
      const key = JSON.stringify(group.keys.map(keyText));
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      checkValue(group.now, block, 'now', key);
      if (plan.compare) checkValue(group.before as Value, block, 'before', key);
    }
    // And no group either.
    if (plan.groupBy.length > 0) {
      verdicts.forEach((list, i) => list.forEach((one) => {
        if (one.key !== 'total' && (!isMoney(parts[i] as SimpleMeasure) || one.currency === block.currency) && !seen.has(one.key)) throw new Error(`Missing group ${one.key}`);
      }));
    }
    if (plan.groupBy.length === 1) {
      const limited = result.blocks.find((one) => one.currency === block.currency);
      expect(limited?.groups).toEqual(block.groups.slice(0, plan.limit ?? undefined));
      if (plan.sort && plan.sort.by !== 'group') {
        const { by, direction } = plan.sort;
        const measured = block.groups.map((group) => (by === 'value' ? group.now.value : group.now.value && group.before?.value ? subtract(group.now.value, group.before.value) : null));
        measured.slice(1).forEach((value, i) => {
          const previous = measured[i];
          if (!value) return;
          if (!previous) throw new Error('Something without value goes before something with it');
          const order = compare(previous, value);
          if (direction === 'asc' ? order > 0 : order < 0) throw new Error('Out of order');
        });
      }
    }
  }
  return true;
}

async function run(referee: Referee, data: Dataset, joins: readonly Join[], seed: number, wanted: number, days: readonly string[]): Promise<number> {
  const random = dice(seed);
  let checked = 0;
  for (let tries = 0; checked < wanted && tries < wanted * 6; tries++) {
    const plan = randomPlan(data, joins, random);
    const today = random.pick(days);
    const weekStart = random.pick([1, 1, 0, 6] as const);
    try {
      if (await check(referee, data, joins, plan, today, weekStart)) checked++;
    } catch (error) {
      throw new Error(`${(error as Error).message}\nseed ${seed}, today ${today}, week from ${weekStart}, plan ${JSON.stringify(plan)}`, { cause: error });
    }
  }
  return checked;
}

describe('the referee: the same plans in a real database', () => {
  const DAYS = ['2026-12-13', '2026-12-13', '2026-03-31', '2026-02-28', '2026-06-15', '2026-01-01'];

  it.each(SAMPLE_IDS)('agrees on 300 plans over the %s', async (id) => {
    const outcome = readFile(writeXlsx(makeSample(id, 'en').sheets), 'sample.xlsx');
    if (!outcome.ok) throw new Error(outcome.problem);
    const { joins } = understand(outcome.data);
    const referee = await Referee.load(db, id, outcome.data, joins);
    expect(await run(referee, outcome.data, joins, 100, 300, DAYS)).toBe(300);
  }, 600_000);

  it('agrees on 1600 plans over 40 random pairs of tables', async () => {
    let checked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { data, joins } = randomData(seed);
      const referee = await Referee.load(db, `random${seed}`, data, joins);
      checked += await run(referee, data, joins, seed * 7, 40, DAYS);
    }
    console.log(`Plans on random tables: ${checked}`);
    expect(checked).toBe(1600);
  }, 600_000);
});
