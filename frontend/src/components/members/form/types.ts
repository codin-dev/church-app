import type { MemberForm } from '@/lib/memberForm';

/** What every form section takes: the whole form, a patch callback and a prefix that keeps input ids unique */
export interface SectionProps {
  form: MemberForm;
  onChange: (patch: Partial<MemberForm>) => void;
  idPrefix: string;
}
