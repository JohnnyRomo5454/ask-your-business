import { weekday } from '@ayb/exact';
import { builderRecords, CLIENTS, daysLate, PROJECTS } from '../src/builder.ts';
import { CAFE_STORIES, cafeSales, PRODUCTS } from '../src/cafe.ts';
import { typedMoney } from '../src/sheet.ts';
import { SHOP_STORIES, shopRecords, TEAPOT_ENDS, WHOLESALE } from '../src/shop.ts';

export const sum = <T>(list: readonly T[], value: (item: T) => number): number => list.reduce((total, item) => total + value(item), 0);
export function totals<T>(list: readonly T[], key: (item: T) => string | number, value: (item: T) => number): [string | number, number][] {
  const found = new Map<string | number, number>();
  for (const item of list) found.set(key(item), (found.get(key(item)) ?? 0) + value(item));
  return [...found].sort((a, b) => b[1] - a[1]);
}
/** One decimal, for the documentation. */
const percent = (part: number, whole: number): string => `${(Math.round((part * 1000) / whole) / 10).toFixed(1)}%`;

/** The hidden stories, counted straight from the generator, without our engine in between. */
export function facts() {
  const sales = cafeSales();
  const byProduct = totals(sales, (one) => one.product, (one) => one.total);
  const profit = totals(sales, (one) => one.product, (one) => one.total - one.cost);
  const avocado = sales.filter((one) => one.product === CAFE_STORIES.avocado);
  const total = sum(sales, (one) => one.total);
  const byDay = totals(sales, (one) => weekday(one.date), (one) => one.total);
  const daysOf = (day: number): number => new Set(sales.filter((one) => weekday(one.date) === day).map((one) => one.date)).size;
  const averages = byDay.map(([day, amount]) => ({ day: Number(day), average: Math.round(amount / daysOf(Number(day))) })).sort((a, b) => a.average - b.average);
  const eight = sum(sales.filter((one) => one.hour === 8), (one) => one.total);
  const afternoon = sum(sales.filter((one) => one.hour >= 15), (one) => one.total);
  const week = <T extends { date: number }>(list: readonly T[], back: number): T[] => list.filter((one) => one.date >= CAFE_STORIES.lastWeek - 7 * back && one.date < CAFE_STORIES.lastWeek - 7 * back + 7);
  const croissants = [0, 1].map((back) => sum(week(sales, back).filter((one) => one.product === CAFE_STORIES.croissant), (one) => one.total));
  const weeks = [0, 1].map((back) => sum(week(sales, back), (one) => one.total));

  const { invoices, payments, expenses } = builderRecords();
  const late = CLIENTS.map((client, index) => {
    const own = invoices.filter((one) => one.client === index);
    return { name: client.name, average: sum(own, daysLate) / own.length };
  }).sort((a, b) => b.average - a.average);
  const paid = new Map(totals(payments, (one) => one.invoice, (one) => one.amount));
  const owed = totals(invoices, (one) => CLIENTS[one.client]?.name ?? '', (one) => one.amount - (paid.get(one.number) ?? 0)).filter(([, amount]) => amount > 0);
  const projects = PROJECTS.map((project, index) => ({
    name: project.name.en,
    invoiced: sum(invoices.filter((one) => one.project === index), (one) => one.amount),
    spent: sum(expenses.filter((one) => one.project === index), (one) => one.amount),
  }));
  const losing = projects.filter((one) => one.spent > one.invoiced);
  const wood = [0, 1].map((back) => sum(week(expenses, back).filter((one) => one.supplier === 'Copperline Wood'), (one) => one.amount));
  const spent = [0, 1].map((back) => sum(week(expenses, back), (one) => one.amount));

  const { orders, returns } = shopRecords();
  const productOf = new Map(orders.map((one) => [one.number, one.product]));
  const aprons = orders.filter((one) => one.product === SHOP_STORIES.apron).length;
  const apronReturns = returns.filter((one) => productOf.get(one.order) === SHOP_STORIES.apron);
  const newsletter = [0, 1].map((back) => sum(week(orders, back).filter((one) => one.channel === SHOP_STORIES.newsletter), (one) => one.total));
  const shopWeeks = [0, 1].map((back) => sum(week(orders, back), (one) => one.total));
  const hotel = sum(orders.filter((one) => one.customer === WHOLESALE), (one) => one.total);
  const shopTotal = sum(orders, (one) => one.total);
  const teapots = orders.filter((one) => one.product === SHOP_STORIES.teapot);
  const beforeOctober = totals(orders.filter((one) => one.date < TEAPOT_ENDS && one.customer !== WHOLESALE), (one) => one.product, (one) => one.total);

  return {
    sales, invoices, payments, expenses, orders, returns, byProduct, profit, averages, eight, afternoon, croissants, weeks, late, owed, losing, wood, spent, aprons, apronReturns, newsletter, shopWeeks, hotel, shopTotal, teapots, beforeOctober, total,
    lines: {
      cafe: [
        `Avocado toast sells the most, ${typedMoney(byProduct[0]?.[1] ?? 0)}, and only ${typedMoney(sum(avocado, (one) => one.total - one.cost))} stays: a margin of ${percent(sum(avocado, (one) => one.total - one.cost), sum(avocado, (one) => one.total))}. In profit it is number ${profit.findIndex(([product]) => product === CAFE_STORIES.avocado) + 1} of ${PRODUCTS.length}.`,
        `Tuesday is the weakest day: ${typedMoney(averages[0]?.average ?? 0)} on average. The next one makes ${typedMoney(averages[1]?.average ?? 0)}.`,
        `Eight in the morning brings ${typedMoney(eight)}, ${percent(eight, total)} of everything, more than from three in the afternoon to closing time (${typedMoney(afternoon)}).`,
        `In the last week sales went from ${typedMoney(weeks[1] ?? 0)} to ${typedMoney(weeks[0] ?? 0)}. Croissants went from ${typedMoney(croissants[1] ?? 0)} to ${typedMoney(croissants[0] ?? 0)}: ${percent((croissants[1] ?? 0) - (croissants[0] ?? 0), (weeks[1] ?? 0) - (weeks[0] ?? 0))} of the fall.`,
      ],
      builder: [
        `${late[0]?.name} pays ${late[0]?.average.toFixed(1)} days late on average. The next one, ${late[1]?.name}, ${late[1]?.average.toFixed(1)}.`,
        `${losing[0]?.name} was invoiced at ${typedMoney(losing[0]?.invoiced ?? 0)} and cost ${typedMoney(losing[0]?.spent ?? 0)}. It is the only project that lost money.`,
        `${owed[0]?.[0]} owes ${typedMoney(owed[0]?.[1] ?? 0)}, ${percent(owed[0]?.[1] ?? 0, sum(owed, ([, amount]) => amount))} of the ${typedMoney(sum(owed, ([, amount]) => amount))} still to be collected.`,
        `In the last week expenses went from ${typedMoney(spent[1] ?? 0)} to ${typedMoney(spent[0] ?? 0)}. Copperline Wood went from ${typedMoney(wood[1] ?? 0)} to ${typedMoney(wood[0] ?? 0)}.`,
      ],
      shop: [
        `The linen apron comes back ${apronReturns.length} times out of ${aprons} orders, ${percent(apronReturns.length, aprons)}. The rest, ${percent(returns.length - apronReturns.length, orders.length - aprons)}. In ${apronReturns.filter((one) => one.reason === 0).length} of the ${apronReturns.length} the size was wrong.`,
        `${WHOLESALE} is one customer of 129 and ${percent(hotel, shopTotal)} of the sales: ${typedMoney(hotel)} of ${typedMoney(shopTotal)}.`,
        `The blue teapot sold ${typedMoney(sum(teapots, (one) => one.total))} and has not sold one since 4 October 2026.`,
        `In the last week sales went from ${typedMoney(shopWeeks[1] ?? 0)} to ${typedMoney(shopWeeks[0] ?? 0)}. The newsletter went from ${typedMoney(newsletter[1] ?? 0)} to ${typedMoney(newsletter[0] ?? 0)}.`,
      ],
    },
  };
}
