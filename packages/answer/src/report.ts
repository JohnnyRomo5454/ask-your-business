import { Plan, type Catalog, type CatalogColumn, type CatalogTable, type ColumnRef, type Group, type IsoDay, type Language, type Measure, type PlanInput, type Report, type ReportItem, type Result, type Role, type SimpleMeasure, type TableId, type Unit } from '@ayb/contracts';
import { compare, decimalToString, divide, parseIso, round, startOf, subtract, ZERO, type Fraction } from '@ayb/exact';
import { saySpan, show } from './format.ts';
import { topicOf } from './topic.ts';
import { both, capital, Lookup, ROWS, sayKey, type Both } from './words.ts';

export interface ReportInput {
  readonly catalog: Catalog;
  readonly language: Language;
  readonly today: IsoDay;
  /** The engine. It gives null when a plan does not run. */
  readonly run: (plan: Plan) => Result | null;
}

const PERCENT: Unit = { kind: 'percent', currency: null, scale: 3 };
const size = (value: Fraction): Fraction => (value.n < 0n ? { n: -value.n, d: value.d } : value);
const part = (n: bigint, d: bigint): Fraction => ({ n, d });
const more = (a: Fraction | null | undefined, b: Fraction): boolean => Boolean(a && compare(a, b) >= 0);

interface Metric {
  readonly name: Both;
  readonly measure: Measure;
  readonly date: ColumnRef;
  readonly base: TableId;
}
interface Found {
  readonly item: ReportItem;
  /** How big the change is against what there was, to order them. */
  readonly weight: number;
}

/** The report of a week: what moved, which part explains it, and what is always there and nobody looks at. */
export function weeklyReport(input: ReportInput): Report {
  const writer = new Writer(input);
  return writer.report();
}

class Writer {
  readonly #input: ReportInput;
  readonly #lookup: Lookup;
  readonly #week: { from: number; to: number };
  readonly #en: boolean;
  /** Names already used to explain a change, not to tell the same thing twice. */
  readonly #told = new Set<string>();

  constructor(input: ReportInput) {
    this.#input = input;
    this.#lookup = new Lookup(input.catalog);
    this.#en = input.language === 'en';
    const today = parseIso(input.today) ?? 0;
    // On a Sunday this week is over. Any other day, the last one that is.
    const over = startOf(today + 1, 'week', 1) === today + 1;
    this.#week = over ? { from: 0, to: 0 } : { from: -1, to: -1 };
  }

  report(): Report {
    const { language, today } = this.#input;
    const day = parseIso(today) ?? 0;
    const start = startOf(day, 'week', 1) + this.#week.from * 7;
    const span = saySpan(start, start + 6, language);
    const metrics = this.#metrics().map((metric) => this.#change(metric)).filter((found) => found !== null);
    const [main, ...rest] = metrics;
    const single = this.#movers();
    const changes = [...(main ? [main] : []), ...[...rest, ...single].sort((a, b) => b.weight - a.weight)].slice(0, 5);
    const several = this.#input.catalog.tables.some((table) => table.columns.some((column) => column.type === 'money' && column.currency === null));
    return {
      language,
      title: this.#en ? 'What changed this week' : 'Qué cambió esta semana',
      span: this.#en ? `${capital(span)}, against the week before` : `${capital(span)}, contra la semana anterior`,
      changes: changes.map((found) => found.item),
      worth: this.#worth().slice(0, 5),
      notes: several ? [this.#en ? 'Some amounts mix currencies. Only the most used one is here.' : 'Algunos montos mezclan monedas. Aquí solo está la más usada.'] : [],
    };
  }

  // ---- pieces

  #plan(input: Omit<PlanInput, 'version'>): Plan {
    return Plan.parse({ version: 1, ...input });
  }
  #run(input: Omit<PlanInput, 'version'>): { plan: Plan; result: Result } | null {
    const plan = this.#plan(input);
    const result = this.#input.run(plan);
    return result ? { plan, result } : null;
  }
  #tables(...kinds: CatalogTable['rowIs'][]): CatalogTable | null {
    return this.#input.catalog.tables.find((table) => kinds.includes(table.rowIs) && table.mainDate) ?? null;
  }
  #in(table: CatalogTable | null, role: Role): CatalogColumn | null {
    return table?.columns.find((column) => column.role === role) ?? null;
  }
  get #sales(): CatalogTable | null {
    return this.#tables('sale', 'order') ?? this.#tables('invoice') ?? this.#input.catalog.tables.find((table) => table.mainAmount && table.mainDate) ?? null;
  }
  #show(value: Fraction | null | undefined, unit: Unit): string {
    return show(value ?? null, unit, this.#input.language);
  }
  #name(group: Group | undefined, column: ColumnRef): string {
    return group ? sayKey(group.keys[0] ?? { kind: 'empty' }, this.#lookup.role(column), this.#input.language) : '';
  }
  #say(en: string, es: string): string {
    return this.#en ? en : es;
  }

  // ---- what changed

  #metrics(): Metric[] {
    const list: Metric[] = [];
    const amounts = (table: CatalogTable | null, name: Both, op: 'sum' | 'average' = 'sum'): void => {
      if (table?.mainAmount && table.mainDate) list.push({ name, measure: { op, column: table.mainAmount }, date: table.mainDate, base: table.table });
    };
    const counts = (table: CatalogTable | null, name: Both): void => {
      if (table?.mainDate) list.push({ name, measure: { op: 'count', table: table.table }, date: table.mainDate, base: table.table });
    };
    const sales = this.#sales;
    const amount = sales?.mainAmount ? this.#lookup.name(sales.mainAmount) : '';
    amounts(sales, sales?.rowIs === 'invoice' ? both('Invoiced', 'Facturado') : sales?.rowIs === 'row' ? both(amount, amount) : both('Sales', 'Ventas'));
    const cost = this.#in(sales, 'cost');
    if (sales?.mainAmount && sales.mainDate && cost) list.push({ name: both('Left after costs', 'Lo que quedó después de costos'), measure: { op: 'difference', left: { op: 'sum', column: sales.mainAmount }, right: { op: 'sum', column: cost.ref } }, date: sales.mainDate, base: sales.table });
    amounts(this.#tables('expense'), both('Spent', 'Gastado'));
    amounts(this.#tables('payment'), both('Received', 'Recibido'));
    counts(this.#tables('return'), both('Returns', 'Devoluciones'));
    if (sales && sales.rowIs !== 'invoice') {
      counts(sales, both(`Number of ${ROWS[sales.rowIs].many.en}`, `Número de ${ROWS[sales.rowIs].many.es}`));
      amounts(sales, both(`Average ${ROWS[sales.rowIs].one.en}`, `${capital(ROWS[sales.rowIs].one.es)} promedio`), 'average');
    }
    return list;
  }

  #weekPlan(measure: Measure, date: ColumnRef): Omit<PlanInput, 'version'> {
    return { measure, time: { column: date, range: { kind: 'relative', unit: 'week', ...this.#week } }, compare: 'previous_period' };
  }

  #change(metric: Metric): Found | null {
    const ran = this.#run(this.#weekPlan(metric.measure, metric.date));
    const block = ran?.result.blocks[0];
    const [now, before] = [block?.total.value ?? null, block?.before?.value ?? null];
    if (!ran || !block || !now || !before) return null;
    const change = subtract(now, before);
    if (change.n === 0n) return null;
    const up = change.n > 0n;
    const [shown, was] = [this.#show(now, block.unit), this.#show(before, block.unit)];
    const rate = before.n > 0n && now.n >= 0n ? divide(size(change), before) : null;
    const name = metric.name[this.#input.language];
    const sentence = before.n === 0n
      ? this.#say(`${name}: ${shown}. The week before there was nothing.`, `${name}: ${shown}. La semana anterior no hubo nada.`)
      : now.n === 0n && topicOf(metric.measure, this.#lookup) !== 'profit'
        ? this.#say(`${name}: nothing. The week before, ${was}.`, `${name}: nada. La semana anterior, ${was}.`)
        : this.#say(`${name}: ${shown}, ${rate ? this.#show(rate, PERCENT) : this.#show(size(change), block.unit)} ${up ? 'more' : 'less'} than the week before (${was}).`,
          `${name}: ${shown}, ${rate ? this.#show(rate, PERCENT) : this.#show(size(change), block.unit)} ${up ? 'más' : 'menos'} que la semana anterior (${was}).`);
    const adds = metric.measure.op === 'sum' || metric.measure.op === 'count' || metric.measure.op === 'difference';
    return {
      item: { sentence, because: adds ? this.#because(metric, change, up) : null, plan: ran.plan },
      weight: rate ? Number((rate.n * 1000n) / rate.d) : 1000,
    };
  }

  /** The part where most of a change is. It is arithmetic, how much of the difference is there, and never a cause. */
  #because(metric: Metric, change: Fraction, up: boolean): string | null {
    let best: { group: Group; column: ColumnRef; share: Fraction; unit: Unit } | null = null;
    // A product says more than its category, so it wins if both explain enough.
    const order: Role[] = ['product', 'supplier', 'channel', 'customer', 'project', 'reason', 'category'];
    for (const role of order) {
      const column = this.#input.catalog.tables.find((table) => table.table === metric.base)?.columns.find((one) => one.role === role);
      if (!column) continue;
      if (role === 'category' && best && more(best.share, part(1n, 2n))) continue;
      const ran = this.#run({ ...this.#weekPlan(metric.measure, metric.date), groupBy: [{ by: 'column', column: column.ref }], sort: { by: 'change', direction: up ? 'desc' : 'asc' }, limit: 1 });
      const block = ran?.result.blocks[0];
      const group = block?.groups[0];
      if (!block || !group?.now.value || !group.before?.value || block.groupCount < 2) continue;
      const own = divide(subtract(group.now.value, group.before.value), change);
      if (!own || own.n <= 0n) continue;
      // Over 100 % it is more than the whole change: others went the other way.
      const [capped, known] = [compare(own, part(1n, 1n)) > 0 ? part(1n, 1n) : own, best ? (compare(best.share, part(1n, 1n)) > 0 ? part(1n, 1n) : best.share) : null];
      if (!known || compare(capped, known) > 0) best = { group, column: column.ref, share: own, unit: block.unit };
    }
    if (!best || !more(best.share, part(3n, 10n))) return null;
    const name = this.#name(best.group, best.column);
    this.#told.add(name);
    const [from, to] = [this.#show(best.group.before?.value, best.unit), this.#show(best.group.now.value, best.unit)];
    if (compare(best.share, part(1n, 1n)) > 0) return this.#say(`${name} alone moved more than that: from ${from} to ${to}. Others went the other way.`, `Solo ${name} se movió más que eso: de ${from} a ${to}. Otros fueron en sentido contrario.`);
    const share = this.#show(best.share, PERCENT);
    return this.#say(`${name} is ${share} of the ${up ? 'rise' : 'fall'}: from ${from} to ${to}.`, `${name} es el ${share} de la ${up ? 'subida' : 'caída'}: de ${from} a ${to}.`);
  }

  /** The product, or the supplier, that fell and that grew the most. */
  #movers(): Found[] {
    const sales = this.#sales;
    if (!sales?.mainAmount || !sales.mainDate) return [];
    const column = this.#in(sales, 'product') ?? this.#in(sales, 'customer');
    if (!column) return [];
    return (['asc', 'desc'] as const).flatMap((direction): Found[] => {
      const ran = this.#run({ ...this.#weekPlan({ op: 'sum', column: sales.mainAmount ?? '' }, sales.mainDate ?? ''), groupBy: [{ by: 'column', column: column.ref }], sort: { by: 'change', direction }, limit: 1 });
      const [block] = ran?.result.blocks ?? [];
      const [group] = block?.groups ?? [];
      if (!ran || !block || !group?.now.value || !group.before?.value) return [];
      const change = subtract(group.now.value, group.before.value);
      const name = this.#name(group, column.ref);
      if (change.n === 0n || change.n < 0n !== (direction === 'asc') || this.#told.has(name)) return [];
      const [from, to] = [this.#show(group.before.value, block.unit), this.#show(group.now.value, block.unit)];
      const sentence = direction === 'asc'
        ? this.#say(`${name} fell the most: from ${from} to ${to}.`, `${name} es lo que más bajó: de ${from} a ${to}.`)
        : this.#say(`${name} grew the most: from ${from} to ${to}.`, `${name} es lo que más subió: de ${from} a ${to}.`);
      return [{ item: { sentence, because: null, plan: ran.plan }, weight: 200 }];
    });
  }

  // ---- what is worth knowing

  #worth(): ReportItem[] {
    return [this.#thin(), this.#losing(), this.#late(), this.#debt(), this.#comesBack(), this.#stopped(), this.#oneCustomer(), this.#slowDay(), this.#rushHour()].filter((item) => item !== null);
  }

  /** The groups of a measure from large to small, for the whole file. */
  #ranked(measure: Measure, column: ColumnRef, direction: 'asc' | 'desc' = 'desc'): { plan: Plan; groups: Group[]; total: Fraction | null; unit: Unit } | null {
    const ran = this.#run({ measure, groupBy: [{ by: 'column', column }], sort: { by: 'value', direction } });
    const [block] = ran?.result.blocks ?? [];
    if (!ran || !block) return null;
    return { plan: { ...ran.plan, limit: 1 }, groups: block.groups.filter((group) => group.now.value !== null && group.keys[0]?.kind !== 'empty'), total: block.total.value, unit: block.unit };
  }

  /** Something that sells a lot and leaves little. */
  #thin(): ReportItem | null {
    const sales = this.#sales;
    const [product, cost] = [this.#in(sales, 'product'), this.#in(sales, 'cost')];
    if (!sales?.mainAmount || !product || !cost) return null;
    const amount: SimpleMeasure = { op: 'sum', column: sales.mainAmount };
    const best = this.#ranked(amount, product.ref);
    const margins = this.#ranked({ op: 'ratio', top: { op: 'difference', left: amount, right: { op: 'sum', column: cost.ref } }, bottom: amount }, product.ref, 'asc');
    const [worst] = margins?.groups ?? [];
    if (!best || !margins || !worst?.now.value || !margins.total || margins.groups.length < 4) return null;
    const name = this.#name(worst, product.ref);
    const place = best.groups.findIndex((group) => this.#name(group, product.ref) === name);
    if (place < 0 || place > 2 || !more(margins.total, { n: worst.now.value.n * 2n, d: worst.now.value.d })) return null;
    const [own, all] = [this.#show(worst.now.value, PERCENT), this.#show(margins.total, PERCENT)];
    const sold = this.#show(best.groups[place]?.now.value, best.unit);
    return {
      sentence: place === 0 ? this.#say(`${name} sells the most (${sold}) and leaves the lowest margin: ${own}.`, `${name} es lo que más vende (${sold}) y lo que menos margen deja: ${own}.`)
        : this.#say(`${name} is number ${place + 1} in sales (${sold}) and leaves the lowest margin: ${own}.`, `${name} es el número ${place + 1} en ventas (${sold}) y lo que menos margen deja: ${own}.`),
      because: this.#say(`Everything together leaves ${all}.`, `Todo junto deja ${all}.`), plan: margins.plan,
    };
  }

  #losing(): ReportItem | null {
    const [invoices, expenses, projects] = [this.#tables('invoice'), this.#tables('expense'), this.#input.catalog.tables.find((table) => table.rowIs === 'project') ?? null];
    const column = this.#in(projects, 'project');
    if (!invoices?.mainAmount || !expenses?.mainAmount || !column) return null;
    const ranked = this.#ranked({ op: 'difference', left: { op: 'sum', column: invoices.mainAmount }, right: { op: 'sum', column: expenses.mainAmount } }, column.ref, 'asc');
    const [worst] = ranked?.groups ?? [];
    if (!ranked || !worst?.now.value || worst.now.value.n >= 0n) return null;
    const name = this.#name(worst, column.ref);
    const others = ranked.groups.filter((group) => (group.now.value?.n ?? 0n) < 0n).length - 1;
    const [came, went] = worst.now.parts.map((one) => this.#show(one.value, ranked.unit));
    return {
      sentence: this.#say(`${name} lost money: ${came} invoiced and ${went} spent.`, `${name} perdió plata: ${came} facturados y ${went} gastados.`),
      because: others === 0 ? this.#say('It is the only one.', 'Es la única.') : this.#say(`There ${others === 1 ? 'is 1 more' : `are ${others} more`}.`, `Hay ${others} más.`), plan: ranked.plan,
    };
  }

  #late(): ReportItem | null {
    const invoices = this.#tables('invoice');
    const [days, customer] = [this.#in(invoices, 'days_late'), this.#in(invoices, 'customer')];
    if (!days || !customer) return null;
    const ranked = this.#ranked({ op: 'average', column: days.ref }, customer.ref);
    const [first, next] = ranked?.groups ?? [];
    if (!ranked || !first?.now.value || !next?.now.value || !more(first.now.value, part(7n, 1n)) || !more(first.now.value, { n: next.now.value.n * 3n, d: next.now.value.d })) return null;
    const [most, then] = [decimalToString(round(first.now.value, 1)), decimalToString(round(next.now.value, 1))];
    return {
      sentence: this.#say(`${this.#name(first, customer.ref)} pays late: ${most} days on average.`, `${this.#name(first, customer.ref)} paga tarde: ${most} días en promedio.`),
      because: this.#say(`The next one, ${this.#name(next, customer.ref)}, is ${then} days late.`, `El siguiente, ${this.#name(next, customer.ref)}, tarda ${then} días.`), plan: ranked.plan,
    };
  }

  #debt(): ReportItem | null {
    const [invoices, payments] = [this.#tables('invoice'), this.#tables('payment')];
    const customer = this.#in(invoices, 'customer');
    if (!invoices?.mainAmount || !payments?.mainAmount || !customer) return null;
    const ranked = this.#ranked({ op: 'difference', left: { op: 'sum', column: invoices.mainAmount }, right: { op: 'sum', column: payments.mainAmount } }, customer.ref);
    const [first] = ranked?.groups ?? [];
    if (!ranked?.total || !first?.now.value || first.now.value.n <= 0n) return null;
    const share = divide(first.now.value, ranked.total);
    if (!share || !more(share, part(3n, 10n))) return null;
    return {
      sentence: this.#say(`They owe you ${this.#show(ranked.total, ranked.unit)}, and ${this.#show(share, PERCENT)} of it is ${this.#name(first, customer.ref)}.`, `Te deben ${this.#show(ranked.total, ranked.unit)}, y el ${this.#show(share, PERCENT)} es de ${this.#name(first, customer.ref)}.`),
      because: this.#say(`${this.#name(first, customer.ref)} owes ${this.#show(first.now.value, ranked.unit)}.`, `${this.#name(first, customer.ref)} debe ${this.#show(first.now.value, ranked.unit)}.`), plan: ranked.plan,
    };
  }

  #comesBack(): ReportItem | null {
    const [returns, sales] = [this.#tables('return'), this.#sales];
    const product = this.#in(sales, 'product');
    if (!returns || !sales || !product) return null;
    const ranked = this.#ranked({ op: 'ratio', top: { op: 'count', table: returns.table }, bottom: { op: 'count', table: sales.table } }, product.ref);
    const first = ranked?.groups.find((group) => (group.now.parts[0]?.value?.n ?? 0n) >= 10n);
    if (!ranked?.total || !first?.now.value || first !== ranked.groups[0] || !more(first.now.value, { n: ranked.total.n * 2n, d: ranked.total.d })) return null;
    const [back, sold] = [first.now.parts[0]?.value, first.now.parts[1]?.value];
    const name = this.#name(first, product.ref);
    const count: Unit = { kind: 'count', currency: null, scale: 0 };
    const reason = this.#in(returns, 'reason');
    const why = reason && first.keys[0]?.kind === 'text' ? this.#run({ measure: { op: 'count', table: returns.table }, filters: [{ op: 'equals', column: product.ref, value: first.keys[0].text }], groupBy: [{ by: 'column', column: reason.ref }], limit: 1 }) : null;
    const top = why?.result.blocks[0]?.groups[0];
    return {
      sentence: this.#say(`${name} comes back ${this.#show(first.now.value, PERCENT)} of the time: ${this.#show(back, count)} of ${this.#show(sold, count)} orders.`, `${name} se devuelve el ${this.#show(first.now.value, PERCENT)} de las veces: ${this.#show(back, count)} de ${this.#show(sold, count)} pedidos.`),
      because: top && reason ? this.#say(`The reason they give the most is “${this.#name(top, reason.ref)}”: ${this.#show(top.now.value, count)}.`, `El motivo que más dan es «${this.#name(top, reason.ref)}»: ${this.#show(top.now.value, count)}.`) : null, plan: ranked.plan,
    };
  }

  /** Something that used to sell well, and has not sold for a month. */
  #stopped(): ReportItem | null {
    const sales = this.#sales;
    const product = this.#in(sales, 'product');
    if (!sales?.mainAmount || !sales.mainDate || !product) return null;
    const best = this.#ranked({ op: 'sum', column: sales.mainAmount }, product.ref);
    const last = this.#ranked({ op: 'max', column: sales.mainDate }, product.ref, 'asc');
    if (!best || !last) return null;
    const today = parseIso(this.#input.today) ?? 0;
    const names = new Set(best.groups.slice(0, Math.ceil(best.groups.length / 2)).map((group) => this.#name(group, product.ref)));
    const group = last.groups.find((one) => names.has(this.#name(one, product.ref)) && today - Number(one.now.value?.n ?? 0n) > 30);
    if (!group?.now.value) return null;
    const name = this.#name(group, product.ref);
    const sold = best.groups.find((one) => this.#name(one, product.ref) === name)?.now.value;
    const day = show(group.now.value, { kind: 'date', currency: null, scale: 0 }, this.#input.language);
    return {
      sentence: this.#say(`${name} has not sold since ${day}.`, `${name} no se vende desde el ${day}.`),
      because: this.#say(`Until then it had sold ${this.#show(sold, best.unit)}.`, `Hasta entonces había vendido ${this.#show(sold, best.unit)}.`), plan: last.plan,
    };
  }

  #oneCustomer(): ReportItem | null {
    const sales = this.#sales;
    const customer = this.#in(sales, 'customer');
    if (!sales?.mainAmount || !customer || sales.rowIs === 'invoice') return null;
    const ranked = this.#ranked({ op: 'sum', column: sales.mainAmount }, customer.ref);
    const [first, next] = ranked?.groups ?? [];
    if (!ranked?.total || !first?.now.value || !next?.now.value || ranked.groups.length < 10) return null;
    const share = divide(first.now.value, ranked.total);
    if (!share || !more(share, part(15n, 100n))) return null;
    return {
      sentence: this.#say(`One customer, ${this.#name(first, customer.ref)}, is ${this.#show(share, PERCENT)} of your sales.`, `Un solo cliente, ${this.#name(first, customer.ref)}, es el ${this.#show(share, PERCENT)} de tus ventas.`),
      because: this.#say(`${this.#show(first.now.value, ranked.unit)} of ${this.#show(ranked.total, ranked.unit)}. The next one bought ${this.#show(next.now.value, ranked.unit)}.`, `${this.#show(first.now.value, ranked.unit)} de ${this.#show(ranked.total, ranked.unit)}. El siguiente compró ${this.#show(next.now.value, ranked.unit)}.`), plan: ranked.plan,
    };
  }

  #slowDay(): ReportItem | null {
    const sales = this.#sales;
    if (!sales?.mainAmount || !sales.mainDate || sales.rowIs === 'invoice') return null;
    const ran = this.#run({ measure: { op: 'ratio', top: { op: 'sum', column: sales.mainAmount }, bottom: { op: 'count_distinct', column: sales.mainDate } }, groupBy: [{ by: 'weekday', column: sales.mainDate }], sort: { by: 'value', direction: 'asc' }, limit: 2 });
    const [block] = ran?.result.blocks ?? [];
    const [first, next] = block?.groups ?? [];
    if (!ran || !block || !first?.now.value || !next?.now.value || first.now.value.n <= 0n || !more(next.now.value, { n: first.now.value.n * 13n, d: first.now.value.d * 10n })) return null;
    const [day, other] = [this.#name(first, sales.mainDate), this.#name(next, sales.mainDate)];
    return {
      sentence: this.#say(`${capital(day)} is your weakest day: ${this.#show(first.now.value, block.unit)} on average.`, `El ${day} es tu día más flojo: ${this.#show(first.now.value, block.unit)} en promedio.`),
      because: this.#say(`The next one, ${other}, makes ${this.#show(next.now.value, block.unit)}.`, `El siguiente, el ${other}, hace ${this.#show(next.now.value, block.unit)}.`), plan: { ...ran.plan, limit: 1 },
    };
  }

  #rushHour(): ReportItem | null {
    const sales = this.#sales;
    const hour = this.#in(sales, 'hour');
    if (!sales?.mainAmount || !hour) return null;
    const ranked = this.#ranked({ op: 'sum', column: sales.mainAmount }, hour.ref);
    const [first, next] = ranked?.groups ?? [];
    if (!ranked?.total || !first?.now.value || !next?.now.value || !more(first.now.value, { n: next.now.value.n * 3n, d: next.now.value.d * 2n })) return null;
    const share = divide(first.now.value, ranked.total) ?? ZERO;
    return {
      sentence: this.#say(`At ${this.#name(first, hour.ref)} you make ${this.#show(share, PERCENT)} of everything: ${this.#show(first.now.value, ranked.unit)}.`, `A las ${this.#name(first, hour.ref)} haces el ${this.#show(share, PERCENT)} de todo: ${this.#show(first.now.value, ranked.unit)}.`),
      because: this.#say(`The next hour, ${this.#name(next, hour.ref)}, makes ${this.#show(next.now.value, ranked.unit)}.`, `La siguiente, las ${this.#name(next, hour.ref)}, hace ${this.#show(next.now.value, ranked.unit)}.`), plan: ranked.plan,
    };
  }
}
