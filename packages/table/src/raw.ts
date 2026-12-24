/** What Excel says about a number through its format. */
export type NumberLook = 'plain' | 'date' | 'datetime' | 'time' | 'percent' | 'money' | 'code';

/** A cell before anybody decides what it is. */
export type RawCell =
  | null
  | string
  | boolean
  | { readonly kind: 'number'; readonly text: string; readonly look: NumberLook; readonly currency: string | null; readonly digits: number }
  | { readonly kind: 'date'; readonly day: number; readonly minutes: number | null }
  | { readonly kind: 'error'; readonly text: string }
  | { readonly kind: 'pending_formula' };

export interface RawRow {
  /** As Excel shows it. */
  readonly number: number;
  readonly cells: RawCell[];
}

export interface RawSheet {
  readonly name: string;
  readonly hidden: boolean;
  readonly rows: RawRow[];
  readonly hiddenRows: number[];
  readonly hiddenColumns: number[];
  /** Cells that got the value of the merged one above, and merges whose number was not repeated. */
  readonly merged: { readonly filled: { row: number; column: number }[]; readonly numbers: number[] };
  readonly encodingAssumed: boolean;
}

export const LIMITS = {
  /** Bytes of the file. */
  fileBytes: 40 * 1024 * 1024,
  /** Bytes of everything inside an XLSX once inflated. */
  inflatedBytes: 400 * 1024 * 1024,
  rows: 200_000,
  columns: 200,
  sheets: 60,
} as const;
export type Limits = { readonly [Key in keyof typeof LIMITS]: number };

/** Why a file cannot be used at all. Each one has its own message for the person. */
export type FileProblem =
  | 'empty' | 'no_rows' | 'too_big' | 'inflates_too_much' | 'too_many_rows' | 'too_many_columns'
  | 'damaged' | 'password' | 'old_excel' | 'not_a_spreadsheet';

export class Unreadable extends Error {
  readonly problem: FileProblem;
  constructor(problem: FileProblem) {
    super(problem);
    this.problem = problem;
  }
}
