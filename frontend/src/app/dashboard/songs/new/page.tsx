'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { songsApi } from '@/lib/api/songs';
import styles from './wizard.module.css';
import { Lightbulb } from 'lucide-react';

interface SongCategory {
  id: number;
  name: string;
}

export default function NewSongWizard() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_songs');

  // Same guard as the editor: creating songs needs manage_songs (the API enforces it too)
  useEffect(() => {
    if (!canManage) router.push('/dashboard/songs');
  }, [canManage, router]);
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<SongCategory[]>([]);

  // Form state
  const [title, setTitle] = useState('');
  const [number, setNumber] = useState('');
  const [category, setCategory] = useState<number | ''>('');
  const [artist, setArtist] = useState('');
  const [originalKey, setOriginalKey] = useState('');
  const [tempo, setTempo] = useState('');
  const [timeSignature, setTimeSignature] = useState('');
  const [lyrics, setLyrics] = useState('');

  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    try {
      const data = await songsApi.getAllCategories();
      setCategories(data);
    } catch (err) {
      console.error('Failed to load categories:', err);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      alert('Titlul este obligatoriu');
      return;
    }

    if (!lyrics.trim()) {
      alert('Vă rugăm introduceți versurile');
      return;
    }

    setLoading(true);
    try {
      // Auto-detect structure: split by double newlines (empty lines)
      const blocks = lyrics
        .split(/\n\s*\n/)
        .filter(block => block.trim().length > 0)
        .map((block, index) => {
          const lines = block.split('\n').filter(line => line.trim().length > 0);
          return {
            type: index === 0 ? 'verse' : 'verse', // Default to verse, user can change in editor
            label: `Strofă ${index + 1}`,
            lines: lines.map(line => ({
              text: line.trim(),
              chords: []
            }))
          };
        });

      // Build ChordPro source from blocks
      const chordproLines: string[] = [];

      // Add metadata
      chordproLines.push(`{title: ${title}}`);
      if (number) chordproLines.push(`{number: ${number}}`);
      if (artist) chordproLines.push(`{artist: ${artist}}`);
      if (originalKey) chordproLines.push(`{key: ${originalKey}}`);
      if (tempo) chordproLines.push(`{tempo: ${tempo}}`);
      if (timeSignature) chordproLines.push(`{time: ${timeSignature}}`);
      chordproLines.push('');

      // Add sections
      blocks.forEach((block, index) => {
        chordproLines.push(`{start_of_verse: Strofă ${index + 1}}`);
        block.lines.forEach(line => {
          chordproLines.push(line.text);
        });
        chordproLines.push('{end_of_verse}');
        chordproLines.push('');
      });

      const chordproSource = chordproLines.join('\n');

      // Create song
      const newSong = await songsApi.create({
        title,
        number: number || undefined,
        category_id: category || undefined,
        author: artist || undefined,
        original_key: originalKey || undefined,
        tempo: tempo || undefined,
        time_signature: timeSignature || undefined,
        chordpro_source: chordproSource,
      });

      // Redirect to edit page
      router.push(`/dashboard/songs/${newSong.id}/edit`);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Eroare la crearea cântării');
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h1 className={styles.title}>Cântare Nouă</h1>
        <p className={styles.subtitle}>
          Introduceți informațiile de bază și versurile. Apoi veți putea adăuga acorduri și refina structura.
        </p>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.layout}>
          {/* Left column: Metadata */}
          <div className={styles.metadataColumn}>
            <h3 className={styles.sectionTitle}>Informații Cântare</h3>

            <div className={styles.field}>
              <label htmlFor="new-title" className={styles.label}>
                Titlu <span className={styles.required}>*</span>
              </label>
              <input id="new-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Numele cântării..."
                className={styles.input}
                required
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="new-number" className={styles.label}>Număr</label>
              <input id="new-number"
                type="text"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="123"
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="new-category" className={styles.label}>Categorie</label>
              <select id="new-category"
                value={category}
                onChange={(e) => setCategory(e.target.value ? parseInt(e.target.value) : '')}
                className={styles.select}
              >
                <option value="">Selectează categorie...</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="new-artist" className={styles.label}>Artist / Autor</label>
              <input id="new-artist"
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Numele autorului..."
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="new-originalKey" className={styles.label}>Gama Originală</label>
              <select id="new-originalKey"
                value={originalKey}
                onChange={(e) => setOriginalKey(e.target.value)}
                className={styles.select}
              >
                <option value="">Selectează gama...</option>
                {['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B', 'Cm', 'Dm', 'Em', 'Fm', 'Gm', 'Am', 'Bm'].map(key => (
                  <option key={key} value={key}>{key}</option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="new-tempo" className={styles.label}>Tempo (BPM)</label>
              <input id="new-tempo"
                type="number"
                value={tempo}
                onChange={(e) => setTempo(e.target.value)}
                placeholder="120"
                className={styles.input}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="new-timeSignature" className={styles.label}>Măsură</label>
              <input id="new-timeSignature"
                type="text"
                value={timeSignature}
                onChange={(e) => setTimeSignature(e.target.value)}
                placeholder="4/4"
                className={styles.input}
              />
            </div>
          </div>

          {/* Right column: Lyrics */}
          <div className={styles.lyricsColumn}>
            <h3 id="new-lyrics-label" className={styles.sectionTitle}>
              Versuri <span className={styles.required}>*</span>
            </h3>
            <p className={styles.hint}>
              <Lightbulb className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /><strong>Sfat:</strong> Separați blocurile (strofe, refrene) prin linii goale.
              Acestea vor fi detectate automat ca secțiuni diferite.
            </p>
            <textarea
              aria-labelledby="new-lyrics-label"
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              placeholder={`Introduceți versurile aici...

Exemplu:

O, Doamne mare, când privesc eu lumea,
Ce ai creat-o prin al Tău Cuvânt,
Și ființele, ce-mpodobesc natura,
Cum le-ntreții cu brațul Tău cel sfânt:

Refren:
/: Atunci Îți cânt, Măreț Stăpânitor,
Ce mare ești, ce mare ești! :/`}
              className={styles.textarea}
              required
            />
          </div>
        </div>

        {/* Footer */}
        <div className={styles.footer}>
          <button
            type="button"
            onClick={() => router.back()}
            className={styles.cancelButton}
            disabled={loading}
          >
            Anulează
          </button>
          <button
            type="submit"
            className={styles.submitButton}
            disabled={loading}
          >
            {loading ? 'Se salvează...' : 'Salvează & Continuă la Editor'}
          </button>
        </div>
      </form>
    </div>
  );
}
