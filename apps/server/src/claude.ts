import { requestFor, type Outgoing } from '@ayb/ask';

export const API_URL = 'https://api.anthropic.com/v1/messages';
export const API_VERSION = '2026-10-21';
/** Dollars for each million tokens, for prompts of up to 100,000 tokens. Checked on 2026-12-24, see docs/ai.md. */
export const PRICES = { 'claude-haiku-5-5': { input: 0.1, output: 0.5 }, 'claude-sonnet-5-6': { input: 2, output: 10 }, 'claude-opus-5-6': { input: 4, output: 20 } } as const;
export type Model = keyof typeof PRICES;

const MAX_TOKENS = 4096;

export type CallProblem = 'timeout' | 'cancelled' | 'rate_limited' | 'refused' | 'cut_off' | 'empty' | 'bad_reply' | 'bad_key' | 'rejected' | 'unavailable';

/** What can go wrong on the way. It never carries what was asked. */
export class CallError extends Error {
  readonly problem: CallProblem;
  readonly cost: number;
  constructor(problem: CallProblem, cost = 0) {
    super(problem);
    this.problem = problem;
    this.cost = cost;
  }
}

export interface CallOptions {
  readonly key: string;
  readonly model: Model;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal | undefined;
  readonly fetch: typeof fetch;
  readonly wait: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface CallResult {
  readonly reply: unknown;
  readonly cost: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** The most that one try can cost. A token is never shorter than a byte, and the API adds a little to explain the schema. */
export function mostItCosts(outgoing: Outgoing, model: Model): number {
  const bytes = new TextEncoder().encode(JSON.stringify(requestFor(outgoing, { model, maxTokens: MAX_TOKENS }))).length;
  return ((bytes + 2000) * PRICES[model].input * 1.25 + MAX_TOKENS * PRICES[model].output) / 1_000_000;
}

/** Asks once, and once more if the API says that it can be tried again. */
export async function callClaude(outgoing: Outgoing, options: CallOptions): Promise<CallResult> {
  try {
    return await once(outgoing, options);
  } catch (error) {
    if (!(error instanceof Retry)) throw error;
    if (error.afterMs > options.timeoutMs) throw new CallError(error.problem);
    await options.wait(error.afterMs, options.signal);
    if (options.signal?.aborted) throw new CallError('cancelled');
    try {
      return await once(outgoing, options);
    } catch (again) {
      throw again instanceof Retry ? new CallError(again.problem) : again;
    }
  }
}

class Retry extends Error {
  readonly problem: CallProblem;
  readonly afterMs: number;
  constructor(problem: CallProblem, afterMs: number) {
    super(problem);
    this.problem = problem;
    this.afterMs = afterMs;
  }
}

async function once(outgoing: Outgoing, { key, model, timeoutMs, signal, fetch }: CallOptions): Promise<CallResult> {
  const limit = AbortSignal.timeout(timeoutMs);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': API_VERSION },
      body: JSON.stringify(requestFor(outgoing, { model, maxTokens: MAX_TOKENS })),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    body = await response.json().catch(() => null);
  } catch {
    if (signal?.aborted) throw new CallError('cancelled');
    if (limit.aborted) throw new CallError('timeout');
    throw new Retry('unavailable', 500);
  }
  if (limit.aborted) throw new CallError('timeout');
  if (!response.ok) throw failure(response);
  return read(body, model);
}

/** 429 and 529 say when to come back; the header wins over our guess. */
function failure(response: Response): Error {
  const { status, headers } = response;
  if (status === 401 || status === 403) return new CallError('bad_key');
  const problem: CallProblem = status === 429 ? 'rate_limited' : status >= 500 || status === 408 || status === 409 ? 'unavailable' : 'rejected';
  if (problem === 'rejected' || headers.get('x-should-retry') === 'false') return new CallError(problem);
  const after = Number(headers.get('retry-after'));
  // A spending limit answers 429 without saying when: asking again does not help.
  if (status === 429 && !headers.has('retry-after')) return new CallError(problem);
  return new Retry(problem, Number.isFinite(after) && after > 0 ? after * 1000 : 1000);
}

interface Usage {
  readonly input_tokens?: number;
  readonly output_tokens?: number;
  readonly cache_creation_input_tokens?: number | null;
  readonly cache_read_input_tokens?: number | null;
}

function read(body: unknown, model: Model): CallResult {
  if (typeof body !== 'object' || body === null) throw new CallError('bad_reply');
  const { stop_reason: stop, content, usage = {} } = body as { stop_reason?: unknown; content?: unknown; usage?: Usage };
  const input = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) * 1.25 + (usage.cache_read_input_tokens ?? 0) * 0.1;
  const cost = (input * PRICES[model].input + (usage.output_tokens ?? 0) * PRICES[model].output) / 1_000_000;
  // Only "end_turn" promises that the JSON follows the schema.
  if (stop === 'refusal') throw new CallError('refused', cost);
  if (stop === 'max_tokens' || stop === 'model_context_window_exceeded') throw new CallError('cut_off', cost);
  if (stop !== 'end_turn') throw new CallError('bad_reply', cost);
  const texts = Array.isArray(content) ? content.filter((block: unknown): block is { type: 'text'; text: string } => typeof block === 'object' && block !== null && (block as { type?: unknown }).type === 'text' && typeof (block as { text?: unknown }).text === 'string') : [];
  const text = texts.at(-1)?.text.trim();
  if (!text) throw new CallError('empty', cost);
  try {
    return { reply: JSON.parse(text), cost, inputTokens: Math.round((usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0)), outputTokens: usage.output_tokens ?? 0 };
  } catch {
    throw new CallError('bad_reply', cost);
  }
}
