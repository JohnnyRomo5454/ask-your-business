import type { Language } from '@ayb/contracts';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Desk, DeskState } from './desk.ts';
import type { RowView, SheetView } from './protocol.ts';
import { group, TEXT } from './text.ts';

export const ROW = 28;
const HEAD = 30;
const EXTRA = 8;
const NONE: ReadonlyMap<number, RowView> = new Map();

/** Where the rows of the sheet are on the screen, for those that travel. */
export interface SheetPlace {
  /** The rectangle of a row, from the corner of the window. A row that is not in view leaves from the place where it would be. */
  rowRect(place: number): { x: number; y: number; width: number; height: number };
}

/** Only the rows in view exist. The rest is an empty space of the right height. */
export function Sheet({ desk, state, onPlace }: { desk: Desk; state: DeskState; onPlace: (place: SheetPlace) => void }) {
  const { file, marked, only, language, fileCount } = state;
  const text = TEXT[language];
  const sheet = file.sheets.find((one) => one.id === state.sheet) ?? file.sheets[0];
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 400 });
  const [known, setKnown] = useState<{ of: string; rows: ReadonlyMap<number, RowView> }>({ of: '', rows: NONE });

  const shows = state.pane.kind === 'doubt' ? (desk.doubt?.shows ?? null) : null;
  const own = useMemo(() => marked?.sets.find((set) => set.sheet === sheet?.id)?.rows ?? (shows?.sheet === sheet?.id ? shows?.rows : null) ?? [], [marked, shows, sheet?.id]);
  const chosen = useMemo(() => new Set(own), [own]);
  const count = only ? own.length : (sheet?.count ?? 0);
  const placeOf = (line: number): number => (only ? (own[line] ?? 0) : line);
  const from = Math.max(0, Math.floor(view.top / ROW) - EXTRA);
  const to = Math.min(count, Math.ceil((view.top + view.height) / ROW) + EXTRA);
  const lines = Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  const key = `${fileCount} ${language} ${sheet?.id ?? ''}`;

  // The rows of the file before are never shown, nor taken for rows of this one.
  const rows = known.of === key ? known.rows : NONE;
  useEffect(() => {
    const missing = lines.map(placeOf).filter((place) => !rows.has(place));
    if (!sheet || missing.length === 0) return;
    let late = false;
    // While somebody scrolls fast, only the place where they stop is asked.
    const timer = setTimeout(() => {
      desk.rows(sheet.id, missing).then((found) => {
        if (!late) setKnown((before) => ({ of: key, rows: new Map([...(before.of !== key || before.rows.size > 2000 ? [] : before.rows), ...found.map((row) => [row.at, row] as const)]) }));
      }, () => undefined);
    }, rows.size === 0 ? 0 : 40);
    return () => {
      late = true;
      clearTimeout(timer);
    };
  }, [key, from, to, only, own]);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = (): void => setView({ top: element.scrollTop, height: element.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  // The first marked row comes into view, and a new sheet starts at the top.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const [first] = own;
    element.scrollTop = first === undefined || only ? 0 : Math.max(0, first * ROW - ROW * 2);
    setView({ top: element.scrollTop, height: element.clientHeight });
  }, [key, own, only]);

  // What a doubt asks about may be a column that is out of sight.
  useLayoutEffect(() => {
    const element = box.current;
    const name = shows && shows.sheet === sheet?.id ? element?.querySelectorAll<HTMLElement>('.head [role="columnheader"]')[shows.column + 1] : null;
    if (element) element.scrollLeft = name ? Math.max(0, name.offsetLeft + name.offsetWidth - element.clientWidth) : 0;
  }, [key, shows]);

  useLayoutEffect(() => {
    onPlace({
      rowRect(place) {
        const element = box.current;
        if (!element || !sheet) return { x: 0, y: 0, width: 0, height: 0 };
        const { left, top, width, height } = element.getBoundingClientRect();
        const line = only ? own.indexOf(place) : place;
        const y = line * ROW - element.scrollTop + HEAD;
        if (line >= 0 && y >= HEAD - ROW && y < height) return { x: left, y: top + Math.max(HEAD, y), width, height: ROW - 1 };
        return { x: left, y: top + HEAD + (place / Math.max(1, sheet.count)) * (height - HEAD), width, height: 3 };
      },
    });
  });

  if (!sheet) return null;
  const template = `3.6rem ${sheet.columns.map((column) => `${Math.max(4, column.wide * 0.56 + 1.6).toFixed(1)}rem`).join(' ')}`;
  return (
    <section class="sheet" aria-label={text.sheet}>
      {marked && <MarkedBar desk={desk} state={state} />}
      <div class="sheet-rows" ref={box} tabIndex={0} role="table" aria-label={`${sheet.name}. ${text.scroll}`} aria-rowcount={count + 1} onScroll={(event) => setView({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight })}>
        <div class="line head" role="row" aria-rowindex={1} style={{ gridTemplateColumns: template }}>
          <span role="columnheader" class="row-number"><span class="hidden">{text.row}</span></span>
          {sheet.columns.map((column, i) => <span key={i} role="columnheader" class={column.right ? 'right' : ''}>{column.name}</span>)}
        </div>
        <div class="rows" role="rowgroup" style={{ height: `${count * ROW}px` }}>
          {lines.map((line) => <Line key={placeOf(line)} line={line} row={rows.get(placeOf(line))} sheet={sheet} template={template} marked={chosen.has(placeOf(line))} language={language} />)}
        </div>
      </div>
      <div class="tabs" role="tablist" aria-label={text.sheets}>
        {file.sheets.map((one) => (
          <button key={one.id} type="button" role="tab" aria-selected={one.id === sheet.id} onClick={() => desk.goToSheet(one.id)}>
            {one.name} <small>{group(one.count)}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

function Line({ line, row, sheet, template, marked, language }: { line: number; row: RowView | undefined; sheet: SheetView; template: string; marked: boolean; language: Language }) {
  return (
    <div class={marked ? 'line marked' : 'line'} role="row" aria-rowindex={line + 2} aria-selected={marked} style={{ gridTemplateColumns: template, top: `${line * ROW}px` }}>
      <span role={row ? 'rowheader' : 'cell'} class="row-number">{row?.number ?? ''}</span>
      {sheet.columns.map((column, i) => (
        <span key={i} role="cell" class={`${column.right ? 'right' : ''}${row?.odd.includes(i) ? ' odd' : ''}`} title={row?.odd.includes(i) ? TEXT[language].notValue : undefined}>{row?.cells[i] ?? ''}</span>
      ))}
    </div>
  );
}

/** What is marked in the sheet, and what can be done with it. */
function MarkedBar({ desk, state }: { desk: Desk; state: DeskState }) {
  const { marked, only, language } = state;
  const text = TEXT[language];
  if (!marked) return null;
  const main = marked.sets.find((set) => set.sheet === state.sheet) ?? marked.sets[0];
  const elsewhere = main?.elsewhere ?? 0;
  return (
    <div class="marked-bar">
      <p role="status"><strong>{text.rowsOf(group(main?.rows.length ?? 0), marked.name)}</strong>{elsewhere > 0 && ` ${text.elsewhere(group(elsewhere))}`}</p>
      <div>
        <button type="button" class="plain" aria-pressed={only} onClick={() => desk.toggleOnly()}>{only ? text.allRows : text.onlyThese}</button>
        <button type="button" class="plain" onClick={() => void desk.csv().then((csv) => save(csv, 'rows.csv', 'text/csv'))}>{text.download}</button>
        <button type="button" class="plain" onClick={() => desk.clear()}>{text.clear}</button>
      </div>
    </div>
  );
}

/** Hands a file to the person, made here and never uploaded. */
export function save(content: string, name: string, type: string): void {
  if (!content) return;
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
