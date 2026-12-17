'use client';

import { FieldError } from '@/components/feedback/FieldError';
import { notify } from '@/components/feedback/feedback';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { committeeApi, CommitteeWithMembers } from '@/lib/committeeApi';
import { committeeRolesApi, CommitteeRoleItem } from '@/lib/api/committeeRoles';
import { memberApi } from '@/lib/memberApi';
import { Member } from '@/types';
import styles from './add-member.module.css';
import { normalizeForSearch } from '@/lib/stringUtils';

export default function AddMemberPage() {
  const params = useParams();
  const router = useRouter();
  const committeeId = parseInt(params.id as string);

  const [validation, setValidation] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [committee, setCommittee] = useState<CommitteeWithMembers | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const [roles, setRoles] = useState<CommitteeRoleItem[]>([]);
  /** The key of the chosen role */
  const [selectedRole, setSelectedRole] = useState<string>('');

  useEffect(() => {
    loadData();
  }, [committeeId]);

  const loadData = async () => {
    try {
      setLoading(true);

      // Load committee and members in parallel
      const [committeeResult, membersResult, roleList] = await Promise.all([
        committeeApi.getById(committeeId),
        memberApi.getAll({ memberStatus: 'active', limit: 1000 }),
        committeeRolesApi.list(),
      ]);
      setRoles(roleList);
      // Start from the last role of the list (the plain member, by default); the church can reorder them
      setSelectedRole((current) => current || roleList[roleList.length - 1]?.key || '');

      if (committeeResult.success && committeeResult.data) {
        setCommittee(committeeResult.data);
      } else {
        notify.error(committeeResult.error || 'Comitetul nu a fost găsit');
        router.push('/dashboard/committees');
        return;
      }

      if (membersResult.success && membersResult.data) {
        // Filter out members already in committee
        const existingMemberIds = committeeResult.data?.members.map((m) => m.member_id) || [];
        const availableMembers = membersResult.data.members.filter(
          (m) => !existingMemberIds.includes(m.id)
        );
        setMembers(availableMembers);
      }
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la încărcarea datelor');
      router.push('/dashboard/committees');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedMemberId) {
      setValidation('Selectați un membru');
      return;
    }

    if (!selectedRole) {
      setValidation('Selectați un rol. Dacă lista de roluri este goală, adăugați roluri în Setări, Roluri în comitete');
      return;
    }

    setSubmitting(true);

    try {
      const result = await committeeApi.addMember(committeeId, {
        member_id: selectedMemberId,
        role: selectedRole,
      });

      if (result.success) {
        notify.success('Membrul a fost adăugat cu succes');
        router.push(`/dashboard/committees/${committeeId}`);
      } else {
        notify.error(result.error || 'Eroare la adăugarea membrului');
      }
    } catch (err: any) {
      notify.error(err.response?.data?.error || 'Eroare la adăugarea membrului');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredMembers = members.filter((member) => {
    const fullName = normalizeForSearch(`${member.first_name} ${member.last_name}`);
    return fullName.includes(normalizeForSearch(searchTerm));
  });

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
        <h1 className={styles.title}>Adaugă Membru în Comitet</h1>
        <p className={styles.subtitle}>{committee.name}</p>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Selectează Membru</h2>

          <div className={styles.formGroup}>
            <label className={styles.label}>
              Caută Membru
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className={styles.input}
                placeholder="Caută după nume..."
              />
            </label>
          </div>

          <div className={styles.membersList}>
            {filteredMembers.length === 0 ? (
              <div className={styles.empty}>
                <p>Nu există membri disponibili</p>
              </div>
            ) : (
              filteredMembers.map((member) => (
                <div
                  key={member.id}
                  className={`${styles.memberCard} ${selectedMemberId === member.id ? styles.memberCardSelected : ''
                    }`}
                  onClick={() => setSelectedMemberId(member.id)}
                >
                  <div className={styles.memberInfo}>
                    <div className={styles.memberName}>
                      {member.first_name} {member.last_name}
                    </div>
                    {(member.email || member.phone_number) && (
                      <div className={styles.memberContact}>
                        {member.email && <span>{member.email}</span>}
                        {member.phone_number && <span>{member.phone_number}</span>}
                      </div>
                    )}
                  </div>
                  {selectedMemberId === member.id && (
                    <div className={styles.selectedIcon}>✓</div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Selectează Rol</h2>

          <FieldError message={validation} />
          <div className={styles.rolesGrid}>
            {roles.map(
              (role) => (
                <div
                  key={role.key}
                  className={`${styles.roleCard} ${selectedRole === role.key ? styles.roleCardSelected : ''
                    }`}
                  onClick={() => { setValidation(''); setSelectedRole(role.key); }}
                >
                  <div className={styles.roleName}>{role.label}</div>
                  {selectedRole === role.key && <div className={styles.selectedIcon}>✓</div>}
                </div>
              )
            )}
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
          <button
            type="submit"
            className={styles.submitButton}
            disabled={submitting || !selectedMemberId}
          >
            {submitting ? 'Se adaugă...' : 'Adaugă Membru'}
          </button>
        </div>
      </form>
    </div>
  );
}
