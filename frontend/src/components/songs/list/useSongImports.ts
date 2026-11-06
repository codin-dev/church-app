'use client';

import { useState } from 'react';
import { API_BASE } from '@/lib/apiBase';

type ImportFormat = 'chordpro' | 'opensong';

const FORMATS: Record<ImportFormat, {
  name: string;
  path: string;
  looksValid: (text: string) => boolean;
  invalidMessage: string;
  body: (text: string) => object;
}> = {
  chordpro: {
    name: 'ChordPro',
    path: '/songs',
    // ChordPro has directives or chords
    looksValid: (text) => text.includes('{') || text.includes('['),
    invalidMessage: 'Fișierul nu pare să fie în format ChordPro valid',
    body: (text) => ({ chordpro_source: text }),
  },
  opensong: {
    name: 'OpenSong',
    path: '/songs/import/opensong',
    looksValid: (text) => text.trim().startsWith('<?xml') || text.trim().startsWith('<song>'),
    invalidMessage: 'Fișierul nu pare să fie în format OpenSong XML valid',
    body: (text) => ({ opensong_xml: text, category_id: null }),
  },
};

/** File-picker imports for ChordPro and OpenSong songs. Calls onImported after each success. */
export function useSongImports(onImported: () => void) {
  const [importing, setImporting] = useState(false);

  const importSong = (format: ImportFormat) => {
    const config = FORMATS[format];
    const input = document.createElement('input');
    input.type = 'file';
    // Accept any file - we validate content, not extension
    input.accept = '*/*';
    input.onchange = async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      try {
        setImporting(true);
        const text = await file.text();
        if (!config.looksValid(text)) throw new Error(config.invalidMessage);

        const response = await fetch(`${API_BASE}${config.path}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          },
          body: JSON.stringify(config.body(text)),
        });

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.error || 'Import failed');
        }

        const result = await response.json();
        alert(`Cântarea "${result.data.title}" a fost importată cu succes!`);
        onImported();
      } catch (err: any) {
        alert(`Eroare la importul ${config.name}: ${err.message}`);
        console.error(err);
      } finally {
        setImporting(false);
      }
    };
    input.click();
  };

  return {
    importing,
    importChordPro: () => importSong('chordpro'),
    importOpenSong: () => importSong('opensong'),
  };
}
