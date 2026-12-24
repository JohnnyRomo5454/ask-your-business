import type { Language } from '@ayb/contracts';
import { weekday, type Day } from '@ayb/exact';
import { Random } from './random.ts';
import { count, dateCell, day, FIRST, LAST, moneyCell, typedDate, typedMoney, w, type Sample, type SampleCell, type Words } from './sheet.ts';

interface Product {
  readonly name: Words;
  readonly category: Words;
  readonly price: number;
  readonly weight: number;
  /** Returns for each 100 orders. */
  readonly returned: number;
}
const TABLE = w('Table', 'Mesa');
const TEXTILE = w('Textiles', 'Textiles');
const HOME = w('Home', 'Hogar');

export const GOODS: readonly Product[] = [
  { name: w('Linen apron', 'Delantal de lino'), category: TEXTILE, price: 3400, weight: 18, returned: 31 },
  { name: w('Ceramic mug', 'Taza de cerámica'), category: TABLE, price: 1800, weight: 24, returned: 4 },
  { name: w('Blue teapot', 'Tetera azul'), category: TABLE, price: 4900, weight: 15, returned: 5 },
  { name: w('Beeswax candle', 'Vela de cera de abeja'), category: HOME, price: 1450, weight: 19, returned: 2 },
  { name: w('Oak tray', 'Bandeja de roble'), category: TABLE, price: 5600, weight: 9, returned: 6 },
  { name: w('Wool throw', 'Manta de lana'), category: TEXTILE, price: 8900, weight: 7, returned: 7 },
  { name: w('Wall hook', 'Gancho de pared'), category: HOME, price: 950, weight: 14, returned: 3 },
];
const APRON = 0;
const TEAPOT = 2;
const CHANNELS = [w('Website', 'Sitio web'), w('Newsletter', 'Boletín'), w('Street fair', 'Feria'), w('Word of mouth', 'Recomendación')];
const NEWSLETTER = 1;
const CITIES = ['Alder Bay', 'Northmere', 'Fennwick', 'Puerto Lirio', 'Costa Verdemar'];
const REASONS = [w('Wrong size', 'Talla equivocada'), w('Arrived broken', 'Llegó roto'), w('Changed their mind', 'Cambió de opinión')];
const FIRST_NAMES = ['Ines', 'Theo', 'Mara', 'Julian', 'Nadia', 'Bruno', 'Celia', 'Hugo', 'Livia', 'Oscar', 'Petra', 'Simon', 'Vera', 'Anton', 'Dalia', 'Ezra'];
const LAST_NAMES = ['Calderwick', 'Montescuro', 'Fairbrook', 'Olmedilla', 'Thistlewood', 'Rivasol', 'Winterlake', 'Pradonuevo'];
export const WHOLESALE = 'Hotel Miralago';
const LAST_WEEK = day('2026-12-07');
/** The day the teapot ran out. */
export const TEAPOT_ENDS = day('2026-10-05');

export interface Order {
  readonly number: string;
  readonly date: Day;
  readonly customer: string;
  readonly product: number;
  readonly quantity: number;
  readonly total: number;
  readonly channel: number;
}
export interface Return {
  readonly date: Day;
  readonly order: string;
  readonly reason: number;
  readonly refund: number;
}
export interface Customer {
  readonly name: string;
  readonly city: string;
  readonly since: Day;
  readonly email: string;
}

export function shopRecords(): { orders: Order[]; returns: Return[]; customers: Customer[] } {
  const random = new Random(2718);
  const customers: Customer[] = [];
  FIRST_NAMES.forEach((first) => LAST_NAMES.forEach((last) => {
    customers.push({ name: `${first} ${last}`, city: CITIES[random.weighted([34, 24, 18, 14, 10])] ?? '', since: FIRST - 30 - random.below(700), email: `${first}.${last}@mail.test`.toLowerCase() });
  }));
  customers.splice(37, 0, { name: WHOLESALE, city: 'Puerto Lirio', since: FIRST - 610, email: 'orders@miralago.test' });

  const orders: Order[] = [];
  const returns: Return[] = [];
  let next = 5001;
  for (let date = FIRST; date <= LAST; date++) {
    const add = (customer: string, product: number, quantity: number, channel: number): void => {
      const order = { number: `P${next++}`, date, customer, product, quantity, total: (GOODS[product]?.price ?? 0) * quantity, channel };
      orders.push(order);
      const back = date + random.between(5, 16);
      if (customer !== WHOLESALE && back <= LAST && random.chance(GOODS[product]?.returned ?? 0)) {
        returns.push({ date: back, order: order.number, reason: product === APRON ? random.weighted([80, 5, 15]) : random.weighted([5, 45, 50]), refund: order.total });
      }
    };
    const saturday = weekday(date) === 6;
    const weights = GOODS.map((product, index) => (index === TEAPOT && date >= TEAPOT_ENDS ? 0 : product.weight));
    const many = saturday ? random.between(1, 2) : random.between(4, 7);
    for (let i = 0; i < many; i++) {
      add(random.pick(customers.filter((one) => one.name !== WHOLESALE)).name, random.weighted(weights), random.weighted([0, 74, 20, 6]), random.weighted([58, 16, 12, 14]));
    }
    // One letter to the readers, and a very good week.
    if (date >= LAST_WEEK) for (let i = 0; i < (saturday ? 1 : 5); i++) add(random.pick(customers.filter((one) => one.name !== WHOLESALE)).name, random.weighted(weights), random.between(1, 2), NEWSLETTER);
    // A hotel buys twice a month, always a lot.
    if ((date - FIRST) % 15 === 4) add(WHOLESALE, random.pick([1, 3, 5]), random.between(18, 30), 3);
  }
  return { orders, returns: returns.sort((a, b) => a.date - b.date), customers };
}

const HEAD = {
  en: { orders: ['Order', 'Date', 'Customer', 'Product', 'Category', 'Quantity', 'Total', 'Channel'], returns: ['Date', 'Order', 'Reason', 'Refund'], customers: ['Name', 'City', 'Customer since', 'Email'] },
  es: { orders: ['Pedido', 'Fecha', 'Cliente', 'Producto', 'Categoría', 'Cantidad', 'Total', 'Canal'], returns: ['Fecha', 'Pedido', 'Motivo', 'Reembolso'], customers: ['Nombre', 'Ciudad', 'Cliente desde', 'Correo'] },
};

export function shop(language: Language, messy: boolean): Sample {
  const { orders, returns, customers } = shopRecords();
  const random = new Random(58);
  const head = HEAD[language];
  const date = (value: Day): SampleCell => (messy && random.chance(40) ? typedDate(value, language) : dateCell(value));
  const money = (cents: number): SampleCell => (messy && random.chance(30) ? typedMoney(cents) : moneyCell(cents));
  const name = (text: string): string => {
    if (!messy) return text;
    if (text === WHOLESALE && random.chance(30)) return 'HOTEL MIRALAGO';
    return random.chance(2) ? ` ${text}` : text;
  };
  const rows = orders.flatMap((one): SampleCell[][] => {
    const product = GOODS[one.product] as Product;
    const row: SampleCell[] = [one.number, date(one.date), name(one.customer), product.name[language], product.category[language], count(one.quantity), money(one.total), CHANNELS[one.channel]?.[language] ?? null];
    // The printed page starts again every 400 orders.
    return messy && Number(one.number.slice(1)) % 400 === 0 ? [row, [], head.orders] : [row];
  });
  const base = w('little-thistle-shop', 'tienda-cardo-chico')[language];
  return {
    fileName: `${base}${messy ? w('-messy', '-desordenado')[language] : ''}.xlsx`,
    sheets: [
      { name: w('Orders', 'Pedidos')[language], rows: [...(messy ? [['Little Thistle · 2026'], []] : []), head.orders, ...rows] },
      { name: w('Returns', 'Devoluciones')[language], rows: [head.returns, ...returns.map((one): SampleCell[] => [date(one.date), one.order, REASONS[one.reason]?.[language] ?? null, money(one.refund)])] },
      { name: w('Customers', 'Clientes')[language], rows: [head.customers, ...customers.map((one): SampleCell[] => [one.name, one.city, dateCell(one.since), one.email])] },
    ],
  };
}

export const SHOP_STORIES = { apron: APRON, teapot: TEAPOT, newsletter: NEWSLETTER, lastWeek: LAST_WEEK };
