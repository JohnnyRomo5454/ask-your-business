import { Inflate } from 'fflate';
import { Unreadable, type Limits } from './raw.ts';

interface Entry {
  readonly method: number;
  readonly encrypted: boolean;
  readonly packed: Uint8Array;
}

/** Opens only what is asked for, and stops inflating at the limit whatever the file declares. */
export class Zip {
  readonly #entries = new Map<string, Entry>();
  #left: number;

  constructor(bytes: Uint8Array, limits: Limits) {
    this.#left = limits.inflatedBytes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    const floor = Math.max(0, bytes.length - 22 - 0xffff);
    while (end >= floor && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < floor || end < 0) throw new Unreadable('damaged');
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    if (count === 0xffff || count > 5000) throw new Unreadable('damaged');
    for (let i = 0; i < count; i++) {
      if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new Unreadable('damaged');
      const flags = view.getUint16(at + 8, true);
      const method = view.getUint16(at + 10, true);
      const packedSize = view.getUint32(at + 20, true);
      const nameLength = view.getUint16(at + 28, true);
      const skip = view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      const local = view.getUint32(at + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
      if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw new Unreadable('damaged');
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (start + packedSize > bytes.length) throw new Unreadable('damaged');
      this.#entries.set(name.replaceAll('\\', '/').replace(/^\//, ''), {
        method, encrypted: (flags & 1) === 1, packed: bytes.subarray(start, start + packedSize),
      });
      at += 46 + nameLength + skip;
    }
  }

  has(name: string): boolean {
    return this.#entries.has(name);
  }

  text(name: string): string | null {
    const entry = this.#entries.get(name);
    if (!entry) return null;
    if (entry.encrypted) throw new Unreadable('password');
    const bytes = this.#open(entry);
    const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
    return new TextDecoder(utf16 ?? 'utf-8').decode(bytes);
  }

  #open(entry: Entry): Uint8Array {
    if (entry.method === 0) {
      this.#take(entry.packed.length);
      return entry.packed;
    }
    if (entry.method !== 8) throw new Unreadable('damaged');
    const chunks: Uint8Array[] = [];
    let size = 0;
    let finished = false;
    const inflate = new Inflate((chunk, final) => {
      this.#take(chunk.length);
      size += chunk.length;
      chunks.push(chunk);
      finished = final;
    });
    // Small bites, so that a zip bomb is stopped after one of them and not at the end.
    const bite = 16 * 1024;
    try {
      for (let at = 0; at < entry.packed.length; at += bite) {
        inflate.push(entry.packed.subarray(at, at + bite), at + bite >= entry.packed.length);
      }
    } catch (error) {
      throw error instanceof Unreadable ? error : new Unreadable('damaged');
    }
    if (!finished) throw new Unreadable('damaged');
    const whole = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      whole.set(chunk, offset);
      offset += chunk.length;
    }
    return whole;
  }

  #take(bytes: number): void {
    this.#left -= bytes;
    if (this.#left < 0) throw new Unreadable('inflates_too_much');
  }
}
