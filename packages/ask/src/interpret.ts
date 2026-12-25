import { Plan, tableOf, type CannotReason, type Choice, type CatalogColumn, type CatalogTable, type ColumnRef, type Filter, type GroupBy, type Language, type Measure, type Question, type Reply, type Role, type SimpleMeasure, type TableId, type TimeRange } from '@ayb/contracts';
import { parseIso, type Day, type DayRange, type Period } from '@ayb/exact';
import { basesOf, Facts } from './facts.ts';
import { languageOf, type Concept } from './lexicon.ts';
import { Line } from './line.ts';
import { both, isoDay, ROLE_NAMES, sayCannot, sayDay, sayRange, type Both } from './say.ts';
import { Names, plain, scan, type Item, type Place, type ValueMatch } from './scan.ts';
import { daysOf, previousRange, relation, saysMonth, TimeReader, type Days } from './time.ts';

/** Stops the reading: this question has no plan, and this is why. */
class Cannot extends Error {
  readonly reason: CannotReason;
  readonly about: Both;
  /** What can be shown instead, when there is something close. */
  instead: { readonly label: Both; readonly draft: Draft } | null = null;
  constructor(reason: CannotReason, about: Both = both('', '')) {
    super(reason);
    this.reason = reason;
    this.about = about;
  }
}

interface FilterSpec {
  /** What it is about, to replace the same one in the question that follows. */
  readonly role: Role;
  readonly make: (bases: readonly TableId[]) => Filter;
}
interface GroupSpec {
  readonly make: (bases: readonly TableId[], time: ColumnRef | null) => GroupBy;
}
type Sort = Plan['sort'];
type Compare = Plan['compare'];

/** The question while it is being understood. */
interface Draft {
  readonly measure: Measure | null;
  readonly filters: readonly FilterSpec[];
  readonly time: TimeRange | null;
  readonly timeRole: 'main' | 'due_date';
  readonly groups: readonly GroupSpec[];
  readonly compare: Compare;
  readonly sort: Sort;
  readonly limit: number | null;
  readonly shown: Plan['shown'];
}

/** Two or three ways to read the same words. */
interface Fork {
  readonly question: Both;
  readonly options: readonly { readonly label: Both; readonly change: (draft: Draft) => Draft }[];
}

const ROLE_OF: Partial<Record<Concept, Role>> = {
  product: 'product', customer: 'customer', category: 'category', project: 'project', supplier: 'supplier', channel: 'channel', place: 'place',
  person: 'person', status: 'status', reason: 'reason', payment_method: 'payment_method', hour: 'hour',
};
const ROLES = Object.keys(ROLE_OF) as Concept[];
const PERIOD_OF: Partial<Record<Concept, Period>> = {
  unit_day: 'day', unit_week: 'week', unit_month: 'month', unit_quarter: 'quarter', unit_year: 'year', daily: 'day', weekly: 'week', monthly: 'month', quarterly: 'quarter', yearly: 'year',
};
const ROWS = ['orders', 'invoices', 'payments', 'tickets'] as const satisfies readonly Concept[];
const WEEKDAY_NAMES = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], es: ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'] } as const;
const PAID = /^(?:paid|pagad[oa]s?|cobrad[oa]s?|settled|closed)$/i;
const LATE = /^(?:overdue|past due|late|vencid[oa]s?|atrasad[oa]s?)$/i;

/** "How many people" are customers. Without this, their orders would be counted, and that is another number. */
const countPeople = (text: string): string => text
  .replace(/\bhow many (?:different )?(?:people|ppl|persons|folks)\b/gi, 'how many customers')
  .replace(/cu[aá]nta gente|cu[aá]ntas personas/gi, 'cuántos clientes');

const isNumeric = (column: CatalogColumn): boolean => column.type === 'number' || column.type === 'money' || column.type === 'percent';

const plural = (text: string): boolean => /(?:s|quienes)$/i.test(text.trim()) && !/(?:^|\s)(?:mas|menos|mes|sales?)$/i.test(text.trim());

export class Interpreter {
  readonly #question: Question;
  readonly #facts: Facts;
  readonly #line: Line;
  readonly #today: Day;
  readonly #forks: Fork[] = [];
  readonly language: Language;
  #limit: number | null = null;
  #many = false;
  /** "which projects lost money" starts with the ones that left the least. */
  #losing = false;
  /** The day of the week or the exact one is still to be chosen, but there is something to group by. */
  #dayAsked = false;
  /** "over $500" goes with each sale. With "customers", it would go with each customer, and a plan cannot say that. */
  #bounded = false;
  #bareGroup = false;
  /** "who have we paid": the money goes out. */
  #paying = false;
  /** "customers" in "customers by city": what is counted, and not one more way to cut. */
  #listed: { role: Role; at: number } | null = null;

  constructor(question: Question, names: Names, facts: Facts) {
    this.#question = question;
    this.#facts = facts;
    this.#today = parseIso(question.today) ?? 0;
    const { items, words } = scan(countPeople(question.text), names);
    this.#line = new Line(items);
    this.language = languageOf(words) ?? question.language;
  }

  reply(): Reply {
    try {
      const draft = this.#understand();
      const [fork, ...others] = this.#forks;
      const settle = (one: Draft): Draft => others.reduce((result, other) => other.options[0]?.change(result) ?? result, one);
      if (!fork) return { kind: 'plan', language: this.language, plan: this.#build(draft) };
      const rest = others.map((other) => other.options[0]?.label[this.language]).filter((label) => label !== undefined);
      const choices = fork.options.slice(0, 3).map((option) => ({ label: [option.label[this.language], ...rest].join(' · '), plan: this.#build(settle(option.change(draft))) }));
      return { kind: 'clarify', language: this.language, question: fork.question[this.language], choices };
    } catch (error) {
      if (!(error instanceof Cannot)) throw error;
      return { kind: 'cannot', language: this.language, reason: error.reason, text: sayCannot(error.reason, error.about[this.language], this.language), choices: this.#instead(error) };
    }
  }

  #instead({ instead }: Cannot): Choice[] {
    if (!instead) return [];
    try {
      return [{ label: instead.label[this.language], plan: this.#build(instead.draft) }];
    } catch (error) {
      if (error instanceof Cannot) return [];
      throw error;
    }
  }

  // ---- reading

  #understand(): Draft {
    const line = this.#line;
    this.#refuse();
    const filters: FilterSpec[] = [...this.#numbers()];
    const { time, compare, timeRole } = this.#time(filters);
    const values = this.#values();
    filters.push(...values.filters, ...this.#hours(), ...this.#holes());

    const superlative = (line.has('least') && !this.#leastIsMinus()) || line.has('cheap') ? 'least' : line.has('most', 'busiest', 'best_seller', 'expensive') ? 'most' : null;
    const groups = this.#groups(superlative !== null, [...values.roles], values.columns, values.versus);
    if (superlative && groups.length === 0 && !this.#dayAsked && this.#forks.length === 0) this.#implied(groups);
    if (values.versus && groups.length === 0) groups.push(this.#byRole(values.versus));
    if (this.#daysApart && groups.length === 0) groups.push(this.#byWeekday());
    // "break it down by hour" is not a fall.
    if (line.items.some((item) => /^(?:break|split)$/i.test(item.text))) line.use(...line.find('fell').filter((i) => /^down$/i.test(line.items[i]?.text ?? '')));
    const movement = line.has('fell') ? 'fell' : line.has('rose') ? 'rose' : null;
    const twoAsked = line.has('how_many') && line.take('how_much');
    const forks = this.#forks.length;
    const measure = this.#elsewhere(this.#measure(filters, groups, superlative) ?? this.#countOfNoun(groups), filters, superlative, groups);
    if (twoAsked && measure && this.#forks.length === forks) this.#oneAtATime(measure);

    this.#share(measure, filters, groups, compare);
    if (this.#bounded && this.#bareGroup) throw new Cannot('not_supported', both('only the ones over or under an amount. I can show them all in order', 'solo los que pasan de una cantidad. Puedo mostrarlos todos en orden'));
    if (superlative === 'least' && line.has('most') && groups.length > 0) this.#forks.push({
      question: both('The most or the least?', '¿El que más o el que menos?'),
      options: ([['The most', 'El que más', 'desc'], ['The least', 'El que menos', 'asc']] as const).map(([en, es, direction]) => ({ label: both(en, es), change: (one) => ({ ...one, sort: { by: 'value', direction } }) })),
    });

    let draft: Draft = { measure: this.#part ?? measure, filters, time, timeRole, groups, compare, sort: null, limit: null, shown: this.#shown };
    if (superlative && groups.length > 0) {
      line.take('most', 'least', 'busiest');
      draft = { ...draft, sort: { by: 'value', direction: superlative === 'most' ? 'desc' : 'asc' }, limit: this.#limit ?? (this.#many ? 5 : 1) };
    } else if (this.#limit !== null && groups.length > 0) draft = { ...draft, limit: this.#limit, sort: { by: 'value', direction: 'desc' } };
    if (this.#losing) draft = { ...draft, sort: { by: 'value', direction: 'asc' }, limit: this.#limit ?? (this.#many ? 5 : 1) };
    draft = this.#movement(draft, movement);
    if (line.take('trend') && groups.length === 0) draft = { ...draft, groups: [this.#overTime(time)] };

    // An average or a count that nobody made: any other number would be the answer to another question.
    const counting = measure !== null && ['count', 'count_distinct'].some((op) => JSON.stringify(measure).includes(`"${op}"`));
    const averaging = measure?.op === 'average' || measure?.op === 'ratio';
    const units = this.#facts.columnIn(this.#facts.sales, 'quantity')?.ref;
    const counted = counting || averaging || (measure?.op === 'sum' && (measure.column === units || !this.#facts.catalog.tables.some((table) => table.mainAmount === measure.column)));
    for (const i of line.find(...(averaging || !measure ? [] : ['average'] as const), ...(counted || !measure || this.#forks.length > 0 ? [] : ['how_many'] as const))) throw new Cannot('not_supported', this.#unread(line.items[i]?.text ?? ''));
    // Words that only ask, once everything else is explained.
    line.take('how_much', 'how_many', 'which', 'who', 'list', 'overall', 'also', 'this', 'how_was', 'units', 'average', 'each');
    if (groups.length > 0) line.take('when');
    this.#leftovers(draft);
    return this.#follow(draft);
  }

  /**
   * "What percentage of sales is latte": one filter says the part. "What percentage is each product": each one is a part.
   * Without any of them there is nothing to divide.
   */
  #share(measure: Measure | null, filters: readonly FilterSpec[], groups: readonly GroupSpec[], compare: Compare): void {
    const amount = this.#facts.sales?.mainAmount;
    const of = measure ?? (amount ? { op: 'sum' as const, column: amount } : null);
    if (!this.#line.has('share') || (of?.op !== 'sum' && of?.op !== 'count')) return;
    if (groups.length === 0 ? filters.length !== 1 : groups.length > 1 || compare !== null) return;
    this.#line.take('share');
    if (groups.length > 0) this.#shown = 'share';
    this.#part = groups.length > 0 ? of : { op: 'share', of };
  }
  #part: Measure | null = null;
  #shown: Plan['shown'] = null;

  /** What is not a question about the file, before trying to read it as one. */
  #refuse(): void {
    const line = this.#line;
    const meaningful = line.items.filter((item) => item.kind !== 'silent');
    if (meaningful.length === 0 || meaningful.every((item) => item.kind === 'concept' && item.id === 'greeting')) throw new Cannot('not_a_question');
    const has = (...concepts: Concept[]): boolean => line.items.some((item, i) => item.kind === 'concept' && line.is(i, ...concepts));
    if (has('command')) throw new Cannot('order');
    // "¿Por qué canal…?" asks which one, not why.
    for (const i of line.find('why')) if (/^por qu[eé]$/i.test(line.items[i]?.text ?? '') && line.is(i + 1, ...ROLES)) line.use(i);
    if (has('why')) throw new Cannot('why');
    if (has('advice')) throw new Cannot('advice');
    if (has('future')) throw new Cannot('prediction');
    line.take('greeting');
    if (has('payable')) throw new Cannot('missing', both('what you owe to others', 'lo que tú debes a otros'));
    // "More than once" is not eleven.
    if (this.language === 'en' && line.items.some((item) => /^once$/i.test(item.text))) throw new Cannot('unknown_word', both('once', 'once'));
    const foreign = line.items[line.find('foreign')[0] ?? -1];
    if (foreign && foreign.kind === 'concept') throw new Cannot('missing', both(foreign.text, foreign.text));
  }

  // ---- time

  #time(filters: FilterSpec[]): { time: TimeRange | null; compare: Compare; timeRole: Draft['timeRole'] } {
    const line = this.#line;
    const due = line.has('due') && this.#facts.has('due_date');
    const known = this.#knownDays(due);
    const { moments, days, either, mixed, hours, loose } = new TimeReader(line, this.#today, known).read();
    if (mixed) throw new Cannot('not_supported', both('one group of days against another. I can compare the seven days', 'un grupo de días contra otro. Puedo comparar los siete días'));
    if (loose === 'tomorrow') throw new Cannot('prediction');
    if (hours) filters.push(this.#partOfDay(hours));
    if (days) {
      filters.push(this.#onDays(days));
      this.#daysApart = days.apart;
    }
    if (either) {
      const [day = 0] = either.days;
      const name = either.days.length > 1 ? both('Every weekend', 'Todos los fines de semana') : both(`Every ${WEEKDAY_NAMES.en[day] ?? ''}`, `Todos los ${WEEKDAY_NAMES.es[day] ?? ''}`);
      this.#forks.push({
        question: both('Which ones?', '¿Cuáles?'),
        options: [
          { label: name, change: (draft) => ({ ...draft, filters: [...draft.filters, this.#onDays({ days: either.days, not: false, apart: false })] }) },
          { label: this.#capital(sayRange(either.last, this.#today)), change: (draft) => ({ ...draft, time: either.last }) },
        ],
      });
    }
    if (loose === 'part_of_day') throw new Cannot('not_supported', both('a part of the day. I can show it hour by hour', 'una parte del día. Puedo mostrarlo hora por hora'));
    const timeRole = due ? 'due_date' as const : 'main' as const;
    if (due) line.take('due', 'next');
    const [first, second, third] = moments;
    if (!first && line.has('most', 'least')) {
      // "the best day of the year" is of this one.
      const [year] = line.find('unit_year').filter((i) => /^(?:del|the)$/i.test(line.items[i - 1]?.text ?? '') || line.is(i - 1, 'overall') || line.is(i - 2, 'overall'));
      if (year !== undefined) {
        line.use(year);
        return { time: { kind: 'relative', unit: 'year', from: 0, to: 0 }, compare: null, timeRole: due ? 'due_date' : 'main' };
      }
    }
    if (third) throw new Cannot('not_supported', both('more than two dates at once', 'más de dos fechas a la vez'));
    // "from croissants" is not a date.
    line.use(...line.find('since').filter((i) => /^from$/i.test(line.items[i]?.text ?? '')));
    const [yearBefore, periodBefore] = [line.take('year_before'), line.take('period_before')];
    // "more than last month": the amounts were already read, so this "more than" is about time.
    const compared = line.take('compared') || ((second !== undefined || (first !== undefined && (periodBefore || line.has('last')))) && line.has('most', 'least') && line.take('or_and')) || (first !== undefined && line.take('over', 'under')) || (yearBefore && first !== undefined);
    if (compared && !line.has('which', 'who', ...ROLES)) line.take('most', 'least');
    if (!first) {
      if (yearBefore) return { time: { kind: 'relative', unit: 'month', from: 0, to: 0 }, compare: 'year_before', timeRole };
      if (compared && line.has('last', 'this', 'next')) return { time: null, compare: null, timeRole };
      return { time: null, compare: periodBefore ? 'previous_period' : null, timeRole };
    }
    const range = first.readings[0] as TimeRange;
    if (daysOf(range, this.#today).from > this.#today && !due) throw new Cannot('prediction');
    if (!second) {
      if (first.readings.length > 1) {
        this.#forks.push({
          question: both('Which one?', '¿Cuál?'),
          options: first.readings.map((reading) => ({ label: this.#capital(sayRange(reading, this.#today)), change: (draft: Draft) => ({ ...draft, time: reading }) })),
        });
      }
      if (yearBefore) return { time: range, compare: 'year_before', timeRole };
      // "this week against the last", "esta semana comparada con la pasada": the one before, without saying its unit again.
      if (periodBefore || (compared && line.take('last'))) return { time: range, compare: 'previous_period', timeRole };
      // "compared to last month" is this month against it.
      if (compared && range.kind === 'relative' && range.from === -1 && range.to === -1) return { time: { ...range, from: 0, to: 0 }, compare: 'previous_period', timeRole };
      return { time: range, compare: null, timeRole };
    }
    // Two times: they are compared, or one of them is not understood.
    for (const a of first.readings) for (const b of second.readings) {
      const same = JSON.stringify(a) === JSON.stringify(b);
      const forward = same && compared ? 'previous_period' : relation(a, b, this.#today);
      if (forward) return { time: a, compare: forward, timeRole };
      const backward = relation(b, a, this.#today);
      if (backward) return { time: b, compare: backward, timeRole };
      // "March compared to last year"
      if (b.kind === 'relative' && b.unit === 'year' && b.from === -1 && b.to === -1 && daysOf(a, this.#today).to - daysOf(a, this.#today).from < 100) return { time: a, compare: 'year_before', timeRole };
    }
    throw new Cannot('not_supported', both('those two dates together. I compare one period with the one before, or with the same one a year ago', 'esas dos fechas juntas. Comparo un periodo con el anterior, o con el mismo del año pasado'));
  }

  #knownDays(due: boolean): DayRange | null {
    let days: DayRange | null = null;
    for (const table of this.#facts.catalog.tables) {
      if (!table.mainAmount) continue;
      const column = due ? this.#facts.columnIn(table, 'due_date') : table.mainDate ? this.#facts.column(table.mainDate) : null;
      const [first, last] = [isoDay(column?.first ?? null), isoDay(column?.last ?? null)];
      if (first === null || last === null) continue;
      days = days ? { from: Math.min(days.from, first), to: Math.max(days.to, last) } : { from: first, to: last };
    }
    return days;
  }

  /** "in summer" has no months here, but "over time" does have a size of step. */
  #overTime(time: TimeRange | null): GroupSpec {
    const days = time ? daysOf(time, this.#today) : null;
    const length = days ? days.to - days.from + 1 : 1000;
    return this.#byPeriod(length <= 31 ? 'day' : length <= 92 ? 'week' : 'month');
  }

  // ---- filters

  /** "over $20", "at least 3 units", "top 5", "5 best". */
  #numbers(): FilterSpec[] {
    const line = this.#line;
    const filters: FilterSpec[] = [];
    line.items.forEach((_, i) => {
      if (!line.is(i, 'over', 'under', 'at_least', 'at_most')) return;
      const at = line.next(i, 1);
      const amount = this.#amount(at);
      const unit = line.is(line.next(at, 1), 'unit_day', 'unit_week', 'unit_month', 'unit_year');
      if (amount === null || unit) return;
      const after = line.next(at, 1);
      const quantity = line.is(after, 'units');
      if (quantity) line.use(after);
      const kind = line.is(i, 'over') ? 'over' : line.is(i, 'under') ? 'under' : line.is(i, 'at_least') ? 'least' : 'most';
      line.use(i, at);
      const role: Role = quantity ? 'quantity' : 'amount';
      this.#bounded = true;
      filters.push({
        role,
        make: (bases) => {
          const column = this.#facts.nearest(bases, (one, table) => (quantity ? one.role === 'quantity' : one.ref === table.mainAmount));
          if (!column) throw new Cannot('missing', this.#roleName(role));
          // Strictly over 20 with cents starts at 20.01.
          const step = kind === 'over' ? 1n : kind === 'under' ? -1n : 0n;
          const value = move(amount, step, column.scale);
          return { op: 'between', column: column.ref, min: kind === 'over' || kind === 'least' ? value : null, max: kind === 'under' || kind === 'most' ? value : null, not: false };
        },
      });
    });
    // "between $10 and $20"
    for (const i of line.find('between')) {
      const first = line.next(i, 1);
      const [low, high] = [this.#amount(first), this.#amount(first + 2)];
      if (low === null || high === null || !line.is(first + 1, 'also') || line.at(first + 3)?.kind === 'month') continue;
      // "between 2025 and 2026" are years, unless they have the sign of money.
      if ([first, first + 2].every((at) => /^(?:19|20)\d{2}$/.test(line.items[at]?.text ?? ''))) continue;
      line.use(i, first, first + 1, first + 2);
      this.#bounded = true;
      filters.push({
        role: 'amount',
        make: (bases) => {
          const column = this.#facts.nearest(bases, (one, table) => one.ref === table.mainAmount);
          if (!column) throw new Cannot('missing', this.#roleName('amount'));
          return { op: 'between', column: column.ref, min: low, max: high, not: false };
        },
      });
    }
    // A number next to "best", or right before what is being listed.
    line.items.forEach((item, i) => {
      if (this.#limit !== null || line.at(i) === undefined || item.kind !== 'number' || !/^\d{1,2}$/.test(item.digits) || item.digits === '0') return;
      const [before, after] = [i - 1, line.next(i, 1)];
      const superlative = line.is(before, 'most', 'least', 'last') || line.is(after, 'most', 'least');
      const noun = line.is(after, ...ROLES) || (line.is(after, 'most', 'least') && line.is(line.next(after, 1), ...ROLES));
      if ((superlative && !line.is(before, 'last')) || (noun && line.has('most', 'least'))) {
        this.#limit = Number(item.digits);
        line.use(i);
      }
    });
    return filters;
  }

  /** "20", "$1,500", "2k". Null if it is not an amount. */
  #amount(at: number): string | null {
    const item = this.#line.at(at);
    if (item?.kind !== 'number') return null;
    const match = /^\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,4}))?(k)?$/.exec(item.digits);
    if (!match) return null;
    const whole = (match[1] ?? '').replaceAll(',', '');
    return match[3] ? move(`${whole}.${(match[2] ?? '').padEnd(3, '0')}`, 0n, 3, 3) : match[2] ? `${whole}.${match[2]}` : whole;
  }

  #values(): { filters: FilterSpec[]; roles: Set<Role>; columns: ColumnRef[]; versus: Role | null } {
    const line = this.#line;
    const found: { index: number; matches: readonly ValueMatch[]; not: boolean }[] = [];
    line.items.forEach((_, i) => {
      const item = line.at(i);
      if (item?.kind !== 'value') return;
      const matches = this.#meant(item, i);
      if (matches) found.push({ index: i, matches, not: line.is(i - 1, 'except') || line.is(i - 2, 'except') });
    });
    for (const { index, not } of found) {
      line.use(index);
      if (not) line.use(line.is(index - 1, 'except') ? index - 1 : index - 2);
    }

    const byRole = new Map<Role, { values: string[]; not: boolean }>();
    for (const { matches, not } of found) {
      const roles = [...new Set(matches.map((match) => match.column.role))];
      const values = [...new Set(matches.map((match) => match.value))];
      const [role] = roles;
      const [value] = values;
      if (role === undefined || value === undefined) continue;
      if (roles.length > 1 || values.length > 1) {
        const options = [...new Map(matches.map((match) => [`${match.column.role} ${match.value}`, match])).values()];
        this.#forks.push({
          question: values.length > 1 ? both('Which one?', '¿Cuál?') : both(`“${value}” is in two places. Which one?`, `«${value}» está en dos lugares. ¿Cuál?`),
          options: options.slice(0, 3).map((match) => ({
            label: values.length > 1 ? both(match.value, match.value) : both(`${match.value}, the ${this.#roleName(match.column.role).en}`, `${match.value}, ${this.#roleName(match.column.role).es}`),
            change: (draft) => ({ ...draft, filters: [...draft.filters, this.#isOneOf(match.column.role, [match.value], not)] }),
          })),
        });
        continue;
      }
      const known = byRole.get(role);
      if (known && known.not === not) known.values.push(value);
      else if (known) throw new Cannot('not_supported', both('including and excluding at the same time', 'incluir y excluir a la vez'));
      else byRole.set(role, { values: [value], not });
    }
    const versus = [...byRole].find(([, { values, not }]) => values.length > 1 && !not)?.[0] ?? null;
    if (versus) line.take('compared');
    return { filters: [...byRole].map(([role, { values, not }]) => this.#isOneOf(role, values, not)), roles: new Set([...byRole].flatMap(([role, { not }]) => (not ? [] : [role]))), columns: found.flatMap(({ matches, not }) => (not ? [] : matches.map((match) => match.column.ref))), versus };
  }

  /** Whether a word is the name in the file, or only a common word that looks the same. */
  #meant(item: Extract<Item, { kind: 'value' }>, i: number): readonly ValueMatch[] | null {
    const line = this.#line;
    const { also } = item;
    if (!also) return item.matches;
    if (also.kind === 'silent') return null;
    const quoted = item.text.startsWith('"');
    if (quoted) return item.matches;
    if (also.kind === 'month') {
      // "in May" is the month. "sales of May" can be both.
      if (saysMonth(line.items[i - 1]?.text)) return null;
      const month = new TimeReader(new Line([{ kind: 'month', month: also.month, text: item.text, at: 0 }]), this.#today, this.#knownDays(false)).read().moments[0]?.readings[0];
      const [match] = item.matches;
      if (!month || !match) return item.matches;
      line.use(i);
      this.#forks.push({
        question: both(`“${match.value}” can be two things. Which one?`, `«${match.value}» puede ser dos cosas. ¿Cuál?`),
        options: [
          { label: both(`The month: ${sayRange(month, this.#today).en}`, `El mes: ${sayRange(month, this.#today).es}`), change: (draft) => ({ ...draft, time: month }) },
          { label: both(`The ${this.#roleName(match.column.role).en}: ${match.value}`, `${this.#capital(this.#roleName(match.column.role)).es}: ${match.value}`), change: (draft) => ({ ...draft, filters: [...draft.filters, this.#isOneOf(match.column.role, [match.value], false)] }) },
        ],
      });
      return null;
    }
    const status = item.matches.every((match) => match.column.role === 'status');
    if (status) {
      // "paid invoices" is a status. "how much was paid" is not.
      const near = [i - 1, i + 1, i - 2, i + 2].some((at) => line.is(at, 'invoices', 'orders') || line.is(at, 'status'));
      return near && !line.is(i, 'owe', 'overdue') ? item.matches : null;
    }
    const before = line.items[i - 1];
    const introduced = before?.kind === 'column' ? item.matches.some((match) => before.places.some((place) => place.column.ref === match.column.ref)) : before?.kind === 'concept' && item.matches.some((match) => match.column.role === ROLE_OF[before.id]);
    if (introduced) return item.matches;
    const named = /^(?:of|for|de|del|para|con|with)$/i.test(line.items[i - 1]?.text ?? '') || (also.kind === 'concept' && also.id === 'foreign');
    return named ? item.matches : null;
  }

  /** A filter by name, on the nearest column of that kind that has it. */
  #isOneOf(role: Role, values: readonly string[], not: boolean): FilterSpec {
    return {
      role,
      make: (bases) => {
        const column = this.#facts.nearest(bases, (one) => one.role === role && values.every((value) => one.values.includes(value)));
        if (!column) throw new Cannot('not_connected', both(values.join(', '), values.join(', ')));
        const [first = ''] = values;
        return values.length === 1 ? { op: 'equals', column: column.ref, value: first, not } : { op: 'one_of', column: column.ref, values: [...values], not };
      },
    };
  }

  /** "at 8", "8 am", "a las 8". */
  #hours(): FilterSpec[] {
    const line = this.#line;
    const filters: FilterSpec[] = [];
    line.items.forEach((item, i) => {
      if (line.at(i)?.kind !== 'number' || item.kind !== 'number') return;
      const match = /^(\d{1,2})(?::00)?(am|pm)?$/.exec(item.digits);
      // "3 pm", "las 3 de la tarde".
      const [one, two, three] = [1, 2, 3].map((step) => plain(line.items[i + step]?.text ?? ''));
      const spoken = one === 'de' && two === 'la' ? { tarde: 'pm', noche: 'pm', manana: 'am', madrugada: 'am' }[three ?? ''] : undefined;
      const half = match?.[2] ?? (one === 'am' || one === 'pm' ? one : spoken);
      const before = line.items[i - 1]?.text.toLowerCase() ?? '';
      if (!match || (!half && !/^(?:at|a las|las|a la)$/.test(before))) return;
      const hour = half ? (Number(match[1]) % 12) + (half === 'pm' ? 12 : 0) : Number(match[1]);
      line.use(i, ...(match[2] || !half ? [] : spoken ? [i + 1, i + 2, i + 3] : [i + 1]));
      const from = line.items[i - 1]?.kind === 'silent' ? i - 2 : i - 1;
      const [after, until] = [line.is(from, 'after', 'since'), line.is(from, 'until')];
      if (after || until) line.use(from);
      filters.push({
        role: 'hour',
        make: (bases) => {
          const column = this.#facts.nearest(bases, (one) => one.role === 'hour');
          if (!column) throw new Cannot('missing', this.#roleName('hour'));
          if (column.type !== 'number') return { op: 'equals', column: column.ref, value: `${String(hour).padStart(2, '0')}:00`, not: false };
          if (after) return { op: 'between', column: column.ref, min: String(hour), max: null, not: false };
          if (until) return { op: 'between', column: column.ref, min: null, max: String(hour - 1), not: false };
          return { op: 'equals', column: column.ref, value: String(hour), not: false };
        },
      });
    });
    return filters;
  }

  /** "in the morning". The answer says from which hour to which one. */
  #partOfDay({ min, max }: { readonly min: number | null; readonly max: number | null }): FilterSpec {
    return {
      role: 'hour',
      make: (bases) => {
        const column = this.#facts.nearest(bases, (one) => one.role === 'hour');
        if (!column) throw new Cannot('missing', this.#roleName('hour'));
        if (column.type !== 'number') throw new Cannot('not_supported', both('a part of the day. I can show it hour by hour', 'una parte del día. Puedo mostrarlo hora por hora'));
        return { op: 'between', column: column.ref, min: min === null ? null : String(min), max: max === null ? null : String(max), not: false };
      },
    };
  }

  #onDays({ days, not }: Days): FilterSpec {
    return {
      role: 'date',
      make: (bases) => {
        const column = this.#dateFor(bases, 'main');
        if (!column) throw this.#noDate(bases);
        return { op: 'weekday', column: column.ref, days: [...days], not };
      },
    };
  }
  /** "Saturdays or Sundays": one bar for each. */
  #daysApart = false;

  /** "with no date", "sin categoría". */
  #holes(): FilterSpec[] {
    const line = this.#line;
    const filters: FilterSpec[] = [];
    for (const i of line.find('empty_words', 'except')) {
      const at = line.next(i, 1);
      const item = line.at(at);
      const role = item?.kind === 'concept' ? ROLE_OF[item.id] : undefined;
      const places = item?.kind === 'column' ? item.places : null;
      const date = /^(?:date|fecha)$/i.test(line.items[i + 1]?.text ?? '');
      if (!role && !places && !date) continue;
      line.use(i, at);
      filters.push({
        role: role ?? places?.[0]?.column.role ?? 'date',
        make: (bases) => {
          const column = this.#facts.nearest(bases, (one, table) => (places ? places.some((place) => place.column.ref === one.ref) : role ? one.role === role : one.ref === table.mainDate));
          if (!column) throw new Cannot('missing', role ? this.#roleName(role) : both(item?.text ?? '', item?.text ?? ''));
          return { op: 'empty', column: column.ref, not: false };
        },
      });
    }
    return filters;
  }

  // ---- groups

  #groups(superlative: boolean, filtered: readonly Role[], named: readonly ColumnRef[], versus: Role | null): GroupSpec[] {
    const line = this.#line;
    const groups: GroupSpec[] = [];
    let lastBy = -5;
    const add = (spec: GroupSpec, ...used: number[]): void => {
      groups.push(spec);
      line.use(...used);
    };
    // "How do my customers pay", in a file without customers: the question is about the way.
    if (line.find('payment_method').some((i) => /^(?:how|como)\b/i.test(plain(line.items[i]?.text ?? ''))) && !this.#facts.has('customer')) line.take('customer');
    line.items.forEach((item, i) => {
      if (line.at(i) === undefined) return;
      const before = this.#before(i);
      // "by category and month"
      const chained = groups.length > 0 && line.is(i - 1, 'also') && lastBy === i - 2;
      const by = line.is(before, 'each') || chained;
      const asked = by || line.is(before, 'which', 'most', 'least', 'busiest') || (superlative && line.has('which', 'most', 'least', 'busiest'))
        // "How do they pay" and "where do they come from" already ask which one.
        || /^(?:how|como|where|donde)\b/i.test(plain(item.text));
      const concept = item.kind === 'concept' ? item.id : null;
      const used = by ? [chained ? i - 1 : before, i] : [i];
      if (by) lastBy = i;
      const note = (): void => {
        if (!by) this.#many = plural(item.text);
      };
      if (concept && ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'].includes(concept)) add(this.#byPeriod(PERIOD_OF[concept] as Period), i);
      else if (concept === 'weekday') {
        note();
        add(this.#byWeekday(), ...used);
      } else if (concept && PERIOD_OF[concept]) {
        const period = PERIOD_OF[concept];
        if (by) add(this.#byPeriod(period), ...used);
        else if (/^(?:a|al|an)$/i.test(line.items[i - 1]?.text ?? '') && !superlative) add(this.#byPeriod(period), i);
        else if (asked || line.has('when')) {
          note();
          line.use(i);
          if (period !== 'day') return add(this.#byPeriod(period), i);
          this.#forkDay(superlative);
        }
      } else if (concept && ROLE_OF[concept]) {
        const role = ROLE_OF[concept];
        if (line.is(before, 'how_many')) return;
        // "who returns the most stuff": the stuff is not another way to cut.
        if (concept === 'product' && /^(?:cosas?|things?|stuff)$/i.test(item.text) && !by && (line.has('who') || (!line.is(before, 'which', 'most', 'least') && line.has(...ROLES.filter((one) => one !== 'product'))))) return line.use(i);
        if (!by && filtered.includes(role)) return line.use(i);
        if (!by && concept === 'reason' && !asked) return;
        // "any job", and "la obra de Pinedale", who has two.
        const any = /^(?:any|algun|alguna)$/i.test(line.items[before]?.text ?? '');
        const whose = /^(?:de|del|of|for)$/i.test(line.items[i + 1]?.text ?? '') && line.items[line.next(i, 2)]?.kind === 'value';
        if (!by && !asked && !plural(item.text) && !any && !whose) return;
        note();
        if (any || whose) this.#many = true;
        this.#bareGroup ||= !by;
        if (!by && !asked) this.#listed = { role, at: groups.length };
        add(this.#byRole(role), ...used);
      } else if (item.kind === 'column') {
        const [place] = item.places;
        if (!place || line.is(before, 'how_many')) return;
        // "del plan Anual": the name of the column only introduces the value.
        if (!by && named.some((column) => item.places.some((one) => one.column.ref === column))) return line.use(i);
        if (by || (asked && !isNumeric(place.column))) {
          note();
          add(this.#byColumn(item.places), ...used);
        }
      }
    });
    // "Crew A or Crew B, who…?" asks about those two.
    if (groups.length === 0 && versus && line.has('who')) {
      this.#many = true;
      add(this.#byRole(versus), ...line.find('who'));
    }
    if (groups.length === 0 && line.has('who')) {
      const [at = 0] = line.find('who');
      this.#many = !superlative || plural(line.items[at]?.text ?? '');
      // "who do we sell to" and "¿a quién le vendo?" are about the customer.
      const buyer = /^a /i.test(line.items[at]?.text ?? '') || /\bsell\w*\b.*\bto\b/i.test(this.#question.text);
      // "Who have we paid the most?" is a supplier, and "who has paid us the most?" a customer.
      const text = plain(this.#question.text);
      const paying = /\b(?:we|i|weve|ive)(?: have)? (?:buy|bought|pay|paid|spend|spent)\b/.test(text) || /\bquien(?:es)? les?\b.*\b(?:compr|pag|gast)(?:o|e|amos|ado|imos)\b/.test(text);
      if (paying) {
        this.#paying = true;
        add(this.#byRole('supplier'), at);
      }
      else if (line.has('sell') && buyer) add(this.#byRole('customer'), at);
      else if (line.has('sell') && this.#facts.has('person')) add(this.#byRole('person'), at);
      else if (line.has('sell')) throw new Cannot('missing', this.#roleName('person'));
      else add(this.#byRole(!this.#facts.has('customer') && this.#facts.has('person') ? 'person' : 'customer'), at);
    }
    if (groups.length === 0 && superlative && line.has('when')) {
      line.take('when');
      this.#forks.push({
        question: both('What do you want to find?', '¿Qué quieres encontrar?'),
        options: [
          { label: both('The month', 'El mes'), change: (draft) => ({ ...draft, groups: [this.#byPeriod('month')], sort: this.#direction(), limit: 1 }) },
          { label: both('The day of the week', 'El día de la semana'), change: (draft) => ({ ...draft, groups: [this.#byWeekday()], sort: this.#direction(), limit: 1 }) },
          { label: both('The exact day', 'El día exacto'), change: (draft) => ({ ...draft, groups: [this.#byPeriod('day')], sort: this.#direction(), limit: 1 }) },
        ],
      });
    }
    if (groups.length > 2) throw new Cannot('not_supported', both('cutting it in more than two ways at once', 'dividirlo de más de dos formas a la vez'));
    return groups;
  }

  /** "What sells the most?" is about products, and "what do we spend the most on?" about kinds of expense. */
  #implied(groups: GroupSpec[]): void {
    const line = this.#line;
    const [star] = line.find('best_seller');
    if (star !== undefined) {
      this.#many = plural(line.items[star]?.text.replace(/^m[aá]s /i, '') ?? '');
      groups.push(this.#byRole('product'));
    } else if (line.has('which') && line.has('sell') && !line.has('sales', ...ROWS)) groups.push(this.#byRole('product'));
    else if (line.has('which') && line.has('spend') && !line.has('sales')) groups.push(this.#byRole('category'));
    else if (line.has('which') && line.has('give_back', 'refund')) groups.push(this.#byRole('product'));
  }

  #before(i: number): number {
    let at = i - 1;
    while (at > 0 && (this.#line.items[at]?.kind === 'silent' || this.#line.is(at, 'this') || (this.#line.items[at]?.kind === 'number' && at > i - 3))) at--;
    return at;
  }

  #direction(): Sort {
    return { by: 'value', direction: this.#line.said.has('least') || this.#line.has('least') ? 'asc' : 'desc' };
  }

  /** "The best day" may be a Friday, or the 14th of February. */
  #forkDay(superlative: boolean): void {
    const sort = this.#direction();
    const limit = superlative ? (this.#limit ?? 1) : null;
    this.#line.take('most', 'least', 'busiest', 'which', 'when');
    this.#dayAsked = true;
    this.#forks.push({
      question: both('Which day do you mean?', '¿Qué día quieres decir?'),
      options: [
        { label: both('The day of the week', 'El día de la semana'), change: (draft) => ({ ...draft, groups: [...draft.groups, this.#byWeekday()], sort, limit }) },
        { label: both('The exact day', 'El día exacto'), change: (draft) => ({ ...draft, groups: [...draft.groups, this.#byPeriod('day')], sort, limit }) },
      ],
    });
  }

  #byRole(role: Role): GroupSpec {
    return {
      make: (bases) => {
        const column = this.#facts.nearest(bases, (one) => one.role === role);
        if (column) return { by: 'column', column: column.ref };
        throw this.#facts.has(role) ? new Cannot('not_connected', this.#roleName(role)) : new Cannot('missing', this.#roleName(role));
      },
    };
  }

  #byColumn(places: readonly Place[]): GroupSpec {
    return {
      make: (bases) => {
        const column = this.#facts.nearest(bases, (one) => places.some((place) => place.column.ref === one.ref));
        const name = places[0]?.column.name ?? '';
        if (!column) throw new Cannot('not_connected', both(name, name));
        return column.type === 'date' ? { by: 'period', column: column.ref, period: 'month' } : { by: 'column', column: column.ref };
      },
    };
  }

  #byPeriod(period: Period): GroupSpec {
    return {
      make: (bases, time) => {
        if (!time) throw this.#noDate(bases);
        return { by: 'period', column: time, period };
      },
    };
  }

  #byWeekday(): GroupSpec {
    return {
      make: (_bases, time) => {
        if (!time) throw new Cannot('missing', this.#roleName('date'));
        return { by: 'weekday', column: time };
      },
    };
  }

  // ---- what is measured

  #measure(filters: FilterSpec[], groups: readonly GroupSpec[], superlative: 'most' | 'least' | null): Measure | null {
    const line = this.#line;
    const facts = this.#facts;
    const { sales } = facts;
    const amount = sales?.mainAmount ?? null;
    const counted = line.has('how_many');
    const sum = (ref: ColumnRef): SimpleMeasure => ({ op: 'sum', column: ref });
    const revenue = (): Measure => {
      if (!amount) throw new Cannot('missing', this.#roleName('amount'));
      return sum(amount);
    };
    /** The rows of a table, or how much they add up to. */
    const rowsOf = (table: CatalogTable): Measure => ({ op: 'count', table: table.table });

    // First and last time: "when was the last sale".
    const newest = ['sales', 'orders', 'invoices', 'payments', 'tickets', 'buy', 'sell'] as const;
    if (line.has('first', 'last') && (line.has('when') || (groups.length === 0 && line.find('first', 'last').some((i) => newest.some((one) => line.is(line.next(i, 1), one)))))) {
      line.take('when');
      const op = line.take('first') ? 'min' as const : 'max' as const;
      line.take('last', 'sales', 'sell', 'buy', 'orders', 'tickets', 'overall');
      const table = line.take('payments', 'receive') ? facts.tableWith('payment') : line.take('invoices') ? facts.tableWith('invoice') : line.take('give_back') ? facts.tableWith('return') : line.take('spend') ? facts.tableWith('expense') : sales;
      if (!table?.mainDate) throw new Cannot('missing', this.#roleName('date'));
      return { op, column: table.mainDate };
    }

    const own = this.#ownColumn(superlative, groups);
    if (own) return own;
    if (line.has('expensive', 'cheap')) {
      line.take('expensive', 'cheap', 'sales', 'which');
      const price = facts.columnIn(sales, 'unit_price') ?? facts.catalog.tables.map((table) => facts.columnIn(table, 'unit_price')).find((one) => one !== null);
      if (!price) throw new Cannot('missing', both('prices', 'precios'));
      return groups.length > 0 ? { op: 'average', column: price.ref } : { op: superlative === 'least' ? 'min' : 'max', column: price.ref };
    }
    if (line.has('owe', 'overdue')) return this.#owed(filters, counted);
    if (line.has('late') || (line.has('takes') && line.has('receive'))) {
      const column = facts.catalog.tables.map((table) => facts.columnIn(table, 'days_late')).find((one) => one !== null);
      if (!column) throw new Cannot('missing', this.#roleName('days_late'));
      const invoices = facts.catalog.tables.find((table) => table.columns.includes(column));
      const [asked = -1] = line.find('how_many');
      if (invoices && line.is(line.next(asked), 'invoices', 'orders', 'payments')) {
        // "How many were paid late" are the ones with at least one day.
        filters.push({ role: 'days_late', make: () => ({ op: 'between', column: column.ref, min: '1', max: null, not: false }) });
        const status = facts.columnIn(invoices, 'status')?.values.find((value) => PAID.test(value));
        if (line.has('receive') && status) filters.push(this.#isOneOf('status', [status], false));
        line.take('late', 'receive', 'invoices', 'orders', 'payments', 'how_many');
        return rowsOf(invoices);
      }
      line.take('late', 'takes', 'receive', 'average', 'invoices', 'how_many', 'unit_day', 'each');
      return { op: 'average', column: column.ref };
    }
    if (line.has('due') || line.said.has('due')) {
      line.take('due');
      const invoices = facts.catalog.tables.find((table) => facts.columnIn(table, 'due_date'));
      if (!invoices) throw new Cannot('missing', this.#roleName('due_date'));
      const bare = line.take('invoices');
      line.take('sales', 'how_much');
      if (counted || (bare && !line.said.has('how_much'))) return rowsOf(invoices);
      return invoices.mainAmount ? sum(invoices.mainAmount) : rowsOf(invoices);
    }

    if (line.has('margin', 'profit', 'loses')) {
      line.take('make');
      const margin = line.has('margin');
      if (line.take('loses')) this.#losing = groups.length > 0;
      line.take('margin', 'profit', 'sales', 'sell');
      return this.#profit(margin);
    }
    // "How many sales did I make" counts them.
    if (counted && line.has('make') && line.has(...ROWS, 'sales', 'project', 'customer')) line.take('make');
    if (line.has('make')) {
      line.take('make', 'sales');
      const cost = facts.columnIn(sales, 'cost') !== null;
      if (!cost && !facts.tableWith('expense')) return revenue();
      this.#forkMeasure(both('What you sold, or what was left after costs?', '¿Lo que vendiste, o lo que quedó después de los costos?'), [
        [both('What I sold', 'Lo que vendí'), revenue()], [both('What was left', 'Lo que quedó'), this.#profit(false)],
      ]);
      return revenue();
    }

    if (line.has('give_back', 'refund')) return this.#returns(counted);
    if (line.has('spend') || line.has('cost')) {
      const expenses = facts.tableWith('expense');
      const spend = line.take('spend');
      const cost = line.take('cost');
      // "what did it cost us, what we sold in May"
      if (cost && !spend && facts.columnIn(sales, 'cost')) line.take('sell', 'sales');
      const together = spend && line.has('sales', 'sell');
      const own = facts.columnIn(sales, 'cost');
      // What a customer spends is what we sell.
      if (spend && !cost && !expenses && (line.has('customer', 'who') || line.said.has('customer') || line.said.has('who') || filters.some((filter) => filter.role === 'customer' || filter.role === 'place') || line.items.some((item) => /^(?:gastan|gastaron|spends)$/i.test(item.text)))) {
        const each = line.take('average');
        line.take('orders', 'sales', 'tickets');
        return each && amount ? { op: 'average', column: amount } : revenue();
      }
      const measure: Measure | null = expenses?.mainAmount ? (counted ? rowsOf(expenses) : this.#single(expenses.mainAmount, superlative, groups)) : own ? sum(own.ref) : null;
      if (!measure) throw new Cannot('missing', spend ? both('expenses', 'gastos') : this.#roleName('cost'));
      if (together) {
        line.take('sales', 'sell');
        this.#forkMeasure(both('One at a time. Which one first?', 'De a una. ¿Cuál primero?'), [[both('Sales', 'Ventas'), revenue()], [both('Expenses', 'Gastos'), measure]]);
      }
      return measure;
    }

    // Paying a supplier is spending.
    const expense = facts.tableWith('expense');
    if (line.has('receive', 'buy') && expense?.mainAmount && (filters.some((filter) => filter.role === 'supplier') || this.#paying || line.said.has('supplier') || line.has('supplier'))) {
      line.take('receive', 'buy', 'sales');
      return this.#single(expense.mainAmount, superlative, groups);
    }
    const paid = facts.tableWith('payment');
    if (line.has('receive', 'payments') && !(line.has('payments') && !paid)) {
      const noun = line.take('payments');
      line.take('receive', 'sales');
      if (!paid?.mainAmount) return revenue();
      return counted ? rowsOf(paid) : this.#single(paid.mainAmount, superlative, groups, noun);
    }

    if (line.take('ticket_size')) {
      line.take('orders', 'sales', 'tickets', 'sell', 'buy');
      return amount ? { op: 'average', column: amount } : revenue();
    }
    return this.#sold(filters, groups, superlative, counted, revenue, rowsOf);
  }

  /** "Permits for the kitchen job": without a verb, what only the expenses have is an expense, and what only the payments have is a payment. */
  #elsewhere(measure: Measure | null, filters: readonly FilterSpec[], superlative: 'most' | 'least' | null, groups: readonly GroupSpec[]): Measure | null {
    const { sales } = this.#facts;
    const named = this.#line.said.has('sales') || this.#line.said.has('sell');
    if (filters.length === 0 || !sales || (measure !== null && (named || JSON.stringify(measure) !== JSON.stringify({ op: 'sum', column: sales.mainAmount })))) return measure;
    const reaches = (table: CatalogTable): boolean => filters.every((filter) => {
      try {
        filter.make([table.table]);
        return true;
      } catch (error) {
        if (error instanceof Cannot) return false;
        throw error;
      }
    });
    if (reaches(sales)) return measure;
    const others = [this.#facts.tableWith('expense'), this.#facts.tableWith('payment')].filter((table) => table !== null && table.mainAmount !== null && reaches(table));
    const [other] = others;
    return others.length === 1 && other?.mainAmount ? this.#single(other.mainAmount, superlative, groups) : measure;
  }

  /** "How many did we sell, and how much money was it?" is two questions. */
  #oneAtATime(measure: Measure): void {
    const [base = ''] = basesOf(measure);
    const money = this.#facts.table(base)?.mainAmount;
    if (money) this.#forkMeasure(both('One at a time. Which one first?', 'De a una. ¿Cuál primero?'), [[both('How many', 'Cuántos'), measure], [both('How much money', 'Cuánto dinero'), { op: 'sum', column: money }]]);
  }

  /** "customers by city" counts customers. */
  #countOfNoun(groups: GroupSpec[]): Measure | null {
    if (!this.#listed || groups.length < 2) return null;
    const { role, at } = this.#listed;
    groups.splice(at, 1);
    const own = this.#facts.catalog.tables.find((table) => table.rowIs === role);
    return own && !this.#hasTime() && !this.#line.items.some((item, i) => this.#line.at(i) === undefined && item.kind === 'concept' && item.id in PERIOD_OF) ? { op: 'count', table: own.table } : this.#distinct(role, this.#facts.sales);
  }

  /** Sales, orders, units: what is asked most, and in more ways. */
  #sold(filters: readonly FilterSpec[], groups: readonly GroupSpec[], superlative: 'most' | 'least' | null, counted: boolean, revenue: () => Measure, rowsOf: (table: CatalogTable) => Measure): Measure | null {
    const line = this.#line;
    const facts = this.#facts;
    const { sales } = facts;
    const quantity = facts.columnIn(sales, 'quantity');
    const units = (): Measure => (sales ? this.#unitsOf(sales) : revenue());
    const averaged = line.has('average');
    const average = (ref: ColumnRef): Measure => {
      line.take('average');
      return { op: 'average', column: ref };
    };
    const buying = line.take('buy');

    // "how many customers", "how many products did I sell"
    const [asked = -1] = line.find('how_many');
    const nounAt = asked < 0 ? -1 : line.next(asked);
    const noun = line.at(nounAt);
    const role = noun?.kind === 'concept' ? ROLE_OF[noun.id] : undefined;
    if (noun?.kind === 'column') {
      const [place] = noun.places;
      if (place && !isNumeric(place.column)) {
        line.use(asked, nounAt);
        return { op: 'count_distinct', column: place.column.ref };
      }
    }
    if (role && noun) {
      line.use(asked, nounAt);
      const sold = line.take('sell');
      if (role === 'product' && sold) {
        if (quantity) this.#forkMeasure(both('Different products, or units?', '¿Productos distintos, o unidades?'), [[both('Units sold', 'Unidades vendidas'), units()], [both('Different products', 'Productos distintos'), this.#distinct(role, sales)]]);
        return units();
      }
      const own = facts.tableWith('customer', 'project', 'product');
      const describes = own && facts.columnIn(own, role) && own.rowIs === role ? own : null;
      if (describes && !sold && !buying && filters.length === 0 && groups.length === 0 && !this.#line.said.has('unit_month')) return this.#hasTime() ? this.#distinct(role, sales) : rowsOf(describes);
      if (describes && !sold && !buying && (groups.length > 0 || filters.length > 0) && !this.#hasTime()) return rowsOf(describes);
      return this.#distinct(role, sales);
    }

    for (const concept of ROWS) {
      if (!line.has(concept)) continue;
      const table = concept === 'invoices' ? facts.tableWith('invoice') : concept === 'orders' ? (facts.tableWith('order') ?? null) : sales;
      if (!table) throw new Cannot('missing', this.#wordFor(concept));
      const single = this.#superlativeOn(concept);
      line.take(concept);
      const money = line.take('sales') || line.take('how_much');
      line.take('sell');
      if (averaged && table.mainAmount) return average(table.mainAmount);
      if (counted || buying) return rowsOf(table);
      if (single && table.mainAmount && groups.length === 0) return this.#single(table.mainAmount, superlative, groups);
      if (money && table.mainAmount) return { op: 'sum', column: table.mainAmount };
      if (superlative || line.said.has('list') || line.has('list') || !table.mainAmount) return rowsOf(table);
      const name = this.#wordFor(concept);
      const many = concept === 'invoices' ? 'Cuántas' : 'Cuántos';
      this.#forkMeasure(both('How many, or how much money?', `¿${many}, o cuánto dinero?`), [
        [both(`How many ${name.en}`, `${many} ${name.es}`), rowsOf(table)], [both('How much money', 'Cuánto dinero'), { op: 'sum', column: table.mainAmount }],
      ]);
      return rowsOf(table);
    }

    if (line.has('units') && !counted) {
      line.take('units', 'sell', 'sales');
      if (!quantity) throw new Cannot('missing', this.#roleName('quantity'));
      return averaged ? average(quantity.ref) : units();
    }
    // Without the noun, what sells the most can only be a product.
    const groupNamed = ROLES.some((concept) => line.said.has(concept)) || line.said.has('weekday') || this.#daysApart || (Object.keys(PERIOD_OF) as Concept[]).some((concept) => line.said.has(concept));
    const sell = line.has('sell') || line.take('best_seller');
    const said = line.has('sales');
    const single = said && this.#superlativeOn('sales');
    if (counted) {
      line.take('how_many', 'units');
      line.take('sell');
      const row = line.take('sales');
      if (row && sales) return rowsOf(sales);
      return filters.some((filter) => filter.role === 'product') || sell ? units() : sales ? rowsOf(sales) : null;
    }
    if (line.has('busiest') && sales) {
      line.take('sales', 'sell');
      return rowsOf(sales);
    }
    if (sell || said || buying) {
      const money = said || line.has('how_much');
      line.take('sell', 'sales', 'how_much');
      if (averaged && sales?.mainAmount) return this.#averageOf(sales, average, filters);
      if (single && groups.length === 0 && sales?.mainAmount) return this.#single(sales.mainAmount, superlative, groups);
      // What sells the most in money is not always what sells the most in units.
      if (superlative && sell && !money && quantity && groups.length > 0 && (line.said.has('product') || !groupNamed)) {
        this.#forkMeasure(both('The most in money, or in units?', superlative === 'most' ? '¿Lo que más en dinero, o en unidades?' : '¿Lo que menos en dinero, o en unidades?'), [[both('In money', 'En dinero'), revenue()], [both('In units', 'En unidades'), units()]]);
      }
      return revenue();
    }
    if (averaged && sales?.mainAmount) return this.#averageOf(sales, average, filters);
    // "best customers", "top 5 products": without another word, the best is who brings more money.
    if (superlative && (groups.length > 0 || this.#dayAsked)) return revenue();
    if (line.has('how_much', 'how_was', 'trend', 'fell', 'rose') || line.said.has('how_much')) return line.has('how_much') && !this.#question.previous ? this.#howMuch(revenue(), units(), filters) : revenue();
    return null;
  }

  /** "how much latte": money, or cups. */
  #howMuch(money: Measure, units: Measure, filters: readonly FilterSpec[]): Measure {
    if (filters.some((filter) => filter.role === 'product')) {
      this.#forkMeasure(both('How much money, or how many units?', '¿Cuánto dinero, o cuántas unidades?'), [[both('Money', 'Dinero'), money], [both('Units', 'Unidades'), units]]);
    }
    return money;
  }

  /** "average sales per day" divides by the days with sales. "average sale" is the average of a row. */
  #averageOf(sales: CatalogTable, average: (ref: ColumnRef) => Measure, filters: readonly FilterSpec[]): Measure {
    const line = this.#line;
    // "A normal Sunday" is what a Sunday sells, and not what each sale of a Sunday is.
    const daily = filters.some((filter) => filter.role === 'date') || line.said.has('unit_day') || line.said.has('daily') || line.has('unit_day', 'daily');
    const other = (['unit_week', 'unit_month', 'unit_quarter', 'unit_year', 'weekly', 'monthly'] as const).some((unit) => line.said.has(unit) || line.has(unit));
    if (other && !this.#hasTime()) throw new Cannot('not_supported', both('an average of weeks or months. I can show each one', 'un promedio de semanas o meses. Puedo mostrar cada uno'));
    if (sales.mainDate && sales.mainAmount) {
      const perDay: Measure = { op: 'ratio', top: { op: 'sum', column: sales.mainAmount }, bottom: { op: 'count_distinct', column: sales.mainDate } };
      if (daily || line.said.has('weekday')) {
        line.take('average', 'daily', 'unit_day');
        this.#dropGroups = !line.said.has('weekday') && !this.#daysApart && (line.said.has('unit_day') || line.said.has('daily'));
        return perDay;
      }
      // "average sale" is one, and "average sales" may be those of a day.
      if (line.items.some((item) => /^(?:sales|ventas)$/i.test(item.text))) {
        this.#forkMeasure(both('The average of what?', '¿El promedio de qué?'), [[both('Of each sale', 'De cada venta'), average(sales.mainAmount)], [both('Of each day', 'De cada día'), perDay]]);
      }
    }
    return average(sales.mainAmount ?? '');
  }
  #dropGroups = false;

  /** Whether "biggest" goes with this word, as in "the biggest sale". */
  #superlativeOn(concept: Concept): boolean {
    const line = this.#line;
    return line.find(concept).some((i) => (line.is(i - 1, 'most', 'least', 'biggest_one') || line.is(line.next(i, 1), 'most', 'least')) && !plural(line.items[i]?.text ?? ''));
  }

  /** The biggest or the smallest one, or the sum. */
  #single(ref: ColumnRef, superlative: 'most' | 'least' | null, groups: readonly GroupSpec[], noun = true): Measure {
    const line = this.#line;
    if (line.take('average')) return { op: 'average', column: ref };
    if (superlative && groups.length === 0 && noun) {
      line.take('most', 'least', 'biggest_one');
      return { op: superlative === 'most' ? 'max' : 'min', column: ref };
    }
    return { op: 'sum', column: ref };
  }

  #unitsOf(sales: CatalogTable): Measure {
    const quantity = this.#facts.columnIn(sales, 'quantity');
    return quantity ? { op: 'sum', column: quantity.ref } : { op: 'count', table: sales.table };
  }

  #distinct(role: Role, table: CatalogTable | null): Measure {
    const column = this.#facts.columnIn(table, role) ?? this.#facts.nearest(table ? [table.table] : [], (one) => one.role === role);
    if (!column) throw new Cannot('missing', this.#roleName(role));
    return { op: 'count_distinct', column: column.ref };
  }

  #profit(margin: boolean): Measure {
    const { sales } = this.#facts;
    const cost = this.#facts.columnIn(sales, 'cost');
    const expenses = this.#facts.tableWith('expense');
    const right = cost?.ref ?? expenses?.mainAmount;
    if (!sales?.mainAmount || !right) throw new Cannot('missing', this.#roleName('cost'));
    const top = { op: 'difference', left: { op: 'sum', column: sales.mainAmount }, right: { op: 'sum', column: right } } as const;
    return margin ? { op: 'ratio', top, bottom: { op: 'sum', column: sales.mainAmount } } : top;
  }

  /** A column with numbers called by its name: "average duration", "tips by stylist", "how much stock". */
  #ownColumn(superlative: 'most' | 'least' | null, groups: readonly GroupSpec[]): Measure | null {
    const line = this.#line;
    const index = line.items.findIndex((item, i) => line.at(i) && item.kind === 'column' && item.places.some((place) => isNumeric(place.column)));
    const item = line.items[index];
    if (item?.kind !== 'column') return null;
    const column = item.places.find((place) => isNumeric(place.column))?.column;
    if (!column) return null;
    line.use(index);
    line.take('how_many', 'how_much', 'units');
    if (column.role === 'days_late') {
      line.take('receive', 'invoices', 'unit_day', 'average');
      return { op: 'average', column: column.ref };
    }
    if (line.take('average') || column.type === 'percent') return { op: 'average', column: column.ref };
    return this.#single(column.ref, superlative, groups);
  }

  /** What is still to be collected: invoices less payments, or the invoices that are not paid. */
  #owed(filters: FilterSpec[], counted: boolean): Measure {
    const line = this.#line;
    const facts = this.#facts;
    const invoices = facts.tableWith('invoice') ?? facts.sales;
    const payments = facts.tableWith('payment');
    if (!invoices?.mainAmount) throw new Cannot('missing', this.#roleName('amount'));
    const status = facts.columnIn(invoices, 'status');
    const paidWord = status?.values.find((value) => PAID.test(value));
    const lateWord = status?.values.find((value) => LATE.test(value));
    if (line.said.has('compared') && line.has('receive')) throw new Cannot('not_supported', both('paid and unpaid side by side. I can show the invoices by status', 'pagado y sin pagar lado a lado. Puedo mostrar las facturas por estado'));
    const overdue = line.has('overdue');
    const noun = line.has('invoices', 'orders');
    line.take('owe', 'overdue', 'receive', 'sales', 'invoices', 'orders');
    if (overdue) {
      if (!lateWord) throw new Cannot('missing', this.#roleName('status'));
      filters.push(this.#isOneOf('status', [lateWord], false));
    }
    const listed = line.has('list', 'which');
    const rows = counted || (noun && !line.has('how_much') && !line.said.has('how_much'));
    if (rows || !payments?.mainAmount || facts.distance(payments.table, invoices.table) === null) {
      if (!overdue) {
        if (!paidWord) throw new Cannot('missing', both('what is paid and what is not', 'qué está pagado y qué no'));
        filters.push(this.#isOneOf('status', [paidWord], true));
      }
      if (listed) line.take('list', 'which');
      return rows ? { op: 'count', table: invoices.table } : { op: 'sum', column: invoices.mainAmount };
    }
    return { op: 'difference', left: { op: 'sum', column: invoices.mainAmount }, right: { op: 'sum', column: payments.mainAmount } };
  }

  #returns(counted: boolean): Measure {
    const line = this.#line;
    const returns = this.#facts.tableWith('return');
    const { sales } = this.#facts;
    if (!returns) throw new Cannot('missing', both('returns', 'devoluciones'));
    const [refund, share, money] = [line.has('refund'), line.take('share'), line.has('how_much', 'sales')];
    line.take('give_back', 'refund', 'how_much', 'sales', 'orders', 'sell');
    if (share && sales) return { op: 'ratio', top: { op: 'count', table: returns.table }, bottom: { op: 'count', table: sales.table } };
    if ((refund || money) && !counted && returns.mainAmount) return { op: 'sum', column: returns.mainAmount };
    return { op: 'count', table: returns.table };
  }

  #forkMeasure(question: Both, options: readonly (readonly [Both, Measure])[]): void {
    this.#forks.push({ question, options: options.map(([label, measure]) => ({ label, change: (draft: Draft) => ({ ...draft, measure }) })) });
  }

  #movement(draft: Draft, movement: 'fell' | 'rose' | null): Draft {
    const line = this.#line;
    const changed = line.take('fell', 'rose', 'change');
    if (!changed) return draft;
    line.take('most', 'least');
    const compare = draft.compare ?? 'previous_period';
    const sort: Sort = draft.groups.length === 0 ? null : { by: 'change', direction: movement === 'fell' ? 'asc' : 'desc' };
    const limit = draft.groups.length === 0 ? null : (this.#limit ?? (this.#many ? 5 : 1));
    const next: Draft = { ...draft, compare, sort, limit };
    if (draft.time) return next;
    const options = (['week', 'month', 'year'] as const).map((unit) => ({
      label: { week: both('This week against the last one', 'Esta semana contra la pasada'), month: both('This month against the last one', 'Este mes contra el pasado'), year: both('This year against the last one', 'Este año contra el pasado') }[unit],
      change: (one: Draft): Draft => ({ ...one, time: { kind: 'relative', unit, from: 0, to: 0 } }),
    }));
    this.#forks.push({ question: both('Compared with when?', '¿Comparado con cuándo?'), options });
    return next;
  }

  // ---- closing

  #hasTime(): boolean {
    return this.#timeRead;
  }
  get #timeRead(): boolean {
    return (['today', 'yesterday', 'last', 'this', 'next', 'since', 'until', 'after', 'between', 'so_far', 'ago', 'hace'] as const).some((one) => this.#line.said.has(one))
      || this.#line.items.some((item, i) => this.#line.at(i) === undefined && (item.kind === 'month' || item.kind === 'iso' || item.kind === 'slashed' || item.kind === 'quarter'));
  }

  #leftovers(draft: Draft): void {
    const rest = this.#line.rest();
    const [first] = rest;
    if (!first) return;
    const word = rest.find((item) => item.kind === 'word') ?? first;
    const about = both(word.text, word.text);
    if (word.kind === 'word') throw new Cannot('unknown_word', about);
    if (word.kind === 'concept') {
      if (word.id === 'not' || word.id === 'except' || word.id === 'empty_words') throw new Cannot('not_supported', both('what is not there. I can only show what is', 'lo que no está. Solo puedo mostrar lo que sí está'));
      if (word.id === 'share') {
        const cannot = new Cannot('not_supported', both('a percentage of the total. I can show every part', 'un porcentaje del total. Puedo mostrar cada parte'));
        const [part, ...others] = draft.filters;
        const amount = this.#facts.sales?.mainAmount;
        if (!part && draft.groups.length > 0 && rest.length === 1 && (draft.measure || amount)) cannot.instead = { label: both('The amount of each part', 'El monto de cada parte'), draft: { ...draft, measure: draft.measure ?? { op: 'sum', column: amount ?? '' } } };
        if (part && draft.groups.length === 0 && rest.length === 1) {
          const name = this.#roleName(part.role);
          cannot.instead = { label: both(`Every part, by ${name.en}`, `Cada parte, por ${name.es}`), draft: { ...draft, measure: draft.measure ?? (this.#facts.sales?.mainAmount ? { op: 'sum', column: this.#facts.sales.mainAmount } : null), filters: others, groups: [this.#byRole(part.role)] } };
        }
        throw cannot;
      }
      const role = ROLE_OF[word.id];
      if (role && !this.#facts.has(role)) throw new Cannot('missing', this.#roleName(role));
    }
    throw new Cannot('not_supported', this.#unread(word.text));
  }
  #unread(text: string): Both {
    return both(`I did not understand “${text}”`, `no entendí «${text}»`);
  }

  /** "and in March?", "only Ana's", "by week": the question before, with this changed. */
  #follow(draft: Draft): Draft {
    const { previous } = this.#question;
    const line = this.#line;
    const something = draft.time !== null || draft.filters.length > 0 || draft.groups.length > 0 || draft.compare !== null || this.#forks.length > 0;
    if (!previous || (draft.measure !== null && !line.said.has('also'))) {
      if (draft.measure) return draft;
      if (!something) throw new Cannot('not_a_question');
      const { sales } = this.#facts;
      if (!sales?.mainAmount) throw new Cannot('missing', this.#roleName('amount'));
      const money: Measure = { op: 'sum', column: sales.mainAmount };
      // "Compare October and November" is about the sales, and the answer says so.
      if (((draft.compare && draft.time && !draft.filters.some((filter) => filter.role === 'product')) || (line.said.has('payment_method') && draft.groups.length === 1)) && this.#forks.length === 0) return { ...draft, measure: money };
      this.#forks.unshift({
        question: both('What do you want to know?', '¿Qué quieres saber?'),
        options: [
          { label: both('How much was sold', 'Cuánto se vendió'), change: (one) => ({ ...one, measure: money }) },
          { label: sales.columns.some((column) => column.role === 'quantity') ? both('How many units', 'Cuántas unidades') : both('How many of them', 'Cuántas hay'), change: (one) => ({ ...one, measure: this.#unitsOf(sales) }) },
        ],
      });
      return { ...draft, measure: money };
    }
    // "and the month before that?" moves the time, it does not compare.
    const before = !draft.time && draft.compare === 'previous_period' && previous.time ? previousRange(previous.time.range, this.#today) : null;
    if (!something && !draft.measure) throw new Cannot('not_a_question');
    const measure = draft.measure ?? previous.measure;
    const same = (filter: Filter): Role | null => this.#facts.column(filter.column)?.role ?? null;
    const replaced = new Set(draft.filters.map((filter) => filter.role));
    const kept = previous.filters.filter((filter) => !replaced.has(same(filter) ?? 'note'));
    const regrouped = draft.groups.length > 0;
    return {
      measure,
      filters: [...kept.map((filter): FilterSpec => ({ role: same(filter) ?? 'note', make: (bases) => this.#reach(filter, bases) })), ...draft.filters],
      time: draft.time ?? before ?? previous.time?.range ?? null,
      timeRole: draft.timeRole,
      groups: regrouped ? draft.groups : previous.groupBy.map((group) => ({ make: (bases) => this.#reach(group, bases) })),
      compare: before ? previous.compare : (draft.compare ?? previous.compare),
      sort: regrouped ? draft.sort : previous.sort,
      limit: regrouped ? draft.limit : (this.#limit ?? previous.limit),
      shown: draft.shown ?? previous.shown,
    };
  }

  /** Something of the question before, if the new one can still use it. */
  #reach<T extends { readonly column: ColumnRef }>(piece: T, bases: readonly TableId[]): T {
    if (bases.every((base) => this.#facts.distance(base, tableOf(piece.column)) !== null)) return piece;
    const role = this.#facts.column(piece.column)?.role;
    const other = role ? this.#facts.nearest(bases, (one) => one.role === role) : null;
    if (!other) throw new Cannot('not_connected', role ? this.#roleName(role) : both('', ''));
    return { ...piece, column: other.ref };
  }

  #build(draft: Draft): Plan {
    if (!draft.measure) throw new Cannot('not_a_question');
    const bases = basesOf(draft.measure);
    const together = this.#dateFor(bases, draft.timeRole);
    const apart = together || draft.timeRole !== 'main' ? null : this.#ownDates(bases);
    const dates = together ?? apart?.first ?? null;
    const second = apart ? { second: apart.second.ref } : {};
    if (draft.time && !dates) throw this.#noDate(bases);
    if (draft.time && dates) this.#inside(draft.time, dates);
    const groups = this.#dropGroups ? draft.groups.slice(1) : draft.groups;
    const groupBy = groups.map((group) => {
      const made = group.make(bases, dates?.ref ?? null);
      if (made.by === 'weekday' && apart) throw this.#noDate(bases);
      return made.by === 'period' && made.column === dates?.ref ? { ...made, ...second } : made;
    });
    const twice = groupBy.length === 2 && JSON.stringify(groupBy[0]) === JSON.stringify(groupBy[1]);
    const none = groupBy.length === 0;
    const parsed = Plan.safeParse({
      version: 1,
      measure: draft.measure,
      filters: draft.filters.map((filter) => filter.make(bases)),
      time: draft.time && dates ? { column: dates.ref, ...second, range: draft.time } : null,
      groupBy: twice ? groupBy.slice(0, 1) : groupBy,
      compare: draft.time ? draft.compare : null,
      sort: none ? null : draft.sort,
      limit: none ? null : draft.limit,
      shown: groupBy.length === 1 && !(draft.time && draft.compare) ? draft.shown : null,
    });
    if (!parsed.success) throw new Cannot('not_supported', both('all of that at once', 'todo eso a la vez'));
    return parsed.data;
  }

  /** The date that a question about these tables talks about. */
  #dateFor(bases: readonly TableId[], role: Draft['timeRole']): CatalogColumn | null {
    if (role === 'due_date') return this.#facts.nearest(bases, (one) => one.role === 'due_date');
    const [first] = bases;
    const own = first ? this.#facts.table(first)?.mainDate : null;
    if (own && bases.every((base) => this.#facts.distance(base, tableOf(own)) !== null)) return this.#facts.column(own);
    return this.#facts.nearest(bases, (one, table) => one.ref === table.mainDate && table.rowIs !== 'project' && table.rowIs !== 'customer');
  }

  /** What came in and what went out have each one its own date, and a month has both. */
  #ownDates(bases: readonly TableId[]): { first: CatalogColumn; second: CatalogColumn } | null {
    const [first, second, more] = bases.map((base) => this.#facts.table(base)?.mainDate).map((ref) => (ref ? this.#facts.column(ref) : null));
    return first && second && more === undefined ? { first, second } : null;
  }

  #noDate(bases: readonly TableId[]): Cannot {
    if (!bases.some((base) => this.#facts.table(base)?.mainDate)) return new Cannot('missing', this.#roleName('date'));
    return new Cannot('not_supported', both('these two things in the same period, because each one has its own date', 'estas dos cosas en un mismo periodo, porque cada una tiene su propia fecha'));
  }

  #inside(time: TimeRange, column: CatalogColumn): void {
    const days = daysOf(time, this.#today);
    const [first, last] = [isoDay(column.first), isoDay(column.last)];
    if (first === null || last === null) return;
    if (days.to >= first && days.from <= Math.max(last, this.#today)) return;
    throw new Cannot('out_of_range', both(`from ${sayDay(first, 'en')} to ${sayDay(last, 'en')}`, `del ${sayDay(first, 'es')} al ${sayDay(last, 'es')}`));
  }

  #leastIsMinus(): boolean {
    return this.#line.has('except');
  }

  #roleName(role: Role): Both {
    return ROLE_NAMES[role] ?? both(role, role);
  }

  #wordFor(concept: 'orders' | 'invoices' | 'payments' | 'tickets'): Both {
    return { orders: both('orders', 'pedidos'), invoices: both('invoices', 'facturas'), payments: both('payments', 'pagos'), tickets: both('sales', 'ventas') }[concept];
  }

  #capital(text: Both): Both {
    const up = (one: string): string => one.charAt(0).toUpperCase() + one.slice(1);
    return both(up(text.en), up(text.es));
  }
}

/** A plain decimal moved by one unit of a scale, or with its point moved. */
function move(text: string, step: bigint, scale: number, shift = 0): string {
  const [whole = '0', rest = ''] = text.split('.');
  const digits = Math.max(scale, rest.length);
  const units = BigInt(whole + rest.padEnd(digits, '0')) + (step === 0n ? 0n : step * 10n ** BigInt(digits - scale));
  const places = digits - shift;
  const negative = units < 0n;
  const body = (negative ? -units : units).toString().padStart(places + 1, '0');
  const decimals = places > 0 ? body.slice(-places).replace(/0+$/, '') : '';
  return `${negative ? '-' : ''}${places > 0 ? body.slice(0, -places) : body}${decimals ? `.${decimals}` : ''}`;
}
