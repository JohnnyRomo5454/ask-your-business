import { readFileSync } from 'node:fs';
import type { Dataset } from '@ayb/contracts';
import { applyMerges, understand } from '@ayb/meaning';
import { readFile } from '@ayb/table';
import { writeXlsx } from '@ayb/writer';
import { decimalToString, rescale, toIso } from '@ayb/exact';
import { describe, expect, it } from 'vitest';
import { CAFE_STORIES } from '../src/cafe.ts';
import { makeSample, SAMPLE_IDS, type SampleId } from '../src/index.ts';
import { SHOP_STORIES, TEAPOT_ENDS } from '../src/shop.ts';
import { facts, sum } from './facts.ts';

function open(id: SampleId, language: 'en' | 'es', messy: boolean): Dataset {
  const sample = makeSample(id, language, messy);
  const outcome = readFile(writeXlsx(sample.sheets), sample.fileName);
  if (!outcome.ok) throw new Error(outcome.problem);
  return outcome.data;
}
const every = SAMPLE_IDS.flatMap((id) => (['en', 'es'] as const).flatMap((language) => [false, true].map((messy) => [id, language, messy] as const)));

describe('the three businesses', () => {
  it('are the same every time', () => {
    for (const id of SAMPLE_IDS) expect(makeSample(id, 'en', true)).toEqual(makeSample(id, 'en', true));
  });

  it('cover a year, and half of a month that is not over', () => {
    const { sales, expenses, orders } = facts();
    for (const list of [sales, expenses, orders]) {
      expect(toIso(list[0]?.date ?? 0) >= '2025-12-01').toBe(true);
      expect(toIso(list.at(-1)?.date ?? 0) <= '2026-12-13').toBe(true);
    }
    expect(new Set(sales.map((one) => one.date)).size).toBe(378);
  });

  it.each(every)('%s in %s (messy: %s) is understood without help', (id, language, messy) => {
    const data = open(id, language, messy);
    const meaning = understand(data);
    const role = (name: string): (string | undefined)[] => meaning.columns.filter((column) => column.role === name).map((column) => column.ref.split('.')[0]);
    // Everything has its role, and nothing is a guess.
    expect(meaning.columns.filter((column) => column.confidence === 'low')).toEqual([]);
    expect(role('amount').length).toBe({ cafe: 1, builder: 3, shop: 2 }[id]);
    expect(meaning.joins).toHaveLength({ cafe: 0, builder: 3, shop: 2 }[id]);
    expect(meaning.refusedJoins).toEqual([]);
    // The only questions are about names that somebody wrote in two ways.
    expect(meaning.doubts.map((doubt) => doubt.merge?.keep)).toEqual(!messy || id === 'cafe' ? [] : id === 'shop' ? ['Hotel Miralago'] : ['Marlowe Dental LLC', 'Quillfeather Books']);
    expect(data.issues.filter((issue) => issue.action === 'asked')).toEqual([]);
    if (!messy) expect(data.issues).toEqual([]);
    else expect(data.issues.length).toBeGreaterThan(3);
  });

  it.each(SAMPLE_IDS.flatMap((id) => (['en', 'es'] as const).map((language) => [id, language] as const)))('%s in %s says the same clean and messy', (id, language) => {
    const [clean, dirty] = [open(id, language, false), open(id, language, true)];
    const merged = applyMerges(dirty, understand(dirty).doubts.flatMap((doubt) => (doubt.merge ? [{ kind: 'merge' as const, merge: doubt.merge }] : [])));
    const facts = (data: Dataset) => data.tables.map((table) => ({ id: table.id, columns: table.columns.map((column) => ({ ref: column.ref, type: column.type, currency: column.currency, cells: column.cells.map((cell) => (typeof cell === 'bigint' ? decimalToString({ units: rescale({ units: cell, scale: column.scale }, 4), scale: 4 }) : cell)) })) }));
    expect(facts(merged)).toEqual(facts(clean));
  });

  it('use no real address, phone or name of a brand', () => {
    const text = JSON.stringify(every.map(([id, language, messy]) => makeSample(id, language, messy)));
    for (const [address] of text.matchAll(/[\w.-]+@[\w.-]+/g)) expect(address).toMatch(/\.test$/);
    expect(text).not.toMatch(/https?:|www\.|\.com|\+?\d{1,3}[ -]\d{3}[ -]\d{4}/);
    expect(text).not.toMatch(/\b(?:instagram|facebook|amazon|shopify|paypal|visa|starbucks|google|whatsapp|home depot)\b/i);
  });
});

describe('the hidden stories', () => {
  const found = facts();

  it('of the café', () => {
    expect(found.byProduct[0]?.[0]).toBe(CAFE_STORIES.avocado);
    expect(found.profit.findIndex(([product]) => product === CAFE_STORIES.avocado)).toBeGreaterThan(4);
    expect(found.averages[0]?.day).toBe(2);
    expect((found.averages[0]?.average ?? 0) * 1.4).toBeLessThan(found.averages[1]?.average ?? 0);
    expect(found.eight).toBeGreaterThan(found.afternoon);
    expect(found.weeks[0]).toBeLessThan(found.weeks[1] ?? 0);
    expect(((found.croissants[1] ?? 0) - (found.croissants[0] ?? 0)) * 2).toBeGreaterThan((found.weeks[1] ?? 0) - (found.weeks[0] ?? 0));
  });

  it('of the builder', () => {
    expect(found.late[0]?.name).toBe('Marlowe Dental LLC');
    expect(found.late[0]?.average).toBeGreaterThan(10 * (found.late[1]?.average ?? 0));
    expect(found.losing.map((one) => one.name)).toEqual(['Bakery kitchen']);
    expect(found.owed[0]?.[0]).toBe('Marlowe Dental LLC');
    expect((found.wood[0] ?? 0) - (found.wood[1] ?? 0)).toBeGreaterThan(((found.spent[0] ?? 0) - (found.spent[1] ?? 0)) / 2);
  });

  it('nobody spends on a project before it starts', () => {
    const { sheets } = makeSample('builder', 'en');
    const rows = (name: string) => (sheets.find((sheet) => sheet.name === name)?.rows ?? []).slice(1);
    const days = (cell: unknown): number => Number((cell as { number: string }).number);
    const starts = new Map(rows('Projects').map((row) => [row[0], days(row[2])]));
    expect(rows('Expenses').filter((row) => days(row[0]) < (starts.get(row[1] ?? null) ?? 0))).toEqual([]);
  });

  it('of the shop', () => {
    expect(found.apronReturns.length * 5).toBeGreaterThan(found.aprons);
    expect(found.hotel * 5).toBeGreaterThan(found.shopTotal);
    expect(found.teapots.every((one) => one.date < TEAPOT_ENDS)).toBe(true);
    expect(found.beforeOctober.slice(0, 2).map(([product]) => product)).toContain(SHOP_STORIES.teapot);
    expect((found.newsletter[0] ?? 0) - (found.newsletter[1] ?? 0)).toBeGreaterThan(((found.shopWeeks[0] ?? 0) - (found.shopWeeks[1] ?? 0)) / 2);
  });

  it('are told in the documentation with their exact numbers', () => {
    expect(sum(found.sales, (one) => one.total)).toBe(found.total);
    const document = readFileSync(new URL('../../../docs/samples.md', import.meta.url), 'utf8');
    for (const line of Object.values(found.lines).flat()) expect(document).toContain(line);
  });
});
