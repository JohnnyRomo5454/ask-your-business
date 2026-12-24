import { Plan, type Dataset, type IsoDay, type Join, type PlanProblem, type Result } from '@ayb/contracts';
import { parseIso, type WeekStart } from '@ayb/exact';
import { checkPlan } from './check.ts';
import { Calculation, TooManyGroups, UnevenPeriods } from './run.ts';
import { Source } from './source.ts';

export type Outcome = { readonly ok: true; readonly result: Result } | { readonly ok: false; readonly problems: PlanProblem[] };

export interface Engine {
  /** The reference day is always given: "last month" depends on it. */
  run(plan: unknown, today: IsoDay): Outcome;
}

/** Runs plans over tables. Whatever comes in as a plan is validated here, wherever it comes from. */
export function createEngine(data: Dataset, joins: readonly Join[], options: { readonly weekStart?: WeekStart } = {}): Engine {
  const source = new Source(data, joins);
  const weekStart = options.weekStart ?? 1;
  return {
    run(input, today) {
      const parsed = Plan.safeParse(input);
      if (!parsed.success) {
        return { ok: false, problems: parsed.error.issues.slice(0, 5).map((issue) => ({ code: 'not_a_plan', about: `${issue.path.join('.')}: ${issue.message}` })) };
      }
      const day = parseIso(today);
      if (day === null) throw new RangeError(`Not a day: ${today}`);
      const problems = checkPlan(parsed.data, source);
      if (problems.length > 0) return { ok: false, problems };
      try {
        return { ok: true, result: new Calculation(parsed.data, source, day, weekStart).result() };
      } catch (error) {
        if (error instanceof TooManyGroups) return { ok: false, problems: [{ code: 'too_many_groups', about: error.column }] };
        if (error instanceof UnevenPeriods) return { ok: false, problems: [{ code: 'uneven_periods', about: error.column }] };
        throw error;
      }
    },
  };
}
