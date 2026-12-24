import type { Choice, Language, Reply } from '@ayb/contracts';
import { createEngine, type Engine } from '@ayb/engine';
import { catalogOf, understand } from '@ayb/meaning';
import { makeSample, SAMPLE_IDS, type SampleId } from '@ayb/samples';
import { readFile } from '@ayb/table';
import { writeXlsx } from '@ayb/writer';
import { describe, expect, it } from 'vitest';
import { suggest } from '../src/index.ts';
import { readCases } from './evals/read.ts';
import { ask, TODAY } from './worlds.ts';

const engines = new Map<string, Engine>();
function engine(id: SampleId, language: Language): Engine {
  const key = `${id} ${language}`;
  let ready = engines.get(key);
  if (!ready) {
    const outcome = readFile(writeXlsx(makeSample(id, language).sheets), 'sample.xlsx');
    if (!outcome.ok) throw new Error(outcome.problem);
    engines.set(key, (ready = createEngine(outcome.data, understand(outcome.data).joins)));
  }
  return ready;
}

describe('every plan runs', () => {
  it.each(['en', 'es', 'fresh-en', 'fresh-es', 'review-en', 'review-es'])('of %s: also the ones behind each choice', (name) => {
    const language = name.endsWith('es') ? 'es' as const : 'en' as const;
    let previous: Reply | null = null;
    for (const one of readCases(name, language)) {
      const reply = ask(one.world, language, one.text, one.follows ? previous : null);
      previous = reply;
      const plans = reply.kind === 'plan' ? [reply.plan] : reply.choices.map((choice) => choice.plan);
      for (const plan of plans) {
        const ran = engine(one.world, language).run(plan, TODAY);
        if (!ran.ok) throw new Error(`${one.text}: ${JSON.stringify(ran.problems)}`);
      }
    }
  });

  it.each(SAMPLE_IDS.flatMap((id) => (['en', 'es'] as const).map((language) => [id, language] as const)))('the suggestions of %s in %s have something to tell', (id, language) => {
    const { catalog } = (() => {
      const outcome = readFile(writeXlsx(makeSample(id, language).sheets), 'sample.xlsx');
      if (!outcome.ok) throw new Error(outcome.problem);
      return { catalog: catalogOf(outcome.data, understand(outcome.data)) };
    })();
    for (const { label, plan } of suggest(catalog, language, TODAY) satisfies Choice[]) {
      const ran = engine(id, language).run(plan, TODAY);
      if (!ran.ok) throw new Error(`${label}: ${JSON.stringify(ran.problems)}`);
      const [block] = ran.result.blocks;
      expect(block?.total.value?.n, label).not.toBe(0n);
      // With one single group there is nothing to compare, unless one was all that was asked.
      if (plan.groupBy.length > 0) expect(block?.groupCount, label).toBeGreaterThan(2);
    }
  });
});
