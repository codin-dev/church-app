import type { CertificateAudience, Gender } from '@/types';

/** Names of a certificate's two variants: brother/sister for members, boy/girl for children */
export const VARIANT_LABELS: Record<CertificateAudience, Record<Gender, string>> = {
  member: { M: 'Frate', F: 'Soră' },
  child: { M: 'Băiat', F: 'Fată' },
};
