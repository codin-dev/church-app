'use client';

import { useEffect, useRef } from 'react';

const tones = {
  error: 'border-red-200 bg-red-50 text-red-800',
  warn: 'border-amber-300 bg-amber-50 text-amber-900',
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-900',
} as const;

/** A message that takes focus when it appears, so it is read out and seen. An empty message renders nothing. */
export default function StepAlert({ message, tone = 'error' }: { message: string; tone?: keyof typeof tones }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) box.current?.focus();
  }, [message]);
  if (!message) return null;
  return (
    <div role={tone === 'ok' ? 'status' : 'alert'} ref={box} tabIndex={-1} className={`rounded-xl border px-4 py-3 text-base outline-none ${tones[tone]}`}>
      {message}
    </div>
  );
}
