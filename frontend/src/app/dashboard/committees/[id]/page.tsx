'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { committeeApi, CommitteeWithMembers, CommitteeHistory } from '@/lib/committeeApi';
import { useAuth } from '@/contexts/AuthContext';
import ContactMenu from '@/components/ui/ContactMenu';
import styles from './details.module.css';
import { Trash2 } from 'lucide-react';

export default function CommitteeDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const { hasPermission } = useAuth();
  const committeeId = parseInt(params.id as string);

  const [committee, setCommittee] = useState<CommitteeWithMembers | null>(null);
  const [history, setHistory] = useState<CommitteeHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'info' | 'history'>('info');

  // Check if user can manage committees
  const canManageCommittees = hasPermission('manage_committees');

  useEffect(() => {
    loadCommitteeDetails();
    loadCommitteeHistory();
  }, [committeeId]);

  const loadCommitteeDetails = async () => {
    try {
      setLoading(true);
      setError(null);

      const result = await committeeApi.getById(committeeId);

      if (result.success && result.data) {
        setCommittee(result.data);
      } else {
        setError(result.error || 'Eroare la încărcarea comitetului');
      }
    } catch (err: any) {
      console.error('Error loading committee:', err);
      setError(err.response?.data?.error || 'Eroare la încărcarea comitetului');
    } finally {
      setLoading(false);
    }
  };

  const loadCommitteeHistory = async () => {
    try {
      const result = await committeeApi.getHistory(committeeId);
      if (result.success && result.data) {
        setHistory(result.data);
      }
    } catch (err: any) {
      console.error('Error loading history:', err);
    }
  };

  const handleCreateVersion = () => {
    router.push(`/dashboard/committees/${committeeId}/new-version`);
  };

  const handleEditCommittee = () => {
    router.push(`/dashboard/committees/${committeeId}/edit`);
  };

  const handleAddMember = () => {
    router.push(`/dashboard/committees/${committeeId}/add-member`);
  };

  const handleRemoveMember = async (memberId: number, memberName: string) => {
    if (!await confirmAction('Scoți membrul din comitet?', `${memberName} va rămâne în evidența bisericii.`, 'Scoate din comitet', true)) {
      return;
    }

    try {
      const result = await committeeApi.removeMember(committeeId, memberId);
      if (result.success) {
        notify.success('Membrul a fost șters cu succes');
        loadCommitteeDetails();
        loadCommitteeHistory();
      } else {
        notify.error(result.error || 'Eroare la ștergerea membrului');
      }
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la ștergerea membrului');
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('ro-RO', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const formatDateTime = (dateString: string) => {
    return new Date(dateString).toLocaleString('ro-RO', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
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

  if (error || !committee) {
    return (
      <div className={styles.container}>
        <div className={styles.error}>
          <p>{error || 'Comitetul nu a fost găsit'}</p>
          <button onClick={() => router.push('/dashboard/committees')} className={styles.backButton}>
            ← Înapoi la listă
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <button onClick={() => router.push('/dashboard/committees')} className={styles.backButton}>
          ← Înapoi
        </button>
        <div className={styles.headerInfo}>
          <div>
            <h1 className={styles.title}>{committee.name}</h1>
            <div className={styles.metadata}>
              {getStatusBadge(committee.status)}
              <span className={styles.version}>Versiune {committee.version}</span>
            </div>
          </div>
          {canManageCommittees && (
            <div className={styles.actions}>
              {committee.status === 'active' && (
                <>
                  <button onClick={handleCreateVersion} className={styles.primaryButton}>
                    Versiune Nouă
                  </button>
                  <button onClick={handleAddMember} className={styles.secondaryButton}>
                    + Membru
                  </button>
                </>
              )}
              <button onClick={handleEditCommittee} className={styles.secondaryButton}>
                Editează
              </button>
            </div>
          )}
        </div>
      </div>

      {/* View Toggle */}
      <div className={styles.viewToggle}>
        <button
          onClick={() => setActiveView('info')}
          className={`${styles.toggleButton} ${activeView === 'info' ? styles.toggleActive : ''}`}
        >
          Informații & Membri
        </button>
        <button
          onClick={() => setActiveView('history')}
          className={`${styles.toggleButton} ${activeView === 'history' ? styles.toggleActive : ''}`}
        >
          Istoric ({history.length})
        </button>
      </div>

      {/* Content */}
      {activeView === 'info' ? (
        <div className={styles.content}>
          {/* Committee Info */}
          <div className={styles.section}>
            <h2 className={styles.sectionTitle}>Informații Comitet</h2>
            <div className={styles.infoGrid}>
              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Data început:</span>
                <span className={styles.infoValue}>{formatDate(committee.start_date)}</span>
              </div>
              <div className={styles.infoItem}>
                <span className={styles.infoLabel}>Data încheiere:</span>
                <span className={styles.infoValue}>
                  {committee.end_date ? formatDate(committee.end_date) : 'Prezent'}
                </span>
              </div>
              {committee.election_date && (
                <div className={styles.infoItem}>
                  <span className={styles.infoLabel}>Data alegeri:</span>
                  <span className={styles.infoValue}>{formatDate(committee.election_date)}</span>
                </div>
              )}
              {committee.notes && (
                <div className={`${styles.infoItem} ${styles.fullWidth}`}>
                  <span className={styles.infoLabel}>Observații:</span>
                  <p className={styles.notesText}>{committee.notes}</p>
                </div>
              )}
            </div>
          </div>

          {/* Members */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>Membri ({committee.members.length})</h2>
            </div>

            {committee.members.length === 0 ? (
              <div className={styles.empty}>
                <p>Nu există membri în acest comitet.</p>
                {committee.status === 'active' && canManageCommittees && (
                  <button onClick={handleAddMember} className={styles.primaryButton}>
                    Adaugă primul membru
                  </button>
                )}
              </div>
            ) : (
              <div className={styles.membersList}>
                {committee.members.map((member) => (
                  <div key={member.id} className={styles.memberCard}>
                    <div className={styles.memberInfo}>
                      <div className={styles.memberName}>
                        {member.member_first_name} {member.member_last_name}
                      </div>
                      <div className={styles.memberRole}>{member.role_label}</div>
                      {(member.member_email || member.member_phone) && (
                        <div className={styles.memberContact}>
                          <ContactMenu kind="email" value={member.member_email} className="text-slate-600" />
                          <ContactMenu kind="phone" value={member.member_phone} className="text-slate-600" />
                        </div>
                      )}
                    </div>
                    {committee.status === 'active' && canManageCommittees && (
                      <div className={styles.memberActions}>
                        <button
                          onClick={() =>
                            handleRemoveMember(
                              member.member_id,
                              `${member.member_first_name} ${member.member_last_name}`
                            )
                          }
                          className={styles.deleteButton}
                          title="Șterge membru"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className={styles.content}>
          <div className={styles.section}>
            <h2 className={styles.sectionTitle}>Istoric Modificări</h2>
            {history.length === 0 ? (
              <div className={styles.empty}>
                <p>Nu există istoric pentru acest comitet.</p>
              </div>
            ) : (
              <div className={styles.timeline}>
                {history.map((entry) => (
                  <div key={entry.id} className={styles.timelineEntry}>
                    <div className={styles.timelineDot}></div>
                    <div className={styles.timelineContent}>
                      <div className={styles.timelineDescription}>{entry.description}</div>
                      <div className={styles.timelineMeta}>
                        {formatDateTime(entry.created_at)}
                        {entry.changed_by_email && ` • ${entry.changed_by_email}`}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
