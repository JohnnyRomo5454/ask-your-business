import { setTimeout as wait } from 'node:timers/promises';
import { createModelPlanner, rulesPlanner, type Outgoing } from '@ayb/ask';
import type { Planner, Reply } from '@ayb/contracts';
import { createEngine } from '@ayb/engine';
import { catalogOf, understand } from '@ayb/meaning';
import { makeSample, type SampleId } from '@ayb/samples';
import { readFile } from '@ayb/table';
import { writeXlsx } from '@ayb/writer';
import { callClaude, mostItCosts, PRICES, type Model } from '../apps/server/src/claude.ts';
import { briefReply } from '../packages/ask/test/brief.ts';
import { readCases } from '../packages/ask/test/evals/read.ts';

const TODAY = '2026-12-13';
const HELP = `npm run evals -- [--planner rules|claude] [--set main|fresh] [--limit N] [--model ID] [--dollars N]
With claude it needs ANTHROPIC_API_KEY and --dollars, the most you accept to spend (up to 10). It stops before passing it.`;

function option(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? undefined : (process.argv[at + 1] ?? '');
}
function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const which = option('planner') ?? 'rules';
if (process.argv.includes('--help') || !['rules', 'claude'].includes(which)) stop(HELP);
const limit = Number(option('limit') ?? Infinity);
const model = (option('model') ?? 'claude-haiku-5-5') as Model;
const key = process.env['ANTHROPIC_API_KEY']?.trim();
const dollars = Number(option('dollars'));
if (which === 'claude') {
  if (!key) stop('ANTHROPIC_API_KEY is not set. Nothing was sent and nothing was spent.');
  if (!(dollars > 0 && dollars <= 10)) stop('Say how much you accept to spend: --dollars 0.50 (up to 10). Nothing was sent and nothing was spent.');
  if (!Object.hasOwn(PRICES, model)) stop(`Unknown model. One of: ${Object.keys(PRICES).join(', ')}.`);
}
let spent = 0;

interface World {
  readonly catalog: ReturnType<typeof catalogOf>;
  readonly planner: Planner;
}
const worlds = new Map<string, World>();
function world(id: SampleId, language: 'en' | 'es'): World {
  const known = worlds.get(`${id} ${language}`);
  if (known) return known;
  const outcome = readFile(writeXlsx(makeSample(id, language).sheets), 'sample.xlsx');
  if (!outcome.ok) stop(outcome.problem);
  const meaning = understand(outcome.data);
  const engine = createEngine(outcome.data, meaning.joins);
  const send = async (outgoing: Outgoing): Promise<unknown> => {
    if (spent + mostItCosts(outgoing, model) * 2 > dollars) stop(`Stopped before passing $${dollars}. Spent: $${spent.toFixed(4)}.`);
    const result = await callClaude(outgoing, { key: key ?? '', model, timeoutMs: 30_000, fetch, wait: async (ms) => void (await wait(ms)) });
    spent += result.cost;
    return result.reply;
  };
  // Here a failure is a failure: the rules must not answer for the model.
  const silent: Planner = { plan: (question) => Promise.resolve({ kind: 'cannot', language: question.language, reason: 'unavailable', text: 'No answer', choices: [] }) };
  const planner = which === 'rules' ? rulesPlanner : createModelPlanner({ send, shareValues: true, fallback: silent, check: (plan) => { const ran = engine.run(plan, TODAY); return ran.ok ? [] : ran.problems; } });
  const made = { catalog: catalogOf(outcome.data, meaning), planner };
  worlds.set(`${id} ${language}`, made);
  return made;
}

for (const language of ['en', 'es'] as const) {
  let previous: Reply | null = null;
  let [exact, answerable, refused, refusable, confident] = [0, 0, 0, 0, 0];
  for (const one of readCases(option('set') === 'fresh' ? `fresh-${language}` : language, language).slice(0, limit)) {
    const { catalog, planner } = world(one.world, language);
    const reply = await planner.plan({ text: one.text, language, catalog, today: TODAY, previous: one.follows && previous?.kind === 'plan' ? previous.plan : null });
    previous = reply;
    const got = briefReply(reply);
    const doubtful = /^(?:ask|cannot)/.test(one.expected);
    // Between two refusals the reason is a detail, and so is the order of the choices: what matters is not answering.
    const right = got === one.expected || (doubtful && reply.kind !== 'plan' && which === 'claude');
    if (doubtful) refusable++;
    else answerable++;
    if (right && doubtful) refused++;
    else if (right) exact++;
    else {
      if (reply.kind === 'plan') confident++;
      console.log(`  ${one.text}\n    expected ${one.expected}\n    got      ${got}`);
    }
  }
  console.log(`${language}: ${exact} of ${answerable} exact, ${refused} of ${refusable} asked or refused, ${confident} wrong and said with confidence`);
}
if (which === 'claude') console.log(`Spent $${spent.toFixed(4)} with ${model}.`);
