import type { Language, Role } from '@ayb/contracts';
import type { SampleId } from '@ayb/samples';
import type { Kind, OpenResult, Replies, Requests, AnswerView, FileView, MarkedView, ReportView, RowView } from './protocol.ts';
import { FIRST_QUESTION, TEXT } from './text.ts';
import type { FirstView } from './first.ts';

const FIRST_ID = 0;

export interface Marked {
  readonly answer: number;
  readonly block: number;
  readonly mark: number;
  readonly name: string;
  readonly sets: readonly MarkedView[];
}

export type Pane =
  | { readonly kind: 'answer'; readonly answer: AnswerView }
  | { readonly kind: 'doubt'; readonly at: number; readonly all: number }
  | { readonly kind: 'ready' }
  | { readonly kind: 'report'; readonly report: ReportView }
  | { readonly kind: 'upload' }
  | { readonly kind: 'problem'; readonly text: string }
  | { readonly kind: 'empty' };

export interface DeskState {
  readonly language: Language;
  readonly business: SampleId | 'own';
  readonly file: FileView;
  /** Grows each time another file is on the desk, so that the sheet forgets the rows it had. */
  readonly fileCount: number;
  readonly pane: Pane;
  readonly question: string;
  /** Written by the page and not by the person: the example that plays at the start. */
  readonly playing: boolean;
  readonly busy: 'reading' | 'thinking' | null;
  readonly sheet: string;
  readonly marked: Marked | null;
  readonly only: boolean;
  readonly suggestions: readonly string[];
  readonly canGoBack: boolean;
  /** The person already opened the rows of a bar, so nobody has to say that it can be done. */
  readonly knows: boolean;
}

/** The two things that the desk needs from outside. In the tests, both are pretended. */
export interface Outside {
  ask<K extends Kind>(kind: K, request: Requests[K]): Promise<Replies[K]>;
  /** The date of today for the person, as 2026-12-24. */
  today(): string;
}

/** What was on the desk before each question, to go back. */
interface Step {
  readonly pane: Pane;
  readonly question: string;
  readonly suggestions: readonly string[];
  readonly previous: number | null;
}

/**
 * Everything that can happen on the page, without the page. Each action that waits takes a ticket,
 * and what arrives with an old ticket is ignored: the last thing that the person did always wins.
 */
export class Desk {
  state: DeskState;
  readonly #outside: Outside;
  readonly #first: Record<Language, FirstView>;
  readonly #listeners = new Set<() => void>();
  readonly #steps: Step[] = [];
  #ticket = 0;
  /** Grows with each thing that changes the file. Those cannot be called back once the worker has them. */
  #turn = 0;
  /** The last answer, for "and in March?". */
  #previous: number | null = null;
  /** The worker has the file of the screen. Until then, it is opened before the first question. */
  #opened: Promise<unknown> | null = null;
  #skipped = new Set<string>();

  constructor(language: Language, first: Record<Language, FirstView>, outside: Outside) {
    this.#first = first;
    this.#outside = outside;
    this.state = this.#start(language);
  }

  #start(language: Language): DeskState {
    const { file, answer } = this.#first[language];
    return {
      language, business: 'cafe', file, fileCount: 0, pane: { kind: 'empty' }, question: '', playing: true, busy: null, sheet: file.sheets[0]?.id ?? '', marked: null, only: false,
      suggestions: answer.kind === 'answer' ? answer.next : [], canGoBack: false, knows: this.state?.knows ?? false,
    };
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  }
  #set(change: Partial<DeskState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.#listeners) listener();
  }

  get #text(): (typeof TEXT)[Language] {
    return TEXT[this.state.language];
  }

  // ---- the example of the start

  /** Opens the café in the worker while the example plays with what came in the page. */
  warmUp(): void {
    this.#opened ??= this.#outside.ask('openSample', { id: 'cafe', language: this.state.language, messy: false }).catch(() => {
      this.#opened = null;
    });
  }

  type(text: string): void {
    this.#set({ question: text });
  }

  showFirst(): void {
    if (!this.state.playing) return;
    const { answer } = this.#first[this.state.language];
    this.#set({ pane: { kind: 'answer', answer }, question: FIRST_QUESTION[this.state.language] });
  }

  /** The person touched something: the example is over, and what it was showing stays. */
  take(): void {
    if (!this.state.playing) return;
    const unfinished = this.state.pane.kind === 'empty';
    if (unfinished) this.showFirst();
    this.#set({ playing: false });
  }

  // ---- waiting

  /** Does something that takes time, and forgets it if the person did something else meanwhile. */
  async #wait<T>(work: () => Promise<T>, then: (result: T) => void): Promise<void> {
    const ticket = ++this.#ticket;
    this.#set({ busy: 'thinking', playing: false });
    try {
      const result = await work();
      if (ticket === this.#ticket) {
        this.#set({ busy: null });
        then(result);
      }
    } catch {
      if (ticket === this.#ticket) this.#set({ busy: null, pane: { kind: 'problem', text: this.#text.failed }, marked: null });
    }
  }

  /**
   * Changes the file of the worker. Asking or looking at something else meanwhile does not cancel it, because the worker already
   * has the new file: it goes on the desk all the same, and only a newer file wins. `alone` is false if the person moved on.
   */
  async #change(work: () => Promise<OpenResult>, then: (result: OpenResult, alone: boolean) => void): Promise<void> {
    const turn = ++this.#turn;
    const ticket = ++this.#ticket;
    this.#set({ busy: 'reading', playing: false });
    try {
      const result = await work();
      if (turn !== this.#turn) return;
      const alone = ticket === this.#ticket;
      if (alone) this.#set({ busy: null });
      then(result, alone);
    } catch {
      if (turn === this.#turn) this.#set({ busy: null, pane: { kind: 'problem', text: this.#text.failed }, marked: null });
    }
  }

  /** The answer of the start was made in the build, so its number means nothing to the worker until the same question is asked there. */
  async #real(answer: number): Promise<number> {
    await this.#ready();
    const { language } = this.state;
    if (answer !== FIRST_ID) return answer;
    if (this.#firstReal === null) {
      const made = await this.#outside.ask('ask', { text: FIRST_QUESTION[language], language, previous: null });
      this.#firstReal = made.id;
    }
    return this.#firstReal;
  }
  #firstReal: number | null = null;

  async #ready(): Promise<void> {
    this.warmUp();
    await this.#opened;
    if (!this.#opened) throw new Error('The worker did not start');
  }

  // ---- asking

  /** The question that goes with it is the one that the screen answers, not one that was written and is still on its way. */
  #remember(): void {
    const { pane } = this.state;
    this.#steps.push({ pane, question: pane.kind === 'answer' ? pane.answer.question : '', suggestions: this.state.suggestions, previous: this.#previous });
  }

  async ask(text: string): Promise<void> {
    const question = text.trim();
    if (!question) return;
    const shown = this.state.pane;
    // Asking the same again is a double click, not another question.
    if (shown.kind === 'answer' && shown.answer.question === question && !this.state.busy) return;
    this.#set({ question });
    await this.#wait(async () => {
      await this.#ready();
      const previous = this.#previous ?? (shown.kind === 'answer' && this.state.fileCount === 0 ? await this.#real(shown.answer.id) : null);
      return this.#outside.ask('ask', { text: question, language: this.state.language, previous });
    }, (answer) => this.#show(answer));
  }

  async choose(choice: number): Promise<void> {
    const { pane } = this.state;
    if (pane.kind !== 'answer') return;
    await this.#wait(() => this.#outside.ask('choose', { from: pane.answer.id, choice }), (answer) => this.#show(answer));
  }

  #show(answer: AnswerView): void {
    this.#remember();
    if (answer.kind === 'answer') this.#previous = answer.id;
    this.#set({
      pane: { kind: 'answer', answer }, question: answer.question, marked: null, only: false, canGoBack: true,
      suggestions: answer.kind === 'answer' && answer.next.length > 0 ? answer.next : this.state.suggestions,
      sheet: this.#sheetOf(answer) ?? this.state.sheet,
    });
  }

  #sheetOf(answer: AnswerView): string | null {
    if (answer.kind !== 'answer') return null;
    const marks = answer.blocks.flatMap((block) => block.marks);
    return (marks.find((mark) => mark.strong && mark.sheet) ?? marks.find((mark) => mark.sheet))?.sheet ?? null;
  }

  /** One step back. False when there is nowhere to go inside the page. */
  back(): boolean {
    // A file on its way takes the old answers with it.
    if (this.state.busy === 'reading') return false;
    const step = this.#steps.pop();
    if (!step) return false;
    this.#ticket++;
    this.#previous = step.previous;
    this.#set({ ...step, busy: null, marked: null, only: false, playing: false, canGoBack: this.#steps.length > 0, sheet: (step.pane.kind === 'answer' ? this.#sheetOf(step.pane.answer) : null) ?? this.state.sheet });
    return true;
  }

  // ---- the rows of a bar

  async mark(block: number, mark: number, name: string): Promise<void> {
    const { pane, marked } = this.state;
    if (pane.kind !== 'answer') return;
    if (marked && marked.block === block && marked.mark === mark) return this.clear();
    const ticket = ++this.#ticket;
    this.#set({ playing: false, busy: null });
    try {
      const answer = await this.#real(pane.answer.id);
      const sets = await this.#outside.ask('marked', { answer, block, mark });
      if (ticket !== this.#ticket || sets.length === 0) return;
      const main = [...sets].sort((a, b) => b.rows.length - a.rows.length)[0];
      this.#set({ marked: { answer, block, mark, name, sets }, knows: true, only: false, sheet: main?.sheet ?? this.state.sheet });
    } catch {
      if (ticket === this.#ticket) this.#set({ pane: { kind: 'problem', text: this.#text.failed } });
    }
  }

  /** The end of the example: the rows of the best bar go home. If the worker is not ready yet, the example ends without it. */
  async markFirst(): Promise<void> {
    const { pane, playing } = this.state;
    if (!playing || pane.kind !== 'answer' || pane.answer.kind !== 'answer') return;
    const mark = pane.answer.blocks[0]?.marks.findIndex((one) => one.strong) ?? -1;
    const name = pane.answer.blocks[0]?.marks[mark]?.label ?? '';
    try {
      const answer = await this.#real(pane.answer.id);
      const sets = await this.#outside.ask('marked', { answer, block: 0, mark });
      if (this.state.playing && this.state.pane === pane) this.#set({ marked: { answer, block: 0, mark, name, sets } });
    } catch {
      // It is only an example.
    }
  }

  clear(): void {
    this.#set({ marked: null, only: false });
  }
  toggleOnly(): void {
    this.#set({ only: !this.state.only });
  }
  goToSheet(sheet: string): void {
    this.take();
    this.#set({ sheet });
  }

  async rows(sheet: string, places: readonly number[]): Promise<readonly RowView[]> {
    const { rows } = this.#first[this.state.language];
    // The first screen has its rows without asking.
    if (this.state.fileCount === 0 && places.every((place) => place < rows.length)) return places.map((place) => rows[place]).filter((row) => row !== undefined);
    await this.#ready();
    return this.#outside.ask('rows', { sheet, places });
  }

  async csv(): Promise<string> {
    const { marked } = this.state;
    return marked ? this.#outside.ask('csv', { answer: marked.answer, block: marked.block, mark: marked.mark }) : '';
  }

  // ---- files

  async openSample(id: SampleId, messy = false): Promise<void> {
    const { language, busy, business } = this.state;
    if (!messy && busy === 'reading' && business === id) return;
    if (!messy) this.#set({ business: id });
    await this.#change(() => {
      const opening = this.#outside.ask('openSample', { id, language, messy });
      this.#opened = opening;
      return opening;
    }, (opened, alone) => this.#place(opened, messy ? 'own' : id, alone));
  }

  async openFile(name: string, read: () => Promise<Uint8Array>): Promise<void> {
    const { language } = this.state;
    // A file that cannot be read leaves the one before on the desk, so there must be one.
    this.warmUp();
    await this.#change(async () => this.#outside.ask('openFile', { name, bytes: await read(), language, day: this.#outside.today() }), (opened, alone) => this.#place(opened, 'own', alone));
  }

  #place(opened: OpenResult, business: DeskState['business'], alone: boolean): void {
    if (!opened.ok) {
      if (alone) this.#set({ pane: { kind: 'problem', text: opened.problem }, marked: null });
      return;
    }
    const { pane, question } = this.state;
    this.#steps.length = 0;
    this.#previous = null;
    this.#skipped = new Set();
    const { file } = opened;
    this.#set({ business, file, fileCount: this.state.fileCount + 1, sheet: file.sheets[0]?.id ?? '', marked: null, only: false, question: alone ? '' : question, suggestions: file.suggestions, canGoBack: false });
    if (alone) this.#next(file.doubts.length);
    // An answer about the file before means nothing next to the new one.
    else if (pane.kind !== 'upload') this.#set({ pane: { kind: 'ready' } });
  }

  #doubts(): FileView['doubts'] {
    return this.state.file.doubts.filter((doubt) => !this.#skipped.has(doubt.id));
  }
  get doubt(): FileView['doubts'][number] | null {
    return this.#doubts()[0] ?? null;
  }

  /** The doubts go one by one. Without any, an own file tells what it understood, and a business plays a question. */
  #next(all: number): void {
    const left = this.#doubts().length;
    if (left > 0) this.#set({ pane: { kind: 'doubt', at: Math.max(1, all - left + 1), all: Math.max(all, left) } });
    else if (this.state.business === 'own') this.#set({ pane: { kind: 'ready' } });
    else {
      this.#set({ pane: { kind: 'ready' } });
      const [first] = this.state.suggestions;
      if (first) void this.ask(first);
    }
  }

  async settle(option: string | null): Promise<void> {
    const { doubt } = this;
    const { pane } = this.state;
    if (!doubt || pane.kind !== 'doubt') return;
    if (option === null) {
      this.#skipped.add(doubt.id);
      this.#next(pane.all);
      return;
    }
    await this.#change(() => this.#outside.ask('settle', { id: doubt.id, option }), (opened, alone) => this.#refresh(opened, pane.all, alone));
  }

  async correct(ref: string, role: Role): Promise<void> {
    await this.#change(() => this.#outside.ask('correct', { ref, role }), (opened, alone) => this.#refresh(opened, 0, alone));
  }

  #refresh(opened: OpenResult, all: number, alone: boolean): void {
    if (!opened.ok) {
      this.#set({ pane: { kind: 'problem', text: opened.problem } });
      return;
    }
    this.#previous = null;
    this.#steps.length = 0;
    this.#set({ file: opened.file, fileCount: this.state.fileCount + 1, suggestions: opened.file.suggestions, marked: null, canGoBack: false, sheet: opened.file.sheets.some((sheet) => sheet.id === this.state.sheet) ? this.state.sheet : (opened.file.sheets[0]?.id ?? '') });
    if (alone) this.#next(all);
    else if (this.state.pane.kind !== 'upload') this.#set({ pane: { kind: 'ready' } });
  }

  // ---- the rest

  showUpload(): void {
    if (this.state.pane.kind === 'upload') return;
    if (this.state.busy !== 'reading') this.#remember();
    this.#ticket++;
    this.#set({ pane: { kind: 'upload' }, question: '', playing: false, busy: null, marked: null, canGoBack: this.#steps.length > 0 });
  }

  async showReport(): Promise<void> {
    const { language } = this.state;
    await this.#wait(async () => {
      await this.#ready();
      return this.#outside.ask('report', { language });
    }, (report) => {
      this.#remember();
      this.#set({ pane: { kind: 'report', report }, question: '', marked: null, only: false, canGoBack: true });
    });
  }

  async openReport(part: 'changes' | 'worth', index: number): Promise<void> {
    const { language } = this.state;
    await this.#wait(() => this.#outside.ask('openReport', { part, index, language }), (answer) => this.#show(answer));
  }

  reportPage(): Promise<string> {
    return this.#outside.ask('reportPage', { language: this.state.language });
  }

  /** A business changes its file with the language. An own file stays, and only the words change. */
  async speak(language: Language): Promise<void> {
    if (language === this.state.language) return;
    const { business, fileCount, busy, pane: before } = this.state;
    this.#ticket++;
    if (fileCount === 0 && this.#previous === null && business === 'cafe' && busy === null) {
      // Nothing was asked yet: the first screen came in both languages.
      this.state = this.#start(language);
      this.#opened = null;
      this.#firstReal = null;
      this.showFirst();
      this.#set({ playing: false });
      this.warmUp();
      if (before.kind === 'upload') this.showUpload();
      return;
    }
    if (business !== 'own') {
      this.#set({ language, busy: null });
      await this.openSample(business);
      return;
    }
    this.#set({ language });
    await this.#change(() => this.#outside.ask('speak', { language }), (opened, alone) => {
      if (!opened.ok) return;
      const { pane } = this.state;
      this.#set({ file: opened.file, fileCount: this.state.fileCount + 1, suggestions: opened.file.suggestions, marked: null });
      if (!alone) return;
      // An answer in the other language is asked again; the rest only changes its words.
      if (pane.kind === 'answer' && this.state.question) {
        const { question } = this.state;
        this.#set({ pane: { kind: 'ready' } });
        void this.ask(question);
      } else if (pane.kind === 'report') void this.showReport();
    });
  }
}
