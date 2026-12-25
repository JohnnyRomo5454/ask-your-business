import type { Catalog, Choice, Filter, Language, Measure, Plan, Planner, PlanProblem, Question, Reply } from '@ayb/contracts';
import { columnsOf } from '@ayb/contracts';
import { parseIso } from '@ayb/exact';
import { languageOf } from '../lexicon.ts';
import { sayCannot, sayDay, sayRange } from '../say.ts';
import { plain } from '../scan.ts';
import { hideNames, Outgoing, whatIsSent } from './outgoing.ts';
import { ModelReply, plansOf } from './reply.ts';
import { suggest } from '../rules.ts';

/** Takes what is sent to wherever the model is. Whoever makes it puts the time limit, the budget and the key. */
export type Send = (outgoing: Outgoing, signal?: AbortSignal) => Promise<unknown>;

export interface ModelPlannerOptions {
  readonly send: Send;
  /** Whether the person accepted to share the names of products and categories. */
  readonly shareValues: boolean;
  /** The rules of the demo, for when the model does not answer. */
  readonly fallback: Planner;
  /** Why a plan would not run. It is the same check for every planner: the engine's. */
  readonly check: (plan: Plan) => readonly PlanProblem[];
}

/** A planner with a real model behind it. Whatever comes back is treated as text from a stranger. */
export function createModelPlanner({ send, shareValues, fallback, check }: ModelPlannerOptions): Planner {
  /** One try: a reply, or the reasons to ask once more. */
  async function attempt(question: Question, refused: readonly PlanProblem[], signal: AbortSignal | undefined): Promise<Reply | readonly PlanProblem[]> {
    const outgoing = Outgoing.parse(whatIsSent(question, { shareValues, refused }));
    const parsed = ModelReply.safeParse(await send(outgoing, signal));
    if (!parsed.success) return [{ code: 'not_a_plan', about: 'shape' }];
    const reply = parsed.data;
    const language = languageOf(plain(question.text).split(' ')) ?? question.language;
    if (reply.kind === 'cannot') {
      // The word is shown to the person, so it must be theirs.
      const about = reply.about && question.text.toLowerCase().includes(reply.about.toLowerCase()) ? reply.about : question.text.slice(0, 60);
      const reason = reply.reason ?? 'not_a_question';
      return { kind: 'cannot', language, reason, text: sayCannot(reason, reason === 'out_of_range' ? daysOfFile(question.catalog, language) : about, language), choices: suggest(question.catalog, language, question.today).slice(0, 2) };
    }
    const { names } = hideNames(question.previous);
    const plans = plansOf(reply).map((plan) => withRealNames(plan, question.catalog, names));
    const wanted = reply.kind === 'plan' ? 1 : 2;
    if (plans.length < wanted) return [{ code: 'not_a_plan', about: 'plan' }];
    const problems = plans.flatMap((plan) => [...unknown(plan, question.catalog), ...check(plan)]);
    if (problems.length > 0) return problems.slice(0, 5);
    const [first] = plans;
    if (reply.kind === 'plan' && first) return { kind: 'plan', language, plan: first };
    const choices = plans.map((plan): Choice => ({ label: describePlan(plan, question.catalog, question.today, language), plan }));
    if (new Set(choices.map((one) => one.label)).size < choices.length) return [{ code: 'not_a_plan', about: 'same choices' }];
    return { kind: 'clarify', language, question: language === 'en' ? 'Which one do you mean?' : '¿Cuál quieres decir?', choices };
  }

  return {
    async plan(question, options = {}) {
      const { signal } = options;
      try {
        const first = await attempt(question, options.refused ?? [], signal);
        if (!isProblems(first)) return first;
        const second = await attempt(question, first, signal);
        if (!isProblems(second)) return second;
      } catch (error) {
        // Somebody who cancels does not want another answer.
        if (signal?.aborted) throw error;
      }
      return fallback.plan(question, options);
    },
  };
}

/** "from March 1, 2026 to …": the days that the file covers, as the rules say it. */
function daysOfFile(catalog: Catalog, language: Language): string {
  const dates = catalog.tables.flatMap((table) => table.columns.filter((column) => column.ref === table.mainDate));
  const [first] = dates.flatMap((column) => column.first ?? []).sort();
  const last = dates.flatMap((column) => column.last ?? []).sort().at(-1);
  if (!first || !last) return language === 'en' ? 'without dates' : 'sin fechas';
  const [from, to] = [sayDay(parseIso(first) ?? 0, language), sayDay(parseIso(last) ?? 0, language)];
  return language === 'en' ? `from ${from} to ${to}` : `del ${from} al ${to}`;
}

const isProblems = (result: Reply | readonly PlanProblem[]): result is readonly PlanProblem[] => Array.isArray(result);

/** Columns and values that are not in the file. */
function unknown(plan: Plan, catalog: Catalog): PlanProblem[] {
  const columns = new Map(catalog.tables.flatMap((table) => table.columns.map((column) => [column.ref, column])));
  const problems: PlanProblem[] = columnsOf(plan).filter((ref) => !columns.has(ref)).map((ref) => ({ code: 'unknown_column', about: ref }));
  for (const filter of plan.filters) {
    const known = columns.get(filter.column)?.values ?? [];
    if (known.length === 0) continue;
    for (const value of valuesOf(filter)) if (typeof value === 'string' && !known.includes(value)) problems.push({ code: 'wrong_value', about: value.slice(0, 80) });
  }
  return problems;
}

const valuesOf = (filter: Filter): readonly (string | boolean)[] => (filter.op === 'equals' ? [filter.value] : filter.op === 'one_of' ? filter.values : []);

/** "latte" becomes "Latte", as the file writes it. The model may not have seen the names, and the device has. */
function withRealNames(plan: Plan, catalog: Catalog, kept: ReadonlyMap<string, string>): Plan {
  const names = new Map(catalog.tables.flatMap((table) => table.columns.map((column) => [column.ref, column.values])));
  const real = (column: string, value: string | boolean): string | boolean => {
    const known = names.get(column) ?? [];
    const before = typeof value === 'string' ? kept.get(value) : undefined;
    if (before !== undefined) return before;
    if (typeof value !== 'string' || known.includes(value)) return value;
    const wanted = plain(value);
    const exact = known.filter((name) => plain(name) === wanted);
    const partial = exact.length > 0 ? exact : known.filter((name) => ` ${plain(name)} `.includes(` ${wanted} `));
    return partial.length === 1 ? (partial[0] ?? value) : value;
  };
  return {
    ...plan,
    filters: plan.filters.map((filter): Filter => {
      if (filter.op === 'equals') return { ...filter, value: real(filter.column, filter.value) };
      return filter.op === 'one_of' ? { ...filter, values: filter.values.map((value) => real(filter.column, value)) } : filter.op === 'contains' ? { ...filter, text: kept.get(filter.text) ?? filter.text } : filter;
    }),
  };
}

const WEEKDAY_NAMES: Record<Language, readonly string[]> = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] };

/** A plan in a few words, made here and not by the model, to put on a button. */
export function describePlan(plan: Plan, catalog: Catalog, today: string, language: Language): string {
  const en = language === 'en';
  const columns = new Map(catalog.tables.flatMap((table) => table.columns.map((column) => [column.ref, column.name])));
  const tables = new Map(catalog.tables.map((table) => [table.table, table.name]));
  const name = (ref: string): string => columns.get(ref) ?? ref;
  const words = { count: ['How many in', 'Cuántas en'], sum: ['Total of', 'Total de'], average: ['Average of', 'Promedio de'], min: ['Lowest', 'Menor'], max: ['Highest', 'Mayor'], count_distinct: ['How many different', 'Cuántos distintos en'] } as const;
  const measure = (one: Measure): string => {
    if (one.op === 'difference') return `${measure(one.left)} ${en ? 'less' : 'menos'} ${measure(one.right)}`;
    if (one.op === 'share') return `${en ? 'Percentage of' : 'Porcentaje de'} ${measure(one.of)}`;
    if (one.op === 'ratio') return `${measure(one.top)} ${en ? 'over' : 'entre'} ${measure(one.bottom)}`;
    return `${words[one.op][en ? 0 : 1]} ${one.op === 'count' ? (tables.get(one.table) ?? one.table) : name(one.column)}`;
  };
  const filter = (one: Filter): string => {
    const not = one.not ? (en ? 'not ' : 'no ') : '';
    const value = one.op === 'equals' ? String(one.value) : one.op === 'one_of' ? one.values.join(', ') : one.op === 'contains' ? `“${one.text}”` : one.op === 'between' ? `${one.min ?? '…'} – ${one.max ?? '…'}` : one.op === 'weekday' ? one.days.map((day) => WEEKDAY_NAMES[language][day] ?? '').join(', ') : en ? 'empty' : 'vacío';
    return `${name(one.column)}: ${not}${value}`;
  };
  const group = plan.groupBy.map((one) => `${en ? 'by' : 'por'} ${name(one.column)}${one.by === 'period' ? ` (${one.period === 'day' ? (en ? 'day' : 'día') : (en ? one.period : { week: 'semana', month: 'mes', quarter: 'trimestre', year: 'año' }[one.period])})` : one.by === 'weekday' ? (en ? ' (day of the week)' : ' (día de la semana)') : ''}`);
  const when = plan.time ? [sayRange(plan.time.range, parseIso(today) ?? 0)[language]] : [];
  const order = plan.limit !== null ? [`${plan.sort?.direction === 'asc' ? (en ? 'lowest' : 'menores') : (en ? 'highest' : 'mayores')} ${plan.limit}`] : [];
  const shown = plan.shown === 'share' ? [en ? 'as a percentage' : 'en porcentaje'] : [];
  return [measure(plan.measure), ...shown, ...group, ...plan.filters.map(filter), ...when, ...order].join(' · ');
}
