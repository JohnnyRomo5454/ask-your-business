import type { Catalog, Choice, IsoDay, Language, Planner, Question, Reply } from '@ayb/contracts';
import { Facts } from './facts.ts';
import { Interpreter } from './interpret.ts';
import { Names } from './scan.ts';
import { ideas } from './suggest.ts';

/** The names of a file are prepared once and used in every question about it. */
const prepared = new WeakMap<Catalog, { names: Names; facts: Facts }>();
function prepare(catalog: Catalog): { names: Names; facts: Facts } {
  let ready = prepared.get(catalog);
  if (!ready) prepared.set(catalog, (ready = { names: new Names(catalog), facts: new Facts(catalog) }));
  return ready;
}

function interpret(question: Question): Reply {
  const { names, facts } = prepare(question.catalog);
  return new Interpreter(question, names, facts).reply();
}

/** Questions that the file can answer, the most interesting first. */
export function suggest(catalog: Catalog, language: Language, today: IsoDay): Choice[] {
  return ideas(catalog, language, (text) => {
    const reply = interpret({ text, language, catalog, today, previous: null });
    return reply.kind === 'plan' ? reply.plan : null;
  }, today);
}

/** Understands a question with rules. The same question gives the same plan every time, and nothing leaves the device. */
export function answerWithRules(question: Question): Reply {
  const reply = interpret(question);
  if (reply.kind !== 'cannot') return reply;
  // A "no" always comes with two questions that do have an answer.
  const all = suggest(question.catalog, reply.language, question.today);
  const wanted = { prediction: /month|mes/, why: /month|mes/ }[reply.reason as 'prediction' | 'why'];
  const [first, ...rest] = wanted ? [...all].sort((a, b) => Number(wanted.test(b.label)) - Number(wanted.test(a.label))) : all;
  return { ...reply, choices: [...reply.choices, first, rest[0]].filter((choice) => choice !== undefined).slice(0, 2) };
}

export const rulesPlanner: Planner = {
  plan: (question) => Promise.resolve(answerWithRules(question)),
};
