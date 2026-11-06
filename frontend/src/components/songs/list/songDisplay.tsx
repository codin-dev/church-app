import { Music, Eye, Pencil, Presentation, Trash2 } from 'lucide-react';
import { Song, getCategoryLabel } from '@/lib/api/songs';
import ActionsMenu from '@/components/ui/ActionsMenu';

/** A song "has chords" when its ChordPro source holds more than one [chord]. */
export function hasChords(song: Song): boolean {
  const source = song.chordpro_source;
  if (!source) return false;
  return (source.match(/\[/g) || []).length > 1 && (source.match(/\]/g) || []).length > 1;
}

export function ChordsIcon() {
  return (
    <span title="Cântare cu acorduri" className="inline-flex shrink-0 text-brand-ink">
      <Music className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">Cu acorduri</span>
    </span>
  );
}

export function CategoryBadge({ name }: { name?: string }) {
  if (!name) return <span className="text-slate-400">—</span>;
  return (
    <span className="inline-flex w-fit whitespace-nowrap rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-ink">
      {getCategoryLabel(name)}
    </span>
  );
}

export function KeyBadge({ songKey }: { songKey?: string | null }) {
  if (!songKey) return null;
  return (
    <span className="inline-flex rounded-md border border-line-strong px-1.5 font-mono text-xs text-slate-700" title="Gama originală">
      {songKey}
    </span>
  );
}

interface SongActionsMenuProps {
  song: Song;
  canManage: boolean;
  onDelete: (song: Song) => void;
}

/** Row "⋮" menu for a song: open, reading mode, edit, delete. */
export function SongActionsMenu({ song, canManage, onDelete }: SongActionsMenuProps) {
  return (
    <ActionsMenu
      label={`Acțiuni pentru ${song.title}`}
      items={[
        { label: 'Deschide', icon: Eye, href: `/dashboard/songs/${song.id}` },
        { label: 'Mod citire', icon: Presentation, href: `/dashboard/songs/${song.id}/view` },
        { label: 'Editează', icon: Pencil, href: `/dashboard/songs/${song.id}/edit`, hidden: !canManage },
        { label: 'Șterge', icon: Trash2, danger: true, onClick: () => onDelete(song), hidden: !canManage },
      ]}
    />
  );
}
