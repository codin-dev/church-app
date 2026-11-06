/** The starter templates a church can begin from. `empty` leaves everything blank and neutral. */
export type StarterTemplateKey = 'pentecostal' | 'evangelical' | 'empty';

export const STARTER_TEMPLATE_KEYS: readonly StarterTemplateKey[] = ['pentecostal', 'evangelical', 'empty'];

export interface ServantTypeSeed {
  name: string;
  sortOrder: number;
  leadsChurch: boolean;
  signsDocuments: boolean;
  requiresMale: boolean;
}

export interface CertificateTemplateSeed {
  certificateType: string;
  title: string;
  bodyMale: string;
  bodyFemale: string;
  signPastor: boolean;
  signSecretary: boolean;
}

export interface RequestTemplateSeed {
  certificateType: string;
  bodyMale: string;
  bodyFemale: string;
}

export interface LetterTypeSeed {
  name: string;
  title: string;
  bodyMale: string;
  bodyFemale: string;
  bodyNeutral: string | null;
  signPastor: boolean;
  signSecretary: boolean;
  showStamp: boolean;
}

export interface StarterTemplate {
  key: StarterTemplateKey;
  /** What the church calls its leader; null keeps whatever is set (the product default is Pastor / Pastori) */
  terms: { leader: string; leaderPlural: string } | null;
  servantTypes: ServantTypeSeed[];
  /** What a new member commits to respect in the registration form */
  commitments: string[];
  certificateTemplates: CertificateTemplateSeed[];
  requestTemplates: RequestTemplateSeed[];
  letterTypes: LetterTypeSeed[];
}

/** The words that differ between templates in the certificate, request and letter texts */
export interface Wording {
  /** "fratele" / "sora" or "domnul" / "doamna": how a certificate names the person */
  person(male: boolean): string;
  /** "Dragă frate" / "Stimate domn": how a letter greets */
  greeting(male: boolean): string;
  /** The sentence of a transfer certificate about the person's standing; `church` is the field markup */
  standing(male: boolean, church: string): string;
  /** The sentence of a membership certificate about taking part in the church's life */
  participation(male: boolean): string;
  /** What the children's religion certificates call the church programme the child attends */
  childrenProgramme: string;
  /** The request's reference to the rules the applicant is bound by (the "Cunoscând ..." sentence) */
  rulesClause: string;
  /** The letter's paragraph that names the rules for membership */
  letterRules: string;
  /** The opening sentence of the letter */
  letterOpening: string;
  /** Who a member may talk to, definite form: "pastorul bisericii" */
  letterContact: string;
  /** The letter's option for coming back */
  letterReturn: string;
  /** The letter's closing line */
  letterClosing: string;
  /** The start of the baptism line of a certificate: "A fost botezat în apă în data de" */
  baptism(male: boolean): string;
}
