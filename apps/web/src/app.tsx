import type { Language, Role } from '@ayb/contracts';
import type { SampleId } from '@ayb/samples';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Chart } from './chart.tsx';
import type { Desk, DeskState } from './desk.ts';
import { calm, fly, type Rect, type Trip } from './flight.ts';
import type { AnswerView } from './protocol.ts';
import { Sheet, type SheetPlace } from './sheet.tsx';
import { FIRST_QUESTION, group, TEXT } from './text.ts';
import { canListen, listen } from './voice.ts';

const SAMPLES: readonly SampleId[] = ['cafe', 'builder', 'shop'];
const HOME = 'https://johnnyromo5454.github.io/';
/** The colors of the shades, for the canvas. The same ones are in the style sheet. */
const SHADES = ['#6b3df5', '#1b1430', '#a58bf9', '#3c1fa3', '#c4b5fb'];
const QUIET = '#b9a6fa';

function useDesk(desk: Desk): DeskState {
  const [state, setState] = useState(desk.state);
  useLayoutEffect(() => desk.subscribe(() => setState(desk.state)), [desk]);
  return state;
}

export function App({ desk, work, onSpeak }: { desk: Desk; work: boolean; onSpeak: (language: Language) => void }) {
  const state = useDesk(desk);
  const { language, pane, marked, playing } = state;
  const text = TEXT[language];
  const canvas = useRef<HTMLCanvasElement>(null);
  const answerBox = useRef<HTMLDivElement>(null);
  const place = useRef<SheetPlace | null>(null);
  const stop = useRef<() => void>(() => undefined);
  const [waiting, setWaiting] = useState(false);
  const [dropping, setDropping] = useState(false);
  const answer = pane.kind === 'answer' ? pane.answer : null;

  useExample(desk, playing, language);

  // ---- the trip of the rows
  const barsOf = (view: AnswerView, only: { block: number; mark: number } | null): Trip['bars'] => {
    if (view.kind !== 'answer' || !answerBox.current || !place.current) return [];
    const blocks = answerBox.current.querySelectorAll<HTMLElement>('[data-block]');
    return view.blocks.flatMap((block, b) => {
      const element = blocks[b];
      if (!element) return [];
      const visible = element.getBoundingClientRect();
      return block.marks.flatMap((mark, m) => {
        if (only && (only.block !== b || only.mark !== m)) return [];
        if (mark.sheet !== desk.state.sheet) return [];
        const drawn = element.querySelector(`[data-mark="${m}"]`)?.getBoundingClientRect();
        if (!drawn || drawn.bottom < visible.top || drawn.top > visible.bottom) return [];
        const across = block.kind === 'number' || block.kind === 'list' || drawn.width > drawn.height * 3;
        const rows = mark.spots.map((spot): Rect => (place.current as SheetPlace).rowRect(spot));
        const strong = mark.strong || block.kind === 'line' || block.series.length > 1;
        return [{ rect: drawn, color: strong ? (SHADES[mark.series] ?? QUIET) : QUIET, rows, across }];
      });
    });
  };
  const travel = (trip: Trip, then: () => void): void => {
    stop.current();
    if (!canvas.current) return then();
    stop.current = fly(canvas.current, trip, then);
  };

  const shown = answer?.kind === 'answer' ? `${state.fileCount} ${answer.id} ${language}` : null;
  const last = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (shown === last.current) return;
    last.current = shown;
    stop.current();
    if (!shown || !answer || calm()) return setWaiting(false);
    setWaiting(true);
    // One frame later the bars know their size, and the sheet is on the right tab.
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => travel({ bars: barsOf(answer, null), back: false }, () => setWaiting(false))));
    return () => cancelAnimationFrame(frame);
  }, [shown]);

  // What comes next starts at its top, wherever the last one was left.
  const page = `${pane.kind} ${pane.kind === 'answer' ? pane.answer.id : pane.kind === 'doubt' ? pane.at : ''}`;
  useLayoutEffect(() => answerBox.current?.scrollTo(0, 0), [page]);

  const markedKey = marked ? `${marked.answer} ${marked.block} ${marked.mark}` : null;
  useLayoutEffect(() => {
    if (!marked || !answer || calm()) return;
    const frame = requestAnimationFrame(() => {
      setWaiting(false);
      travel({ bars: barsOf(answer, { block: marked.block, mark: marked.mark }), back: true }, () => undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [markedKey]);

  // ---- a file dropped anywhere
  useEffect(() => {
    let inside = 0;
    const has = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') ?? false;
    const over = (event: DragEvent): void => { if (has(event)) event.preventDefault(); };
    const enter = (event: DragEvent): void => { if (has(event)) { inside++; setDropping(true); } };
    const leave = (event: DragEvent): void => { if (has(event) && --inside <= 0) { inside = 0; setDropping(false); } };
    const drop = (event: DragEvent): void => {
      if (!has(event)) return;
      event.preventDefault();
      inside = 0;
      setDropping(false);
      open(event.dataTransfer?.files[0]);
    };
    const on = [['dragover', over], ['dragenter', enter], ['dragleave', leave], ['drop', drop]] as const;
    on.forEach(([name, listener]) => window.addEventListener(name, listener));
    return () => on.forEach(([name, listener]) => window.removeEventListener(name, listener));
  }, [desk]);
  const open = (file: File | undefined): void => {
    if (file) void desk.openFile(file.name, async () => (file.size > 41 * 1024 * 1024 ? new Uint8Array(41 * 1024 * 1024) : new Uint8Array(await file.arrayBuffer())));
  };

  const picker = useRef<HTMLInputElement>(null);
  return (
    <div class="desk" onPointerDown={() => desk.take()} onKeyDown={() => desk.take()}>
      <header>
        <h1>{text.title}</h1>
        <nav aria-label={text.business}>
          {SAMPLES.map((id) => <button key={id} type="button" aria-pressed={state.business === id && pane.kind !== 'upload'} onClick={() => void desk.openSample(id)}>{text.businesses[id]}</button>)}
          <button type="button" class="own" aria-pressed={state.business === 'own' || pane.kind === 'upload'} onClick={() => desk.showUpload()}>{text.yourFile}</button>
        </nav>
        <p class="by">
          <a href={work ? `${HOME}?work` : HOME}>{text.by}</a>
          <button type="button" class="plain" lang={language === 'en' ? 'es' : 'en'} onClick={() => onSpeak(language === 'en' ? 'es' : 'en')}>{text.other}</button>
        </p>
      </header>
      <AskLine desk={desk} state={state} />
      <main class={marked ? 'stage has-marked' : 'stage'}>
        <div class="answer" ref={answerBox} aria-busy={state.busy !== null}>
          <AnswerPane desk={desk} state={state} waiting={waiting} onPick={() => picker.current?.click()} />
        </div>
        <Sheet desk={desk} state={state} onPlace={(one) => { place.current = one; }} />
        <input ref={picker} class="hidden" type="file" accept=".xlsx,.csv,.tsv,.txt" tabIndex={-1} aria-label={text.files} onChange={(event) => { open(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
      </main>
      {dropping && <div class="drop" aria-hidden="true"><p>{text.drop}</p><p>{text.dropMore}</p></div>}
      <canvas ref={canvas} class="air" aria-hidden="true" />
    </div>
  );
}

/** Types the first question alone, lets its rows fly, and then sends one bar back. Under five seconds, and any touch ends it. */
function useExample(desk: Desk, playing: boolean, language: Language): void {
  useEffect(() => {
    if (!playing) return;
    if (calm()) {
      desk.showFirst();
      desk.take();
      desk.warmUp();
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, what: () => void): void => void timers.push(setTimeout(what, ms));
    const question = FIRST_QUESTION[language];
    const typing = 900;
    for (let i = 1; i <= question.length; i++) later(200 + (typing * i) / question.length, () => desk.type(question.slice(0, i)));
    later(1250, () => desk.showFirst());
    later(1500, () => desk.warmUp());
    later(3500, () => void desk.markFirst());
    later(4900, () => desk.take());
    return () => timers.forEach(clearTimeout);
  }, [desk, playing, language]);
}

function AskLine({ desk, state }: { desk: Desk; state: DeskState }) {
  const { language, question, playing, suggestions, busy, pane } = state;
  const text = TEXT[language];
  const [draft, setDraft] = useState(question);
  const [voice, setVoice] = useState<'no' | 'asking' | 'listening' | 'failed'>('no');
  const field = useRef<HTMLTextAreaElement>(null);
  const ending = useRef<() => void>(() => undefined);
  /** The example writes the question while the person arrives: what it wrote is selected too, and writing replaces it. */
  const selecting = useRef(false);
  useEffect(() => setDraft(question), [question, pane]);
  // Grows to the lines it needs, also when the phone turns or when the font arrives.
  const fit = (): void => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  };
  useLayoutEffect(() => {
    fit();
    if (selecting.current && document.activeElement === field.current) field.current?.select();
  }, [draft]);
  useEffect(() => {
    window.addEventListener('resize', fit);
    void document.fonts.ready.then(fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const send = (): void => {
    desk.take();
    void desk.ask(draft);
    // On a phone the keyboard goes away; elsewhere the next question is written over this one.
    if (window.matchMedia('(pointer: coarse)').matches) field.current?.blur();
    else if (document.activeElement === field.current) field.current?.select();
  };
  const speak = (): void => {
    setVoice('listening');
    ending.current = listen(language, (heard, done) => {
      setDraft(heard);
      if (done) {
        setVoice('no');
        void desk.ask(heard);
      }
    }, () => setVoice('failed'));
  };
  return (
    <section class="ask" role="search">
      <form onSubmit={(event) => { event.preventDefault(); send(); }}>
        <textarea
          ref={field} class={draft.length > 34 ? 'long' : ''} rows={1} value={draft} maxLength={300} placeholder={text.hint} aria-label={text.hint} spellcheck={false} enterkeyhint="send" autocomplete="off"
          onFocus={(event) => { selecting.current = playing; if (playing) desk.take(); event.currentTarget.select(); }}
          onInput={(event) => { selecting.current = false; setDraft(event.currentTarget.value.replace(/\n/g, ' ')); }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); send(); } }}
        />
        {canListen() && (
          <button type="button" class={`mic${voice === 'listening' ? ' on' : ''}`} aria-pressed={voice === 'listening'} aria-label={voice === 'listening' ? text.listening : text.dictate} title={text.dictate} onClick={() => (voice === 'listening' ? (ending.current(), setVoice('no')) : setVoice(voice === 'asking' ? 'no' : 'asking'))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a4 4 0 0 0 4-4V6a4 4 0 0 0-8 0v5a4 4 0 0 0 4 4Zm-7-4a7 7 0 0 0 14 0M12 18v4" /></svg>
          </button>
        )}
        <button type="submit" class="go" disabled={busy !== null && draft.trim() === question}>{text.ask}</button>
      </form>
      {voice === 'asking' || voice === 'failed' || voice === 'listening' ? (
        <p class="voice" role="status">
          <span>{voice === 'asking' ? text.dictateNote : voice === 'failed' ? text.dictateFailed : text.listening}</span>
          {voice === 'asking' && <button type="button" class="plain" onClick={speak}>{text.dictateGo}</button>}
        </p>
      ) : (
        <ul class="try" aria-label={text.tryThese}>
          <li class="week"><button type="button" onClick={() => void desk.showReport()}>{text.week}</button></li>
          {suggestions.slice(0, 4).map((one) => <li key={one}><button type="button" onClick={() => { desk.take(); void desk.ask(one); }}>{one}</button></li>)}
        </ul>
      )}
    </section>
  );
}

function AnswerPane({ desk, state, waiting, onPick }: { desk: Desk; state: DeskState; waiting: boolean; onPick: () => void }) {
  const { language, pane, busy, marked } = state;
  const text = TEXT[language];
  if (busy === 'reading') return <p class="big quiet-text" role="status">{text.reading}</p>;
  switch (pane.kind) {
    case 'empty': return null;
    case 'problem': return (
      <div class="message">
        <p class="big" role="alert"><Doubt />{pane.text}</p>
        <div class="options"><button type="button" onClick={onPick}>{text.files}</button></div>
      </div>
    );
    case 'upload': return (
      <div class="message upload">
        <button type="button" class="pick" onClick={onPick}><strong>{text.files}</strong><span>{text.stays}</span></button>
        <button type="button" class="plain" onClick={() => void desk.openSample('builder', true)}>{text.noFile}</button>
      </div>
    );
    case 'doubt': {
      const { doubt } = desk;
      return doubt && (
        <div class="message" key={doubt.id}>
          <p class="count">{text.doubtOf(pane.at, pane.all)}</p>
          <p class="big" role="status"><Doubt />{doubt.question}</p>
          <div class="options">
            {doubt.options.map((option) => <button key={option.id} type="button" onClick={() => void desk.settle(option.id)}>{option.label}</button>)}
          </div>
          <button type="button" class="plain" onClick={() => void desk.settle(null)}>{text.leave}</button>
        </div>
      );
    }
    case 'ready': return <Ready desk={desk} state={state} />;
    case 'report': return <ReportPane desk={desk} state={state} />;
    case 'answer': {
      const { answer } = pane;
      if (answer.kind !== 'answer') {
        return (
          <div class="message">
            <p class="big" role="status"><Doubt />{answer.text}</p>
            <div class="options">
              {answer.choices.map((choice, i) => <button key={choice} type="button" onClick={() => void desk.choose(i)}>{choice}</button>)}
            </div>
          </div>
        );
      }
      const drawn = answer.blocks.find((block) => block.marks.some((mark) => mark.count > 0 && mark.size > 0));
      const hint = drawn && !state.knows && !state.playing && !marked ? text.touch[drawn.kind === 'line' ? 'point' : 'bar'] : null;
      return (
        <>
          <div class="said" role="status" lang={answer.language}>
            {answer.blocks.map((block, b) => (
              <div key={b}>
                <p class="big">{block.sentence}</p>
                {block.detail && <p class="detail">{block.detail}</p>}
              </div>
            ))}
          </div>
          {answer.blocks.map((block, b) => (
            <div key={`${answer.id} ${b}`} class="drawing" data-block={b}>
              <Chart block={block} language={language} waiting={waiting} chosen={marked?.block === b ? marked.mark : null} onMark={(mark, name) => void desk.mark(b, mark, name)} />
            </div>
          ))}
          {(answer.notes.length > 0 || hint) && (
            <ul class="notes">
              {hint && <li class="hint">{hint}</li>}
              {answer.notes.map((note) => <li key={note}><Doubt />{note}</li>)}
            </ul>
          )}
        </>
      );
    }
  }
}

/** A doubt or a limit is a shape and words, never a color. */
function Doubt() {
  return <svg class="doubt" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1 11 6 6 11 1 6Z" /></svg>;
}

/** With more than these, finding one takes longer than writing its name. */
const MANY_COLUMNS = 12;
const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** What was understood of a file, to trust it before asking. */
function Ready({ desk, state }: { desk: Desk; state: DeskState }) {
  const { file, language, suggestions } = state;
  const text = TEXT[language];
  const [find, setFind] = useState('');
  if (!file.own) return null;
  const total = file.sheets.reduce((sum, sheet) => sum + sheet.count, 0);
  return (
    <div class="ready">
      <p class="big" role="status">{text.read(group(total), file.sheets.length)}</p>
      <p class="detail">{text.stays}</p>
      {suggestions.length > 0 && (
        <div class="options">{suggestions.slice(0, 3).map((one) => <button key={one} type="button" onClick={() => void desk.ask(one)}>{one}</button>)}</div>
      )}
      <h2>{text.noticed}</h2>
      {file.found.length === 0 ? <p>{text.nothingNoticed}</p> : <ul class="found">{file.found.map((one, i) => <li key={i}>{one}</li>)}</ul>}
      {file.counting && <p>{text.counting(file.counting)}</p>}
      <details onToggle={(event) => { if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); }}>
        <summary>{text.columns}</summary>
        {file.columns.length > MANY_COLUMNS && <input class="find" type="search" value={find} placeholder={text.findColumn} aria-label={text.findColumn} onInput={(event) => setFind(event.currentTarget.value)} />}
        <ul class="columns">
          {file.columns.filter((column) => plain(column.name).includes(plain(find))).map((column) => (
            <li key={column.ref}>
              <label>
                <span>{file.sheets.length > 1 && <small>{column.sheet}</small>}{column.name}</span>
                <select value={column.role} onChange={(event) => void desk.correct(column.ref, event.currentTarget.value as Role)}>
                  {file.roles.map((role) => <option key={role.id} value={role.id}>{role.label}</option>)}
                </select>
              </label>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function ReportPane({ desk, state }: { desk: Desk; state: DeskState }) {
  const { pane, language } = state;
  const text = TEXT[language];
  if (pane.kind !== 'report') return null;
  const { report } = pane;
  const part = (title: string, which: 'changes' | 'worth') => report[which].length > 0 && (
    <section>
      <h2>{title}</h2>
      <ol>
        {report[which].map((item, i) => (
          <li key={item.sentence}><button type="button" onClick={() => void desk.openReport(which, i)}><strong>{item.sentence}</strong>{item.because && <span>{item.because}</span>}</button></li>
        ))}
      </ol>
    </section>
  );
  return (
    <div class="report">
      <p class="printed">{report.title}</p>
      <p class="printed">{state.business === 'own' ? state.file.name : text.businesses[state.business]}</p>
      <p class="big" role="status">{report.span}</p>
      {part(text.changed, 'changes')}
      {part(text.worth, 'worth')}
      {report.notes.map((note) => <p key={note}><Doubt />{note}</p>)}
      <button type="button" class="plain" onClick={() => window.print()}>{text.printReport}</button>
    </div>
  );
}
