import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { Outgoing } from '@ayb/ask';
import type { Budget } from './budget.ts';
import { callClaude, CallError, mostItCosts, type CallOptions, type CallProblem } from './claude.ts';

export interface LogLine {
  readonly at: string;
  readonly status: number;
  readonly problem?: CallProblem | 'too_long' | 'not_allowed' | 'budget' | 'too_many';
  readonly ms: number;
  readonly dollars?: number;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
}

export interface ServerOptions {
  readonly claude: Pick<CallOptions, 'key' | 'model' | 'timeoutMs' | 'fetch' | 'wait'>;
  readonly budget: Budget;
  /** The only sites that may ask, such as https://example.test. */
  readonly origins: readonly string[];
  readonly perMinute: number;
  readonly now: () => number;
  /** Times, codes and costs. There is no field for a question, a column or a name. */
  readonly log: (line: LogLine) => void;
}

const LONGEST_BODY = 200_000;

/** One door: a question and its columns come in, the reply of the model goes out. It keeps the key, and nothing else. */
export function createPlanServer(options: ServerOptions): Server {
  const calls = new Map<string, number[]>();

  const allowed = (request: IncomingMessage): boolean => {
    const now = options.now();
    const who = request.socket.remoteAddress ?? '';
    const recent = (calls.get(who) ?? []).filter((time) => now - time < 60_000);
    if (recent.length >= options.perMinute) return false;
    if (calls.size > 10_000) calls.clear();
    calls.set(who, [...recent, now]);
    return true;
  };

  return createServer((request, response) => {
    void handle(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const start = options.now();
    const origin = request.headers.origin ?? '';
    const known = options.origins.includes(origin);
    const finish = (status: number, body: unknown, more: Omit<LogLine, 'at' | 'status' | 'ms'> = {}): void => {
      if (known) {
        response.setHeader('access-control-allow-origin', origin);
        response.setHeader('vary', 'origin');
      }
      response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      response.end(body === null ? '' : JSON.stringify(body));
      options.log({ at: new Date(start).toISOString(), status, ms: options.now() - start, ...more });
    };

    if (!known || request.url !== '/plan') return finish(404, { problem: 'not_found' }, { problem: 'not_allowed' });
    if (request.method === 'OPTIONS') {
      response.setHeader('access-control-allow-methods', 'POST');
      response.setHeader('access-control-allow-headers', 'content-type');
      return finish(204, null);
    }
    if (request.method !== 'POST' || !/^application\/json\b/.test(request.headers['content-type'] ?? '')) return finish(405, { problem: 'not_allowed' }, { problem: 'not_allowed' });
    if (!allowed(request)) return finish(429, { problem: 'too_many' }, { problem: 'too_many' });

    const text = await readBody(request);
    if (text === null) return finish(413, { problem: 'too_long' }, { problem: 'too_long' });
    const outgoing = parse(text);
    // Strict at this end too: a page that sent rows by mistake would be refused here.
    if (!outgoing) return finish(400, { problem: 'rejected' }, { problem: 'rejected' });

    // A second try costs as much as the first one.
    const settle = options.budget.hold(mostItCosts(outgoing, options.claude.model) * 2);
    if (!settle) return finish(503, { problem: 'budget' }, { problem: 'budget' });
    const gone = new AbortController();
    response.on('close', () => gone.abort());
    try {
      const { reply, cost, inputTokens, outputTokens } = await callClaude(outgoing, { ...options.claude, signal: gone.signal });
      settle(cost);
      finish(200, reply, { dollars: cost, inputTokens, outputTokens });
    } catch (error) {
      const failed = error instanceof CallError ? error : new CallError('unavailable');
      // After a timeout nobody knows what was charged, so the most is counted.
      settle(failed.problem === 'timeout' || failed.problem === 'cancelled' ? mostItCosts(outgoing, options.claude.model) : failed.cost);
      finish(failed.problem === 'rate_limited' ? 429 : 502, { problem: failed.problem === 'bad_key' ? 'unavailable' : failed.problem }, { problem: failed.problem, dollars: failed.cost });
    }
  }
}

async function readBody(request: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > LONGEST_BODY) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parse(text: string): Outgoing | null {
  try {
    return Outgoing.parse(JSON.parse(text));
  } catch {
    return null;
  }
}
