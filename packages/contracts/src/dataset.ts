import { z } from 'zod';
import { ColumnRef, Currency, TableId } from './common.ts';

export const ColumnType = z.enum(['text', 'number', 'money', 'percent', 'date', 'boolean']);
export type ColumnType = z.infer<typeof ColumnType>;

export const Cell = z.union([z.string(), z.bigint(), z.int(), z.boolean(), z.null()]);
export type Cell = z.infer<typeof Cell>;

const fits: Record<ColumnType, (cell: Cell) => boolean> = {
  text: (cell) => typeof cell === 'string',
  number: (cell) => typeof cell === 'bigint',
  money: (cell) => typeof cell === 'bigint',
  percent: (cell) => typeof cell === 'bigint',
  date: (cell) => typeof cell === 'number',
  boolean: (cell) => typeof cell === 'boolean',
};

export const Column = z
  .strictObject({
    ref: ColumnRef,
    /** The header, as written. */
    name: z.string(),
    /** Position in the sheet: 0 is column A. */
    position: z.int().nonnegative(),
    type: ColumnType,
    /** Decimals of the integers in `cells`. A percent of 15 % is 0.15. */
    scale: z.int().min(0).max(30),
    /** One currency for the whole column. */
    currency: Currency.nullable(),
    /** One currency per row, only when the column mixes them. */
    currencies: z.array(Currency.nullable()).nullable(),
    /** Text for text, integers for numbers, days since 1970-01-01 for dates. */
    cells: z.array(Cell),
    /** Minutes after midnight, only when a date column also has the time. */
    times: z.array(z.int().min(0).max(1439).nullable()).nullable(),
    /** What was written where a value could not be read, by index. */
    unread: z.record(z.string().regex(/^\d+$/), z.string()),
  })
  .superRefine((column, context) => {
    const wrong = column.cells.findIndex((cell) => cell !== null && !fits[column.type](cell));
    if (wrong >= 0) context.addIssue({ code: 'custom', path: ['cells', wrong], message: `Not a ${column.type}` });
    if (column.type !== 'money' && (column.currency !== null || column.currencies !== null)) {
      context.addIssue({ code: 'custom', path: ['currency'], message: 'Only money has a currency' });
    }
    if (column.currency !== null && column.currencies !== null) {
      context.addIssue({ code: 'custom', path: ['currencies'], message: 'One currency or a mix, not both' });
    }
    for (const key of ['currencies', 'times'] as const) {
      const list = column[key];
      if (list && list.length !== column.cells.length) context.addIssue({ code: 'custom', path: [key], message: 'One per row' });
    }
  });
export type Column = z.infer<typeof Column>;

export const Table = z
  .strictObject({
    id: TableId,
    /** The name of the sheet, or of the file for a CSV. */
    name: z.string(),
    headerRow: z.int().positive(),
    /** Original row number of each row, always growing. */
    rowNumbers: z.array(z.int().positive()),
    columns: z.array(Column).min(1),
  })
  .superRefine((table, context) => {
    const seen = new Set<string>();
    table.columns.forEach((column, index) => {
      if (column.cells.length !== table.rowNumbers.length) {
        context.addIssue({ code: 'custom', path: ['columns', index, 'cells'], message: 'One cell per row' });
      }
      if (!column.ref.startsWith(`${table.id}.`)) context.addIssue({ code: 'custom', path: ['columns', index, 'ref'], message: 'From another table' });
      if (seen.has(column.ref)) context.addIssue({ code: 'custom', path: ['columns', index, 'ref'], message: 'Repeated column' });
      seen.add(column.ref);
    });
    if (table.rowNumbers.some((row, index) => index > 0 && row <= (table.rowNumbers[index - 1] ?? 0))) {
      context.addIssue({ code: 'custom', path: ['rowNumbers'], message: 'Rows must grow' });
    }
  });
export type Table = z.infer<typeof Table>;

export const IssueCode = z.enum([
  // where the table is
  'text_above_skipped', 'note_skipped', 'total_skipped', 'repeated_header_skipped', 'sheet_empty', 'several_tables_in_sheet',
  'header_missing', 'header_repeated', 'header_cleaned',
  'hidden_rows_included', 'hidden_columns_included', 'hidden_sheet_included', 'merged_cells',
  // what a cell is
  'encoding_assumed', 'spaces_removed', 'value_not_read', 'error_cell', 'formula_without_value',
  'number_style_used', 'number_style_unclear', 'dash_is_zero', 'two_digit_year', 'currencies_mixed', 'currency_partly_missing', 'currency_from_column',
  'date_order_used', 'date_order_unclear', 'dates_maybe_swapped', 'date_not_possible', 'time_of_day_kept', 'duplicate_rows', 'names_merged',
]);
export type IssueCode = z.infer<typeof IssueCode>;

export const Issue = z
  .strictObject({
    code: IssueCode,
    table: TableId.nullable(),
    /** The name of the sheet, for the person. */
    sheet: z.string(),
    column: ColumnRef.nullable(),
    /** The original rows it touches. Empty when it is about the whole sheet or column. */
    rows: z.array(z.int().positive()),
    /** Up to five examples of what was found, as written. */
    found: z.array(z.string()).max(5),
    /** kept: it is there as written. changed: it is there, repaired. left_out: it does not count. asked: it waits for an answer. */
    action: z.enum(['kept', 'changed', 'left_out', 'asked']),
    /** What it became, when it changed. */
    became: z.string().nullable(),
    /** The two or three readings to choose from, when it is a question. */
    options: z.array(z.strictObject({ id: z.string().min(1), example: z.string() })).max(3),
  })
  .refine((issue) => (issue.action === 'asked') === issue.options.length >= 2, {
    message: 'A question has two or three options, and only a question has them',
    path: ['options'],
  });
export type Issue = z.infer<typeof Issue>;

export const Dataset = z
  .strictObject({
    name: z.string(),
    tables: z.array(Table),
    issues: z.array(Issue),
  })
  .refine((data) => new Set(data.tables.map((table) => table.id)).size === data.tables.length, {
    message: 'Repeated table',
    path: ['tables'],
  });
export type Dataset = z.infer<typeof Dataset>;

/** Why a file cannot be used at all. Each one has its own message for the person. */
export const FileProblem = z.enum([
  'empty', 'no_rows', 'too_big', 'inflates_too_much', 'too_many_rows', 'too_many_columns', 'damaged', 'password', 'old_excel', 'not_a_spreadsheet',
]);
export type FileProblem = z.infer<typeof FileProblem>;
