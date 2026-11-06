import { certificateTemplates, letterTypes, requestTemplates } from './texts';
import type { StarterTemplate, Wording } from './types';

const m = (male: boolean, man: string, woman: string) => (male ? man : woman);

// Neutral: Stimate domn / Stimată doamnă, no commitments, no servant types. This is what a fresh install carries.
const wording: Wording = {
  person: male => m(male, 'domnul', 'doamna'),
  greeting: male => m(male, 'Stimate domn', 'Stimată doamnă'),
  standing: (male, church) =>
    `Menționăm că, pe toată perioada cât a fost ${m(male, 'membru', 'membră')} în ${church}, ${m(male, 'domnul a beneficiat', 'doamna a beneficiat')} de toate drepturile de membru.`,
  participation: male => m(male,
    'Este membru activ înregistrat al comunității noastre, participând regulat la activitățile acesteia.',
    'Este membră activă înregistrată a comunității noastre, participând regulat la activitățile acesteia.'),
  childrenProgramme: 'programul pentru copii al bisericii',
  rulesClause: 'Cunoscând regulile bisericii, îmi asum responsabilitatea acestei cereri.',
  letterRules: 'Potrivit regulilor comunității noastre, calitatea de membru presupune participarea la viața acesteia.',
  letterOpening: 'Vă scriem pentru că de o bună bucată de vreme nu ați mai participat la activitățile și la viața comunității noastre. Ne-ați lipsit.',
  letterContact: 'cu un reprezentant al conducerii bisericii',
  letterReturn: 'să reveniți în comunitate',
  letterClosing: 'Vă așteptăm.',
  baptism: () => 'A fost botezat în data de',
};

export const empty: StarterTemplate = {
  key: 'empty',
  terms: null,
  servantTypes: [],
  commitments: [],
  certificateTemplates: certificateTemplates(wording),
  requestTemplates: requestTemplates(wording),
  letterTypes: letterTypes(wording),
};
