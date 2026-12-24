import { z } from 'zod';

/** A table id: lowercase letters, digits and underscores, in any alphabet. */
export const TableId = z.string().regex(/^[\p{L}\p{N}_]{1,64}$/u);
export type TableId = z.infer<typeof TableId>;

/** "table.column". The only way to name a column, in a plan or anywhere else. */
export const ColumnRef = z.string().regex(/^[\p{L}\p{N}_]{1,64}\.[\p{L}\p{N}_]{1,64}$/u);
export type ColumnRef = z.infer<typeof ColumnRef>;

export function tableOf(ref: ColumnRef): TableId {
  return ref.slice(0, ref.indexOf('.'));
}

export const Currency = z.string().regex(/^[A-Z]{3}$|^\$$/, 'An ISO code, or "$" when the file does not say which dollar or peso');
export type Currency = z.infer<typeof Currency>;

/** From year 1000 on: the same days that `parseIso` reads. */
export const IsoDay = z.iso.date().refine((text) => text >= '1000', 'Too long ago');
export type IsoDay = z.infer<typeof IsoDay>;

export const PeriodName = z.enum(['day', 'week', 'month', 'quarter', 'year']);

export const Language = z.enum(['en', 'es']);
export type Language = z.infer<typeof Language>;

/** Original row numbers of a sheet, as Excel shows them. */
export const RowSet = z.strictObject({
  table: TableId,
  rows: z.array(z.int().positive()),
});
export type RowSet = z.infer<typeof RowSet>;

export const Fraction = z.strictObject({
  n: z.bigint(),
  d: z.bigint().positive(),
});
