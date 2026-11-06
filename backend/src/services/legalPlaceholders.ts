/** What a legal text says when the church has no contact email set */
export const NO_EMAIL_FALLBACK = 'administratorul bisericii';

export interface LegalContext {
  churchName: string;
  churchEmail: string | null | undefined;
}

/**
 * Fills `{{church_name}}` and `{{church_email}}` in a legal text. Done when the text is served,
 * so a change in Settings shows at once; the stored text keeps the placeholders. A missing email reads
 * «administratorul bisericii», never an address of somebody else.
 */
export function fillLegalPlaceholders(content: string, context: LegalContext): string {
  const email = (context.churchEmail ?? '').trim() || NO_EMAIL_FALLBACK;
  return content
    .split('{{church_name}}').join(context.churchName)
    .split('{{church_email}}').join(email);
}
