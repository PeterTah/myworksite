'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

/*
 * Voice typing with the browser's built-in speech recognition (Web Speech API).
 * Edge and Chrome support it with no API key; Edge sends the audio to Microsoft's speech service.
 * It only listens to the microphone, and only on a secure page (https or http://localhost).
 */

interface SpeechAlternative {
  transcript: string;
}
interface SpeechResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechAlternative;
}
interface SpeechResultEvent {
  resultIndex: number;
  results: { readonly length: number; [index: number]: SpeechResult };
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => SpeechRecognitionLike;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined' || !window.isSecureContext) return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noSubscribe = () => () => {};

/** True when this browser and page can do voice typing (false during server rendering) */
export function useDictationSupported(): boolean {
  return useSyncExternalStore(noSubscribe, () => recognitionCtor() !== null, () => false);
}

const LANG_KEY = 'logbook.dictation.lang';

/** Recognition language: a saved choice, else the browser's language */
export function dictationLang(): string {
  if (typeof window === 'undefined') return 'en-US';
  return localStorage.getItem(LANG_KEY) || navigator.language || 'en-US';
}

export function setDictationLang(lang: string) {
  if (lang) localStorage.setItem(LANG_KEY, lang);
  else localStorage.removeItem(LANG_KEY);
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access was blocked. Allow it from the lock icon in the address bar.',
  'service-not-allowed': 'Speech recognition is turned off in this browser.',
  'audio-capture': 'No microphone was found.',
  network: 'Speech recognition needs an internet connection.',
  'language-not-supported': 'This language is not supported for voice typing.',
};

// The browser runs one recognizer at a time, so starting one stops any other
let active: { owner: object; stop: () => void } | null = null;

/** Appends dictated text to a plain text value with sensible spacing and a capital at the start */
export function appendSpoken(value: string, spoken: string): string {
  const text = spoken.trim();
  if (!text) return value;
  if (!value.trim()) return text.charAt(0).toUpperCase() + text.slice(1);
  return `${value.replace(/\s+$/, '')} ${text}`;
}

interface Options {
  /** Called with each finished phrase */
  onFinal: (text: string) => void;
  lang?: string;
}

export function useDictation({ onFinal, lang }: Options) {
  const supported = useDictationSupported();
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const wantRef = useRef(false);
  const onFinalRef = useRef(onFinal);
  const restartsRef = useRef<number[]>([]);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  const stop = useCallback(() => {
    wantRef.current = false;
    setListening(false);
    setInterim('');
    // stop() (not abort) so the last phrase still arrives
    recRef.current?.stop();
    if (active?.owner === recRef) active = null;
  }, []);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    if (active && active.owner !== recRef) active.stop();
    recRef.current?.abort();

    const rec = new Ctor();
    rec.lang = lang || dictationLang();
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (e) => {
      let pending = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const text = result[0]?.transcript ?? '';
        if (result.isFinal) {
          if (text.trim()) onFinalRef.current(text.trim());
        } else {
          pending += text;
        }
      }
      setInterim(pending);
    };

    rec.onerror = (e) => {
      // Silence and our own stop() are normal; keep listening after silence
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      setError(ERRORS[e.error] ?? `Voice typing stopped (${e.error}).`);
      wantRef.current = false;
    };

    rec.onend = () => {
      setInterim('');
      if (recRef.current !== rec) return;
      // The browser ends recognition after a pause or about a minute; start again until the user stops.
      // Give up if it keeps ending straight away, which means something is wrong.
      if (wantRef.current) {
        const now = Date.now();
        restartsRef.current = [...restartsRef.current.filter((t) => now - t < 5000), now];
        if (restartsRef.current.length <= 5) {
          try {
            rec.start();
            return;
          } catch {
            // fall through and stop
          }
        } else {
          setError('Voice typing kept stopping. Check the microphone and try again.');
        }
      }
      recRef.current = null;
      wantRef.current = false;
      setListening(false);
      if (active?.owner === recRef) active = null;
    };

    recRef.current = rec;
    wantRef.current = true;
    restartsRef.current = [];
    setError(null);
    try {
      rec.start();
      setListening(true);
      active = { owner: recRef, stop };
    } catch (err) {
      recRef.current = null;
      wantRef.current = false;
      setError(err instanceof Error ? err.message : 'Could not start voice typing.');
    }
  }, [lang, stop]);

  const toggle = useCallback(() => (wantRef.current ? stop() : start()), [start, stop]);

  // Stop listening when the component goes away
  useEffect(
    () => () => {
      wantRef.current = false;
      recRef.current?.abort();
      recRef.current = null;
      if (active?.owner === recRef) active = null;
    },
    [],
  );

  return { supported, listening, interim, error, start, stop, toggle, clearError: () => setError(null) };
}
