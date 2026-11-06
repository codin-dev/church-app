'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { songsApi, SongCategory } from '@/lib/api/songs';
import dynamic from 'next/dynamic';

const MonacoChordProEditor = dynamic(
  () => import('@/components/songs/MonacoChordProEditor'),
  {
    ssr: false,
    loading: () => (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#6b7280' }}>
        Se încarcă editorul...
      </div>
    ),
  }
);
import ChordProRenderer from '@/components/songs/ChordProRenderer';
import ChordProVisualEditor from '@/components/songs/ChordProVisualEditor';
import styles from './chordpro-editor.module.css';
import { getValidAccessToken } from '@/utils/auth';
import AIChatFAB from '@/components/ai-chat/AIChatFAB';
import '../../songsEditAIChatConfig';
import { Eye, FileText, History, Pencil } from 'lucide-react';
import HistorySection from '@/components/history/HistorySection';
import { API_BASE } from '@/lib/apiBase';

// Helper functions for ChordPro parsing (client-side)
function parseChordPro(source: string): any {
  // Simple client-side parser for metadata extraction
  const lines = source.split('\n');
  const metadata: any = {};
  const sections: any[] = [];

  lines.forEach(line => {
    const trimmed = line.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      const directive = trimmed.slice(1, -1);
      const colonIndex = directive.indexOf(':');
      if (colonIndex !== -1) {
        const key = directive.slice(0, colonIndex).trim().toLowerCase();
        const value = directive.slice(colonIndex + 1).trim();

        switch (key) {
          case 'title': case 't': metadata.title = value; break;
          case 'artist': case 'a': metadata.artist = value; break;
          case 'key': metadata.key = value; break;
          case 'tempo': metadata.tempo = parseInt(value); break;
          case 'time': metadata.time_signature = value; break;
          case 'copyright': metadata.copyright = value; break;
          case 'number': metadata.number = value; break;
        }
      }
    }
  });

  return { metadata, sections };
}

function validateChordPro(source: string): { valid: boolean; errors: any[] } {
  const errors: any[] = [];
  const lines = source.split('\n');

  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('{') && !trimmed.endsWith('}')) {
      errors.push({ line: i + 1, message: 'Directive not properly closed' });
    }
    const openBrackets = (line.match(/\[/g) || []).length;
    const closeBrackets = (line.match(/\]/g) || []).length;
    if (openBrackets !== closeBrackets) {
      errors.push({ line: i + 1, message: 'Mismatched chord brackets' });
    }
  });

  return { valid: errors.length === 0, errors };
}

function parsedSongToLegacyFormat(parsed: any): any {
  return { lines: [] };
}

// Serialize ParsedSong back to ChordPro format
function serializeToChordPro(song: ParsedSong): string {
  const lines: string[] = [];

  // Add metadata directives
  if (song.metadata.title) lines.push(`{title: ${song.metadata.title}}`);
  if (song.metadata.artist) lines.push(`{artist: ${song.metadata.artist}}`);
  if (song.metadata.key) lines.push(`{key: ${song.metadata.key}}`);
  if (song.metadata.tempo) lines.push(`{tempo: ${song.metadata.tempo}}`);
  if (song.metadata.time_signature) lines.push(`{time: ${song.metadata.time_signature}}`);
  if (song.metadata.copyright) lines.push(`{copyright: ${song.metadata.copyright}}`);
  if (song.metadata.number) lines.push(`{number: ${song.metadata.number}}`);

  lines.push(''); // Empty line after metadata

  // Add sections
  song.sections.forEach((section, index) => {
    if (index > 0) lines.push(''); // Empty line between sections

    // Section start directive
    const sectionType = section.type === 'verse' ? 'verse' :
                       section.type === 'chorus' ? 'chorus' :
                       section.type === 'bridge' ? 'bridge' :
                       section.type === 'intro' ? 'intro' :
                       section.type === 'outro' ? 'outro' :
                       section.type === 'tab' ? 'tab' : 'verse';

    const label = section.label || '';
    lines.push(`{start_of_${sectionType}${label ? ': ' + label : ''}}`);

    // Add lines with chords
    section.lines.forEach((line) => {
      if (line.chords && line.chords.length > 0) {
        // Build line with inline chords
        let result = '';
        let lastPos = 0;
        const sortedChords = [...line.chords].sort((a, b) => a.position - b.position);

        sortedChords.forEach((chord) => {
          result += line.text.substring(lastPos, chord.position);
          result += `[${chord.chord}]`;
          lastPos = chord.position;
        });
        result += line.text.substring(lastPos);

        lines.push(result);
      } else {
        lines.push(line.text);
      }
    });

    // Section end directive
    lines.push(`{end_of_${sectionType}}`);
  });

  return lines.join('\n');
}

interface ParsedSong {
  metadata: {
    title?: string;
    artist?: string;
    key?: string;
    tempo?: number;
    time_signature?: string;
    copyright?: string;
    category?: string;
    number?: string;
  };
  sections: Array<{
    type: 'verse' | 'chorus' | 'bridge' | 'instrumental' | 'intro' | 'outro' | 'tab';
    label?: string;
    lines: Array<{
      text: string;
      chords: Array<{ position: number; chord: string }>;
    }>;
  }>;
}

interface ValidationError {
  line: number;
  message: string;
}

export default function ChordProEditorPage() {
  const params = useParams();
  const router = useRouter();
  const { hasPermission, hasRole } = useAuth();
  const [activeTab, setActiveTab] = useState<'visual' | 'source' | 'preview' | 'history'>('visual');
  const [chordProSource, setChordProSource] = useState('');
  const [parsedSong, setParsedSong] = useState<ParsedSong | null>(null);
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [categories, setCategories] = useState<SongCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<number | null | undefined>(undefined);

  const canManage = hasPermission('manage_songs');

  // Load categories
  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    try {
      const data = await songsApi.getAllCategories();
      setCategories(data);
    } catch (err: any) {
      console.error('Failed to load categories:', err);
    }
  };

  useEffect(() => {
    if (!canManage) {
      router.push('/dashboard/songs');
      return;
    }

    if (params.id && params.id !== 'new') {
      loadSong();
    } else {
      // New song - initialize with template
      const template = `{title: Cântare Nouă}
{artist: }
{key: C}

{start_of_verse: Strofa 1}
Introdu aici versurile...
{end_of_verse}

{start_of_chorus}
Refren...
{end_of_chorus}`;
      setChordProSource(template);

      // Parse template immediately to enable tabs
      parseAndValidate(template).finally(() => setLoading(false));
    }
  }, [params.id, canManage]);

  // Auto-save to localStorage
  useEffect(() => {
    if (!loading && chordProSource) {
      const timeoutId = setTimeout(() => {
        localStorage.setItem(`chordpro_draft_${params.id}`, chordProSource);
        console.log('Auto-saved to localStorage');
      }, 2000);

      return () => clearTimeout(timeoutId);
    }
  }, [chordProSource, params.id, loading]);

  const loadSong = async (skipDraftCheck = false) => {
    setLoading(true);
    try {
      // Get fresh token
      const token = await getValidAccessToken();
      if (!token) {
        throw new Error('Authentication expired. Please login again.');
      }

      // Load song metadata
      const songResponse = await fetch(
        `${API_BASE}/songs/${params.id}`,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        }
      );

      if (!songResponse.ok) throw new Error('Failed to load song');
      const songData = await songResponse.json();

      // Set category (can be null if no category assigned, or a number if assigned)
      setSelectedCategory(songData.data.category_id ?? null);

      // Load ChordPro source
      const response = await fetch(
        `${API_BASE}/songs/${params.id}/chordpro`,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        }
      );

      if (!response.ok) throw new Error('Failed to load song');

      const result = await response.json();
      const sourceToUse = result.data.chordpro;

      let finalSource = sourceToUse;

      if (!skipDraftCheck) {
        // Check for localStorage draft (only on initial load, not on AI-triggered refresh)
        const draft = localStorage.getItem(`chordpro_draft_${params.id}`);

        if (draft && draft !== sourceToUse) {
          const useDraft = confirm('Există o versiune nesalvată. Doriți să o recuperați?');
          if (useDraft) {
            finalSource = draft;
          }
        }
      }

      // Clear stale draft since we now have fresh server data
      localStorage.removeItem(`chordpro_draft_${params.id}`);

      setChordProSource(finalSource);

      // Parse immediately to enable tabs
      await parseAndValidate(finalSource);
    } catch (err) {
      console.error('Failed to load song:', err);
      alert('Eroare la încărcarea cântării');
      router.push('/dashboard/songs');
    } finally {
      setLoading(false);
    }
  };

  // Light refresh for AI-triggered updates — no loading state, no page flash
  const refreshFromServer = async () => {
    try {
      const token = await getValidAccessToken();
      if (!token) return;

      const [songResponse, chordProResponse] = await Promise.all([
        fetch(`${API_BASE}/songs/${params.id}`, {
          headers: { 'Authorization': `Bearer ${token}` },
        }),
        fetch(`${API_BASE}/songs/${params.id}/chordpro`, {
          headers: { 'Authorization': `Bearer ${token}` },
        }),
      ]);

      if (songResponse.ok) {
        const songData = await songResponse.json();
        setSelectedCategory(songData.data.category_id ?? null);
      }

      if (chordProResponse.ok) {
        const result = await chordProResponse.json();
        const source = result.data.chordpro;
        localStorage.removeItem(`chordpro_draft_${params.id}`);
        setChordProSource(source);
        await parseAndValidate(source);
      }
    } catch (err) {
      console.error('Failed to refresh song:', err);
    }
  };

  const handleSourceChange = (newSource: string) => {
    setChordProSource(newSource);
    parseAndValidate(newSource);
  };

  const handleVisualChange = (updatedSong: ParsedSong) => {
    setParsedSong(updatedSong);
    // Serialize back to ChordPro source
    const newSource = serializeToChordPro(updatedSong);
    setChordProSource(newSource);
    // Clear validation errors since visual editor enforces valid structure
    setValidationErrors([]);
  };

  const parseAndValidate = async (source: string) => {
    try {
      const token = await getValidAccessToken();
      if (!token) {
        console.error('No valid token for parse');
        setParsedSong(null);
        return;
      }

      const response = await fetch(
        `${API_BASE}/songs/chordpro/parse`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({ chordpro: source }),
        }
      );

      if (!response.ok) {
        setParsedSong(null);
        return;
      }

      const result = await response.json();
      setParsedSong(result.data.parsed);
      setValidationErrors(result.data.errors || []);
    } catch (err) {
      console.error('Parse error:', err);
      setParsedSong(null);
    }
  };

  const handleSave = async () => {
    if (!chordProSource.trim()) {
      alert('Conținutul cântării nu poate fi gol');
      return;
    }

    // Validate before saving
    const validation = validateChordPro(chordProSource);
    if (!validation.valid) {
      alert('Există erori de validare în ChordPro. Corectează erorile și încearcă din nou.');
      return;
    }

    // Parse to extract metadata
    const parsed = parseChordPro(chordProSource);
    if (!parsed.metadata.title) {
      alert('Cântarea trebuie să aibă un titlu. Adaugă {title: ...} la început.');
      return;
    }

    setSaving(true);
    try {
      // Get fresh token before save
      const token = await getValidAccessToken();
      if (!token) {
        throw new Error('Authentication expired. Please login again.');
      }

      if (params.id === 'new') {
        // Create new song via ChordPro endpoint
        const response = await fetch(
          `${API_BASE}/songs`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`,
            },
            body: JSON.stringify({
              title: parsed.metadata.title,
              number: parsed.metadata.number,
              author: parsed.metadata.artist,
              copyright: parsed.metadata.copyright,
              original_key: parsed.metadata.key,
              tempo: parsed.metadata.tempo?.toString(),
              time_signature: parsed.metadata.time_signature,
              category_id: selectedCategory,
              lyrics: parsedSongToLegacyFormat(parsed),
              chordpro_source: chordProSource,
            }),
          }
        );

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.error || 'Failed to create song');
        }

        const result = await response.json();
        setLastSaved(new Date());

        // Clear localStorage draft
        localStorage.removeItem(`chordpro_draft_new`);

        alert('Cântarea a fost creată cu succes!');
        router.push(`/dashboard/songs/${result.data.id}/edit`);
      } else {
        // Update existing song - get fresh token before requests
        const token = await getValidAccessToken();
        if (!token) {
          throw new Error('Authentication expired. Please login again.');
        }

        // First update ChordPro source
        const chordproResponse = await fetch(
          `${API_BASE}/songs/${params.id}/chordpro`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`,
            },
            body: JSON.stringify({ chordpro: chordProSource }),
          }
        );

        if (!chordproResponse.ok) {
          const error = await chordproResponse.json();
          throw new Error(error.error || 'Failed to save ChordPro');
        }

        // Update category separately (only if selectedCategory is defined - not null, not undefined)
        // This prevents sending category updates before the song data has loaded
        if (selectedCategory !== undefined) {
          // Get fresh token again (in case first request took long and token expired)
          const token2 = await getValidAccessToken();
          if (!token2) {
            throw new Error('Authentication expired. Please login again.');
          }

          const updateResponse = await fetch(
            `${API_BASE}/songs/${params.id}`,
            {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token2}`,
              },
              body: JSON.stringify({ category_id: selectedCategory }),
            }
          );

          if (!updateResponse.ok) {
            const error = await updateResponse.json();
            throw new Error(error.error || 'Failed to update category');
          }
        }

        setLastSaved(new Date());

        // Clear localStorage draft
        localStorage.removeItem(`chordpro_draft_${params.id}`);

        alert('Cântarea a fost salvată cu succes!');
      }
    } catch (err: any) {
      console.error('Save error:', err);
      alert(err.message || 'Eroare la salvarea cântării');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (confirm('Sigur doriți să renunțați? Modificările nesalvate vor fi pierdute.')) {
      localStorage.removeItem(`chordpro_draft_${params.id}`);
      // Redirect to song view if editing existing song, otherwise to listing
      const redirectUrl = params.id === 'new' ? '/dashboard/songs' : `/dashboard/songs/${params.id}/view`;
      router.push(redirectUrl);
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>Se încarcă...</div>
      </div>
    );
  }

  return (
    <>
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.titleSection}>
          <Link
            href={params.id === 'new' ? '/dashboard/songs' : `/dashboard/songs/${params.id}/view`}
            className={styles.backLink}
          >
            ← Înapoi
          </Link>
          <h1 className={styles.title}>
            {params.id === 'new' ? 'Cântare Nouă' : 'Editare'}
          </h1>
        </div>
        <div className={styles.headerActions}>
          <button onClick={handleCancel} className={styles.cancelButton}>
            Anulează
          </button>
          <button
            onClick={handleSave}
            disabled={saving || validationErrors.length > 0}
            className={styles.saveButton}
          >
            {saving ? 'Se salvează...' : 'Salvează'}
          </button>
        </div>
      </div>

      {/* Status bar */}
      {lastSaved && (
        <div className={styles.statusBar}>
          Ultima salvare: {lastSaved.toLocaleTimeString()}
        </div>
      )}

      {/* Category selector */}
      <div className={styles.categorySelector}>
        <label htmlFor="category" className={styles.categoryLabel}>
          Categorie:
        </label>
        <select
          id="category"
          value={selectedCategory || ''}
          onChange={(e) => setSelectedCategory(e.target.value ? parseInt(e.target.value) : null)}
          className={styles.categorySelect}
        >
          <option value="">Fără categorie</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      {/* Validation errors */}
      {validationErrors.length > 0 && (
        <div className={styles.errorPanel}>
          <h3>Erori de validare:</h3>
          <ul>
            {validationErrors.map((error, index) => (
              <li key={index}>
                Linia {error.line}: {error.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Tabs */}
      <div className={styles.tabs}>
        <button
          className={`${styles.tab} ${activeTab === 'visual' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('visual')}
          disabled={!parsedSong}
        >
          <Pencil className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Editor Vizual
        </button>
        <button
          className={`${styles.tab} ${activeTab === 'source' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('source')}
        >
          <FileText className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Source (ChordPro)
        </button>
        <button
          className={`${styles.tab} ${activeTab === 'preview' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('preview')}
          disabled={!parsedSong}
        >
          <Eye className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Preview
        </button>
        {hasRole('admin') && params.id !== 'new' && (
          <button
            className={`${styles.tab} ${activeTab === 'history' ? styles.tabActive : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <History className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Istoric
          </button>
        )}
      </div>

      {/* Editor content */}
      <div className={styles.editorContent}>
        {activeTab === 'visual' && parsedSong && (
          <ChordProVisualEditor
            song={parsedSong}
            onChange={handleVisualChange}
          />
        )}

        {activeTab === 'source' && (
          <MonacoChordProEditor
            value={chordProSource}
            onChange={handleSourceChange}
            errors={validationErrors}
          />
        )}

        {activeTab === 'preview' && parsedSong && (
          <div className={styles.previewContainer}>
            <ChordProRenderer song={parsedSong} showChords={true} />
          </div>
        )}

        {activeTab === 'history' && (
          <HistorySection record="songs" id={Number(params.id)} mode="tab" />
        )}
      </div>
    </div>

    <AIChatFAB module="songs-edit" contextId={String(params.id)} onDataUpdate={refreshFromServer} />
    </>
  );
}
