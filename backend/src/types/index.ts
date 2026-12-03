import { Request } from 'express';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    email: string;
    roles: string[];
    permissions: string[];
  };
}

export interface User {
  id: number;
  email: string;
  password: string;
  member_id: number | null;
  is_active: boolean;
  /** 'pending' until an approver accepts an account activated online. */
  approval_status: 'pending' | 'approved';
  created_at: Date;
  updated_at: Date;
}

export interface Role {
  id: number;
  name: string;
  description: string;
  created_at: Date;
}

export interface Permission {
  id: number;
  name: string;
  description: string;
  resource: string;
  action: string;
}

export type MemberStatus = 'active' | 'transfer' | 'excluded' | 'deceased' | 'manual';

/** One entry of a member's status history */
export interface MemberStatusHistoryEntry {
  id: number;
  status: MemberStatus;
  effective_date: string;
  reason: string | null;
  transfer_to_church: string | null;
  notes: string | null;
  created_at: string;
  changed_by_name: string | null;
}

export interface Member {
  id: number;
  deleted: boolean;
  notes: string | null;
  is_registered_member: boolean;
  first_name: string;
  last_name: string;
  full_name: string;
  birth_date: Date;
  gender: 'M' | 'F';
  marital_status: 'S' | 'M' | 'W' | 'D';
  family_id: number | null;
  spouse_name: string | null;
  spouse_religion: string | null;
  email: string | null;
  phone_number: string | null;
  baptised_by: string | null;
  baptism_church: string | null;
  baptism_date: string | null;
  member_since: Date | null;
  member_method: 'B' | 'T' | null;
  address_city: string | null;
  address_street: string | null;
  address_street_no: string | null;
  address_block_no: string | null;
  address_stairway: string | null;
  address_floor: number | null;
  address_appartment_no: number | null;
  member_status: MemberStatus;
  left_date: Date | null;
  reason_for_leaving: string | null;
  transfer_to_church: string | null;
  left_notes: string | null;
  moved_by: number | null;
  church_position: string | null;
  created_at: Date;
  updated_at: Date;
  created_by: number | null;
  updated_by: number | null;
}

export interface Family {
  id: number;
  family_name: string;
  head_of_household_id: number | null;
  marriage_date: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface FamilyRelationship {
  id: number;
  family_id: number;
  member_id: number;
  relationship_type: 'spouse' | 'parent' | 'child';
  related_member_id: number | null;
  non_member_spouse_name: string | null;
  non_member_spouse_is_alive: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface FamilyWithStats {
  id: number;
  family_name: string;
  head_of_household_id: number | null;
  head_name: string | null;
  member_count: number;
  created_at: Date;
  updated_at: Date;
}

export interface FamilyWithRelationships {
  family: Family;
  members: Member[];
  relationships: FamilyRelationship[];
  headOfHousehold: Member | null;
}

/** A row of the "Tabel cu copiii familiei" on a membership request. */
export interface RegistrationChild {
  first_name: string;
  last_name: string;
  birth_date: string;
  /** Missing on requests sent before it was asked. */
  gender?: 'M' | 'F';
}

export interface RegistrationRequest {
  id: number;
  /** Joined from registry_entries on list queries */
  registry_number?: number | null;
  registry_date?: string | null;
  member_id: number | null;
  status: 'pending' | 'approved' | 'rejected';
  first_name: string;
  last_name: string;
  birth_date: Date;
  gender: 'M' | 'F';
  marital_status: string | null;
  email: string | null;
  phone_number: string | null;
  baptism_date: string | null;
  baptism_church: string | null;
  baptised_by: string | null;
  address_city: string | null;
  address_street: string | null;
  address_street_no: string | null;
  address_block_no: string | null;
  address_stairway: string | null;
  address_floor: string | null;
  address_appartment_no: string | null;
  spouse_name: string | null;
  spouse_religion: string | null;
  children: RegistrationChild[];
  commitments_accepted_at: Date | null;
  /** The commitments listed on the form when the request was sent; null when none were or it predates the snapshot */
  commitments_text: string[] | null;
  consent_accepted_at: Date | null;
  notes: string | null;
  submitted_at: Date;
  reviewed_at: Date | null;
  reviewed_by: number | null;
  rejection_reason: string | null;
}

export interface BaptismRequest {
  id: number;
  registry_number?: number | null;
  registry_date?: string | null;
  first_name: string;
  last_name: string;
  birth_date: Date;
  birth_place: string;
  birth_county: string;
  residence_city: string;
  residence_address: string;
  phone: string;
  email: string | null;
  baptism_date: Date | null;
  status: 'pending' | 'approved' | 'rejected' | 'completed';
  notes: string | null;
  rejection_reason: string | null;
  pdf_path: string | null;
  created_by: number | null;
  approved_by: number | null;
  approved_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export type DocumentCategory = 'acte_identitate' | 'adeverinte' | 'alte_documente';

export interface Document {
  id: number;
  member_id: number;
  file_name: string;
  original_name: string;
  file_path: string;
  file_size: number;
  file_type: string;
  category: DocumentCategory;
  description: string | null;
  uploaded_by: number;
  uploaded_at: Date;
  updated_at: Date;
}

export type LegalDocumentType = 'privacy_policy' | 'terms_of_service';

export interface LegalDocument {
  id: number;
  document_type: LegalDocumentType;
  version: string;
  content: string;
  effective_date: Date;
  created_at: Date;
  created_by: number | null;
}

export type EventType = 'baptism' | 'blessing' | 'wedding' | 'ordination' | 'funeral';

export interface Event {
  id: number;
  event_type: EventType;
  event_date: Date;
  description: string | null;

  // Botez (Baptism) fields
  baptism_names: string | null;
  baptism_count: number | null;

  // Binecuvântare (Blessing) fields
  blessing_parents_names: string | null;
  blessing_child_name: string | null;
  blessing_child_birthdate: Date | null;

  // Nuntă (Wedding) fields
  wedding_bride_name: string | null;
  wedding_groom_name: string | null;

  // Ordinare (Ordination) fields
  ordination_person_name: string | null;
  ordination_role: string | null; // diacon, prezbiter, pastor

  // Înmormântare (Funeral) fields
  funeral_deceased_name: string | null;

  // Common fields
  officiating_ministers: string | null;

  // Audit fields
  created_by: number | null;
  updated_by: number | null;
  created_at: Date;
  updated_at: Date;
}

export interface EventStatistics {
  year: number;
  baptisms: number;
  blessings: number;
  weddings: number;
  ordinations: number;
  funerals: number;
  total: number;
}

export type CommitteeStatus = 'active' | 'expired' | 'archived';
/** The stable key of a committee role (table committee_roles); the label is editable */
export type CommitteeRole = string;

export interface Committee {
  id: number;
  name: string;
  version: number;
  start_date: Date;
  end_date: Date | null;
  status: CommitteeStatus;
  election_date: Date | null;
  parent_committee_id: number | null;
  notes: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: Date;
  updated_at: Date;
}

export interface CommitteeMember {
  id: number;
  committee_id: number;
  member_id: number;
  role: CommitteeRole;
  created_at: Date;
}

export interface CommitteeHistory {
  id: number;
  committee_id: number;
  action_type: string;
  description: string;
  changed_by: number | null;
  created_at: Date;
}

export interface CommitteeMemberWithDetails extends CommitteeMember {
  member_first_name: string;
  member_last_name: string;
  member_email: string | null;
  member_phone: string | null;
  /** The role's current label (the role itself is the stable key in `role`) */
  role_label: string;
}

export interface CommitteeWithMembers extends Committee {
  members: CommitteeMemberWithDetails[];
}
