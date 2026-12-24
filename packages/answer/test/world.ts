import type { Catalog, Dataset, IsoDay, Language, Plan, Result } from '@ayb/contracts';
import { createEngine, type Engine } from '@ayb/engine';
import { catalogOf, understand } from '@ayb/meaning';
import { makeSample, type SampleId } from '@ayb/samples';
import { readFile } from '@ayb/table';
import { writeCsv, writeXlsx } from '@ayb/writer';

export const TODAY: IsoDay = '2026-12-13';

export interface World {
  readonly data: Dataset;
  readonly catalog: Catalog;
  readonly engine: Engine;
  run(plan: Plan, today?: IsoDay): Result;
}

function world(bytes: Uint8Array, name: string): World {
  const outcome = readFile(bytes, name);
  if (!outcome.ok) throw new Error(outcome.problem);
  const meaning = understand(outcome.data);
  const engine = createEngine(outcome.data, meaning.joins);
  return {
    data: outcome.data, catalog: catalogOf(outcome.data, meaning), engine,
    run(plan, today = TODAY) {
      const ran = engine.run(plan, today);
      if (!ran.ok) throw new Error(JSON.stringify(ran.problems));
      return ran.result;
    },
  };
}

const samples = new Map<string, World>();
export function sampleWorld(id: SampleId, language: Language): World {
  const key = `${id} ${language}`;
  let ready = samples.get(key);
  if (!ready) samples.set(key, (ready = world(writeXlsx(makeSample(id, language).sheets), 'sample.xlsx')));
  return ready;
}
export const smallWorld = (rows: (string | null)[][]): World => world(writeCsv(rows), 'things.csv');
