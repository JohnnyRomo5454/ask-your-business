import { Answer, Plan, type Language, type PlanInput, type Reply, type Result } from '@ayb/contracts';
import { parseIso, toYmd, type Fraction } from '@ayb/exact';
import { SAMPLE_IDS } from '@ayb/samples';
import { describe, expect, it } from 'vitest';
import { answerWithRules } from '../../ask/src/index.ts';
import { readCases } from '../../ask/test/evals/read.ts';
import { composeAnswer, Lookup, planToDraw, rowsToCsv, show, ticksFor, weeklyReport } from '../src/index.ts';
import { sampleWorld, smallWorld, TODAY, type World } from './world.ts';

function answer(world: World, input: Omit<PlanInput, 'version'>, language: Language = 'en', today = TODAY): { answer: Answer; result: Result } {
  const plan = Plan.parse({ version: 1, ...input });
  const result = world.run(planToDraw(plan, new Lookup(world.catalog)), today);
  const made = composeAnswer({ plan, result, catalog: world.catalog, language });
  expect(Answer.safeParse(made).error).toBeUndefined();
  return { answer: made, result };
}
const first = (world: World, input: Omit<PlanInput, 'version'>, language: Language = 'en', today = TODAY) => {
  const [block] = answer(world, input, language, today).answer.blocks;
  if (!block) throw new Error('no block');
  return block;
};

/** Every number that a result allows somebody to say: its values, their differences and their shares. */
function allowed(result: Result): number[] {
  const numbers = new Set<number>([60]);
  const real = (value: Fraction | null | undefined): number | null => (value ? Number(value.n) / Number(value.d) : null);
  const say = (value: number | null): void => {
    if (value !== null) for (const one of [value, value * 100]) numbers.add(Math.abs(one));
  };
  const day = (iso: string | undefined): void => {
    if (!iso) return;
    const { year, day: d, month } = toYmd(parseIso(iso) ?? 0);
    [year, d, Math.ceil(month / 3)].forEach((one) => numbers.add(one));
  };
  day(result.today);
  for (const span of [result.span, result.soFar, result.spanBefore]) if (span) { day(span.from); day(span.to); }
  for (const left of result.leftOut) numbers.add(left.rows.rows.length);
  for (const filter of result.plan.filters) {
    const values = filter.op === 'equals' ? [filter.value] : filter.op === 'one_of' ? filter.values : filter.op === 'between' ? [filter.min, filter.max] : [];
    for (const value of values) if (typeof value === 'string' && /^\d/.test(value)) { numbers.add(Number(value)); numbers.add(Number(value) % 12 || 12); }
  }
  for (const block of result.blocks) {
    numbers.add(block.groupCount);
    const total = real(block.total.value);
    for (const { now, before, keys } of [{ now: block.total, before: block.before, keys: [] }, ...block.groups]) {
      const [a, b] = [real(now.value), real(before?.value)];
      [a, b, ...now.parts.map((part) => real(part.value))].forEach(say);
      if (a !== null && total) say(a / total);
      if (a !== null && b !== null) { say(a - b); if (b) say((a - b) / b); }
      for (const key of keys) {
        if (key.kind === 'period') { day(key.from); day(key.to); }
        if (key.kind === 'number') { numbers.add(Number(key.text)); numbers.add(Number(key.text) % 12 || 12); numbers.add(0); }
      }
      if (block.unit.kind === 'date' && a !== null) day(new Date(a * 86_400_000).toISOString().slice(0, 10));
    }
  }
  return [...numbers];
}

/** Numbers of a text that are not in the result. `names` are the values of the file, that may have digits. */
function invented(text: string, result: Result, names: readonly string[]): string[] {
  let bare = text;
  for (const name of names) if (/\d/.test(name)) bare = bare.replaceAll(name, '');
  const known = allowed(result);
  return (bare.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).filter((found) => {
    const value = Number(found.replaceAll(',', ''));
    const decimals = found.split('.')[1]?.length ?? 0;
    return !known.some((one) => Math.abs(one - value) <= 0.5 * 10 ** -decimals + 1e-7);
  });
}

describe('no number is invented', () => {
  it.each(['en', 'es', 'fresh-en', 'fresh-es'])('in the answers to %s, choices included', (name) => {
    const language = name.endsWith('es') ? 'es' as const : 'en' as const;
    let previous: Reply | null = null;
    let sentences = 0;
    for (const one of readCases(name, language)) {
      const world = sampleWorld(one.world, language);
      const reply = answerWithRules({ text: one.text, language, catalog: world.catalog, today: TODAY, previous: one.follows && previous?.kind === 'plan' ? previous.plan : null });
      previous = reply;
      const names = world.catalog.tables.flatMap((table) => table.columns.flatMap((column) => [...column.values, column.name]));
      for (const plan of reply.kind === 'plan' ? [reply.plan] : reply.choices.map((choice) => choice.plan)) {
        const { answer: made, result } = answer(world, plan, reply.language);
        for (const block of made.blocks) {
          for (const text of [block.sentence, block.detail ?? '', ...made.notes]) {
            expect([one.text, text, invented(text, result, names)]).toEqual([one.text, text, []]);
            expect(text).not.toMatch(/undefined|null|NaN|\{|\}|,\.|\s{2}/);
          }
          expect(block.sentence).toMatch(/^[\p{Lu}\d$−“«(].*\.$/u);
          sentences++;
        }
      }
    }
    expect(sentences).toBeGreaterThan(25);
  });

  it('and the test would notice one', () => {
    const world = sampleWorld('cafe', 'en');
    const { result } = answer(world, { measure: { op: 'sum', column: 'sales.total' } });
    expect(invented('You sold $48,015.50.', result, [])).toEqual([]);
    expect(invented('You sold $48,015.51, 12.3% more.', result, [])).toEqual(['48,015.51', '12.3']);
  });
});

describe('each part as a percentage of the whole', () => {
  const total = { op: 'sum', column: 'sales.total' } as const;
  it('says the biggest one with its amount, and draws the others with their percentage', () => {
    const cafe = sampleWorld('cafe', 'en');
    const block = first(cafe, { measure: total, groupBy: [{ by: 'column', column: 'sales.product' }], shown: 'share' });
    expect([block.sentence, block.detail]).toEqual(['Avocado toast is 30.1% of what you sold: $14,430.50.', 'Next, Latte: 16.3%.']);
    expect(block.chart.marks.map((mark) => mark.text).slice(0, 3)).toEqual(['30.1%', '16.3%', '9.3%']);
    expect(block.chart.marks.reduce((sum, mark) => sum + Number.parseFloat(mark.text), 0)).toBeCloseTo(100, 0);
  });
  it('in Spanish, only for a time, and with the days and the hours in a sentence', () => {
    const cafe = sampleWorld('cafe', 'es');
    const sum = { op: 'sum', column: 'ventas.total' } as const;
    const november = { column: 'ventas.fecha', range: { kind: 'absolute', from: '2026-11-01', to: '2026-11-30' } } as const;
    expect(first(cafe, { measure: sum, time: november, groupBy: [{ by: 'column', column: 'ventas.categoria' }], shown: 'share' }, 'es').sentence).toBe('Bebidas es el 44.3% de lo que vendiste en noviembre de 2026: $1,725.25.');
    expect(first(cafe, { measure: sum, groupBy: [{ by: 'weekday', column: 'ventas.fecha' }], sort: { by: 'value', direction: 'desc' }, limit: 1, shown: 'share' }, 'es').sentence).toBe('El sábado es el 17.0% de lo que vendiste: $8,181.25.');
    expect(first(cafe, { measure: sum, groupBy: [{ by: 'column', column: 'ventas.hora' }], shown: 'share' }, 'es').sentence).toMatch(/^Lo de las 8:00 es el 27\.9% de lo que vendiste/);
  });
  it('a refund takes away from the whole: the amounts are shown', () => {
    const world = smallWorld([['Date', 'Item', 'Total'], ['2026-12-01', 'Cup', '100'], ['2026-12-02', 'Mug', '-20']]);
    expect(first(world, { measure: { op: 'sum', column: 'things.total' }, groupBy: [{ by: 'column', column: 'things.item' }], shown: 'share' }).sentence).not.toContain('%');
  });
});

const SALES = [['Date', 'Item', 'Total', 'Cost', 'Quantity']];
const sum = { op: 'sum', column: 'things.total' } as const;
const WEEK = { column: 'things.date', range: { kind: 'relative', unit: 'week', from: 0, to: 0 } } as const;

describe('sentences', () => {
  it('an invoice that is due in December is not an invoice of December', () => {
    const say = (language: Language, table: string, due: string): string => first(sampleWorld('builder', language), { measure: { op: 'count', table }, time: { column: due, range: { kind: 'absolute', from: '2026-12-01', to: '2026-12-31' } } }, language, '2026-12-10').sentence;
    expect(say('en', 'invoices', 'invoices.due_date')).toBe('There were 4 invoices due in December 2026.');
    expect(say('es', 'facturas', 'facturas.vencimiento')).toBe('Hubo 4 facturas con vencimiento en diciembre de 2026.');
  });

  it('a part of the whole says of what, and its rows are the ones of the part', () => {
    const share = (language: Language, filters: PlanInput['filters']) => first(sampleWorld('cafe', language), { measure: { op: 'share', of: { op: 'sum', column: language === 'en' ? 'sales.total' : 'ventas.total' } }, filters }, language);
    const latte = share('en', [{ op: 'equals', column: 'sales.product', value: 'Latte' }]);
    expect([latte.headline, latte.sentence, latte.detail]).toEqual(['16.3%', '16.3% of what you sold was Latte.', '$7,847.00 out of $48,015.50.']);
    // The bar is the whole, and the part fills its part.
    expect(latte.chart.marks[0]?.size).toBeCloseTo(0.163, 3);
    expect(latte.rows).toEqual(first(sampleWorld('cafe', 'en'), { measure: { op: 'sum', column: 'sales.total' }, filters: [{ op: 'equals', column: 'sales.product', value: 'Latte' }] }).rows);
    expect(share('es', [{ op: 'equals', column: 'ventas.forma_de_pago', value: 'Tarjeta' }]).sentence).toBe('El 65.5% de lo que vendiste fue con Tarjeta.');
  });

  it('says which days and which hours, after what was sold', () => {
    const say = (language: Language, days: number[], not = false): string => {
      const [table, date, hour, product, total] = language === 'en' ? ['sales', 'date', 'hour', 'product', 'total'] : ['ventas', 'fecha', 'hora', 'producto', 'total'];
      return first(sampleWorld('cafe', language), { measure: { op: 'sum', column: `${table}.${total}` }, filters: [{ op: 'between', column: `${table}.${hour}`, min: null, max: '11' }, { op: 'weekday', column: `${table}.${date}`, days, not }, { op: 'equals', column: `${table}.${product}`, value: 'Latte' }] }, language).sentence.replace(/[$][\d,.]+/, '$');
    };
    expect(say('en', [6, 0])).toBe('You sold $ of Latte on Saturdays and Sundays before 12 pm.');
    expect(say('es', [1, 2, 3, 4, 5])).toBe('Vendiste $ de Latte de lunes a viernes antes de las 12:00.');
    expect(say('es', [0], true)).toBe('Vendiste $ de Latte sin contar los domingos antes de las 12:00.');
  });

  it('two weeks of last year are not a year to compare with', () => {
    const year = { column: 'sales.date', range: { kind: 'relative', unit: 'year', from: 0, to: 0 } } as const;
    const block = first(sampleWorld('cafe', 'en'), { measure: { op: 'sum', column: 'sales.total' }, time: year, compare: 'year_before' }, 'en', '2026-12-13');
    expect(block.detail).toBe('Your file starts on December 1, 2025, so there is not enough to compare with the same days a year before.');
    expect(block.chart.marks[0]?.before).toBeNull();
  });

  it('singular and plural, in both languages', () => {
    const one = smallWorld([...SALES, ['2026-12-10', 'Tea', '$3.00', '$1.00', '1']]);
    const two = smallWorld([...SALES, ['2026-12-10', 'Tea', '$3.00', '$1.00', '1'], ['2026-12-11', 'Tea', '$3.00', '$1.00', '1']]);
    const count = { measure: { op: 'count', table: 'things' } } as const;
    expect([first(one, count), first(two, count), first(one, count, 'es'), first(two, count, 'es')].map((block) => block.sentence)).toEqual(['There was 1 sale.', 'There were 2 sales.', 'Hubo 1 venta.', 'Hubo 2 ventas.']);
    const units = { measure: { op: 'sum', column: 'things.quantity' } } as const;
    expect([first(one, units), first(two, units), first(one, units, 'es')].map((block) => block.sentence)).toEqual(['You sold 1 unit.', 'You sold 2 units.', 'Vendiste 1 unidad.']);
  });

  it('huge, negative and zero', () => {
    const world = smallWorld([...SALES, ['2026-12-10', 'Tea', '$9,007,199,254,740,993.25', '$1.00', '1'], ['2026-12-11', 'Pie', '($250.00)', '$1.00', '1'], ['2026-12-12', 'Cake', '$0.00', '$0.00', '0']]);
    const of = (item: string) => first(world, { measure: sum, filters: [{ op: 'equals', column: 'things.item', value: item }] });
    expect(of('Tea').sentence).toBe('You sold $9,007,199,254,740,993.25 of Tea.');
    expect(of('Pie').sentence).toBe('You sold −$250.00 of Pie.');
    expect(of('Cake').sentence).toBe('You sold $0.00 of Cake.');
    const profit = { op: 'difference', left: sum, right: { op: 'sum', column: 'things.cost' } } as const;
    expect(first(world, { measure: profit, filters: [{ op: 'equals', column: 'things.item', value: 'Pie' }] }).sentence).toBe('You lost $251.00 on Pie, after costs.');
    // A margin over nothing sold has no value, and it says so instead of showing 0 %.
    const margin = first(world, { measure: { op: 'ratio', top: profit, bottom: sum }, filters: [{ op: 'equals', column: 'things.item', value: 'Cake' }] });
    expect([margin.sentence, margin.headline]).toEqual(['There is not enough to calculate that on Cake.', null]);
  });

  it('a percentage over zero is not infinite: there was nothing', () => {
    const world = smallWorld([...SALES, ['2026-12-10', 'Tea', '$3.00', '$1.00', '1'], ['2026-11-01', 'Tea', '$3.00', '$1.00', '1']]);
    expect(first(world, { measure: sum, time: WEEK, compare: 'previous_period' }).detail).toBe('In the week before there was nothing.');
    expect(first(world, { measure: sum, time: WEEK, compare: 'previous_period' }, 'es').detail).toBe('En la semana anterior no hubo nada.');
  });

  it('after the only one that lost money, the next one is not said as another loss', () => {
    const { sentence, detail } = first(sampleWorld('builder', 'en'), { measure: { op: 'difference', left: { op: 'sum', column: 'invoices.amount' }, right: { op: 'sum', column: 'expenses.amount' } }, groupBy: [{ by: 'column', column: 'projects.project' }], sort: { by: 'value', direction: 'asc' }, limit: 5 });
    expect([sentence, detail]).toEqual(['Bakery kitchen lost money: $8,124.00.', 'The rest did not lose money.']);
  });

  it('a week without sales', () => {
    const world = smallWorld([...SALES, ['2026-12-01', 'Tea', '$3.00', '$1.00', '1'], ['2026-11-01', 'Pie', '$3.00', '$1.00', '1']]);
    const block = first(world, { measure: sum, time: WEEK, compare: 'previous_period' });
    expect(block.sentence).toBe('There are no sales from December 7 to 13, 2026.');
    expect(block.detail).toBe('That is 100.0% less than the week before: $3.00.');
    const byItem = first(world, { measure: sum, time: WEEK, groupBy: [{ by: 'column', column: 'things.item' }] });
    expect([byItem.sentence, byItem.chart.kind, byItem.chart.marks]).toEqual(['There are no sales from December 7 to 13, 2026.', 'list', []]);
  });

  it('exactly the same, and tied', () => {
    const world = smallWorld([...SALES, ['2026-12-08', 'Tea', '$3.00', '$1.00', '1'], ['2026-12-01', 'Pie', '$3.00', '$1.00', '1']]);
    expect(first(world, { measure: sum, time: WEEK, compare: 'previous_period' }).detail).toBe('Exactly the same as the week before.');
    expect(first(world, { measure: sum, groupBy: [{ by: 'column', column: 'things.item' }], limit: 1 }).sentence).toBe('Pie and others are tied, with $3.00.');
  });

  it('does not say that something fell when nothing did', () => {
    const world = smallWorld([...SALES, ['2026-12-08', 'Tea', '$5.00', '$1.00', '1'], ['2026-12-01', 'Tea', '$3.00', '$1.00', '1']]);
    expect(first(world, { measure: sum, time: WEEK, compare: 'previous_period', groupBy: [{ by: 'column', column: 'things.item' }], sort: { by: 'change', direction: 'asc' }, limit: 1 }).sentence).toBe('Nothing fell from December 7 to 13, 2026, against the week before.');
  });

  it('from a gain to a loss there is no percentage, only the difference', () => {
    const world = smallWorld([...SALES, ['2026-12-08', 'Tea', '($50.00)', '$1.00', '1'], ['2026-12-01', 'Tea', '$900.00', '$1.00', '1']]);
    expect(first(world, { measure: sum, time: WEEK, compare: 'previous_period' }).detail).toBe('That is $950.00 less than the week before: $900.00.');
  });

  it('a list of movements that are not sales is not called sales', () => {
    const world = smallWorld([['Date', 'Account', 'Amount'], ['2026-12-01', 'Rent', '-500'], ['2026-12-08', 'Fees', '700']]);
    expect(first(world, { measure: { op: 'sum', column: 'things.amount' } }).sentence).toBe('Amount adds up to 200.');
  });

  it('the month that is not over is never the worst', () => {
    const block = first(sampleWorld('cafe', 'en'), { measure: { op: 'sum', column: 'sales.total' }, groupBy: [{ by: 'period', column: 'sales.date', period: 'month' }], sort: { by: 'value', direction: 'asc' }, limit: 1 });
    expect(block.sentence).toBe('September 2026 was the lowest: $3,509.75.');
  });

  it('one answer per currency, and a notice', () => {
    const world = smallWorld([...SALES, ['2026-12-08', 'Tea', '€5.00', null, '1'], ['2026-12-09', 'Tea', 'CAD 3.00', null, '1'], ['2026-12-09', 'Tea', 'CAD 3.00', null, '1']]);
    const made = answer(world, { measure: sum }, 'es').answer;
    expect(made.blocks.map((block) => block.sentence)).toEqual(['Vendiste CA$6.00.', 'Vendiste 5,00 €.']);
    expect(made.notes).toContain('Hay varias monedas, y no se suman entre sí.');
  });

  it('says what was left out, and until when', () => {
    const world = smallWorld([...SALES, ['2026-12-08', 'Tea', '$5.00', '$1', '1'], [null, 'Tea', '$5.00', '$1', '1'], ['2026-12-02', 'Pie', 'pending', '$1', '1'], ['2026-12-03', 'Pie', '$2.00', '$1', '1'], ['2026-12-04', 'Pie', '$2.00', '$1', '1']]);
    const made = answer(world, { measure: sum, time: { column: 'things.date', range: { kind: 'relative', unit: 'month', from: 0, to: 0 } } }).answer;
    expect(made.notes).toEqual(['1 sale left out: nothing to read in “Date”.', '1 sale left out: nothing to read in “Total”.', 'This is up to December 13, 2026: the period ends on December 31.']);
    expect(made.blocks[0]?.sentence).toBe('You sold $9.00 in December 2026, up to December 13.');
  });
});

describe('the drawing', () => {
  const bars = (values: string[]) => {
    const world = smallWorld([['Item', 'Total', 'Date'], ...values.map((value, i) => [`Item number ${i + 1}`, value, '2026-12-01'])]);
    return first(world, { measure: sum, groupBy: [{ by: 'column', column: 'things.item' }] }).chart;
  };

  it('bars always start at zero, also when they are nearly equal', () => {
    const { kind, marks, zero } = bars(['$100.00', '$99.50', '$99.00']);
    expect([kind, zero, marks.map((mark) => mark.start)]).toEqual(['bars', 0, [0, 0, 0]]);
    expect((marks[2]?.size ?? 0) / (marks[0]?.size ?? 1)).toBeCloseTo(0.99, 6);
  });

  it('negative bars go to the other side of zero', () => {
    const { marks, zero } = bars(['$100.00', '($50.00)']);
    expect(zero).toBeCloseTo(1 / 3, 2);
    const [up, down] = marks;
    expect(up?.start).toBeCloseTo(zero, 6);
    expect((down?.start ?? 0) + (down?.size ?? 0)).toBeCloseTo(zero, 6);
    expect(down?.negative).toBe(true);
  });

  it('only zeros, one bar and sixty', () => {
    expect(bars(['$0.00', '$0.00']).marks.map((mark) => mark.size)).toEqual([0, 0]);
    expect(bars(['$5.00'])).toMatchObject({ kind: 'bars', marks: [{ start: 0, at: 0.5 }] });
    const many = bars(Array.from({ length: 60 }, (_, i) => `$${i + 1}.00`));
    expect([many.kind, many.why, many.marks.length]).toEqual(['list', 'many_groups', 60]);
  });

  it('stays inside, in order and without overlaps, for every question of the list', () => {
    for (const language of ['en', 'es'] as const) {
      for (const one of readCases(language, language)) {
        const world = sampleWorld(one.world, language);
        const reply = answerWithRules({ text: one.text, language, catalog: world.catalog, today: TODAY, previous: null });
        if (reply.kind !== 'plan') continue;
        const { chart } = first(world, reply.plan, language);
        expect(chart.kind).not.toBe('pie');
        for (const mark of chart.marks) {
          expect(mark.start + mark.size).toBeLessThanOrEqual(1 + 1e-9);
          expect(mark.at - mark.width / 2).toBeGreaterThanOrEqual(-1e-9);
          expect(mark.at + mark.width / 2).toBeLessThanOrEqual(1 + 1e-9);
          // The rows of a bar come with it.
          if (mark.size > 0 && !mark.missing) expect(mark.rows.length).toBeGreaterThan(0);
        }
        if (chart.kind === 'bars') {
          const edges = chart.marks.map((mark) => [mark.at - mark.width / 2, mark.at + mark.width / 2] as const).sort((a, b) => a[0] - b[0]);
          edges.slice(1).forEach((edge, i) => expect(edge[0]).toBeGreaterThanOrEqual((edges[i]?.[1] ?? 0) - 1e-9));
        }
      }
    }
  });

  it('gives round steps', () => {
    expect(ticksFor(0, 100)).toEqual([0, 25, 50, 75, 100]);
    expect(ticksFor(0, 0)).toEqual([0]);
    expect(ticksFor(-30, 70)).toEqual([-25, 0, 25, 50]);
    expect(first(smallWorld([...SALES, ['2026-12-08', 'Tea', '$9.00', '$1', '1'], ['2026-12-08', 'Pie', '$7.00', '$1', '1']]), { measure: sum, groupBy: [{ by: 'column', column: 'things.item' }] }).chart.ticks.map((tick) => tick.text)).toEqual(['$0', '$2.50', '$5', '$7.50']);
    expect(ticksFor(0, 0.004).length).toBeGreaterThan(2);
  });

  it('brings company for the winner, and marks it', () => {
    const { chart, headline } = first(sampleWorld('cafe', 'en'), { measure: { op: 'sum', column: 'sales.total' }, groupBy: [{ by: 'column', column: 'sales.product' }], limit: 1 });
    expect(chart.marks.map((mark) => mark.strong)).toEqual([true, false, false, false, false, false, false, false]);
    expect(headline).toBe('$14,430.50');
  });
});

describe('numbers as people write them', () => {
  const money = (currency: string) => ({ kind: 'money' as const, currency, scale: 2 });
  it.each([
    ['USD', 'en', '$1,234.50'], ['EUR', 'en', '€1,234.50'], ['EUR', 'es', '1.234,50 €'], ['COP', 'es', '1.234,50 COP'], ['MXN', 'es', 'MX$1,234.50'], ['CAD', 'en', 'CA$1,234.50'], ['CHF', 'en', '1,234.50 CHF'],
  ] as const)('%s in %s', (currency, language, text) => expect(show({ n: 12345n, d: 10n }, money(currency), language)).toBe(text));
  it('percentages, averages and dates', () => {
    expect(show({ n: 1n, d: 3n }, { kind: 'percent', currency: null, scale: 3 }, 'en')).toBe('33.3%');
    expect(show({ n: 100n, d: 3n }, { kind: 'number', currency: null, scale: 0 }, 'en')).toBe('33.3');
    expect(show({ n: 5n, d: 3n }, { kind: 'number', currency: null, scale: 0 }, 'en')).toBe('1.67');
    expect(show({ n: 20516n, d: 1n }, { kind: 'date', currency: null, scale: 0 }, 'es')).toBe('4 de marzo de 2026');
    expect(show(null, money('USD'), 'en')).toBe('—');
  });
});

describe('the weekly report', () => {
  const report = (id: (typeof SAMPLE_IDS)[number], language: Language, today = TODAY) => {
    const world = sampleWorld(id, language);
    return weeklyReport({ catalog: world.catalog, language, today, run: (plan) => { const ran = world.engine.run(plan, today); return ran.ok ? ran.result : null; } });
  };
  const text = (made: ReturnType<typeof report>): string => [...made.changes, ...made.worth].map((item) => `${item.sentence} ${item.because ?? ''}`).join('\n');

  it.each([
    ['cafe', ['Avocado toast sells the most ($14,430.50) and leaves the lowest margin: 16.0%', 'Tuesday is your weakest day: $76.02', 'At 8 am you make 27.9% of everything: $13,411.50', 'Croissant is 83.6% of the fall: from $119.00 to $10.50']],
    ['builder', ['Marlowe Dental LLC pays late: 37.2 days', 'Bakery kitchen lost money: $67,700.00 invoiced and $75,824.00 spent', '45.6% of it is Marlowe Dental LLC', 'Copperline Wood is 98.2% of the rise: from $614.30 to $6,518.65']],
    ['shop', ['Linen apron comes back 25.9% of the time: 76 of 293 orders', 'Hotel Miralago, is 23.2% of your sales', 'Blue teapot has not sold since October 4, 2026', 'Newsletter is 77.2% of the rise: from $168.50 to $1,435.50']],
  ] as const)('finds the four hidden stories of the %s', (id, stories) => {
    const made = text(report(id, 'en'));
    for (const story of stories) expect(made).toContain(story);
  });

  it('has the same items in Spanish, and every one opens as an answer', () => {
    for (const id of SAMPLE_IDS) {
      const [en, es] = [report(id, 'en'), report(id, 'es')];
      expect([es.changes.length, es.worth.length]).toEqual([en.changes.length, en.worth.length]);
      expect(en.changes.length + en.worth.length).toBeGreaterThanOrEqual(7);
      for (const item of [...es.changes, ...es.worth]) {
        expect(item.sentence).not.toMatch(/undefined|null|NaN/);
        expect(first(sampleWorld(id, 'es'), item.plan, 'es').sentence.length).toBeGreaterThan(5);
      }
    }
  });

  it('never speaks of causes', () => {
    for (const id of SAMPLE_IDS) for (const language of ['en', 'es'] as const) expect(text(report(id, language))).not.toMatch(/because|due to|caused|thanks to|porque|debido|gracias a|por culpa/i);
  });

  it('on a Wednesday tells the week that is over', () => {
    expect(report('cafe', 'en', '2026-12-09').span).toBe('November 30 to December 6, 2026, against the week before');
  });

  it('has something to say, or nothing, about a tiny file', () => {
    const world = smallWorld([['Name', 'City'], ['Ana', 'Lima'], ['Luis', 'Quito']]);
    const made = weeklyReport({ catalog: world.catalog, language: 'en', today: TODAY, run: (plan) => world.run(plan) });
    expect([made.changes, made.worth]).toEqual([[], []]);
  });
});

describe('downloading the rows', () => {
  it('keeps the original row numbers, and disarms what Excel would run', () => {
    const world = smallWorld([['Item', 'Total', 'Note'], ['=HYPERLINK("http://x.test")', '4.50', '@SUM(A1)'], ['Tea, green', '-3', '+1 more'], ['"quoted"', 'pending', "it's fine"], ['Pie', '2', '-5'], ['Cake', '7', '%0A']]);
    expect(rowsToCsv(world.data, [{ table: 'things', rows: [2, 3, 4, 5, 6] }], 'en')).toBe([
      '\uFEFFSheet,Row,Item,Total,Note',
      `things,2,"'=HYPERLINK(""http://x.test"")",4.50,'@SUM(A1)`,
      `things,3,"Tea, green",-3.00,'+1 more`,
      'things,4,"""quoted""",pending,it\'s fine',
      'things,5,Pie,2.00,-5',
      `things,6,Cake,7.00,'%0A`,
      '',
    ].join('\r\n'));
  });
});
