import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  add, addDecimals, average, compare, compareDecimals, decimalToString, divide, exactScale, fraction, fromDecimal,
  parseDecimal, rescale, round, subtract, subtractDecimals, toPosition, type Decimal, type Fraction,
} from '../src/index.ts';

const dec = (text: string): Decimal => {
  const value = parseDecimal(text);
  if (!value) throw new Error(text);
  return value;
};
const frac = (n: bigint, d = 1n): Fraction => {
  const value = fraction(n, d);
  if (!value) throw new Error('zero');
  return value;
};
const anyDecimal = fc.record({ units: fc.bigInt({ min: -(10n ** 24n), max: 10n ** 24n }), scale: fc.integer({ min: 0, max: 8 }) });

describe('decimals', () => {
  it('adds 0.1 and 0.2 without a tail', () => {
    expect(decimalToString(addDecimals(dec('0.1'), dec('0.2')))).toBe('0.3');
  });

  it('mixes scales and signs', () => {
    expect(decimalToString(addDecimals(dec('10.5'), dec('-0.125')))).toBe('10.375');
    expect(decimalToString(subtractDecimals(dec('-3'), dec('0.01')))).toBe('-3.01');
    expect(decimalToString(dec('-0.05'))).toBe('-0.05');
  });

  it('goes past the largest safe integer', () => {
    const big = dec('90071992547409.93');
    expect(decimalToString(addDecimals(big, dec('0.01')))).toBe('90071992547409.94');
    expect(decimalToString(addDecimals(dec('9007199254740993'), dec('9007199254740993')))).toBe('18014398509481986');
  });

  it('compares by value, not by scale', () => {
    expect(compareDecimals(dec('1.50'), dec('1.5'))).toBe(0);
    expect(compareDecimals(dec('-2'), dec('1.99'))).toBe(-1);
    expect(compareDecimals(dec('2'), dec('1.99'))).toBe(1);
  });

  it.each(['', '1,5', '1e5', ' 1', '.5', '5.', '--1', '+1', 'NaN', '١'])('does not guess %j', (text) => {
    expect(parseDecimal(text)).toBeNull();
  });

  it('refuses to lose decimals when changing the scale', () => {
    expect(rescale(dec('1.5'), 3)).toBe(1500n);
    expect(() => rescale(dec('1.25'), 1)).toThrow(RangeError);
  });

  it('writes and reads the same', async () => {
    await fc.assert(fc.property(anyDecimal, (value) => {
      expect(parseDecimal(decimalToString(value))).toEqual(value);
    }), { seed: 1 });
  });

  it('adds in any order, and subtracting undoes adding', async () => {
    await fc.assert(fc.property(anyDecimal, anyDecimal, (a, b) => {
      expect(addDecimals(a, b)).toEqual(addDecimals(b, a));
      expect(compareDecimals(subtractDecimals(addDecimals(a, b), b), a)).toBe(0);
    }), { seed: 2 });
  });
});

describe('fractions', () => {
  it('keeps an average that never ends exact until it is shown', () => {
    const mean = average(dec('10.00'), 3);
    expect(mean).toEqual({ n: 10n, d: 3n });
    expect(decimalToString(round(mean as Fraction, 2))).toBe('3.33');
    expect(exactScale(mean as Fraction)).toBeNull();
    expect(exactScale(frac(1n, 8n))).toBe(3);
  });

  it('has no value without denominator', () => {
    expect(average(dec('0'), 0)).toBeNull();
    expect(divide(frac(5n), frac(0n))).toBeNull();
    expect(fraction(1n, 0n)).toBeNull();
    expect(fraction(0n, -7n)).toEqual({ n: 0n, d: 1n });
  });

  it('adds, subtracts, divides and compares exactly', () => {
    expect(add(frac(1n, 3n), frac(1n, 6n))).toEqual({ n: 1n, d: 2n });
    expect(subtract(frac(1n, 3n), frac(1n, 3n))).toEqual({ n: 0n, d: 1n });
    expect(divide(frac(1n, 3n), frac(-2n))).toEqual({ n: -1n, d: 6n });
    expect(compare(frac(1n, 3n), frac(333333333333333n, 1000000000000000n))).toBe(1);
    expect(fromDecimal(dec('0.50'))).toEqual({ n: 1n, d: 2n });
  });
});

describe('the only rounding', () => {
  it.each([
    [1n, 8n, 2, '0.13'], [-1n, 8n, 2, '-0.13'], [5n, 2n, 0, '3'], [-5n, 2n, 0, '-3'], [1n, 3n, 2, '0.33'], [2n, 3n, 2, '0.67'], [7n, 1n, 2, '7.00'], [-1n, 1000n, 2, '0.00'],
  ])('%s/%s with %s decimals is %s', (n, d, scale, text) => {
    expect(decimalToString(round(frac(n, d), scale))).toBe(text);
  });

  it('is never further than half a unit', async () => {
    await fc.assert(fc.property(fc.bigInt({ min: -(10n ** 20n), max: 10n ** 20n }), fc.bigInt({ min: 1n, max: 10n ** 9n }), fc.integer({ min: 0, max: 6 }), (n, d, scale) => {
      const value = frac(n, d);
      const error = subtract(fromDecimal(round(value, scale)), value);
      const size = error.n < 0n ? { n: -error.n, d: error.d } : error;
      expect(compare(size, frac(1n, 2n * 10n ** BigInt(scale)))).toBeLessThanOrEqual(0);
    }), { seed: 3 });
  });

  it('gives a position for a drawing', () => {
    expect(toPosition(frac(1n, 4n))).toBe(0.25);
    expect(toPosition(frac(-3n, 2n))).toBe(-1.5);
  });
});
