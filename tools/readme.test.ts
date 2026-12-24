import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readCases } from '../packages/ask/test/evals/read.ts';
import { SAMPLE_IDS } from '../packages/samples/src/index.ts';
import { FIXTURES } from '../packages/table/test/files.ts';

const root = new URL('../', import.meta.url);
const text = (path: string): string => readFileSync(new URL(path, root), 'utf8');
const pages = [['README.md', text('README.md')], ['README.es.md', text('README.es.md')]] as const;

/** The numbers of the front page, taken from where they are born. If one changes, the page has to change too. */
const evals = text('docs/evals.md');
const unseen = evals.split('\n').filter((line) => /first run/.test(line) && line.startsWith('|')).map((line) => line.split('|').map((cell) => cell.replaceAll('*', '').trim()));
const facts: Record<string, () => number> = {
  'random plans': () => {
    const [each = 0, random = 0] = [...text('packages/engine/test/referee.test.ts').matchAll(/\)\.toBe\((\d{3,})\);/g)].map(([, count]) => Number(count));
    return each * SAMPLE_IDS.length + random;
  },
  'difficult files': () => FIXTURES.length,
  'tuned questions': () => readCases('en', 'en').length + readCases('es', 'es').length,
  'unseen questions': () => unseen.reduce((sum, [, name]) => sum + Number(/^\d+/.exec(name ?? '')?.[0]), 0),
  'wrong the first time': () => unseen.reduce((sum, cells) => sum + Number(cells[4]), 0),
  'most kilobytes': () => Number(/weight\)\.toBeLessThan\((\d+) \* 1024\)/.exec(text('apps/web/e2e/speed.spec.ts'))?.[1]),
  'seconds to open': () => Number(/useful\)\.toBeLessThan\((\d+)\)/.exec(text('apps/web/e2e/speed.spec.ts'))?.[1]) / 1000,
  'sizes of screen': () => (/const SIZES = (.+) as const/.exec(text('apps/web/e2e/tour.spec.ts'))?.[1]?.match(/\[\d+, \d+\]/g) ?? []).length,
};
const said: Record<string, RegExp> = {
  'random plans': /([\d,]+) (?:random questions|preguntas al azar)/, 'difficult files': /(\d+) (?:difficult files|archivos difíciles)/, 'tuned questions': /(\d+) (?:questions with their exact|preguntas con su respuesta exacta)/,
  'unseen questions': /(?:With|Con) (\d+) (?:that it had never|que nunca)/, 'wrong the first time': /(?:seen, |mal )(\d+) (?:were answered wrong|la primera vez)/, 'most kilobytes': /(?:less than|menos de) (\d+) kB/, 'seconds to open': /(?:under|menos de) (\d+) (?:seconds|segundos)/, 'sizes of screen': /(?:in|en) (\d+) (?:sizes|tamaños)/,
};

describe.each(pages)('%s', (_name, page) => {
  it.each(Object.keys(facts))('says the real number of: %s', (name) => {
    const real = facts[name]?.() ?? NaN;
    expect(real).toBeGreaterThan(0);
    expect(Number(said[name]?.exec(page)?.[1]?.replaceAll(',', ''))).toBe(real);
  });

  it('only names commands and files that exist', () => {
    const { scripts } = JSON.parse(text('package.json')) as { scripts: Record<string, string> };
    for (const [, name = ''] of page.matchAll(/^npm run (\w+)/gm)) expect(Object.keys(scripts)).toContain(name);
    for (const [, path = ''] of page.matchAll(/\]\((?!http)([^)#]+)\)/g)) expect(existsSync(new URL(path, root)), path).toBe(true);
    expect(page).toContain(/node": ">=([\d.]+)/.exec(text('package.json'))?.[1]);
  });

  it('says that no real model was run, while there is no recorded proof of the contrary', () => {
    expect(page).toMatch(/has never been run|nunca se ha usado/);
    expect(readdirSync(new URL('apps/server/test/recorded', root)).join()).not.toMatch(/real/);
  });
});

it('no page of the documentation points to a file that is gone', () => {
  for (const name of readdirSync(new URL('docs', root)).filter((one) => one.endsWith('.md'))) {
    for (const [, path = ''] of text(`docs/${name}`).matchAll(/\]\((?!http)([^)#]+)\)/g)) expect(existsSync(new URL(`docs/${path}`, root)), `${name}: ${path}`).toBe(true);
  }
});
