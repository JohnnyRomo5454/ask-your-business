import type { Language } from '@ayb/contracts';
import { render } from 'preact';
import first from 'virtual:first';
import { App } from './app.tsx';
import { Client } from './client.ts';
import { Desk } from './desk.ts';
import { TEXT } from './text.ts';

const fromAddress = (): Language | null => (location.hash === '#es' ? 'es' : location.hash === '#en' ? 'en' : null);
const language = (): Language => fromAddress() ?? (/^es\b/i.test(navigator.language) ? 'es' : 'en');

let client: Client | null = null;
const desk = new Desk(language(), first, {
  // The worker starts when it is needed, after the first screen is seen.
  ask: (kind, request) => (client ??= new Client()).ask(kind, request),
  today: () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  },
});

const dress = (): void => {
  document.documentElement.lang = desk.state.language;
  document.title = TEXT[desk.state.language].title;
};
dress();
desk.subscribe(dress);
window.addEventListener('hashchange', () => void desk.speak(language()));

// Each question is a step, so the back button of the browser goes to the question before.
let shown: number | string = '';
let couldGoBack = false;
let goingBack = false;
desk.subscribe(() => {
  const { canGoBack, pane } = desk.state;
  const key = pane.kind === 'answer' ? pane.answer.id : pane.kind;
  if (canGoBack && key !== shown && !goingBack) history.pushState(null, '');
  shown = key;
  couldGoBack = canGoBack;
});
window.addEventListener('popstate', () => {
  // Writing another language in the address also comes through here.
  if (!couldGoBack || (fromAddress() ?? desk.state.language) !== desk.state.language) return;
  goingBack = true;
  desk.back();
  goingBack = false;
});

const speak = (to: Language): void => {
  history.replaceState(null, '', `${location.pathname}${location.search}#${to}`);
  void desk.speak(to);
};

const root = document.getElementById('desk');
if (root) render(<App desk={desk} work={new URLSearchParams(location.search).has('work')} onSpeak={speak} />, root);
