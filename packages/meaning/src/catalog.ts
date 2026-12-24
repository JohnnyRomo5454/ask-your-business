import type { Catalog, Dataset, Meaning, Role } from '@ayb/contracts';
import { toIso } from '@ayb/exact';

/** Columns whose values are names that somebody would say in a question. */
const SPOKEN: ReadonlySet<Role> = new Set(['customer', 'product', 'category', 'status', 'person', 'project', 'supplier', 'place', 'channel', 'reason', 'payment_method', 'label', 'hour']);
const MOST_VALUES = 3000;

/** What a planner may know: names of columns, what they are, and the names inside them. Never a row. */
export function catalogOf(data: Dataset, meaning: Meaning): Catalog {
  const roles = new Map(meaning.columns.map((column) => [column.ref, column.role]));
  return {
    joins: meaning.joins.map(({ from, to }) => ({ from, to })),
    tables: data.tables.flatMap((table) => {
      const about = meaning.tables.find((one) => one.table === table.id);
      if (!about) return [];
      const columns = table.columns.map((column) => {
        const role = roles.get(column.ref) ?? 'label';
        const values = column.type === 'text' && SPOKEN.has(role) ? [...new Set(column.cells.filter((cell) => typeof cell === 'string'))].sort() : [];
        let [first, last] = [Infinity, -Infinity];
        if (column.type === 'date') {
          for (const cell of column.cells) {
            if (typeof cell !== 'number') continue;
            first = Math.min(first, cell);
            last = Math.max(last, cell);
          }
        }
        return {
          ref: column.ref, name: column.name, type: column.type, role, scale: column.scale, currency: column.currency,
          values: values.length > MOST_VALUES ? [] : values,
          first: first <= last ? toIso(first) : null, last: first <= last ? toIso(last) : null,
        };
      });
      return [{ ...about, name: table.name, columns }];
    }),
  };
}
