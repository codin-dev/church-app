import { MemberRepository } from '../repositories/MemberRepository';
import { FamilyRelationshipRepository } from '../repositories/FamilyRelationshipRepository';
import { NotFoundError } from '../utils/errors';
import { pdfGenerator } from '../utils/pdfGenerator';
import { DocumentSignatoriesService } from './DocumentSignatoriesService';
import { SettingsService } from './SettingsService';
import { childrenRows } from '../utils/childrenRows';
import { Member } from '../types';
import path from 'path';
import os from 'os';
import fs from 'fs/promises';

const MEMBER_STATUS_LABELS: Record<string, string> = {
  active: 'Activ',
  transfer: 'Transferat',
  excluded: 'Exclus',
  deceased: 'Decedat',
  manual: 'Inactiv',
};

/** The baptism date is free text; an ISO date is shown as dd.MM.yyyy, anything else as written. */
function formatFreeDate(value: string | null): string | null {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value;
}

/**
 * "Fișa membrului": the member's record on the church letterhead, to print or archive.
 * Internal notes, departure reasons and account details stay out of it.
 */
export class MemberSheetService {
  private memberRepository = new MemberRepository();
  private relationshipRepository = new FamilyRelationshipRepository();
  private signatoriesService = new DocumentSignatoriesService();
  private settingsService = new SettingsService();

  /** Written to a temporary file; the caller sends it and deletes it. */
  async generateSheetPdf(id: number): Promise<{ filePath: string; fileName: string }> {
    const member = await this.memberRepository.findById(id);
    if (!member) throw new NotFoundError('Membrul nu a fost găsit');

    const [children, familySpouseName, church, signatories] = await Promise.all([
      this.relationshipRepository.getChildrenDetailsOfMember(id),
      this.relationshipRepository.getSpouseNameOfMember(id),
      this.settingsService.getDocumentChurch(),
      this.signatoriesService.getSignatoryNames(),
    ]);

    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'member-sheet-'));
    const fileName = `fisa_membru_${member.last_name}_${member.first_name}.pdf`
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_');
    const filePath = path.join(dir, fileName);

    await pdfGenerator.generateFromTemplate('member_sheet', {
      ...church,
      ...signatories,
      ...this.sheetData(member),
      spouseName: member.spouse_name || familySpouseName,
      ...childrenRows(children.map((child, index) => ({ ...child, number: index + 1 }))),
    }, filePath, { verticalMargin: '12mm' });

    return { filePath, fileName };
  }

  private sheetData(member: Member) {
    const inactive = member.member_status && member.member_status !== 'active';
    return {
      id: member.id,
      firstName: member.first_name,
      lastName: member.last_name,
      birthDate: member.birth_date,
      gender: member.gender,
      maritalStatus: member.marital_status,
      email: member.email,
      phoneNumber: member.phone_number,
      city: member.address_city,
      street: member.address_street,
      streetNo: member.address_street_no,
      blockNo: member.address_block_no,
      stairway: member.address_stairway,
      floor: member.address_floor,
      apartmentNo: member.address_appartment_no,
      baptismDate: formatFreeDate(member.baptism_date),
      baptismChurch: member.baptism_church,
      baptisedBy: member.baptised_by,
      spouseReligion: member.spouse_religion,
      memberSince: member.member_since,
      memberMethod: member.member_method === 'B' ? 'Botez' : member.member_method === 'T' ? 'Transfer' : null,
      memberType: member.is_registered_member ? 'Membru înregistrat' : 'Aparținător',
      memberStatus: MEMBER_STATUS_LABELS[member.member_status] ?? 'Activ',
      inactive,
      leftDate: inactive ? member.left_date : null,
      transferToChurch: member.member_status === 'transfer' ? member.transfer_to_church : null,
    };
  }
}
