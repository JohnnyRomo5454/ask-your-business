import type { Language } from '@ayb/contracts';
import type { Day } from '@ayb/exact';
import { Random } from './random.ts';
import { count, dateCell, day, FIRST, LAST, moneyCell, typedDate, typedMoney, w, type Sample, type SampleCell, type Words } from './sheet.ts';

interface Client {
  readonly name: string;
  /** How somebody else wrote it. */
  readonly also: string | null;
  /** Days after the due date in which it pays: from, to. */
  readonly pays: readonly [number, number];
}

export const CLIENTS: readonly Client[] = [
  { name: 'Marlowe Dental LLC', also: 'Marlowe dental', pays: [34, 52] },
  { name: 'Harbor Lane Bakery', also: null, pays: [-6, 3] },
  { name: 'Quillfeather Books', also: 'Quillfeather  books.', pays: [-9, 2] },
  { name: 'Otis & Wren Studio', also: null, pays: [-4, 5] },
  { name: 'Pinedale Clinic', also: null, pays: [-8, 4] },
  { name: 'Tamsin Orwell', also: null, pays: [-3, 4] },
];

interface Project {
  readonly name: Words;
  readonly client: number;
  readonly start: Day;
  readonly months: number;
  /** What is invoiced each month, in dollars. */
  readonly monthly: number;
  /** What it really costs for each 100 invoiced. */
  readonly spends: number;
}

export const PROJECTS: readonly Project[] = [
  { name: w('Waiting room', 'Sala de espera'), client: 0, start: day('2025-12-08'), months: 5, monthly: 8400, spends: 63 },
  { name: w('Bakery kitchen', 'Cocina de la panadería'), client: 1, start: day('2026-01-12'), months: 6, monthly: 11200, spends: 112 },
  { name: w('Reading loft', 'Altillo de lectura'), client: 2, start: day('2026-02-02'), months: 4, monthly: 6100, spends: 58 },
  { name: w('Photo studio', 'Estudio de fotos'), client: 3, start: day('2026-03-09'), months: 5, monthly: 7300, spends: 66 },
  { name: w('Ramp and entrance', 'Rampa y entrada'), client: 4, start: day('2026-04-06'), months: 3, monthly: 5200, spends: 61 },
  { name: w('Treatment rooms', 'Consultorios'), client: 0, start: day('2026-05-11'), months: 7, monthly: 9800, spends: 64 },
  { name: w('Back garden', 'Jardín trasero'), client: 5, start: day('2026-06-08'), months: 4, monthly: 4400, spends: 69 },
  { name: w('Second floor', 'Segundo piso'), client: 4, start: day('2026-07-13'), months: 5, monthly: 10400, spends: 62 },
  { name: w('Shop window', 'Vitrina'), client: 2, start: day('2026-09-07'), months: 3, monthly: 5600, spends: 60 },
  { name: w('Storage room', 'Bodega'), client: 1, start: day('2026-09-14'), months: 3, monthly: 6900, spends: 65 },
];

export interface Invoice {
  readonly number: string;
  readonly date: Day;
  readonly project: number;
  readonly client: number;
  readonly amount: number;
  readonly due: Day;
  readonly paid: Day | null;
}
export interface Payment {
  readonly date: Day;
  readonly invoice: string;
  readonly amount: number;
  readonly method: number;
}
export interface Expense {
  readonly date: Day;
  readonly project: number;
  readonly category: number;
  readonly supplier: string;
  readonly amount: number;
}

const CATEGORIES = [w('Materials', 'Materiales'), w('Labor', 'Mano de obra'), w('Tool rental', 'Alquiler de equipo'), w('Permits', 'Permisos')];
const SUPPLIERS = [['Alder Yard', 'Brightnail Supply', 'Copperline Wood'], ['Crew A', 'Crew B'], ['Liftwell Rentals'], ['City desk']];
const METHODS = [w('Bank transfer', 'Transferencia'), w('Check', 'Cheque'), w('Card', 'Tarjeta')];
const LAST_WEEK = day('2026-12-07');

export function builderRecords(): { invoices: Invoice[]; payments: Payment[]; expenses: Expense[] } {
  const random = new Random(9107);
  const drafts: Omit<Invoice, 'number'>[] = [];
  const expenses: Expense[] = [];
  PROJECTS.forEach((project, index) => {
    for (let month = 0; month < project.months; month++) {
      const date = project.start + 14 + month * 30 + random.below(4);
      if (date > LAST) continue;
      const amount = (project.monthly + random.between(-6, 6) * 50) * 100;
      const due = date + 30;
      const [from, to] = (CLIENTS[project.client] as Client).pays;
      const paid = due + random.between(from, to);
      drafts.push({ date, project: index, client: project.client, amount, due, paid: paid <= LAST ? paid : null });
      // What was really spent, in pieces of every kind.
      let left = Math.round((amount * project.spends) / 100);
      while (left > 0) {
        const category = random.weighted([50, 34, 11, 5]);
        const piece = Math.min(left, random.between(180, 1900) * 100 + random.below(100));
        const when = Math.min(LAST_WEEK - 8, Math.max(FIRST, project.start, date - random.below(28)));
        expenses.push({ date: when, project: index, category, supplier: random.pick(SUPPLIERS[category] ?? ['']), amount: piece });
        left -= piece;
      }
    }
  });
  // A quiet week, and in the last one the wood goes up.
  expenses.push({ date: LAST_WEEK - 5, project: 7, category: 0, supplier: 'Copperline Wood', amount: 61_430 }, { date: LAST_WEEK - 4, project: 5, category: 1, supplier: 'Crew A', amount: 131_000 });
  const wood = [184_050, 212_900, 96_540, 158_375];
  wood.forEach((amount, i) => expenses.push({ date: LAST_WEEK + i, project: i % 2 === 0 ? 7 : 5, category: 0, supplier: 'Copperline Wood', amount }));
  expenses.push({ date: LAST_WEEK + 2, project: 5, category: 1, supplier: 'Crew A', amount: 142_000 });

  const invoices = drafts.sort((a, b) => a.date - b.date || a.project - b.project).map((invoice, i) => ({ ...invoice, number: `F-${1001 + i}` }));
  const payments = invoices.flatMap((invoice): Payment[] => {
    if (invoice.paid === null) return [];
    const method = random.weighted([60, 28, 12]);
    // Some pay in two parts.
    if (!random.chance(18)) return [{ date: invoice.paid, invoice: invoice.number, amount: invoice.amount, method }];
    const half = Math.round(invoice.amount / 200) * 100;
    return [{ date: invoice.paid - 9, invoice: invoice.number, amount: half, method }, { date: invoice.paid, invoice: invoice.number, amount: invoice.amount - half, method }];
  }).sort((a, b) => a.date - b.date);
  return { invoices, payments, expenses: expenses.sort((a, b) => a.date - b.date) };
}

const HEAD = {
  en: { projects: ['Project', 'Client', 'Start'], invoices: ['Invoice #', 'Date', 'Project', 'Client', 'Amount', 'Due date', 'Status', 'Days late'], payments: ['Date', 'Invoice #', 'Amount', 'Method'], expenses: ['Date', 'Project', 'Category', 'Supplier', 'Amount'] },
  es: { projects: ['Obra', 'Cliente', 'Fecha de inicio'], invoices: ['Factura #', 'Fecha', 'Obra', 'Cliente', 'Monto', 'Vencimiento', 'Estado', 'Días de atraso'], payments: ['Fecha', 'Factura #', 'Monto', 'Forma de pago'], expenses: ['Fecha', 'Obra', 'Categoría', 'Proveedor', 'Monto'] },
};
const STATUS = { paid: w('Paid', 'Pagada'), open: w('Open', 'Pendiente'), overdue: w('Overdue', 'Vencida') };

export const daysLate = (invoice: Invoice): number => Math.max(0, (invoice.paid ?? LAST) - invoice.due);
export const statusOf = (invoice: Invoice): keyof typeof STATUS => (invoice.paid !== null ? 'paid' : invoice.due < LAST ? 'overdue' : 'open');

export function builder(language: Language, messy: boolean): Sample {
  const { invoices, payments, expenses } = builderRecords();
  const random = new Random(31);
  const head = HEAD[language];
  const project = (index: number): string => PROJECTS[index]?.name[language] ?? '';
  const date = (value: Day): SampleCell => (messy && random.chance(45) ? typedDate(value, language) : dateCell(value));
  const money = (cents: number): SampleCell => (messy && random.chance(35) ? typedMoney(cents) : moneyCell(cents));
  const client = (index: number): string => {
    const { name, also } = CLIENTS[index] as Client;
    return messy && also && random.chance(40) ? also : name;
  };
  const title = (text: Words): SampleCell[][] => (messy ? [['Tres Vigas'], [text[language]], []] : []);
  const closing = (cells: SampleCell[]): SampleCell[][] => (messy ? [cells] : []);
  const total = (list: readonly { amount: number }[]): SampleCell => moneyCell(list.reduce((sum, one) => sum + one.amount, 0));

  const sheets = [
    { name: w('Projects', 'Obras')[language], rows: [head.projects, ...PROJECTS.map((one): SampleCell[] => [one.name[language], CLIENTS[one.client]?.name ?? null, dateCell(one.start)])] },
    {
      name: w('Invoices', 'Facturas')[language],
      rows: [...title(w('Invoices sent', 'Facturas enviadas')), head.invoices,
        ...invoices.map((one): SampleCell[] => [one.number, date(one.date), project(one.project), client(one.client), money(one.amount), date(one.due), STATUS[statusOf(one)][language], count(daysLate(one))]),
        ...closing(['TOTAL', null, null, null, total(invoices), null, null, null])],
    },
    {
      name: w('Payments', 'Pagos')[language],
      rows: [...title(w('Money received', 'Dinero recibido')), head.payments, ...payments.map((one): SampleCell[] => [date(one.date), one.invoice, money(one.amount), METHODS[one.method]?.[language] ?? null]),
        ...closing([null, 'TOTAL', total(payments), null])],
    },
    {
      name: w('Expenses', 'Gastos')[language],
      rows: [...title(w('What we spent', 'Lo que gastamos')), head.expenses,
        ...expenses.map((one): SampleCell[] => [date(one.date), project(one.project), CATEGORIES[one.category]?.[language] ?? null, messy && random.chance(4) ? `${one.supplier} ` : one.supplier, money(one.amount)]),
        ...closing([null, null, null, 'TOTAL', total(expenses)])],
    },
  ];
  const base = w('tres-vigas-remodeling', 'tres-vigas-remodelaciones')[language];
  return { fileName: `${base}${messy ? w('-messy', '-desordenado')[language] : ''}.xlsx`, sheets };
}
