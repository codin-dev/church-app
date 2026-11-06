'use client';

import { SongCategory } from '@/lib/api/songs';
import ListToolbar, { ListFilterSelect } from '@/components/ui/ListToolbar';

export interface SongFilters {
  category: string;
  key: string;
  chords: string;
}

export const DEFAULT_SONG_FILTERS: SongFilters = { category: '', key: '', chords: '' };

const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B', 'Cm', 'Dm', 'Em', 'Fm', 'Gm', 'Am', 'Bm'];

interface SongsFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  filters: SongFilters;
  onFiltersChange: (filters: SongFilters) => void;
  onReset: () => void;
  categories: SongCategory[];
}

/** Search + category / key / chords filters for the songs list. */
export default function SongsFilters({ search, onSearchChange, filters, onFiltersChange, onReset, categories }: SongsFiltersProps) {
  const activeFilters = (Object.keys(filters) as (keyof SongFilters)[]).filter((k) => filters[k] !== '').length;

  return (
    <ListToolbar
      search={search}
      onSearchChange={onSearchChange}
      searchPlaceholder="Caută titlu, număr sau autor"
      searchLabel="Caută cântare"
      activeFilters={activeFilters}
      onReset={onReset}
    >
      <ListFilterSelect id="songs-filterCategory" label="Categorie" value={filters.category} onChange={(v) => onFiltersChange({ ...filters, category: v })}>
        <option value="">Toate categoriile</option>
        {categories.map((cat) => (
          <option key={cat.id} value={cat.id}>{cat.name}</option>
        ))}
      </ListFilterSelect>

      <ListFilterSelect id="songs-filterKey" label="Gamă" value={filters.key} onChange={(v) => onFiltersChange({ ...filters, key: v })}>
        <option value="">Toate gamele</option>
        {KEYS.map((key) => <option key={key} value={key}>{key}</option>)}
      </ListFilterSelect>

      <ListFilterSelect id="songs-filterChords" label="Acorduri" value={filters.chords} onChange={(v) => onFiltersChange({ ...filters, chords: v })}>
        <option value="">Toate cântările</option>
        <option value="true">Cu acorduri</option>
        <option value="false">Fără acorduri</option>
      </ListFilterSelect>
    </ListToolbar>
  );
}
