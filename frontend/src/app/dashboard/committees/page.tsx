'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { committeeApi, Committee } from '@/lib/committeeApi';
import { useAuth } from '@/contexts/AuthContext';
import styles from './committees.module.css';
import { CircleCheck, ClipboardList, History, type LucideIcon } from 'lucide-react';

type TabType = 'active' | 'history' | 'all';

export default function CommitteesPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>('active');
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Check if user can manage committees
  const canManageCommittees = hasPermission('manage_committees');

  const tabs: { id: TabType; label: string; icon: LucideIcon }[] = [
    { id: 'active', label: 'Activ', icon: CircleCheck },
    { id: 'history', label: 'Istoric', icon: History },
    { id: 'all', label: 'Toate', icon: ClipboardList },
  ];

  useEffect(() => {
    loadCommittees();
  }, [activeTab]);

  const loadCommittees = async () => {
    try {
      setLoading(true);
      setError(null);

      let result;
      if (activeTab === 'active') {
        result = await committeeApi.getAll({ status: 'active' });
      } else if (activeTab === 'history') {
        result = await committeeApi.getAll({ status: 'expired' });
      } else {
        result = await committeeApi.getAll();
      }

      if (result.success && result.data) {
        setCommittees(result.data);
      } else {
        setError(result.error || 'Eroare la încărcarea comitetelor');
      }
    } catch (err: any) {
      console.error('Error loading committees:', err);
      setError(err.response?.data?.error || 'Eroare la încărcarea comitetelor');
    } finally {
      setLoading(false);
    }
  };

  const handleViewDetails = (id: number) => {
    router.push(`/dashboard/committees/${id}`);
  };

  const handleCreateCommittee = () => {
    router.push('/dashboard/committees/new');
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('ro-RO', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const getStatusBadge = (status: string) => {
    const statusMap: Record<string, { label: string; className: string }> = {
      active: { label: 'Activ', className: styles.statusActive },
      expired: { label: 'Expirat', className: styles.statusExpired },
      archived: { label: 'Arhivat', className: styles.statusArchived },
    };

    const statusInfo = statusMap[status] || { label: status, className: '' };
    return <span className={`${styles.statusBadge} ${statusInfo.className}`}>{statusInfo.label}</span>;
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Comitete</h1>
          <p className={styles.subtitle}>Gestionare comitete bisericii cu versionare și istoric</p>
        </div>
        {canManageCommittees && (
          <button onClick={handleCreateCommittee} className={styles.createButton}>
            + Comitet Nou
          </button>
        )}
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
            <button onClick={loadCommittees} className={styles.retryButton}>
              Încearcă din nou
            </button>
          </div>
        )}

        {!loading && !error && committees.length === 0 && (
          <div className={styles.empty}>
            <p>Nu există comitete {activeTab === 'active' ? 'active' : activeTab === 'history' ? 'în istoric' : ''}.</p>
            {activeTab === 'active' && canManageCommittees && (
              <button onClick={handleCreateCommittee} className={styles.createButton}>
                Creează primul comitet
              </button>
            )}
          </div>
        )}

        {!loading && !error && committees.length > 0 && (
          <div className={styles.committeeList}>
            {committees.map((committee) => (
              <div
                key={committee.id}
                className={styles.committeeCard}
                onClick={() => handleViewDetails(committee.id)}
              >
                <div className={styles.cardHeader}>
                  <h3 className={styles.committeeName}>{committee.name}</h3>
                  {getStatusBadge(committee.status)}
                </div>

                <div className={styles.cardBody}>
                  <div className={styles.infoRow}>
                    <span className={styles.infoLabel}>Versiune:</span>
                    <span className={styles.infoValue}>v{committee.version}</span>
                  </div>

                  <div className={styles.infoRow}>
                    <span className={styles.infoLabel}>Perioadă:</span>
                    <span className={styles.infoValue}>
                      {formatDate(committee.start_date)}
                      {committee.end_date && ` - ${formatDate(committee.end_date)}`}
                      {!committee.end_date && ' - prezent'}
                    </span>
                  </div>

                  {committee.election_date && (
                    <div className={styles.infoRow}>
                      <span className={styles.infoLabel}>Alegeri:</span>
                      <span className={styles.infoValue}>{formatDate(committee.election_date)}</span>
                    </div>
                  )}

                  {committee.notes && (
                    <div className={styles.notes}>
                      <span className={styles.infoLabel}>Observații:</span>
                      <p className={styles.notesText}>{committee.notes}</p>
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
