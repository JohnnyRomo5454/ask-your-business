import type { Language } from '@ayb/contracts';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { BlockView, MarkView } from './protocol.ts';
import { group, TEXT } from './text.ts';

interface ChartProps {
  readonly block: BlockView;
  readonly language: Language;
  /** The bar whose rows are marked in the sheet. */
  readonly chosen: number | null;
  /** The rows are still on their way: the bars keep their place and are not seen yet. */
  readonly waiting: boolean;
  readonly onMark: (mark: number, name: string) => void;
}

/** How wide a letter is, at the normal size of the browser: names wider than their place are drawn in another way. */
const LETTER = 7.4;
const VALUE_LETTER = 8.4;
const TICK_LETTER = 7;

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0, zoom: 1 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Who sees less asks the browser for bigger letters, and then less of them fit.
    const measure = (): void => setSize({ width: element.clientWidth, height: element.clientHeight, zoom: (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16 });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return { ref, ...size };
}

const nameOf = (mark: MarkView, block: BlockView): string => (block.series[mark.series] ? `${block.series[mark.series]}, ${mark.label}` : mark.label);

/** The numbers of the scale have their own place on the left: over the bars they would dirty them. */
const gutterOf = (block: BlockView, zoom: number): number => Math.max(...block.ticks.map((tick) => tick.text.length), 0) * TICK_LETTER * zoom + 6;
const Ticks = ({ block }: { block: BlockView }) => <>{block.ticks.map((tick) => <div key={tick.at} class="tick" style={{ bottom: `${tick.at * 100}%` }}><span>{tick.text}</span></div>)}</>;

/** With something under zero, the thick line is at zero and not at the bottom. */
const plotOf = (block: BlockView): string => (block.zero > 0 ? 'plot below' : 'plot');
const Zero = ({ block }: { block: BlockView }) => (block.zero > 0 ? <div class="zero" style={{ bottom: `${block.zero * 100}%` }} /> : null);

/** Under the chart, the year is written the first time and when it changes. Said aloud, a bar always has its year. */
export function shortNames(labels: readonly string[], every: number): (string | null)[] {
  let year = '';
  return labels.map((label, i) => {
    if (i % every !== 0) return null;
    const [, name, own] = /^(.*\D)\s(\d{4})$/.exec(label) ?? [];
    if (name === undefined || own === undefined) return label;
    const said = own === year;
    year = own;
    return said ? name : label;
  });
}
/** One name of every so many, so that they do not step on each other. */
const everyOf = (labels: readonly string[], slot: number, letter: number): number => Math.max(1, Math.ceil((Math.max(...labels.flatMap((label) => label.split(' ').map((word) => word.length))) * letter + 4) / slot));

function describe(mark: MarkView, block: BlockView, language: Language): string {
  const text = TEXT[language];
  return [nameOf(mark, block), mark.text, mark.before && `${text.before} ${mark.before.text}`, mark.incomplete && text.soFar, text.rowsOf(group(mark.count), ''), text.seeRows].filter(Boolean).join(', ');
}

export function Chart(props: ChartProps) {
  const { block } = props;
  if (block.marks.length === 0) return null;
  const kind = { bars: Bars, line: Line, number: Total, list: List }[block.kind];
  const Drawing = kind;
  const before = block.kind === 'bars' && block.marks.some((mark) => mark.before !== null);
  return (
    <div class={`chart chart-${block.kind}${props.waiting ? ' waiting' : ''}`} role="group" aria-label={TEXT[props.language].chart}>
      {(block.series.length > 1 || before) && (
        <ul class="legend">
          {block.series.length > 1 && block.series.map((name, i) => <li key={name}><i class={`shade-${i}`} />{name}</li>)}
          {before && <li><i class="line-before" />{TEXT[props.language].before}</li>}
        </ul>
      )}
      <Drawing {...props} />
    </div>
  );
}

function Bar({ mark, index, block, language, chosen, onMark, across }: ChartProps & { mark: MarkView; index: number; across: boolean }) {
  const percent = (value: number): string => `${(value * 100).toFixed(3)}%`;
  const place = across ? { left: percent(mark.start), width: percent(mark.size) } : { bottom: percent(mark.start), height: percent(mark.size) };
  const before = mark.before && (across ? { left: percent(mark.before.start), width: percent(mark.before.size) } : { bottom: percent(mark.before.start), height: percent(mark.before.size) });
  return (
    <button type="button" class={`bar${mark.strong ? '' : ' quiet'}${chosen === index ? ' chosen' : ''}`} aria-label={describe(mark, block, language)} aria-pressed={chosen === index} disabled={mark.count === 0} onClick={() => onMark(index, nameOf(mark, block))}>
      <span class={`fill shade-${mark.series}${mark.incomplete ? ' open' : ''}${mark.negative ? ' negative' : ''}`} data-mark={index} style={place} />
      {before && <span class="was" style={before} />}
    </button>
  );
}

/** Bars that stand up, or that lie down when their names do not fit under them. */
function Bars(props: ChartProps) {
  const { block } = props;
  const { ref, width, height, zoom } = useSize();
  const names = [...new Map(block.marks.map((mark) => [mark.label, mark])).values()];
  const letter = LETTER * zoom;
  const single = block.series.length <= 1;
  // Every value if they fit; if not, only the one that the sentence talks about, and the scale takes its own place.
  const widest = Math.max(...block.marks.map((mark) => mark.text.length)) * VALUE_LETTER * zoom;
  const all = single && widest < width / Math.max(1, names.length) + 2;
  const gutter = all ? 0 : gutterOf(block, zoom);
  const slot = (width - gutter) / Math.max(1, names.length);
  const longestWord = Math.max(...names.flatMap((mark) => mark.label.split(' ').map((word) => word.length)));
  const lying = !block.ordered && (longestWord * letter > slot - 6 || Math.max(...names.map((mark) => mark.label.length)) * letter > (slot - 6) * 2.6);

  if (lying) {
    const line = Math.max(28 * zoom, Math.min(46 * zoom, height / block.marks.length));
    return (
      <div class="lying" ref={ref} tabIndex={line * block.marks.length > height + 1 ? 0 : -1}>
        {width > 0 && block.marks.map((mark, i) => (
          <div key={i} class="lying-line" style={{ height: `${line}px`, '--value': `${widest}px` }}>
            <span class="name" aria-hidden="true">{nameOf(mark, block)}</span>
            <span class="track"><Bar {...props} mark={mark} index={i} across /></span>
            <span class={mark.strong ? 'value strong' : 'value'} aria-hidden="true">{mark.text}</span>
          </div>
        ))}
      </div>
    );
  }
  // A thin bar is touched in all of its place, up to the next one.
  const touch = (mark: MarkView): number => (single ? Math.max(mark.width, 1 / names.length) : mark.width);
  const labels = names.map((mark) => mark.label);
  const shown = shortNames(labels, everyOf(labels, slot, letter));
  const [only] = names.filter((mark) => mark.strong).length === 1 ? names.filter((mark) => mark.strong) : [];
  return (
    <div class="standing" style={{ paddingLeft: `${gutter}px` }}>
      <div class={plotOf(block)} ref={ref}>
        <Zero block={block} />
        {!all && <Ticks block={block} />}
        {width > 0 && block.marks.map((mark, i) => (
          <div key={i} class="slot" style={{ left: `${(mark.at - touch(mark) / 2) * 100}%`, width: `${touch(mark) * 100}%`, '--edge': `${(50 * (touch(mark) - mark.width)) / touch(mark)}%` }}>
            <Bar {...props} mark={mark} index={i} across={false} />
            {(all || (mark.strong && block.marks.some((one) => !one.strong))) && <span class={mark.strong ? 'value strong' : 'value'} style={mark.negative ? { top: `calc(${(1 - mark.start) * 100}% + 4px)` } : { bottom: `calc(${(mark.start + mark.size) * 100}% + 4px)` }} aria-hidden="true">{mark.text}</span>}
          </div>
        ))}
      </div>
      <div class="names" aria-hidden="true">
        {names.map((mark, i) => (
          <span key={mark.label} class={mark.strong ? 'strong' : ''} style={{ width: `${100 / names.length}%` }}>
            {shown[i] ?? (mark === only ? mark.label : '')}{mark.incomplete && slot > 60 * zoom && <em>{TEXT[props.language].soFar}</em>}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Many periods, or several lines. One stop for the keyboard, and the arrows go from point to point. */
function Line(props: ChartProps) {
  const { block, language, chosen, onMark } = props;
  const { ref, width, zoom } = useSize();
  const [near, setNear] = useState<number | null>(null);
  const series = [...new Set(block.marks.map((mark) => mark.series))].sort((a, b) => a - b);
  const top = (mark: MarkView): number => (mark.negative ? mark.start : mark.start + mark.size);
  const shown = near ?? chosen;
  const current = shown === null ? null : block.marks[shown];
  const names = block.marks.filter((mark) => mark.series === series[0]);
  const labels = shortNames(names.map((mark) => mark.label), Math.max(1, Math.ceil((names.length * 44 * zoom) / Math.max(1, width - gutterOf(block, zoom)))));
  const pick = (event: { clientX: number; clientY: number; currentTarget: HTMLElement }): number => {
    const { left, top: up, width: w, height: h } = event.currentTarget.getBoundingClientRect();
    const [x, y] = [(event.clientX - left) / w, 1 - (event.clientY - up) / h];
    let best = 0;
    // First the nearest moment, and between several lines, the nearest one.
    block.marks.forEach((mark, i) => {
      const distance = (one: MarkView): number => Math.abs(one.at - x) * 1000 + Math.abs(top(one) - y);
      if (distance(mark) < distance(block.marks[best] ?? mark)) best = i;
    });
    return best;
  };
  const move = (by: number): void => {
    const from = shown ?? 0;
    const own = block.marks.map((mark, i) => ({ mark, i })).filter(({ mark }) => mark.series === (current ?? block.marks[0])?.series);
    const at = own.findIndex(({ i }) => i === from);
    setNear(own[Math.min(own.length - 1, Math.max(0, at + by))]?.i ?? 0);
  };
  const step = (by: number): void => {
    const mark = current ?? block.marks[0];
    const next = series[(series.indexOf(mark?.series ?? 0) + by + series.length) % series.length];
    const index = block.marks.findIndex((one) => one.series === next && one.label === mark?.label);
    if (index >= 0) setNear(index);
  };
  return (
    <div class="standing" style={{ paddingLeft: `${gutterOf(block, zoom)}px` }}>
      <div class={plotOf(block)} ref={ref}>
        <Zero block={block} />
        <Ticks block={block} />
        <button
          type="button" class="line-area" aria-label={describe(current ?? (block.marks[0] as MarkView), block, language)}
          onPointerMove={(event) => setNear(pick(event))} onPointerLeave={() => setNear(null)}
          onKeyDown={(event) => {
            const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
            const across = { ArrowUp: -1, ArrowDown: 1 }[event.key];
            if (by) move(by);
            else if (across) step(across);
            else return;
            event.preventDefault();
          }}
          onClick={(event) => {
            const index = event.detail === 0 ? (shown ?? 0) : pick(event);
            const mark = block.marks[index];
            if (mark && mark.count > 0) onMark(index, nameOf(mark, block));
          }}
        >
          <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
            {series.map((one) => <polyline key={one} class={`stroke-${one}`} points={block.marks.filter((mark) => mark.series === one).map((mark) => `${(mark.at * 1000).toFixed(1)},${((1 - top(mark)) * 1000).toFixed(1)}`).join(' ')} />)}
          </svg>
          {block.marks.map((mark, i) => <i key={i} class={`point shade-${mark.series}${i === shown ? ' near' : ''}`} data-mark={i} style={{ left: `${mark.at * 100}%`, bottom: `${top(mark) * 100}%` }} />)}
        </button>
        {current && <p class="readout" style={{ left: `${Math.min(82, Math.max(18, current.at * 100))}%`, bottom: `calc(${top(current) * 100}% + 14px)` }} aria-hidden="true"><b>{current.text}</b> {nameOf(current, block)}</p>}
      </div>
      <div class="names" aria-hidden="true">
        {labels.map((label, i) => <span key={i} style={{ width: `${100 / names.length}%` }}>{label}</span>)}
      </div>
    </div>
  );
}

/** One number is also made of rows: a single bar, with the one before under it when they are compared. */
function Total(props: ChartProps) {
  const { block, language } = props;
  const [mark] = block.marks;
  if (!mark) return null;
  const drawn = mark.size > 0;
  return (
    <div class="total">
      <p class="headline">{block.headline ?? mark.text}</p>
      {drawn && <div class={`track tall${mark.size < 1 && !mark.before ? ' whole' : ''}`}><Bar {...props} mark={{ ...mark, before: null }} index={0} across /></div>}
      {drawn && mark.before && mark.before.size > 0 && (
        <div class="past"><div class="track"><span class="fill quiet-fill" style={{ left: `${mark.before.start * 100}%`, width: `${mark.before.size * 100}%` }} /></div><p>{TEXT[language].before}: {mark.before.text}</p></div>
      )}
    </div>
  );
}

function List(props: ChartProps) {
  const { block, chosen, onMark, language } = props;
  return (
    <ol class="list" tabIndex={0}>
      {block.marks.map((mark, i) => (
        <li key={i}>
          <button type="button" class={chosen === i ? 'chosen' : ''} aria-pressed={chosen === i} aria-label={describe(mark, block, language)} disabled={mark.count === 0} onClick={() => onMark(i, nameOf(mark, block))}>
            <span class="name">{mark.label}</span>
            <span class="track"><span class={`fill${mark.strong ? '' : ' quiet-fill'}`} data-mark={i} style={{ left: `${mark.start * 100}%`, width: `${mark.size * 100}%` }} /></span>
            <span class="value">{mark.text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
