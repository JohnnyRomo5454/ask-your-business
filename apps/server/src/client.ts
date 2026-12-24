import type { Send } from '@ayb/ask';

/** The other end of the server, for the page: what goes out is exactly what `whatIsSent` gave. */
export function sendTo(url: string, options: { readonly fetch: typeof fetch; readonly timeoutMs?: number }): Send {
  return async (outgoing, signal) => {
    const limit = AbortSignal.timeout(options.timeoutMs ?? 35_000);
    const response = await options.fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(outgoing),
      signal: signal ? AbortSignal.any([signal as globalThis.AbortSignal, limit]) : limit,
    });
    if (!response.ok) throw new Error(`The model did not answer (${response.status})`);
    return response.json();
  };
}
