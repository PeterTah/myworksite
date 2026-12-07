'use client';

import { useSyncExternalStore } from 'react';

/**
 * Display preferences shared by every code block (viewer and editor).
 * Saved in this browser, so a toggle applies to all code blocks and is remembered.
 */
export type CodeTheme = 'auto' | 'light' | 'dark';
export interface CodePrefs {
  lineNumbers: boolean;
  wrap: boolean;
  /** auto follows the app's light/dark mode */
  theme: CodeTheme;
}

const KEY = 'kb-code-prefs';
const DEFAULTS: CodePrefs = { lineNumbers: false, wrap: false, theme: 'auto' };
const listeners = new Set<() => void>();
let cached: CodePrefs | null = null;

function read(): CodePrefs {
  if (cached) return cached;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<CodePrefs>;
    cached = {
      lineNumbers: raw.lineNumbers === true,
      wrap: raw.wrap === true,
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'auto',
    };
  } catch {
    cached = DEFAULTS;
  }
  return cached;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  // Keep other tabs in step
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cached = null;
      fn();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
}

export function setCodePrefs(patch: Partial<CodePrefs>) {
  cached = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    // storage full or blocked: keep the change for this page only
  }
  listeners.forEach((l) => l());
}

export function useCodePrefs(): CodePrefs {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}

export const NEXT_THEME: Record<CodeTheme, CodeTheme> = { auto: 'light', light: 'dark', dark: 'auto' };
