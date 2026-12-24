import type { Language } from '@ayb/contracts';
import { weekday, type Day } from '@ayb/exact';
import { Random } from './random.ts';
import { count, dateCell, day, FIRST, LAST, moneyCell, monthName, monthOf, typedDate, typedMoney, w, type Sample, type SampleCell, type Words } from './sheet.ts';

export interface CafeSale {
  readonly date: Day;
  readonly hour: number;
  readonly product: number;
  readonly quantity: number;
  readonly total: number;
  readonly cost: number;
  readonly paid: number;
  readonly ticket: number;
}

interface Product {
  readonly name: Words;
  readonly category: Words;
  readonly price: number;
  readonly cost: number;
  readonly weight: number;
}

const DRINKS = w('Drinks', 'Bebidas');
const BAKERY = w('Bakery', 'Panadería');
const KITCHEN = w('Kitchen', 'Cocina');

export const PRODUCTS: readonly Product[] = [
  { name: w('Latte', 'Latte'), category: DRINKS, price: 475, cost: 128, weight: 20 },
  { name: w('Avocado toast', 'Tostada de aguacate'), category: KITCHEN, price: 950, cost: 798, weight: 17 },
  { name: w('Croissant', 'Croissant'), category: BAKERY, price: 350, cost: 119, weight: 15 },
  { name: w('Cappuccino', 'Capuchino'), category: DRINKS, price: 450, cost: 121, weight: 12 },
  { name: w('Americano', 'Americano'), category: DRINKS, price: 325, cost: 58, weight: 11 },
  { name: w('Cold brew', 'Café frío'), category: DRINKS, price: 525, cost: 110, weight: 6 },
  { name: w('Banana bread', 'Pan de banano'), category: BAKERY, price: 400, cost: 132, weight: 7 },
  { name: w('Ham sandwich', 'Sándwich de jamón'), category: KITCHEN, price: 825, cost: 371, weight: 6 },
  { name: w('Orange juice', 'Jugo de naranja'), category: DRINKS, price: 500, cost: 215, weight: 5 },
  { name: w('Green tea', 'Té verde'), category: DRINKS, price: 350, cost: 49, weight: 4 },
];
const AVOCADO = 1;
const CROISSANT = 2;
const COLD_BREW = 5;
const PAID = [w('Card', 'Tarjeta'), w('Cash', 'Efectivo'), w('App', 'App')];

const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
// Eight in the morning is worth more than the last four hours together.
const HOUR_WEIGHTS = [10, 30, 14, 9, 8, 11, 9, 6, 6, 5, 4, 3];
const LAST_WEEK = day('2026-12-07');

export function cafeSales(seed = 4257): CafeSale[] {
  const random = new Random(seed);
  const sales: CafeSale[] = [];
  for (let date = FIRST; date <= LAST; date++) {
    const dayOfWeek = weekday(date);
    const summer = date >= day('2026-06-01') && date <= day('2026-08-31');
    // Tuesdays are slow all year long.
    const tickets = dayOfWeek === 2 ? random.between(8, 11) : dayOfWeek === 0 || dayOfWeek === 6 ? random.between(16, 20) : random.between(14, 18);
    const lines: CafeSale[] = [];
    for (let i = 0; i < tickets; i++) {
      const weights = PRODUCTS.map((product, index) => {
        if (index === COLD_BREW && summer) return product.weight * 4;
        return product.weight;
      });
      const product = random.weighted(weights);
      // The oven broke in the last week: whoever came for a croissant left without it.
      if (product === CROISSANT && date > LAST_WEEK) continue;
      const { price, cost } = PRODUCTS[product] as Product;
      const quantity = random.weighted([0, 62, 26, 8, 4]);
      lines.push({ date, hour: HOURS[random.weighted(HOUR_WEIGHTS)] ?? 8, product, quantity, total: price * quantity, cost: cost * quantity, paid: random.weighted([64, 22, 14]), ticket: 0 });
    }
    lines.sort((a, b) => a.hour - b.hour).forEach((line) => sales.push({ ...line, ticket: 20001 + sales.length }));
  }
  return sales;
}

const HEAD = {
  en: ['Date', 'Hour', 'Product', 'Category', 'Quantity', 'Total', 'Cost', 'Paid with', 'Ticket'],
  es: ['Fecha', 'Hora', 'Producto', 'Categoría', 'Cantidad', 'Total', 'Costo', 'Forma de pago', 'Ticket'],
};

export function cafe(language: Language, messy: boolean): Sample {
  const sales = cafeSales();
  const name = language === 'en' ? 'Sales' : 'Ventas';
  const fileName = language === 'en' ? 'slow-cloud-cafe.xlsx' : 'cafe-nube-lenta.xlsx';
  if (!messy) {
    return { fileName, sheets: [{ name, rows: [HEAD[language], ...sales.map((sale): SampleCell[] => cells(sale, language))] }] };
  }
  const random = new Random(77);
  const rows: SampleCell[][] = [[w('Slow Cloud Café', 'Café Nube Lenta')[language]], [w('Everything we sold, from the till', 'Todo lo vendido, según la caja')[language]], [], HEAD[language].map((title, i) => (i === 2 ? ` ${title} ` : title))];
  let sum = 0;
  sales.forEach((sale, i) => {
    const [, hour = null, product = null, category = null, quantity = null, , cost = null, paid = null, ticket = null] = cells(sale, language);
    const spaced = random.chance(3) && typeof product === 'string' ? `${product} ` : product;
    // Half of the dates were typed by hand, and some amounts too.
    const date = random.chance(50) ? typedDate(sale.date, language) : dateCell(sale.date);
    rows.push([date, hour, spaced, category, quantity, random.chance(30) ? typedMoney(sale.total) : moneyCell(sale.total), cost, paid, ticket]);
    sum += sale.total;
    const next = sales[i + 1];
    if (!next || monthOf(next.date) !== monthOf(sale.date)) {
      rows.push([null, null, `Total ${monthName(sale.date, language)}`, null, null, moneyCell(sum), null, null, null], []);
      sum = 0;
    }
  });
  rows.push([w('Checked by the shift manager. Ask before changing anything.', 'Revisado por la jefa de turno. Preguntar antes de cambiar algo.')[language]]);
  return { fileName: fileName.replace('.xlsx', w('-messy.xlsx', '-desordenado.xlsx')[language]), sheets: [{ name, rows }] };
}

function cells(sale: CafeSale, language: Language): SampleCell[] {
  const product = PRODUCTS[sale.product] as Product;
  return [dateCell(sale.date), count(sale.hour), product.name[language], product.category[language], count(sale.quantity), moneyCell(sale.total), moneyCell(sale.cost), PAID[sale.paid]?.[language] ?? null, count(sale.ticket)];
}

export const CAFE_STORIES = { avocado: AVOCADO, croissant: CROISSANT, coldBrew: COLD_BREW, lastWeek: LAST_WEEK };
