import type { Language } from '@ayb/contracts';
import { Brain } from './brain.ts';
import type { AnswerView, FileView, RowView } from './protocol.ts';
import { FIRST_QUESTION } from './text.ts';

/** The worker numbers its answers from 1, so this one is never mistaken for one of them. */
export const FIRST_ID = 0;

export interface FirstView {
  readonly file: FileView;
  readonly rows: readonly RowView[];
  readonly answer: AnswerView;
}

/** The first screen, already worked out by the same code when the page is built: nobody waits for the worker to see something. */
export function makeFirst(): Record<Language, FirstView> {
  const make = (language: Language): FirstView => {
    const brain = new Brain();
    const opened = brain.handle('openSample', { id: 'cafe', language, messy: false });
    if (!opened.ok) throw new Error(opened.problem);
    const answer = brain.handle('ask', { text: FIRST_QUESTION[language], language, previous: null });
    if (answer.kind !== 'answer') throw new Error('The first question has no answer');
    const [sheet] = opened.file.sheets;
    return { file: opened.file, rows: brain.handle('rows', { sheet: sheet?.id ?? '', places: Array.from({ length: 40 }, (_, i) => i) }), answer: { ...answer, id: FIRST_ID } };
  };
  return { en: make('en'), es: make('es') };
}
