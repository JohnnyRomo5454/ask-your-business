import { readFileSync } from 'node:fs';
import type { Group, PlanInput, Result } from '@ayb/contracts';
import { round, type Fraction } from '@ayb/exact';
import { understand } from '@ayb/meaning';
import { makeSample, type SampleId } from '@ayb/samples';
import { readFile } from '@ayb/table';
import { writeXlsx } from '@ayb/writer';
import { describe, expect, it } from 'vitest';
import { createEngine } from '../src/index.ts';

// The generator counted these stories by itself. Here the same numbers must come out
// after writing an Excel file, reading it, understanding it and calculating.
const book = readFileSync(new URL('../../../docs/samples.md', import.meta.url), 'utf8');

function open(id: SampleId) {
  const outcome = readFile(writeXlsx(makeSample(id, 'en').sheets), 'sample.xlsx');
  if (!outcome.ok) throw new Error(outcome.problem);
  const engine = createEngine(outcome.data, understand(outcome.data).joins);
  return (plan: Omit<PlanInput, 'version'>): Result => {
    const ran = engine.run({ version: 1, ...plan }, '2026-12-13');
    if (!ran.ok) throw new Error(JSON.stringify(ran.problems));
    return ran.result;
  };
}
const dollars = (value: Fraction | null | undefined): string => {
  const units = round(value ?? { n: 0n, d: 1n }, 2).units.toString().padStart(3, '0');
  return `$${units.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ',')}.${units.slice(-2)}`;
};
const percent = (value: Fraction | null | undefined): string => {
  const units = round(value ?? { n: 0n, d: 1n }, 3).units.toString().padStart(2, '0');
  return `${units.slice(0, -1)}.${units.slice(-1)}%`;
};
const name = (group: Group | undefined): string => (group?.keys[0]?.kind === 'text' ? group.keys[0].text : '');
const sum = (column: string) => ({ op: 'sum' as const, column });
const by = (column: string) => [{ by: 'column' as const, column }];
const WEEK = (column: string) => ({ column, range: { kind: 'relative' as const, unit: 'week' as const, from: 0, to: 0 } });
const told = (...pieces: string[]): void => pieces.forEach((piece) => expect(book).toContain(piece));

describe('the stories, through the whole road', () => {
  it('café', () => {
    const ask = open('cafe');
    const best = ask({ measure: sum('sales.total'), groupBy: by('sales.product'), limit: 1 }).blocks[0]?.groups[0];
    const profit = { op: 'difference' as const, left: sum('sales.total'), right: sum('sales.cost') };
    const left = ask({ measure: profit, groupBy: by('sales.product') }).blocks[0]?.groups ?? [];
    const margin = ask({ measure: { op: 'ratio', top: profit, bottom: sum('sales.total') }, groupBy: by('sales.product'), sort: { by: 'value', direction: 'asc' } }).blocks[0]?.groups[0];
    const place = left.findIndex((group) => name(group) === 'Avocado toast');
    expect([name(best), name(margin)]).toEqual(['Avocado toast', 'Avocado toast']);
    told(`${name(best)} sells the most, ${dollars(best?.now.value)}, and only ${dollars(left[place]?.now.value)} stays: a margin of ${percent(margin?.now.value)}. In profit it is number ${place + 1} of 10.`);

    const days = ask({ measure: { op: 'ratio', top: sum('sales.total'), bottom: { op: 'count_distinct', column: 'sales.date' } }, groupBy: [{ by: 'weekday', column: 'sales.date' }], sort: { by: 'value', direction: 'asc' } }).blocks[0]?.groups ?? [];
    expect(days[0]?.keys).toEqual([{ kind: 'weekday', day: 2 }]);
    told(`${dollars(days[0]?.now.value)} on average. The next one makes ${dollars(days[1]?.now.value)}`);

    const eight = ask({ measure: sum('sales.total'), filters: [{ op: 'equals', column: 'sales.hour', value: '8' }] });
    const late = ask({ measure: sum('sales.total'), filters: [{ op: 'between', column: 'sales.hour', min: '15', max: null }] });
    told(dollars(eight.blocks[0]?.total.value), dollars(late.blocks[0]?.total.value));

    const week = ask({ measure: sum('sales.total'), time: WEEK('sales.date'), compare: 'previous_period', groupBy: by('sales.product'), sort: { by: 'change', direction: 'asc' }, limit: 1 }).blocks[0];
    told(`from ${dollars(week?.before?.value)} to ${dollars(week?.total.value)}. Croissants went from ${dollars(week?.groups[0]?.before?.value)} to ${dollars(week?.groups[0]?.now.value)}`);
  });

  it('builder', () => {
    const ask = open('builder');
    const late = ask({ measure: { op: 'average', column: 'invoices.days_late' }, groupBy: by('invoices.client'), limit: 2 }).blocks[0]?.groups ?? [];
    told(`${name(late[0])} pays ${percent(late[0]?.now.value && { n: late[0].now.value.n, d: late[0].now.value.d * 100n }).slice(0, -1)} days late`, `The next one, ${name(late[1])}`);
    const work = ask({ measure: { op: 'difference', left: sum('invoices.amount'), right: sum('expenses.amount') }, groupBy: by('projects.project'), sort: { by: 'value', direction: 'asc' } }).blocks[0]?.groups ?? [];
    expect(work.filter((group) => (group.now.value?.n ?? 0n) < 0n).map(name)).toEqual(['Bakery kitchen']);
    told(`was invoiced at ${dollars(work[0]?.now.parts[0]?.value)} and cost ${dollars(work[0]?.now.parts[1]?.value)}`);
    const owed = ask({ measure: { op: 'difference', left: sum('invoices.amount'), right: sum('payments.amount') }, groupBy: by('invoices.client'), limit: 1 }).blocks[0];
    told(`${name(owed?.groups[0])} owes ${dollars(owed?.groups[0]?.now.value)}`, `of the ${dollars(owed?.total.value)} still to be collected`);
    const week = ask({ measure: sum('expenses.amount'), time: WEEK('expenses.date'), compare: 'previous_period', groupBy: by('expenses.supplier'), sort: { by: 'change', direction: 'desc' }, limit: 1 }).blocks[0];
    told(`from ${dollars(week?.before?.value)} to ${dollars(week?.total.value)}. ${name(week?.groups[0])} went from ${dollars(week?.groups[0]?.before?.value)} to ${dollars(week?.groups[0]?.now.value)}`);
  });

  it('shop', () => {
    const ask = open('shop');
    const back = ask({ measure: { op: 'ratio', top: { op: 'count', table: 'returns' }, bottom: { op: 'count', table: 'orders' } }, groupBy: by('orders.product'), limit: 1 }).blocks[0]?.groups[0];
    told(`The linen apron comes back ${String(back?.now.parts[0]?.value?.n)} times out of ${String(back?.now.parts[1]?.value?.n)} orders, ${percent(back?.now.value)}`);
    const best = ask({ measure: sum('orders.total'), groupBy: by('orders.customer'), limit: 1 }).blocks[0];
    told(`${name(best?.groups[0])} is one customer`, `${dollars(best?.groups[0]?.now.value)} of ${dollars(best?.total.value)}`);
    const teapot = { op: 'equals' as const, column: 'orders.product', value: 'Blue teapot' };
    told(`The blue teapot sold ${dollars(ask({ measure: sum('orders.total'), filters: [teapot] }).blocks[0]?.total.value)}`);
    const week = ask({ measure: sum('orders.total'), time: WEEK('orders.date'), compare: 'previous_period', groupBy: by('orders.channel'), sort: { by: 'change', direction: 'desc' }, limit: 1 }).blocks[0];
    told(`from ${dollars(week?.before?.value)} to ${dollars(week?.total.value)}. The newsletter went from ${dollars(week?.groups[0]?.before?.value)} to ${dollars(week?.groups[0]?.now.value)}`);
  });
});
