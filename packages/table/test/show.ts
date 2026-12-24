import type { Column } from '@ayb/contracts';
import { decimalToString, toIso } from '@ayb/exact';
import { clock } from '../src/columns.ts';

/** A cell as text, to compare it with what was written. */
export function show(column: Column, index: number): string | null {
  const cell = column.cells[index] ?? null;
  if (cell === null) return null;
  if (typeof cell === 'bigint') return decimalToString({ units: cell, scale: column.scale });
  if (typeof cell === 'number') {
    const time = column.times?.[index] ?? null;
    return toIso(cell) + (time === null ? '' : ` ${clock(time)}`);
  }
  return String(cell);
}
