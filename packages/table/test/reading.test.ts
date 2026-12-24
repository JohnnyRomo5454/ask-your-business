import type { Dataset, Issue } from '@ayb/contracts';
import { toIso } from '@ayb/exact';
import { writeCsv, writeXlsx, type XlsxCell } from '@ayb/writer';
import * as fc from 'fast-check';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readFile, type ReadOptions } from '../src/index.ts';
import { decodeEntities, readXml } from '../src/xml.ts';
import { show } from './show.ts';

const text = (content: string): Uint8Array => new TextEncoder().encode(content);
function read(bytes: Uint8Array, name = 'a.csv', options: ReadOptions = {}): Dataset {
  const outcome = readFile(bytes, name, options);
  if (!outcome.ok) throw new Error(outcome.problem);
  return outcome.data;
}

describe('the answers of the person', () => {
  const dates = text('Date,Total\n03/04/2026,4\n05/06/2026,5\n');
  it.each([['dmy', '2026-04-03'], ['mdy', '2026-03-04']] as const)('reads the dates as %s when told', (order, expected) => {
    const data = read(dates, 'a.csv', { choices: { 'a.date': order } });
    expect(toIso(data.tables[0]?.columns[0]?.cells[0] as number)).toBe(expected);
    expect(data.issues.map((issue) => issue.action)).toEqual(['changed']);
  });

  it('shows the two readings of the first doubtful cell', () => {
    const question = read(dates).issues[0] as Issue;
    expect(question.options).toEqual([{ id: 'dmy', example: '2026-04-03' }, { id: 'mdy', example: '2026-03-04' }]);
  });

  it('reads the thousands as told, and learns them from another column', () => {
    const weights = text('Item,Weight\nA,1.234\nB,2.500\n');
    expect(read(weights, 'a.csv', { choices: { 'a.weight': 'comma' } }).tables[0]?.columns[1]?.cells).toEqual([1234n, 2500n]);
    expect(read(weights, 'a.csv', { choices: { 'a.weight': 'dot' } }).tables[0]?.columns[1]?.cells).toEqual([1234n, 2500n]);
    expect(read(weights, 'a.csv', { choices: { 'a.weight': 'dot' } }).tables[0]?.columns[1]?.scale).toBe(3);
    const neighbor = read(text('Item;Weight;Price\nA;1.234;10,50\nB;2.500;8,00\n'));
    expect(neighbor.tables[0]?.columns[1]).toMatchObject({ type: 'number', scale: 0, cells: [1234n, 2500n] });
  });
});

describe('limits', () => {
  const problem = (bytes: Uint8Array, options: ReadOptions = {}): string => {
    const outcome = readFile(bytes, 'a.xlsx', options);
    return outcome.ok ? 'ok' : outcome.problem;
  };
  const small = writeXlsx([{ name: 'S', rows: [['a', 'b', 'c'], ['x', 'y', 'z'], ['x', 'y', 'w']] }]);

  it('stops at each one with its own reason', () => {
    expect(problem(small, { limits: { fileBytes: 100 } })).toBe('too_big');
    expect(problem(small, { limits: { rows: 2 } })).toBe('too_many_rows');
    expect(problem(small, { limits: { columns: 2 } })).toBe('too_many_columns');
    expect(problem(text('a,b,c\nx,y,z\n'), { limits: { columns: 2 } })).toBe('too_many_columns');
    expect(problem(text('a\nx\ny\n'), { limits: { rows: 2 } })).toBe('too_many_rows');
    expect(problem(small)).toBe('ok');
  });

  it('counts the rows of all the sheets together', () => {
    const rows = [['a'], ['x']];
    expect(problem(writeXlsx([{ name: 'A', rows }, { name: 'B', rows }]), { limits: { rows: 3 } })).toBe('too_many_rows');
  });

  it('stops a zip bomb early, whatever it declares', () => {
    const bomb = zipSync({ 'xl/workbook.xml': new Uint8Array(300 * 1024 * 1024) }, { level: 9 });
    // Lies about its size: says that it is tiny.
    const view = new DataView(bomb.buffer, bomb.byteOffset, bomb.byteLength);
    for (let i = 0; i < bomb.length - 4; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 10, true);
    const before = process.memoryUsage().arrayBuffers;
    expect(problem(bomb, { limits: { inflatedBytes: 5 * 1024 * 1024 } })).toBe('inflates_too_much');
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(64 * 1024 * 1024);
  });

  it('says damaged for zips and XML that make no sense, and never throws', async () => {
    expect(problem(zipSync({ 'a.txt': strToU8('hello') }))).toBe('not_a_spreadsheet');
    expect(problem(zipSync({ 'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="A" r:id="r1"') }))).toBe('damaged');
    await fc.assert(fc.property(fc.nat(small.length - 1), fc.nat(255), (at, byte) => {
      const broken = small.slice();
      broken[at] = byte;
      readFile(broken, 'a.xlsx');
    }), { seed: 7, numRuns: 1500 });
    await fc.assert(fc.property(fc.uint8Array({ maxLength: 400 }), (bytes) => void readFile(bytes, 'a.csv')), { seed: 8, numRuns: 1500 });
  });
});

describe('XML', () => {
  it('knows only the entities of XML', () => {
    expect(decodeEntities('&lt;b&gt; &amp;amp; &#233;&#xE9; &unknown; &#99999999;')).toBe('<b> &amp; éé &unknown; &#99999999;');
  });
  it('does not expand entities that the file defines', () => {
    const seen: string[] = [];
    readXml('<!DOCTYPE a [<!ENTITY x "boom">]><a t="1 > 0"><![CDATA[<&]]>&x;</a>', { text: (value) => seen.push(value) });
    expect(seen.join('')).toContain('<&&x;');
  });
});

describe('writing and reading gives the same', () => {
  const word = fc.stringMatching(/^[A-Za-zñé<>&"'=@#;|, ]{1,12}$/).map((value) => `w${value.trim()}`);
  const row = fc.record({
    name: word,
    amount: fc.option(fc.tuple(fc.bigInt({ min: -(10n ** 13n), max: 10n ** 13n }), fc.constantFrom(0, 2)), { freq: 6 }),
    day: fc.option(fc.integer({ min: -20000, max: 40000 }), { freq: 6 }),
    ok: fc.boolean(),
  });
  const rows = fc.array(row, { minLength: 3, maxLength: 25 }).filter((list) => list.some((one) => one.amount) && list.some((one) => one.day !== null));
  const plain = ([units, scale]: [bigint, number]): string => {
    const digits = (units < 0n ? -units : units).toString().padStart(scale + 1, '0');
    return `${units < 0n ? '-' : ''}${scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits}`;
  };

  it.each(['csv', 'xlsx'] as const)('as %s', async (format) => {
    await fc.assert(fc.property(rows, (list) => {
      const head = ['Name', 'Amount', 'Date', 'Ok'];
      const bytes = format === 'csv'
        ? writeCsv([head, ...list.map((one) => [one.name, one.amount && plain(one.amount), one.day === null ? null : toIso(one.day), one.ok ? 'yes' : 'no'])], { delimiter: ';' })
        : writeXlsx([{ name: 'a', rows: [head, ...list.map((one): XlsxCell[] => [one.name, one.amount && { number: plain(one.amount) }, one.day === null ? null : { number: String(one.day + 25569), format: 'yyyy-mm-dd' }, one.ok])] }]);
      const table = read(bytes, `a.${format}`).tables[0];
      expect(table?.columns.map((column) => column.type)).toEqual(['text', 'number', 'date', 'boolean']);
      list.forEach((one, i) => {
        const [name, amount, day, ok] = (table?.columns ?? []).map((column) => show(column, i));
        expect(name).toBe(one.name.trim());
        expect(amount === null ? null : Number(amount)).toBe(one.amount && Number(plain(one.amount)));
        expect(day).toBe(one.day === null ? null : toIso(one.day));
        expect(ok).toBe(String(one.ok));
      });
    }), { seed: 11, numRuns: 300 });
  });
});

describe('nothing changes or disappears in silence', () => {
  const cell = fc.oneof(
    { weight: 6, arbitrary: fc.constantFrom('4.50', '1,200.00', '$3', '12', '-7', '(8.25)', '$ -', '15%', '3/4/2026', '25/12/2025', '2026-01-05', 'Latte', 'Ana', 'yes', 'no') },
    { weight: 2, arbitrary: fc.constantFrom('', ' ', 'n/a', 'pending', '-', '  Tea ', '1.234,5', '31/02/2026', '€5', '007', 'Total', '1.234', '=1+1', 'TOTAL 12') },
  );
  it('every cell comes out equal, or an issue names its row', async () => {
    await fc.assert(fc.property(fc.array(fc.tuple(cell, cell, cell), { minLength: 1, maxLength: 14 }), (body) => {
      const outcome = readFile(writeCsv([['One', 'Two', 'Three'], ...body.map((cells) => cells.map((one) => one || null))]), 'a.csv');
      if (!outcome.ok) return;
      const { data } = outcome;
      const said = (row: number): Issue[] => data.issues.filter((issue) => issue.rows.includes(row));
      body.forEach((cells, i) => cells.forEach((written, c) => {
        const original = i + 2;
        if (written.trim() === '') return;
        const table = data.tables.find((one) => one.rowNumbers.includes(original));
        if (!table) {
          expect(said(original).some((issue) => issue.action === 'left_out' || issue.action === 'changed')).toBe(true);
          return;
        }
        const column = table.columns.find((one) => one.position === c);
        const index = table.rowNumbers.indexOf(original);
        const shown = column ? show(column, index) : null;
        const about = said(original).filter((issue) => issue.column === column?.ref || issue.column === null);
        if (shown === null) {
          expect(column?.unread[index]).toBe(written.trim());
          expect(about.length).toBeGreaterThan(0);
        } else if (column?.type === 'text') {
          expect(shown).toBe(written.trim());
          if (written !== written.trim()) expect(about.some((issue) => issue.code === 'spaces_removed')).toBe(true);
        } else if (column?.type !== 'date' && column?.type !== 'boolean') {
          const digits = (value: string): string => value.replace(/\D/g, '').replace(/^0+|0+$/g, '');
          expect(digits(shown)).toBe(digits(written));
        }
      }));
    }), { seed: 5, numRuns: 3000 });
  });
});

describe('speed', () => {
  const lines = Array.from({ length: 100_000 }, (_, i) => [
    toIso(20000 + (i % 365)), `T-${100000 + i}`, `Product ${i % 40}`, `Customer ${i % 900}`, String(1 + (i % 5)), `${(i * 7) % 900}.${String(i % 100).padStart(2, '0')}`, i % 9 === 0 ? 'Refunded' : 'Paid',
  ]);
  const head = ['Date', 'Ticket', 'Product', 'Customer', 'Quantity', 'Total', 'Status'];
  it('reads 100 000 rows of CSV and of XLSX in less than 5 seconds each', () => {
    const files = {
      'big.csv': writeCsv([head, ...lines]),
      'big.xlsx': writeXlsx([{ name: 'big', rows: [head, ...lines.map((line) => line.map((value, c): XlsxCell => (c === 4 || c === 5 ? { number: value } : value)))] }]),
    };
    for (const [name, bytes] of Object.entries(files)) {
      const start = performance.now();
      const data = read(bytes, name);
      const took = performance.now() - start;
      console.log(`${name}: ${Math.round(bytes.length / 1024)} kB in ${Math.round(took)} ms`);
      expect(data.tables[0]?.rowNumbers).toHaveLength(100_000);
      expect(data.issues).toEqual([]);
      expect(took).toBeLessThan(5000);
    }
  });
});
