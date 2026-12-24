import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { ALLOWED } from './boundaries.js';

const eslint = new ESLint();

async function rulesBroken(code: string, filePath: string): Promise<string[]> {
  const [report] = await eslint.lintText(code, { filePath });
  return (report?.messages ?? []).map((message) => message.ruleId ?? 'parse');
}

describe('package boundaries', () => {
  it('lets a package import a lower one', async () => {
    expect(await rulesBroken("import { x } from '@ayb/contracts';\nexport const y = x;\n", 'packages/engine/src/probe.ts')).toEqual([]);
  });

  it.each([
    ['engine', '@ayb/table'],
    ['ask', '@ayb/engine'],
    ['answer', '@ayb/meaning'],
    ['contracts', '@ayb/engine'],
    ['exact', '@ayb/contracts'],
    ['samples', '@ayb/writer'],
  ])('refuses %s importing %s', async (from, to) => {
    expect(await rulesBroken(`import { x } from '${to}';\nexport const y = x;\n`, `packages/${from}/src/probe.ts`)).toEqual(['no-restricted-imports']);
  });

  it('refuses reaching into another package by path, and system modules', async () => {
    expect(await rulesBroken("export * from '../../table/src/index.ts';\n", 'packages/engine/src/probe.ts')).toEqual(['no-restricted-imports']);
    expect(await rulesBroken("export * from 'node:fs';\n", 'packages/engine/src/probe.ts')).toEqual(['no-restricted-imports']);
  });

  it.each(['document.title', 'fetch("/x")', 'new Date()', 'localStorage.x', 'Math.random()'])('refuses %s in every package', async (code) => {
    for (const name of Object.keys(ALLOWED)) {
      expect(await rulesBroken(`export const y = ${code};\n`, `packages/${name}/src/probe.ts`)).toHaveLength(1);
    }
  });

  it('refuses any, skipped tests and markup made from text', async () => {
    expect(await rulesBroken('export const y: any = 1;\n', 'packages/engine/src/probe.ts')).toEqual(['@typescript-eslint/no-explicit-any']);
    expect(await rulesBroken('it.skip("x", () => {});\n', 'packages/engine/test/probe.test.ts')).toEqual(['no-restricted-syntax']);
    expect(await rulesBroken('export function f(e: { innerHTML: string }) { e.innerHTML = "x"; }\n', 'packages/engine/src/probe.ts')).toEqual(['no-restricted-syntax']);
  });
});
