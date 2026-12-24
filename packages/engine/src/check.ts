import { columnsOf, dateFor, partsOf, tableOf, type Filter, type FilterValue, type Plan, type PlanProblem, type SimpleMeasure, type TableId, type Unit } from '@ayb/contracts';
import { parseDecimal, parseIso } from '@ayb/exact';
import type { Source } from './source.ts';

/** The table whose rows a simple measure goes through. */
export function baseOf(part: SimpleMeasure): TableId {
  return part.op === 'count' ? part.table : tableOf(part.column);
}

/** Reasons why a well written plan makes no sense for these tables. Empty when it does. */
export function checkPlan(plan: Plan, source: Source): PlanProblem[] {
  const problems: PlanProblem[] = [];
  const add = (code: PlanProblem['code'], about: string): void => {
    if (!problems.some((problem) => problem.code === code && problem.about === about)) problems.push({ code, about });
  };
  const parts = partsOf(plan.measure);
  for (const part of parts) if (part.op === 'count' && !source.table(part.table)) add('unknown_table', part.table);
  for (const ref of columnsOf(plan)) if (!source.column(ref)) add('unknown_column', ref);
  if (problems.length > 0) return problems;

  for (const part of parts) {
    if (part.op === 'count' || part.op === 'count_distinct') continue;
    const type = source.column(part.column)?.type;
    const measurable = type === 'number' || type === 'money'
      || (type === 'percent' && part.op !== 'sum')
      || (type === 'date' && (part.op === 'min' || part.op === 'max') && parts.length === 1);
    if (!measurable) add('not_a_number', part.column);
  }
  for (const ref of plan.time ? [plan.time.column, plan.time.second] : []) if (ref && source.column(ref)?.type !== 'date') add('not_a_date', ref);
  for (const group of plan.groupBy) for (const ref of group.by === 'column' ? [] : [group.column, group.by === 'period' ? group.second : undefined]) if (ref && source.column(ref)?.type !== 'date') add('period_needs_date', ref);
  for (const filter of plan.filters) checkFilter(filter, source, add);
  // A series compared with another date than its own has nothing to line up with.
  if (plan.compare && plan.groupBy.some((group) => group.by === 'period' && (group.column !== plan.time?.column || group.second !== plan.time.second))) add('uneven_periods', plan.time?.column ?? '');

  // Every row that counts must reach the columns that filter and group it.
  const outside = [...plan.filters, ...(plan.time ? [plan.time] : []), ...plan.groupBy];
  for (const part of parts) for (const ref of outside.map((one) => dateFor(one, baseOf(part)))) if (source.path(baseOf(part), tableOf(ref)) === undefined) add('not_joined', ref);
  checkUnits(plan, source, add);
  return problems;
}

type Add = (code: PlanProblem['code'], about: string) => void;

function checkFilter(filter: Filter, source: Source, add: Add): void {
  const type = source.column(filter.column)?.type;
  const fits = (value: FilterValue): boolean => {
    if (type === 'boolean' || typeof value === 'boolean') return type === 'boolean' && typeof value === 'boolean';
    if (type === 'text') return true;
    return type === 'date' ? parseIso(value) !== null : parseDecimal(value) !== null;
  };
  switch (filter.op) {
    case 'equals':
      if (!fits(filter.value)) add('wrong_value', String(filter.value));
      break;
    case 'one_of':
      for (const value of filter.values) if (!fits(value)) add('wrong_value', String(value));
      break;
    case 'contains':
      if (type !== 'text') add('wrong_value', filter.text);
      break;
    case 'between':
      for (const end of [filter.min, filter.max]) if (end !== null && (type === 'text' || !fits(end))) add('wrong_value', end);
      break;
    case 'weekday':
      if (type !== 'date') add('not_a_date', filter.column);
      break;
    case 'empty':
  }
}

export function unitOf(part: SimpleMeasure, source: Source): Unit {
  if (part.op === 'count' || part.op === 'count_distinct') return { kind: 'count', currency: null, scale: 0 };
  const column = source.column(part.column);
  if (!column || column.type === 'text' || column.type === 'boolean') return { kind: 'number', currency: null, scale: 0 };
  return { kind: column.type, currency: column.currency, scale: column.scale };
}

function checkUnits(plan: Plan, source: Source, add: Add): void {
  const { measure } = plan;
  const mixed = (part: SimpleMeasure): boolean => 'column' in part && part.op !== 'count_distinct' && Boolean(source.column(part.column)?.currencies);
  const name = (part: SimpleMeasure): string => ('column' in part ? part.column : part.table);
  if (measure.op === 'ratio' || measure.op === 'difference') {
    const top = measure.op === 'ratio' ? measure.top : measure;
    if (top.op === 'difference') {
      const [left, right] = [unitOf(top.left, source), unitOf(top.right, source)];
      if (left.kind !== right.kind || (left.currency !== right.currency && !mixed(top.left) && !mixed(top.right))) add('units_do_not_match', name(top.right));
    }
    if (measure.op === 'ratio') {
      const first = top.op === 'difference' ? top.left : (top as SimpleMeasure);
      const [above, below] = [unitOf(first, source), unitOf(measure.bottom, source)];
      const several = [...partsOf(top), measure.bottom].some(mixed);
      if (above.kind === 'money' && below.kind === 'money') {
        if (!several && above.currency !== below.currency) add('currencies_in_ratio', name(measure.bottom));
      } else if (several) {
        // The count of all the rows is not the count of the ones in dollars.
        add('currencies_in_ratio', name(first));
      }
    }
  }
}
