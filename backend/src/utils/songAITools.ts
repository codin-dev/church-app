import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { SongRepository, UpdateSongData } from '../repositories/SongRepository';
import { parseChordPro, validateChordPro } from './chordProParser';
import { validateChord, getCapoSuggestions } from './chordTranspose';
import { Logger } from './logger';
import { withAuditActor } from '../audit/actor';

const logger = new Logger('SongAITools');

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Notes in each major key (diatonic)
const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11]; // W W H W W W H
const MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10]; // W H W W H W W

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function noteToSemitone(note: string): number {
  const cleaned = note.replace(/m$/, '');
  let idx = NOTE_NAMES.indexOf(cleaned);
  if (idx === -1) idx = FLAT_NAMES.indexOf(cleaned);
  return idx;
}

function getDiatonicNotes(key: string): Set<string> {
  const isMinor = key.endsWith('m');
  const root = noteToSemitone(key);
  if (root === -1) return new Set();
  const intervals = isMinor ? MINOR_SCALE_INTERVALS : MAJOR_SCALE_INTERVALS;
  const notes = new Set<string>();
  for (const interval of intervals) {
    const idx = (root + interval) % 12;
    notes.add(NOTE_NAMES[idx]);
    notes.add(FLAT_NAMES[idx]);
  }
  return notes;
}

function extractChordsFromChordPro(chordProSource: string): string[] {
  const matches = chordProSource.match(/\[([^\]]+)\]/g);
  if (!matches) return [];
  return matches.map(m => m.slice(1, -1));
}

function extractRootNote(chord: string): string {
  // Handle chords like "C#m7", "Bb", "F/C", "Dsus4"
  const match = chord.match(/^([A-G][#b]?)/);
  return match ? match[1] : chord;
}

// ─── Shared tools (view + edit) ─────────────────────────────────────────────

export function createSongReadTools(songId: number, songRepository: SongRepository): ToolSet {
  return {
    getSongContent: (tool as any)({
      description: 'Citește conținutul complet al cântării: sursa ChordPro și metadatele (titlu, artist, tonalitate, tempo, categorie).',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const song = await songRepository.getById(songId);
          if (!song) return { error: 'Cantarea nu a fost găsită.' };
          const parsed = song.chordpro_source ? parseChordPro(song.chordpro_source) : null;
          return {
            id: song.id,
            title: song.title,
            number: song.number,
            author: song.author,
            originalKey: song.original_key,
            tempo: song.tempo,
            timeSignature: song.time_signature,
            category: song.category_name,
            notes: song.notes,
            chordproSource: song.chordpro_source || '',
            sectionCount: parsed?.sections?.length || 0,
            hasChords: (song.chordpro_source || '').includes('['),
          };
        } catch (err) {
          logger.error('Error getting song content', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la citirea cântării.' };
        }
      },
    }),

    validateSongChords: (tool as any)({
      description: `Validează acordurile cântării: sintaxă (acorduri valide), compatibilitate cu tonalitatea declarată, și calitatea progresiilor armonice.`,
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const song = await songRepository.getById(songId);
          if (!song) return { error: 'Cantarea nu a fost găsită.' };
          if (!song.chordpro_source) return { valid: true, errors: [], warnings: ['Cantarea nu are sursa ChordPro.'] };

          const errors: string[] = [];
          const warnings: string[] = [];

          // 1. Syntax validation — each chord is valid notation
          const chords = extractChordsFromChordPro(song.chordpro_source);
          const uniqueChords = [...new Set(chords)];
          for (const chord of uniqueChords) {
            if (!validateChord(chord)) {
              errors.push(`Acordul „${chord}" nu este valid. Verifică notația.`);
            }
          }

          // 2. Key compatibility — chords fit the declared original_key
          if (song.original_key && uniqueChords.length > 0) {
            const diatonic = getDiatonicNotes(song.original_key);
            for (const chord of uniqueChords) {
              if (!validateChord(chord)) continue; // skip already-invalid chords
              const root = extractRootNote(chord);
              if (!diatonic.has(root)) {
                warnings.push(`Acordul „${chord}" (nota ${root}) nu e diatonic în tonalitatea ${song.original_key}. Poate fi corect (acord împrumutat/modulare), dar verifică.`);
              }
            }
          }

          // 3. ChordPro structural validation
          const validation = validateChordPro(song.chordpro_source);
          for (const err of validation.errors) {
            errors.push(`Linia ${err.line}: ${err.message}`);
          }
          for (const warn of validation.warnings) {
            warnings.push(`Linia ${warn.line}: ${warn.message}`);
          }

          return {
            valid: errors.length === 0,
            totalChords: chords.length,
            uniqueChords: uniqueChords.length,
            declaredKey: song.original_key || '(nedeclarat)',
            errors,
            warnings,
          };
        } catch (err) {
          logger.error('Error validating song chords', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la validarea acordurilor.' };
        }
      },
    }),

    validateSongText: (tool as any)({
      description: `Validează textul cântării: greșeli de scriere/diacritice, structura secțiunilor (lipsesc secțiuni importante?), linii duplicate.`,
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const song = await songRepository.getById(songId);
          if (!song) return { error: 'Cantarea nu a fost găsită.' };
          if (!song.chordpro_source) return { valid: true, errors: [], warnings: ['Cantarea nu are sursa ChordPro.'] };

          const errors: string[] = [];
          const warnings: string[] = [];

          const parsed = parseChordPro(song.chordpro_source);

          // 1. Structure validation
          const sectionTypes = parsed.sections.map(s => s.type);
          const hasChorus = sectionTypes.includes('chorus');
          const hasVerse = sectionTypes.includes('verse');
          if (!hasChorus && hasVerse && sectionTypes.length > 1) {
            warnings.push('Cantarea are strofe dar nu are refren. Dacă e intenționat, ignoră.');
          }
          if (parsed.sections.length === 0) {
            errors.push('Cantarea nu are nicio secțiune definită.');
          }

          // 2. Empty sections
          for (const section of parsed.sections) {
            const label = section.label || section.type;
            if (!section.lines || section.lines.length === 0) {
              warnings.push(`Secțiunea „${label}" este goală.`);
            }
          }

          // 3. Duplicate lines across sections
          const allLines = new Map<string, string[]>();
          for (const section of parsed.sections) {
            const label = section.label || section.type;
            for (const line of section.lines || []) {
              const text = line.text.trim().toLowerCase();
              if (text.length < 5) continue; // skip very short lines
              if (!allLines.has(text)) allLines.set(text, []);
              allLines.get(text)!.push(label);
            }
          }
          for (const [text, locations] of allLines) {
            if (locations.length > 1) {
              const uniqueLocations = [...new Set(locations)];
              if (uniqueLocations.length > 1) {
                warnings.push(`Linia „${text.slice(0, 40)}..." apare în ${uniqueLocations.join(', ')}. Posibil eroare copy-paste.`);
              }
            }
          }

          // 4. Common Romanian diacritics issues
          const rawText = song.chordpro_source;
          const diacriticIssues: string[] = [];
          // Check for old-style diacritics (ş instead of ș, ţ instead of ț)
          if (/ş/i.test(rawText)) diacriticIssues.push('Conține „ş" (cedilă) în loc de „ș" (virgulă) — formă veche');
          if (/ţ/i.test(rawText)) diacriticIssues.push('Conține „ţ" (cedilă) în loc de „ț" (virgulă) — formă veche');
          if (diacriticIssues.length > 0) {
            warnings.push(...diacriticIssues);
          }

          return {
            valid: errors.length === 0,
            sectionCount: parsed.sections.length,
            sectionTypes: sectionTypes.join(', '),
            errors,
            warnings,
          };
        } catch (err) {
          logger.error('Error validating song text', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la validarea textului.' };
        }
      },
    }),

    getCapoSuggestions: (tool as any)({
      description: 'Sugerează poziții de capo pentru a simplifica acordurile (acorduri deschise ușoare pentru chitară).',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const song = await songRepository.getById(songId);
          if (!song) return { error: 'Cantarea nu a fost găsită.' };
          if (!song.original_key) return { error: 'Cantarea nu are tonalitatea declarată.' };
          const suggestions = getCapoSuggestions(song.original_key);
          if (suggestions.length === 0) {
            return { message: `Tonalitatea ${song.original_key} e deja ușoară sau nu am sugestii de capo.`, suggestions: [] };
          }
          return { currentKey: song.original_key, suggestions };
        } catch (err) {
          logger.error('Error getting capo suggestions', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la calcularea sugestiilor de capo.' };
        }
      },
    }),
  };
}

// ─── Edit-only tools (mutating) ─────────────────────────────────────────────

export function createSongEditTools(
  songId: number,
  songRepository: SongRepository,
  actorId: number,
): ToolSet {
  // Every change the assistant saves is the user's who asked for it, marked as made through the assistant
  const save = (data: UpdateSongData) => withAuditActor({ userId: actorId, source: 'ai_assistant' }, client =>
    songRepository.update(songId, { ...data, updated_by: actorId }, client)
  );

  return {
    updateChordPro: (tool as any)({
      description: 'Salvează sursa ChordPro modificată. Trimite ÎNTREAGA sursă ChordPro (nu doar modificările). Când copiezi acorduri între secțiuni, păstrează poziția ritmică proporțională (nu poziția exactă de caracter) și pune acordul pe cel mai apropiat cuvânt, nu în mijlocul unui cuvânt.',
      inputSchema: z.object({
        chordProSource: z.string().describe('Sursa ChordPro completă a cântării'),
      }),
      execute: async ({ chordProSource }: { chordProSource: string }) => {
        try {
          const parsed = parseChordPro(chordProSource);
          const metadata: Record<string, any> = {};
          if (parsed.metadata.key) metadata.original_key = parsed.metadata.key;
          if (parsed.metadata.title) metadata.title = parsed.metadata.title;
          if (parsed.metadata.artist) metadata.author = parsed.metadata.artist;
          if (parsed.metadata.tempo) metadata.tempo = parsed.metadata.tempo;
          if (parsed.metadata.time_signature) metadata.time_signature = parsed.metadata.time_signature;

          await save({
            chordpro_source: chordProSource,
            ...metadata,
          });
          return { success: true, message: 'Cantarea a fost salvată.' };
        } catch (err) {
          logger.error('Error updating ChordPro', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la salvarea cântării.' };
        }
      },
    }),

    correctLyrics: (tool as any)({
      description: 'Corectează greșeli de scriere și diacritice în textul cântării (ş→ș, ţ→ț, etc.). Returnează diff-ul modificărilor.',
      inputSchema: z.object({
        correctedChordProSource: z.string().describe('Sursa ChordPro completă cu textul corectat'),
      }),
      execute: async ({ correctedChordProSource }: { correctedChordProSource: string }) => {
        try {
          const song = await songRepository.getById(songId);
          if (!song) return { error: 'Cantarea nu a fost găsită.' };

          await save({ chordpro_source: correctedChordProSource });

          return { success: true, message: 'Textul a fost corectat și salvat.' };
        } catch (err) {
          logger.error('Error correcting lyrics', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la corectarea textului.' };
        }
      },
    }),

    updateMetadata: (tool as any)({
      description: 'Modifică metadatele cântării: titlu, artist, tonalitate, tempo, time signature, număr, note.',
      inputSchema: z.object({
        title: z.string().optional().describe('Titlul cântării'),
        author: z.string().optional().describe('Autorul/artistul'),
        originalKey: z.string().optional().describe('Tonalitatea (ex: G, Am, Bb)'),
        tempo: z.string().optional().describe('Tempo (ex: 120 BPM, Moderate)'),
        timeSignature: z.string().optional().describe('Măsura (ex: 4/4, 3/4, 6/8)'),
        number: z.string().optional().describe('Numărul cântării'),
        notes: z.string().optional().describe('Note/observații'),
      }),
      execute: async (params: Record<string, string | undefined>) => {
        try {
          const updateData: Record<string, any> = {};
          if (params.title !== undefined) updateData.title = params.title;
          if (params.author !== undefined) updateData.author = params.author;
          if (params.originalKey !== undefined) updateData.original_key = params.originalKey;
          if (params.tempo !== undefined) updateData.tempo = params.tempo;
          if (params.timeSignature !== undefined) updateData.time_signature = params.timeSignature;
          if (params.number !== undefined) updateData.number = params.number;
          if (params.notes !== undefined) updateData.notes = params.notes;

          if (Object.keys(updateData).length === 0) {
            return { error: 'Niciun câmp de actualizat.' };
          }

          await save(updateData);
          return { success: true, message: 'Metadatele au fost actualizate.', updated: Object.keys(updateData) };
        } catch (err) {
          logger.error('Error updating metadata', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la actualizarea metadatelor.' };
        }
      },
    }),
  };
}

// ─── Client-side view tools (no-op on backend, executed on frontend) ────────

export function createSongViewClientTools(): ToolSet {
  return {
    setTranspose: (tool as any)({
      description: 'Transpune cantarea la o altă tonalitate (schimbă acordurile afișate pe ecran, fără a modifica sursa). Exemplu: din G în A.',
      inputSchema: z.object({
        key: z.string().describe('Tonalitatea țintă (ex: A, Bb, C#m)'),
      }),
      execute: async ({ key }: { key: string }) => {
        return { clientAction: 'setTranspose', key, message: `Transpunere la ${key}.` };
      },
    }),

    setCapo: (tool as any)({
      description: 'Setează poziția capo pe chitară (0-7). Acordurile afișate se ajustează automat.',
      inputSchema: z.object({
        position: z.number().min(0).max(7).describe('Poziția capo (0 = fără capo, 1-7)'),
      }),
      execute: async ({ position }: { position: number }) => {
        return { clientAction: 'setCapo', position, message: `Capo setat la poziția ${position}.` };
      },
    }),

    setFontSize: (tool as any)({
      description: 'Schimbă mărimea textului afișat (zoom). Valori: 50-200, unde 100 = normal.',
      inputSchema: z.object({
        size: z.number().min(50).max(200).describe('Mărimea textului în procente (50-200)'),
      }),
      execute: async ({ size }: { size: number }) => {
        return { clientAction: 'setFontSize', size, message: `Mărimea textului setată la ${size}%.` };
      },
    }),
  };
}

// ─── Listing tools ──────────────────────────────────────────────────────────

export function createSongListingTools(songRepository: SongRepository): ToolSet {
  return {
    searchSongs: (tool as any)({
      description: 'Caută cântări după text, categorie, tonalitate sau prezența acordurilor.',
      inputSchema: z.object({
        query: z.string().optional().describe('Text de căutare (titlu, autor, versuri)'),
        categoryId: z.number().optional().describe('ID-ul categoriei'),
        originalKey: z.string().optional().describe('Tonalitatea (ex: G, Am)'),
        hasChords: z.boolean().optional().describe('true = doar cu acorduri, false = doar fără'),
      }),
      execute: async (params: { query?: string; categoryId?: number; originalKey?: string; hasChords?: boolean }) => {
        try {
          const filters: any = { page: 1, limit: 20 };
          if (params.query) filters.search = params.query;
          if (params.categoryId) filters.category_id = params.categoryId;
          if (params.originalKey) filters.original_key = params.originalKey;
          if (params.hasChords !== undefined) filters.has_chords = params.hasChords;

          const result = await songRepository.getAll(filters);
          return {
            total: result.total,
            songs: result.items.map(s => ({
              id: s.id,
              title: s.title,
              number: s.number,
              author: s.author,
              category: s.category_name,
              originalKey: s.original_key,
              hasChords: (s.chordpro_source || '').includes('['),
            })),
          };
        } catch (err) {
          logger.error('Error searching songs', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la căutarea cântărilor.' };
        }
      },
    }),

    getSongDetails: (tool as any)({
      description: 'Obține detalii complete despre o cantare specifică (metadate + primele rânduri din versuri).',
      inputSchema: z.object({
        songId: z.number().describe('ID-ul cântării'),
      }),
      execute: async ({ songId: targetId }: { songId: number }) => {
        try {
          const song = await songRepository.getById(targetId);
          if (!song) return { error: 'Cantarea nu a fost găsită.' };

          // Extract first 5 text lines
          let previewLines: string[] = [];
          if (song.chordpro_source) {
            const lines = song.chordpro_source.split('\n')
              .filter(l => !l.startsWith('{') && l.trim().length > 0)
              .map(l => l.replace(/\[[^\]]+\]/g, '').trim())
              .filter(l => l.length > 0)
              .slice(0, 5);
            previewLines = lines;
          }

          return {
            id: song.id,
            title: song.title,
            number: song.number,
            author: song.author,
            originalKey: song.original_key,
            tempo: song.tempo,
            timeSignature: song.time_signature,
            category: song.category_name,
            notes: song.notes,
            preview: previewLines.join('\n'),
          };
        } catch (err) {
          logger.error('Error getting song details', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la obținerea detaliilor.' };
        }
      },
    }),

    getSongStats: (tool as any)({
      description: 'Statistici globale despre cântări: total, per categorie, per tonalitate, cu/fără acorduri.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const stats = await songRepository.getStats();
          return stats;
        } catch (err) {
          logger.error('Error getting song stats', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la obținerea statisticilor.' };
        }
      },
    }),

    findSimilarSongs: (tool as any)({
      description: 'Găsește cântări similare (aceeași categorie sau tonalitate).',
      inputSchema: z.object({
        songId: z.number().optional().describe('ID-ul cântării de referință'),
        category: z.string().optional().describe('Categorie de căutat'),
        originalKey: z.string().optional().describe('Tonalitate de căutat'),
      }),
      execute: async (params: { songId?: number; category?: string; originalKey?: string }) => {
        try {
          let categoryId: number | undefined;
          let key: string | undefined;

          if (params.songId) {
            const song = await songRepository.getById(params.songId);
            if (song) {
              categoryId = song.category_id || undefined;
              key = song.original_key || undefined;
            }
          }

          // Search by category first, then by key
          const results: any[] = [];
          if (categoryId || params.category) {
            const catResult = await songRepository.getAll({
              page: 1, limit: 10,
              ...(categoryId ? { category_id: categoryId } : {}),
            });
            for (const s of catResult.items) {
              if (s.id !== params.songId) {
                results.push({ id: s.id, title: s.title, author: s.author, originalKey: s.original_key, category: s.category_name, matchReason: 'aceeași categorie' });
              }
            }
          }

          const targetKey = key || params.originalKey;
          if (targetKey && results.length < 10) {
            const keyResult = await songRepository.getAll({
              page: 1, limit: 10,
              original_key: targetKey,
            });
            for (const s of keyResult.items) {
              if (s.id !== params.songId && !results.find(r => r.id === s.id)) {
                results.push({ id: s.id, title: s.title, author: s.author, originalKey: s.original_key, category: s.category_name, matchReason: 'aceeași tonalitate' });
              }
            }
          }

          return { similar: results.slice(0, 10) };
        } catch (err) {
          logger.error('Error finding similar songs', err instanceof Error ? err : new Error(String(err)));
          return { error: 'Eroare la căutarea cântărilor similare.' };
        }
      },
    }),
  };
}
