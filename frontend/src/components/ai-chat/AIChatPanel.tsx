'use client';

import { useRef, useEffect, useState, useMemo, useCallback, FormEvent, memo } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, UIMessage } from 'ai';
import ReactMarkdown from 'react-markdown';
import ToolCallBlock from './ToolCallBlock';
import { getModuleConfig } from './registry';
import { api } from '@/lib/api';
import { API_BASE } from '@/lib/apiBase';

interface AIChatPanelProps {
  module: string;
  contextId?: string | null;
  onDataUpdate?: () => void;
  getClientState?: () => Record<string, unknown>;
  onClose: () => void;
}

const CLIENT_ACTION_TOOLS = ['setTranspose', 'setCapo', 'setFontSize'];

export default function AIChatPanel({ module, contextId, onDataUpdate, getClientState, onClose }: AIChatPanelProps) {
  const config = useMemo(() => getModuleConfig(module), [module]);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [inputValue, setInputValue] = useState('');
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const onDataUpdateRef = useRef(onDataUpdate);
  onDataUpdateRef.current = onDataUpdate;
  const getClientStateRef = useRef(getClientState);
  getClientStateRef.current = getClientState;

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `${API_BASE}${config.chatEndpoint(contextId)}`,
        headers: () => ({
          Authorization: `Bearer ${localStorage.getItem('accessToken') || ''}`,
        }),
        body: () => {
          const state = getClientStateRef.current?.();
          return state ? { clientState: state } : {};
        },
      }),
    [config, contextId]
  );

  const handleToolCall = useCallback(async ({ toolCall }: { toolCall: { toolName: string } }) => {
    const tc = toolCall as any;
    if (CLIENT_ACTION_TOOLS.includes(tc.toolName)) {
      window.dispatchEvent(new CustomEvent('ai-song-action', { detail: { toolName: tc.toolName, args: tc.args || tc.input || {} } }));
    }
    if (config.modifyingTools.includes(tc.toolName)) {
      onDataUpdateRef.current?.();
    }
  }, [config.modifyingTools]);

  const { messages, sendMessage, status, setMessages } = useChat({
    transport,
    onToolCall: handleToolCall,
  });

  const loadedMessageIdsRef = useRef<Set<string>>(new Set());

  // Load chat history on mount
  useEffect(() => {
    const loadHistory = async () => {
      try {
        const result = await api.get<Array<{ id: number; role: string; content: string; created_at: string }>>(
          config.historyEndpoint(contextId)
        );
        if (result.success && result.data) {
          const uiMessages: UIMessage[] = result.data.map((msg) => ({
            id: String(msg.id),
            role: msg.role as 'user' | 'assistant',
            content: msg.content,
            parts: [{ type: 'text' as const, text: msg.content }],
          }));
          loadedMessageIdsRef.current = new Set(uiMessages.map((m) => m.id));
          setMessages(uiMessages);
        }
      } catch (err) {
        console.error('Failed to load chat history:', err);
      } finally {
        setIsLoadingHistory(false);
      }
    };
    loadHistory();
  }, [module, contextId, setMessages, config]);

  const isLoading = status === 'submitted' || status === 'streaming';

  // Save new messages after streaming completes
  const savedUpToRef = useRef(0);
  useEffect(() => {
    if (isLoadingHistory || isLoading) return;
    const unsaved = messages.slice(savedUpToRef.current).filter(
      (m) => !loadedMessageIdsRef.current.has(m.id)
    );
    for (const msg of unsaved) {
      const textParts = msg.parts.filter((p) => p.type === 'text');
      const content = textParts.map((p) => (p as any).text).join('');
      if (content) {
        api.post(config.saveEndpoint(contextId), { role: msg.role, content }).catch((err) => {
          console.error('Failed to save chat message:', err);
        });
      }
    }
    savedUpToRef.current = messages.length;
  }, [isLoading, isLoadingHistory, messages, module, contextId, config]);

  // Re-focus input after streaming completes
  const wasLoadingRef = useRef(false);
  useEffect(() => {
    if (wasLoadingRef.current && !isLoading) {
      inputRef.current?.focus();
    }
    wasLoadingRef.current = isLoading;
  }, [isLoading]);

  // Contained auto-scroll
  const isNearBottomRef = useRef(true);

  const checkIfNearBottom = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    isNearBottomRef.current = nearBottom;
    setShowScrollDown(!nearBottom && messages.length > 0);
  }, [messages.length]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.addEventListener('scroll', checkIfNearBottom, { passive: true });
    return () => el.removeEventListener('scroll', checkIfNearBottom);
  }, [checkIfNearBottom]);

  useEffect(() => {
    if (isNearBottomRef.current) {
      const el = messagesContainerRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const scrollToBottom = useCallback(() => {
    const el = messagesContainerRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, []);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputValue(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const text = inputValue.trim();
    if (!text || isLoading || isLoadingHistory) return;
    setInputValue('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    isNearBottomRef.current = true;
    await sendMessage({ text });
  };

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      (e.target as HTMLTextAreaElement).form?.requestSubmit();
    }
  }, []);

  const handleClearHistory = async () => {
    if (!confirm('Sigur vrei sa stergi tot istoricul?')) return;
    try {
      await api.delete(config.clearEndpoint(contextId));
      setMessages([]);
      loadedMessageIdsRef.current.clear();
      savedUpToRef.current = 0;
    } catch (err) {
      console.error('Failed to clear chat history:', err);
    }
  };

  const [showMenu, setShowMenu] = useState(false);

  useEffect(() => {
    if (!showMenu) return;
    const handler = () => setShowMenu(false);
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [showMenu]);

  useEffect(() => {
    if (!isLoadingHistory) inputRef.current?.focus();
  }, [isLoadingHistory]);

  return (
    <div
      className={`fixed z-50 flex flex-col bg-white shadow-2xl border border-slate-200 overflow-hidden
        ${isFullscreen
          ? 'inset-2 rounded-xl sm:inset-4 sm:rounded-2xl'
          : 'inset-2 rounded-xl sm:inset-auto sm:bottom-6 sm:right-6 sm:top-[80px] sm:w-[400px] sm:rounded-2xl'
        }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-gradient-to-r from-brand-50 to-indigo-50">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand to-indigo-600 flex items-center justify-center shadow-sm">
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23.693L5 14.5m14.8.8l1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0112 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5" />
            </svg>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-800">AI Asistent</h2>
            {isLoading && (
              <p className="text-[10px] text-brand-ink font-medium animate-pulse">Se gandeste...</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 relative">
          {/* Fullscreen toggle */}
          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="hidden sm:block text-slate-400 hover:text-slate-600 hover:bg-white/60 transition-all p-1.5 rounded-md"
            aria-label={isFullscreen ? 'Mod normal' : 'Ecran complet'}
            title={isFullscreen ? 'Mod normal' : 'Ecran complet'}
          >
            {isFullscreen ? (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
              </svg>
            )}
          </button>
          {/* Menu */}
          <button
            onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
            className="text-slate-400 hover:text-slate-600 hover:bg-white/60 transition-all p-1.5 rounded-md"
            aria-label="Meniu"
          >
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 8c1.1 0 2-1 2-2s-1-2-2-2-2 1-2 2 1 2 2 2zm0 2c-1.1 0-2 1-2 2s1 2 2 2 2-1 2-2-1-2-2-2zm0 6c-1.1 0-2 1-2 2s1 2 2 2 2-1 2-2-1-2-2-2z" />
            </svg>
          </button>
          {showMenu && (
            <div className="absolute top-8 right-0 bg-white border border-slate-200 rounded-2xl shadow-xl z-10 py-1 min-w-[160px]">
              <button
                onClick={() => { handleClearHistory(); setShowMenu(false); }}
                className="flex items-center gap-2 w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Sterge istoric
              </button>
            </div>
          )}
          {/* Close */}
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 hover:bg-white/60 transition-all p-1.5 rounded-md"
            aria-label="Inchide"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Messages */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto overscroll-contain px-4 py-3 space-y-3 scroll-smooth"
      >
        {isLoadingHistory && (
          <div className="flex flex-col items-center justify-center h-full text-slate-400">
            <div className="w-8 h-8 border-2 border-brand-200 border-t-focus rounded-full animate-spin mb-3" />
            <p className="text-xs">Se incarca istoricul...</p>
          </div>
        )}

        {!isLoadingHistory && messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center px-6">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-brand-100 to-indigo-100 flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-brand-ink" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <p className="text-sm font-medium text-slate-700 mb-1">Salut! Sunt asistentul AI.</p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pune-mi o intrebare sau cere-mi sa fac modificari.
            </p>
            <div className="mt-4 space-y-1.5 w-full max-w-md">
              {config.suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => { setInputValue(suggestion); inputRef.current?.focus(); }}
                  className="w-full text-left px-3 py-2 text-xs text-slate-500 bg-slate-50 hover:bg-brand-50 hover:text-brand-ink rounded-xl transition-colors border border-slate-100 hover:border-brand-200"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} toolLabelFn={config.toolLabelFn} isFullscreen={isFullscreen} />
        ))}

        {isLoading && messages[messages.length - 1]?.role === 'user' && (
          <div className="flex justify-start">
            <div className="bg-slate-50 border border-slate-100 rounded-2xl rounded-bl-sm px-4 py-3">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 bg-brand-300 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 bg-brand-300 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 bg-brand-300 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Scroll to bottom FAB */}
      {showScrollDown && (
        <div className="relative">
          <button
            onClick={scrollToBottom}
            className="absolute -top-10 left-1/2 -translate-x-1/2 w-8 h-8 bg-white border border-slate-200 rounded-full shadow-lg flex items-center justify-center hover:bg-slate-50 transition-all hover:shadow-xl z-10"
            aria-label="Scroll la sfarsit"
          >
            <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
          </button>
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSubmit} className="border-t border-slate-100 px-3 py-2.5 bg-slate-50/50">
        <div className="flex items-end gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 focus-within:border-brand-300 focus-within:ring-1 focus-within:ring-brand-100 transition-all shadow-sm">
          <textarea
            ref={inputRef}
            value={inputValue}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder="Scrie un mesaj..."
            rows={1}
            className="flex-1 text-sm text-slate-800 placeholder-slate-400 resize-none bg-transparent focus:outline-none leading-5 max-h-[120px]"
            disabled={isLoading || isLoadingHistory}
          />
          <button
            type="submit"
            disabled={isLoading || isLoadingHistory || !inputValue.trim()}
            className="flex-shrink-0 w-8 h-8 bg-gradient-to-r from-brand to-indigo-600 text-white rounded-lg flex items-center justify-center hover:from-brand-deep hover:to-indigo-700 transition-all disabled:opacity-30 disabled:cursor-not-allowed shadow-sm disabled:shadow-none"
            aria-label="Trimite"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </button>
        </div>
        <p className="text-[10px] text-slate-400 mt-1.5 text-center">
          Enter trimite &middot; Shift+Enter linie noua
        </p>
      </form>
    </div>
  );
}

const MessageBubble = memo(function MessageBubble({ message, toolLabelFn, isFullscreen }: { message: UIMessage; toolLabelFn: (toolName: string, args: Record<string, unknown>) => string; isFullscreen: boolean }) {
  if (message.role === 'user') {
    const textParts = message.parts.filter((p) => p.type === 'text');
    const text = textParts.map((p) => p.text).join('');
    return (
      <div className="flex justify-end">
        <div className={`${isFullscreen ? 'max-w-[60%]' : 'max-w-[85%]'} bg-gradient-to-r from-brand to-focus text-white rounded-2xl rounded-br-sm px-3.5 py-2 text-sm shadow-sm`}>
          {text}
        </div>
      </div>
    );
  }

  if (message.role === 'assistant') {
    return (
      <div className="space-y-2">
        {message.parts.map((part, idx) => {
          if (part.type === 'text' && part.text) {
            return (
              <div key={idx} className="flex justify-start">
                <div className={`${isFullscreen ? 'max-w-[80%]' : 'max-w-[90%]'} bg-slate-50 border border-slate-100 text-slate-800 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-sm prose prose-sm prose-p:my-1 prose-ul:my-1 prose-li:my-0 prose-strong:text-slate-900 prose-a:text-brand-ink prose-a:no-underline hover:prose-a:underline`}>
                  <ReactMarkdown>{part.text}</ReactMarkdown>
                </div>
              </div>
            );
          }
          if (part.type === 'dynamic-tool' || part.type.startsWith('tool-')) {
            const p = part as any;
            return (
              <ToolCallBlock
                key={idx}
                toolName={p.toolName || part.type.replace('tool-', '')}
                state={p.state}
                input={p.input}
                output={p.output}
                errorText={p.errorText}
                labelFn={toolLabelFn}
              />
            );
          }
          return null;
        })}
      </div>
    );
  }

  return null;
});
