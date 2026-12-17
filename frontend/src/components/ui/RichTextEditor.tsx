'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Braces, ChevronDown, Italic, List, ListOrdered, Redo2,
  SquareDashed, Underline, Undo2,
} from 'lucide-react';
import styles from './RichTextEditor.module.css';
import {
  FieldNode, OptionalMark, TemplateField, insertField, markOptional, unmarkOptional,
} from './richTextTemplate';

export type { TemplateField } from './richTextTemplate';

interface RichTextEditorProps {
  /** HTML shown in the editor; replacing it from outside (e.g. a reset) resets the content */
  value: string;
  onChange: (html: string) => void;
  /** Accessible name of the editing area */
  label: string;
  /** `document` sets the text like a printed page (serif, justified, indented paragraphs) */
  variant?: 'plain' | 'document';
  /**
   * Turns the editor into a template editor: these fields can be inserted as chips, and parts of
   * the text marked optional (see richTextTemplate.ts).
   */
  fields?: TemplateField[];
}

interface ToolbarButtonProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  wide?: boolean;
}

function ToolbarButton({ label, active, disabled, onClick, children, wide }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={wide ? undefined : label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the selection in the editor while clicking the toolbar
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-10 items-center justify-center gap-1.5 rounded-lg disabled:opacity-40 ${wide ? 'px-3 text-sm font-medium' : 'w-10'} ${
        active ? 'bg-brand text-white' : 'text-slate-700 hover:bg-slate-100'
      }`}
    >
      {children}
    </button>
  );
}

const iconClass = 'h-4 w-4';
const Separator = () => <span className="mx-1 h-6 w-px bg-slate-300" aria-hidden="true" />;

/** The "Inserează câmp" menu: field labels, closing on choice, Escape or a click outside. */
function FieldMenu({ fields, onPick }: { fields: TemplateField[]; onPick: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as globalThis.Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(value => !value)}
        className="flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
      >
        <Braces className={iconClass} aria-hidden="true" />
        Inserează câmp
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 z-20 mt-1 max-h-80 w-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg sm:left-auto sm:right-0">
          {fields.map(field => (
            <button
              key={field.key}
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onPick(field.key);
                setOpen(false);
              }}
              className="block w-full px-3 py-2.5 text-left text-sm text-slate-800 hover:bg-slate-50"
            >
              {field.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The app's rich text editor (Tiptap): paragraphs, bold/italic/underline, lists and alignment,
 * and, given `fields`, template editing. Emits HTML; whoever stores or prints it sanitizes it on the server.
 */
export default function RichTextEditor({ value, onChange, label, variant = 'plain', fields }: RichTextEditorProps) {
  // The editor keeps its first onUpdate, so it calls the latest onChange through a ref.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const isTemplate = !!fields;
  const labels = useMemo(() => Object.fromEntries((fields ?? []).map(f => [f.key, f.label])), [fields]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        link: false,
      }),
      TextAlign.configure({ types: ['paragraph'], defaultAlignment: variant === 'document' ? 'justify' : 'left' }),
      ...(isTemplate ? [FieldNode.configure({ labels }), OptionalMark] : []),
    ],
    content: value,
    editorProps: {
      attributes: {
        class: `${styles.content} ${variant === 'document' ? styles.document : ''} ${isTemplate ? styles.template : ''}`,
        'aria-label': label,
        'aria-multiline': 'true',
        role: 'textbox',
      },
    },
    onUpdate: ({ editor }) => onChangeRef.current(editor.getHTML()),
  });

  // Content replaced from outside (another variant, a reset): load it without echoing back.
  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  const state = useEditorState({
    editor,
    selector: ({ editor }) => editor && {
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      underline: editor.isActive('underline'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      left: editor.isActive({ textAlign: 'left' }),
      center: editor.isActive({ textAlign: 'center' }),
      right: editor.isActive({ textAlign: 'right' }),
      justify: editor.isActive({ textAlign: 'justify' }),
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
      inOptional: isTemplate && editor.isActive('optional'),
      hasSelection: !editor.state.selection.empty,
    },
  });

  return (
    <div className="rounded-xl border border-slate-300 bg-white focus-within:ring-2 focus-within:ring-green-500">
      <div role="toolbar" aria-label="Formatare text" className="flex flex-wrap items-center gap-1 rounded-t-xl border-b border-slate-200 bg-slate-50 p-1 font-sans">
        <ToolbarButton label="Îngroșat" active={state?.bold} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <Bold className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label="Cursiv" active={state?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <Italic className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label="Subliniat" active={state?.underline} onClick={() => editor?.chain().focus().toggleUnderline().run()}>
          <Underline className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <Separator />
        <ToolbarButton label="Listă cu puncte" active={state?.bulletList} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          <List className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label="Listă numerotată" active={state?.orderedList} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
          <ListOrdered className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <Separator />
        <ToolbarButton label="Aliniere la stânga" active={state?.left} onClick={() => editor?.chain().focus().setTextAlign('left').run()}>
          <AlignLeft className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label="Centrat" active={state?.center} onClick={() => editor?.chain().focus().setTextAlign('center').run()}>
          <AlignCenter className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label="Aliniere la dreapta" active={state?.right} onClick={() => editor?.chain().focus().setTextAlign('right').run()}>
          <AlignRight className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label="Justificat" active={state?.justify} onClick={() => editor?.chain().focus().setTextAlign('justify').run()}>
          <AlignJustify className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <Separator />
        <ToolbarButton label="Anulează" disabled={!state?.canUndo} onClick={() => editor?.chain().focus().undo().run()}>
          <Undo2 className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton label="Refă" disabled={!state?.canRedo} onClick={() => editor?.chain().focus().redo().run()}>
          <Redo2 className={iconClass} aria-hidden="true" />
        </ToolbarButton>
        {isTemplate && editor && (
          <>
            <Separator />
            <FieldMenu fields={fields} onPick={(key) => insertField(editor, key)} />
            <ToolbarButton
              wide
              label={state?.inOptional
                ? 'Scoate marcajul de parte opțională de aici'
                : 'Selectează un text, apoi marchează-l ca opțional: nu apare dacă un câmp din el lipsește'}
              active={state?.inOptional}
              disabled={!state?.inOptional && !state?.hasSelection}
              onClick={() => (state?.inOptional && !state?.hasSelection ? unmarkOptional(editor) : markOptional(editor))}
            >
              <SquareDashed className={iconClass} aria-hidden="true" />
              {state?.inOptional && !state?.hasSelection ? 'Nu mai e opțional' : 'Opțional'}
            </ToolbarButton>
          </>
        )}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
