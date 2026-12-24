import type { Catalog, CatalogColumn, CatalogTable, ColumnRef, Measure, Role, SimpleMeasure, TableId } from '@ayb/contracts';
import { partsOf, tableOf } from '@ayb/contracts';

type RowIs = CatalogTable['rowIs'];

/** Questions about the catalog that the rules ask many times. */
export class Facts {
  readonly catalog: Catalog;
  readonly #tables: Map<TableId, CatalogTable>;

  constructor(catalog: Catalog) {
    this.catalog = catalog;
    this.#tables = new Map(catalog.tables.map((table) => [table.table, table]));
  }

  /** The first table whose rows are one of these, in this order. */
  tableWith(...kinds: RowIs[]): CatalogTable | null {
    for (const kind of kinds) {
      const table = this.catalog.tables.find((one) => one.rowIs === kind);
      if (table) return table;
    }
    return null;
  }

  /** Where what was sold is. */
  get sales(): CatalogTable | null {
    const named = this.tableWith('sale', 'order', 'invoice');
    return named ?? this.catalog.tables.find((table) => table.rowIs === 'row' && table.mainAmount !== null) ?? this.catalog.tables.find((table) => table.mainAmount !== null) ?? null;
  }

  columnIn(table: CatalogTable | null, ...roles: Role[]): CatalogColumn | null {
    for (const role of roles) {
      const column = table?.columns.find((one) => one.role === role);
      if (column) return column;
    }
    return null;
  }

  column(ref: ColumnRef): CatalogColumn | null {
    return this.#tables.get(tableOf(ref))?.columns.find((one) => one.ref === ref) ?? null;
  }

  table(id: TableId): CatalogTable | null {
    return this.#tables.get(id) ?? null;
  }

  /** How many joins there are from a table to another, or null when they do not meet. */
  distance(from: TableId, to: TableId): number | null {
    let ring = [from];
    const seen = new Set(ring);
    for (let steps = 0; ring.length > 0; steps++) {
      if (ring.includes(to)) return steps;
      ring = this.catalog.joins.filter((join) => ring.includes(tableOf(join.from))).map((join) => tableOf(join.to)).filter((table) => !seen.has(table));
      ring.forEach((table) => seen.add(table));
    }
    return null;
  }

  /** The nearest column that every one of these tables can reach. */
  nearest(bases: readonly TableId[], test: (column: CatalogColumn, table: CatalogTable) => boolean): CatalogColumn | null {
    let best: { column: CatalogColumn; steps: number } | null = null;
    for (const table of this.catalog.tables) {
      const steps = bases.map((base) => this.distance(base, table.table));
      if (steps.includes(null)) continue;
      const total = steps.reduce<number>((sum, one) => sum + (one ?? 0), 0);
      const column = table.columns.find((one) => test(one, table));
      if (column && (!best || total < best.steps)) best = { column, steps: total };
    }
    return best?.column ?? null;
  }

  has(role: Role): boolean {
    return this.catalog.tables.some((table) => table.columns.some((column) => column.role === role));
  }
}

export function basesOf(measure: Measure): TableId[] {
  return [...new Set(partsOf(measure).map((part: SimpleMeasure) => (part.op === 'count' ? part.table : tableOf(part.column))))];
}
