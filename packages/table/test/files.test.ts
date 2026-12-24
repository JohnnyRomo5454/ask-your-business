import { Dataset, type Table } from '@ayb/contracts';
import { describe, expect, it } from 'vitest';
import { readFile } from '../src/index.ts';
import { FIXTURES } from './files.ts';
import { show } from './show.ts';

function brief(table: Table): string {
  const columns = table.columns.map((column) => {
    const numeric = column.type === 'number' || column.type === 'percent' || column.type === 'money' ? `/${column.scale}` : '';
    const money = column.type === 'money' ? `/${column.currency ?? (column.currencies ? 'mixed' : '?')}` : '';
    return `${column.ref.slice(table.id.length + 1)}:${column.type}${column.times ? '+time' : ''}${numeric}${money}`;
  });
  return `${table.id}@${table.headerRow} rows=${table.rowNumbers.length} | ${columns.join(' ')}`;
}

describe('files as people really have them', () => {
  it('has at least forty, all different', () => {
    expect(FIXTURES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(FIXTURES.map((fixture) => fixture.name)).size).toBe(FIXTURES.length);
  });

  it.each(FIXTURES.map((fixture) => [fixture.name, fixture] as const))('%s', (_name, fixture) => {
    const outcome = readFile(fixture.bytes, fixture.file);
    if (fixture.problem) {
      expect(outcome).toEqual({ ok: false, problem: fixture.problem });
      return;
    }
    if (!outcome.ok) throw new Error(outcome.problem);
    const { data } = outcome;
    expect(Dataset.safeParse(data).error).toBeUndefined();
    expect({
      tables: data.tables.map(brief),
      issues: data.issues.map((issue) => `${issue.code}:${issue.action}:${issue.rows.join(',')}`),
    }).toEqual({ tables: fixture.tables, issues: fixture.issues });
    for (const [name, row, expected] of fixture.cells ?? []) {
      const table = data.tables.find((one) => one.columns.some((column) => column.ref === `${one.id}.${name}`));
      const column = table?.columns.find((one) => one.ref === `${table.id}.${name}`);
      if (!table || !column) throw new Error(`No column ${name}`);
      expect([name, row, show(column, table.rowNumbers.indexOf(row))]).toEqual([name, row, expected]);
    }
  });
});
