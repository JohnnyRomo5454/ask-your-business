import type { Answer, AnswerBlock, Block, Catalog, Group, Language, LeftOut, Plan, Result, Unit, Value } from '@ayb/contracts';
import { compare, divide, parseIso, subtract, ZERO, type Fraction } from '@ayb/exact';
import { chartOf, inOrder } from './chart.ts';
import { sayDay, saySpan, show } from './format.ts';
import { addsUp, rowsTable, sayFilters, sayNothing, sayShare, sayTotal, sayWhole, sayWinner, topicOf, type Topic } from './topic.ts';
import { capital, Lookup, ROWS, sayKey, sayWhen } from './words.ts';

const PERCENT: Unit = { kind: 'percent', currency: null, scale: 3 };
const size = (value: Fraction): Fraction => (value.n < 0n ? { n: -value.n, d: value.d } : value);
const isZero = (value: Fraction | null | undefined): boolean => !value || value.n === 0n;
const isOne = (value: Fraction | null): boolean => value?.n === 1n && value.d === 1n;

interface Setting {
  /** What was asked. */
  readonly plan: Plan;
  /** What was run: the same, with company for the winner. */
  readonly result: Result;
  readonly topic: Topic;
  readonly lookup: Lookup;
  readonly language: Language;
}

/** Writes the answer of a result. Every number comes from the result, and the words are always the same for the same numbers. */
export function composeAnswer({ plan, result, catalog, language }: { plan: Plan; result: Result; catalog: Catalog; language: Language }): Answer {
  const lookup = new Lookup(catalog);
  const setting: Setting = { plan, result, topic: topicOf(plan.measure, lookup), lookup, language };
  return { language, blocks: result.blocks.map((block) => blockOf(block, setting)), notes: notesOf(setting) };
}

/** Every part as a percentage of all of them. Null when one takes away from the rest: then a percentage says nothing. */
function inShares(block: Block): Block | null {
  const total = block.total.value;
  if (!total || total.n <= 0n || block.groups.some((one) => (one.now.value?.n ?? 0n) < 0n)) return null;
  const share = (value: Value): Value => ({ ...value, value: value.value && divide(value.value, total) });
  return { ...block, unit: PERCENT, before: null, total: share(block.total), groups: block.groups.map((group) => ({ ...group, now: share(group.now), before: null })) };
}

/** "Avocado toast is 30.1% of what you sold: $14,430.50." */
function shared(block: Block, shares: Block, setting: Setting): AnswerBlock {
  const { plan, lookup, language } = setting;
  const en = language === 'en';
  const { winners } = ranking(shares, setting);
  const [winner, runnerUp] = [winners[0], second(shares, setting, winners[0], plan.sort?.direction === 'asc')];
  const chart = chartOf(setting.result.plan, shares, lookup, language, new Set(plan.limit !== null || plan.sort ? winners : []));
  const role = lookup.role(plan.groupBy[0]?.column ?? '');
  const name = (one: Group): string => {
    const key = one.keys[0] ?? { kind: 'empty' as const };
    const said = sayKey(key, role, language);
    if (en) return said;
    return key.kind === 'weekday' ? `el ${said}` : role === 'hour' && key.kind === 'number' ? `lo de la${key.text === '1' ? '' : 's'} ${said}` : said;
  };
  const percent = (one: Group): string => show(one.now.value, PERCENT, language);
  const amount = block.groups.find((one) => one.keys === winner?.keys)?.now.value ?? null;
  const whole = `${sayWhole(plan.measure, lookup, language)}${scopeOf(setting)}`;
  return {
    sentence: !winner ? '' : tidy(en ? `${capital(name(winner))} is ${percent(winner)} of ${whole}: ${show(amount, block.unit, language)}.` : `${capital(name(winner))} es el ${percent(winner)} de ${whole}: ${show(amount, block.unit, language)}.`),
    detail: runnerUp && (en ? `Next, ${name(runnerUp)}: ${percent(runnerUp)}.` : `Después, ${name(runnerUp)}: ${percent(runnerUp)}.`),
    headline: null, chart, rows: block.total.rows,
  };
}

function blockOf(block: Block, setting: Setting): AnswerBlock {
  const { plan, lookup, language } = setting;
  const shares = plan.shown === 'share' ? inShares(block) : null;
  if (shares) return shared(block, shares, setting);
  const { winners, last } = ranking(block, setting);
  // What cannot be compared is not drawn next to it either.
  const drawn = plan.groupBy.length === 0 && startsLate(setting) !== null ? { ...block, before: null } : block;
  const chart = chartOf(setting.result.plan, drawn, lookup, language, new Set(plan.limit !== null || plan.sort ? winners : []));
  const say = plan.groupBy.length === 0 ? single(block, setting) : plan.groupBy.length === 1 ? grouped(block, setting, winners, last) : crossed(block, setting);
  const headline = plan.groupBy.length === 0 || plan.limit === 1 ? show((plan.limit === 1 ? winners[0]?.now.value : block.total.value) ?? null, block.unit, language) : null;
  return { ...say, headline: headline === '—' ? null : headline, chart, rows: block.total.rows };
}

/** " of Latte in March 2026", and "up to the 13th" when the month is not over. */
function scopeOf({ plan, result, lookup, language, topic }: Setting, without = -1): string {
  const filters = sayFilters(plan.filters.filter((_, index) => index !== without), lookup, language, topic);
  const when = `${due(plan, lookup, language)}${sayWhen(plan.time?.range ?? null, result.span, language)}`;
  if (!when || !result.soFar) return `${filters}${when}`;
  const until = sayDay(parseIso(result.soFar.to) ?? 0, language, false);
  return `${filters}${when}, ${language === 'en' ? `up to ${until},` : `hasta el ${until},`}`;
}

/** "Due in December" is not "in December": the sentence says which of the two dates was read. */
function due(plan: Plan, lookup: Lookup, language: Language): string {
  if (!plan.time || lookup.role(plan.time.column) !== 'due_date') return '';
  return language === 'en' ? ' due' : ' con vencimiento';
}

/** A sentence cannot end in ",." when the period is not over. */
const tidy = (text: string): string => text.replace(/,([.:])/g, '$1').replace(/,,/g, ',').replace(/\s{2,}/g, ' ');

function single(block: Block, setting: Setting): Pick<AnswerBlock, 'sentence' | 'detail'> {
  const { plan, topic, lookup, language } = setting;
  const { value } = block.total;
  const scope = scopeOf(setting);
  const empty = block.total.rows.length === 0;
  // There are rows, and still nothing to divide by.
  if (!empty && value === null) return { sentence: tidy(language === 'en' ? `There is not enough to calculate that${scope}.` : `No alcanza para calcular eso${scope}.`), detail: null };
  if (empty || value === null || (topic === 'owed' && value.n === 0n)) return { sentence: tidy(sayNothing(topic, plan, scope, lookup, language)), detail: block.before && !isZero(block.before.value) ? against(block.before.value, value, block.unit, setting) : null };
  const debtor = topic === 'owed' ? plan.filters.findIndex((filter) => filter.op === 'equals' && !filter.not && lookup.role(filter.column) === 'customer') : -1;
  const who = plan.filters[debtor];
  if (who?.op === 'equals') {
    const amount = show(value, block.unit, language);
    return { sentence: tidy(language === 'en' ? `${String(who.value)} owes you ${amount}${scopeOf(setting, debtor)}.` : `${String(who.value)} te debe ${amount}${scopeOf(setting, debtor)}.`), detail: parts(block, setting) };
  }
  const negative = value.n < 0n;
  const shown = show(topic === 'profit' && negative ? size(value) : value, block.unit, language);
  if (topic === 'share') return { sentence: tidy(sayShare(plan, shown, scopeOf({ ...setting, plan: { ...plan, filters: [] } }), lookup, language)), detail: block.before ? against(block.before.value, value, block.unit, setting) : parts(block, setting) };
  const sentence = tidy(sayTotal(plan, topic, shown, isOne(value), scope, lookup, language, negative));
  return { sentence, detail: block.before ? against(block.before.value, value, block.unit, setting) : parts(block, setting) };
}

/** What a difference or a ratio is made of: "$20,000 invoiced and $5,000 received". */
function parts(block: Block, { topic, plan, lookup, language }: Setting): string | null {
  const [first, second] = block.total.parts;
  const { measure } = plan;
  if (measure.op === 'share' && first && second) {
    const column = measure.of.op === 'sum' ? lookup.column(measure.of.column) : null;
    const unit: Unit = column?.type === 'money' ? { kind: 'money', currency: block.currency, scale: column.scale } : { kind: 'number', currency: null, scale: column?.scale ?? 0 };
    return `${show(first.value, unit, language)} ${language === 'en' ? 'out of' : 'de'} ${show(second.value, unit, language)}.`;
  }
  if (!first || !second || (topic !== 'profit' && topic !== 'owed' && topic !== 'return_rate')) return null;
  const unitOf = (table: string): string => ROWS[lookup.rowIs(table)].many[language];
  if (topic === 'return_rate') {
    if (measure.op !== 'ratio' || measure.top.op !== 'count' || measure.bottom.op !== 'count') return null;
    const count: Unit = { kind: 'count', currency: null, scale: 0 };
    return language === 'en' ? `${show(first.value, count, language)} ${unitOf(measure.top.table)} out of ${show(second.value, count, language)} ${unitOf(measure.bottom.table)}.` : `${show(first.value, count, language)} ${unitOf(measure.top.table)} de ${show(second.value, count, language)} ${unitOf(measure.bottom.table)}.`;
  }
  const [a, b] = [show(first.value, block.unit, language), show(second.value, block.unit, language)];
  if (topic === 'owed') return language === 'en' ? `${a} invoiced, ${b} already paid.` : `${a} facturados, ${b} ya pagados.`;
  return language === 'en' ? `${a} came in, ${b} went out.` : `Entraron ${a}, salieron ${b}.`;
}

/** "the month before", or "the same days of the month before" when this one is not over. */
function beforeName({ plan, result, language }: Setting): string {
  const en = language === 'en';
  const range = plan.time?.range;
  const partial = result.soFar !== null;
  if (plan.compare === 'year_before') return partial ? (en ? 'the same days a year before' : 'los mismos días del año anterior') : en ? 'the same period a year before' : 'el mismo periodo del año anterior';
  const span = result.span ? { from: parseIso(result.span.from) ?? 0, to: parseIso(result.span.to) ?? 0 } : { from: 0, to: 0 };
  const days = span.to - span.from + 1;
  const unit = range?.kind === 'relative' && range.from === range.to ? range.unit : range?.kind === 'absolute' && result.span?.from.endsWith('-01') && days >= 28 && days <= 31 ? 'month' : days === 1 ? 'day' : null;
  const names = { day: ['the day before', 'el día anterior'], week: ['the week before', 'la semana anterior'], month: ['the month before', 'el mes anterior'], quarter: ['the quarter before', 'el trimestre anterior'], year: ['the year before', 'el año anterior'] };
  const name = unit ? (names[unit][en ? 0 : 1] ?? '') : en ? 'the same time just before' : 'el mismo tiempo justo antes';
  if (!partial || !unit) return name;
  return en ? `the same days of ${name}` : `los mismos días ${name.startsWith('el ') ? `del ${name.slice(3)}` : `de ${name}`}`;
}

/** The first day of the file, when it comes after the start of the time to compare with. A few closed days are not missing data. */
function startsLate({ plan, result, lookup }: Setting): number | null {
  const first = plan.time ? parseIso(lookup.column(plan.time.column)?.first ?? '') : null;
  const from = result.spanBefore ? parseIso(result.spanBefore.from) : null;
  const to = result.spanBefore ? parseIso(result.spanBefore.to) : null;
  return first !== null && from !== null && to !== null && first > from + Math.min(6, Math.floor((to - from) / 4)) ? first : null;
}

/** "That is 13.8% less than the week before: $943.50." */
function against(before: Fraction | null, now: Fraction | null, unit: Unit, setting: Setting): string {
  const { language, topic } = setting;
  const en = language === 'en';
  const name = beforeName(setting);
  const start = startsLate(setting);
  // Two weeks of last year against a whole one would be "2,000% more", and that is not growth.
  if (start !== null) return en ? `Your file starts on ${sayDay(start, language)}, so there is not enough to compare with ${name}.` : `Tu archivo empieza el ${sayDay(start, language)}: no alcanza para comparar con ${name}.`;
  if (before === null || (before.n === 0n && topic !== 'owed')) return now === null || now.n === 0n ? (en ? `The same as ${name}: nothing.` : `Igual que ${name}: nada.`) : en ? `In ${name} there was nothing.` : `En ${name} no hubo nada.`;
  const shown = show(before, unit, language);
  if (now === null) return `${en ? 'In' : 'En'} ${name}${en ? '' : ' fue'}: ${shown}.`;
  const change = subtract(now, before);
  if (change.n === 0n) return en ? `Exactly the same as ${name}.` : `Exactamente igual que ${name}.`;
  const more = change.n > 0n;
  // A percentage of a percentage, or of something negative, misleads: then the two values are enough.
  const rate = unit.kind === 'percent' || before.n <= 0n || now.n < 0n ? null : divide(size(change), before);
  const amount = rate ? show(rate, PERCENT, language) : show(size(change), unit, language);
  if (unit.kind === 'percent') return en ? `${more ? 'Up' : 'Down'} from ${shown} in ${name}.` : `${more ? 'Subió' : 'Bajó'} desde ${shown} en ${name}.`;
  return en ? `That is ${amount} ${more ? 'more' : 'less'} than ${name}: ${shown}.` : `Es ${amount} ${more ? 'más' : 'menos'} que ${name}: ${shown}.`;
}

/** Orders the groups as the question asks, whatever the order of the drawing. */
function ranking(block: Block, { plan, lookup }: Setting): { winners: Group[]; last: Group | null } {
  if (plan.groupBy.length !== 1) return { winners: [], last: null };
  const by = plan.sort?.by === 'change' ? 'change' : 'value';
  const ascending = plan.sort?.direction === 'asc' && plan.sort.by !== 'group';
  const measured = (group: Group): Fraction | null => (by === 'value' ? group.now.value : group.now.value && group.before?.value ? subtract(group.now.value, group.before.value) : null);
  // What is not over cannot be the worst month, and a name that is empty is nobody.
  const fair = block.groups.filter((group) => measured(group) !== null && !(ascending && inOrder(plan, lookup) && group.incomplete) && group.keys[0]?.kind !== 'empty');
  const ranked = fair.map((group, i) => ({ group, i })).sort((a, b) => compare(measured(a.group) ?? ZERO, measured(b.group) ?? ZERO) * (ascending ? 1 : -1) || a.i - b.i).map(({ group }) => group);
  const over = ranked.filter((group) => !(inOrder(plan, lookup) && group.incomplete));
  return { winners: ranked.slice(0, plan.limit ?? 1), last: over.length > 1 ? (over.at(-1) ?? null) : null };
}

function grouped(block: Block, setting: Setting, winners: readonly Group[], last: Group | null): Pick<AnswerBlock, 'sentence' | 'detail'> {
  const { plan, topic, lookup, language } = setting;
  const en = language === 'en';
  const [group] = plan.groupBy;
  // "Saturday was the highest", without "on Saturdays and Sundays" behind.
  const scope = scopeOf(group?.by === 'weekday' && (plan.sort || plan.limit !== null) ? { ...setting, plan: { ...plan, filters: plan.filters.filter((filter) => filter.op !== 'weekday') } } : setting);
  const [winner] = winners;
  if (!group || !winner || block.total.rows.length === 0) return { sentence: tidy(sayNothing(topic, plan, scope, lookup, language)), detail: null };
  const role = lookup.role(group.column);
  const label = (one: Group): string => {
    const key = one.keys[0] ?? { kind: 'empty' as const };
    const name = sayKey(key, role, language);
    if (en) return name;
    return key.kind === 'weekday' ? `el ${name}` : role === 'hour' && key.kind === 'number' ? `a la${key.text === '1' ? '' : 's'} ${name}` : name;
  };
  const value = (one: Fraction | null | undefined): string => show(one ?? null, block.unit, language);
  const ordered = inOrder(plan, lookup);
  const least = plan.sort?.direction === 'asc' && plan.sort.by === 'value';

  if (plan.sort?.by === 'change' && winner.before) return moved(block, setting, winners, label);

  const nameOf = capital(label(winner));
  const amount = winner.now.value ?? ZERO;
  if (topic === 'owed' && amount.n <= 0n && !least) return { sentence: tidy(sayNothing(topic, plan, scope, lookup, language)), detail: null };
  const tied = winners.length === 1 && block.groups.some((one) => one !== winner && one.now.value && compare(one.now.value, amount) === 0 && (!least || !one.incomplete));
  const total = block.total.value;
  const share = addsUp(topic) && total && total.n > 0n && amount.n > 0n && block.groups.every((one) => (one.now.value?.n ?? 0n) >= 0n) ? divide(amount, total) : null;
  const units = topic === 'units' ? (en ? ' units' : ' unidades') : topic === 'rows' ? ` ${ROWS[lookup.rowIs(rowsTable(plan.measure))].many[language]}` : '';
  const negative = amount.n < 0n;

  // "Sales by month" asks for the whole picture: first the total, then who stands out.
  if (ordered && plan.limit === null && !plan.sort) {
    const sentence = total && topic === 'share' ? tidy(sayShare(plan, show(total, block.unit, language), scopeOf({ ...setting, plan: { ...plan, filters: [] } }), lookup, language)) : total ? tidy(sayTotal(plan, topic, show(topic === 'profit' && total.n < 0n ? size(total) : total, block.unit, language), isOne(total), scope, lookup, language, total.n < 0n)) : '';
    if (block.groups.length < 2 || !last || winner === last) return { sentence, detail: null };
    const [high, low] = [label(winner), label(last)];
    return { sentence, detail: en ? `The highest was ${high}: ${value(winner.now.value)}. The lowest, ${low}: ${value(last.now.value)}.` : `Lo más alto fue ${high}: ${value(winner.now.value)}. Lo más bajo, ${low}: ${value(last.now.value)}.` };
  }

  const sentence = tied
    ? tidy(en ? `${nameOf} and others are tied${scope}, with ${value(amount)}${units}.` : `${nameOf} y otros están empatados${scope}, con ${value(amount)}${units}.`)
    : tidy(sayWinner(topic, role, least ? 'last' : 'first', nameOf, `${value(topic === 'profit' && negative ? size(amount) : amount)}${topic === 'rows' ? units : ''}`, scope, ordered, language, negative));
  const next = plan.limit === 1 || winners.length === 1 ? second(block, setting, winner, least) : (winners[1] ?? null);
  const pieces = [
    share && !least && !isOne(share) ? (en ? `That is ${show(share, PERCENT, language)} of the ${value(total)} in total.` : `Es el ${show(share, PERCENT, language)} de los ${value(total)} en total.`) : null,
    winner.before && !isZero(winner.before.value) ? against(winner.before.value, winner.now.value, block.unit, setting) : null,
    // "Next, the garden: $5,533.50" after a loss would sound like another loss.
    next && !tied && !winner.before && topic === 'profit' && negative && least && (next.now.value?.n ?? 0n) >= 0n ? (en ? 'The rest did not lose money.' : 'El resto no perdió plata.')
      : next && !tied && !winner.before ? (en ? `Next, ${label(next)}: ${value(next.now.value)}.` : `Después, ${label(next)}: ${value(next.now.value)}.`) : null,
  ].filter((piece) => piece !== null);
  return { sentence, detail: pieces.slice(0, 2).join(' ') || null };
}

function second(block: Block, setting: Setting, winner: Group | undefined, least: boolean): Group | null {
  const wide: Setting = { ...setting, plan: { ...setting.plan, limit: 2, sort: { by: 'value', direction: least ? 'asc' : 'desc' } } };
  return ranking(block, wide).winners.find((group) => group !== winner) ?? null;
}

/** "Croissant fell the most: from $119.00 to $10.50." */
function moved(block: Block, setting: Setting, winners: readonly Group[], label: (group: Group) => string): Pick<AnswerBlock, 'sentence' | 'detail'> {
  const { plan, language } = setting;
  const en = language === 'en';
  const [winner] = winners;
  const down = plan.sort?.direction === 'asc';
  const value = (one: Fraction | null | undefined): string => show(one ?? null, block.unit, language);
  const change = subtract(winner?.now.value ?? ZERO, winner?.before?.value ?? ZERO);
  const when = scopeOf(setting);
  if (!winner || change.n === 0n || change.n < 0n !== down) {
    return { sentence: tidy(en ? `Nothing ${down ? 'fell' : 'grew'}${when}, against ${beforeName(setting)}.` : `Nada ${down ? 'bajó' : 'subió'}${when}, frente a ${beforeName(setting)}.`), detail: total(block, setting) };
  }
  const name = capital(label(winner));
  const sentence = en
    ? `${name} ${down ? 'fell' : 'grew'} the most${when}: from ${value(winner.before?.value)} to ${value(winner.now.value)}.`
    : `${name} es lo que más ${down ? 'bajó' : 'subió'}${when}: de ${value(winner.before?.value)} a ${value(winner.now.value)}.`;
  return { sentence: tidy(sentence), detail: total(block, setting) };
}

function total(block: Block, setting: Setting): string | null {
  const { language, topic } = setting;
  if (!block.before || !addsUp(topic)) return null;
  const [from, to] = [show(block.before.value, block.unit, language), show(block.total.value, block.unit, language)];
  return language === 'en' ? `Everything together went from ${from} to ${to}.` : `Todo junto pasó de ${from} a ${to}.`;
}

/** Two groups at once: the total, and where the largest is. */
function crossed(block: Block, setting: Setting): Pick<AnswerBlock, 'sentence' | 'detail'> {
  const { plan, lookup, language } = setting;
  const { sentence } = single(block, setting);
  let best: Group | null = null;
  for (const group of block.groups) if (group.now.value && (!best?.now.value || compare(group.now.value, best.now.value) > 0)) best = group;
  if (!best || block.total.rows.length === 0) return { sentence, detail: null };
  const names = best.keys.map((key, i) => sayKey(key, lookup.role(plan.groupBy[i]?.column ?? ''), language)).join(', ');
  return { sentence, detail: language === 'en' ? `The highest is ${names}: ${show(best.now.value, block.unit, language)}.` : `Lo más alto es ${names}: ${show(best.now.value, block.unit, language)}.` };
}

// ---- what the person must know to trust it

function notesOf(setting: Setting): string[] {
  const { result, plan, language, lookup } = setting;
  const en = language === 'en';
  const notes = result.leftOut.map((left) => sayLeftOut(left, lookup, language));
  if (plan.time?.second || plan.groupBy.some((group) => 'second' in group && group.second)) {
    const second = plan.time?.second ?? plan.groupBy.flatMap((group) => ('second' in group && group.second ? [group.second] : []))[0] ?? '';
    const first = plan.time?.column ?? plan.groupBy[0]?.column ?? '';
    const [a, b] = [first, second].map((ref) => ROWS[lookup.tableOf(ref)?.rowIs ?? 'row'].many[language]);
    notes.push(en ? `The ${a} count on their own date, and the ${b} on theirs.` : `Cada cosa cuenta en su propia fecha: ${a} por un lado y ${b} por el otro.`);
  }
  if (result.blocks.length > 1) notes.push(en ? 'There are several currencies, and they are not added up together.' : 'Hay varias monedas, y no se suman entre sí.');
  if (result.soFar && result.span) {
    const [today, end] = [parseIso(result.soFar.to) ?? 0, parseIso(result.span.to) ?? 0];
    notes.push(en ? `This is up to ${sayDay(today, language)}: the period ends on ${sayDay(end, language, false)}.` : `Esto llega hasta el ${sayDay(today, language)}: el periodo termina el ${sayDay(end, language, false)}.`);
  } else {
    const today = parseIso(result.today) ?? 0;
    const open = result.blocks.some((block) => block.groups.some((group) => group.incomplete && group.keys.some((key) => key.kind === 'period' && (parseIso(key.from) ?? 0) <= today && today < (parseIso(key.to) ?? 0))));
    if (open) notes.push(en ? `The last one is not over: the data goes up to ${sayDay(today, language)}.` : `Lo último no ha terminado: los datos llegan hasta el ${sayDay(today, language)}.`);
  }
  const start = plan.groupBy.length > 0 ? startsLate(setting) : null;
  if (start !== null) notes.push(en ? `Your file starts on ${sayDay(start, language)}: before that there is nothing to compare with.` : `Tu archivo empieza el ${sayDay(start, language)}: antes de eso no hay con qué comparar.`);
  if (result.spanBefore && startsLate(setting) === null) {
    const text = saySpan(parseIso(result.spanBefore.from) ?? 0, parseIso(result.spanBefore.to) ?? 0, language);
    notes.push(en ? `Compared with ${text}.` : `Comparado con ${text.startsWith('del ') ? `los días ${text}` : `el ${text}`}.`);
  }
  for (const block of result.blocks) {
    const shown = Math.min(block.groups.length, 60);
    if (plan.limit === null && block.groupCount > shown) notes.push(en ? `Showing ${shown} of ${block.groupCount}.` : `Se muestran ${shown} de ${block.groupCount}.`);
  }
  return notes;
}

function sayLeftOut({ why, column, rows }: LeftOut, lookup: Lookup, language: Language): string {
  const count = rows.rows.length;
  const name = lookup.name(column);
  const en = language === 'en';
  const what = `${count} ${ROWS[lookup.rowIs(rows.table)][count === 1 ? 'one' : 'many'][language]}`;
  if (why === 'no_currency') return en ? `${what} left out: the currency is missing in “${name}”.` : `${what} ${count === 1 ? 'quedó' : 'quedaron'} fuera: falta la moneda en «${name}».`;
  return en ? `${what} left out: nothing to read in “${name}”.` : `${what} ${count === 1 ? 'quedó' : 'quedaron'} fuera: no hay nada que leer en «${name}».`;
}
