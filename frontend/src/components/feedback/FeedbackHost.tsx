'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { CircleCheck, CircleAlert, Pencil, TriangleAlert, X } from 'lucide-react';
import { currentDialog, Dialog } from './Dialog';
import { subscribeFeedback, type Question, type Notice } from './feedback';

function DecisionDialog({ question, finish }: { question: Question; finish: (value: string | null) => void }) {
  const { title, detail, action, danger, initialValue } = question;
  const [value, setValue] = useState(initialValue ?? '');
  const [invalid, setInvalid] = useState(false);
  const edit = initialValue !== undefined;
  const Icon = edit ? Pencil : danger ? TriangleAlert : CircleAlert;
  const cancel = () => finish(null);

  return (
    <Dialog onDismiss={cancel} descriptionId={detail ? 'decision-detail' : undefined}>
      <form className="decision" data-danger={danger} onSubmit={event => {
        event.preventDefault();
        if (edit && !value.trim()) {
          setInvalid(true);
          event.currentTarget.querySelector('input')?.focus();
          return;
        }
        finish(value.trim());
      }}>
        <div className="p-6">
          <div className="flex items-center justify-between">
            <span className="decision-icon"><Icon size={22} aria-hidden /></span>
            <button type="button" className="dismiss" onClick={cancel} aria-label="Închide"><X size={20} /></button>
          </div>
          <h2 className="mt-4">{title}</h2>
          {detail && <p id="decision-detail" className="mt-2 whitespace-pre-line text-ink-soft">{detail}</p>}
          {edit && <>
            <label htmlFor="device-name" className="mt-5 block font-medium">Numele dispozitivului</label>
            <input id="device-name" data-initial-focus value={value} aria-invalid={invalid} autoComplete="off"
              aria-describedby={invalid ? 'name-error' : undefined} placeholder="De exemplu, Laptop personal"
              onChange={event => { setValue(event.target.value); setInvalid(false); }}
              className="mt-2 w-full rounded-xl border border-line-strong bg-ground p-3 aria-invalid:border-red-600" />
            {invalid && <p id="name-error" role="alert" className="mt-1 text-sm text-red-700">Introdu un nume pentru dispozitiv.</p>}
          </>}
        </div>
        <footer className="dialog-actions">
          <button type="button" data-initial-focus={edit ? undefined : true} onClick={cancel}>Anulează</button>
          <button type="submit" className="decision-action">{action}</button>
        </footer>
      </form>
    </Dialog>
  );
}

function FeedbackMessage({ notice, close }: { notice: Notice; close: () => void }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (notice.error || paused) return;
    const timer = setTimeout(close, 4500);
    return () => clearTimeout(timer);
  }, [notice, paused, close]);
  const Icon = notice.error ? CircleAlert : CircleCheck;
  return (
    <div role={notice.error ? 'alert' : 'status'} className="feedback-message"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <Icon aria-hidden size={21} className={notice.error ? 'text-red-700' : 'text-green-700'} />
      <span>{notice.message}</span>
      <button type="button" className="dismiss" aria-label="Închide mesajul" onClick={close}><X size={18} /></button>
    </div>
  );
}

type ScopedNotice = Notice & { owner?: HTMLDialogElement };

export function FeedbackHost() {
  const path = usePathname();
  const queue = useRef<Question[]>([]);
  const [question, setQuestion] = useState<Question>();
  const [messages, setMessages] = useState<ScopedNotice[]>([]);
  const [layer, setLayer] = useState<HTMLDialogElement>();
  useLayoutEffect(() => {
    const update = () => {
      setLayer(currentDialog());
      setMessages(items => items.filter(item => !item.owner || item.owner.open));
    };
    update();
    window.addEventListener('dialog-stack-change', update);
    const unsubscribe = subscribeFeedback(event => {
      if ('resolve' in event) {
        queue.current.push(event);
        setQuestion(queue.current[0]);
      } else {
        const owner = currentDialog();
        setMessages(previous => [
          ...previous.filter(item => item.message !== event.message && !(item.error && item.owner === owner)),
          { ...event, owner: event.error ? owner : undefined },
        ]);
      }
    });
    return () => {
      unsubscribe();
      window.removeEventListener('dialog-stack-change', update);
    };
  }, []);
  useLayoutEffect(() => {
    setQuestion(queue.current[0]);
    setMessages(items => items.filter(item => !item.error));
    return () => queue.current.splice(0).forEach(item => item.resolve(null));
  }, [path]);

  const notices = <div className="feedback-stack">
    {messages.filter(item => item.owner === layer || !item.error).map(item => <FeedbackMessage key={item.id} notice={item}
      close={() => setMessages(items => items.filter(other => other !== item))} />)}
  </div>;
  return <>
    {question && <DecisionDialog key={question.id} question={question} finish={value => {
      if (queue.current[0] !== question) return;
      queue.current.shift();
      setQuestion(queue.current[0]);
      question.resolve(value);
    }} />}
    {layer ? createPortal(notices, layer) : notices}
  </>;
}
