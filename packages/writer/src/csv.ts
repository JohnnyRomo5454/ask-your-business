export interface CsvOptions {
  readonly delimiter?: ',' | ';' | '\t' | '|';
  readonly newline?: '\n' | '\r\n';
  readonly encoding?: 'utf-8' | 'utf-8-bom' | 'windows-1252' | 'utf-16le';
  /** Quote every cell, as some exports do. */
  readonly quoteAll?: boolean;
}

// The characters that Windows-1252 keeps between 0x80 and 0x9f.
const HIGH = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

function encode(text: string, encoding: NonNullable<CsvOptions['encoding']>): Uint8Array {
  if (encoding === 'utf-8') return new TextEncoder().encode(text);
  if (encoding === 'utf-8-bom') return new TextEncoder().encode(`\uFEFF${text}`);
  if (encoding === 'windows-1252') {
    return Uint8Array.from(text, (character) => {
      const high = HIGH.indexOf(character);
      const code = high >= 0 ? 0x80 + high : character.charCodeAt(0);
      if (code > 0xff) throw new RangeError(`Windows-1252 has no ${character}`);
      return code;
    });
  }
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes.set([0xff, 0xfe]);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[2 + i * 2] = code & 0xff;
    bytes[3 + i * 2] = code >> 8;
  }
  return bytes;
}

/** Rows of text become the bytes of a CSV file. */
export function writeCsv(rows: readonly (readonly (string | null)[])[], options: CsvOptions = {}): Uint8Array {
  const { delimiter = ',', newline = '\n', encoding = 'utf-8', quoteAll = false } = options;
  const quote = (cell: string | null): string => {
    if (cell === null) return '';
    const needed = quoteAll || cell.includes(delimiter) || /["\r\n]/.test(cell);
    return needed ? `"${cell.replaceAll('"', '""')}"` : cell;
  };
  return encode(rows.map((row) => row.map(quote).join(delimiter) + newline).join(''), encoding);
}
