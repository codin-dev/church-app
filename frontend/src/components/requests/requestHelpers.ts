/** Extra fields stored as JSON in a request's notes and editable before approval. */
export type RequestExtraData = Record<string, any>;

export const parseNotes = (notes: string | null): RequestExtraData | null => {
  if (!notes) return null;
  try {
    return JSON.parse(notes);
  } catch {
    return null;
  }
};

export const formatRequestDate = (dateString: string) =>
  new Date(dateString).toLocaleDateString('ro-RO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export const dialogPrimaryButtonClass =
  'flex flex-1 items-center justify-center gap-2 bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep disabled:opacity-50 min-h-12';
export const dialogSecondaryButtonClass =
  'flex flex-1 items-center justify-center gap-2 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 disabled:opacity-50 min-h-12';
export const dialogDangerButtonClass =
  'flex flex-1 items-center justify-center gap-2 bg-surface border border-red-200 text-red-700 px-4 py-2 rounded-xl hover:bg-red-50 disabled:opacity-50 min-h-12';
