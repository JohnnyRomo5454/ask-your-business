import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { Answer, columnsOf, Dataset, Issue, Meaning, partsOf, Plan, PLAN_VERSION, Result, type PlanInput } from '../src/index.ts';

const accepts = (schema: z.ZodType, value: unknown) => expect(schema.safeParse(value).error).toBeUndefined();
const refuses = (schema: z.ZodType, value: unknown) => expect(schema.safeParse(value).success).toBe(false);

const text = { ref: 'sales.item', name: 'Item', position: 0, type: 'text', scale: 0, currency: null, currencies: null, cells: ['Latte', null], times: null, unread: {} };
const money = { ref: 'sales.total', name: 'Total', position: 1, type: 'money', scale: 2, currency: 'USD', currencies: null, cells: [450n, null], times: null, unread: { 1: 'pending' } };
const date = { ref: 'sales.date', name: 'Date', position: 2, type: 'date', scale: 0, currency: null, currencies: null, cells: [20000, 20001], times: [600, null], unread: {} };
const table = { id: 'sales', name: 'Sales', headerRow: 1, rowNumbers: [2, 5], columns: [text, money, date] };
const issue = { code: 'value_not_read', table: 'sales', sheet: 'Sales', column: 'sales.total', rows: [5], found: ['pending'], action: 'left_out', became: null, options: [] };
const dataset = { name: 'cafe.xlsx', tables: [table], issues: [issue] };

describe('Dataset', () => {
  it('accepts a typed table, and an empty one', () => {
    accepts(Dataset, dataset);
    accepts(Dataset, { ...dataset, tables: [{ ...table, rowNumbers: [], columns: [{ ...text, cells: [] }] }] });
    accepts(Dataset, { ...dataset, tables: [{ ...table, columns: [{ ...money, currency: null, currencies: ['USD', 'EUR'] }] }] });
  });

  const withColumn = (column: object) => ({ ...dataset, tables: [{ ...table, columns: [column] }] });
  it.each([
    ['text inside a money column', withColumn({ ...money, cells: ['450', null] })],
    ['a floating number as money', withColumn({ ...money, cells: [4.5, null] })],
    ['fewer cells than rows', withColumn({ ...money, cells: [450n] })],
    ['a currency on a text column', withColumn({ ...text, currency: 'USD' })],
    ['one currency and a mix at once', withColumn({ ...money, currencies: ['USD', null] })],
    ['an unknown currency shape', withColumn({ ...money, currency: 'dollars' })],
    ['times that do not match the rows', withColumn({ ...date, times: [600] })],
    ['a column of another table', withColumn({ ...text, ref: 'other.item' })],
    ['a repeated column', { ...dataset, tables: [{ ...table, columns: [text, text] }] }],
    ['rows out of order', { ...dataset, tables: [{ ...table, rowNumbers: [5, 2] }] }],
    ['a repeated table', { ...dataset, tables: [table, table] }],
    ['a table without columns', { ...dataset, tables: [{ ...table, columns: [] }] }],
    ['an unknown field', { ...dataset, extra: 1 }],
  ])('refuses %s', (_name, value) => refuses(Dataset, value));
});

describe('Issue', () => {
  const question = { ...issue, code: 'date_order_unclear', action: 'asked', options: [{ id: 'dmy', example: '3 April' }, { id: 'mdy', example: '4 March' }] };
  it('accepts a repair and a question', () => {
    accepts(Issue, issue);
    accepts(Issue, question);
  });
  it.each([
    ['a question without options', { ...question, options: [] }],
    ['a repair with options', { ...question, action: 'changed' }],
    ['row zero', { ...issue, rows: [0] }],
    ['an unknown code', { ...issue, code: 'oops' }],
    ['six examples', { ...issue, found: ['1', '2', '3', '4', '5', '6'] }],
  ])('refuses %s', (_name, value) => refuses(Issue, value));
});

describe('Meaning', () => {
  const merge = { column: 'sales.customer', keep: 'ACME Inc', variants: ['Acme inc.'] };
  const meaning = {
    tables: [{ table: 'sales', rowIs: 'sale', mainDate: 'sales.date', mainAmount: null }],
    columns: [{ ref: 'sales.date', role: 'date', confidence: 'high', why: 'name_and_content', others: [] }],
    joins: [{ from: 'sales.customer', to: 'customers.name', unmatched: [4] }],
    refusedJoins: [{ from: 'sales.item', to: 'prices.item', repeated: 3 }],
    doubts: [{ id: 'd1', kind: 'merge', table: 'sales', columns: [], merge }, { id: 'd2', kind: 'main_date', table: 'sales', columns: ['sales.a', 'sales.b'], merge: null }],
  };
  it('accepts roles, joins and doubts', () => accepts(Meaning, meaning));
  it.each([
    ['an invented role', { ...meaning, columns: [{ ...meaning.columns[0], role: 'boss' }] }],
    ['a doubt with one option', { ...meaning, doubts: [{ ...meaning.doubts[1], columns: ['sales.a'] }] }],
    ['a merge without names', { ...meaning, doubts: [{ ...meaning.doubts[0], merge: null }] }],
    ['a reference without table', { ...meaning, tables: [{ ...meaning.tables[0], mainDate: 'date' }] }],
    ['a missing part', { tables: [] }],
  ])('refuses %s', (_name, value) => refuses(Meaning, value));
});

describe('Plan', () => {
  const plan: PlanInput = {
    version: PLAN_VERSION,
    measure: { op: 'sum', column: 'sales.total' },
    filters: [{ op: 'equals', column: 'sales.item', value: 'Latte' }],
    time: { column: 'sales.date', range: { kind: 'relative', unit: 'month', from: -1, to: -1 } },
    groupBy: [{ by: 'column', column: 'sales.item' }],
    compare: 'previous_period',
    sort: { by: 'change', direction: 'asc' },
    limit: 5,
  };
  it('accepts a full plan, and fills in a minimal one', () => {
    accepts(Plan, plan);
    expect(Plan.parse({ version: 1, measure: { op: 'count', table: 'sales' } })).toEqual({
      version: 1, measure: { op: 'count', table: 'sales' }, filters: [], time: null, groupBy: [], compare: null, sort: null, limit: null, shown: null,
    });
  });
  it('accepts a margin: a ratio with a difference on top', () => {
    const margin = { op: 'ratio', top: { op: 'difference', left: { op: 'sum', column: 'a.b' }, right: { op: 'sum', column: 'a.c' } }, bottom: { op: 'sum', column: 'a.b' } };
    accepts(Plan, { ...plan, measure: margin });
    expect(partsOf(Plan.parse({ ...plan, measure: margin }).measure)).toHaveLength(3);
    expect(columnsOf(Plan.parse({ ...plan, measure: margin }))).toEqual(['a.b', 'a.c', 'sales.item', 'sales.date']);
  });
  const group = { by: 'column', column: 'sales.item' };
  it.each([
    ['a repeated group', { ...plan, groupBy: [group, group] }],
    ['three groups', { ...plan, groupBy: [group, { by: 'column', column: 'sales.a' }, { by: 'column', column: 'sales.b' }] }],
    ['an unknown field', { ...plan, sql: 'drop table' }],
    ['an unknown field deep inside', { ...plan, measure: { op: 'sum', column: 'sales.total', where: 1 } }],
    ['an unknown operation', { ...plan, measure: { op: 'median', column: 'sales.total' } }],
    ['a ratio inside a ratio', { ...plan, measure: { op: 'ratio', top: { op: 'ratio' }, bottom: { op: 'count', table: 'sales' } } }],
    ['another version', { ...plan, version: 2 }],
    ['a percentage of a comparison', { ...plan, shown: 'share' }],
    ['a percentage without parts', { ...plan, groupBy: [], sort: null, limit: null, compare: null, shown: 'share' }],
    ['a comparison without time', { ...plan, time: null }],
    ['an order by change without comparison', { ...plan, compare: null }],
    ['a limit without groups', { ...plan, groupBy: [], sort: null }],
    ['a range that ends before it starts', { ...plan, time: { column: 'sales.date', range: { kind: 'absolute', from: '2026-02-01', to: '2026-01-01' } } }],
    ['a day that does not exist', { ...plan, time: { column: 'sales.date', range: { kind: 'absolute', from: '2026-02-30', to: '2026-03-01' } } }],
    ['a relative range outside the calendar', { ...plan, time: { column: 'sales.date', range: { kind: 'relative', unit: 'year', from: -4000, to: 0 } } }],
    ['a year that the calendar does not read', { ...plan, time: { column: 'sales.date', range: { kind: 'absolute', from: '0500-01-01', to: '2026-01-01' } } }],
    ['a range without ends', { ...plan, filters: [{ op: 'between', column: 'sales.total', min: null, max: null }] }],
    ['a floating number in a filter', { ...plan, filters: [{ op: 'equals', column: 'sales.total', value: 4.5 }] }],
    ['limit zero', { ...plan, limit: 0 }],
    ['a column with spaces or quotes', { ...plan, measure: { op: 'sum', column: 'sales."total" --' } }],
  ])('refuses %s', (_name, value) => refuses(Plan, value));
});

const rows = [{ table: 'sales', rows: [2, 5] }];
const value = { value: { n: 9n, d: 2n }, rows, parts: [] };

describe('Result', () => {
  const result = {
    plan: Plan.parse({ version: 1, measure: { op: 'sum', column: 'sales.total' } }),
    today: '2026-03-31',
    blocks: [{ currency: 'USD', unit: { kind: 'money', currency: 'USD', scale: 2 }, total: value, before: null, groups: [{ keys: [{ kind: 'empty' }], now: value, before: null, incomplete: false }], groupCount: 1 }],
    span: null, soFar: null, spanBefore: null,
    leftOut: [{ why: 'no_date', column: 'sales.date', rows: rows[0] }],
  };
  it('accepts values with their rows', () => accepts(Result, result));
  it.each([
    ['a number without rows', { ...result, blocks: [{ ...result.blocks[0], total: { value: { n: 1n, d: 1n }, parts: [] } }] }],
    ['a floating value', { ...result, blocks: [{ ...result.blocks[0], total: { ...value, value: 4.5 } }] }],
    ['a zero denominator', { ...result, blocks: [{ ...result.blocks[0], total: { ...value, value: { n: 1n, d: 0n } } }] }],
    ['no blocks', { ...result, blocks: [] }],
    ['a group without key', { ...result, blocks: [{ ...result.blocks[0], groups: [{ keys: [], now: value, before: null, incomplete: false }] }] }],
  ])('refuses %s', (_name, input) => refuses(Result, input));
});

describe('Answer', () => {
  const mark = { group: 0, label: 'Latte', text: '$4.50', start: 0, size: 1, negative: false, at: 0.5, width: 0.8, missing: false, strong: true, incomplete: false, before: null, series: 0, rows };
  const answer = { language: 'en', blocks: [{ sentence: 'You sold $4.50.', headline: '$4.50', detail: null, chart: { kind: 'bars', why: 'compare_groups', marks: [mark], ticks: [{ at: 0, text: '0' }], zero: 0, series: [] }, rows }], notes: [] };
  it('accepts a sentence with its chart', () => accepts(Answer, answer));
  const block = answer.blocks[0];
  it.each([
    ['a pie', { ...answer, blocks: [{ ...block, chart: { ...block?.chart, kind: 'pie' } }] }],
    ['a mark outside the drawing', { ...answer, blocks: [{ ...block, chart: { ...block?.chart, marks: [{ ...mark, size: 1.2 }] } }] }],
    ['an empty sentence', { ...answer, blocks: [{ ...block, sentence: '' }] }],
    ['another language', { ...answer, language: 'fr' }],
  ])('refuses %s', (_name, input) => refuses(Answer, input));
});
