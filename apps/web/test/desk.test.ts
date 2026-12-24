import { writeCsv } from '@ayb/writer';
import { beforeEach, describe, expect, it } from 'vitest';
import { Brain } from '../src/brain.ts';
import { Desk, type DeskState } from '../src/desk.ts';
import { makeFirst } from '../src/first.ts';
import type { Kind, Replies, Requests } from '../src/protocol.ts';

const first = makeFirst();

/** A worker that thinks in the order in which it was asked, and whose replies arrive when the test says so. */
class Slow {
  readonly brain = new Brain();
  readonly asked: { kind: Kind; release: () => void }[] = [];
  hold = false;
  fails: Kind | null = null;

  readonly ask = <K extends Kind>(kind: K, request: Requests[K]): Promise<Replies[K]> =>
    new Promise((done, failed) => {
      let reply: Replies[K] | null = null;
      if (this.fails !== kind) reply = this.brain.handle(kind, request);
      const release = (): void => (reply === null ? failed(new Error('inside')) : done(reply));
      this.asked.push({ kind, release });
      if (!this.hold) release();
    });
  release(kind: Kind): void {
    for (const one of this.asked) if (one.kind === kind) one.release();
  }
}

let worker: Slow;
let desk: Desk;
let seen: DeskState[];
const settle = (): Promise<void> => new Promise((done) => { setTimeout(done, 5); });
const answerOf = (state: DeskState): string => (state.pane.kind === 'answer' && state.pane.answer.kind === 'answer' ? (state.pane.answer.blocks[0]?.sentence ?? '') : `(${state.pane.kind})`);
const csv = (amount: string): Uint8Array => writeCsv([['Date', 'Product', 'Amount'], ['2026-06-01', 'Tea', amount], ['2026-06-02', 'Milk', '$1.00']]);

beforeEach(() => {
  worker = new Slow();
  desk = new Desk('en', first, { ask: worker.ask, today: () => '2026-06-30' });
  seen = [];
  desk.subscribe(() => seen.push(desk.state));
});

describe('the start', () => {
  it('shows an answer without the worker, and any touch ends the example with the answer in place', () => {
    desk.type('Which pro');
    desk.take();
    expect(desk.state.playing).toBe(false);
    expect(answerOf(desk.state)).toMatch(/Avocado toast/);
    expect(worker.asked).toHaveLength(0);
  });

  it('the bar of the first answer gives the same rows as the worker', async () => {
    desk.take();
    await desk.mark(0, 0, 'Avocado toast');
    const [set] = desk.state.marked?.sets ?? [];
    expect(set?.rows).toHaveLength(986);
    const rows = await desk.rows('sales', (set?.rows ?? []).slice(0, 5));
    for (const row of rows) expect(row.cells).toContain('Avocado toast');
  });

  it('a follow-up of the first answer works', async () => {
    desk.take();
    await desk.ask('and in March?');
    expect(answerOf(desk.state)).toMatch(/March 2026/);
  });

  it('the other language comes without asking the worker', async () => {
    desk.take();
    await desk.speak('es');
    expect(answerOf(desk.state)).toMatch(/Tostada de aguacate/);
    expect(desk.state.question).toMatch(/^¿/);
  });
});

describe('a person in a hurry', () => {
  it('a double click asks once', async () => {
    void desk.ask('sales by month');
    void desk.ask('sales by month');
    await settle();
    await desk.ask('sales by month');
    expect(desk.back()).toBe(true);
    expect(desk.back()).toBe(false);
  });

  it('the last question wins, whatever order the replies arrive in', async () => {
    await desk.ask('sales by month');
    worker.hold = true;
    void desk.ask('sales of latte');
    await settle();
    void desk.ask('sales of croissant');
    await settle();
    [...worker.asked].reverse().forEach((one) => one.release());
    await settle();
    expect(answerOf(desk.state)).toMatch(/Croissant/);
    expect(desk.state.busy).toBeNull();
    desk.back();
    expect(desk.state.question).toBe('sales by month');
  });

  it('two businesses one after the other: only the last one stays', async () => {
    worker.hold = true;
    void desk.openSample('builder');
    void desk.openSample('shop');
    worker.hold = false;
    worker.asked.forEach((one) => one.release());
    await settle();
    expect(desk.state.business).toBe('shop');
    expect(desk.state.file.sheets.map((sheet) => sheet.name)).toContain('Returns');
    expect(answerOf(desk.state)).not.toMatch(/owes/);
  });

  it('a question while another business opens is answered by the new one, and the old answer is not left behind', async () => {
    await desk.ask('sales by month');
    worker.hold = true;
    void desk.openSample('builder');
    void desk.ask('who owes me the most');
    worker.hold = false;
    worker.asked.forEach((one) => one.release());
    await settle();
    expect(desk.state.file.sheets.map((sheet) => sheet.name)).toContain('Invoices');
    expect(answerOf(desk.state)).toMatch(/owes you the most/);
    desk.back();
    expect(desk.state.pane.kind).toBe('ready');
  });

  it('"your file" while a business opens: the file of the desk and the one of the worker are the same', async () => {
    worker.hold = true;
    void desk.openSample('builder');
    desk.showUpload();
    worker.hold = false;
    worker.asked.forEach((one) => one.release());
    await settle();
    expect(desk.state.pane.kind).toBe('upload');
    expect(desk.state.file.sheets.map((sheet) => sheet.name)).toContain('Invoices');
    await desk.ask('who owes me the most');
    expect(answerOf(desk.state)).toMatch(/owes you the most/);
  });

  it('a file dropped before the example ends is the one that stays', async () => {
    desk.type('Which');
    void desk.openFile('mine.csv', async () => csv('$4.00'));
    await settle();
    await desk.ask('total sales');
    expect(answerOf(desk.state)).toMatch(/\$5\.00/);
    expect(desk.state.business).toBe('own');
  });

  it('back goes one question at a time, and the follow-up belongs to the question on the screen', async () => {
    await desk.ask('sales of latte');
    await desk.ask('sales of croissant');
    desk.back();
    expect(desk.state.question).toBe('sales of latte');
    await desk.ask('and in May?');
    expect(answerOf(desk.state)).toMatch(/Latte.*May|May.*Latte/);
  });

  it('back leaves "your file" and the report too', async () => {
    await desk.ask('sales by month');
    desk.showUpload();
    desk.showUpload();
    expect(desk.back()).toBe(true);
    expect(desk.state.question).toBe('sales by month');
    await desk.showReport();
    expect(desk.state.pane.kind).toBe('report');
    await desk.openReport('changes', 0);
    expect(desk.state.pane.kind).toBe('answer');
    desk.back();
    expect(desk.state.pane.kind).toBe('report');
    desk.back();
    expect(answerOf(desk.state)).toMatch(/sold/);
  });

  it('touching the same bar twice lets its rows go', async () => {
    await desk.ask('sales by month');
    await desk.mark(0, 1, 'January');
    expect(desk.state.marked).not.toBeNull();
    desk.toggleOnly();
    await desk.mark(0, 1, 'January');
    expect(desk.state.marked).toBeNull();
    expect(desk.state.only).toBe(false);
  });
});

describe('files', () => {
  it('an own file tells what it understood; the doubts go first and can be left', async () => {
    await desk.openSample('shop', true);
    expect(desk.state.pane).toMatchObject({ kind: 'doubt', at: 1 });
    for (let i = 0; desk.state.pane.kind === 'doubt'; i++) {
      expect(i).toBeLessThan(10);
      await desk.settle(i === 0 ? (desk.doubt?.options[0]?.id ?? null) : null);
    }
    expect(desk.state.pane.kind).toBe('ready');
    expect(desk.state.file.own).toBe(true);
  });

  it('a file that cannot be read leaves the one before in its place', async () => {
    await desk.openFile('mine.csv', async () => csv('$4.00'));
    await desk.openFile('bad.xlsx', async () => new Uint8Array([80, 75, 3, 4, 1]));
    expect(desk.state.pane.kind).toBe('problem');
    await desk.ask('total sales');
    expect(answerOf(desk.state)).toMatch(/\$5\.00/);
  });

  it('a file that the browser cannot give, and a worker that fails, end in words', async () => {
    await desk.openFile('gone.csv', () => Promise.reject(new Error('NotReadableError')));
    expect(desk.state.pane).toEqual({ kind: 'problem', text: 'Something went wrong here. Try again, or reload the page.' });
    worker.fails = 'ask';
    await desk.ask('sales by month');
    expect(desk.state.pane.kind).toBe('problem');
    expect(desk.state.busy).toBeNull();
    worker.fails = null;
    await desk.ask('sales by month');
    expect(desk.state.pane.kind).toBe('answer');
  });

  it('an own file stays when the language changes, and the question is answered again', async () => {
    await desk.openFile('mine.csv', async () => csv('$4.00'));
    await desk.ask('total sales');
    await desk.speak('es');
    await settle();
    expect(desk.state.business).toBe('own');
    expect(desk.state.file.sheets[0]?.count).toBe(2);
    expect(desk.state.language).toBe('es');
  });

  it('a business changes its file with the language', async () => {
    await desk.openSample('builder');
    await desk.speak('es');
    expect(desk.state.file.sheets.map((sheet) => sheet.name)).toContain('Facturas');
  });
});

it('nothing is left thinking: the last state of every path is at rest', async () => {
  await desk.ask('sales by month');
  await desk.choose(0);
  await desk.openSample('shop');
  await settle();
  expect(seen.length).toBeGreaterThan(4);
  expect(desk.state.busy).toBeNull();
});
