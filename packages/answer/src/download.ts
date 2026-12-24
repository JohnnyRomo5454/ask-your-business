import type { Dataset, Language, Report, RowSet } from '@ayb/contracts';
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

const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** The weekly report as one page, ready to print or to keep. It asks nothing from anywhere. */
export function reportToHtml(report: Report): string {
  const en = report.language === 'en';
  const list = (title: string, items: Report['changes']): string =>
    items.length === 0 ? '' : `<h2>${title}</h2><ol>${items.map((item) => `<li><p>${escape(item.sentence)}</p>${item.because ? `<p class="because">${escape(item.because)}</p>` : ''}</li>`).join('')}</ol>`;
  return `<!doctype html>
<html lang="${report.language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${escape(report.title)}</title>
<style>@page{margin:20mm}body{font:12pt/1.5 system-ui,sans-serif;color:#1b1430;max-width:42rem;margin:2rem auto;padding:0 1rem}h1{font-size:22pt;margin:0}h2{font-size:14pt;margin:2rem 0 .5rem;break-after:avoid}ol{padding-left:1.4rem}li{margin:0 0 .9rem;break-inside:avoid}p{margin:0}.because,.span,.notes{color:#6f6890}</style></head>
<body><h1>${escape(report.title)}</h1><p class="span">${escape(report.span)}</p>${list(en ? 'What changed' : 'Lo que cambió', report.changes)}${list(en ? 'Worth knowing' : 'Vale la pena saber', report.worth)}${report.notes.length > 0 ? `<div class="notes">${report.notes.map((note) => `<p>${escape(note)}</p>`).join('')}</div>` : ''}</body></html>
`;
}
