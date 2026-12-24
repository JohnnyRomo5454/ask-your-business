import { Unreadable, type Limits, type RawRow, type RawSheet } from './raw.ts';

/** Text of the bytes, and whether the encoding had to be assumed. */
export function decodeText(bytes: Uint8Array): { text: string; assumed: boolean } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes), assumed: false };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes), assumed: false };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), assumed: false };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), assumed: true };
  }
}

const DELIMITERS = [',', ';', '\t', '|'] as const;
/** Excel does not keep more in a cell. A quote that opens and passes this never closes. */
const LONGEST_CELL = 32_767 * 2;

/** Records of a CSV, blank ones included, because they also count as rows. */
export function* records(text: string, delimiter: string): Generator<string[]> {
  let at = 0;
  while (at < text.length) {
    const record: string[] = [];
    for (;;) {
      let cell = '';
      let done = false;
      if (text[at] === '"') {
        let from = at + 1;
        let body = '';
        for (;;) {
          const quote = text.indexOf('"', from);
          if (quote < 0 || quote - at > LONGEST_CELL) break;
          body += text.slice(from, quote);
          if (text[quote + 1] === '"') {
            body += '"';
            from = quote + 2;
            continue;
          }
          cell = body;
          at = quote + 1;
          done = true;
          break;
        }
      }
      // Whatever is left up to the separator is written as it comes, quotes included.
      let end = at;
      while (end < text.length && text[end] !== delimiter && text[end] !== '\n' && text[end] !== '\r') end++;
      const tail = text.slice(at, end);
      cell = done ? cell + tail : tail;
      record.push(cell);
      at = end;
      if (text[at] !== delimiter || at >= text.length) break;
      at++;
    }
    if (text[at] === '\r') at++;
    if (text[at] === '\n') at++;
    yield record;
  }
}

/** The separator that splits most lines in the same number of cells. */
export function findDelimiter(text: string): string {
  let best = { delimiter: ',', score: 0 };
  for (const delimiter of DELIMITERS) {
    const widths = new Map<number, number>();
    let total = 0;
    for (const record of records(text.slice(0, 200_000), delimiter)) {
      if (record.length === 1 && record[0] === '') continue;
      widths.set(record.length, (widths.get(record.length) ?? 0) + 1);
      if (++total >= 200) break;
    }
    for (const [width, times] of widths) {
      const score = width < 2 ? 0 : times / total + Math.min(width, 20) / 1000;
      if (score > best.score) best = { delimiter, score };
    }
  }
  return best.delimiter;
}

export function readCsv(bytes: Uint8Array, name: string, limits: Limits): RawSheet {
  const { text: decoded, assumed } = decodeText(bytes);
  let text = decoded.replace(/^\uFEFF/, '');
  // A spreadsheet has no control characters; a picture or a program does.
   
  const strange = text.slice(0, 20_000).match(/[\u0000-\u0008\u000e-\u001a\u001c-\u001f]/g)?.length ?? 0;
  if (strange > 0 && (text.slice(0, 20_000).includes('\u0000') || strange > 5)) throw new Unreadable('not_a_spreadsheet');
  if (/^\s*(<!doctype|<html|<\?xml|\{\\rtf|%PDF)/i.test(text)) throw new Unreadable('not_a_spreadsheet');

  // Excel lets the first line say the separator: "sep=;".
  const said = /^"?sep=(.)"?\r?\n/i.exec(text);
  if (said) text = text.slice(said[0].length);
  const delimiter = said?.[1] ?? findDelimiter(text);
  const rows: RawRow[] = [];
  let number = said ? 1 : 0;
  for (const record of records(text, delimiter)) {
    number++;
    if (record.every((cell) => cell === '')) continue;
    let width = record.length;
    while (width > 0 && record[width - 1] === '') width--;
    if (width > limits.columns) throw new Unreadable('too_many_columns');
    rows.push({ number, cells: record.slice(0, width).map((cell) => (cell === '' ? null : cell)) });
    if (rows.length > limits.rows) throw new Unreadable('too_many_rows');
  }
  return { name, hidden: false, rows, hiddenRows: [], hiddenColumns: [], merged: { filled: [], numbers: [] }, encodingAssumed: assumed };
}
