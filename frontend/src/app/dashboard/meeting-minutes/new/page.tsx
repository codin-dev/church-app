'use client';

import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { meetingMinutesApi, CreateMeetingMinuteData } from '@/lib/api/meetingMinutes';
import { memberApi } from '@/lib/memberApi';
import { committeeApi, Committee } from '@/lib/committeeApi';
import { useChurchIdentityState } from '@/hooks/useChurchIdentity';
import { Member } from '@/types';
import styles from './form.module.css';
import { useLeaderWords } from '@/hooks/useLeaderWords';

export default function NewMeetingMinutePage() {
  const leader = useLeaderWords();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [nextNumber, setNextNumber] = useState<string>('');
  const { identity, loaded: identityLoaded } = useChurchIdentityState();
  // With the committees module off there is no committee to choose and no request to the committees API
  const committeesOn = !identity.disabledModules.includes('committees');

  const [formData, setFormData] = useState<CreateMeetingMinuteData>({
    meeting_date: '',
    location: '',
    meeting_type: 'committee',
    custom_meeting_type: '',
    is_regular: true,
    presided_by_member_id: undefined,
    secretary_member_id: undefined,
    open_issues: '',
    committee_id: undefined,
  });

  useEffect(() => {
    loadInitialData();
  }, []);

  useEffect(() => {
    if (!identityLoaded) return;
    if (!committeesOn) {
      setCommittees([]);
      setFormData(prev => ({ ...prev, meeting_type: prev.meeting_type === 'committee' ? 'general_assembly' : prev.meeting_type, committee_id: undefined }));
      return;
    }
    committeeApi.getAll()
      .then(result => { if (result.success && result.data) setCommittees(result.data); })
      .catch(err => console.error('Error loading committees:', err));
  }, [identityLoaded, committeesOn]);

  const loadInitialData = async () => {
    try {
      // Load next meeting number
      const numberResult = await meetingMinutesApi.getNextNumber();
      setNextNumber(numberResult.nextNumber);

      // Load members with roles
      const membersResult = await memberApi.getAll({ limit: 1000, includeRoles: true });
      if (membersResult.success && membersResult.data) {
        const loadedMembers = membersResult.data.members;
        setMembers(loadedMembers);

        // Auto-select secretary (member with 'secretary' role)
        const secretary = loadedMembers.find(m => m.roles?.includes('secretary'));
        if (secretary) {
          setFormData(prev => ({ ...prev, secretary_member_id: secretary.id }));
        }
      }

    } catch (err) {
      console.error('Error loading initial data:', err);
    }
  };

  const handleChange = (field: keyof CreateMeetingMinuteData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Prepare data for submission
      const submitData: CreateMeetingMinuteData = {
        meeting_date: formData.meeting_date,
        meeting_type: formData.meeting_type,
        is_regular: formData.is_regular,
      };

      // Add optional fields only if they have values
      if (formData.location) submitData.location = formData.location;
      if (formData.meeting_type === 'other' && formData.custom_meeting_type) {
        submitData.custom_meeting_type = formData.custom_meeting_type;
      }
      if (formData.presided_by_member_id) {
        submitData.presided_by_member_id = formData.presided_by_member_id;
      }
      if (formData.secretary_member_id) {
        submitData.secretary_member_id = formData.secretary_member_id;
      }
      if (formData.open_issues) submitData.open_issues = formData.open_issues;
      if (committeesOn && formData.meeting_type === 'committee' && formData.committee_id) {
        submitData.committee_id = formData.committee_id;
      }

      const result = await meetingMinutesApi.create(submitData);
      notify.success('Procesul verbal a fost creat cu succes');
      router.push(`/dashboard/meeting-minutes/${result.id}`);
    } catch (err: any) {
      console.error('Error creating meeting minute:', err);
      notify.error(err.response?.data?.error || 'Eroare la crearea procesului verbal');
    } finally {
      setLoading(false);
    }
  };

  const getMemberDisplayName = (member: Member) => {
    return `${member.last_name} ${member.first_name}`;
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <button onClick={() => router.back()} className={styles.backButton}>
          ← Înapoi
        </button>
        <h1 className={styles.title}>Proces Verbal Nou</h1>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        {/* Meeting Number Display */}
        {nextNumber && (
          <div className={styles.section}>
            <div className={styles.numberDisplay}>
              <span className={styles.numberLabel}>Număr proces verbal:</span>
              <span className={styles.numberValue}>{nextNumber}</span>
            </div>
            <p className={styles.hint}>Numărul va fi generat automat la salvare</p>
          </div>
        )}

        {/* Basic Information */}
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Informații Generale</h2>

          <div className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label className={styles.label}>
                Data și Ora Ședinței *
                <input
                  type="datetime-local"
                  value={formData.meeting_date}
                  onChange={(e) => handleChange('meeting_date', e.target.value)}
                  className={styles.input}
                  required
                />
              </label>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Locație
                <input
                  type="text"
                  value={formData.location}
                  onChange={(e) => handleChange('location', e.target.value)}
                  className={styles.input}
                  placeholder="ex: Sala de ședințe, Online - Zoom"
                />
              </label>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Tip Ședință *
                <select
                  value={formData.meeting_type}
                  onChange={(e) => handleChange('meeting_type', e.target.value as 'committee' | 'general_assembly' | 'other')}
                  className={styles.select}
                  required
                >
                  {committeesOn && <option value="committee">Ședință Comitet</option>}
                  <option value="general_assembly">Adunare Generală</option>
                  <option value="other">Altele</option>
                </select>
              </label>
            </div>

            {formData.meeting_type === 'other' && (
              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Tip Personalizat *
                  <input
                    type="text"
                    value={formData.custom_meeting_type}
                    onChange={(e) => handleChange('custom_meeting_type', e.target.value)}
                    className={styles.input}
                    placeholder="ex: Ședință Prezbițeri"
                    required
                  />
                </label>
              </div>
            )}

            {committeesOn && formData.meeting_type === 'committee' && (
              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Comitet
                  <select
                    value={formData.committee_id || ''}
                    onChange={(e) => handleChange('committee_id', e.target.value ? parseInt(e.target.value) : undefined)}
                    className={styles.select}
                  >
                    <option value="">-- Selectează comitet --</option>
                    {committees.map((committee) => (
                      <option key={committee.id} value={committee.id}>
                        {committee.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Tip Ședință
                <select
                  value={formData.is_regular ? 'regular' : 'intermediar'}
                  onChange={(e) => handleChange('is_regular', e.target.value === 'regular')}
                  className={styles.select}
                >
                  <option value="regular">Regulată</option>
                  <option value="intermediar">Intermediară</option>
                </select>
              </label>
            </div>
          </div>
        </div>

        {/* Officials */}
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Persoane Oficiale</h2>

          <div className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label className={styles.label}>
                Prezidat de
                <select
                  value={formData.presided_by_member_id || ''}
                  onChange={(e) => handleChange('presided_by_member_id', e.target.value ? parseInt(e.target.value) : undefined)}
                  className={styles.select}
                >
                  <option value="">{`-- Selectează ${leader.lower} --`}</option>
                  {members
                    .filter(m => m.roles?.includes('pastor'))
                    .map((member) => (
                      <option key={member.id} value={member.id}>
                        {getMemberDisplayName(member)}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Secretar
                <select
                  value={formData.secretary_member_id || ''}
                  onChange={(e) => handleChange('secretary_member_id', e.target.value ? parseInt(e.target.value) : undefined)}
                  className={styles.select}
                >
                  <option value="">-- Selectează membru --</option>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {getMemberDisplayName(member)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>

        {/* Additional Information */}
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Informații Adiționale</h2>

          <div className={styles.formGrid}>
            <div className={`${styles.formGroup} ${styles.fullWidth}`}>
              <label className={styles.label}>
                Probleme Deschise din Ședința Anterioară
                <textarea
                  value={formData.open_issues}
                  onChange={(e) => handleChange('open_issues', e.target.value)}
                  className={styles.textarea}
                  rows={4}
                  placeholder="Probleme rămase de rezolvat din ședința anterioară..."
                />
              </label>
            </div>
          </div>
        </div>

        {/* Info Box */}
        <div className={styles.infoBox}>
          <div className={styles.infoIcon}>ℹ️</div>
          <div>
            <p className={styles.infoTitle}>Următorii pași</p>
            <p className={styles.infoText}>
              După crearea procesului verbal, veți putea adăuga participanți și subiecte discutate.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className={styles.actions}>
          <button
            type="button"
            onClick={() => router.back()}
            className={styles.cancelButton}
            disabled={loading}
          >
            Anulează
          </button>
          <button type="submit" className={styles.submitButton} disabled={loading || !identityLoaded}>
            {loading ? 'Se creează...' : 'Creează Proces Verbal'}
          </button>
        </div>
      </form>
    </div>
  );
}
