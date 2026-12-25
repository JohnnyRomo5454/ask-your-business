import type { Dataset, Language, RowSet } from '@ayb/contracts';
import { decimalToString, toIso } from '@ayb/exact';

/** Excel runs a cell that starts like this, also with the wide signs of an Asian keyboard, and some programs skip the blanks before. With a quote in front it is only text. */
const RISKY = /^[\s\u200b]*[=+\-@|%＝＋－＠]|^[\t\r]/;
const isNumber = (text: string): boolean => /^-?\d+(\.\d+)?$/.test(text);

export function safeCell(text: string): string {
  const safe = RISKY.test(text) && !isNumber(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The rows behind a number, as a CSV that Excel opens well, with the number of each row in the original sheet. */
export function rowsToCsv(data: Dataset, sets: readonly RowSet[], language: Language): string {
  const blocks = sets.flatMap(({ table: id, rows }) => {
    const table = data.tables.find((one) => one.id === id);
    if (!table) return [];
    const position = new Map(table.rowNumbers.map((row, index) => [row, index]));
    const head = [language === 'en' ? 'Sheet' : 'Hoja', language === 'en' ? 'Row' : 'Fila', ...table.columns.flatMap((column) => (column.currencies ? [column.name, language === 'en' ? 'Currency' : 'Moneda'] : [column.name]))];
    const lines = rows.flatMap((row) => {
      const index = position.get(row);
      if (index === undefined) return [];
      const cells = table.columns.flatMap((column) => {
        const cell = column.cells[index] ?? null;
        const text = cell === null ? (column.unread[index] ?? '') : typeof cell === 'bigint' ? decimalToString({ units: cell, scale: column.scale }) : typeof cell === 'number' ? toIso(cell) : typeof cell === 'boolean' ? (cell ? 'TRUE' : 'FALSE') : cell;
        return column.currencies ? [text, column.currencies[index] ?? ''] : [text];
      });
      return [[table.name, String(row), ...cells]];
    });
    return [[head, ...lines].map((line) => line.map(safeCell).join(',')).join('\r\n')];
  });
  return `\uFEFF${blocks.join('\r\n\r\n')}\r\n`;
}
