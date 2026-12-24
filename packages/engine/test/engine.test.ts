import type { Column, Dataset, Join, PlanInput, Result } from '@ayb/contracts';
import { add, compare, decimalToString, parseIso, round, toIso, ZERO, type Fraction } from '@ayb/exact';
import { describe, expect, it } from 'vitest';
import { createEngine } from '../src/index.ts';
import { randomData } from './random-plans.ts';

const day = (iso: string | null): number | null => (iso === null ? null : parseIso(iso));
function column(ref: string, type: Column['type'], cells: Column['cells'], extra: Partial<Column> = {}): Column {
  return { ref, name: ref, position: 0, type, scale: 0, currency: null, currencies: null, cells, times: null, unread: {}, ...extra };
}
/** date, item, cents, paid. */
type Row = [string | null, string | null, bigint | null, boolean?];
function sales(rows: Row[], currencies: (string | null)[] | null = null): Dataset {
  return {
    name: 'test', issues: [], tables: [{
      id: 's', name: 'S', headerRow: 1, rowNumbers: rows.map((_, i) => i + 2), columns: [
        column('s.date', 'date', rows.map((row) => day(row[0]))),
        column('s.item', 'text', rows.map((row) => row[1])),
        column('s.total', 'money', rows.map((row) => row[2]), { scale: 2, currency: currencies ? null : 'USD', currencies }),
        column('s.paid', 'boolean', rows.map((row) => row[3] ?? null)),
      ],
    }],
  };
}
const SUM = { op: 'sum', column: 's.total' } as const;
function run(data: Dataset, plan: Omit<PlanInput, 'version'>, today = '2026-03-15', joins: Join[] = []): Result {
  const outcome = createEngine(data, joins).run({ version: 1, ...plan }, today);
  if (!outcome.ok) throw new Error(JSON.stringify(outcome.problems));
  return outcome.result;
}
const money = (value: Fraction | null | undefined): string | null => (value ? decimalToString(round(value, 2)) : null);
const groups = (result: Result): string[] => (result.blocks[0]?.groups ?? []).map((group) => `${group.keys.map((key) => (key.kind === 'text' || key.kind === 'number' ? key.text : key.kind === 'period' ? key.from : key.kind === 'weekday' ? key.day : key.kind === 'boolean' ? key.value : '∅')).join('+')}=${money(group.now.value)}`);

const BASIC = sales([
  ['2026-01-10', 'Tea', 300n], ['2026-01-31', 'Latte', 450n], ['2026-02-03', 'Tea', 300n], ['2026-02-20', 'Latte', 900n],
  ['2026-03-02', 'Tea', 600n], ['2026-03-14', null, 100n], [null, 'Tea', 5000n], ['2026-03-15', 'Latte', null],
]);

describe('every value carries its rows', () => {
  it('a sum, a group and what was left out', () => {
    const result = run(BASIC, { measure: SUM, groupBy: [{ by: 'column', column: 's.item' }] });
    expect(groups(result)).toEqual(['Tea=62.00', 'Latte=13.50', '∅=1.00']);
    expect(result.blocks[0]?.groups[0]?.now.rows).toEqual([{ table: 's', rows: [2, 4, 6, 8] }]);
    expect(result.leftOut).toEqual([{ why: 'no_value', column: 's.total', rows: { table: 's', rows: [9] } }]);
  });

  it('a ratio has the rows of the top and of the bottom', () => {
    const result = run(BASIC, { measure: { op: 'ratio', top: SUM, bottom: { op: 'count', table: 's' } } });
    const total = result.blocks[0]?.total;
    expect(total?.parts.map((part) => part.rows[0]?.rows)).toEqual([[2, 3, 4, 5, 6, 7, 8], [2, 3, 4, 5, 6, 7, 8, 9]]);
    expect(total?.rows[0]?.rows).toHaveLength(8);
    expect(result.blocks[0]?.unit).toMatchObject({ kind: 'money', currency: 'USD' });
  });

  it('added by hand, they give the cell, and the groups give the total', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const { data } = randomData(seed);
      const engine = createEngine(data, []);
      const [table] = data.tables;
      const units = table?.columns.find((one) => one.ref === 'sales.units');
      for (const groupBy of [{ by: 'column', column: 'sales.who' }, { by: 'weekday', column: 'sales.day' }, { by: 'period', column: 'sales.day', period: 'month' }] as const) {
        const outcome = engine.run({ version: 1, measure: { op: 'sum', column: 'sales.units' }, groupBy: [groupBy] }, '2026-06-01');
        if (!outcome.ok || !table) throw new Error('refused');
        const [block] = outcome.result.blocks;
        let all: Fraction = ZERO;
        for (const group of block?.groups ?? []) {
          const byHand = (group.now.rows[0]?.rows ?? []).reduce((sum, row) => sum + ((units?.cells[table.rowNumbers.indexOf(row)] as bigint | null) ?? 0n), 0n);
          expect(group.now.value).toEqual({ n: byHand, d: 1n });
          all = add(all, group.now.value ?? ZERO);
        }
        expect(compare(all, block?.total.value ?? ZERO)).toBe(0);
      }
    }
  });
});

describe('time', () => {
  it('dates after today, as due dates are: the month is counted whole, and nobody says that it ends today', () => {
    const data = sales([['2026-03-02', 'a', 100n], ['2026-03-28', 'a', 700n], ['2026-04-05', 'a', 1n]]);
    const month = { column: 's.date', range: { kind: 'relative', unit: 'month', from: 0, to: 0 } } as const;
    const result = run(data, { measure: SUM, time: month });
    expect([money(result.blocks[0]?.total.value), result.soFar]).toEqual(['8.00', null]);
    const months = run(data, { measure: SUM, groupBy: [{ by: 'period', column: 's.date', period: 'month' }] });
    expect(months.blocks[0]?.groups.map((group) => group.incomplete)).toEqual([false, false]);
    // Against another month, both stop on the same day, and it is said.
    expect(run(data, { measure: SUM, time: month, compare: 'previous_period' }).soFar).toEqual({ from: '2026-03-01', to: '2026-03-15' });
  });

  it('compares half a month with the same half of the one before', () => {
    const data = sales([['2026-02-05', 'a', 100n], ['2026-02-15', 'a', 200n], ['2026-02-16', 'a', 9900n], ['2026-03-15', 'a', 700n]]);
    const result = run(data, { measure: SUM, time: { column: 's.date', range: { kind: 'relative', unit: 'month', from: 0, to: 0 } }, compare: 'previous_period' });
    expect(result).toMatchObject({ span: { from: '2026-03-01', to: '2026-03-31' }, soFar: { from: '2026-03-01', to: '2026-03-15' }, spanBefore: { from: '2026-02-01', to: '2026-02-15' } });
    expect([money(result.blocks[0]?.total.value), money(result.blocks[0]?.before?.value)]).toEqual(['7.00', '3.00']);
  });

  it.each([
    ['last month seen from 31 March', '2026-03-31', { kind: 'relative', unit: 'month', from: -1, to: -1 }, 'previous_period', '2026-02-01 2026-02-28', '2026-01-01 2026-01-31'],
    ['a month of 31 days that is at day 30', '2026-03-30', { kind: 'relative', unit: 'month', from: 0, to: 0 }, 'previous_period', '2026-03-01 2026-03-31', '2026-02-01 2026-02-28'],
    ['a leap February against a normal one', '2025-03-10', { kind: 'relative', unit: 'month', from: -1, to: -1 }, 'year_before', '2025-02-01 2025-02-28', '2024-02-01 2024-02-29'],
    ['a week against the same week of last year', '2026-03-11', { kind: 'relative', unit: 'week', from: -1, to: -1 }, 'year_before', '2026-03-02 2026-03-08', '2025-03-03 2025-03-09'],
    ['ten loose days', '2026-06-01', { kind: 'absolute', from: '2026-03-05', to: '2026-03-14' }, 'previous_period', '2026-03-05 2026-03-14', '2026-02-23 2026-03-04'],
    ['a whole quarter written by hand', '2026-06-01', { kind: 'absolute', from: '2026-01-01', to: '2026-03-31' }, 'previous_period', '2026-01-01 2026-03-31', '2025-10-01 2025-12-31'],
  ] as const)('%s', (_name, today, range, compareWith, now, before) => {
    const result = run(BASIC, { measure: SUM, time: { column: 's.date', range }, compare: compareWith }, today);
    expect([`${result.span?.from} ${result.span?.to}`, `${result.spanBefore?.from} ${result.spanBefore?.to}`]).toEqual([now, before]);
  });

  it('fills the empty months with zero, and marks the one that is not over', () => {
    const data = sales([['2025-11-10', 'a', 100n], ['2026-02-15', 'a', 200n], ['2026-03-02', 'a', 300n]]);
    const result = run(data, { measure: SUM, groupBy: [{ by: 'period', column: 's.date', period: 'month' }] });
    expect(groups(result)).toEqual(['2025-11-01=1.00', '2025-12-01=0.00', '2026-01-01=0.00', '2026-02-01=2.00', '2026-03-01=3.00']);
    expect(result.blocks[0]?.groups.map((group) => group.incomplete)).toEqual([false, false, false, false, true]);
  });

  it('does not invent the weeks that have not come', () => {
    const data = sales([['2026-01-05', 'a', 100n], ['2026-01-20', 'a', 200n]]);
    const result = run(data, { measure: SUM, time: { column: 's.date', range: { kind: 'relative', unit: 'year', from: 0, to: 0 } }, groupBy: [{ by: 'period', column: 's.date', period: 'month' }] }, '2026-03-15');
    expect(groups(result)).toEqual(['2026-01-01=3.00', '2026-02-01=0.00', '2026-03-01=0.00']);
  });

  it('shows the seven days of the week, from the one it starts', () => {
    const outcome = createEngine(BASIC, [], { weekStart: 0 }).run({ version: 1, measure: SUM, groupBy: [{ by: 'weekday', column: 's.date' }] }, '2026-03-15');
    if (!outcome.ok) throw new Error('refused');
    expect(outcome.result.blocks[0]?.groups.map((group) => (group.keys[0]?.kind === 'weekday' ? group.keys[0].day : null))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(outcome.result.leftOut[0]).toEqual({ why: 'no_date', column: 's.date', rows: { table: 's', rows: [8] } });
  });

  it('lines up this year with the last one, month by month', () => {
    const data = sales([['2025-01-10', 'a', 100n], ['2025-02-10', 'a', 200n], ['2026-01-10', 'a', 300n], ['2026-02-10', 'a', 400n]]);
    const result = run(data, { measure: SUM, time: { column: 's.date', range: { kind: 'absolute', from: '2026-01-01', to: '2026-02-28' } }, groupBy: [{ by: 'period', column: 's.date', period: 'month' }], compare: 'year_before' });
    expect(result.blocks[0]?.groups.map((group) => [money(group.now.value), money(group.before?.value)])).toEqual([['3.00', '1.00'], ['4.00', '2.00']]);
  });
});

describe('order and limit', () => {
  const ties = sales([['2026-01-01', 'c', 100n], ['2026-01-01', 'a', 100n], ['2026-01-01', 'b', 100n], ['2026-01-01', 'd', 500n], ['2026-01-01', null, 100n]]);
  it('ties go by name, and the empty one last', () => {
    expect(groups(run(ties, { measure: SUM, groupBy: [{ by: 'column', column: 's.item' }] }))).toEqual(['d=5.00', 'a=1.00', 'b=1.00', 'c=1.00', '∅=1.00']);
    expect(groups(run(ties, { measure: SUM, groupBy: [{ by: 'column', column: 's.item' }], sort: { by: 'group', direction: 'desc' } }))).toEqual(['d=5.00', 'c=1.00', 'b=1.00', 'a=1.00', '∅=1.00']);
  });
  it('a limit larger than the groups shows them all, and the count says how many there were', () => {
    const many = run(ties, { measure: SUM, groupBy: [{ by: 'column', column: 's.item' }], limit: 50 });
    expect(many.blocks[0]?.groups).toHaveLength(5);
    const few = run(ties, { measure: SUM, groupBy: [{ by: 'column', column: 's.item' }], limit: 2 });
    expect([groups(few), few.blocks[0]?.groupCount, money(few.blocks[0]?.total.value)]).toEqual([['d=5.00', 'a=1.00'], 5, '9.00']);
  });
  it('the top products of each month are the same products in every month', () => {
    const data = sales([['2026-01-01', 'a', 100n], ['2026-01-01', 'b', 900n], ['2026-02-01', 'a', 1000n], ['2026-02-01', 'c', 200n]]);
    const plan = { measure: SUM, groupBy: [{ by: 'period', column: 's.date', period: 'month' }, { by: 'column', column: 's.item' }], limit: 2 } as const;
    expect(groups(run(data, { ...plan, groupBy: [...plan.groupBy] }, '2026-02-10'))).toEqual(['2026-01-01+a=1.00', '2026-01-01+b=9.00', '2026-02-01+a=10.00', '2026-02-01+b=0.00']);
  });
});

describe('very few rows', () => {
  it.each([[0, '0.00', null], [1, '3.00', '3.00']] as const)('%s rows', (count, sum, average) => {
    const data = sales((BASIC.tables[0]?.rowNumbers ?? []).slice(0, count).map((): Row => ['2026-01-10', 'Tea', 300n]));
    expect(money(run(data, { measure: SUM }).blocks[0]?.total.value)).toBe(sum);
    expect(money(run(data, { measure: { op: 'average', column: 's.total' } }).blocks[0]?.total.value)).toBe(average);
    expect(run(data, { measure: { op: 'ratio', top: SUM, bottom: SUM } }).blocks[0]?.total.value ?? null).toEqual(count ? { n: 1n, d: 1n } : null);
    expect(run(data, { measure: SUM, groupBy: [{ by: 'column', column: 's.item' }] }).blocks[0]?.groups).toHaveLength(count);
  });
});

describe('two currencies', () => {
  const data = sales([['2026-01-01', 'a', 100n], ['2026-01-02', 'b', 200n], ['2026-01-03', 'a', 400n], ['2026-01-04', 'a', 800n]], ['USD', 'EUR', 'USD', null]);
  it('are never added up', () => {
    const result = run(data, { measure: SUM });
    expect(result.blocks.map((block) => [block.unit.currency, money(block.total.value)])).toEqual([['USD', '5.00'], ['EUR', '2.00']]);
    expect(result.leftOut).toEqual([{ why: 'no_currency', column: 's.total', rows: { table: 's', rows: [5] } }]);
  });
  it('are not divided by the count of all the rows', () => {
    const outcome = createEngine(data, []).run({ version: 1, measure: { op: 'ratio', top: SUM, bottom: { op: 'count', table: 's' } } }, '2026-03-01');
    expect(outcome).toEqual({ ok: false, problems: [{ code: 'currencies_in_ratio', about: 's.total' }] });
  });
});

describe('sheets that meet', () => {
  const data: Dataset = {
    name: 'x', issues: [], tables: [
      { id: 'inv', name: 'Inv', headerRow: 1, rowNumbers: [2, 3, 4], columns: [column('inv.no', 'text', ['A', 'B', 'C']), column('inv.who', 'text', ['Ana', 'Ana', 'Leo']), column('inv.total', 'money', [1000n, 2000n, 4000n], { scale: 2, currency: 'USD' })] },
      { id: 'pay', name: 'Pay', headerRow: 1, rowNumbers: [2, 3, 4, 5], columns: [column('pay.no', 'text', ['A', 'A', 'C', 'Z']), column('pay.total', 'money', [300n, 200n, 4000n, 50n], { scale: 2, currency: 'USD' })] },
    ],
  };
  const joins: Join[] = [{ from: 'pay.no', to: 'inv.no', unmatched: [5] }];
  const owed = { op: 'difference', left: { op: 'sum', column: 'inv.total' }, right: { op: 'sum', column: 'pay.total' } } as const;
  it('tell what each one still owes, without counting an invoice twice', () => {
    expect(groups(run(data, { measure: owed, groupBy: [{ by: 'column', column: 'inv.who' }] }, '2026-01-01', joins))).toEqual(['Ana=25.00', 'Leo=0.00', '∅=-0.50']);
  });
  it('do not go backwards: an invoice does not have one payment', () => {
    const outcome = createEngine(data, joins).run({ version: 1, measure: { op: 'sum', column: 'inv.total' }, filters: [{ op: 'equals', column: 'pay.no', value: 'A' }] }, '2026-01-01');
    expect(outcome).toEqual({ ok: false, problems: [{ code: 'not_joined', about: 'pay.no' }] });
  });
});

describe('plans that make no sense', () => {
  it.each<[string, object, string, string]>([
    ['an unknown column', { measure: { op: 'sum', column: 's.nope' } }, 'unknown_column', 's.nope'],
    ['a column called like something of JavaScript', { measure: { op: 'sum', column: 's.constructor' } }, 'unknown_column', 's.constructor'],
    ['an unknown table', { measure: { op: 'count', table: 'nope' } }, 'unknown_table', 'nope'],
    ['adding up names', { measure: { op: 'sum', column: 's.item' } }, 'not_a_number', 's.item'],
    ['the average of a date', { measure: { op: 'average', column: 's.date' } }, 'not_a_number', 's.date'],
    ['money minus a count', { measure: { op: 'difference', left: SUM, right: { op: 'count', table: 's' } } }, 'units_do_not_match', 's'],
    ['a time range over names', { measure: SUM, time: { column: 's.item', range: { kind: 'relative', unit: 'month', from: 0, to: 0 } } }, 'not_a_date', 's.item'],
    ['months of names', { measure: SUM, groupBy: [{ by: 'period', column: 's.item', period: 'month' }] }, 'period_needs_date', 's.item'],
    ['an amount that is a word', { measure: SUM, filters: [{ op: 'equals', column: 's.total', value: 'much' }] }, 'wrong_value', 'much'],
    ['a yes or no that is a word', { measure: SUM, filters: [{ op: 'equals', column: 's.paid', value: 'yes' }] }, 'wrong_value', 'yes'],
    ['a range of names', { measure: SUM, filters: [{ op: 'between', column: 's.item', min: 'a', max: null }] }, 'wrong_value', 'a'],
    ['weeks of a month against another month', { measure: SUM, time: { column: 's.date', range: { kind: 'relative', unit: 'month', from: -1, to: -1 } }, groupBy: [{ by: 'period', column: 's.date', period: 'week' }], compare: 'previous_period' }, 'uneven_periods', 's.date'],
  ])('%s', (_name, plan, code, about) => {
    expect(createEngine(BASIC, []).run({ version: 1, ...plan }, '2026-03-15')).toEqual({ ok: false, problems: [{ code, about }] });
  });

  it('anything that is not a plan', () => {
    for (const input of [null, 'sum', [], { version: 1 }, { version: 1, measure: SUM, sql: 'drop' }]) {
      expect(createEngine(BASIC, []).run(input, '2026-03-15')).toMatchObject({ ok: false, problems: [{ code: 'not_a_plan' }] });
    }
  });
});

describe('first and last', () => {
  it('knows the day of the first sale', () => {
    const [block] = run(BASIC, { measure: { op: 'min', column: 's.date' } }).blocks;
    expect([block?.unit.kind, toIso(Number(block?.total.value?.n))]).toEqual(['date', '2026-01-10']);
  });
});

describe('speed', () => {
  it('answers over 100 000 rows in less than 300 ms', () => {
    const size = 100_000;
    const list = <T>(make: (i: number) => T): T[] => Array.from({ length: size }, (_, i) => make(i));
    const data: Dataset = {
      name: 'big', issues: [], tables: [{
        id: 's', name: 'S', headerRow: 1, rowNumbers: list((i) => i + 2), columns: [
          column('s.date', 'date', list((i) => 20000 + (i % 700))), column('s.item', 'text', list((i) => `Product ${(i * 7) % 300}`)),
          column('s.total', 'money', list((i) => BigInt((i * 37) % 90_000)), { scale: 2, currency: 'USD' }), column('s.cost', 'money', list((i) => BigInt((i * 13) % 50_000)), { scale: 2, currency: 'USD' }),
        ],
      }],
    };
    const plans: Record<string, Omit<PlanInput, 'version'>> = {
      'top products': { measure: SUM, groupBy: [{ by: 'column', column: 's.item' }], limit: 5 },
      'by month against last year': { measure: SUM, time: { column: 's.date', range: { kind: 'absolute', from: '2026-01-01', to: '2026-06-30' } }, groupBy: [{ by: 'period', column: 's.date', period: 'month' }], compare: 'year_before' },
      'margin by product, filtered': { measure: { op: 'ratio', top: { op: 'difference', left: SUM, right: { op: 'sum', column: 's.cost' } }, bottom: SUM }, filters: [{ op: 'contains', column: 's.item', text: '1', not: false }], groupBy: [{ by: 'column', column: 's.item' }] },
      'months by product': { measure: SUM, groupBy: [{ by: 'period', column: 's.date', period: 'month' }, { by: 'column', column: 's.item' }], limit: 5 },
    };
    const engine = createEngine(data, []);
    for (const [name, plan] of Object.entries(plans)) {
      const times = [0, 1, 2].map(() => {
        const start = performance.now();
        const outcome = engine.run({ version: 1, ...plan }, '2026-07-01');
        if (!outcome.ok) throw new Error(JSON.stringify(outcome.problems));
        return performance.now() - start;
      });
      console.log(`${name}: ${times.map((time) => Math.round(time)).join(', ')} ms`);
      expect(times[0]).toBeLessThan(300);
    }
  });
});
