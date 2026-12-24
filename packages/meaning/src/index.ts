import type { ColumnMeaning, ColumnRef, Correction, Dataset, Doubt, Meaning, Merge, Role, Table, TableMeaning } from '@ayb/contracts';
import { findJoins } from './joins.ts';
import { sameNames } from './names.ts';
import { meaningOf, rowOf } from './roles.ts';
import { plain } from './words.ts';

export { catalogOf } from './catalog.ts';
export { applyMerges } from './names.ts';

const MOST_MERGES = 12;
const NAMED: ReadonlySet<Role> = new Set(['customer', 'product', 'category', 'status', 'person', 'project', 'supplier', 'place', 'channel', 'reason', 'payment_method']);

/**
 * Says what each column is and how the tables meet. What the person corrected wins over everything,
 * and taking a correction out of the list undoes it: nothing is remembered here.
 * The data must come from `applyMerges` with the same corrections.
 */
export function understand(data: Dataset, corrections: readonly Correction[] = []): Meaning {
  const said = new Map(corrections.flatMap((one) => (one.kind === 'role' ? [[one.column, one.role] as const] : [])));
  const columns: ColumnMeaning[] = [];
  const tables: TableMeaning[] = [];
  const doubts: Doubt[] = [];
  const merges: { doubt: Doubt; rows: number }[] = [];
  const apart = new Set(corrections.flatMap((one) => (one.kind === 'keep_apart' ? [keyOf(one.merge)] : [])));

  for (const table of data.tables) {
    const named = rowOf(table);
    const own = table.columns.map((column): ColumnMeaning => {
      const role = said.get(column.ref);
      return role ? { ref: column.ref, role, confidence: 'person', why: 'person', others: [] } : meaningOf(column, table, named);
    });
    columns.push(...own);
    const date = choose(table, corrections, 'main_date', candidates(own, ['date'], ['paid_date'], ['due_date']));
    const amount = choose(table, corrections, 'main_amount', bestAmounts(own, table));
    tables.push({ table: table.id, rowIs: rowOf(table, own.map((column) => column.role)), mainDate: date.chosen, mainAmount: amount.chosen });
    doubts.push(...date.doubts, ...amount.doubts);
    for (const column of table.columns) {
      const role = own.find((one) => one.ref === column.ref)?.role;
      if (column.type !== 'text' || !role || !NAMED.has(role)) continue;
      for (const { merge, rows } of sameNames(column)) {
        if (apart.has(keyOf(merge))) continue;
        merges.push({ rows, doubt: { id: `merge:${merge.column}:${plain(merge.keep)}`, kind: 'merge', table: table.id, columns: [], merge } });
      }
    }
  }
  merges.sort((a, b) => b.rows - a.rows);
  return {
    tables, columns, ...findJoins(data.tables, columns, tables),
    doubts: [...doubts, ...merges.slice(0, MOST_MERGES).map((one) => one.doubt)],
  };
}

function keyOf(merge: Merge): string {
  return JSON.stringify([merge.column, [merge.keep, ...merge.variants].sort()]);
}

/** The columns with the first of these roles that the table has. */
function candidates(columns: readonly ColumnMeaning[], ...roles: Role[][]): ColumnRef[] {
  for (const group of roles) {
    const found = columns.filter((column) => group.includes(column.role));
    // What the person said, or what the name says, wins over what was only deduced.
    const best = found.filter((column) => column.confidence === 'person' || column.confidence === 'high');
    if (found.length > 0) return (best.length > 0 ? best : found).map((column) => column.ref);
  }
  return [];
}

/** "Total" wins over "Subtotal": the second is already inside the first. */
function bestAmounts(columns: readonly ColumnMeaning[], table: Table): ColumnRef[] {
  // A list of services with a price each, and without quantities: the price is what was charged.
  const price: Role[] = columns.some((column) => column.role === 'quantity') || !columns.some((column) => column.role === 'date') ? [] : ['unit_price'];
  const found = candidates(columns, ['amount'], ['paid_amount'], price, ['cost']);
  const nameOf = (ref: ColumnRef): string => plain(table.columns.find((column) => column.ref === ref)?.name ?? '');
  const whole = found.filter((ref) => !/(?:^| )(?:subtotal|sub total|before tax|sin iva|neto|net|refund|refunded|reembolso)(?: |$)/.test(nameOf(ref)));
  const totals = whole.filter((ref) => /^(?:grand )?total(?: |$)/.test(nameOf(ref)));
  return totals.length === 1 ? totals : whole.length > 0 ? whole : found;
}

function choose(table: Table, corrections: readonly Correction[], kind: 'main_date' | 'main_amount', found: ColumnRef[]): { chosen: ColumnRef | null; doubts: Doubt[] } {
  const own = new Set(table.columns.map((column) => column.ref));
  const said = corrections.findLast((one) => one.kind === kind && one.table === table.id && own.has(one.column));
  if (said && 'column' in said) return { chosen: said.column, doubts: [] };
  const [first = null, second] = found;
  if (first === null || second === undefined) return { chosen: first, doubts: [] };
  return { chosen: first, doubts: [{ id: `${kind}:${table.id}`, kind, table: table.id, columns: found.slice(0, 3), merge: null }] };
}
