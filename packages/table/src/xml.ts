import { Unreadable } from './raw.ts';

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  // Only the five entities of XML: a file cannot define its own, so it cannot make them grow.
  return text.replace(/&(?:#x([0-9a-fA-F]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/g, (whole, hex?: string, decimal?: string, name?: string) => {
    if (name) return NAMED[name] ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

export function attribute(attributes: string, name: string): string | null {
  for (let from = 0; ;) {
    const at = attributes.indexOf(name, from);
    if (at < 0) return null;
    from = at + name.length;
    const before = attributes.charCodeAt(at - 1);
    const quote = attributes[from + 1];
    if ((at === 0 || before <= 32) && attributes[from] === '=' && (quote === '"' || quote === "'")) {
      const end = attributes.indexOf(quote, from + 2);
      return end < 0 ? null : decodeEntities(attributes.slice(from + 2, end));
    }
  }
}

export interface XmlReader {
  open?: (name: string, attributes: string) => void;
  text?: (text: string) => void;
  close?: (name: string) => void;
}

/** Walks a document without building it. Prefixes are removed: <x:row> is row. */
export function readXml(xml: string, reader: XmlReader): void {
  let at = 0;
  for (;;) {
    const open = xml.indexOf('<', at);
    if (open < 0) return;
    if (open > at && reader.text) reader.text(decodeEntities(xml.slice(at, open)));
    const next = xml[open + 1];
    if (next === '!' || next === '?') {
      if (xml.startsWith('<![CDATA[', open)) {
        const end = xml.indexOf(']]>', open);
        if (end < 0) throw new Unreadable('damaged');
        reader.text?.(xml.slice(open + 9, end));
        at = end + 3;
        continue;
      }
      const mark = xml.startsWith('<!--', open) ? '-->' : '>';
      const end = xml.indexOf(mark, open);
      if (end < 0) throw new Unreadable('damaged');
      at = end + mark.length;
      continue;
    }
    let end = xml.indexOf('>', open);
    if (end < 0) throw new Unreadable('damaged');
    let tag = xml.slice(open + 1, end);
    // A ">" inside a quoted attribute does not end the tag.
    while (tag.includes('"') && (tag.split('"').length - 1) % 2 === 1) {
      end = xml.indexOf('>', end + 1);
      if (end < 0) throw new Unreadable('damaged');
      tag = xml.slice(open + 1, end);
    }
    at = end + 1;
    if (tag[0] === '/') {
      reader.close?.(tag.slice(tag.indexOf(':') + 1 || 1).trim());
      continue;
    }
    const alone = tag.endsWith('/');
    const space = tag.search(/\s/);
    const full = space < 0 ? (alone ? tag.slice(0, -1) : tag) : tag.slice(0, space);
    const name = full.slice(full.indexOf(':') + 1);
    reader.open?.(name, space < 0 ? '' : tag.slice(space + 1));
    if (alone) reader.close?.(name);
  }
}
