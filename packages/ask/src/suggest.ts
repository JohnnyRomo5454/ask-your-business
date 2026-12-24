import type { Catalog, Choice, IsoDay, Language } from '@ayb/contracts';
import { Facts } from './facts.ts';

interface Idea {
  readonly en: string;
  readonly es: string;
  readonly when: (facts: Facts) => boolean;
}

const inSales = (...roles: Parameters<Facts['columnIn']>[1][]) => (facts: Facts): boolean => roles.every((role) => facts.columnIn(facts.sales, role) !== null);
const dated = (facts: Facts): boolean => Boolean(facts.sales?.mainDate && facts.sales.mainAmount);

/** Questions worth asking, the most surprising first. Each one is a sentence that the rules understand. */
const IDEAS: readonly Idea[] = [
  { en: 'Which product leaves the lowest margin?', es: '¿Qué producto deja menos margen?', when: inSales('product', 'cost') },
  { en: 'Who owes me the most?', es: '¿Quién me debe más?', when: (facts) => Boolean(facts.tableWith('invoice') && facts.tableWith('payment') && facts.has('customer')) },
  { en: 'Which product has the highest return rate?', es: '¿Qué producto tiene la mayor tasa de devolución?', when: (facts) => facts.tableWith('return') !== null && facts.has('product') },
  { en: 'Which day of the week sells the least?', es: '¿Qué día de la semana se vende menos?', when: (facts) => dated(facts) && facts.sales?.rowIs !== 'invoice' },
  { en: 'Profit by project', es: 'Ganancia por obra', when: (facts) => facts.tableWith('project') !== null && facts.tableWith('expense') !== null },
  { en: 'Which customers pay late?', es: '¿Qué clientes pagan tarde?', when: (facts) => facts.has('days_late') && facts.has('customer') },
  { en: 'Sales by hour', es: 'Ventas por hora', when: inSales('hour') },
  { en: 'Best customers', es: 'Mejores clientes', when: (facts) => facts.sales?.rowIs === 'order' && inSales('customer')(facts) },
  { en: 'Expenses by supplier', es: 'Gastos por proveedor', when: (facts) => facts.tableWith('expense') !== null && facts.has('supplier') },
  { en: 'Sales by month', es: 'Ventas por mes', when: dated },
  { en: 'Sales by channel', es: 'Ventas por canal', when: inSales('channel') },
  { en: 'Sales by product', es: 'Ventas por producto', when: inSales('product') },
  { en: 'Sales by category', es: 'Ventas por categoría', when: inSales('category') },
  { en: 'Sales by customer', es: 'Ventas por cliente', when: inSales('customer') },
  { en: 'How much was sold this month?', es: '¿Cuánto se vendió este mes?', when: (facts) => dated(facts) && facts.sales?.rowIs !== 'invoice' },
  { en: 'How many sales are there?', es: '¿Cuántas ventas hay?', when: (facts) => facts.sales !== null },
];

/** For a file of any other kind: what it counts, cut by each of its columns with a few names. */
function fromNames(facts: Facts): Omit<Idea, 'when'>[] {
  const known = new Set<string>(['product', 'category', 'customer', 'channel', 'supplier', 'hour']);
  return facts.catalog.tables.flatMap((table) => {
    const cuts = table.columns.filter((column) => column.values.length >= 2 && column.values.length <= 40 && !(table === facts.sales && known.has(column.role)));
    const measure = table === facts.sales && table.mainAmount ? { en: 'Sales', es: 'Ventas' } : (() => {
      const own = table.columns.find((column) => column.type === 'number' && column.role === 'number');
      return own && !facts.sales ? { en: own.name, es: own.name } : null;
    })();
    return measure ? cuts.slice(0, 3).map((column) => ({ en: `${measure.en} by ${column.name.toLowerCase()}`, es: `${measure.es} por ${column.name.toLowerCase()}` })) : [];
  });
}

export function ideas(catalog: Catalog, language: Language, read: (text: string, today: IsoDay) => Choice['plan'] | null, today: IsoDay): Choice[] {
  const facts = new Facts(catalog);
  return [...IDEAS.filter((idea) => idea.when(facts)), ...fromNames(facts)].flatMap((idea) => {
    const plan = read(idea[language], today);
    return plan ? [{ label: idea[language], plan }] : [];
  });
}
