import type { CannotReason, Language, Role, TimeRange } from '@ayb/contracts';
import { addMonths, endOf, parseIso, startOf, toYmd, type Day } from '@ayb/exact';
import { daysOf } from './time.ts';

export type Both = Readonly<Record<Language, string>>;
export const both = (en: string, es: string): Both => ({ en, es });

const MONTHS: Record<Language, readonly string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
};

export function sayDay(day: Day, language: Language): string {
  const { year, month, day: d } = toYmd(day);
  const name = MONTHS[language][month - 1] ?? '';
  return language === 'en' ? `${name} ${d}, ${year}` : `${d} de ${name} de ${year}`;
}

export function sayRange(range: TimeRange, today: Day): Both {
  const { from, to } = daysOf(range, today);
  const { year, month } = toYmd(from);
  if (from === to) return both(sayDay(from, 'en'), sayDay(from, 'es'));
  if (startOf(from, 'year', 1) === from && endOf(from, 'year', 1) === to) return both(`the year ${year}`, `el año ${year}`);
  if (startOf(from, 'month', 1) === from && addMonths(from, 1) - 1 === to) return both(`${MONTHS.en[month - 1]} ${year}`, `${MONTHS.es[month - 1]} de ${year}`);
  return both(`${sayDay(from, 'en')} to ${sayDay(to, 'en')}`, `del ${sayDay(from, 'es')} al ${sayDay(to, 'es')}`);
}

export const isoDay = (iso: string | null): Day | null => (iso === null ? null : parseIso(iso));

export const ROLE_NAMES: Partial<Record<Role, Both>> = {
  product: both('product', 'producto'), customer: both('customer', 'cliente'), category: both('category', 'categoría'), project: both('project', 'obra'), supplier: both('supplier', 'proveedor'),
  channel: both('channel', 'canal'), place: both('city', 'ciudad'), person: both('employee', 'empleado'), status: both('status', 'estado'), reason: both('reason', 'motivo'),
  payment_method: both('payment method', 'forma de pago'), hour: both('hour', 'hora'), cost: both('cost', 'costo'), quantity: both('quantity', 'cantidad'), days_late: both('days late', 'días de atraso'),
  amount: both('amount', 'monto'), date: both('date', 'fecha'), due_date: both('due date', 'vencimiento'),
};


/** Why not, in one sentence that helps. `about` is the word or the thing it is about. */
export function sayCannot(reason: CannotReason, about: string, language: Language): string {
  const said: Record<CannotReason, Both> = {
    prediction: both('I only know what is in your file, so I cannot say what will happen. I can show how it has been going.', 'Solo sé lo que hay en tu archivo, así que no puedo decir qué va a pasar. Puedo mostrarte cómo ha ido.'),
    advice: both('I do not give advice. I can show you the numbers to decide with.', 'No doy consejos. Puedo mostrarte los números para que decidas.'),
    why: both('Your file does not say why. I can show what changed the most.', 'Tu archivo no dice por qué. Puedo mostrarte qué cambió más.'),
    order: both('I only answer questions about your file. I do not follow orders, and I never change it.', 'Solo contesto preguntas sobre tu archivo. No sigo órdenes ni lo cambio.'),
    unknown_word: both(`I do not know what “${about}” is in your file.`, `No sé qué es «${about}» en tu archivo.`),
    missing: both(`Your file has nothing about “${about}”. To answer, it would need a column with it.`, `Tu archivo no tiene nada sobre «${about}». Para contestar haría falta una columna con eso.`),
    not_connected: both(`Your file does not say how this connects with ${about}.`, `Tu archivo no dice cómo se une esto con ${about}.`),
    out_of_range: both(`Your file goes ${about}. There is nothing outside of that.`, `Tu archivo va ${about}. Fuera de eso no hay nada.`),
    not_supported: both(`I cannot answer that yet: ${about}.`, `Eso todavía no lo puedo contestar: ${about}.`),
    not_a_question: both('Ask me something about your file.', 'Pregúntame algo sobre tu archivo.'),
    unavailable: both('I could not answer right now. Try again in a moment.', 'No pude contestar en este momento. Intenta de nuevo en un rato.'),
  };
  return said[reason][language];
}
