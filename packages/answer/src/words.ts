import type { Catalog, CatalogColumn, CatalogTable, ColumnRef, GroupKey, Language, Role, TimeRange } from '@ayb/contracts';
import { tableOf } from '@ayb/contracts';
import { addMonths, endOf, parseIso, startOf, toYmd, type Day } from '@ayb/exact';
import { MONTHS, sayDay, saySpan, WEEKDAYS } from './format.ts';

export type Both = Readonly<Record<Language, string>>;
export const both = (en: string, es: string): Both => ({ en, es });

/** What a row is: one, and several. */
export const ROWS: Record<CatalogTable['rowIs'], { one: Both; many: Both; feminine: boolean }> = {
  sale: { one: both('sale', 'venta'), many: both('sales', 'ventas'), feminine: true },
  order: { one: both('order', 'pedido'), many: both('orders', 'pedidos'), feminine: false },
  invoice: { one: both('invoice', 'factura'), many: both('invoices', 'facturas'), feminine: true },
  payment: { one: both('payment', 'pago'), many: both('payments', 'pagos'), feminine: false },
  expense: { one: both('expense', 'gasto'), many: both('expenses', 'gastos'), feminine: false },
  return: { one: both('return', 'devolución'), many: both('returns', 'devoluciones'), feminine: true },
  customer: { one: both('customer', 'cliente'), many: both('customers', 'clientes'), feminine: false },
  product: { one: both('product', 'producto'), many: both('products', 'productos'), feminine: false },
  project: { one: both('project', 'obra'), many: both('projects', 'obras'), feminine: true },
  row: { one: both('row', 'fila'), many: both('rows', 'filas'), feminine: true },
};

const ROLE_WORDS: Partial<Record<Role, { one: Both; many: Both }>> = {
  product: ROWS.product, customer: ROWS.customer, project: ROWS.project,
  category: { one: both('category', 'categoría'), many: both('categories', 'categorías') },
  supplier: { one: both('supplier', 'proveedor'), many: both('suppliers', 'proveedores') },
  channel: { one: both('channel', 'canal'), many: both('channels', 'canales') },
  place: { one: both('place', 'lugar'), many: both('places', 'lugares') },
  person: { one: both('person', 'persona'), many: both('people', 'personas') },
  status: { one: both('status', 'estado'), many: both('statuses', 'estados') },
  reason: { one: both('reason', 'motivo'), many: both('reasons', 'motivos') },
  payment_method: { one: both('way of paying', 'forma de pago'), many: both('ways of paying', 'formas de pago') },
  hour: { one: both('hour', 'hora'), many: both('hours', 'horas') },
};

/** Looks up the names and roles of the columns of a file. */
export class Lookup {
  readonly #columns = new Map<ColumnRef, CatalogColumn>();
  readonly #tables = new Map<string, CatalogTable>();
  constructor(catalog: Catalog) {
    for (const table of catalog.tables) {
      this.#tables.set(table.table, table);
      for (const column of table.columns) this.#columns.set(column.ref, column);
    }
  }
  column(ref: ColumnRef): CatalogColumn | null {
    return this.#columns.get(ref) ?? null;
  }
  role(ref: ColumnRef): Role {
    return this.#columns.get(ref)?.role ?? 'label';
  }
  name(ref: ColumnRef): string {
    return this.#columns.get(ref)?.name ?? ref;
  }
  table(id: string): CatalogTable | null {
    return this.#tables.get(id) ?? null;
  }
  tableOf(ref: ColumnRef): CatalogTable | null {
    return this.table(tableOf(ref));
  }
  rowIs(id: string): CatalogTable['rowIs'] {
    return this.#tables.get(id)?.rowIs ?? 'row';
  }
  /** "products", or the name of the column when it is something else. */
  things(ref: ColumnRef, count: number, language: Language): string {
    const words = ROLE_WORDS[this.role(ref)];
    return words ? words[count === 1 ? 'one' : 'many'][language] : this.name(ref).toLowerCase();
  }
}

const isoDay = (iso: string): Day => parseIso(iso) ?? 0;

/** The name of a group. The long one goes in a sentence, and the short one under a bar. */
export function sayKey(key: GroupKey, role: Role, language: Language, size: 'long' | 'short' = 'long'): string {
  switch (key.kind) {
    case 'text': return key.text;
    case 'boolean': return key.value ? both('Yes', 'Sí')[language] : 'No';
    case 'empty': return both('(empty)', '(vacío)')[language];
    case 'weekday': {
      const name = WEEKDAYS[language][key.day] ?? '';
      return size === 'short' ? name.slice(0, 3) : name;
    }
    case 'number': {
      if (role !== 'hour') return key.text;
      const hour = Number(key.text);
      return language === 'en' ? `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}` : `${hour}:00`;
    }
    case 'period': {
      const [from, to] = [isoDay(key.from), isoDay(key.to)];
      const { year, month, day } = toYmd(from);
      const name = MONTHS[language][month - 1] ?? '';
      if (key.period === 'year') return String(year);
      if (key.period === 'quarter') return language === 'en' ? `Q${(month + 2) / 3} ${year}` : `T${(month + 2) / 3} ${year}`;
      if (key.period === 'month') return size === 'short' ? `${name.slice(0, 3)} ${String(year).slice(2)}` : language === 'en' ? `${name} ${year}` : `${name} de ${year}`;
      if (key.period === 'day') return size === 'short' ? (language === 'en' ? `${name.slice(0, 3)} ${day}` : `${day} ${name.slice(0, 3)}`) : sayDay(from, language);
      if (size === 'short') return language === 'en' ? `${name.slice(0, 3)} ${day}` : `${day} ${name.slice(0, 3)}`;
      return language === 'en' ? `the week of ${saySpan(from, to, language)}` : `la semana ${saySpan(from, to, language)}`;
    }
  }
}

/** "in March 2026", "on March 14, 2026", "from … to …": always with its dates, so that nobody has to guess what "last month" was. */
export function sayWhen(range: TimeRange | null, span: { from: string; to: string } | null, language: Language): string {
  if (!range || !span) return '';
  const [from, to] = [isoDay(span.from), isoDay(span.to)];
  const { year, month } = toYmd(from);
  if (from === to) return language === 'en' ? ` on ${sayDay(from, language)}` : ` el ${sayDay(from, language)}`;
  if (startOf(from, 'year', 1) === from && endOf(from, 'year', 1) === to) return language === 'en' ? ` in ${year}` : ` en ${year}`;
  if (startOf(from, 'month', 1) === from && addMonths(from, 1) - 1 === to) return language === 'en' ? ` in ${MONTHS.en[month - 1]} ${year}` : ` en ${MONTHS.es[month - 1]} de ${year}`;
  const text = saySpan(from, to, language);
  return language === 'en' ? ` from ${text}` : ` ${text}`;
}

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
