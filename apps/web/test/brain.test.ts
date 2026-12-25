import { writeCsv } from '@ayb/writer';
import { describe, expect, it } from 'vitest';
import { Brain } from '../src/brain.ts';
import type { AnswerView, FileView } from '../src/protocol.ts';

const DAY = '2026-06-30';
function openCsv(brain: Brain, rows: string[][], language: 'en' | 'es' = 'en'): FileView {
  const opened = brain.handle('openFile', { name: 'mine.csv', bytes: writeCsv(rows), language, day: DAY });
  if (!opened.ok) throw new Error(opened.problem);
  return opened.file;
}
function answered(view: AnswerView): Extract<AnswerView, { kind: 'answer' }> {
  if (view.kind !== 'answer') throw new Error(`${view.kind}: ${view.text}`);
  return view;
}
const SALES = [['Date', 'Product', 'Amount'], ['2026-06-01', 'Tea', '$10.00'], ['2026-06-02', 'Coffee', '$20.00'], ['2026-06-03', 'Tea', '$5.50'], ['2026-06-04', 'Coffee', 'free']];

describe('what the worker answers', () => {
  it('the rows of a bar are the rows of its number', () => {
    const brain = new Brain();
    const file = openCsv(brain, SALES);
    const answer = answered(brain.handle('ask', { text: 'sales by product', language: 'en', previous: null }));
    const tea = answer.blocks[0]?.marks.findIndex((mark) => mark.label === 'Tea') ?? -1;
    expect(answer.blocks[0]?.marks[tea]?.text).toBe('$15.50');
    const [set] = brain.handle('marked', { answer: answer.id, block: 0, mark: tea });
    const rows = brain.handle('rows', { sheet: file.sheets[0]?.id ?? '', places: set?.rows ?? [] });
    expect(rows.map((row) => row.number)).toEqual([2, 4]);
    expect(brain.handle('csv', { answer: answer.id, block: 0, mark: tea }).trim().split(/\r?\n/)).toHaveLength(3);
  });

  it('a cell that is not a value stays as it was written, and is pointed at', () => {
    const brain = new Brain();
    const file = openCsv(brain, SALES);
    const [row] = brain.handle('rows', { sheet: file.sheets[0]?.id ?? '', places: [3] });
    expect(row).toEqual({ at: 3, number: 5, cells: ['4 Jun 2026', 'Coffee', 'free'], odd: [2] });
    expect(file.found.join(' ')).toMatch(/Amount/);
  });

  it('numbers of the original sheet and places of the table survive a title and an empty line', () => {
    const brain = new Brain();
    const file = openCsv(brain, [['My shop', '', ''], ['', '', ''], ...SALES.slice(0, 3), ['', '', ''], ...SALES.slice(3)]);
    const rows = brain.handle('rows', { sheet: file.sheets[0]?.id ?? '', places: [0, 1, 2, 3, 99, -1] });
    expect(rows.map((row) => row.number)).toEqual([4, 5, 7, 8]);
  });

  it('a follow-up uses the answer before, and nothing from another file', () => {
    const brain = new Brain();
    openCsv(brain, SALES);
    const first = answered(brain.handle('ask', { text: 'sales of tea', language: 'en', previous: null }));
    const next = answered(brain.handle('ask', { text: 'and coffee?', language: 'en', previous: first.id }));
    expect(next.blocks[0]?.marks[0]?.text).toBe('$20.00');
    openCsv(brain, SALES);
    expect(brain.handle('ask', { text: 'and coffee?', language: 'en', previous: next.id }).kind).not.toBe('answer');
    expect(brain.handle('marked', { answer: next.id, block: 0, mark: 0 })).toEqual([]);
  });

  it('a column corrected by the person changes what is understood', () => {
    const brain = new Brain();
    const file = openCsv(brain, [['When', 'Who', 'Paid', 'Owed'], ['2026-06-01', 'Ana', '$5.00', '$50.00'], ['2026-06-02', 'Leo', '$7.00', '$70.00']]);
    const owed = file.columns.find((column) => column.name === 'Owed');
    const changed = brain.handle('correct', { ref: owed?.ref ?? '', role: 'cost' });
    expect(changed.ok && changed.file.columns.find((column) => column.name === 'Owed')?.role).toBe('cost');
  });

  it('every doubt of the messy samples can be settled, one by one', () => {
    for (const id of ['cafe', 'builder', 'shop'] as const) {
      const brain = new Brain();
      let opened = brain.handle('openSample', { id, language: 'es', messy: true });
      for (let turn = 0; opened.ok && opened.file.doubts.length > 0; turn++) {
        expect(turn).toBeLessThan(12);
        const [doubt] = opened.file.doubts;
        opened = brain.handle('settle', { id: doubt?.id ?? '', option: doubt?.options[0]?.id ?? '' });
      }
      expect(opened.ok).toBe(true);
    }
  });

  it('a doubt points at the rows that it is about', () => {
    const brain = new Brain();
    const opened = brain.handle('openSample', { id: 'builder', language: 'en', messy: true });
    const doubts = opened.ok ? opened.file.doubts : [];
    expect(doubts.length).toBeGreaterThan(1);
    for (const { question, shows } of doubts) {
      const written = /^Is “(.+?)” the same/.exec(question)?.[1] ?? '';
      const rows = brain.handle('rows', { sheet: shows?.sheet ?? '', places: shows?.rows ?? [] });
      expect(rows.length, question).toBeGreaterThan(0);
      expect(rows.some((row) => row.cells[shows?.column ?? -1] === written), question).toBe(true);
    }
    // A date that can be read two ways is shown where it is.
    const dates = brain.handle('openFile', { name: 'dates.csv', bytes: new TextEncoder().encode('Day,Amount\n03/04/2026,$5.00\n05/06/2026,$7.00\n'), language: 'en', day: DAY });
    expect(dates.ok && dates.file.doubts[0]?.shows).toEqual({ sheet: 'dates', rows: [0, 1], column: 0 });
  });

  it('a damaged file is told in words, and the one before stays open', () => {
    const brain = new Brain();
    openCsv(brain, SALES);
    const broken = brain.handle('openFile', { name: 'bad.xlsx', bytes: new Uint8Array([80, 75, 3, 4, 9, 9, 9]), language: 'en', day: DAY });
    expect(broken).toMatchObject({ ok: false });
    expect(!broken.ok && broken.problem).toMatch(/file/i);
    expect(answered(brain.handle('ask', { text: 'total sales', language: 'en', previous: null })).blocks[0]?.marks[0]?.text).toBe('$35.50');
  });

  it('all the questions that are offered have an answer, in the three businesses and two languages', () => {
    for (const id of ['cafe', 'builder', 'shop'] as const) for (const language of ['en', 'es'] as const) {
      const brain = new Brain();
      const opened = brain.handle('openSample', { id, language, messy: false });
      const offered = opened.ok ? opened.file.suggestions : [];
      expect(offered.length).toBeGreaterThan(2);
      for (const text of offered) {
        const answer = answered(brain.handle('ask', { text, language, previous: null }));
        expect(answer.blocks.flatMap((block) => block.marks).some((mark) => mark.count > 0), text).toBe(true);
      }
      const report = brain.handle('report', { language });
      report.changes.forEach((item, index) => expect(answered(brain.handle('openReport', { part: 'changes', index, language })).question).toBe(item.sentence));
      report.worth.forEach((item, index) => expect(answered(brain.handle('openReport', { part: 'worth', index, language })).question).toBe(item.sentence));
    }
  });
});
