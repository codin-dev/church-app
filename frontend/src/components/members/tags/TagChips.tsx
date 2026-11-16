import { TagRef } from '@/types';

interface TagChipsProps {
  tags: TagRef[] | undefined;
  /** Chips shown before «+N» */
  max?: number;
}

/** A member's tags as small neutral chips; nothing at all when there are none. */
export default function TagChips({ tags, max }: TagChipsProps) {
  if (!tags || tags.length === 0) return null;
  const shown = max !== undefined ? tags.slice(0, max) : tags;
  const hidden = tags.length - shown.length;
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Etichete">
      {shown.map(tag => (
        <li key={tag.id} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
          {tag.name}
        </li>
      ))}
      {hidden > 0 && (
        <li className="rounded-full px-1 py-0.5 text-xs text-slate-500" title={tags.slice(shown.length).map(t => t.name).join(', ')}>
          +{hidden}
        </li>
      )}
    </ul>
  );
}
