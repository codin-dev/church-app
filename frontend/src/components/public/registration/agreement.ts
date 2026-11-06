/** What the church asks on the agreement step, from its settings; unknown until the church identity is read */
export type AgreementContext = { loaded: boolean; commitments: string[]; failed?: boolean };

/** Shown when the church data could not be read, so the form never pretends there is nothing to agree to */
export const IDENTITY_FAILED_MESSAGE = 'Nu am putut încărca angajamentele bisericii. Verificați conexiunea și apăsați «Încearcă din nou».';

/** The problem that keeps the person on the agreement step, in plain words; null when they can go on */
export function agreementProblem(
  form: { commitmentsAccepted: boolean; consentAccepted: boolean },
  context: AgreementContext,
): string | null {
  // Whether commitments are asked depends on the church's settings, so nothing is decided before they are read
  if (!context.loaded) return 'Se încarcă datele bisericii. Mai așteptați o clipă și încercați din nou.';
  if (context.failed) return IDENTITY_FAILED_MESSAGE;
  if (context.commitments.length > 0 && !form.commitmentsAccepted) return 'Bifați angajamentul ca să puteți continua.';
  if (!form.consentAccepted) return 'Bifați acordul pentru prelucrarea datelor ca să puteți continua.';
  return null;
}

/** The tick box under the list of commitments; «cele trei de mai sus» for the usual three */
export function commitmentsTickLabel(count: number): string {
  if (count === 1) return 'Mă angajez să respect cele de mai sus.';
  if (count === 3) return 'Mă angajez să respect cele trei de mai sus.';
  return 'Mă angajez să respect toate cele de mai sus.';
}

export const sameCommitments = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((text, index) => text === b[index]);

/** A tick stands for the list that was on screen when it was made */
export function tickCommitments(checked: boolean, shown: string[]): { commitmentsAccepted: boolean; commitmentsSeen: string[] } {
  return { commitmentsAccepted: checked, commitmentsSeen: checked ? shown : [] };
}

/** Takes the tick back when the list on screen is no longer the one that was ticked; null when nothing changes */
export function untickIfListChanged(
  form: { commitmentsAccepted: boolean; commitmentsSeen: string[] }, current: string[],
): { commitmentsAccepted: false; commitmentsSeen: string[] } | null {
  if (!form.commitmentsAccepted || sameCommitments(form.commitmentsSeen, current)) return null;
  return { commitmentsAccepted: false, commitmentsSeen: [] };
}

/** The list the server must compare with: the ticked one, or the one on screen when nothing is ticked */
export function commitmentsToSend(
  form: { commitmentsAccepted: boolean; commitmentsSeen: string[] }, current: string[],
): string[] {
  return form.commitmentsAccepted ? form.commitmentsSeen : current;
}
