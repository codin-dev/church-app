import { CommitteeRepository, CommitteeFilters } from '../repositories/CommitteeRepository';
import { CommitteeRoleRepository } from '../repositories/CommitteeRoleRepository';
import { Committee, CommitteeWithMembers, CommitteeMember, CommitteeHistory, CommitteeRole } from '../types';

export class CommitteeService {
  private committeeRepository: CommitteeRepository;
  private committeeRoleRepository: CommitteeRoleRepository;

  constructor() {
    this.committeeRepository = new CommitteeRepository();
    this.committeeRoleRepository = new CommitteeRoleRepository();
  }

  async getAllCommittees(filters: CommitteeFilters = {}): Promise<Committee[]> {
    return await this.committeeRepository.findAll(filters);
  }

  async getCommitteeById(id: number): Promise<CommitteeWithMembers | null> {
    return await this.committeeRepository.findByIdWithMembers(id);
  }

  async getActiveCommittee(): Promise<CommitteeWithMembers | null> {
    return await this.committeeRepository.findActiveCommittee();
  }

  async createCommittee(committeeData: Partial<Committee>, userId: number): Promise<Committee> {
    // Validate required fields
    this.validateCommitteeData(committeeData);

    // Generate name if not provided
    if (!committeeData.name && committeeData.start_date) {
      committeeData.name = this.generateCommitteeName(
        committeeData.start_date,
        committeeData.end_date || null
      );
    }

    // Check if creating an active committee when one already exists
    if (committeeData.status === 'active' || !committeeData.status) {
      const existingActive = await this.committeeRepository.findActiveCommittee();
      if (existingActive) {
        throw new Error('Există deja un comitet activ. Archivați-l mai întâi sau creați o nouă versiune.');
      }
    }

    return await this.committeeRepository.create(committeeData, userId);
  }

  async updateCommittee(id: number, committeeData: Partial<Committee>, userId: number): Promise<Committee> {
    const existing = await this.committeeRepository.findById(id);
    if (!existing) {
      throw new Error('Comitetul nu a fost găsit');
    }

    // If changing status to active, check if another active committee exists
    if (committeeData.status === 'active' && existing.status !== 'active') {
      const existingActive = await this.committeeRepository.findActiveCommittee();
      if (existingActive && existingActive.id !== id) {
        throw new Error('Există deja un comitet activ. Schimbați statusul celuilalt comitet mai întâi.');
      }
    }

    return await this.committeeRepository.update(id, committeeData, userId);
  }

  async deleteCommittee(id: number): Promise<void> {
    const committee = await this.committeeRepository.findById(id);
    if (!committee) {
      throw new Error('Comitetul nu a fost găsit');
    }

    // Don't allow deleting active committees
    if (committee.status === 'active') {
      throw new Error('Nu puteți șterge un comitet activ. Schimbați statusul mai întâi.');
    }

    await this.committeeRepository.delete(id);
  }

  async createNewVersion(
    parentCommitteeId: number,
    newCommitteeData: Partial<Committee>,
    userId: number
  ): Promise<Committee> {
    // Validate required fields for new version
    if (!newCommitteeData.start_date) {
      throw new Error('Data de început este obligatorie pentru noua versiune');
    }

    // Generate name if not provided
    if (!newCommitteeData.name) {
      newCommitteeData.name = this.generateCommitteeName(
        newCommitteeData.start_date,
        newCommitteeData.end_date || null
      );
    }

    return await this.committeeRepository.createVersion(parentCommitteeId, newCommitteeData, userId);
  }

  async addMember(
    committeeId: number,
    memberId: number,
    role: CommitteeRole,
    userId: number
  ): Promise<CommitteeMember> {
    // Validate committee exists
    const committee = await this.committeeRepository.findById(committeeId);
    if (!committee) {
      throw new Error('Comitetul nu a fost găsit');
    }

    // Check if member already exists in this committee
    const committeeWithMembers = await this.committeeRepository.findByIdWithMembers(committeeId);
    const existingMember = committeeWithMembers?.members.find(m => m.member_id === memberId);
    if (existingMember) {
      throw new Error('Acest membru este deja în comitet');
    }

    await this.assertRoleExists(role);
    return await this.committeeRepository.addMember(committeeId, memberId, role, userId);
  }

  async removeMember(committeeId: number, memberId: number, userId: number): Promise<void> {
    const committee = await this.committeeRepository.findById(committeeId);
    if (!committee) {
      throw new Error('Comitetul nu a fost găsit');
    }

    await this.committeeRepository.removeMember(committeeId, memberId, userId);
  }

  async updateMemberRole(
    committeeId: number,
    memberId: number,
    newRole: CommitteeRole,
    userId: number
  ): Promise<CommitteeMember> {
    const committee = await this.committeeRepository.findById(committeeId);
    if (!committee) {
      throw new Error('Comitetul nu a fost găsit');
    }

    await this.assertRoleExists(newRole);
    return await this.committeeRepository.updateMemberRole(committeeId, memberId, newRole, userId);
  }

  /** The role must be one of the church's committee roles (by its stable key) */
  private async assertRoleExists(role: CommitteeRole): Promise<void> {
    if (!(await this.committeeRoleRepository.keyExists(String(role)))) {
      throw new Error('Rolul nu există');
    }
  }

  async getCommitteeHistory(committeeId: number): Promise<CommitteeHistory[]> {
    return await this.committeeRepository.getHistory(committeeId);
  }

  async getMemberCommittees(memberId: number): Promise<Committee[]> {
    return await this.committeeRepository.getMemberCommittees(memberId);
  }

  private validateCommitteeData(committeeData: Partial<Committee>): void {
    if (!committeeData.start_date) {
      throw new Error('Data de început este obligatorie');
    }

    if (committeeData.end_date && committeeData.start_date) {
      const startDate = new Date(committeeData.start_date);
      const endDate = new Date(committeeData.end_date);
      if (endDate < startDate) {
        throw new Error('Data de încheiere nu poate fi înainte de data de început');
      }
    }
  }

  private generateCommitteeName(startDate: Date, endDate: Date | null): string {
    const monthNames = [
      'Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie',
      'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'
    ];

    const start = new Date(startDate);
    const startMonth = monthNames[start.getMonth()];
    const startYear = start.getFullYear();

    if (endDate) {
      const end = new Date(endDate);
      const endMonth = monthNames[end.getMonth()];
      const endYear = end.getFullYear();
      return `${startMonth} ${startYear} - ${endMonth} ${endYear}`;
    }

    return `${startMonth} ${startYear} - prezent`;
  }
}
