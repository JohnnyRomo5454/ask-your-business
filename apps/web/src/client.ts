import type { Kind, Replies, Requests } from './protocol.ts';

/** The worker, seen from the screen: one promise for each thing that is asked. */
export class Client {
  readonly #worker: Worker;
  readonly #waiting = new Map<number, { done: (reply: never) => void; failed: (error: Error) => void }>();
  #next = 1;
  #stopped = false;

  constructor() {
    this.#worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.#worker.onmessage = ({ data }: MessageEvent<{ id: number; ok: boolean; reply: never }>) => {
      const waiting = this.#waiting.get(data.id);
      this.#waiting.delete(data.id);
      if (data.ok) waiting?.done(data.reply);
      else waiting?.failed(new Error('The worker could not answer'));
    };
    // Out of memory, or a worker that never started: nobody waits forever.
    this.#worker.onerror = () => {
      this.#stopped = true;
      for (const { failed } of this.#waiting.values()) failed(new Error('The worker stopped'));
      this.#waiting.clear();
    };
  }

  ask<K extends Kind>(kind: K, request: Requests[K]): Promise<Replies[K]> {
    if (this.#stopped) return Promise.reject(new Error('The worker stopped'));
    const id = this.#next++;
    return new Promise((done, failed) => {
      this.#waiting.set(id, { done, failed });
      this.#worker.postMessage({ id, kind, request });
    });
  }
}
