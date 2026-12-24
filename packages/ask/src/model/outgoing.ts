import { ColumnRef, ColumnType, IsoDay, Language, Plan, PlanProblem, Role, TableId, type Filter, type Question } from '@ayb/contracts';
import { z } from 'zod';

const MOST_VALUES = 80;
const MOST_COLUMNS = 120;
const LONGEST_NAME = 80;

/**
 * Everything that leaves the device when a real model is on, and nothing else.
 * It is strict: a field that is not here is refused at both ends, and there is no field for a row.
 */
export const Outgoing = z.strictObject({
  question: z.string().max(500),
  language: Language,
  today: IsoDay,
  tables: z.array(z.strictObject({
    id: TableId,
    rowIs: z.string().max(20),
    mainDate: ColumnRef.nullable(),
    mainAmount: ColumnRef.nullable(),
    columns: z.array(z.strictObject({
      ref: ColumnRef,
      name: z.string().max(LONGEST_NAME),
      type: ColumnType,
      role: Role,
      /** Only with permission, and only of columns that sort things into kinds: never names of customers. */
      values: z.array(z.string().max(LONGEST_NAME)).max(MOST_VALUES).optional(),
    })).max(MOST_COLUMNS),
  })).max(20),
  joins: z.array(z.strictObject({ from: ColumnRef, to: ColumnRef })).max(60),
  previous: Plan.nullable(),
  refused: z.array(PlanProblem).max(5),
});
export type Outgoing = z.infer<typeof Outgoing>;

/** Kinds of things. Customers, people and suppliers are names of somebody, and they stay. */
const KINDS: ReadonlySet<Role> = new Set(['product', 'category', 'status', 'channel', 'reason', 'payment_method', 'project']);

const short = (text: string): string => (text.length > LONGEST_NAME ? text.slice(0, LONGEST_NAME) : text);

/**
 * The plan before may filter by the name of a customer, that the person chose from a list and never wrote.
 * Each value travels as "kept 1", and the device puts the real one back in what returns.
 */
export function hideNames(previous: Plan | null): { readonly plan: Plan | null; readonly names: ReadonlyMap<string, string> } {
  const names = new Map<string, string>();
  if (!previous) return { plan: null, names };
  const hide = (value: string | boolean): string | boolean => {
    if (typeof value !== 'string') return value;
    const token = `kept ${names.size + 1}`;
    names.set(token, value);
    return token;
  };
  const filters = previous.filters.map((filter): Filter => {
    if (filter.op === 'equals') return { ...filter, value: hide(filter.value) };
    if (filter.op === 'one_of') return { ...filter, values: filter.values.map(hide) };
    return filter.op === 'contains' ? { ...filter, text: String(hide(filter.text)) } : filter;
  });
  return { plan: { ...previous, filters }, names };
}

/** The only function that decides what is sent. The screen shows its result word for word before the first question. */
export function whatIsSent(question: Question, options: { readonly shareValues: boolean; readonly refused?: readonly PlanProblem[] }): Outgoing {
  return {
    question: question.text.slice(0, 500),
    language: question.language,
    today: question.today,
    tables: question.catalog.tables.slice(0, 20).map((table) => ({
      id: table.table,
      rowIs: table.rowIs,
      mainDate: table.mainDate,
      mainAmount: table.mainAmount,
      columns: table.columns.slice(0, MOST_COLUMNS).map((column) => ({
        ref: column.ref,
        name: short(column.name),
        type: column.type,
        role: column.role,
        ...(options.shareValues && KINDS.has(column.role) && column.values.length > 0 ? { values: column.values.slice(0, MOST_VALUES).map(short) } : {}),
      })),
    })),
    joins: question.catalog.joins.slice(0, 60).map(({ from, to }) => ({ from, to })),
    previous: hideNames(question.previous).plan,
    refused: [...(options.refused ?? [])].slice(0, 5),
  };
}
