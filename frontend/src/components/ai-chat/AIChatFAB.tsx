'use client';

import { useState } from 'react';
import AIChatPanel from './AIChatPanel';

interface AIChatFABProps {
  module: string;
  contextId?: string | null;
  onDataUpdate?: () => void;
  getClientState?: () => Record<string, unknown>;
}

export default function AIChatFAB({ module, contextId, onDataUpdate, getClientState }: AIChatFABProps) {
  const [open, setOpen] = useState(false);

  if (open) {
    return <AIChatPanel module={module} contextId={contextId} onDataUpdate={onDataUpdate} getClientState={getClientState} onClose={() => setOpen(false)} />;
  }

  return (
    <button
      onClick={() => setOpen(true)}
      className="fixed bottom-6 right-6 w-14 h-14 bg-gradient-to-br from-brand to-indigo-600 text-white rounded-full shadow-lg hover:shadow-xl hover:scale-105 transition-all flex items-center justify-center z-50"
      aria-label="Deschide AI Asistent"
    >
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
      </svg>
    </button>
  );
}
