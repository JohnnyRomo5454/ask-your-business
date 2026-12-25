import type { Catalog, CatalogColumn, CatalogTable, Role } from '@ayb/contracts';
import { LEXICON, LONGEST_PHRASE, type Concept, type Meaningful } from './lexicon.ts';

export interface Place {
  readonly table: CatalogTable;
  readonly column: CatalogColumn;
}
export interface ValueMatch extends Place {
  readonly value: string;
  /** False when only a part of the name was said. */
  readonly whole: boolean;
}

/** A piece of the question, once it is known what it is. */
export type Item = { readonly text: string; readonly at: number } & (
  | Meaningful
  | { readonly kind: 'value'; readonly matches: readonly ValueMatch[]; /** What it also is, as a common word. */ readonly also: Meaningful | null }
  | { readonly kind: 'column'; readonly places: readonly Place[]; readonly also: Meaningful | null }
  | { readonly kind: 'iso'; readonly day: string }
  | { readonly kind: 'slashed'; readonly first: number; readonly second: number; readonly year: number | null }
  | { readonly kind: 'quarter'; readonly quarter: number }
  | { readonly kind: 'word' }
);

/** Lowercase, without accents, and with spaces where there were symbols. */
export function plain(text: string): string {
  return text
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’'`´]/g, '')
    .replace(/[^\p{L}\p{N}$%.,/:"-]+/gu, ' ')
    .replace(/[.,/:-]/g, (symbol, at: number, all: string) => (/\p{N}/u.test(all.charAt(at - 1)) && /\p{N}/u.test(all.charAt(at + 1)) ? symbol : ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Names compare without symbols and without the plural: "Lattes" and "latte", "canales" and "canal". */
function singular(word: string): string {
  const one = word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word;
  return one.length > 4 && one.endsWith('e') ? one.slice(0, -1) : one;
}
const nameKey = (text: string): string => plain(text).replace(/["$%.,/:-]/g, ' ').split(' ').filter(Boolean).map(singular).join(' ');

/** Words inside a name that say too little to recognize it alone. */
const GENERIC = new Set(['hotel', 'studio', 'supply', 'city', 'desk', 'crew', 'yard', 'cafe', 'coffee', 'pan', 'room', 'sala', 'the', 'and', 'de', 'la', 'el', 'del', 'inc', 'llc', 'sa', 'co', 'total', 'app', 'street', 'mano', 'segundo', 'second', 'word', 'back', 'clinic', 'llego', 'arrived', 'cambio', 'changed', 'mind', 'their', 'shop', 'site']);

export class Names {
  readonly #whole = new Map<string, ValueMatch[]>();
  readonly #parts = new Map<string, ValueMatch[]>();
  readonly #columns = new Map<string, Place[]>();
  /** Every word that can be corrected towards. */
  readonly words = new Set<string>();
  readonly #stems = new Set<string>();

  constructor(catalog: Catalog) {
    const push = <T>(map: Map<string, T[]>, key: string, value: T): void => {
      const list = map.get(key);
      if (list) list.push(value);
      else map.set(key, [value]);
    };
    for (const table of catalog.tables) {
      for (const column of table.columns) {
        push(this.#columns, nameKey(column.name), { table, column });
        for (const word of plain(column.name).split(' ')) if (word.length >= 4) this.words.add(word);
        if (column.role === 'hour') continue;
        for (const value of column.values) {
          const key = nameKey(value);
          if (!key) continue;
          push(this.#whole, key, { table, column, value, whole: true });
          const words = [...new Set(key.split(' '))];
          for (const word of plain(value).split(' ')) if (word.length >= 4) this.words.add(word);
          for (const word of words) {
            if (words.length > 1 && word.length >= 3 && !GENERIC.has(word) && !/^\d+$/.test(word)) push(this.#parts, word, { table, column, value, whole: false });
          }
        }
      }
    }
    // A plural is known when its singular is a name of the file. The plurals of common words are all in the lexicon.
    for (const word of this.words) this.#stems.add(singular(word));
    for (const phrase of LEXICON.keys()) for (const word of phrase.split(' ')) if (word.length >= 4) this.words.add(word);
  }

  value(words: readonly string[]): readonly ValueMatch[] {
    return this.#whole.get(words.map(singular).join(' ')) ?? [];
  }
  part(word: string): readonly ValueMatch[] {
    return this.#parts.get(singular(word)) ?? [];
  }
  column(words: readonly string[]): readonly Place[] {
    return this.#columns.get(words.map(singular).join(' ')) ?? [];
  }
  knows(word: string): boolean {
    return this.words.has(word) || this.#stems.has(singular(word)) || LEXICON.has(word);
  }
}

/** Edits between two words, counting two letters in the wrong order as one. Stops counting after the limit. */
export function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let [before, previous] = [new Array<number>(b.length + 1).fill(0), Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min((previous[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, (before[j - 2] ?? 0) + 1);
      row.push(best);
    }
    [before, previous] = [previous, row];
  }
  return previous[b.length] ?? 0;
}

/** The only known word that is close enough. Two equally close are a doubt, and then there is no correction. */
function correct(word: string, names: Names): string | null {
  const limit = word.length >= 10 ? 2 : word.length >= 4 ? 1 : 0;
  if (limit === 0 || !/^\p{L}+$/u.test(word)) return null;
  let best: { known: string[]; edits: number } = { known: [], edits: limit + 1 };
  for (const known of names.words) {
    // People rarely miss the first letter.
    if (known[0] !== word[0]) continue;
    // In a short word only a letter left out is sure: "mnth" is month, and "cats" is not "cash".
    if (word.length === 4 && known.length !== 5) continue;
    const edits = distance(word, known, limit);
    if (edits < best.edits) best = { known: [known], edits };
    else if (edits === best.edits && edits <= limit) best.known.push(known);
  }
  // Leaving a letter out is the most common mistake: "pasdo" is "pasado", and not "paso".
  const longer = best.known.filter((known) => known.length === word.length + 1);
  const found = longer.length > 0 ? longer : best.known;
  return new Set(found.map(singular)).size === 1 ? (found[0] ?? null) : null;
}

/** Cuts the question in pieces, always taking the longest one that means something. */
export function scan(question: string, names: Names): { items: Item[]; words: string[] } {
  const text = plain(question);
  const tokens = text.match(/"[^"]+"|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\$?\d+(?:[.,:]\d+)*(?:k|am|pm|st|nd|rd|th|%)?(?![\p{L}])|\p{L}[\p{L}\p{N}]*|[%$]/gu) ?? [];
  const words = tokens.map((token) => (/^\p{L}{4,}$/u.test(token) && !names.knows(token) ? (correct(token, names) ?? token) : token));
  const items: Item[] = [];
  for (let at = 0; at < words.length;) {
    const found = longest(words, at, names) ?? single(words[at] ?? '', tokens[at] ?? '');
    items.push({ ...found.item, text: tokens.slice(at, at + found.length).join(' '), at: items.length } as Item);
    at += found.length;
  }
  return { items, words: tokens };
}

type Bare = Item extends infer One ? (One extends Item ? Omit<One, 'text' | 'at'> : never) : never;
/** The words of the grammar that also are the name of a column in many files, with what that column would be. */
const SAME: Partial<Record<Concept, readonly Role[]>> = {
  sales: ['amount', 'paid_amount'], cost: ['cost'], spend: ['amount', 'cost'], units: ['quantity'], hour: ['hour'], overall: ['amount'], orders: ['id'], invoices: ['id'], payments: ['id', 'payment_method'], tickets: ['id'], late: ['days_late'],
  product: ['product'], customer: ['customer'], category: ['category'], project: ['project'], supplier: ['supplier'], channel: ['channel'], place: ['place'], person: ['person'], status: ['status'], reason: ['reason'], payment_method: ['payment_method'], due: ['due_date'], refund: ['amount'],
  which: [], when: [], unit_day: ['date'], unit_week: ['date'], unit_month: ['date'], unit_quarter: ['date'], unit_year: ['date'],
};

/** "Tips" is a column in this file, and not a piece of advice. "Hours" may be the ones worked, and not the time of day. */
function columnWins(places: readonly Place[], meaning: Meaningful): boolean {
  if (meaning.kind === 'silent') return true;
  if (meaning.kind !== 'concept') return false;
  const same = SAME[meaning.id];
  if (same?.length === 0) return false;
  return !same || !places.some((place) => same.includes(place.column.role));
}

interface Found {
  readonly item: Bare;
  readonly length: number;
}

function longest(words: readonly string[], at: number, names: Names): Found | null {
  const first = words[at] ?? '';
  if (first.startsWith('"')) {
    const inside = nameKey(first).split(' ');
    const matches = names.value(inside);
    return { item: matches.length > 0 ? { kind: 'value', matches, also: null } : { kind: 'word' }, length: 1 };
  }
  for (let length = Math.min(LONGEST_PHRASE, words.length - at); length > 0; length--) {
    const piece = words.slice(at, at + length);
    if (piece.some((word) => word.startsWith('"'))) continue;
    const meaning = LEXICON.get(piece.join(' ')) ?? null;
    const matches = names.value(piece);
    if (matches.length > 0) return { item: { kind: 'value', matches, also: meaning }, length };
    const places = names.column(piece);
    if (places.length > 0 && (!meaning || length > 1 || columnWins(places, meaning))) return { item: { kind: 'column', places, also: meaning }, length };
    if (meaning) return { item: meaning, length };
  }
  const parts = names.part(first);
  if (parts.length === 0) return null;
  // "Marlowe Dental" without the LLC: the words that follow may narrow it down.
  let [kept, length] = [parts, 1];
  while (at + length < words.length) {
    const next = names.part(words[at + length] ?? '');
    const both = kept.filter((one) => next.some((other) => other.value === one.value && other.column === one.column));
    if (both.length === 0) break;
    kept = both;
    length++;
  }
  return { item: { kind: 'value', matches: kept, also: null }, length };
}

function single(word: string, original: string): Found {
  const one = (item: Bare): Found => ({ item, length: 1 });
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(word);
  if (iso) return one({ kind: 'iso', day: `${iso[1]}-${iso[2]?.padStart(2, '0')}-${iso[3]?.padStart(2, '0')}` });
  const slashed = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(word);
  if (slashed) {
    const year = slashed[3] ? Number(slashed[3]) : null;
    return one({ kind: 'slashed', first: Number(slashed[1]), second: Number(slashed[2]), year: year !== null && year < 100 ? 2000 + year : year });
  }
  const quarter = /^[qt]([1-4])$/.exec(word);
  if (quarter) return one({ kind: 'quarter', quarter: Number(quarter[1]) });
  if (/^\$?\d/.test(word)) return one({ kind: 'number', digits: word });
  return original === '%' ? one({ kind: 'concept', id: 'share' satisfies Concept }) : one(original === '$' ? { kind: 'silent' } : { kind: 'word' });
}
