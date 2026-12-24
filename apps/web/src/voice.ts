import type { Language } from '@ayb/contracts';

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type Maker = new () => Recognition;

function maker(): Maker | null {
  const page = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return page.SpeechRecognition ?? page.webkitSpeechRecognition ?? null;
}

/** Not every browser listens. The ones that do send the voice to a service of their own, and the page says so before starting. */
export const canListen = (): boolean => maker() !== null;

/** Writes what it hears while it hears it. Gives back a function to stop. */
export function listen(language: Language, heard: (text: string, done: boolean) => void, failed: () => void): () => void {
  const Recognizer = maker();
  if (!Recognizer) {
    failed();
    return () => undefined;
  }
  const ear = new Recognizer();
  let finished = false;
  ear.lang = language === 'en' ? 'en-US' : 'es-419';
  ear.interimResults = true;
  ear.onresult = ({ results }) => {
    const result = results[results.length - 1];
    const text = result?.[0]?.transcript.trim() ?? '';
    if (!text || finished) return;
    finished = result?.isFinal ?? false;
    heard(text, finished);
  };
  const end = (): void => {
    if (!finished) failed();
    finished = true;
  };
  ear.onerror = end;
  ear.onend = end;
  try {
    ear.start();
  } catch {
    end();
  }
  return () => {
    finished = true;
    ear.abort();
  };
}
