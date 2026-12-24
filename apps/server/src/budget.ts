import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** What was spent today, kept in a file so that a restart does not give the money back. */
export class Budget {
  readonly #file: string;
  readonly #limit: number;
  readonly #today: () => string;
  #day = '';
  #spent = 0;
  #held = 0;

  constructor(options: { readonly file: string; readonly dollarsPerDay: number; readonly today: () => string }) {
    this.#file = options.file;
    this.#limit = options.dollarsPerDay;
    this.#today = options.today;
    try {
      const saved = JSON.parse(readFileSync(this.#file, 'utf8')) as { day?: unknown; spent?: unknown };
      if (typeof saved.day === 'string' && typeof saved.spent === 'number' && saved.spent >= 0) [this.#day, this.#spent] = [saved.day, saved.spent];
      else this.#spent = this.#limit;
    } catch (error) {
      // No file is a first day. A file that cannot be read may hide a day already spent, so nothing more is spent.
      if ((error as { code?: string }).code !== 'ENOENT') [this.#day, this.#spent] = [this.#today(), this.#limit];
    }
  }

  get left(): number {
    this.#turn();
    return Math.max(0, this.#limit - this.#spent - this.#held);
  }

  /** Sets apart the most a call can cost, before making it: two at once cannot spend the same dollar. */
  hold(most: number): ((real: number) => void) | null {
    if (most > this.left) return null;
    this.#held += most;
    let open = true;
    return (real) => {
      if (!open) return;
      open = false;
      this.#held -= most;
      this.#turn();
      // A cost that makes no sense counts as the most: otherwise one strange reply would open the budget for good.
      this.#spent += Number.isFinite(real) && real >= 0 ? real : most;
      this.#save();
    };
  }

  #turn(): void {
    const today = this.#today();
    if (today !== this.#day) [this.#day, this.#spent] = [today, 0];
  }

  #save(): void {
    mkdirSync(dirname(this.#file), { recursive: true });
    writeFileSync(`${this.#file}.new`, JSON.stringify({ day: this.#day, spent: this.#spent }));
    renameSync(`${this.#file}.new`, this.#file);
  }
}
