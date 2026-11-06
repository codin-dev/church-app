'use client';

import { useState } from 'react';

interface ToolCallBlockProps {
  toolName: string;
  state: string;
  input: unknown;
  output: unknown;
  errorText?: string;
  labelFn?: (toolName: string, args: Record<string, unknown>) => string;
}

export default function ToolCallBlock({ toolName, state, input, output, errorText, labelFn }: ToolCallBlockProps) {
  const [expanded, setExpanded] = useState(false);

  const isRunning = state === 'input-streaming' || state === 'input-available';
  const isError = state === 'output-error';
  const isDone = state === 'output-available';

  const statusColor = isError
    ? 'text-red-600 bg-red-50 border-red-200/60'
    : isRunning
    ? 'text-brand-ink bg-brand-50 border-brand-200/60'
    : 'text-amber-700 bg-amber-50 border-amber-200/60';

  const statusIcon = isRunning ? (
    <div className="w-3 h-3 border-[1.5px] border-brand-300 border-t-transparent rounded-full animate-spin flex-shrink-0" />
  ) : isError ? (
    <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ) : (
    <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
    </svg>
  );

  const label = labelFn
    ? labelFn(toolName, (input || {}) as Record<string, unknown>)
    : `Actiune: ${toolName}`;
  const hasDetails = input || output || errorText;

  return (
    <div className="pl-2">
      <div className={`rounded-lg border text-[11px] overflow-hidden ${statusColor}`}>
        <button
          onClick={() => hasDetails && setExpanded(!expanded)}
          className={`flex items-center gap-1.5 w-full px-2.5 py-1.5 text-left ${hasDetails ? 'cursor-pointer hover:opacity-80' : 'cursor-default'}`}
        >
          {statusIcon}
          <span className="flex-1 font-medium truncate">{label}</span>
          {hasDetails && (
            <svg
              className={`w-3 h-3 flex-shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          )}
        </button>
        {expanded && (
          <div className="border-t border-current/10 px-2.5 py-2 space-y-2 bg-white/50 text-[10px] font-mono text-slate-700 max-h-[200px] overflow-y-auto">
            {!!input && (
              <div>
                <div className="text-[9px] uppercase tracking-wider text-slate-400 font-sans font-semibold mb-0.5">Input</div>
                <pre className="whitespace-pre-wrap break-all leading-relaxed">{JSON.stringify(input, null, 2)}</pre>
              </div>
            )}
            {isDone && !!output && (
              <div>
                <div className="text-[9px] uppercase tracking-wider text-slate-400 font-sans font-semibold mb-0.5">Output</div>
                <pre className="whitespace-pre-wrap break-all leading-relaxed">{JSON.stringify(output, null, 2)}</pre>
              </div>
            )}
            {isError && errorText && (
              <div>
                <div className="text-[9px] uppercase tracking-wider text-red-400 font-sans font-semibold mb-0.5">Error</div>
                <pre className="whitespace-pre-wrap break-all leading-relaxed text-red-600">{errorText}</pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
