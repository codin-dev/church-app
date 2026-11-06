'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { meetingMinutesApi, MeetingMinute } from '@/lib/api/meetingMinutes';
import styles from './meeting-minutes.module.css';
import { CircleCheck, ClipboardList, Pencil, type LucideIcon } from 'lucide-react';

type TabType = 'draft' | 'approved' | 'all';

export default function MeetingMinutesPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [meetingMinutes, setMeetingMinutes] = useState<MeetingMinute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const tabs: { id: TabType; label: string; icon: LucideIcon }[] = [
    { id: 'all', label: 'Toate', icon: ClipboardList },
    { id: 'draft', label: 'Draft', icon: Pencil },
    { id: 'approved', label: 'Aprobate', icon: CircleCheck },
  ];

  useEffect(() => {
    loadMeetingMinutes();
  }, [activeTab]);

  const loadMeetingMinutes = async () => {
    try {
      setLoading(true);
      setError(null);

      const filters = activeTab === 'all' ? {} : { status: activeTab };
      const result = await meetingMinutesApi.getAll(filters);
      setMeetingMinutes(result);
    } catch (err: any) {
      console.error('Error loading meeting minutes:', err);
      setError(err.response?.data?.error || 'Eroare la încărcarea proceselor verbale');
    } finally {
      setLoading(false);
    }
  };

  const handleViewDetails = (id: number) => {
    router.push(`/dashboard/meeting-minutes/${id}`);
  };

  const handleCreateMeetingMinute = () => {
    router.push('/dashboard/meeting-minutes/new');
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('ro-RO', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const formatDateTime = (dateString: string | null) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleString('ro-RO', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getMeetingTypeLabel = (type: string, customType: string | null) => {
    const typeMap: Record<string, string> = {
      committee: 'Ședință Comitet',
      general_assembly: 'Adunare Generală',
      other: customType || 'Altele',
    };
    return typeMap[type] || type;
  };

  const getStatusBadge = (status: string) => {
    const statusMap: Record<string, { label: string; className: string }> = {
      draft: { label: 'Draft', className: styles.statusDraft },
      approved: { label: 'Aprobat', className: styles.statusApproved },
    };

    const statusInfo = statusMap[status] || { label: status, className: '' };
    return <span className={`${styles.statusBadge} ${statusInfo.className}`}>{statusInfo.label}</span>;
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Procese Verbale</h1>
          <p className={styles.subtitle}>Gestionare procese verbale pentru ședințe și adunări</p>
        </div>
        <button onClick={handleCreateMeetingMinute} className={styles.createButton}>
          + Proces Verbal Nou
        </button>
      </div>

      {/* Tabs */}
      <div className={styles.tabs}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`${styles.tab} ${activeTab === tab.id ? styles.tabActive : ''}`}
          >
            <tab.icon className={`${styles.tabIcon} h-4 w-4`} aria-hidden="true" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className={styles.content}>
        {loading && (
          <div className={styles.loading}>
            <div className={styles.spinner}></div>
            <p>Se încarcă...</p>
          </div>
        )}

        {error && (
          <div className={styles.error}>
            <p>{error}</p>
            <button onClick={loadMeetingMinutes} className={styles.retryButton}>
              Încearcă din nou
            </button>
          </div>
        )}

        {!loading && !error && meetingMinutes.length === 0 && (
          <div className={styles.empty}>
            <p>Nu există procese verbale {activeTab === 'draft' ? 'în draft' : activeTab === 'approved' ? 'aprobate' : ''}.</p>
            {activeTab === 'all' && (
              <button onClick={handleCreateMeetingMinute} className={styles.createButton}>
                Creează primul proces verbal
              </button>
            )}
          </div>
        )}

        {!loading && !error && meetingMinutes.length > 0 && (
          <div className={styles.meetingMinutesList}>
            {meetingMinutes.map((minute) => (
              <div
                key={minute.id}
                className={styles.minuteCard}
                onClick={() => handleViewDetails(minute.id)}
              >
                <div className={styles.cardHeader}>
                  <div>
                    <h3 className={styles.minuteNumber}>{minute.meeting_number}</h3>
                    <p className={styles.minuteType}>
                      {getMeetingTypeLabel(minute.meeting_type, minute.custom_meeting_type)}
                      {minute.is_regular === false && ' (Intermediar)'}
                    </p>
                  </div>
                  {getStatusBadge(minute.status)}
                </div>

                <div className={styles.cardBody}>
                  <div className={styles.infoRow}>
                    <span className={styles.infoLabel}>Data ședinței:</span>
                    <span className={styles.infoValue}>{formatDateTime(minute.meeting_date)}</span>
                  </div>

                  {minute.location && (
                    <div className={styles.infoRow}>
                      <span className={styles.infoLabel}>Locație:</span>
                      <span className={styles.infoValue}>{minute.location}</span>
                    </div>
                  )}

                  {minute.approved_at && (
                    <div className={styles.infoRow}>
                      <span className={styles.infoLabel}>Aprobat la:</span>
                      <span className={styles.infoValue}>{formatDate(minute.approved_at)}</span>
                    </div>
                  )}
                </div>

                <div className={styles.cardFooter}>
                  <span className={styles.viewDetails}>Vezi detalii →</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
