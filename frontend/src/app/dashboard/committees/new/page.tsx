'use client';

import { notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { committeeApi } from '@/lib/committeeApi';
import styles from './form.module.css';

export default function NewCommitteePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    start_date: '',
    end_date: '',
    election_date: '',
    status: 'active' as 'active' | 'expired' | 'archived',
    notes: '',
  });

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const result = await committeeApi.create({
        start_date: formData.start_date,
        end_date: formData.end_date || undefined,
        election_date: formData.election_date || undefined,
        status: formData.status,
        notes: formData.notes || undefined,
      });

      if (result.success && result.data) {
        notify.success('Comitetul a fost creat cu succes');
        router.push(`/dashboard/committees/${result.data.id}`);
      } else {
        notify.error(result.error || 'Eroare la crearea comitetului');
      }
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la crearea comitetului');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <button onClick={() => router.back()} className={styles.backButton}>
          ← Înapoi
        </button>
        <h1 className={styles.title}>Comitet Nou</h1>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Informații Comitet</h2>
          <p className={styles.hint}>
            Numele va fi generat automat în formatul: &quot;Luna An - Luna An&quot;
          </p>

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
              <small className={styles.fieldHint}>Lăsați gol pentru &quot;prezent&quot;</small>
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
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Status
                <select
                  value={formData.status}
                  onChange={(e) => handleChange('status', e.target.value)}
                  className={styles.select}
                  required
                >
                  <option value="active">Activ</option>
                  <option value="expired">Expirat</option>
                  <option value="archived">Arhivat</option>
                </select>
              </label>
              <small className={styles.fieldHint}>
                Poate exista doar un singur comitet activ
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
                  placeholder="Notițe sau observații despre comitet..."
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
            disabled={loading}
          >
            Anulează
          </button>
          <button type="submit" className={styles.submitButton} disabled={loading}>
            {loading ? 'Se creează...' : 'Creează Comitet'}
          </button>
        </div>
      </form>
    </div>
  );
}
