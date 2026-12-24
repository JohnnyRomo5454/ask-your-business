import type { Concept } from './lexicon.ts';
import type { Item } from './scan.ts';

/** The pieces of a question, and which ones are already explained. What nobody explains was not understood. */
export class Line {
  readonly items: readonly Item[];
  readonly #used = new Set<number>();
  /** Concepts already read, to know that the question talked about them. */
  readonly said = new Set<Concept>();

  constructor(items: readonly Item[]) {
    this.items = items;
  }

  /** An item that is still free. */
  at(index: number): Item | undefined {
    return this.#used.has(index) ? undefined : this.items[index];
  }

  /** The place of the next free item that says something, jumping over words such as "the". */
  next(index: number, jump = 2): number {
    let at = index + 1;
    for (let jumped = 0; jumped < jump; jumped++, at++) {
      if (this.items[at]?.kind !== 'silent') break;
    }
    return at;
  }

  is(index: number, ...concepts: Concept[]): boolean {
    const item = this.at(index);
    if (!item) return false;
    if (item.kind === 'concept') return concepts.includes(item.id);
    return (item.kind === 'value' || item.kind === 'column') && item.also?.kind === 'concept' && concepts.includes(item.also.id);
  }

  use(...indexes: number[]): void {
    for (const index of indexes) {
      const item = this.items[index];
      if (item?.kind === 'concept') this.said.add(item.id);
      this.#used.add(index);
    }
  }

  /** Reads every free item with one of these concepts, and says if there was one. */
  take(...concepts: Concept[]): boolean {
    const found = this.find(...concepts);
    this.use(...found);
    return found.length > 0;
  }

  find(...concepts: Concept[]): number[] {
    return this.items.flatMap((_, index) => (this.is(index, ...concepts) ? [index] : []));
  }

  has(...concepts: Concept[]): boolean {
    return this.find(...concepts).length > 0;
  }

  /** What is left without explanation. */
  rest(): Item[] {
    return this.items.filter((item, index) => !this.#used.has(index) && item.kind !== 'silent');
  }
}
