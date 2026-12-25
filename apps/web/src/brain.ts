import { composeAnswer, inOrder, Lookup, planToDraw, rowsToCsv, sayDay, sayDoubt, sayFileProblem, sayIssue, sayOptions, sayPlanProblem, sayRole, show, weeklyReport } from '@ayb/answer';
import { answerWithRules, suggest } from '@ayb/ask';
import { Role, type Catalog, type Choice, type Column, type Correction, type Dataset, type Language, type Mark, type Meaning, type Plan, type Report, type Result, type RowSet, type Table } from '@ayb/contracts';
import { createEngine, type Engine } from '@ayb/engine';
import { parseIso, toYmd } from '@ayb/exact';
import { applyMerges, catalogOf, understand } from '@ayb/meaning';
import { makeSample } from '@ayb/samples';
import { readFile, type DateOrder, type NumberStyle } from '@ayb/table';
import { writeXlsx } from '@ayb/writer';
import type { AnswerView, BlockView, DoubtView, FileView, MarkView, OpenResult, Replies, Requests, RowView } from './protocol.ts';

/** The three businesses stop on this day, whatever day it is today. */
const SAMPLE_DAY = '2026-12-13';
const MOST_SPOTS = 48;
const MOST_WIDE = 34;

/** A file and everything known about it. A new choice of the person makes all of it again. */
interface Open {
  readonly source: { readonly bytes: Uint8Array; readonly name: string; readonly own: boolean };
  readonly choices: Readonly<Record<string, DateOrder | NumberStyle>>;
  readonly corrections: readonly Correction[];
  readonly data: Dataset;
  readonly meaning: Meaning;
  readonly catalog: Catalog;
  readonly lookup: Lookup;
  readonly engine: Engine;
  readonly today: string;
  readonly dayGiven: boolean;
}

type Kept =
  | { readonly kind: 'answer'; readonly question: string; readonly plan: Plan; readonly result: Result; readonly marks: readonly (readonly Mark[])[] }
  | { readonly kind: 'choices'; readonly question: string; readonly choices: readonly Choice[] };

/**
 * All the thinking, without a screen: it runs inside a worker in the page, in the build to prepare the first view, and in the tests.
 */
export class Brain {
  #open: Open | null = null;
  readonly #kept = new Map<number, Kept>();
  #next = 1;
  #report: { readonly language: Language; readonly made: Report } | null = null;

  handle<K extends keyof Requests>(kind: K, request: Requests[K]): Replies[K] {
    const doors: { [Name in keyof Requests]: (request: Requests[Name]) => Replies[Name] } = {
      openSample: ({ id, language, messy }) => {
        const sample = makeSample(id, language, messy);
        return this.#load({ bytes: writeXlsx(sample.sheets), name: sample.fileName, own: messy }, language, {}, [], SAMPLE_DAY);
      },
      openFile: ({ name, bytes, language, day }) => this.#load({ bytes, name, own: true }, language, {}, [], day),
      settle: (one) => this.#settle(one.id, one.option),
      correct: ({ ref, role }) => this.#again({ corrections: [...this.#file.corrections.filter((one) => one.kind !== 'role' || one.column !== ref), { kind: 'role', column: ref, role }] }),
      speak: ({ language }) => ({ ok: true, file: this.#view(this.#file, language) }),
      ask: ({ text, language, previous }) => this.#ask(text, language, previous),
      choose: ({ from, choice }) => this.#choose(from, choice),
      report: ({ language }) => {
        const { title, span, changes, worth, notes } = this.#weekly(language);
        const bare = (items: Report['changes']) => items.map(({ sentence, because }) => ({ sentence, because }));
        return { title, span, changes: bare(changes), worth: bare(worth), notes };
      },
      openReport: ({ part, index, language }) => {
        const item = this.#weekly(language)[part][index];
        if (!item) throw new RangeError('No such item');
        return this.#answer(item.sentence, item.plan, language);
      },
      rows: ({ sheet, places }) => this.#rows(sheet, places),
      marked: ({ answer, block, mark }) => this.#setsOf(answer, block, mark).map(({ table, rows }, _, all) => ({ sheet: table, rows: this.#places(table, rows), elsewhere: all.reduce((sum, one) => sum + (one.table === table ? 0 : one.rows.length), 0) })),
      csv: ({ answer, block, mark }) => rowsToCsv(this.#file.data, this.#setsOf(answer, block, mark), this.#language),
    };
    return doors[kind](request);
  }

  #language: Language = 'en';

  get #file(): Open {
    if (!this.#open) throw new Error('No file is open');
    return this.#open;
  }

  // ---- opening a file

  #load(source: Open['source'], language: Language, choices: Open['choices'], corrections: readonly Correction[], day: string): OpenResult {
    this.#language = language;
    const outcome = readFile(source.bytes, source.name, { choices });
    if (!outcome.ok) return { ok: false, problem: sayFileProblem(outcome.problem, language) };
    const data = applyMerges(outcome.data, corrections);
    const meaning = understand(data, corrections);
    const catalog = catalogOf(data, meaning);
    // "Last month" is counted from the last day of the file, unless the file reaches today.
    const last = catalog.tables.flatMap((table) => (table.mainAmount ? table.columns.filter((column) => column.ref === table.mainDate) : [])).flatMap((column) => column.last ?? []).sort().at(-1);
    const today = last && last < day ? last : day;
    this.#open = { source, choices, corrections, data, meaning, catalog, lookup: new Lookup(catalog), engine: createEngine(data, meaning.joins), today, dayGiven: today === day };
    this.#kept.clear();
    this.#report = null;
    return { ok: true, file: this.#view(this.#open, language) };
  }

  #again(change: Partial<Pick<Open, 'choices' | 'corrections'>>): OpenResult {
    const { source, choices, corrections, today } = this.#file;
    return this.#load(source, this.#language, change.choices ?? choices, change.corrections ?? corrections, today);
  }

  #settle(id: string, option: string): OpenResult {
    const file = this.#file;
    const asked = file.data.issues.find((issue) => issue.action === 'asked' && issue.column === id);
    if (asked) return this.#again({ choices: { ...file.choices, [id]: option as DateOrder | NumberStyle } });
    const doubt = file.meaning.doubts.find((one) => one.id === id);
    if (!doubt) return { ok: true, file: this.#view(file, this.#language) };
    const said: Correction = doubt.merge
      ? { kind: option === 'yes' ? 'merge' : 'keep_apart', merge: doubt.merge }
      : { kind: doubt.kind === 'main_date' ? 'main_date' : 'main_amount', table: doubt.table, column: option };
    return this.#again({ corrections: [...file.corrections, said] });
  }

  #view(file: Open, language: Language): FileView {
    this.#language = language;
    const { data, meaning, catalog, lookup } = file;
    const nameOf = (ref: string | null): string | null => (ref === null ? null : (data.tables.flatMap((table) => table.columns).find((column) => column.ref === ref)?.name ?? null));
    const asked = data.issues.filter((issue) => issue.action === 'asked');
    const doubts: DoubtView[] = [
      ...asked.map((issue) => {
        const rows = new Set(issue.rows);
        return { id: issue.column ?? '', question: sayIssue(issue, nameOf(issue.column), language), options: sayOptions(issue, language), shows: this.#shows(data, issue.table, issue.column, (number) => rows.has(number)) };
      }),
      ...meaning.doubts.map((doubt) => {
        const { merge } = doubt;
        const cells = data.tables.flatMap((table) => table.columns).find((column) => column.ref === merge?.column)?.cells;
        return { id: doubt.id, ...sayDoubt(doubt, lookup, language), shows: merge && cells ? this.#shows(data, doubt.table, merge.column, (_, row) => merge.variants.includes(String(cells[row]))) : null };
      }),
    ];
    return {
      name: file.source.name,
      own: file.source.own,
      sheets: data.tables.map((table) => ({
        id: table.id, name: table.name, count: table.rowNumbers.length,
        columns: table.columns.map((column) => ({ name: column.name, right: column.type !== 'text' && column.type !== 'date' && column.type !== 'boolean', wide: wide(column, language) })),
      })),
      doubts,
      found: data.issues.filter((issue) => issue.action !== 'asked').map((issue) => `${data.tables.length > 1 && issue.table ? `${issue.sheet}. ` : ''}${sayIssue(issue, nameOf(issue.column), language)}`),
      columns: catalog.tables.flatMap((table) => table.columns.map((column) => ({ ref: column.ref, sheet: table.name, name: column.name, role: column.role }))),
      roles: Role.options.map((id) => ({ id, label: sayRole(id, language) })),
      suggestions: this.#suggestions(language),
      counting: file.dayGiven && file.source.own ? null : sayDay(parseIso(file.today) ?? 0, language),
    };
  }

  /** The places of the rows that a doubt is about. A few hundred are enough to understand it. */
  #shows(data: Dataset, id: string | null, column: string | null, isIt: (number: number, row: number) => boolean): DoubtView['shows'] {
    const table = data.tables.find((one) => one.id === id);
    const rows: number[] = [];
    for (let row = 0; table && row < table.rowNumbers.length && rows.length < 300; row++) if (isIt(table.rowNumbers[row] ?? 0, row)) rows.push(row);
    return table && rows.length > 0 ? { sheet: table.id, rows, column: table.columns.findIndex((one) => one.ref === column) } : null;
  }

  /** Only questions whose answer has something to look at. */
  #suggestions(language: Language, without: readonly string[] = []): string[] {
    const { catalog, today, engine } = this.#file;
    return suggest(catalog, language, today).filter(({ label, plan }) => {
      if (without.includes(label)) return false;
      const ran = engine.run(plan, today);
      return ran.ok && ran.result.blocks.some((block) => block.total.rows.length > 0 && (plan.groupBy.length === 0 || block.groupCount > 1));
    }).map((choice) => choice.label);
  }

  // ---- answering

  #ask(text: string, language: Language, previous: number | null): AnswerView {
    const { catalog, today } = this.#file;
    const before = previous === null ? undefined : this.#kept.get(previous);
    const reply = answerWithRules({ text: text.slice(0, 500), language, catalog, today, previous: before?.kind === 'answer' ? before.plan : null });
    if (reply.kind === 'plan') return this.#answer(text, reply.plan, reply.language);
    const id = this.#keep({ kind: 'choices', question: text, choices: reply.choices });
    return { kind: reply.kind, id, question: text, language: reply.language, text: reply.kind === 'clarify' ? reply.question : reply.text, choices: reply.choices.map((choice) => choice.label) };
  }

  #choose(from: number, choice: number): AnswerView {
    const kept = this.#kept.get(from);
    const chosen = kept?.kind === 'choices' ? kept.choices[choice] : undefined;
    if (!kept || !chosen) throw new RangeError('No such choice');
    // What was asked, plus what was chosen: "How much did I make? What I sold".
    return this.#answer(chosen.label.endsWith('?') || !kept.question ? chosen.label : `${kept.question.replace(/[\s·]+$/, '')} · ${chosen.label}`, chosen.plan, this.#language);
  }

  #answer(question: string, plan: Plan, language: Language): AnswerView {
    const { catalog, engine, lookup, today } = this.#file;
    const ran = engine.run(planToDraw(plan, lookup), today);
    if (!ran.ok) {
      const [problem] = ran.problems;
      const id = this.#keep({ kind: 'choices', question, choices: [] });
      return { kind: 'cannot', id, question, language, text: problem ? sayPlanProblem(problem, lookup, language) : '', choices: [] };
    }
    const answer = composeAnswer({ plan, result: ran.result, catalog, language });
    const id = this.#keep({ kind: 'answer', question, plan, result: ran.result, marks: answer.blocks.map((block) => block.chart.marks) });
    return {
      kind: 'answer', id, question, language, notes: answer.notes,
      blocks: answer.blocks.map((block): BlockView => ({
        sentence: block.sentence, headline: block.headline, detail: block.detail,
        kind: block.chart.kind, ordered: inOrder(ran.result.plan, lookup), ticks: block.chart.ticks, zero: block.chart.zero, series: block.chart.series, marks: block.chart.marks.map((mark) => this.#mark(mark)),
      })),
      next: this.#suggestions(language, [question]).slice(0, 4),
    };
  }

  #mark({ label, text, start, size, negative, at, width, missing, strong, incomplete, before, series, rows }: Mark): MarkView {
    const [most] = [...rows].sort((a, b) => b.rows.length - a.rows.length);
    const places = most ? this.#places(most.table, spread(most.rows, MOST_SPOTS)) : [];
    return { label, text, start, size, negative, at, width, missing, strong, incomplete, before, series, count: rows.reduce((sum, set) => sum + set.rows.length, 0), sheet: most?.table ?? null, spots: places };
  }

  #keep(kept: Kept): number {
    const id = this.#next++;
    this.#kept.set(id, kept);
    // Going back works for the last fifty questions.
    const [oldest] = this.#kept.keys();
    if (this.#kept.size > 50 && oldest !== undefined) this.#kept.delete(oldest);
    return id;
  }

  #weekly(language: Language): Report {
    if (this.#report?.language !== language) {
      const { catalog, today, engine } = this.#file;
      this.#report = { language, made: weeklyReport({ catalog, language, today, run: (plan) => { const ran = engine.run(plan, today); return ran.ok ? ran.result : null; } }) };
    }
    return this.#report.made;
  }

  // ---- the rows

  #setsOf(answer: number, block: number, mark: number | null): readonly RowSet[] {
    const kept = this.#kept.get(answer);
    if (kept?.kind !== 'answer') return [];
    return mark === null ? (kept.result.blocks[block]?.total.rows ?? []) : (kept.marks[block]?.[mark]?.rows ?? []);
  }

  #table(id: string): Table {
    const table = this.#file.data.tables.find((one) => one.id === id);
    if (!table) throw new RangeError('No such sheet');
    return table;
  }

  /** From the numbers of the original sheet to places in the table. Both grow, so one pass is enough. */
  #places(id: string, rows: readonly number[]): number[] {
    const { rowNumbers } = this.#table(id);
    let at = 0;
    return rows.map((row) => {
      while (at < rowNumbers.length && (rowNumbers[at] ?? 0) < row) at++;
      return at;
    });
  }

  #rows(id: string, places: readonly number[]): RowView[] {
    const table = this.#table(id);
    return places.filter((at) => at >= 0 && at < table.rowNumbers.length).map((at) => ({
      at, number: table.rowNumbers[at] ?? 0,
      cells: table.columns.map((column) => written(column, at, this.#language)),
      odd: table.columns.flatMap((column, index) => (column.unread[at] === undefined ? [] : [index])),
    }));
  }
}

/** A few of many, spread evenly, the first and the last included. */
function spread(rows: readonly number[], most: number): number[] {
  if (rows.length <= most) return [...rows];
  return Array.from({ length: most }, (_, i) => rows[Math.round((i * (rows.length - 1)) / (most - 1))] ?? 0);
}

const SHORT = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] };

/** A cell as the sheet shows it. What could not be read stays as it was written. */
function written(column: Column, at: number, language: Language): string {
  const cell = column.cells[at] ?? null;
  if (cell === null) return column.unread[at] ?? '';
  if (typeof cell === 'number') {
    const { year, month, day } = toYmd(cell);
    const minutes = column.times?.[at] ?? null;
    return `${day} ${SHORT[language][month - 1] ?? ''} ${year}${minutes === null ? '' : ` ${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`}`;
  }
  if (typeof cell === 'bigint') return show({ n: cell, d: 10n ** BigInt(column.scale) }, { kind: column.type === 'money' ? 'money' : column.type === 'percent' ? 'percent' : 'number', currency: column.currency ?? column.currencies?.[at] ?? null, scale: column.scale }, language);
  if (typeof cell === 'boolean') return cell ? (language === 'en' ? 'Yes' : 'Sí') : 'No';
  return cell;
}

function wide(column: Column, language: Language): number {
  let most = column.name.length;
  const step = Math.max(1, Math.floor(column.cells.length / 200));
  for (let at = 0; at < column.cells.length; at += step) most = Math.max(most, written(column, at, language).length);
  return Math.min(MOST_WIDE, most);
}
