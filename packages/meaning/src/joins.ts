import type { Column, ColumnMeaning, Join, Meaning, Role, Table, TableMeaning } from '@ayb/contracts';
import { plain } from './words.ts';

const LINKS: ReadonlySet<Role> = new Set(['id', 'customer', 'product', 'project', 'supplier', 'person', 'place']);

/** "Invoice #", "invoice no" and "Factura" name the same paper. */
function paper(name: string): string {
  const words = plain(name).replace(/#/g, ' ').split(' ').filter((word) => word && !/^(?:no|num|number|numero|id|n|de|of|the|code|codigo)$/.test(word));
  const same: Record<string, string> = { factura: 'invoice', facturas: 'invoice', invoices: 'invoice', pedido: 'order', orden: 'order', orders: 'order', recibo: 'receipt' };
  return words.map((word) => same[word] ?? word).join(' ');
}

interface Side {
  readonly table: Table;
  readonly column: Column;
  readonly role: Role;
}

function sameThing(a: Side, b: Side): boolean {
  if (a.role !== b.role || !LINKS.has(a.role)) return false;
  // Two ids are the same only if they name the same paper: an order number is not an invoice number.
  return a.role !== 'id' || (paper(a.column.name) !== '' && paper(a.column.name) === paper(b.column.name));
}

/** Finds how tables meet. The second side must not repeat, so that joining never multiplies rows. */
export function findJoins(tables: readonly Table[], columns: readonly ColumnMeaning[], rows: readonly TableMeaning[]): Pick<Meaning, 'joins' | 'refusedJoins'> {
  const roles = new Map(columns.map((column) => [column.ref, column.role]));
  const rowIs = new Map(rows.map((row) => [row.table, row.rowIs]));
  const sides = tables.flatMap((table) => table.columns.filter((column) => column.type === 'text').map((column): Side => ({ table, column, role: roles.get(column.ref) ?? 'label' })));
  const joins: Join[] = [];
  const refusedJoins: Meaning['refusedJoins'] = [];
  const keys = new Map(sides.map((side) => [side.column.ref, valuesOf(side.column)]));

  for (const [i, a] of sides.entries()) {
    for (const b of sides.slice(i + 1)) {
      if (a.table === b.table || !sameThing(a, b)) continue;
      const [inA, inB] = [keys.get(a.column.ref), keys.get(b.column.ref)];
      if (!inA || !inB || inA.distinct.size === 0 || inB.distinct.size === 0) continue;
      const shared = [...inA.distinct].filter((value) => inB.distinct.has(value)).length;
      if (shared === 0) continue;
      // A customer is described in the sheet of customers, not in the one of invoices, even if each has only one invoice.
      const describes = (side: Side): boolean => side.role === rowIs.get(side.table.id) || (side.role === 'id' && ['invoice', 'order'].includes(rowIs.get(side.table.id) ?? ''));
      const toB = inB.repeated === 0 && shared * 2 >= inA.distinct.size;
      const toA = inA.repeated === 0 && shared * 2 >= inB.distinct.size;
      if (toB && (!toA || describes(b) || !describes(a))) joins.push(join(a, b, inB.distinct));
      else if (toA) joins.push(join(b, a, inA.distinct));
      else if (describes(b) && inB.repeated > 0) refusedJoins.push({ from: a.column.ref, to: b.column.ref, repeated: inB.repeated });
      else if (describes(a) && inA.repeated > 0) refusedJoins.push({ from: b.column.ref, to: a.column.ref, repeated: inA.repeated });
    }
  }
  return { joins, refusedJoins };
}

function valuesOf(column: Column): { distinct: Set<unknown>; repeated: number } {
  const filled = column.cells.filter((cell) => cell !== null);
  const distinct = new Set<unknown>(filled);
  return { distinct, repeated: filled.length - distinct.size };
}

function join(from: Side, to: Side, known: ReadonlySet<unknown>): Join {
  const unmatched = from.table.rowNumbers.filter((_, index) => !known.has(from.column.cells[index] ?? null));
  return { from: from.column.ref, to: to.column.ref, unmatched };
}
