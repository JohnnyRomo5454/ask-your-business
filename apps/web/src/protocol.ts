import type { Language, Role } from '@ayb/contracts';
import type { SampleId } from '@ayb/samples';

/** What travels between the screen and the worker. Everything is already written for the person: the screen formats nothing. */

export interface SheetView {
  readonly id: string;
  readonly name: string;
  readonly count: number;
  readonly columns: readonly { readonly name: string; readonly right: boolean; /** Letters of its widest cell. */ readonly wide: number }[];
}

export interface RowView {
  /** Place in the table, from 0. */
  readonly at: number;
  /** Number in the original sheet. */
  readonly number: number;
  readonly cells: readonly string[];
  /** Cells that have something written that is not a value. */
  readonly odd: readonly number[];
}

export interface DoubtView {
  readonly id: string;
  readonly question: string;
  readonly options: readonly { readonly id: string; readonly label: string }[];
  /** The rows and the column that it is about, to have them in view while answering. */
  readonly shows: { readonly sheet: string; readonly rows: readonly number[]; readonly column: number } | null;
}

export interface ColumnView {
  readonly ref: string;
  readonly sheet: string;
  readonly name: string;
  readonly role: Role;
}

export interface FileView {
  readonly name: string;
  readonly own: boolean;
  readonly sheets: readonly SheetView[];
  readonly doubts: readonly DoubtView[];
  /** What was repaired or left out. */
  readonly found: readonly string[];
  readonly columns: readonly ColumnView[];
  readonly roles: readonly { readonly id: Role; readonly label: string }[];
  readonly suggestions: readonly string[];
  /** The day from which "last month" is counted, when it is not today. */
  readonly counting: string | null;
}

export interface MarkView {
  readonly label: string;
  readonly text: string;
  readonly start: number;
  readonly size: number;
  readonly negative: boolean;
  readonly at: number;
  readonly width: number;
  readonly missing: boolean;
  readonly strong: boolean;
  readonly incomplete: boolean;
  readonly before: { readonly text: string; readonly start: number; readonly size: number } | null;
  readonly series: number;
  /** How many rows made it, and in which sheet most of them are. */
  readonly count: number;
  readonly sheet: string | null;
  /** Places of some of those rows, spread evenly: enough to show them travelling. */
  readonly spots: readonly number[];
}

export interface BlockView {
  readonly sentence: string;
  readonly headline: string | null;
  readonly detail: string | null;
  readonly kind: 'bars' | 'line' | 'number' | 'list';
  /** Months, hours, days of the week: they stay in their order and side by side. */
  readonly ordered: boolean;
  readonly marks: readonly MarkView[];
  readonly ticks: readonly { readonly at: number; readonly text: string }[];
  readonly zero: number;
  readonly series: readonly string[];
}

export type AnswerView =
  | { readonly kind: 'answer'; readonly id: number; readonly question: string; readonly language: Language; readonly blocks: readonly BlockView[]; readonly notes: readonly string[]; readonly next: readonly string[] }
  | { readonly kind: 'clarify' | 'cannot'; readonly id: number; readonly question: string; readonly language: Language; readonly text: string; readonly choices: readonly string[] };

export interface ReportView {
  readonly title: string;
  readonly span: string;
  readonly changes: readonly { readonly sentence: string; readonly because: string | null }[];
  readonly worth: readonly { readonly sentence: string; readonly because: string | null }[];
  readonly notes: readonly string[];
}

export interface MarkedView {
  readonly sheet: string;
  /** Places of the rows in the table. */
  readonly rows: readonly number[];
  /** Rows of other sheets that also count. */
  readonly elsewhere: number;
}

export type OpenResult = { readonly ok: true; readonly file: FileView } | { readonly ok: false; readonly problem: string };

/** What the screen may ask. Each one has its answer below. */
export interface Requests {
  openSample: { id: SampleId; language: Language; messy: boolean };
  openFile: { name: string; bytes: Uint8Array; language: Language; day: string };
  settle: { id: string; option: string };
  correct: { ref: string; role: Role };
  speak: { language: Language };
  ask: { text: string; language: Language; previous: number | null };
  choose: { from: number; choice: number };
  report: { language: Language };
  openReport: { part: 'changes' | 'worth'; index: number; language: Language };
  rows: { sheet: string; places: readonly number[] };
  marked: { answer: number; block: number; mark: number };
  csv: { answer: number; block: number; mark: number | null };
}
export interface Replies {
  openSample: OpenResult;
  openFile: OpenResult;
  settle: OpenResult;
  correct: OpenResult;
  speak: OpenResult;
  ask: AnswerView;
  choose: AnswerView;
  report: ReportView;
  openReport: AnswerView;
  rows: readonly RowView[];
  marked: readonly MarkedView[];
  csv: string;
}
export type Kind = keyof Requests;
