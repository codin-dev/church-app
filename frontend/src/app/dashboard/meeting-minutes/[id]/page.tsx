'use client';

import { FieldError } from '@/components/feedback/FieldError';
import { Dialog } from '@/components/feedback/Dialog';
import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import {
  meetingMinutesApi,
  MeetingMinute,
  MeetingParticipant,
  MeetingTopic,
  CreateTopicData
} from '@/lib/api/meetingMinutes';
import { memberApi } from '@/lib/memberApi';
import { committeeApi, CommitteeMemberWithDetails } from '@/lib/committeeApi';
import { useChurchIdentityState } from '@/hooks/useChurchIdentity';
import { Member } from '@/types';
import styles from './detail.module.css';
import { Pencil } from 'lucide-react';

export default function MeetingMinuteDetailPage() {
  const router = useRouter();
  const params = useParams();
  const id = parseInt(params.id as string);

  const [validation, setValidation] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const [meetingMinute, setMeetingMinute] = useState<MeetingMinute | null>(null);
  const [participants, setParticipants] = useState<MeetingParticipant[]>([]);
  const [topics, setTopics] = useState<MeetingTopic[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [committeeMembers, setCommitteeMembers] = useState<CommitteeMemberWithDetails[]>([]);
  const { identity, loaded: identityLoaded } = useChurchIdentityState();
  const committeesOn = !identity.disabledModules.includes('committees');
  const [error, setError] = useState<string | null>(null);

  // Modal states
  const [showAddParticipant, setShowAddParticipant] = useState(false);
  const [showAddTopic, setShowAddTopic] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const [isPresent, setIsPresent] = useState(true);

  // Meeting number edit state
  const [isEditingNumber, setIsEditingNumber] = useState(false);
  const [editedNumber, setEditedNumber] = useState('');

  // Topic edit state
  const [editingTopicId, setEditingTopicId] = useState<number | null>(null);
  const [editedTopic, setEditedTopic] = useState<{
    subject: string;
    content: string;
    responsible_member_id: number | undefined;
  }>({ subject: '', content: '', responsible_member_id: undefined });

  // Topic form state
  const [topicForm, setTopicForm] = useState<CreateTopicData>({
    topic_order: 1,
    subject: '',
    content: '',
    responsible_member_id: undefined,
  });

  useEffect(() => {
    loadData();
  }, [id]);

  // The participant list of a committee meeting is limited to the committee's members; with the
  // committees module off nothing is requested and every member can be added, as for other meetings.
  const committeeId = meetingMinute?.meeting_type === 'committee' ? meetingMinute.committee_id : null;
  useEffect(() => {
    if (!identityLoaded) return;
    if (!committeesOn || !committeeId) {
      setCommitteeMembers([]);
      return;
    }
    committeeApi.getById(committeeId)
      .then(result => { if (result.success && result.data) setCommitteeMembers(result.data.members || []); })
      .catch(err => console.error('Error loading committee members:', err));
  }, [identityLoaded, committeesOn, committeeId]);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);

      const [minuteResult, participantsResult, topicsResult, membersResult] = await Promise.all([
        meetingMinutesApi.getById(id),
        meetingMinutesApi.getParticipants(id),
        meetingMinutesApi.getTopics(id),
        memberApi.getAll({ limit: 1000, includeRoles: true }),
      ]);

      setMeetingMinute(minuteResult);
      setParticipants(participantsResult);
      setTopics(topicsResult);

      if (membersResult.success && membersResult.data) {
        setMembers(membersResult.data.members);
      }

      // Set next topic order
      if (topicsResult.length > 0) {
        const maxOrder = Math.max(...topicsResult.map(t => t.topic_order));
        setTopicForm(prev => ({ ...prev, topic_order: maxOrder + 1 }));
      }
    } catch (err: any) {
      console.error('Error loading meeting minute:', err);
      setError(err.response?.data?.error || 'Eroare la încărcarea procesului verbal');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveMeetingNumber = async () => {
    if (!editedNumber.trim()) {
      setValidation('Numărul procesului verbal nu poate fi gol');
      return;
    }

    try {
      await meetingMinutesApi.update(id, { meeting_number: editedNumber });
      setMeetingMinute(prev => prev ? { ...prev, meeting_number: editedNumber } : null);
      setIsEditingNumber(false);
      notify.success('Numărul procesului verbal a fost actualizat');
    } catch (err: any) {
      console.error('Error updating meeting number:', err);
      notify.error(err.response?.data?.error || 'Eroare la actualizarea numărului');
    }
  };

  const handleAddParticipant = async () => {
    if (!selectedMemberId) return;

    try {
      await meetingMinutesApi.addParticipant(id, {
        member_id: selectedMemberId,
        present: isPresent,
      });

      setShowAddParticipant(false);
      setSelectedMemberId(null);
      setIsPresent(true);

      // Reload participants
      const participantsResult = await meetingMinutesApi.getParticipants(id);
      setParticipants(participantsResult);
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la adăugarea participantului');
    }
  };

  const handleRemoveParticipant = async (memberId: number) => {
    if (!await confirmAction('Scoți participantul din listă?', 'Numele lui nu va mai apărea pe lista de prezență.', 'Scoate din listă', true)) return;

    try {
      await meetingMinutesApi.removeParticipant(id, memberId);

      // Reload participants
      const participantsResult = await meetingMinutesApi.getParticipants(id);
      setParticipants(participantsResult);
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la ștergerea participantului');
    }
  };

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      await meetingMinutesApi.createTopic(id, topicForm);

      setShowAddTopic(false);
      setTopicForm({
        topic_order: topicForm.topic_order + 1,
        subject: '',
        content: '',
        responsible_member_id: undefined,
      });

      // Reload topics
      const topicsResult = await meetingMinutesApi.getTopics(id);
      setTopics(topicsResult);
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la adăugarea subiectului');
    }
  };

  const handleEditTopic = (topic: MeetingTopic) => {
    setEditingTopicId(topic.id);
    setEditedTopic({
      subject: topic.subject,
      content: topic.content,
      responsible_member_id: topic.responsible_member_id || undefined,
    });
  };

  const handleSaveTopic = async (topicId: number) => {
    try {
      await meetingMinutesApi.updateTopic(id, topicId, editedTopic);

      // Reload topics
      const topicsResult = await meetingMinutesApi.getTopics(id);
      setTopics(topicsResult);
      setEditingTopicId(null);
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la actualizarea subiectului');
    }
  };

  const handleCancelEditTopic = () => {
    setEditingTopicId(null);
    setEditedTopic({ subject: '', content: '', responsible_member_id: undefined });
  };

  const handleDeleteTopic = async (topicId: number) => {
    if (!await confirmAction('Ștergi subiectul din procesul-verbal?', 'Se șterg și detaliile acestui subiect.', 'Șterge subiectul', true)) return;

    try {
      await meetingMinutesApi.deleteTopic(id, topicId);

      // Reload topics
      const topicsResult = await meetingMinutesApi.getTopics(id);
      setTopics(topicsResult);
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la ștergerea subiectului');
    }
  };

  const handleApprove = async () => {
    if (!await confirmAction('Aprobi procesul-verbal?', 'După aprobare, nu îl mai poți modifica.', 'Aprobă')) {
      return;
    }

    try {
      const result = await meetingMinutesApi.approve(id);
      setMeetingMinute(result);
      notify.success('Procesul verbal a fost aprobat cu succes');
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la aprobarea procesului verbal');
    }
  };

  const handleDelete = async () => {
    if (!await confirmAction('Ștergi procesul-verbal?', 'Se șterg și lista participanților și subiectele discutate.', 'Șterge procesul-verbal', true)) return;

    try {
      await meetingMinutesApi.delete(id);
      notify.success('Procesul verbal a fost șters cu succes');
      router.push('/dashboard/meeting-minutes');
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la ștergerea procesului verbal');
    }
  };

  const getMemberById = (memberId: number | null) => {
    if (!memberId) return null;
    return members.find(m => m.id === memberId);
  };

  const getMemberDisplayName = (member: Member) => {
    return `${member.last_name} ${member.first_name}`;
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

  if (error || !meetingMinute) {
    return (
      <div className={styles.container}>
        <div className={styles.error}>
          <p>{error || 'Proces verbal negăsit'}</p>
          <button onClick={() => router.back()} className={styles.backButton}>
            ← Înapoi
          </button>
        </div>
      </div>
    );
  }

  const isDraft = meetingMinute.status === 'draft';

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <button onClick={() => router.back()} className={styles.backButton}>
          ← Înapoi
        </button>

        <div className={styles.headerContent}>
          <div className={styles.headerLeft}>
            {isEditingNumber && isDraft ? (
              <div className={styles.titleGroup}>
                <input
                  type="text"
                  value={editedNumber} aria-invalid={!!validation} aria-describedby="number-error"
                  onChange={(e) => { setValidation(''); setEditedNumber(e.target.value); }}
                  className={`${styles.input} ${styles.titleEditInput}`}
                  autoFocus
                />
                <FieldError id="number-error" message={validation} />
                <button onClick={handleSaveMeetingNumber} className={styles.saveButton}>
                  Salvează
                </button>
                <button onClick={() => setIsEditingNumber(false)} className={styles.cancelButton}>
                  Anulează
                </button>
              </div>
            ) : (
              <div className={styles.titleGroup}>
                <h1 className={styles.title}>{meetingMinute.meeting_number}</h1>
                {isDraft && (
                  <button
                    onClick={() => { setValidation(''); setEditedNumber(meetingMinute.meeting_number); setIsEditingNumber(true); }}
                    className={styles.editButton}
                  >
                    <Pencil className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Editează
                  </button>
                )}
              </div>
            )}
            <p className={styles.subtitle}>
              {getMeetingTypeLabel(meetingMinute.meeting_type, meetingMinute.custom_meeting_type)}
              {meetingMinute.is_regular === false && ' (Intermediar)'}
            </p>
          </div>

          <div className={styles.headerRight}>
            <span className={`${styles.statusBadge} ${isDraft ? styles.statusDraft : styles.statusApproved}`}>
              {isDraft ? 'Draft' : 'Aprobat'}
            </span>

            {!isDraft && (
              <button
                onClick={async () => {
                  setDownloadingPDF(true);
                  try {
                    await meetingMinutesApi.downloadPDF(
                      id,
                      `PV-${meetingMinute.meeting_number}.pdf`
                    );
                  } catch (err: any) {
                    notify.error(err.message || 'Eroare la descărcarea PDF-ului');
                  } finally {
                    setDownloadingPDF(false);
                  }
                }}
                className={styles.downloadButton}
                disabled={downloadingPDF}
              >
                {downloadingPDF ? 'Se descarcă...' : 'Descarcă PDF'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Meeting Info Card */}
      <div className={styles.card}>
        <h2 className={styles.cardTitle}>Informații Generale</h2>

        <div className={styles.infoGrid}>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>Data și Ora:</span>
            <span className={styles.infoValue}>{formatDateTime(meetingMinute.meeting_date)}</span>
          </div>

          {meetingMinute.location && (
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Locație:</span>
              <span className={styles.infoValue}>{meetingMinute.location}</span>
            </div>
          )}

          {meetingMinute.presided_by_member_id && (
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Prezidat de:</span>
              <span className={styles.infoValue}>
                {getMemberDisplayName(getMemberById(meetingMinute.presided_by_member_id)!)}
              </span>
            </div>
          )}

          {meetingMinute.secretary_member_id && (
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Secretar:</span>
              <span className={styles.infoValue}>
                {getMemberDisplayName(getMemberById(meetingMinute.secretary_member_id)!)}
              </span>
            </div>
          )}

          {meetingMinute.approved_at && (
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Aprobat la:</span>
              <span className={styles.infoValue}>{formatDate(meetingMinute.approved_at)}</span>
            </div>
          )}
        </div>

        {meetingMinute.open_issues && (
          <div className={styles.openIssues}>
            <h3 className={styles.openIssuesTitle}>Probleme Deschise</h3>
            <p className={styles.openIssuesText}>{meetingMinute.open_issues}</p>
          </div>
        )}
      </div>

      {/* Participants Card */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Participanți ({participants.length})</h2>
          {isDraft && (
            <button onClick={() => setShowAddParticipant(true)} className={styles.addButton}>
              + Adaugă Participant
            </button>
          )}
        </div>

        {participants.length === 0 ? (
          <p className={styles.emptyText}>Nu există participanți adăugați</p>
        ) : (
          <div className={styles.participantsList}>
            {participants.map((participant) => {
              const member = getMemberById(participant.member_id);
              return (
                <div key={participant.id} className={styles.participantItem}>
                  <div className={styles.participantInfo}>
                    <span className={styles.participantName}>
                      {member ? getMemberDisplayName(member) : 'N/A'}
                    </span>
                    <span className={`${styles.participantStatus} ${participant.present ? styles.present : styles.absent}`}>
                      {participant.present ? 'Prezent' : 'Absent'}
                    </span>
                  </div>
                  {isDraft && (
                    <button
                      onClick={() => handleRemoveParticipant(participant.member_id)}
                      className={styles.removeButton}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Topics Card */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>Subiecte Discutate ({topics.length})</h2>
          {isDraft && (
            <button onClick={() => setShowAddTopic(true)} className={styles.addButton}>
              + Adaugă Subiect
            </button>
          )}
        </div>

        {topics.length === 0 ? (
          <p className={styles.emptyText}>Nu există subiecte adăugate</p>
        ) : (
          <div className={styles.topicsList}>
            {topics.map((topic) => {
              const responsibleMember = getMemberById(topic.responsible_member_id);
              const isEditing = editingTopicId === topic.id;

              return (
                <div key={topic.id} className={styles.topicItem}>
                  {isEditing ? (
                    // Edit mode
                    <div>
                      <div className={styles.topicHeader}>
                        <span className={styles.topicOrder}>{topic.topic_order}.</span>
                        <input
                          type="text"
                          value={editedTopic.subject}
                          onChange={(e) => setEditedTopic(prev => ({ ...prev, subject: e.target.value }))}
                          className={styles.input}
                          placeholder="Subiect"
                        />
                      </div>

                      <textarea
                        value={editedTopic.content}
                        onChange={(e) => setEditedTopic(prev => ({ ...prev, content: e.target.value }))}
                        className={styles.textarea}
                        rows={4}
                        placeholder="Conținut"
                      />

                      <div className={styles.formGroup}>
                        <label className={styles.label}>
                          Membru Responsabil (opțional)
                          <select
                            value={editedTopic.responsible_member_id || ''}
                            onChange={(e) => setEditedTopic(prev => ({
                              ...prev,
                              responsible_member_id: e.target.value ? parseInt(e.target.value) : undefined
                            }))}
                            className={styles.select}
                          >
                            <option value="">Niciun responsabil</option>
                            {members.map(m => (
                              <option key={m.id} value={m.id}>
                                {getMemberDisplayName(m)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className={styles.modalActions}>
                        <button onClick={handleCancelEditTopic} className={styles.cancelButton}>
                          Anulează
                        </button>
                        <button onClick={() => handleSaveTopic(topic.id)} className={styles.saveButton}>
                          Salvează
                        </button>
                      </div>
                    </div>
                  ) : (
                    // View mode
                    <>
                      <div className={styles.topicHeader}>
                        <span className={styles.topicOrder}>{topic.topic_order}.</span>
                        <h3 className={styles.topicSubject}>{topic.subject}</h3>
                        {isDraft && (
                          <>
                            <button
                              onClick={() => handleEditTopic(topic)}
                              aria-label="Editează subiectul"
                              className={styles.editButton}
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              onClick={() => handleDeleteTopic(topic.id)}
                              aria-label="Șterge subiectul"
                              className={styles.removeButton}
                            >
                              ×
                            </button>
                          </>
                        )}
                      </div>

                      <div className={styles.topicContent}>{topic.content}</div>

                      {topic.responsible_member_id && responsibleMember && (
                        <div className={styles.topicMeta}>
                          <div className={styles.topicMetaItem}>
                            <strong>Responsabil:</strong> {getMemberDisplayName(responsibleMember)}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className={styles.actions}>
        {isDraft && (
          <>
            <button onClick={handleDelete} className={styles.deleteButton}>
              Șterge
            </button>
            <button onClick={handleApprove} className={styles.approveButton}>
              Aprobă Proces Verbal
            </button>
          </>
        )}
      </div>

      {/* Add Participant Modal */}
      {showAddParticipant && (
        <Dialog onDismiss={() => { setShowAddParticipant(false); setSelectedMemberId(null); setIsPresent(true); }} protectChanges>
          <div className={styles.modalContent}>
            <h3 className={styles.modalTitle}>Adaugă Participant</h3>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Membru *
                <select
                  value={selectedMemberId || ''}
                  onChange={(e) => setSelectedMemberId(parseInt(e.target.value))}
                  className={styles.select}
                  required
                >
                  <option value="">-- Selectează membru --</option>
                  {(() => {
                    // For committee meetings, show only committee members
                    if (meetingMinute?.meeting_type === 'committee' && committeeMembers.length > 0) {
                      const committeeMemberIds = committeeMembers.map(cm => cm.member_id);
                      return members
                        .filter(m => committeeMemberIds.includes(m.id) && !participants.find(p => p.member_id === m.id))
                        .map((member) => (
                          <option key={member.id} value={member.id}>
                            {getMemberDisplayName(member)}
                          </option>
                        ));
                    }
                    // For other meeting types, show all members
                    return members
                      .filter(m => !participants.find(p => p.member_id === m.id))
                      .map((member) => (
                        <option key={member.id} value={member.id}>
                          {getMemberDisplayName(member)}
                        </option>
                      ));
                  })()}
                </select>
              </label>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>
                Status
                <select
                  value={isPresent ? 'present' : 'absent'}
                  onChange={(e) => setIsPresent(e.target.value === 'present')}
                  className={styles.select}
                >
                  <option value="present">Prezent</option>
                  <option value="absent">Absent</option>
                </select>
              </label>
            </div>

            <div data-actions className={styles.modalActions}>
              <button
                data-dismiss
                className={styles.cancelButton}
              >
                Anulează
              </button>
              <button onClick={handleAddParticipant} className={styles.submitButton}>
                Adaugă
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Add Topic Modal */}
      {showAddTopic && (
        <Dialog onDismiss={() => setShowAddTopic(false)} protectChanges expanded>
          <div className={styles.modalContent}>
            <h3 className={styles.modalTitle}>Adaugă Subiect</h3>

            <form onSubmit={handleAddTopic}>
              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Ordinea *
                  <input
                    type="number"
                    value={topicForm.topic_order}
                    onChange={(e) => setTopicForm({ ...topicForm, topic_order: parseInt(e.target.value) })}
                    className={styles.input}
                    min="1"
                    required
                  />
                </label>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Subiect *
                  <input
                    type="text"
                    value={topicForm.subject}
                    onChange={(e) => setTopicForm({ ...topicForm, subject: e.target.value })}
                    className={styles.input}
                    placeholder="ex: Buget 2025"
                    required
                  />
                </label>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Conținut *
                  <textarea
                    value={topicForm.content}
                    onChange={(e) => setTopicForm({ ...topicForm, content: e.target.value })}
                    className={styles.textarea}
                    rows={6}
                    placeholder="Descriere detaliată, discuții, decizii luate..."
                    required
                  />
                </label>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>
                  Responsabil
                  <select
                    value={topicForm.responsible_member_id || ''}
                    onChange={(e) => setTopicForm({ ...topicForm, responsible_member_id: e.target.value ? parseInt(e.target.value) : undefined })}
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

              <div data-actions className={styles.modalActions}>
                <button
                  type="button"
                  data-dismiss
                  className={styles.cancelButton}
                >
                  Anulează
                </button>
                <button type="submit" className={styles.submitButton}>
                  Adaugă
                </button>
              </div>
            </form>
          </div>
        </Dialog>
      )}
    </div>
  );
}
