import type { Language } from '@ayb/contracts';
import { builder } from './builder.ts';
import { cafe } from './cafe.ts';
import type { Sample, SampleId } from './sheet.ts';
import { shop } from './shop.ts';

export type { Sample, SampleCell, SampleId, SampleSheet } from './sheet.ts';
export const SAMPLE_IDS: readonly SampleId[] = ['cafe', 'builder', 'shop'];

const MAKERS = { cafe, builder, shop };

/** One of the three invented businesses. The messy version has the same facts, as somebody in a hurry would keep them. */
export function makeSample(id: SampleId, language: Language, messy = false): Sample {
  return MAKERS[id](language, messy);
}
