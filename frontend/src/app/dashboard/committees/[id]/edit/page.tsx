'use client';

import { notify } from '@/components/feedback/feedback';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { committeeApi, Committee } from '@/lib/committeeApi';
import styles from './edit.module.css';

export default function EditCommitteePage() {
  const params = useParams();
  const router = useRouter();
  const committeeId = parseInt(params.id as string);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [committee, setCommittee] = useState<Committee | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    start_date: '',
    end_date: '',
    election_date: '',
    status: 'active' as 'active' | 'expired' | 'archived',
    notes: '',
  });

  useEffect(() => {
    loadCommittee();
  }, [committeeId]);

  const loadCommittee = async () => {
    try {
      setLoading(true);
      const result = await committeeApi.getById(committeeId);

      if (result.success && result.data) {
        const comm = result.data;
        setCommittee(comm);
        setFormData({
          name: comm.name,
          start_date: comm.start_date.split('T')[0],
          end_date: comm.end_date ? comm.end_date.split('T')[0] : '',
          election_date: comm.election_date ? comm.election_date.split('T')[0] : '',
          status: comm.status,
          notes: comm.notes || '',
        });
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
      const result = await committeeApi.update(committeeId, {
        name: formData.name,
        start_date: formData.start_date,
        end_date: formData.end_date || undefined,
        election_date: formData.election_date || undefined,
        status: formData.status,
        notes: formData.notes || undefined,
      });

      if (result.success) {
        notify.success('Comitetul a fost actualizat cu succes');
        router.push(`/dashboard/committees/${committeeId}`);
      } else {
        notify.error(result.error || 'Eroare la actualizarea comitetului');
      }
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la actualizarea comitetului');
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

  if (!committee) {
    return null;
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <button onClick={() => router.back()} className={styles.backButton}>
          ← Înapoi
        </button>
        <h1 className={styles.title}>Editează Comitet</h1>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Informații Comitet</h2>

          <div className={styles.formGrid}>
            <div className={`${styles.formGroup} ${styles.fullWidth}`}>
              <label className={styles.label}>
                Nume Comitet *
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  className={styles.input}
                  required
                  placeholder='ex: "Februarie 2022 - Octombrie 2024"'
                />
              </label>
            </div>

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
            disabled={submitting}
          >
            Anulează
          </button>
          <button type="submit" className={styles.submitButton} disabled={submitting}>
            {submitting ? 'Se salvează...' : 'Salvează Modificări'}
          </button>
        </div>
      </form>
    </div>
  );
}
