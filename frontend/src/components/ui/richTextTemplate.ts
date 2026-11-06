import { Mark, Node, mergeAttributes } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import type { Mark as PMMark, MarkType } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';

/**
 * Template editing for the rich text editor: fields shown as chips and optional parts.
 * They are stored as the backend reads them (backend/src/services/certificateText.ts):
 *   <span data-field="nume">Numele persoanei</span>
 *   <span data-optional="true">…</span>
 */

export interface TemplateField {
  key: string;
  label: string;
}

/** A field: one non-editable chip that prints the person's data. */
export const FieldNode = Node.create<{ labels: Record<string, string> }>({
  name: 'field',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { labels: {} };
  },

  addAttributes() {
    return {
      key: {
        default: null,
        parseHTML: element => element.getAttribute('data-field'),
        renderHTML: attributes => ({ 'data-field': attributes.key }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-field]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const key = node.attrs.key as string;
    return ['span', mergeAttributes(HTMLAttributes), this.options.labels[key] ?? key];
  },

  renderText({ node }) {
    return `[${this.options.labels[node.attrs.key] ?? node.attrs.key}]`;
  },
});

let nextOptionalId = 0;
const newOptionalId = () => `o${Date.now().toString(36)}${(nextOptionalId++).toString(36)}`;

/**
 * An optional part. Several may cover the same text (one inside another), so each carries an id;
 * the id is only for the editor and is not saved.
 */
export const OptionalMark = Mark.create({
  name: 'optional',
  excludes: '',
  inclusive: false,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: () => newOptionalId(),
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-optional]' }];
  },

  renderHTML() {
    return ['span', { 'data-optional': 'true', title: 'Parte opțională: nu apare dacă un câmp din ea lipsește' }, 0];
  },
});

interface Segment {
  from: number;
  to: number;
  mark: PMMark;
}

/** Each optional mark's runs of text, merged where they touch. */
function optionalSegments(tr: Transaction, type: MarkType): Segment[] {
  const segments: Segment[] = [];
  tr.doc.descendants((node, pos) => {
    if (!node.isInline) return;
    for (const mark of node.marks) {
      if (mark.type !== type) continue;
      const last = segments.find(s => s.mark.attrs.id === mark.attrs.id && s.to === pos);
      if (last) last.to = pos + node.nodeSize;
      else segments.push({ from: pos, to: pos + node.nodeSize, mark });
    }
  });
  return segments;
}

/**
 * Re-applies optional marks longest first, so a part inside another is saved nested inside it
 * whatever order they were marked in.
 */
function nestOptionalMarks(tr: Transaction, type: MarkType): Transaction {
  const segments = optionalSegments(tr, type).sort((a, b) => (b.to - b.from) - (a.to - a.from));
  segments.forEach(s => tr.removeMark(s.from, s.to, s.mark));
  segments.forEach(s => tr.addMark(s.from, s.to, s.mark));
  return tr;
}

/** Marks the selection as an optional part. */
export function markOptional(editor: Editor): void {
  const { state } = editor;
  const { from, to, empty } = state.selection;
  if (empty) return;
  const type = state.schema.marks.optional;
  const tr = state.tr.addMark(from, to, type.create({ id: newOptionalId() }));
  editor.view.dispatch(nestOptionalMarks(tr, type));
  editor.commands.focus();
}

/** Removes the innermost optional part at the cursor. */
export function unmarkOptional(editor: Editor): void {
  const { state } = editor;
  const type = state.schema.marks.optional;
  const marks = state.selection.$from.marks().filter(mark => mark.type === type);
  const innermost = marks[marks.length - 1];
  if (!innermost) return;
  const tr = state.tr;
  const segment = optionalSegments(tr, type).find(s =>
    s.mark.attrs.id === innermost.attrs.id && s.from <= state.selection.from && s.to >= state.selection.from
  );
  if (!segment) return;
  editor.view.dispatch(tr.removeMark(segment.from, segment.to, segment.mark));
  editor.commands.focus();
}

export function insertField(editor: Editor, key: string): void {
  editor.chain().focus().insertContent({ type: 'field', attrs: { key } }).run();
}
