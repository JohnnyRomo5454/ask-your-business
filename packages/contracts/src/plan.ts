import { z } from 'zod';
import { ColumnRef, IsoDay, PeriodName, TableId, tableOf } from './common.ts';

export const PLAN_VERSION = 1;

/** One operation over one table. */
export const SimpleMeasure = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('count'), table: TableId }),
  z.strictObject({ op: z.literal('sum'), column: ColumnRef }),
  z.strictObject({ op: z.literal('average'), column: ColumnRef }),
  z.strictObject({ op: z.literal('min'), column: ColumnRef }),
  z.strictObject({ op: z.literal('max'), column: ColumnRef }),
  z.strictObject({ op: z.literal('count_distinct'), column: ColumnRef }),
]);
export type SimpleMeasure = z.infer<typeof SimpleMeasure>;

/** What is left after taking one from the other: a profit, or what is still owed. */
export const DifferenceMeasure = z.strictObject({ op: z.literal('difference'), left: SimpleMeasure, right: SimpleMeasure });

export const RatioMeasure = z.strictObject({
  op: z.literal('ratio'),
  top: z.union([SimpleMeasure, DifferenceMeasure]),
  bottom: SimpleMeasure,
});

/** What part of the whole passes the filters: "what percentage of sales is coffee". The whole keeps the time and forgets the filters. */
export const ShareMeasure = z.strictObject({
  op: z.literal('share'),
  of: z.discriminatedUnion('op', [z.strictObject({ op: z.literal('count'), table: TableId }), z.strictObject({ op: z.literal('sum'), column: ColumnRef })]),
});

export const Measure = z.union([SimpleMeasure, DifferenceMeasure, RatioMeasure, ShareMeasure]);
export type Measure = z.infer<typeof Measure>;

/** A number is written as text ("12.50") so that it never passes through a floating point. */
export const FilterValue = z.union([z.string().max(500), z.boolean()]);
export type FilterValue = z.infer<typeof FilterValue>;

const negated = z.boolean().default(false);
export const Filter = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('equals'), column: ColumnRef, value: FilterValue, not: negated }),
  z.strictObject({ op: z.literal('one_of'), column: ColumnRef, values: z.array(FilterValue).min(1).max(50), not: negated }),
  z.strictObject({ op: z.literal('contains'), column: ColumnRef, text: z.string().min(1).max(200), not: negated }),
  z
    .strictObject({ op: z.literal('between'), column: ColumnRef, min: z.string().nullable(), max: z.string().nullable(), not: negated })
    .refine((filter) => filter.min !== null || filter.max !== null, 'At least one end'),
  z.strictObject({ op: z.literal('empty'), column: ColumnRef, not: negated }),
  /** Some days of the week of a date, from 0 (Sunday) to 6 (Saturday). */
  z.strictObject({ op: z.literal('weekday'), column: ColumnRef, days: z.array(z.int().min(0).max(6)).min(1).max(7), not: negated }),
]);
export type Filter = z.infer<typeof Filter>;

/** A century either way, whatever the unit, so that a relative range always lands on a real day. */
const FARTHEST = { day: 36_600, week: 5_300, month: 1_200, quarter: 400, year: 100 } as const;

export const TimeRange = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('absolute'), from: IsoDay, to: IsoDay }).refine((range) => range.from <= range.to, 'Ends before it starts'),
  /** Whole periods counted from the one with the reference day: last month is from -1 to -1. */
  z
    .strictObject({ kind: z.literal('relative'), unit: PeriodName, from: z.int(), to: z.int() })
    .refine((range) => range.from <= range.to, 'Ends before it starts')
    .refine((range) => Math.max(Math.abs(range.from), Math.abs(range.to)) <= FARTHEST[range.unit], 'Too far away'),
]);
export type TimeRange = z.infer<typeof TimeRange>;

/** When two tables are measured at once and each one has its own date: this is the date of the second one. */
const second = ColumnRef.optional();

export const GroupBy = z.discriminatedUnion('by', [
  z.strictObject({ by: z.literal('column'), column: ColumnRef }),
  z.strictObject({ by: z.literal('period'), column: ColumnRef, second, period: PeriodName }),
  z.strictObject({ by: z.literal('weekday'), column: ColumnRef }),
]);
export type GroupBy = z.infer<typeof GroupBy>;

export const Plan = z
  .strictObject({
    version: z.literal(PLAN_VERSION),
    measure: Measure,
    filters: z.array(Filter).max(8).default([]),
    time: z.strictObject({ column: ColumnRef, second, range: TimeRange }).nullable().default(null),
    groupBy: z.array(GroupBy).max(2).default([]),
    compare: z.enum(['previous_period', 'year_before']).nullable().default(null),
    sort: z.strictObject({ by: z.enum(['value', 'group', 'change']), direction: z.enum(['asc', 'desc']) }).nullable().default(null),
    limit: z.int().min(1).max(100).nullable().default(null),
    /** Each part as a percentage of all of them: "what percentage of sales is each product". The calculation is the same. */
    shown: z.literal('share').nullable().default(null),
  })
  .superRefine((plan, context) => {
    const [first, second] = plan.groupBy;
    if (first && second && first.column === second.column && first.by === second.by) {
      context.addIssue({ code: 'custom', path: ['groupBy', 1], message: 'The same column twice' });
    }
    if (plan.measure.op === 'share' && plan.filters.length === 0) context.addIssue({ code: 'custom', path: ['measure'], message: 'Everything is all of it: a share needs a filter' });
    if (plan.shown && (plan.groupBy.length !== 1 || plan.compare || (plan.measure.op !== 'sum' && plan.measure.op !== 'count'))) context.addIssue({ code: 'custom', path: ['shown'], message: 'Only the parts of one sum have a percentage of it' });
    if (plan.compare && !plan.time) context.addIssue({ code: 'custom', path: ['compare'], message: 'Nothing to compare without a time range' });
    if (plan.sort?.by === 'change' && !plan.compare) context.addIssue({ code: 'custom', path: ['sort'], message: 'No change without a comparison' });
    if ((plan.limit !== null || plan.sort !== null) && plan.groupBy.length === 0) {
      context.addIssue({ code: 'custom', path: [plan.limit !== null ? 'limit' : 'sort'], message: 'Nothing to order without groups' });
    }
  });
export type Plan = z.infer<typeof Plan>;
export type PlanInput = z.input<typeof Plan>;

/** Every column a plan names, with repetitions removed. */
export function columnsOf(plan: Plan): ColumnRef[] {
  const refs = new Set<ColumnRef>();
  for (const part of partsOf(plan.measure)) if ('column' in part) refs.add(part.column);
  for (const filter of plan.filters) refs.add(filter.column);
  for (const one of [...(plan.time ? [plan.time] : []), ...plan.groupBy]) {
    refs.add(one.column);
    if ('second' in one && one.second) refs.add(one.second);
  }
  return [...refs];
}

/** The simple operations inside a measure, in order. */
export function partsOf(measure: Measure): SimpleMeasure[] {
  if (measure.op === 'difference') return [measure.left, measure.right];
  if (measure.op === 'share') return [measure.of, measure.of];
  if (measure.op === 'ratio') return [...partsOf(measure.top), measure.bottom];
  return [measure];
}

/** The date that places the rows of a table: its own one, when the plan names one for each. */
export function dateFor(dated: { readonly column: ColumnRef; readonly second?: ColumnRef | undefined }, table: TableId): ColumnRef {
  return dated.second && tableOf(dated.second) === table ? dated.second : dated.column;
}

export const PlanProblem = z.strictObject({
  code: z.enum([
    'not_a_plan', 'unknown_table', 'unknown_column', 'not_a_number', 'not_a_date', 'wrong_value', 'not_joined',
    'currencies_in_ratio', 'uneven_periods', 'too_many_groups', 'period_needs_date', 'units_do_not_match',
  ]),
  /** The column, table or value it is about, as the plan wrote it. */
  about: z.string(),
});
export type PlanProblem = z.infer<typeof PlanProblem>;
