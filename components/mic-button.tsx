'use client';

import { useDictation } from '@/lib/speech/use-dictation';

interface MicButtonProps {
  /** Receives each finished phrase */
  onText: (text: string) => void;
  /** What the button types into, for the tooltip */
  label?: string;
  className?: string;
}

/**
 * Microphone toggle for voice typing. Renders nothing where the browser can't do speech
 * recognition (Firefox, or the app opened over plain http from another device).
 */
export default function MicButton({ onText, label = 'this field', className = '' }: MicButtonProps) {
  const { supported, listening, interim, error, toggle, clearError } = useDictation({ onFinal: onText });
  if (!supported) return null;

  const title = listening ? 'Stop voice typing' : `Voice typing into ${label}`;
  return (
    <span className={`${className.includes('absolute') ? '' : 'relative'} inline-flex ${className}`}>
      <button
        type="button"
        title={title}
        aria-label={title}
        aria-pressed={listening}
        onMouseDown={(e) => e.preventDefault()} // keep the cursor where it is
        onClick={() => {
          clearError();
          toggle();
        }}
        className={`h-8 w-8 inline-flex items-center justify-center rounded transition ${
          listening
            ? 'bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-300'
            : 'text-gray-500 hover:bg-gray-200 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100'
        }`}
      >
        {listening && <span className="absolute inset-1 rounded-full bg-red-400/30 animate-ping" aria-hidden />}
        <MicIcon />
      </button>
      {(error || (listening && interim)) && (
        <span
          role={error ? 'alert' : 'status'}
          className={`absolute right-0 top-full z-30 mt-1 w-64 rounded-md border px-2.5 py-1.5 text-xs shadow-lg ${
            error
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300'
              : 'border-gray-200 bg-white italic text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'
          }`}
        >
          {error ?? interim}
        </span>
      )}
    </span>
  );
}

export function MicIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={`relative ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
    </svg>
  );
}
