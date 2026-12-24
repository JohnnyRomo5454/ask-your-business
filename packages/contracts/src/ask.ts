import { z } from 'zod';
import { ColumnRef, Currency, IsoDay, Language } from './common.ts';
import { ColumnType } from './dataset.ts';
import { Join, Role, TableMeaning } from './meaning.ts';
import { Plan, PlanProblem } from './plan.ts';

/** What a planner may know of a column. There are no rows here, and there is no place to put them. */
export const CatalogColumn = z.strictObject({
  ref: ColumnRef,
  name: z.string(),
  type: ColumnType,
  role: Role,
  scale: z.int().min(0).max(30),
  currency: Currency.nullable(),
  /** The different names of a column of names, without repetitions and in order. Empty when they are too many or are not names. */
  values: z.array(z.string()),
  /** First and last day of a date column. */
  first: IsoDay.nullable(),
  last: IsoDay.nullable(),
});
export type CatalogColumn = z.infer<typeof CatalogColumn>;

export const Catalog = z.strictObject({
  tables: z.array(z.strictObject({ ...TableMeaning.shape, name: z.string(), columns: z.array(CatalogColumn) })),
  joins: z.array(Join.pick({ from: true, to: true })),
});
export type Catalog = z.infer<typeof Catalog>;
export type CatalogTable = Catalog['tables'][number];

export const Question = z.strictObject({
  text: z.string().max(500),
  language: Language,
  catalog: Catalog,
  /** The reference day. "Last month" is counted from here. */
  today: IsoDay,
  /** The plan of the question before, for "and in March?". */
  previous: Plan.nullable(),
});
export type Question = z.infer<typeof Question>;

/** Something to touch. The plan is already made: nobody has to write again. */
export const Choice = z.strictObject({ label: z.string().min(1), plan: Plan });
export type Choice = z.infer<typeof Choice>;

export const CannotReason = z.enum([
  'prediction', 'advice', 'why', 'order', 'unknown_word', 'missing', 'not_connected', 'out_of_range', 'not_supported', 'not_a_question', 'unavailable',
]);
export type CannotReason = z.infer<typeof CannotReason>;

export const Reply = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('plan'), language: Language, plan: Plan }),
  z.strictObject({ kind: z.literal('clarify'), language: Language, question: z.string().min(1), choices: z.array(Choice).min(2).max(3) }),
  z.strictObject({ kind: z.literal('cannot'), language: Language, reason: CannotReason, text: z.string().min(1), choices: z.array(Choice).max(2) }),
]);
export type Reply = z.infer<typeof Reply>;

/** From a question to a plan. The rules of the demo and a real model are both one of these. */
export interface Planner {
  /** `refused` is why the last plan did not run, when it is asked again. */
  plan(question: Question, options?: { readonly signal?: AbortSignal; readonly refused?: readonly PlanProblem[] }): Promise<Reply>;
}
