import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createModelPlanner, Outgoing, rulesPlanner, whatIsSent } from '@ayb/ask';
import type { Question } from '@ayb/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { briefReply } from '../../../packages/ask/test/brief.ts';
import { catalog, TODAY } from '../../../packages/ask/test/worlds.ts';
import { Budget } from '../src/budget.ts';
import { API_URL, API_VERSION, callClaude, mostItCosts, type CallOptions } from '../src/claude.ts';
import { sendTo } from '../src/client.ts';
import { createPlanServer, type LogLine } from '../src/server.ts';
import { readSettings } from '../src/settings.ts';

const recorded = (name: string): string => readFileSync(new URL(`recorded/${name}.json`, import.meta.url), 'utf8');
const question = (text: string, language: 'en' | 'es' = 'en'): Question => ({ text, language, catalog: catalog('cafe', 'en'), today: TODAY, previous: null });
const outgoing = whatIsSent(question('How much did I sell last month?'), { shareValues: true });

type Step = { status?: number; body?: string; headers?: Record<string, string> } | 'broken' | 'hangs';
/** The API, with what it will answer each time. Nothing here touches the network. */
function fakeApi(...steps: Step[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fake = ((url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: url instanceof Request ? url.url : String(url), init });
    const step = steps[Math.min(calls.length, steps.length) - 1] ?? 'broken';
    if (step === 'broken') return Promise.reject(new TypeError('fetch failed'));
    if (step === 'hangs') return new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    return Promise.resolve(new Response(step.body ?? recorded('plan'), { status: step.status ?? 200, headers: { 'content-type': 'application/json', ...step.headers } }));
  }) as typeof fetch;
  return { fake, calls };
}
const waits: number[] = [];
const call = (steps: Step[], more: Partial<CallOptions> = {}) => {
  const api = fakeApi(...steps);
  waits.length = 0;
  return { api, result: callClaude(outgoing, { key: 'test-key', model: 'claude-haiku-5-5', timeoutMs: 5000, fetch: api.fake, wait: (ms) => { waits.push(ms); return Promise.resolve(); }, ...more }) };
};

describe('one call', () => {
  it('has the address, the headers and the body of the documentation', async () => {
    const { api, result } = call([{}]);
    await result;
    const [sent] = api.calls;
    const body = JSON.parse(String(sent?.init.body)) as Record<string, unknown>;
    expect(sent?.url).toBe(API_URL);
    expect(sent?.init.headers).toEqual({ 'content-type': 'application/json', 'x-api-key': 'test-key', 'anthropic-version': API_VERSION });
    expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model', 'output_config', 'system']);
    expect(body['output_config']).toMatchObject({ format: { type: 'json_schema' } });
    // The key travels in its header and nowhere else.
    expect(String(sent?.init.body)).not.toContain('test-key');
  });

  it('reads the plan and what it cost, also when the model thought first', async () => {
    const { reply, cost } = await call([{}]).result;
    expect(reply).toMatchObject({ kind: 'plan' });
    expect(cost).toBeCloseTo((2400 * 0.1 + 180 * 0.5) / 1e6, 12);
    expect((await call([{ body: recorded('thinking-first') }]).result).reply).toMatchObject({ kind: 'plan' });
  });

  it.each([
    ['a refusal', 'refusal', 'refused'], ['cut off', 'cut-off', 'cut_off'], ['empty', 'empty', 'empty'], ['out of the schema', 'schema-failed', 'bad_reply'],
  ])('%s has no plan, and is paid for', async (_name, file, problem) => {
    const { api, result } = call([{ body: recorded(file) }]);
    await expect(result).rejects.toMatchObject({ problem });
    await result.catch((error: { cost: number }) => expect(error.cost).toBeGreaterThan(0));
    expect(api.calls).toHaveLength(1);
  });

  it('waits what the API says, tries once more and no more', async () => {
    const again = call([{ status: 429, body: recorded('rate-limited'), headers: { 'retry-after': '2' } }, {}]);
    await again.result;
    expect([again.api.calls.length, waits]).toEqual([2, [2000]]);
    const never = call([{ status: 529, body: recorded('overloaded') }]);
    await expect(never.result).rejects.toMatchObject({ problem: 'unavailable' });
    expect(never.api.calls).toHaveLength(2);
  });

  it.each<[string, Step, string]>([
    ['the API says that it does not help', { status: 500, headers: { 'x-should-retry': 'false' } }, 'unavailable'],
    ['the limit of spending was reached', { status: 429, body: recorded('rate-limited') }, 'rate_limited'],
    ['it asks to wait too long', { status: 429, headers: { 'retry-after': '600' } }, 'rate_limited'],
    ['the key is wrong', { status: 401 }, 'bad_key'],
    ['the request is wrong', { status: 400 }, 'rejected'],
  ])('does not try again when %s', async (_name, step, problem) => {
    const { api, result } = call([step]);
    await expect(result).rejects.toMatchObject({ problem });
    expect(api.calls).toHaveLength(1);
  });

  it('gives up when it is slow, when it is cancelled, and when the line is dead', async () => {
    await expect(call(['hangs'], { timeoutMs: 20 }).result).rejects.toMatchObject({ problem: 'timeout' });
    const stop = new AbortController();
    const cancelled = call(['hangs'], { signal: stop.signal }).result;
    stop.abort();
    await expect(cancelled).rejects.toMatchObject({ problem: 'cancelled' });
    await expect(call(['broken']).result).rejects.toMatchObject({ problem: 'unavailable' });
    await expect(call([{ body: '<html>' }]).result).rejects.toMatchObject({ problem: 'bad_reply' });
  });
});

describe('the budget', () => {
  const at = () => join(mkdtempSync(join(tmpdir(), 'ayb-')), 'deep', 'spend.json');
  it('does not let two calls spend the same dollar, and remembers after a restart', () => {
    const file = at();
    const open = () => new Budget({ file, dollarsPerDay: 1, today: () => '2026-12-24' });
    const budget = open();
    const first = budget.hold(0.7);
    expect(budget.hold(0.7)).toBeNull();
    first?.(0.6);
    first?.(0.6);
    expect(budget.left).toBeCloseTo(0.4);
    expect(open().left).toBeCloseTo(0.4);
  });
  it('starts again the next day', () => {
    let day = '2026-12-24';
    const budget = new Budget({ file: at(), dollarsPerDay: 1, today: () => day });
    budget.hold(1)?.(1);
    expect(budget.left).toBe(0);
    day = '2026-12-25';
    expect(budget.left).toBe(1);
  });
  it('counts the most when the cost makes no sense', () => {
    const budget = new Budget({ file: at(), dollarsPerDay: 1, today: () => '2026-12-24' });
    for (const strange of [NaN, -5, Infinity]) budget.hold(0.2)?.(strange);
    expect(budget.left).toBeCloseTo(0.4);
  });
  it('spends nothing when its file is damaged', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'ayb-')), 'spend.json');
    writeFileSync(file, '{"day":');
    expect(new Budget({ file, dollarsPerDay: 1, today: () => '2026-12-24' }).left).toBe(0);
  });
  it('sets apart more than a call can cost', async () => {
    const { cost } = await call([{}]).result;
    expect(mostItCosts(outgoing, 'claude-haiku-5-5')).toBeGreaterThan(cost);
    expect(mostItCosts(outgoing, 'claude-haiku-5-5')).toBeLessThan(0.02);
  });
});

let server: Server | null = null;
afterEach(() => new Promise<void>((done) => { if (server) server.close(() => done()); else done(); server?.closeAllConnections(); server = null; }));

async function start(steps: Step[], more: { perMinute?: number; dollars?: number } = {}) {
  const api = fakeApi(...steps);
  const lines: LogLine[] = [];
  const budget = new Budget({ file: join(mkdtempSync(join(tmpdir(), 'ayb-')), 's.json'), dollarsPerDay: more.dollars ?? 1, today: () => '2026-12-24' });
  server = createPlanServer({
    claude: { key: 'secret-key-value', model: 'claude-haiku-5-5', timeoutMs: 200, fetch: api.fake, wait: () => Promise.resolve() },
    budget, origins: ['https://site.test'], perMinute: more.perMinute ?? 100, now: Date.now, log: (line) => lines.push(line),
  });
  await new Promise<void>((ready) => server?.listen(0, '127.0.0.1', ready));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/plan`;
  const post = (body: string, headers: Record<string, string> = {}) => fetch(url, { method: 'POST', body, headers: { origin: 'https://site.test', 'content-type': 'application/json', ...headers } });
  const fromSite = ((to: string, init: RequestInit) => fetch(to, { ...init, headers: { ...(init.headers as Record<string, string>), origin: 'https://site.test' } })) as typeof fetch;
  return { api, lines, budget, url, post, fromSite };
}

describe('the server', () => {
  it('goes the whole way: page, server, model and back to a plan', async () => {
    const { url, fromSite, lines, budget } = await start([{}]);
    const planner = createModelPlanner({ send: sendTo(url, { fetch: fromSite }), shareValues: false, fallback: rulesPlanner, check: () => [] });
    expect(briefReply(await planner.plan(question('How much did I sell last month?')))).toBe('sum total; time date month -1..-1');
    expect(lines[0]).toMatchObject({ status: 200, inputTokens: 2400, outputTokens: 180 });
    expect(budget.left).toBeLessThan(1);
  });

  it('refuses a body with a row in it, a strange site, another door and too much text', async () => {
    const { api, post, url } = await start([{}]);
    const good = JSON.stringify(outgoing);
    expect((await post(JSON.stringify({ ...outgoing, rows: [['Latte', '4.50']] }))).status).toBe(400);
    expect((await post(good, { origin: 'https://other.test' })).status).toBe(404);
    expect((await post(good, { 'content-type': 'text/plain' })).status).toBe(405);
    expect((await fetch(url.replace('/plan', '/'), { headers: { origin: 'https://site.test' } })).status).toBe(404);
    expect((await post('x'.repeat(300_000))).status).toBe(413);
    expect((await post('{"question":')).status).toBe(400);
    expect(api.calls).toHaveLength(0);
  });

  it('answers the browser that asks for permission', async () => {
    const { url } = await start([{}]);
    const answer = await fetch(url, { method: 'OPTIONS', headers: { origin: 'https://site.test' } });
    expect([answer.status, answer.headers.get('access-control-allow-origin'), answer.headers.get('access-control-allow-methods')]).toEqual([204, 'https://site.test', 'POST']);
  });

  it('stops at the budget and at the pace, without calling', async () => {
    const poor = await start([{}], { dollars: 0.0001 });
    expect((await poor.post(JSON.stringify(outgoing))).status).toBe(503);
    expect(poor.api.calls).toHaveLength(0);
    server?.close();
    const fast = await start([{}], { perMinute: 2 });
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await fast.post(JSON.stringify(outgoing))).status);
    expect(codes).toEqual([200, 200, 429]);
  });

  it('counts the most when nobody knows what a call cost', async () => {
    const { post, budget } = await start(['hangs']);
    expect((await post(JSON.stringify(outgoing))).status).toBe(502);
    expect(1 - budget.left).toBeCloseTo(mostItCosts(outgoing, 'claude-haiku-5-5'), 9);
  });

  it('never writes the key, the question or a name, neither in the log nor in an error', async () => {
    const { post, lines } = await start([{ status: 401 }]);
    const secret = whatIsSent(question('How much did Marlowe spend on croissants?'), { shareValues: true });
    const body = await (await post(JSON.stringify(secret))).text();
    const everything = JSON.stringify(lines) + body;
    expect(everything).not.toMatch(/secret-key-value|Marlowe|croissant|sales|Latte/i);
    expect(JSON.parse(body)).toEqual({ problem: 'unavailable' });
  });
});

describe('the settings', () => {
  const good = { ANTHROPIC_API_KEY: 'k', AYB_ORIGINS: 'https://a.test,https://b.test' };
  it('start with a cheap model and one dollar a day', () => {
    expect(readSettings(good)).toMatchObject({ model: 'claude-haiku-5-5', dollarsPerDay: 1, port: 8787, origins: ['https://a.test', 'https://b.test'] });
  });
  it.each([[{}], [{ ...good, ANTHROPIC_API_KEY: ' ' }], [{ ...good, AYB_MODEL: 'constructor' }], [{ ...good, AYB_DOLLARS_PER_DAY: 'lots' }], [{ ...good, AYB_ORIGINS: '*' }], [{ ...good, AYB_ORIGINS: 'https://a.test/' }], [{ ...good, PORT: '0' }]])('say what is wrong with %j', (env) => {
    expect(readSettings(env)).toHaveProperty('missing');
  });
  it('keep the key out of the repository', () => {
    const root = new URL('../../../', import.meta.url);
    expect(readFileSync(new URL('.gitignore', root), 'utf8')).toContain('.env');
    expect(readFileSync(new URL('.env.example', root), 'utf8')).toMatch(/ANTHROPIC_API_KEY=\n/);
    expect(existsSync(new URL('.env', root))).toBe(false);
  });
});

it('Outgoing is the same at both ends', () => expect(Outgoing.parse(JSON.parse(JSON.stringify(outgoing)))).toEqual(outgoing));
