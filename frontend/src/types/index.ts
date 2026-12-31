export interface User {
  id: number;
  email: string;
  roles: string[];
  permissions: string[];
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface Member {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
  birth_date: string;
  gender: 'M' | 'F';
  marital_status: 'S' | 'M' | 'W' | 'D';
  email?: string;
  phone_number?: string;
  is_registered_member: boolean;
  member_since?: string;
  member_method?: 'B' | 'T';
  member_status: 'active' | 'transfer' | 'excluded' | 'deceased' | 'manual';
  left_date?: string | null;
  reason_for_leaving?: string | null;
  transfer_to_church?: string | null;
  left_notes?: string | null;
  moved_by?: number | null;
  spouse_name?: string;
  spouse_religion?: string;
  baptised_by?: string;
  baptism_church?: string;
  baptism_date?: string;
  address_city?: string;
  address_street?: string;
  address_street_no?: string;
  address_block_no?: string;
  address_stairway?: string;
  address_floor?: number;
  address_appartment_no?: number;
  user_id?: number | null;
  roles?: string[];
  notes?: string;
  deleted?: boolean;
  created_at?: string;
  updated_at?: string;
  created_by?: number;
  updated_by?: number;
  /** Only in the members list, for the staff; never on the member's own Profil */
  tags?: TagRef[];
}

/** A tag as put on a member */
export interface TagRef {
  id: number;
  name: string;
}

/** A church-wide member tag; systemKey marks the built-in ones (renamable, not deletable) */
export interface MemberTag extends TagRef {
  systemKey: string | null;
  memberCount: number;
}

export interface RegistrationRequest {
  id: number;
  /** Incoming registry number and yyyy-mm-dd date, set once the request was processed */
  registry_number?: number | null;
  registry_date?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  first_name: string;
  last_name: string;
  birth_date: string;
  gender: 'M' | 'F';
  email?: string;
  phone_number?: string;
  marital_status?: string | null;
  address_city?: string | null;
  address_street?: string | null;
  address_street_no?: string | null;
  address_block_no?: string | null;
  address_stairway?: string | null;
  address_floor?: string | null;
  address_appartment_no?: string | null;
  spouse_name?: string | null;
  spouse_religion?: string | null;
  /** gender is missing on requests sent before it was asked. */
  children?: { first_name: string; last_name: string; birth_date: string; gender?: 'M' | 'F' }[];
  baptism_date?: string | null;
  baptism_church?: string | null;
  baptised_by?: string | null;
  commitments_accepted_at?: string | null;
  consent_accepted_at?: string | null;
  notes?: string | null;
  rejection_reason?: string | null;
  submitted_at: string;
}

// Certificate Request (cerere) - before approval
export interface CertificateRequest {
  id: number;
  member_id: number | null;
  member_name?: string;
  certificate_type: string;
  status: 'pending' | 'approved' | 'rejected' | 'issued';
  requested_at: string;
  requested_by: number | null;
  approved_at: string | null;
  approved_by: number | null;
  rejection_reason: string | null;
  notes: string | null;
  request_file_path: string | null; // PDF of the request itself (e.g., transfer request document)
  request_source?: 'member' | 'public';
  applicant_contact?: string | null;
  applicant_contact_method?: 'email' | 'phone' | null;
  applicant_verified_at?: string | null;
  // Denormalized member data
  member_full_name?: string;
  member_email?: string;
  member_phone_number?: string;
  member_birth_date?: string;
  member_baptism_date?: string;
  member_baptism_church?: string;
  member_since?: string;
}

// Issued Certificate
export interface IssuedCertificate {
  id: number;
  request_id: number;
  file_path: string;
  certificate_number: string | null;
  issued_at: string;
  issued_by: number | null;
  created_at: string;
}

export type Gender = 'M' | 'F';

/** Who a certificate is about, which names its two variants: brother/sister or boy/girl */
export type CertificateAudience = 'member' | 'child';

/** Fields typed in the approval dialog that a certificate's text is filled from */
export interface CertificateDraftFields {
  transferToChurch?: string;
  childName?: string;
  schoolName?: string;
  className?: string;
  /** The variant chosen in the dialog, over what the records say */
  gender?: string;
}

/** A certificate as the editor and the PDF show it: header, title, text and signatures */
export interface CertificateDraft {
  churchName: string;
  churchAddress: string;
  pastorName: string;
  secretaryName: string;
  signPastor: boolean;
  signSecretary: boolean;
  /** A place for the church's stamp (L.S.) between the signatures */
  showStamp: boolean;
  audience: CertificateAudience;
  /** Title saved on the request, or the template's */
  title: string;
  templateTitle: string;
  /** Text saved on the request, or the template filled in */
  bodyHtml: string;
  /** The template filled in for the fields and gender given */
  defaultBodyHtml: string;
  gender: Gender | null;
  /** chosen in the dialog, given on the request form, or read from the member record */
  genderSource: 'chosen' | 'request' | 'record' | null;
}

/** What a certificate type is printed with, edited in Settings → Modele adeverințe */
export interface CertificateTemplate {
  type: string;
  title: string;
  /** Template HTML: fields are <span data-field>, optional parts <span data-optional> */
  bodyMale: string;
  bodyFemale: string;
  signPastor: boolean;
  signSecretary: boolean;
  /** A place for the church's stamp (L.S.) between the signatures */
  showStamp: boolean;
  audience: CertificateAudience;
  fields: { key: string; label: string }[];
  /** Same as the text shipped with the app */
  isDefault: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
}

/** A template text filled with sample data, with the church's header and signatories */
export interface CertificateTemplatePreview {
  bodyHtml: string;
  churchName: string;
  churchAddress: string;
  pastorName: string;
  secretaryName: string;
}

/** The text of the request a member signs for a certificate, edited next to the certificate's template */
export interface CertificateRequestTemplate {
  type: string;
  bodyMale: string;
  bodyFemale: string;
  fields: { key: string; label: string }[];
  isDefault: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
}

export type CertificateTemplateInput = Pick<CertificateTemplate, 'title' | 'bodyMale' | 'bodyFemale' | 'signPastor' | 'signSecretary' | 'showStamp'>;

// Combined view
export interface CertificateRequestWithCertificate extends CertificateRequest {
  certificate?: IssuedCertificate;
  /** The certificate's number was cancelled in the document registry */
  certificate_registry_cancelled?: boolean;
}

export interface BaptismRequest {
  id: number;
  registry_number?: number | null;
  registry_date?: string | null;
  first_name: string;
  last_name: string;
  birth_date: string;
  birth_place: string;
  birth_county: string;
  residence_city: string;
  residence_address: string;
  phone: string;
  email: string | null;
  baptism_date: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'completed';
  notes: string | null;
  rejection_reason: string | null;
  pdf_path: string | null;
  created_by: number | null;
  approved_by: number | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
}

/** Data update requests (backend MemberUpdateRequestTemplateService / MemberUpdateRequestService) */
export type UpdateRequestTemplateKey = 'short_no_account' | 'short_with_account' | 'email_no_account' | 'email_with_account';
export type UpdateRequestChannel = 'sms' | 'email' | 'whatsapp';

export interface UpdateRequestTemplate {
  key: UpdateRequestTemplateKey;
  subject: string | null;
  body: string;
  isDefault: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
}

export interface UpdateRequestContext {
  variant: 'no_account' | 'with_account';
  blocked: string | null;
  channels: Array<{ channel: UpdateRequestChannel; available: boolean; reason: string | null }>;
  warnings: string[];
  shortText: string;
  email: { subject: string; html: string } | null;
  whatsappUrl: string | null;
  lastRequest: { sentAt: string; channels: UpdateRequestChannel[] } | null;
}

export interface UpdateRequestSendResult {
  results: Partial<Record<UpdateRequestChannel, 'queued' | 'opened' | 'failed'>>;
  tagged: boolean;
  /** False when messages went out but the request could not be written to the record */
  recorded: boolean;
}
