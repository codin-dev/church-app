import { FamilyRepository } from '../repositories/FamilyRepository';
import { FamilyRelationshipRepository } from '../repositories/FamilyRelationshipRepository';
import { MemberRepository } from '../repositories/MemberRepository';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { Family, FamilyWithStats, FamilyWithRelationships } from '../types';
import { pool } from '../config/database';
import { setAuditActor, withAuditActor } from '../audit/actor';
import { cleanSpouseName } from './FamilySpouseNameService';

const logger = new Logger('FamilyService');

export class FamilyService {
  private familyRepository: FamilyRepository;
  private familyRelationshipRepository: FamilyRelationshipRepository;
  private memberRepository: MemberRepository;

  constructor() {
    this.familyRepository = new FamilyRepository();
    this.familyRelationshipRepository = new FamilyRelationshipRepository();
    this.memberRepository = new MemberRepository();
  }

  async getAllFamilies(): Promise<Family[]> {
    return this.familyRepository.findAll();
  }

  async getFamilyById(id: number): Promise<Family> {
    const family = await this.familyRepository.findById(id);

    if (!family) {
      throw new NotFoundError('Familia nu a fost găsită');
    }

    return family;
  }

  async createFamily(familyName: string, actorId: number): Promise<Family> {
    if (!familyName || familyName.trim().length === 0) {
      throw new ValidationError('Numele familiei este obligatoriu');
    }

    const family = await withAuditActor({ userId: actorId }, client =>
      this.familyRepository.create(familyName.trim(), client)
    );

    logger.info('Family created', { familyId: family.id });

    return family;
  }

  async updateFamily(id: number, familyName: string, actorId: number): Promise<Family> {
    const existingFamily = await this.familyRepository.findById(id);

    if (!existingFamily) {
      throw new NotFoundError('Familia nu a fost găsită');
    }

    if (!familyName || familyName.trim().length === 0) {
      throw new ValidationError('Numele familiei este obligatoriu');
    }

    const family = await withAuditActor({ userId: actorId }, client =>
      this.familyRepository.update(id, familyName.trim(), client)
    );

    logger.info('Family updated', { familyId: id });

    return family;
  }

  async deleteFamily(id: number, actorId: number): Promise<void> {
    const family = await this.familyRepository.findById(id);

    if (!family) {
      throw new NotFoundError('Familia nu a fost găsită');
    }

    // The members themselves are kept: only the family and, through ON DELETE CASCADE, its
    // relationships are removed. Refusing a family with members left a single parent with one
    // child impossible to delete, since that child cannot be removed without emptying the family.
    const membersCount = await this.familyRepository.getMembersCount(id);

    await withAuditActor({ userId: actorId }, client => this.familyRepository.delete(id, client));

    logger.info('Family deleted', { familyId: id, membersUnlinked: membersCount });
  }

  async getFamilyWithMembers(id: number) {
    const family = await this.getFamilyById(id);
    const members = await this.memberRepository.findByFamilyId(id);

    return {
      family,
      members,
    };
  }

  async createFamilyWithRelationships(
    familyName: string,
    headOfHouseholdId: number,
    spouseId: number | undefined,
    childrenIds: number[] | undefined,
    actorId: number,
    nonMemberSpouseName?: unknown
  ): Promise<Family> {
    if (!familyName || familyName.trim().length === 0) {
      throw new ValidationError('Numele familiei este obligatoriu');
    }
    // A spouse who is a member wins: the name is only for a spouse outside the church
    const spouseName = spouseId ? null : cleanSpouseName(nonMemberSpouseName);

    // Validate head of household exists and is a registered member
    const head = await this.memberRepository.findById(headOfHouseholdId);
    if (!head) {
      throw new NotFoundError('Capul familiei nu a fost găsit');
    }

    if (!head.is_registered_member) {
      throw new ValidationError('Capul familiei trebuie să fie un membru înregistrat');
    }

    // Validate spouse if provided
    if (spouseId) {
      const spouse = await this.memberRepository.findById(spouseId);
      if (!spouse) {
        throw new NotFoundError('Soțul/Soția nu a fost găsit(ă)');
      }

      // Check if spouse already has a spouse relationship in this family
      const existingSpouseRel = await this.familyRelationshipRepository.getSpouseRelationship(
        head.family_id || 0,
        spouseId
      );
      if (existingSpouseRel) {
        throw new ValidationError('Acest membru are deja un soț/soție în familie');
      }
    }

    // Validate children if provided
    if (childrenIds && childrenIds.length > 0) {
      for (const childId of childrenIds) {
        const child = await this.memberRepository.findById(childId);
        if (!child) {
          throw new NotFoundError(`Copilul cu ID ${childId} nu a fost găsit`);
        }
      }
    }

    // Validate family is not empty
    if (!spouseId && (!childrenIds || childrenIds.length === 0)) {
      throw new ValidationError('Familia trebuie să conțină cel puțin un soț/soție sau un copil');
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      await setAuditActor(client, { userId: actorId });

      // Create family with head
      const family = await this.familyRepository.createWithHead(
        familyName.trim(),
        headOfHouseholdId,
        client
      );

      // Add spouse relationship if provided
      if (spouseId) {
        await this.familyRelationshipRepository.addSpouseRelationship(
          family.id,
          headOfHouseholdId,
          spouseId,
          null,
          true,
          client
        );

        // Add reciprocal spouse relationship
        await this.familyRelationshipRepository.addSpouseRelationship(
          family.id,
          spouseId,
          headOfHouseholdId,
          null,
          true,
          client
        );
      } else if (spouseName) {
        await this.familyRelationshipRepository.setNonMemberSpouseName(
          family.id,
          headOfHouseholdId,
          spouseName,
          client
        );
      }

      // Add parent-child relationships if provided
      if (childrenIds && childrenIds.length > 0) {
        for (const childId of childrenIds) {
          await this.familyRelationshipRepository.addParentChildRelationship(
            family.id,
            headOfHouseholdId,
            childId,
            client
          );

          // If spouse exists, also add parent-child relationship from spouse
          if (spouseId) {
            await this.familyRelationshipRepository.addParentChildRelationship(
              family.id,
              spouseId,
              childId,
              client
            );
          }
        }
      }

      await client.query('COMMIT');

      logger.info('Family created with relationships', {
        familyId: family.id,
        headId: headOfHouseholdId,
        spouseId,
        childrenCount: childrenIds?.length || 0,
      });

      return family;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async addFamilyMember(
    familyId: number,
    memberId: number,
    relationshipType: 'spouse' | 'child',
    relatedMemberId: number | undefined,
    actorId: number
  ): Promise<void> {
    const family = await this.familyRepository.findById(familyId);
    if (!family) {
      throw new NotFoundError('Familia nu a fost găsită');
    }

    const member = await this.memberRepository.findById(memberId);
    if (!member) {
      throw new NotFoundError('Membrul nu a fost găsit');
    }

    if (relationshipType === 'spouse') {
      // Check if member already has a spouse
      const existingSpouse = await this.familyRelationshipRepository.getSpouseRelationship(
        familyId,
        memberId
      );
      if (existingSpouse) {
        throw new ValidationError('Acest membru are deja un soț/soție în familie');
      }

      if (!relatedMemberId) {
        throw new ValidationError('ID-ul soțului/soției este obligatoriu');
      }

      const relatedMember = await this.memberRepository.findById(relatedMemberId);
      if (!relatedMember) {
        throw new NotFoundError('Soțul/Soția nu a fost găsit(ă)');
      }

      // Add bidirectional spouse relationship; a name kept for a spouse outside the church goes
      await withAuditActor({ userId: actorId }, async client => {
        await this.familyRelationshipRepository.removeNonMemberSpouse(familyId, memberId, client);
        await this.familyRelationshipRepository.removeNonMemberSpouse(familyId, relatedMemberId, client);
        await this.familyRelationshipRepository.addSpouseRelationship(
          familyId,
          memberId,
          relatedMemberId,
          null,
          true,
          client
        );

        await this.familyRelationshipRepository.addSpouseRelationship(
          familyId,
          relatedMemberId,
          memberId,
          null,
          true,
          client
        );
      });
    } else if (relationshipType === 'child') {
      if (!relatedMemberId) {
        throw new ValidationError('ID-ul părintelui este obligatoriu');
      }

      const parent = await this.memberRepository.findById(relatedMemberId);
      if (!parent) {
        throw new NotFoundError('Părintele nu a fost găsit');
      }

      // Add parent-child relationship
      await withAuditActor({ userId: actorId }, client =>
        this.familyRelationshipRepository.addParentChildRelationship(
          familyId,
          relatedMemberId,
          memberId,
          client
        )
      );
    }

    logger.info('Family member added', {
      familyId,
      memberId,
      relationshipType,
      relatedMemberId,
    });
  }

  async removeFamilyMember(familyId: number, memberId: number, actorId: number): Promise<void> {
    const family = await this.familyRepository.findById(familyId);
    if (!family) {
      throw new NotFoundError('Familia nu a fost găsită');
    }

    const member = await this.memberRepository.findById(memberId);
    if (!member) {
      throw new NotFoundError('Membrul nu a fost găsit');
    }

    // Check if member is the head of household
    if (family.head_of_household_id === memberId) {
      throw new ValidationError(
        'Nu se poate șterge capul familiei. Schimbați mai întâi capul familiei.'
      );
    }

    await withAuditActor({ userId: actorId }, async client => {
      await this.familyRelationshipRepository.removeMemberFromFamily(familyId, memberId, client);

      // Validate, inside the same transaction, that the family is not left empty
      const isValid = await this.familyRelationshipRepository.validateFamilyNotEmpty(familyId, client);
      if (!isValid) {
        throw new ValidationError(
          'Nu se poate șterge membrul. Familia trebuie să conțină cel puțin un soț/soție sau un copil.'
        );
      }
    });

    logger.info('Family member removed', { familyId, memberId });
  }

  async updateHeadOfHousehold(familyId: number, newHeadId: number, actorId: number): Promise<void> {
    const family = await this.familyRepository.findById(familyId);
    if (!family) {
      throw new NotFoundError('Familia nu a fost găsită');
    }

    const newHead = await this.memberRepository.findById(newHeadId);
    if (!newHead) {
      throw new NotFoundError('Noul cap al familiei nu a fost găsit');
    }

    if (!newHead.is_registered_member) {
      throw new ValidationError('Capul familiei trebuie să fie un membru înregistrat');
    }

    if (newHead.family_id !== familyId) {
      throw new ValidationError('Membrul nu face parte din această familie');
    }

    await withAuditActor({ userId: actorId }, client =>
      this.familyRepository.updateHeadOfHousehold(familyId, newHeadId, client)
    );

    logger.info('Head of household updated', { familyId, newHeadId });
  }

  async updateMarriageDate(familyId: number, marriageDate: string | null, actorId: number): Promise<void> {
    const family = await this.familyRepository.findById(familyId);
    if (!family) {
      throw new NotFoundError('Familia nu a fost găsită');
    }

    await withAuditActor({ userId: actorId }, client =>
      this.familyRepository.updateMarriageDate(familyId, marriageDate, client)
    );

    logger.info('Marriage date updated', { familyId, marriageDate });
  }

  async getFamilyWithRelationships(familyId: number): Promise<FamilyWithRelationships> {
    const result = await this.familyRepository.getFamilyWithRelationships(familyId);

    if (!result) {
      throw new NotFoundError('Familia nu a fost găsită');
    }

    return result;
  }

  async getAllFamiliesWithStats(): Promise<FamilyWithStats[]> {
    return this.familyRepository.getAllFamiliesWithStats();
  }
}
