import { z } from 'zod';
import { ColumnRef, TableId } from './common.ts';

export const Role = z.enum([
  // time
  'date', 'due_date', 'paid_date', 'hour',
  // money and quantities
  'amount', 'cost', 'unit_price', 'paid_amount', 'quantity', 'percent', 'days_late', 'number',
  // who and what
  'customer', 'product', 'category', 'status', 'person', 'project', 'supplier', 'place', 'channel', 'reason', 'payment_method',
  // the rest
  'id', 'contact', 'label', 'note', 'flag',
]);
export type Role = z.infer<typeof Role>;

export const Confidence = z.enum(['high', 'medium', 'low', 'person']);
export type Confidence = z.infer<typeof Confidence>;

export const ColumnMeaning = z.strictObject({
  ref: ColumnRef,
  role: Role,
  /** "person" when somebody said it, and then nothing overrides it. */
  confidence: Confidence,
  /** Why: the name, the content, both, or because the person said so. */
  why: z.enum(['name', 'content', 'name_and_content', 'person']),
  /** Other roles that also fit, best first. */
  others: z.array(Role).max(3),
});
export type ColumnMeaning = z.infer<typeof ColumnMeaning>;

/** Every row of `from` meets at most one row of `to`, so joining never multiplies rows. */
export const Join = z.strictObject({
  from: ColumnRef,
  to: ColumnRef,
  /** Original rows of the first table without a partner. */
  unmatched: z.array(z.int().positive()),
});
export type Join = z.infer<typeof Join>;

export const Merge = z.strictObject({
  column: ColumnRef,
  keep: z.string(),
  variants: z.array(z.string()).min(1),
});
export type Merge = z.infer<typeof Merge>;

export const Doubt = z
  .strictObject({
    id: z.string().min(1),
    kind: z.enum(['main_date', 'main_amount', 'merge']),
    table: TableId,
    /** The columns to choose from, best first. Empty for a merge: that one is yes or no. */
    columns: z.array(ColumnRef).max(3),
    merge: Merge.nullable(),
  })
  .refine((doubt) => (doubt.kind === 'merge') === (doubt.merge !== null), { message: 'Only a merge has names to join', path: ['merge'] })
  .refine((doubt) => doubt.kind === 'merge' || doubt.columns.length >= 2, { message: 'Nothing to choose', path: ['columns'] });
export type Doubt = z.infer<typeof Doubt>;

export const TableMeaning = z.strictObject({
  table: TableId,
  /** What a row is, for the sentence: a sale, an invoice, a payment. */
  rowIs: z.enum(['sale', 'order', 'invoice', 'payment', 'expense', 'return', 'customer', 'product', 'project', 'row']),
  /** The date and the amount to use when a question does not say which. */
  mainDate: ColumnRef.nullable(),
  mainAmount: ColumnRef.nullable(),
});
export type TableMeaning = z.infer<typeof TableMeaning>;

export const Meaning = z.strictObject({
  tables: z.array(TableMeaning),
  columns: z.array(ColumnMeaning),
  joins: z.array(Join),
  /** Joins that looked right and were refused because they would multiply rows. */
  refusedJoins: z.array(z.strictObject({ from: ColumnRef, to: ColumnRef, repeated: z.int().positive() })),
  doubts: z.array(Doubt),
});
export type Meaning = z.infer<typeof Meaning>;

export const Correction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('role'), column: ColumnRef, role: Role }),
  z.strictObject({ kind: z.literal('main_date'), table: TableId, column: ColumnRef }),
  z.strictObject({ kind: z.literal('main_amount'), table: TableId, column: ColumnRef }),
  z.strictObject({ kind: z.literal('merge'), merge: Merge }),
  z.strictObject({ kind: z.literal('keep_apart'), merge: Merge }),
]);
export type Correction = z.infer<typeof Correction>;
