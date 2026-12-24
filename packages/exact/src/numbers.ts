/** An integer of the smallest unit, with its number of decimals: 12.50 is { units: 1250n, scale: 2 }. */
export interface Decimal {
  readonly units: bigint;
  readonly scale: number;
}

/** An exact fraction, always reduced and with a positive denominator. */
export interface Fraction {
  readonly n: bigint;
  readonly d: bigint;
}

export const MAX_SCALE = 30;

const powers: bigint[] = [1n];
export function pow10(exponent: number): bigint {
  for (let i = powers.length; i <= exponent; i++) powers.push((powers[i - 1] ?? 1n) * 10n);
  return powers[exponent] ?? 1n;
}

/** Reads a plain decimal such as "-12.50". Anything else is null: guessing formats is the reader's work. */
export function parseDecimal(text: string): Decimal | null {
  const match = /^(-?)(\d{1,60})(?:\.(\d{1,30}))?$/.exec(text);
  if (!match) return null;
  const decimals = match[3] ?? '';
  const units = BigInt((match[2] ?? '0') + decimals);
  return { units: match[1] ? -units : units, scale: decimals.length };
}

export function decimalToString({ units, scale }: Decimal): string {
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const body = scale === 0 ? whole : `${whole}.${digits.slice(digits.length - scale)}`;
  return negative ? `-${body}` : body;
}

/** The same amount with more decimals. Removing decimals would lose value, so it is refused. */
export function rescale({ units, scale }: Decimal, target: number): bigint {
  if (target < scale) throw new RangeError(`Cannot go from ${scale} to ${target} decimals without rounding`);
  return units * pow10(target - scale);
}

export function addDecimals(a: Decimal, b: Decimal): Decimal {
  const scale = Math.max(a.scale, b.scale);
  return { units: rescale(a, scale) + rescale(b, scale), scale };
}

export function subtractDecimals(a: Decimal, b: Decimal): Decimal {
  return addDecimals(a, { units: -b.units, scale: b.scale });
}

export function compareDecimals(a: Decimal, b: Decimal): -1 | 0 | 1 {
  const { units } = subtractDecimals(a, b);
  return units < 0n ? -1 : units > 0n ? 1 : 0;
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

/** n/d reduced, or null when the denominator is zero. */
export function fraction(n: bigint, d: bigint = 1n): Fraction | null {
  if (d === 0n) return null;
  const sign = d < 0n ? -1n : 1n;
  const divisor = gcd(n, d);
  return { n: (sign * n) / divisor, d: (sign * d) / divisor };
}

export const ZERO: Fraction = { n: 0n, d: 1n };

function sure(value: Fraction | null): Fraction {
  if (!value) throw new RangeError('Zero denominator');
  return value;
}

export function fromDecimal({ units, scale }: Decimal): Fraction {
  return sure(fraction(units, pow10(scale)));
}

export function add(a: Fraction, b: Fraction): Fraction {
  return sure(fraction(a.n * b.d + b.n * a.d, a.d * b.d));
}

export function subtract(a: Fraction, b: Fraction): Fraction {
  return sure(fraction(a.n * b.d - b.n * a.d, a.d * b.d));
}

/** a/b, or null when b is zero: a ratio without denominator has no value. */
export function divide(a: Fraction, b: Fraction): Fraction | null {
  return fraction(a.n * b.d, a.d * b.n);
}

export function compare(a: Fraction, b: Fraction): -1 | 0 | 1 {
  const left = a.n * b.d;
  const right = b.n * a.d;
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Mean of a total over a count, or null when nothing was counted. */
export function average(total: Decimal, count: number): Fraction | null {
  return fraction(total.units, pow10(total.scale) * BigInt(count));
}

/**
 * The only place where a number loses precision. Half goes away from zero,
 * as on an invoice: 0.125 is 0.13 and -0.125 is -0.13.
 */
export function round(value: Fraction, scale: number): Decimal {
  const negative = value.n < 0n;
  const scaled = (negative ? -value.n : value.n) * pow10(scale);
  const units = (scaled * 2n + value.d) / (value.d * 2n);
  return { units: negative ? -units : units, scale };
}

/** How many decimals the fraction needs to be exact, or null when they never end or pass the limit. */
export function exactScale(value: Fraction, limit = 12): number | null {
  for (let scale = 0; scale <= limit; scale++) {
    if (pow10(scale) % value.d === 0n) return scale;
  }
  return null;
}

/** For positions on a drawing, never for a number that is read. */
export function toPosition(value: Fraction): number {
  const { units, scale } = round(value, 9);
  return Number(units) / 10 ** scale;
}
