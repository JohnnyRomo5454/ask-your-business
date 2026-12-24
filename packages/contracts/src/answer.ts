import { z } from 'zod';
import { Language, RowSet } from './common.ts';
import { Plan } from './plan.ts';

export const Mark = z.strictObject({
  /** Position of the group in the block, to go back to its rows. */
  group: z.int().nonnegative(),
  label: z.string(),
  /** The value, already written for the person. */
  text: z.string(),
  /** From 0 to 1 inside the drawing. For a bar, where it starts and how far it goes along the value axis. */
  start: z.number().min(0).max(1),
  size: z.number().min(0).max(1),
  negative: z.boolean(),
  /** Center and width on the other axis, from 0 to 1. */
  at: z.number().min(0).max(1),
  width: z.number().min(0).max(1),
  /** The value has nothing to draw. */
  missing: z.boolean(),
  /** The one the sentence talks about. */
  strong: z.boolean(),
  incomplete: z.boolean(),
  before: z.strictObject({ text: z.string(), start: z.number().min(0).max(1), size: z.number().min(0).max(1) }).nullable(),
  /** Shade of the violet, for a second group. */
  series: z.int().nonnegative(),
  rows: z.array(RowSet),
});
export type Mark = z.infer<typeof Mark>;

export const Chart = z.strictObject({
  kind: z.enum(['bars', 'line', 'number', 'list']),
  /** Why this one. */
  why: z.enum(['one_number', 'over_time', 'compare_groups', 'many_groups', 'dates_or_nothing_to_draw']),
  marks: z.array(Mark),
  ticks: z.array(z.strictObject({ at: z.number().min(0).max(1), text: z.string() })),
  /** Where zero is on the value axis. */
  zero: z.number().min(0).max(1),
  series: z.array(z.string()),
});
export type Chart = z.infer<typeof Chart>;

export const ReportItem = z.strictObject({
  sentence: z.string().min(1),
  /** Which part explains it, only when one does. Never a cause: the file does not know causes. */
  because: z.string().nullable(),
  /** To open it as an answer, with its chart and its rows. */
  plan: Plan,
});
export type ReportItem = z.infer<typeof ReportItem>;

export const Report = z.strictObject({
  language: Language,
  title: z.string(),
  span: z.string(),
  /** What moved in the last week. */
  changes: z.array(ReportItem).max(5),
  /** What is always there and is easy to miss. */
  worth: z.array(ReportItem).max(5),
  /** What was left out of the calculations. */
  notes: z.array(z.string()),
});
export type Report = z.infer<typeof Report>;

export const AnswerBlock = z.strictObject({
  /** The sentence that answers. */
  sentence: z.string().min(1),
  /** The number of the sentence, when there is one. */
  headline: z.string().nullable(),
  /** A second sentence, only when it adds something. */
  detail: z.string().nullable(),
  chart: Chart,
  rows: z.array(RowSet),
});
export type AnswerBlock = z.infer<typeof AnswerBlock>;

export const Answer = z.strictObject({
  language: Language,
  blocks: z.array(AnswerBlock).min(1),
  /** What the person must know to trust it: rows left out, a month that is not over. */
  notes: z.array(z.string()),
});
export type Answer = z.infer<typeof Answer>;
