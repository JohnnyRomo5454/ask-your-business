import { readFileSync } from 'node:fs';
import type { Language, Reply } from '@ayb/contracts';
import type { SampleId } from '@ayb/samples';

export interface Case {
  readonly line: number;
  readonly world: SampleId;
  readonly language: Language;
  readonly text: string;
  readonly follows: boolean;
  readonly expected: string;
}

const WORLDS: Record<string, SampleId> = { cafe: 'cafe', builder: 'builder', obra: 'builder', shop: 'shop', tienda: 'shop' };

/** Reads a list of questions with the plan they must give. */
export function readCases(name: string, language: Language): Case[] {
  const file = readFileSync(new URL(`${name}.txt`, import.meta.url), 'utf8');
  return file.split('\n').flatMap((text, index) => {
    const match = /^(\w+): (> )?(.+) => (.+)$/.exec(text);
    if (!match) {
      if (text && !text.startsWith('#')) throw new Error(`${name}.txt:${index + 1} is not a case`);
      return [];
    }
    const world = WORLDS[match[1] ?? ''];
    if (!world) throw new Error(`${name}.txt:${index + 1}: which business?`);
    return [{ line: index + 1, world, language, text: match[3] ?? '', follows: Boolean(match[2]), expected: match[4] ?? '' }];
  });
}

export interface Score {
  readonly wrong: { readonly case: Case; readonly got: string }[];
  /** Said with confidence and wrong: a plan that is not the expected one. The worst that can happen. */
  readonly confident: number;
  readonly answerable: number;
  readonly exact: number;
  readonly refusable: number;
  readonly refused: number;
}

export function score(cases: readonly Case[], ask: (one: Case, previous: Reply | null) => Reply, write: (reply: Reply) => string): Score {
  let previous: Reply | null = null;
  const wrong: { case: Case; got: string }[] = [];
  let [confident, answerable, exact, refusable, refused] = [0, 0, 0, 0, 0];
  for (const one of cases) {
    const reply = ask(one, one.follows ? previous : null);
    previous = reply;
    const got = write(reply);
    const doubtful = /^(?:ask|cannot)/.test(one.expected);
    if (doubtful) refusable++;
    else answerable++;
    if (got === one.expected) {
      if (doubtful) refused++;
      else exact++;
    } else {
      wrong.push({ case: one, got });
      if (reply.kind === 'plan') confident++;
    }
  }
  return { wrong, confident, answerable, exact, refusable, refused };
}
