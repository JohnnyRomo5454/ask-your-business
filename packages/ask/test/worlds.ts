import type { Catalog, Language, Reply } from '@ayb/contracts';
import { catalogOf, understand } from '@ayb/meaning';
import { makeSample, type SampleId } from '@ayb/samples';
import { readFile } from '@ayb/table';
import { writeXlsx } from '@ayb/writer';
import { answerWithRules } from '../src/index.ts';

export const TODAY = '2026-12-13';
const known = new Map<string, Catalog>();

export function catalog(id: SampleId, language: Language): Catalog {
  const key = `${id} ${language}`;
  const ready = known.get(key);
  if (ready) return ready;
  const outcome = readFile(writeXlsx(makeSample(id, language).sheets), 'sample.xlsx');
  if (!outcome.ok) throw new Error(outcome.problem);
  const made = catalogOf(outcome.data, understand(outcome.data));
  known.set(key, made);
  return made;
}

export function ask(id: SampleId, language: Language, text: string, previous: Reply | null = null): Reply {
  return answerWithRules({ text, language, catalog: catalog(id, language), today: TODAY, previous: previous?.kind === 'plan' ? previous.plan : null });
}
