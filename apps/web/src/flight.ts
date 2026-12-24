/** The one big movement: rows leave the sheet and pile up until they are bars, or go back to their place. */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
interface Piece {
  readonly from: Rect;
  readonly to: Rect;
  readonly delay: number;
  readonly color: string;
}

export interface Trip {
  /** One for each bar: where it is, the color, and the rows that travel to it. */
  readonly bars: readonly { readonly rect: Rect; readonly color: string; readonly rows: readonly Rect[]; readonly across: boolean }[];
  readonly back: boolean;
}

const TRAVEL = 640;
const SPREAD = 620;
/** Pieces in the air at once. A phone gets half. */
const MOST = 520;

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Cuts each bar in as many slices as rows it can show, and gives each slice a row to come from. */
export function piecesOf(trip: Trip, most: number): Piece[] {
  const length = (bar: Trip['bars'][number]): number => (bar.across ? bar.rect.width : bar.rect.height);
  const total = trip.bars.reduce((sum, bar) => sum + length(bar), 0);
  if (total <= 0) return [];
  // A slice under three pixels is dust, so tall drawings do not get more pieces than they can show.
  const slice = Math.max(3, total / most);
  return trip.bars.flatMap((bar) => {
    const count = bar.rows.length === 0 ? 0 : Math.max(1, Math.round(length(bar) / slice));
    const size = length(bar) / Math.max(1, count);
    return Array.from({ length: count }, (_, i): Piece => {
      const row = bar.rows[Math.floor((i * bar.rows.length) / count)] as Rect;
      const { x, y, width, height } = bar.rect;
      const place = bar.across ? { x: x + i * size, y, width: Math.max(1, size - 1), height } : { x, y: y + height - (i + 1) * size, width, height: Math.max(1, size - 1) };
      const delay = (i / count) * SPREAD;
      return trip.back ? { from: place, to: row, delay: SPREAD - delay, color: bar.color } : { from: row, to: place, delay, color: bar.color };
    });
  });
}

/** Watches the time between frames. Three slow ones say that this device needs fewer pieces: better fewer rows than a page that stumbles. */
export class Pace {
  #last: number | null = null;
  #slow = 0;
  tooMuch(now: number): boolean {
    if (this.#last !== null) this.#slow = now - this.#last > 24 ? this.#slow + 1 : Math.max(0, this.#slow - 0.25);
    this.#last = now;
    if (this.#slow < 3) return false;
    this.#slow = 0;
    return true;
  }
}
/** With fewer than these, it is no longer a flight of rows. */
const FEWEST = 60;

/** Draws a trip on a canvas over the page. Gives back a function that ends it at once. */
export function fly(canvas: HTMLCanvasElement, trip: Trip, landed: () => void): () => void {
  const pen = canvas.getContext('2d');
  const small = window.innerWidth < 700;
  let pieces = piecesOf(trip, small ? MOST / 2 : MOST);
  let over = false;
  let frame = 0;
  const finish = (): void => {
    if (over) return;
    over = true;
    cancelAnimationFrame(frame);
    pen?.clearRect(0, 0, canvas.width, canvas.height);
    landed();
  };
  if (!pen || pieces.length === 0) {
    finish();
    return finish;
  }
  const { left, top, width, height } = canvas.getBoundingClientRect();
  const density = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);

  let start = 0;
  const pace = new Pace();
  const draw = (now: number): void => {
    if (over) return;
    if (!start) start = now;
    if (pace.tooMuch(now) && pieces.length > FEWEST) pieces = pieces.filter((_, i) => i % 2 === 0);
    const time = now - start;
    pen.setTransform(density, 0, 0, density, -left * density, -top * density);
    pen.clearRect(left, top, width, height);
    let moving = false;
    for (const { from, to, delay, color } of pieces) {
      const t = Math.min(1, Math.max(0, (time - delay) / TRAVEL));
      if (t < 1) moving = true;
      if (t === 0 && !trip.back) continue;
      const k = ease(t);
      const mix = (a: number, b: number): number => a + (b - a) * k;
      // A little arc, so that the rows are seen leaving instead of crossing the page like a curtain.
      const lift = Math.sin(Math.PI * k) * Math.min(70, Math.abs(to.x - from.x) * 0.12);
      pen.globalAlpha = trip.back ? 1 - k * 0.35 : Math.min(1, 0.35 + t * 1.6);
      pen.fillStyle = color;
      pen.fillRect(mix(from.x, to.x), mix(from.y, to.y) - lift, mix(from.width, to.width), mix(from.height, to.height));
    }
    pen.globalAlpha = 1;
    if (moving) frame = requestAnimationFrame(draw);
    else finish();
  };
  frame = requestAnimationFrame(draw);
  return finish;
}

export const calm = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
