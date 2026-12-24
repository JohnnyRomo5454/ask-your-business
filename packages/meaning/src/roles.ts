import type { Column, ColumnMeaning, Role, Table, TableMeaning } from '@ayb/contracts';
import { ID_NAME, plain, RULES, rowFromName } from './words.ts';

interface Content {
  readonly filled: number;
  readonly distinct: number;
  /** Average length of its texts. */
  readonly length: number;
}

function contentOf(column: Column): Content {
  const values = column.cells.filter((cell) => cell !== null);
  const length = values.reduce<number>((sum, cell) => sum + (typeof cell === 'string' ? cell.length : 0), 0);
  return { filled: values.length, distinct: new Set(values).size, length: values.length ? length / values.length : 0 };
}

function every(column: Column, test: (cell: string) => boolean): boolean {
  let any = false;
  for (const cell of column.cells) {
    if (cell === null) continue;
    if (typeof cell !== 'string' || !test(cell)) return false;
    any = true;
  }
  return any;
}

/** Whether the content allows the role that the name suggests. */
function allows(role: Role, column: Column, content: Content, table: Table): boolean {
  switch (role) {
    case 'hour':
      if (column.type === 'text') return every(column, (cell) => /^\d{1,2}:\d{2}/.test(cell));
      return column.scale === 0 && column.cells.every((cell) => cell === null || (typeof cell === 'bigint' && cell >= 0n && cell <= 24n));
    case 'amount':
      // "Total" next to a column with real money, and with small whole numbers, is how many.
      return !(column.type === 'number' && column.scale === 0 && table.columns.some((other) => other !== column && other.type === 'money'));
    case 'status':
      // CA and TX are places, whatever "State" also means.
      return content.distinct <= Math.max(12, content.filled / 10) && !every(column, (cell) => /^[A-Z]{2}$/.test(cell));
    case 'channel':
    case 'payment_method':
      return content.distinct <= Math.max(12, content.filled / 10);
    default:
      return true;
  }
}

function fromContent(column: Column, content: Content): { role: Role; sure: boolean; others: Role[] } {
  switch (column.type) {
    case 'date': return { role: 'date', sure: true, others: ['due_date', 'paid_date'] };
    case 'money': return { role: 'amount', sure: false, others: ['cost', 'unit_price', 'number'] };
    case 'percent': return { role: 'percent', sure: true, others: [] };
    case 'boolean': return { role: 'flag', sure: true, others: [] };
    case 'number': return { role: 'number', sure: false, others: ['quantity', 'amount'] };
    case 'text': break;
  }
  if (every(column, (cell) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cell)) || every(column, (cell) => /^\+?[\d\s().-]{7,}$/.test(cell) && /[\s().-]/.test(cell))) {
    return { role: 'contact', sure: true, others: [] };
  }
  if (every(column, (cell) => /\d/.test(cell) && /^[\p{L}\d#/-]+$/u.test(cell)) && content.distinct > content.filled * 0.5) return { role: 'id', sure: true, others: [] };
  if (content.length > 40) return { role: 'note', sure: false, others: ['label'] };
  if (content.filled >= 8 && content.distinct <= content.filled / 4) return { role: 'category', sure: false, others: ['product', 'customer', 'status'] };
  return { role: 'label', sure: false, others: ['customer', 'product', 'category'] };
}

export function meaningOf(column: Column, table: Table, rowIs: TableMeaning['rowIs']): ColumnMeaning {
  const words = plain(column.name);
  const content = contentOf(column);
  const { ref } = column;
  const answer = (role: Role, confidence: ColumnMeaning['confidence'], why: ColumnMeaning['why'], others: Role[] = []): ColumnMeaning =>
    ({ ref, role, confidence, why, others: others.filter((other) => other !== role).slice(0, 3) });
  const guess = fromContent(column, content);

  if (column.type === 'text' && /^(?:full )?(?:name|nombre)(?: completo)?$/.test(words)) {
    if (rowIs === 'customer' || rowIs === 'product' || rowIs === 'project') return answer(rowIs, 'high', 'name_and_content');
  }
  // An invoice number is a text full of digits; the name of a job is not.
  const coded = column.type === 'text' && every(column, (cell) => /\d/.test(cell) && !/\s/.test(cell));
  if (coded && ID_NAME.test(words) && guess.role !== 'contact') return answer('id', 'high', 'name_and_content');

  if (column.type === 'text' && /(?:^| )state(?: |$)/.test(words) && every(column, (cell) => /^[A-Z]{2}$/.test(cell))) return answer('place', 'high', 'name_and_content', ['status']);
  const fitting = RULES.filter((rule) => rule.name.test(words) && rule.types.includes(column.type) && allows(rule.role, column, content, table));
  const [first, ...rest] = fitting;
  if (first) return answer(first.role, 'high', first.role === guess.role || guess.others.includes(first.role) ? 'name_and_content' : 'name', [...rest.map((rule) => rule.role), ...guess.others]);
  if (column.type === 'number' && /(?:^| )(?:total|totals|sold|vendidos?|count)(?: |$)/.test(words)) return answer('quantity', 'medium', 'name_and_content', guess.others);
  return answer(guess.role, guess.sure ? 'medium' : 'low', 'content', guess.others);
}

/** What a row of the table is: from its name, and if that says nothing, from its columns. */
export function rowOf(table: Table, roles: readonly Role[] = []): TableMeaning['rowIs'] {
  const named = rowFromName(table.name);
  if (named) return named;
  if (roles.includes('due_date')) return 'invoice';
  if (roles.includes('supplier') && roles.includes('amount')) return 'expense';
  const has = (...some: Role[]): boolean => some.some((role) => roles.includes(role));
  if (has('product', 'customer') && has('date', 'paid_date') && has('amount', 'quantity', 'unit_price', 'paid_amount')) return 'sale';
  return 'row';
}
