import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { shortNames } from '../src/chart.tsx';
import { Pace, piecesOf, type Rect } from '../src/flight.ts';
import { group, TEXT } from '../src/text.ts';

const rect = fc.record({ x: fc.integer({ min: 0, max: 900 }), y: fc.integer({ min: 0, max: 700 }), width: fc.integer({ min: 0, max: 900 }), height: fc.integer({ min: 0, max: 700 }) });
const bar = fc.record({ rect, color: fc.constant('#000'), rows: fc.array(rect, { maxLength: 48 }), across: fc.boolean() });

describe('the pieces that fly', () => {
  it('are never more than the ones allowed, plus one for each bar', async () => {
    await fc.assert(fc.property(fc.array(bar, { maxLength: 30 }), fc.integer({ min: 20, max: 600 }), (bars, most) => {
      expect(piecesOf({ bars, back: false }, most).length).toBeLessThanOrEqual(most + bars.length);
    }));
  });

  it('fill the bar where they land, and never go outside', async () => {
    await fc.assert(fc.property(bar, fc.boolean(), (one, back) => {
      for (const piece of piecesOf({ bars: [one], back }, 400)) {
        const place: Rect = back ? piece.from : piece.to;
        expect(place.x).toBeGreaterThanOrEqual(one.rect.x - 1e-6);
        expect(place.y).toBeGreaterThanOrEqual(one.rect.y - 1e-6);
        expect(place.x + place.width).toBeLessThanOrEqual(one.rect.x + Math.max(1, one.rect.width) + 1e-6);
        expect(place.y + place.height).toBeLessThanOrEqual(one.rect.y + one.rect.height + 1 + 1e-6);
      }
    }));
  });

  it('a bar without rows does not get any', () => {
    expect(piecesOf({ bars: [{ rect: { x: 0, y: 0, width: 50, height: 90 }, color: '#000', rows: [], across: false }], back: false }, 100)).toEqual([]);
  });
});

describe('the pace', () => {
  const run = (frames: number[]): number => {
    const pace = new Pace();
    let now = 100;
    return [0, ...frames].filter((time) => pace.tooMuch((now += time))).length;
  };
  it('60 and 120 frames a second keep every piece, and so does one stumble', () => {
    expect(run(Array<number>(200).fill(16.7))).toBe(0);
    expect(run(Array<number>(200).fill(8.3))).toBe(0);
    expect(run([16, 90, 16, 16, 16, 16, 16, 90, 16, 16])).toBe(0);
  });
  it('a slow device drops half, and half again while it is still slow', () => {
    expect(run([33, 33, 33])).toBe(1);
    expect(run(Array<number>(9).fill(40))).toBe(3);
  });
});

describe('the words', () => {
  it('both languages say everything, and nothing is the same by mistake', () => {
    const same = Object.keys(TEXT.en).filter((key) => TEXT.en[key as 'title'] === TEXT.es[key as 'title']);
    expect(Object.keys(TEXT.es).sort()).toEqual(Object.keys(TEXT.en).sort());
    expect(same).toEqual([]);
  });

  it('thousands', () => {
    expect([0, 999, 1000, 1234567].map(group)).toEqual(['0', '999', '1,000', '1,234,567']);
  });
});

describe('the names under a chart', () => {
  it('the year is written once, and again when it changes', () => {
    expect(shortNames(['Nov 2025', 'Dec 2025', 'Jan 2026', 'Feb 2026'], 1)).toEqual(['Nov 2025', 'Dec', 'Jan 2026', 'Feb']);
    expect(shortNames(['Nov 2025', 'Dec 2025', 'Jan 2026', 'Feb 2026', 'Mar 2026'], 2)).toEqual(['Nov 2025', null, 'Jan 2026', null, 'Mar']);
  });
  it('a year alone, a day and a name are not touched', () => {
    expect(shortNames(['2025', '2026'], 1)).toEqual(['2025', '2026']);
    expect(shortNames(['Nov 1', 'Nov 2', '8 am'], 1)).toEqual(['Nov 1', 'Nov 2', '8 am']);
  });
});
