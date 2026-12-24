import { z } from 'zod';
import { ColumnRef, Currency, Fraction, IsoDay, RowSet } from './common.ts';
import { Plan } from './plan.ts';

export const Unit = z.strictObject({
  kind: z.enum(['money', 'number', 'percent', 'count', 'date']),
  currency: Currency.nullable(),
  /** Decimals the column itself uses. */
  scale: z.int().min(0).max(30),
});
export type Unit = z.infer<typeof Unit>;

/** A number that knows its rows. */
export const Value = z.strictObject({
  /** Null when there is nothing to calculate: an average of no rows, a division by zero. A date is its day number. */
  value: Fraction.nullable(),
  /** Every row that made it. For a ratio, those of the top and those of the bottom. */
  rows: z.array(RowSet),
  /** The simple measures inside a ratio or a difference, in the order of the plan, each with its own rows. */
  parts: z.array(z.strictObject({ value: Fraction.nullable(), rows: z.array(RowSet) })),
});
export type Value = z.infer<typeof Value>;

export const GroupKey = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), text: z.string() }),
  /** Plain decimal, always with the decimals of its column. */
  z.strictObject({ kind: z.literal('number'), text: z.string() }),
  z.strictObject({ kind: z.literal('boolean'), value: z.boolean() }),
  z.strictObject({ kind: z.literal('period'), period: z.enum(['day', 'week', 'month', 'quarter', 'year']), from: IsoDay, to: IsoDay }),
  z.strictObject({ kind: z.literal('weekday'), day: z.int().min(0).max(6) }),
  z.strictObject({ kind: z.literal('empty') }),
]);
export type GroupKey = z.infer<typeof GroupKey>;

export const Group = z.strictObject({
  keys: z.array(GroupKey).min(1).max(2),
  now: Value,
  before: Value.nullable(),
  /** The period is not over at the reference day, or the range cuts it. */
  incomplete: z.boolean(),
});
export type Group = z.infer<typeof Group>;

export const Block = z.strictObject({
  /** The money it is about, also when the answer is a margin and has no currency. */
  currency: Currency.nullable(),
  unit: Unit,
  total: Value,
  before: Value.nullable(),
  /** After ordering and limiting. */
  groups: z.array(Group),
  /** How many there were before limiting. */
  groupCount: z.int().nonnegative(),
});
export type Block = z.infer<typeof Block>;

export const LeftOut = z.strictObject({
  why: z.enum(['no_date', 'no_value', 'no_filter_value', 'no_currency']),
  column: ColumnRef,
  rows: RowSet,
});
export type LeftOut = z.infer<typeof LeftOut>;

export const Span = z.strictObject({ from: IsoDay, to: IsoDay });

export const Result = z.strictObject({
  plan: Plan,
  today: IsoDay,
  /** One block per currency: two currencies are never added up. */
  blocks: z.array(Block).min(1),
  span: Span.nullable(),
  /** The part of the span up to the reference day, when it is not over. */
  soFar: Span.nullable(),
  /** What it is compared with. When the span is not over, only the same stretch of the one before. */
  spanBefore: Span.nullable(),
  leftOut: z.array(LeftOut),
});
export type Result = z.infer<typeof Result>;
