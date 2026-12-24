import { Brain } from './brain.ts';
import type { Kind, Requests } from './protocol.ts';

interface Ask<K extends Kind = Kind> {
  readonly id: number;
  readonly kind: K;
  readonly request: Requests[K];
}

const brain = new Brain();
const scope = globalThis as unknown as { onmessage: (event: { data: Ask }) => void; postMessage: (message: unknown) => void };

scope.onmessage = ({ data: { id, kind, request } }) => {
  try {
    scope.postMessage({ id, ok: true, reply: brain.handle(kind, request) });
  } catch {
    // The screen says it in its own words. What went wrong inside is of no use to the person.
    scope.postMessage({ id, ok: false });
  }
};
