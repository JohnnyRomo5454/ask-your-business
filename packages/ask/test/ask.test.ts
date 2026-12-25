import { Catalog, Reply, type Language } from '@ayb/contracts';
import { catalogOf, understand } from '@ayb/meaning';
import { SAMPLE_IDS, type SampleId } from '@ayb/samples';
import { readFile } from '@ayb/table';
import { writeCsv } from '@ayb/writer';
import { describe, expect, it } from 'vitest';
import { answerWithRules, rulesPlanner, suggest } from '../src/index.ts';
import { distance } from '../src/scan.ts';
import { brief, briefReply } from './brief.ts';
import { readCases, score } from './evals/read.ts';
import { ask, catalog, TODAY } from './worlds.ts';

describe('the 300 questions', () => {
  it.each(['en', 'es'] as const)('in %s: nothing wrong is said with confidence', (language) => {
    const cases = readCases(language, language);
    expect(cases.length).toBeGreaterThanOrEqual(150);
    const result = score(cases, (one, previous) => ask(one.world, language, one.text, previous), briefReply);
    expect(result.wrong.map((one) => `${one.case.line} ${one.case.text}: ${one.got}`)).toEqual([]);
    expect(result.confident).toBe(0);
    expect(result.exact / result.answerable).toBeGreaterThanOrEqual(0.95);
    expect(result.refusable).toBeGreaterThanOrEqual(30);
  });
});

describe('the 60 questions of somebody else', () => {
  it('never get a wrong answer said with confidence, and do not get worse than the first run of docs/evals.md', () => {
    let exact = 0;
    for (const language of ['en', 'es'] as const) {
      const result = score(readCases(`fresh-${language}`, language), (one, previous) => ask(one.world, language, one.text, previous), briefReply);
      expect(result.confident).toBe(0);
      exact += result.exact;
    }
    expect(exact).toBeGreaterThanOrEqual(33);
  });
});

describe('the 150 questions of the last review', () => {
  it.each(['en', 'es'] as const)('in %s: what was answered then is still answered the same', (language) => {
    const result = score(readCases(`review-${language}`, language), (one) => ask(one.world, language, one.text), briefReply);
    expect(result.wrong.map((one) => `${one.case.text}: ${one.got}`)).toEqual([]);
  });
});

describe('the common questions of an owner', () => {
  it.each(['en', 'es'] as const)('in %s: what was answered then is still answered the same', (language) => {
    const result = score(readCases(`common-${language}`, language), (one, previous) => ask(one.world, language, one.text, previous), briefReply);
    expect(result.wrong.map((one) => `${one.case.text}: ${one.got}`)).toEqual([]);
  });
});

/** In the review, these got the answer to another question, said with confidence. */
describe('questions that were taken for another one', () => {
  it.each<[SampleId, Language, string, string]>([
    ['builder', 'en', 'crew a vs crew b, who have we paid more', 'sum exp.amount; by exp.supplier; where exp.supplier=Crew A|Crew B; limit 5'],
    ['builder', 'en', 'how many invoices got paid late', 'count inv; where inv.late 1.. & inv.status=Paid'],
    ['builder', 'en', 'who have we paid the most', 'sum exp.amount; by exp.supplier; limit 1'],
    ['builder', 'en', 'who has paid us the most', 'sum pay.amount; by inv.client; limit 1'],
    ['builder', 'en', 'how much money came in from Marlowe Dental', 'sum pay.amount; where inv.client=Marlowe Dental LLC'],
    ['shop', 'en', 'who have we paid the most', 'cannot missing'],
    ['shop', 'en', 'how many people bought in november', 'count_distinct ord.customer; time ord.date 2026-11-01..2026-11-30'],
    ['shop', 'es', 'cuánta gente compró en noviembre', 'count_distinct ord.customer; time ord.date 2026-11-01..2026-11-30'],
    ['cafe', 'en', 'how many people came in november', 'cannot missing'],
    ['shop', 'es', 'quien es el que mas cosas nos devuelve', 'count ret; by ord.customer; limit 1'],
    ['cafe', 'es', 'cuantos latte vendimos y cuanta plata fue', 'ask {sum qty; where product=Latte} {sum total; where product=Latte}'],
    ['builder', 'en', 'how many invoices in june and how much money', 'ask {count inv; time inv.date 2026-06-01..2026-06-30} {sum inv.amount; time inv.date 2026-06-01..2026-06-30}'],
  ])('%s, %s: %s', (id, language, text, expected) => expect(briefReply(ask(id, language, text))).toBe(expected));

  it('a percentage of each part is the amounts, shown over the whole', () => {
    expect(briefReply(ask('cafe', 'en', 'percentage of sales by category'))).toBe('sum total; by category; share');
    expect(briefReply(ask('cafe', 'es', '¿Qué porcentaje de las ventas es cada producto?'))).toBe('sum total; by product; share');
    expect(briefReply(ask('cafe', 'en', 'what percent of drinks sales was each product in November'))).toBe('sum total; by product; where category=Drinks; time date 2026-11-01..2026-11-30; share');
    expect(briefReply(ask('builder', 'es', '¿qué porcentaje de los gastos es cada categoría?'))).toBe('sum exp.amount; by exp.category; share');
    // A margin is already a percentage, and nobody has a part of it.
    expect(briefReply(ask('cafe', 'en', 'percentage of profit by product'))).not.toContain('share');
  });

  it('two groups of days are not added up as one', () => {
    expect(briefReply(ask('cafe', 'es', 'ventas entre semana y el fin de semana'))).toBe('cannot not_supported');
    expect(briefReply(ask('cafe', 'en', 'weekends vs weekdays sales'))).not.toMatch(/^sum/);
  });
});

describe('questions that look like another one', () => {
  it.each<[SampleId, string, string]>([
    ['shop', 'customers with more than $500', 'cannot not_supported'],
    ['shop', 'customers who bought more than once', 'cannot unknown_word'],
    ['builder', 'clientes que deben más de 5000', 'cannot not_supported'],
    ['builder', 'how much do we owe', 'cannot missing'],
    ['builder', 'paid vs unpaid invoices', 'cannot not_supported'],
    ['builder', 'profit this month', '(sum inv.amount - sum exp.amount); time inv.date+exp.date month 0..0'],
    ['builder', 'how much did we pay Copperline Wood', 'sum exp.amount; where exp.supplier=Copperline Wood'],
    ['cafe', 'best and worst product', 'ask {sum total; by product; limit 1} {sum total; by product; sort value asc; limit 1}'],
    ['cafe', 'sales between 2025 and 2026', 'sum total; time date 2025-01-01..2026-12-31'],
    ['cafe', 'sales between $10 and $20', 'sum total; where total 10..20'],
    ['cafe', 'sales by week last month', 'sum total; by date:week; time date month -1..-1'],
    ['cafe', 'break sales down by hour', 'sum total; by hour'],
    ['cafe', 'average sales by weekday', 'sum total / count_distinct date; by date:weekday'],
    ['shop', 'customers by city', 'count cus; by cus.city'],
    ['cafe', 'ventas del 1 al 15 de marzo', 'sum total; time date 2026-03-01..2026-03-15'],
    ['cafe', 'sales not in march', 'cannot not_supported'],
  ])('%s: %s', (id, text, expected) => expect(briefReply(ask(id, 'en', text))).toBe(expected));
});

/** A small file made for one doubt. */
function world(rows: string[][]): Catalog {
  const outcome = readFile(writeCsv(rows), 'things.csv');
  if (!outcome.ok) throw new Error(outcome.problem);
  return Catalog.parse(catalogOf(outcome.data, understand(outcome.data)));
}
const say = (text: string, own: Catalog, language: Language = 'en') => answerWithRules({ text, language, catalog: own, today: '2026-06-15', previous: null });

describe('names that are also common words', () => {
  const own = world([['Date', 'Product', 'Customer', 'Quantity', 'Total'], ['2026-05-02', 'Mayo', 'Rosa', '2', '$5.00'], ['2026-05-03', 'Rosa', 'Total', '1', '$7.00'], ['2026-06-03', 'May', 'Abril', '1', '$9.00'], ['2026-06-04', 'Paid', 'Best', '3', '$2.00']]);

  it('asks whether Mayo is the month or the product', () => {
    const reply = say('ventas de mayo', own, 'es');
    expect(briefReply(reply)).toBe('ask {sum things.total; time things.date 2026-05-01..2026-05-31} {sum things.total; where things.product=Mayo}');
    expect(reply.kind === 'clarify' && reply.choices.map((choice) => choice.label)).toEqual(['El mes: mayo de 2026', 'Producto: Mayo']);
  });
  it('takes the month when the sentence says so', () => {
    expect(briefReply(say('¿Cuánto vendí en mayo?', own, 'es'))).toBe('sum things.total; time things.date 2026-05-01..2026-05-31');
  });
  it('asks which Rosa', () => {
    const reply = say('sales of Rosa', own);
    expect(briefReply(reply)).toMatch(/^ask \{.*product=Rosa\} \{.*customer=Rosa\}$/);
  });
  it('knows that "total sales" is not a customer, and that "sales of Total" is', () => {
    expect(briefReply(say('total sales', own))).toBe('sum things.total');
    expect(briefReply(say('sales of Total', own))).toBe('sum things.total; where things.customer=Total');
    expect(briefReply(say('sales of "Best"', own))).toBe('sum things.total; where things.customer=Best');
  });
});

describe('files of other kinds', () => {
  const gym = world([['Socio', 'Plan', 'Fecha de pago', 'Monto', 'Sede'], ['Ana Ríos', 'Mensual', '2026-05-02', '$30', 'Norte'], ['Luis Paz', 'Anual', '2026-05-12', '$300', 'Sur'], ['Eva Mora', 'Mensual', '2026-06-05', '$30', 'Sur']]);
  const salon = world([['Date', 'Service', 'Stylist', 'Price', 'Tip', 'Duration'], ['2026-05-02', 'Haircut', 'Mia', '$40', '$5', '45'], ['2026-05-12', 'Color', 'Mia', '$120', '$20', '120'], ['2026-06-05', 'Beard trim', 'Leo', '$20', '$2', '15']]);
  const hours = world([['Empleado', 'Fecha', 'Horas', 'Proyecto'], ['Ana', '2026-06-01', '8', 'Web'], ['Luis', '2026-06-01', '6', 'App'], ['Ana', '2026-06-02', '7', 'App']]);
  it.each<[string, Catalog, string, string]>([
    ['gym', gym, 'ingresos del plan anual', 'sum things.monto; where things.plan=Anual'],
    ['gym', gym, '¿cuántos socios tengo?', 'count_distinct things.socio'],
    ['gym', gym, 'ingresos por sede en mayo', 'sum things.monto; by things.sede; time things.fecha_de_pago 2026-05-01..2026-05-31'],
    ['salon', salon, 'tips by stylist', 'sum things.tip; by things.stylist'],
    ['salon', salon, 'average duration by service', 'average things.duration; by things.service'],
    ['salon', salon, 'most expensive service', 'average things.price; by things.service; limit 1'],
    ['salon', salon, 'who sells the most', 'sum things.price; by things.stylist; limit 1'],
    ['hours', hours, 'horas por proyecto', 'sum things.horas; by things.proyecto'],
    ['hours', hours, '¿quién trabajó más horas?', 'sum things.horas; by things.empleado; limit 1'],
    ['hours', hours, 'ventas por mes', 'cannot missing'],
  ])('%s', (_name, own, text, expected) => expect(briefReply(say(text, own, own === salon ? 'en' : 'es'))).toBe(expected));

  it('get suggestions made with their own columns', () => {
    expect(suggest(hours, 'es', '2026-06-15').map((choice) => choice.label)).toEqual(['Horas por empleado', 'Horas por proyecto']);
  });
});

describe('names said by half', () => {
  const own = world([['Date', 'Customer', 'Total'], ['2026-05-02', 'Ines Vale', '$5.00'], ['2026-05-03', 'Ines Roble', '$7.00'], ['2026-05-03', 'Marlow Dental LLC', '$7.00']]);
  it('are enough when only one has it, and a question when two do', () => {
    expect(briefReply(say('sales to marlow', own))).toBe('sum things.total; where things.customer=Marlow Dental LLC');
    expect(briefReply(say('sales to Ines', own))).toBe('ask {sum things.total; where things.customer=Ines Roble} {sum things.total; where things.customer=Ines Vale}');
  });
});

describe('languages', () => {
  it('answers in the language of the question, also when it changes in the middle', () => {
    const own = catalog('cafe', 'es');
    const next = (text: string, language: Language, before: Reply | null) => answerWithRules({ text, language, catalog: own, today: TODAY, previous: before?.kind === 'plan' ? before.plan : null });
    const first = next('¿Cuánto vendí en marzo?', 'es', null);
    const second = next('and how much in April?', 'es', first);
    const third = next('¿y por producto?', 'en', second);
    expect([first.language, second.language, third.language]).toEqual(['es', 'en', 'es']);
    expect(briefReply(third)).toBe('sum total; by product; time date 2026-04-01..2026-04-30');
  });
  it('keeps the one of the screen when the words do not tell', () => {
    expect([ask('cafe', 'en', 'latte').language, ask('cafe', 'es', 'latte').language]).toEqual(['en', 'es']);
  });
  it('understands both languages over the same file', () => {
    expect(briefReply(ask('shop', 'en', 'ventas por ciudad el mes pasado'))).toBe('sum ord.total; by cus.city; time ord.date month -1..-1');
    expect(briefReply(ask('shop', 'es', 'sales by city last month'))).toBe('sum ord.total; by cus.city; time ord.date month -1..-1');
  });
});

describe('what the person gets back', () => {
  it('always has the shape of a reply, and never more than three choices', () => {
    for (const language of ['en', 'es'] as const) {
      for (const one of readCases(language, language)) expect(Reply.safeParse(ask(one.world, language, one.text)).error).toBeUndefined();
    }
  });
  it('a "no" names the thing, and offers two questions that do have an answer', () => {
    const reply = ask('cafe', 'en', 'how many unicorns did we sell');
    expect(reply).toMatchObject({ kind: 'cannot', reason: 'unknown_word', text: 'I do not know what “unicorns” is in your file.' });
    expect(reply.kind === 'cannot' && reply.choices).toHaveLength(2);
  });
  it('says from when to when the file goes', () => {
    const reply = ask('cafe', 'es', 'ventas de 2019');
    expect(reply.kind === 'cannot' && reply.text).toBe('Tu archivo va del 1 de diciembre de 2025 al 13 de diciembre de 2026. Fuera de eso no hay nada.');
  });
  it('never throws, whatever it is', async () => {
    for (const text of ['', ' ', '???', '%', '$', '"', '""', '"latte', "'; DROP TABLE", '1/2/3/4', '99/99/9999', '2026-02-31', 'x'.repeat(500), 'by by by', 'top', 'last', 'between and', 'vs', '👍', 'من هو أفضل عميل', 'sales '.repeat(80), 'top 0 products', 'sales over $', 'last 999 years', 'hace 0 días', '__proto__', 'constructor by month']) {
      for (const id of SAMPLE_IDS) {
        const reply = await rulesPlanner.plan({ text, language: 'en', catalog: catalog(id, 'en'), today: TODAY, previous: null });
        expect(Reply.safeParse(reply).error).toBeUndefined();
      }
    }
  });
});

describe('suggested questions', () => {
  it.each(SAMPLE_IDS.flatMap((id) => (['en', 'es'] as const).map((language) => [id, language] as const)))('%s in %s: at least six, and each one means what it says', (id, language) => {
    const own = catalog(id, language);
    const choices = suggest(own, language, TODAY);
    expect(choices.length).toBeGreaterThanOrEqual(6);
    for (const { label, plan } of choices) expect(briefReply(ask(id, language, label))).toBe(brief(plan));
  });
  it('do not promise what the file does not have', () => {
    const own = world([['Name', 'City'], ['Ana', 'Lima'], ['Luis', 'Quito']]);
    expect(suggest(own, 'en', TODAY)).toEqual([]);
  });
});

describe('distance', () => {
  it('counts two letters in the wrong order as one mistake', () => {
    expect([distance('gastso', 'gastos', 2), distance('latte', 'latte', 2), distance('lat', 'latte', 2), distance('abc', 'abcde', 1)]).toEqual([1, 0, 2, 2]);
  });
});
