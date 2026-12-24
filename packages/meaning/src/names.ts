import type { Column, Correction, Dataset, Issue, Merge } from '@ayb/contracts';
import { plain } from './words.ts';

const COMPANY = /(?: (?:inc|llc|ltd|ltda|corp|co|company|sa|s a|srl|s r l|cia|sas|s a s))+$/;

/** Between two that are used the same, the one written with more care: single spaces, a capital only where it goes, and its accents. */
const care = (name: string): number => (/\s{2}/.test(name) ? 0 : 4) + (/^\p{Lu}.*\p{Ll}/u.test(name) ? 2 : 0) + (/[^\p{ASCII}]/u.test(name) ? 1 : 0);

/** Names written in different ways, to propose them as one. The most used is the one to keep. */
export function sameNames(column: Column): { merge: Merge; rows: number }[] {
  const times = new Map<string, number>();
  for (const cell of column.cells) if (typeof cell === 'string') times.set(cell, (times.get(cell) ?? 0) + 1);
  const groups = new Map<string, string[]>();
  for (const name of times.keys()) {
    const words = plain(name);
    // Without letters there is nothing to compare: "1/2" and "1 2" are not the same name.
    if (!/\p{L}/u.test(words)) continue;
    const key = words.replace(COMPANY, '') || words;
    groups.set(key, [...(groups.get(key) ?? []), name]);
  }
  return [...groups.values()].filter((names) => names.length > 1).map((names) => {
    const [keep = '', ...variants] = names.sort((a, b) => (times.get(b) ?? 0) - (times.get(a) ?? 0) || care(b) - care(a) || (a < b ? -1 : 1));
    return { merge: { column: column.ref, keep, variants }, rows: names.reduce((sum, name) => sum + (times.get(name) ?? 0), 0) };
  });
}

/** Joins the names that the person accepted. The original data is not touched, so removing the correction undoes it. */
export function applyMerges(data: Dataset, corrections: readonly Correction[]): Dataset {
  const merges = corrections.flatMap((correction) => (correction.kind === 'merge' ? [correction.merge] : []));
  if (merges.length === 0) return data;
  const issues: Issue[] = [];
  const tables = data.tables.map((table) => ({
    ...table,
    columns: table.columns.map((column) => {
      const own = merges.filter((merge) => merge.column === column.ref);
      if (own.length === 0 || column.type !== 'text') return column;
      const names = new Map(own.flatMap((merge) => merge.variants.map((variant) => [variant, merge.keep] as const)));
      for (const merge of own) {
        const variants = new Set(merge.variants);
        const rows = table.rowNumbers.filter((_, index) => variants.has(String(column.cells[index])));
        issues.push({ code: 'names_merged', table: table.id, sheet: table.name, column: column.ref, rows, found: merge.variants.slice(0, 5), action: 'changed', became: merge.keep, options: [] });
      }
      return { ...column, cells: column.cells.map((cell) => (typeof cell === 'string' ? (names.get(cell) ?? cell) : cell)) };
    }),
  }));
  return { ...data, tables, issues: [...data.issues, ...issues] };
}
