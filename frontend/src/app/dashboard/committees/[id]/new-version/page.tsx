'use client';

import { notify } from '@/components/feedback/feedback';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { committeeApi, Committee } from '@/lib/committeeApi';
import styles from './new-version.module.css';

export default function NewVersionPage() {
  const params = useParams();
  const router = useRouter();
  const parentCommitteeId = parseInt(params.id as string);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [parentCommittee, setParentCommittee] = useState<Committee | null>(null);
  const [formData, setFormData] = useState({
    start_date: '',
    end_date: '',
    election_date: '',
    notes: '',
  });

  useEffect(() => {
    loadParentCommittee();
  }, [parentCommitteeId]);

  const loadParentCommittee = async () => {
    try {
      setLoading(true);
      const result = await committeeApi.getById(parentCommitteeId);

      if (result.success && result.data) {
        setParentCommittee(result.data);
        // Set start date to today by default
        const today = new Date().toISOString().split('T')[0];
        setFormData((prev) => ({ ...prev, start_date: today }));
      } else {
        notify.error(result.error || 'Comitetul nu a fost găsit');
        router.push('/dashboard/committees');
      }
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la încărcarea comitetului');
      router.push('/dashboard/committees');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    try {
      const result = await committeeApi.createVersion(parentCommitteeId, {
        start_date: formData.start_date,
        end_date: formData.end_date || undefined,
        election_date: formData.election_date || undefined,
        notes: formData.notes || undefined,
      });

      if (result.success && result.data) {
        notify.success('Versiunea nouă a fost creată cu succes');
        router.push(`/dashboard/committees/${result.data.id}`);
      } else {
        notify.error(result.error || 'Eroare la crearea versiunii noi');
      }
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la crearea versiunii noi');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>
          <div className={styles.spinner}></div>
          <p>Se încarcă...</p>
        </div>
      </div>
    );
  }

  if (!parentCommittee) {
    return null;
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <button onClick={() => router.back()} className={styles.backButton}>
          ← Înapoi
        </button>
        <h1 className={styles.title}>Creează Versiune Nouă</h1>
        <p className={styles.subtitle}>
          Din: {parentCommittee.name} (v{parentCommittee.version})
        </p>
      </div>

      <div className={styles.infoBox}>
        <h3 className={styles.infoBoxTitle}>ℹ️ Ce se va întâmpla:</h3>
        <ul className={styles.infoBoxList}>
          <li>Comitetul actual va fi marcat ca &quot;Expirat&quot;</li>
          <li>Se va crea o nouă versiune (v{parentCommittee.version + 1}) care va fi activă</li>
          <li>Versiunea nouă va fi goală (fără membri) - veți putea adăuga membri ulterior</li>
          <li>Numele va fi generat automat pe baza perioadei</li>
        </ul>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Informații Versiune Nouă</h2>

          <div className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label className={styles.label}>
                Data Început *
                <input
                  type="date"
                  value={formData.start_date}
                  onChange={(e) => handleChange('start_date', e.target.value)}
                  className={styles.input}
                  required
                />
              </label>
              <small className={styles.fieldHint}>
                Data de la care noul comitet intră în funcțiune
              </small>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Data Încheiere (opțional)
                <input
                  type="date"
                  value={formData.end_date}
                  onChange={(e) => handleChange('end_date', e.target.value)}
                  className={styles.input}
                />
              </label>
              <small className={styles.fieldHint}>
                Lăsați gol pentru &quot;prezent&quot; sau calculare automată
              </small>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Data Alegeri (opțional)
                <input
                  type="date"
                  value={formData.election_date}
                  onChange={(e) => handleChange('election_date', e.target.value)}
                  className={styles.input}
                />
              </label>
              <small className={styles.fieldHint}>
                Data când au avut loc alegerile
              </small>
            </div>

            <div className={`${styles.formGroup} ${styles.fullWidth}`}>
              <label className={styles.label}>
                Observații (opțional)
                <textarea
                  value={formData.notes}
                  onChange={(e) => handleChange('notes', e.target.value)}
                  className={styles.textarea}
                  rows={4}
                  placeholder="Notițe despre această versiune (ex: motiv creării, schimbări importante)..."
                />
              </label>
            </div>
          </div>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            onClick={() => router.back()}
            className={styles.cancelButton}
            disabled={submitting}
          >
            Anulează
          </button>
          <button type="submit" className={styles.submitButton} disabled={submitting}>
            {submitting ? 'Se creează...' : 'Creează Versiune Nouă'}
          </button>
        </div>
      </form>
    </div>
  );
}
