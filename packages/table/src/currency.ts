// Symbols and codes, longest first so that "US$" is not read as "$".
const MARKS: readonly (readonly [string, string])[] = [
  ['US$', 'USD'], ['U$S', 'USD'], ['CA$', 'CAD'], ['C$', 'CAD'], ['MX$', 'MXN'], ['COP$', 'COP'], ['AR$', 'ARS'], ['AU$', 'AUD'], ['A$', 'AUD'],
  ['R$', 'BRL'], ['S/.', 'PEN'], ['S/', 'PEN'], ['€', 'EUR'], ['£', 'GBP'], ['¥', 'JPY'], ['₹', 'INR'], ['₡', 'CRC'], ['₲', 'PYG'], ['$', '$'],
];

export const CODES = new Set([
  'USD', 'CAD', 'EUR', 'GBP', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'BRL', 'UYU', 'BOB', 'PYG', 'CRC', 'GTQ', 'HNL', 'NIO', 'DOP', 'PAB', 'VES',
  'AUD', 'NZD', 'CHF', 'JPY', 'CNY', 'INR', 'SEK', 'NOK', 'DKK', 'PLN',
]);

/** Takes the currency off an amount: "US$ 1,200 " gives USD and "1,200". */
export function splitCurrency(text: string): { rest: string; currency: string | null } | null {
  let rest = text.trim();
  let currency: string | null = null;
  // At most one symbol and one code: "$1,200 CAD".
  for (let i = 0; i < 2; i++) {
    const code = /^([A-Za-z]{3})(?=[\s\d$.(-])|(?<=[\s\d$.)-])([A-Za-z]{3})$/.exec(rest);
    const word = (code?.[1] ?? code?.[2])?.toUpperCase();
    if (word && CODES.has(word)) {
      if (currency && currency !== '$' && currency !== word) return null;
      currency = word;
      rest = (code?.[1] ? rest.slice(3) : rest.slice(0, -3)).trim();
      continue;
    }
    const mark = MARKS.find(([symbol]) => rest.startsWith(symbol) || rest.endsWith(symbol));
    if (!mark) break;
    if (currency && mark[1] !== '$' && mark[1] !== currency) return null;
    if (!currency) currency = mark[1];
    rest = (rest.startsWith(mark[0]) ? rest.slice(mark[0].length) : rest.slice(0, -mark[0].length)).trim();
  }
  return { rest, currency };
}

/** The currency of an Excel format such as [$€-407] #,##0.00 or "$"#,##0. */
export function currencyInFormat(code: string): string | null {
  const tagged = /\[\$([^\]-]+)/.exec(code)?.[1];
  const quoted = [...code.matchAll(/"([^"]*)"|\\(.)/g)].map((match) => match[1] ?? match[2] ?? '').join('');
  for (const place of [tagged, quoted, code.replace(/"[^"]*"|\[[^\]]*\]/g, '')]) {
    if (!place) continue;
    const word = /[A-Z]{3}/.exec(place)?.[0];
    if (word && CODES.has(word)) return word;
    const mark = MARKS.find(([symbol]) => place.includes(symbol));
    if (mark) return mark[1];
  }
  return null;
}
