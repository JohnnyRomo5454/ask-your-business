import type { ColumnRef, Filter, Language, Measure, Plan, Role } from '@ayb/contracts';
import { parseDecimal, parseIso } from '@ayb/exact';
import { sayDay, show, WEEKDAYS } from './format.ts';
import { ROWS, type Lookup } from './words.ts';

/** What a question is about. The words of the answer depend on it, and never the numbers. */
export type Topic =
  | 'sold' | 'invoiced' | 'received' | 'spent' | 'refunded' | 'cost' | 'units' | 'sum'
  | 'rows' | 'distinct' | 'average_row' | 'late' | 'average' | 'largest' | 'smallest' | 'date_first' | 'date_last'
  | 'profit' | 'owed' | 'left' | 'margin' | 'return_rate' | 'per_day' | 'ratio' | 'share';

export function topicOf(measure: Measure, lookup: Lookup): Topic {
  const main = (ref: ColumnRef): boolean => lookup.tableOf(ref)?.mainAmount === ref;
  switch (measure.op) {
    case 'share': return 'share';
    case 'count': return 'rows';
    case 'count_distinct': return 'distinct';
    case 'sum': {
      const kind = lookup.tableOf(measure.column)?.rowIs;
      const role = lookup.role(measure.column);
      if (main(measure.column)) return kind === 'invoice' ? 'invoiced' : kind === 'payment' ? 'received' : kind === 'expense' ? 'spent' : kind === 'return' ? 'refunded' : kind === 'row' ? 'sum' : 'sold';
      return role === 'cost' ? 'cost' : role === 'quantity' ? 'units' : 'sum';
    }
    case 'average': return lookup.role(measure.column) === 'days_late' ? 'late' : main(measure.column) ? 'average_row' : 'average';
    case 'min':
    case 'max': {
      if (lookup.column(measure.column)?.type === 'date') return measure.op === 'min' ? 'date_first' : 'date_last';
      return measure.op === 'min' ? 'smallest' : 'largest';
    }
    case 'difference': {
      const { left, right } = measure;
      if (left.op !== 'sum' || right.op !== 'sum') return 'left';
      const to = lookup.tableOf(right.column)?.rowIs;
      if (to === 'payment') return 'owed';
      return to === 'expense' || lookup.role(right.column) === 'cost' ? 'profit' : 'left';
    }
    case 'ratio': {
      const { top, bottom } = measure;
      if (top.op === 'difference') return 'margin';
      if (top.op === 'count' && bottom.op === 'count' && lookup.rowIs(top.table) === 'return') return 'return_rate';
      return top.op === 'sum' && bottom.op === 'count_distinct' && lookup.column(bottom.column)?.type === 'date' ? 'per_day' : 'ratio';
    }
  }
}

/** Whether the groups add up to the total, and a share of it means something. */
export const addsUp = (topic: Topic): boolean => ['sold', 'invoiced', 'received', 'spent', 'refunded', 'cost', 'units', 'sum', 'rows', 'owed'].includes(topic);

/** The table whose rows the first part of a measure goes through. */
export function rowsTable(measure: Measure): string {
  if (measure.op === 'share') return rowsTable(measure.of);
  if (measure.op === 'ratio') return rowsTable(measure.top);
  if (measure.op === 'difference') return rowsTable(measure.left);
  return measure.op === 'count' ? measure.table : measure.column.slice(0, measure.column.indexOf('.'));
}

/** "You sold $20.00 of Latte": the answer, with its verb. `scope` already starts with a space. */
export function sayTotal(plan: Plan, topic: Topic, value: string, one: boolean, scope: string, lookup: Lookup, language: Language, negative: boolean): string {
  const rows = ROWS[lookup.rowIs(rowsTable(plan.measure))];
  const name = 'column' in plan.measure ? lookup.name(plan.measure.column) : '';
  const en: Record<Topic, string> = {
    sold: `You sold ${value}${scope}.`, invoiced: `You invoiced ${value}${scope}.`, received: `You received ${value}${scope}.`, spent: `You spent ${value}${scope}.`, refunded: `You gave back ${value}${scope}.`,
    cost: `It cost you ${value}${scope}.`, units: `You sold ${value} ${one ? 'unit' : 'units'}${scope}.`, sum: `${name} adds up to ${value}${scope}.`,
    rows: `There ${one ? 'was' : 'were'} ${value} ${one ? rows.one.en : rows.many.en}${scope}.`,
    distinct: `There ${one ? 'was' : 'were'} ${value} different ${'column' in plan.measure ? lookup.things(plan.measure.column, one ? 1 : 2, 'en') : ''}${scope}.`,
    average_row: `Each ${rows.one.en} was ${value} on average${scope}.`, late: `${rows.many.en.charAt(0).toUpperCase()}${rows.many.en.slice(1)}${scope} are ${value} days late on average, paid or not.`, average: `${name} is ${value} on average${scope}.`,
    largest: `The largest ${rows.one.en}${scope} was ${value}.`, smallest: `The smallest ${rows.one.en}${scope} was ${value}.`, date_first: `The first ${rows.one.en}${scope} was on ${value}.`, date_last: `The last ${rows.one.en}${scope} was on ${value}.`,
    profit: negative ? `You lost ${value}${scope}, after costs.` : `You were left with ${value}${scope}, after costs.`, owed: `They owe you ${value}${scope}.`, left: `The difference is ${value}${scope}.`,
    margin: `Your margin was ${value}${scope}.`, return_rate: `${value} of the orders came back${scope}.`, per_day: `You sold ${value} a day on average${scope}.`, ratio: `The result is ${value}${scope}.`, share: `The part is ${value}${scope}.`,
  };
  const es: Record<Topic, string> = {
    sold: `Vendiste ${value}${scope}.`, invoiced: `Facturaste ${value}${scope}.`, received: `Recibiste ${value}${scope}.`, spent: `Gastaste ${value}${scope}.`, refunded: `Devolviste ${value}${scope}.`,
    cost: `Te costó ${value}${scope}.`, units: `Vendiste ${value} ${one ? 'unidad' : 'unidades'}${scope}.`, sum: `${name} suma ${value}${scope}.`,
    rows: `Hubo ${value} ${one ? rows.one.es : rows.many.es}${scope}.`,
    distinct: `Hubo ${value} ${'column' in plan.measure ? lookup.things(plan.measure.column, one ? 1 : 2, 'es') : ''} en total${scope}.`,
    average_row: `Cada ${rows.one.es} fue de ${value} en promedio${scope}.`, late: `Las ${rows.many.es}${scope} llevan ${value} días de atraso en promedio, contando pagadas y pendientes.`, average: `${name} es ${value} en promedio${scope}.`,
    largest: `${rows.feminine ? 'La' : 'El'} ${rows.one.es} más grande${scope} fue de ${value}.`, smallest: `${rows.feminine ? 'La' : 'El'} ${rows.one.es} más ${rows.feminine ? 'pequeña' : 'pequeño'}${scope} fue de ${value}.`,
    date_first: `${rows.feminine ? 'La primera' : 'El primer'} ${rows.one.es}${scope} fue el ${value}.`, date_last: `${rows.feminine ? 'La última' : 'El último'} ${rows.one.es}${scope} fue el ${value}.`,
    profit: negative ? `Perdiste ${value}${scope}, después de los costos.` : `Te quedaron ${value}${scope}, después de los costos.`, owed: `Te deben ${value}${scope}.`, left: `La diferencia es ${value}${scope}.`,
    margin: `Tu margen fue de ${value}${scope}.`, return_rate: `Volvió ${value} de los pedidos${scope}.`, per_day: `Vendiste ${value} al día en promedio${scope}.`, ratio: `El resultado es ${value}${scope}.`, share: `La parte es ${value}${scope}.`,
  };
  return (language === 'en' ? en : es)[topic];
}

export function sayNothing(topic: Topic, plan: Plan, scope: string, lookup: Lookup, language: Language): string {
  const rows = ROWS[lookup.rowIs(rowsTable(plan.measure))];
  if (topic === 'owed') return language === 'en' ? `They owe you nothing${scope}.` : `No te deben nada${scope}.`;
  return language === 'en' ? `There are no ${rows.many.en}${scope}.` : `No hay ${rows.many.es}${scope}.`;
}

type Place = 'first' | 'last';

/** The one that wins, or the one that loses. */
export function sayWinner(topic: Topic, role: Role, place: Place, label: string, value: string, scope: string, period: boolean, language: Language, negative: boolean): string {
  const buyer = role === 'customer';
  const where = topic === 'sold' && (role === 'place' || role === 'channel');
  const first = place === 'first';
  const en = (): string => {
    if (period) return `${label} was the ${first ? 'highest' : 'lowest'}${scope}: ${value}.`;
    if (where) return `The ${first ? 'most' : 'least'} was sold ${role === 'place' ? 'in' : 'through'} ${label}${scope}: ${value}.`;
    switch (topic) {
      case 'sold':
      case 'units': return buyer ? `${label} bought the ${first ? 'most' : 'least'}${scope}: ${value}${topic === 'units' ? ' units' : ''}.` : `${label} sold the ${first ? 'most' : 'least'}${scope}: ${value}${topic === 'units' ? ' units' : ''}.`;
      case 'invoiced': return `${label} was invoiced the ${first ? 'most' : 'least'}${scope}: ${value}.`;
      case 'received': return `The ${first ? 'most' : 'least'} came from ${label}${scope}: ${value}.`;
      case 'spent':
      case 'cost': return `${label} cost the ${first ? 'most' : 'least'}${scope}: ${value}.`;
      case 'owed': return `${label} owes you the ${first ? 'most' : 'least'}${scope}: ${value}.`;
      case 'late': return `${label} pays the ${first ? 'latest' : 'earliest'}${scope}: ${value} days late on average.`;
      case 'profit': return negative ? `${label} lost money${scope}: ${value}.` : `${label} left the ${first ? 'most' : 'least'}${scope}: ${value}.`;
      case 'margin': return `${label} has the ${first ? 'highest' : 'lowest'} margin${scope}: ${value}.`;
      case 'return_rate': return `${label} comes back the ${first ? 'most' : 'least'}${scope}: ${value} of its orders.`;
      default: return `${label} is ${first ? 'first' : 'last'}${scope}, with ${value}.`;
    }
  };
  const es = (): string => {
    if (period) return `${label} fue ${first ? 'lo más alto' : 'lo más bajo'}${scope}: ${value}.`;
    const much = first ? 'más' : 'menos';
    if (where) return `${role === 'place' ? 'Donde' : 'Por donde'} ${much} se vendió${scope} fue ${label}: ${value}.`;
    switch (topic) {
      case 'sold':
      case 'units': return `${label} es ${buyer ? 'quien' : 'lo que'} ${much} ${buyer ? 'compró' : 'vendió'}${scope}: ${value}${topic === 'units' ? ' unidades' : ''}.`;
      case 'invoiced': return `A ${label} es a quien ${much} se facturó${scope}: ${value}.`;
      case 'received': return `De ${label} vino ${first ? 'lo que más' : 'lo que menos'} entró${scope}: ${value}.`;
      case 'spent':
      case 'cost': return `${label} es lo que ${much} costó${scope}: ${value}.`;
      case 'owed': return `${label} es quien ${much} te debe${scope}: ${value}.`;
      case 'late': return `${label} es quien paga ${first ? 'más tarde' : 'más a tiempo'}${scope}: ${value} días de atraso en promedio.`;
      case 'profit': return negative ? `${label} perdió plata${scope}: ${value}.` : `${label} es lo que ${much} dejó${scope}: ${value}.`;
      case 'margin': return `${label} tiene el margen más ${first ? 'alto' : 'bajo'}${scope}: ${value}.`;
      case 'return_rate': return `${label} es lo que ${much} devuelven${scope}: ${value} de sus pedidos.`;
      default: return `${label} va ${first ? 'primero' : 'al final'}${scope}, con ${value}.`;
    }
  };
  return language === 'en' ? en() : es();
}

const JOINS: Record<Language, Partial<Record<Role, string>>> = {
  en: { product: 'of', category: 'of', customer: 'for', project: 'for', supplier: 'with', channel: 'through', place: 'in', person: 'by', reason: 'for', payment_method: 'by', hour: 'at' },
  es: { product: 'de', category: 'de', customer: 'de', project: 'en', supplier: 'con', channel: 'por', place: 'en', person: 'de', reason: 'por', payment_method: 'con', hour: 'a las' },
};

/** What money goes into, or comes from. */
const THING: ReadonlySet<Role> = new Set<Role>(['product', 'category', 'project']);

const list = (values: readonly string[], language: Language): string =>
  values.length < 2 ? (values[0] ?? '') : `${values.slice(0, -1).join(', ')} ${language === 'en' ? 'and' : /^(?:i|hi)/i.test(values.at(-1) ?? '') ? 'e' : 'y'} ${values.at(-1) ?? ''}`;

/** " on Saturdays and Sundays", " los sábados y domingos". */
function sayDays(days: readonly number[], not: boolean, language: Language): string {
  const en = language === 'en';
  const week = [1, 2, 3, 4, 5, 6, 0].filter((day) => days.includes(day));
  const name = (day: number): string => `${WEEKDAYS[language][day] ?? ''}${en || /[^s]$/.test(WEEKDAYS.es[day] ?? '') ? 's' : ''}`;
  if (week.length > 3 && week.every((day, i) => i === 0 || day === ((week[i - 1] ?? 0) + 1) % 7)) {
    const [first, last] = [WEEKDAYS[language][week[0] ?? 0], WEEKDAYS[language][week.at(-1) ?? 0]];
    return en ? `${not ? ' except' : ''} from ${first} to ${last}` : `${not ? ' sin contar' : ''} de ${first} a ${last}`;
  }
  return `${not ? (en ? ' except' : ' sin contar') : ''} ${en ? 'on' : 'los'} ${list(week.map(name), language)}`;
}

/** What a percentage is taken from: "what you sold", "the units you sold". */
export function sayWhole(measure: Measure, lookup: Lookup, language: Language): string {
  const topic = topicOf(measure, lookup);
  const row = ROWS[lookup.rowIs(rowsTable(measure))];
  const name = 'column' in measure ? lookup.name(measure.column) : '';
  const said: Partial<Record<Topic, readonly [string, string]>> = {
    sold: ['what you sold', 'lo que vendiste'], invoiced: ['what you invoiced', 'lo que facturaste'], received: ['what you received', 'lo que recibiste'], spent: ['what you spent', 'lo que gastaste'],
    refunded: ['what you gave back', 'lo que devolviste'], cost: ['your costs', 'tus costos'], units: ['the units you sold', 'las unidades que vendiste'], rows: [`the ${row.many.en}`, `${row.feminine ? 'las' : 'los'} ${row.many.es}`],
  };
  return said[topic]?.[language === 'en' ? 0 : 1] ?? name;
}

/** "Latte was 16.3% of what you sold in October 2026." `scope` is only the time: the filter is the subject. */
export function sayShare(plan: Plan, value: string, scope: string, lookup: Lookup, language: Language): string {
  if (plan.measure.op !== 'share') return '';
  const topic = topicOf(plan.measure.of, lookup);
  const whole = sayWhole(plan.measure.of, lookup, language);
  const thing = plan.filters.some((filter) => (filter.op === 'equals' || filter.op === 'one_of') && !filter.not && THING.has(lookup.role(filter.column)));
  const phrase = sayFilters(plan.filters, lookup, language, topic).trim();
  const part = thing ? phrase.replace(/^(?:of|de|on|en|for) /, '') : phrase;
  // An invoice is still unpaid, and a sale already was of something.
  const still = plan.filters.some((filter) => lookup.role(filter.column) === 'status');
  const many = topic === 'units' || topic === 'rows';
  return language === 'en' ? `${value} of ${whole}${scope} ${still ? (many ? 'are' : 'is') : many ? 'were' : 'was'} ${part}.` : `El ${value} de ${whole}${scope} ${still ? 'está' : 'fue'} ${part}.`;
}

/** " before 12 pm", " from 12 pm to 5:59 pm". */
function sayHours(min: string | null, max: string | null, language: Language): string {
  const en = language === 'en';
  const say = (hour: number, minutes = ''): string => (en ? `${hour % 12 || 12}${minutes} ${hour < 12 ? 'am' : 'pm'}` : `${hour}${minutes || ':00'}`);
  const from = min === null ? null : Number(min);
  if (max === null) return en ? ` from ${say(from ?? 0)} on` : ` desde las ${say(from ?? 0)}`;
  if (from === null) return en ? ` before ${say(Number(max) + 1)}` : ` antes de las ${say(Number(max) + 1)}`;
  return en ? ` from ${say(from)} to ${say(Number(max), ':59')}` : ` de ${say(from)} a ${say(Number(max), ':59')}`;
}

/** " of Latte by Card": every filter that is on, because a number without its filters is another number. */
export function sayFilters(filters: readonly Filter[], lookup: Lookup, language: Language, topic: Topic | null = null): string {
  const en = language === 'en';
  // "$38 of Latte on Mondays before 12 pm": what it is goes first, and when goes last.
  const place = (filter: Filter): number => (filter.op === 'weekday' ? 1 : lookup.role(filter.column) === 'hour' ? 2 : 0);
  return [...filters].sort((a, b) => place(a) - place(b)).map((filter) => {
    const role = lookup.role(filter.column);
    const column = lookup.column(filter.column);
    const name = lookup.name(filter.column).toLowerCase();
    const value = (text: string | boolean): string => {
      if (typeof text === 'boolean') return text ? (en ? 'yes' : 'sí') : 'no';
      if (column?.type === 'date') return sayDay(parseIso(text) ?? 0, language);
      if (role === 'hour' && /^\d+$/.test(text)) return en ? `${Number(text) % 12 || 12} ${Number(text) < 12 ? 'am' : 'pm'}` : `${text}:00`;
      const number = column?.type === 'text' ? null : parseDecimal(text);
      if (number && column) return show({ n: number.units, d: 10n ** BigInt(number.scale) }, { kind: column.type === 'money' ? 'money' : column.type === 'percent' ? 'percent' : 'number', currency: column.currency, scale: Math.max(column.scale, number.scale) }, language, { short: true });
      return text;
    };
    // One sells to a customer, and gets paid by one.
    const toThem = topic === 'sold' || topic === 'invoiced' || topic === 'units';
    const spending = topic === 'spent' || topic === 'cost' || topic === 'margin' || topic === 'profit';
    const join = spending && THING.has(role) ? (en ? 'on' : 'en') : role === 'customer' && toThem ? (en ? 'to' : 'a') : role === 'customer' && topic === 'received' ? (en ? 'from' : 'de') : JOINS[language][role];
    switch (filter.op) {
      case 'equals':
      case 'one_of': {
        const names = list(filter.op === 'equals' ? [value(filter.value)] : filter.values.map(value), language);
        if (filter.not && role === 'status') return en ? ` not marked ${names}` : ` sin marcar como ${names}`;
        if (filter.not) return en ? ` without ${names}` : ` sin ${names}`;
        if (role === 'status') return en ? ` marked ${names}` : ` con estado ${names}`;
        return join ? ` ${join} ${names}` : ` ${en ? 'with' : 'con'} ${name} ${names}`;
      }
      case 'contains': return `${filter.not ? (en ? ' without' : ' sin') : (en ? ' with' : ' con')} “${filter.text}” ${en ? 'in' : 'en'} ${name}`;
      case 'between': {
        // Whole hours: until 11 is until 11:59.
        if (role === 'hour' && !filter.not) return sayHours(filter.min, filter.max, language);
        const [min, max] = [filter.min, filter.max].map((end) => (end === null ? null : value(end)));
        const range = min && max ? (en ? `between ${min} and ${max}` : `entre ${min} y ${max}`) : min ? (en ? `of ${min} or more` : `de ${min} o más`) : (en ? `of ${String(max)} or less` : `de ${String(max)} o menos`);
        return ` ${en ? 'with' : 'con'} ${name} ${filter.not ? (en ? 'not ' : 'no ') : ''}${range}`;
      }
      case 'weekday': return sayDays(filter.days, filter.not, language);
      case 'empty': return filter.not ? ` ${en ? 'with' : 'con'} ${name}` : ` ${en ? 'without' : 'sin'} ${name}`;
    }
  }).join('');
}
