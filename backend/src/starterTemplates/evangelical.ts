import { certificateTemplates, letterTypes, requestTemplates } from './texts';
import type { StarterTemplate, Wording } from './types';

const m = (male: boolean, man: string, woman: string) => (male ? man : woman);

// Brother and sister, but no statute and no denomination named
const wording: Wording = {
  person: male => m(male, 'fratele', 'sora'),
  greeting: male => m(male, 'Dragă frate', 'Dragă soră'),
  standing: (male, church) =>
    `Menționăm că, pe toată perioada cât a fost ${m(male, 'membru', 'membră')} în ${church}, ${m(male, 'fratele a beneficiat', 'sora a beneficiat')} de toate drepturile de membru.`,
  participation: male => m(male,
    'Este membru activ înregistrat al comunității noastre, participând regulat la activitățile spirituale și la slujbe.',
    'Este membră activă înregistrată a comunității noastre, participând regulat la activitățile spirituale și la slujbe.'),
  childrenProgramme: 'Școala Duminicală',
  rulesClause: 'Cunoscând regulile bisericii, îmi asum responsabilitatea acestei cereri.',
  letterRules: 'Potrivit rânduielilor bisericii, calitatea de membru presupune participarea la viața bisericii.',
  letterOpening: 'Vă scriem cu dragoste frățească, pentru că de o bună bucată de vreme nu ați mai participat la slujbele și la viața bisericii noastre. Ne-ați lipsit și vă purtăm în rugăciune.',
  letterContact: 'cu pastorul bisericii',
  letterReturn: 'să reveniți în părtășia bisericii',
  letterClosing: 'Vă așteptăm cu drag.',
  baptism: () => 'A fost botezat în apă în data de',
};

export const evangelical: StarterTemplate = {
  key: 'evangelical',
  terms: { leader: 'Pastor', leaderPlural: 'Pastori' },
  servantTypes: [
    { name: 'Pastor', sortOrder: 1, leadsChurch: true, signsDocuments: true, requiresMale: false },
    { name: 'Prezbiter', sortOrder: 2, leadsChurch: false, signsDocuments: false, requiresMale: false },
    { name: 'Diacon', sortOrder: 3, leadsChurch: false, signsDocuments: false, requiresMale: false },
  ],
  commitments: [
    'Mărturisirea de credință a bisericii',
    'Regulile de organizare ale bisericii',
    'Rânduiala și îndatoririle membrilor bisericii',
  ],
  certificateTemplates: certificateTemplates(wording),
  requestTemplates: requestTemplates(wording),
  letterTypes: letterTypes(wording),
};
