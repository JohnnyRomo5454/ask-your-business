import type { Cell, Column, ColumnRef, Dataset, Join, Table, TableId } from '@ayb/contracts';

/** The values of a column as small numbers: comparing and grouping them is then the same for every type. */
export interface Codes {
  /** One per row. 0 is an empty cell. */
  readonly of: Int32Array;
  /** The value of each code. The first one is null. */
  readonly values: readonly Cell[];
}

/** Which row of another table each row meets, or -1. Null when it is the same table. */
export type Path = Int32Array | null;

/** The tables ready to be asked, with everything that is worth calculating once. */
export class Source {
  readonly #columns = new Map<ColumnRef, { table: Table; column: Column }>();
  readonly #tables = new Map<TableId, Table>();
  readonly #joins: readonly Join[];
  readonly #codes = new Map<ColumnRef, Codes>();
  readonly #paths = new Map<string, Path | undefined>();

  constructor(data: Dataset, joins: readonly Join[]) {
    for (const table of data.tables) {
      this.#tables.set(table.id, table);
      for (const column of table.columns) this.#columns.set(column.ref, { table, column });
    }
    this.#joins = joins.filter((join) => this.#columns.has(join.from) && this.#columns.has(join.to));
  }

  table(id: TableId): Table | undefined {
    return this.#tables.get(id);
  }

  column(ref: ColumnRef): Column | undefined {
    return this.#columns.get(ref)?.column;
  }

  tableOf(ref: ColumnRef): Table | undefined {
    return this.#columns.get(ref)?.table;
  }

  codes(ref: ColumnRef): Codes {
    const known = this.#codes.get(ref);
    if (known) return known;
    const cells = this.column(ref)?.cells ?? [];
    const of = new Int32Array(cells.length);
    const values: Cell[] = [null];
    const seen = new Map<Cell, number>([[null, 0]]);
    cells.forEach((cell, index) => {
      let code = seen.get(cell);
      if (code === undefined) {
        code = values.length;
        values.push(cell);
        seen.set(cell, code);
      }
      of[index] = code;
    });
    const codes = { of, values };
    this.#codes.set(ref, codes);
    return codes;
  }

  /** The shortest way from a table to another through the joins. Undefined when they do not meet. */
  path(from: TableId, to: TableId): Path | undefined {
    if (from === to) return null;
    const key = `${from}>${to}`;
    if (!this.#paths.has(key)) this.#paths.set(key, this.#walk(from, to));
    return this.#paths.get(key);
  }

  #walk(from: TableId, to: TableId): Path | undefined {
    const queue: { at: TableId; path: Int32Array | null }[] = [{ at: from, path: null }];
    const visited = new Set([from]);
    for (const { at, path } of queue) {
      if (at === to) return path;
      for (const join of this.#joins) {
        const next = this.tableOf(join.to)?.id;
        if (this.tableOf(join.from)?.id !== at || next === undefined || visited.has(next)) continue;
        visited.add(next);
        const step = this.#step(join);
        queue.push({ at: next, path: path ? path.map((row) => (row < 0 ? -1 : (step[row] ?? -1))) : step });
      }
    }
    return undefined;
  }

  #step(join: Join): Int32Array {
    const target = new Map<Cell, number>();
    this.column(join.to)?.cells.forEach((cell, index) => {
      if (cell !== null) target.set(cell, index);
    });
    return Int32Array.from(this.column(join.from)?.cells ?? [], (cell) => (cell === null ? -1 : (target.get(cell) ?? -1)));
  }
}
