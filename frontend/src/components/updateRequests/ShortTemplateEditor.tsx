'use client';

import { useRef } from 'react';
import type { TemplateField } from '@/components/ui/RichTextEditor';
import { smsLength } from '@/lib/smsLength';

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  fields: TemplateField[];
}

/**
 * The text that goes out by SMS and WhatsApp: plain text, fields written {prenume}. The chips under it insert
 * a field where the cursor is; the counter shows how many SMS the text takes before the fields are filled.
 */
export default function ShortTemplateEditor({ id, label, value, onChange, fields }: Props) {
  const area = useRef<HTMLTextAreaElement>(null);
  const { characters, segments } = smsLength(value);

  const insert = (key: string) => {
    const element = area.current;
    const token = `{${key}}`;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold text-slate-800">{label}</label>
      <textarea
        id={id}
        ref={area}
        value={value}
        maxLength={1000}
        rows={8}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-slate-300 px-3 py-3 text-base leading-7 focus:outline-none focus:ring-2 focus:ring-brand"
      />
      <p className="mt-1 text-right text-xs text-slate-500" aria-live="polite">
        {characters} caractere · {segments} SMS (cu câmpurile necompletate)
      </p>
      <p className="mb-2 mt-2 text-sm text-slate-700">Adaugă un câmp:</p>
      <div className="flex flex-wrap gap-2">
        {fields.map(field => (
          <button
            key={field.key}
            type="button"
            onClick={() => insert(field.key)}
            className="min-h-10 rounded-lg border border-brand-300 bg-brand-50 px-3 text-sm text-brand-ink hover:bg-brand-100"
          >
            {field.label}
          </button>
        ))}
      </div>
    </div>
  );
}
