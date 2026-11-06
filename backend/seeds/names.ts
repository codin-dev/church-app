import { Rng } from './rng';

/** Fictitious names only. Correct diacritics (ș, ț with comma), never cedilla. */
export const MALE_FIRST: string[] = [
  'Andrei', 'Adrian', 'Alexandru', 'Aurel', 'Bogdan', 'Cătălin', 'Cezar', 'Constantin',
  'Cristian', 'Dan', 'Daniel', 'David', 'Dorin', 'Dumitru', 'Emanuel', 'Florin',
  'Gabriel', 'George', 'Ioan', 'Iosif', 'Ionuț', 'Iulian', 'Lucian', 'Marian',
  'Marius', 'Mihai', 'Nicolae', 'Octavian', 'Paul', 'Petru', 'Radu', 'Răzvan',
  'Samuel', 'Sebastian', 'Silviu', 'Ștefan', 'Teodor', 'Tudor', 'Valentin', 'Vasile',
  'Viorel', 'Vlad', 'Eugen', 'Liviu', 'Ovidiu',
];

export const FEMALE_FIRST: string[] = [
  'Adriana', 'Alina', 'Ana', 'Andreea', 'Anca', 'Antonia', 'Bianca', 'Camelia',
  'Carmen', 'Claudia', 'Cristina', 'Daniela', 'Delia', 'Diana', 'Elena', 'Eugenia',
  'Esther', 'Florentina', 'Georgiana', 'Gabriela', 'Ioana', 'Irina', 'Iulia', 'Lavinia',
  'Laura', 'Lidia', 'Liliana', 'Loredana', 'Magdalena', 'Maria', 'Mădălina', 'Mihaela',
  'Monica', 'Nicoleta', 'Oana', 'Paula', 'Rebeca', 'Ruxandra', 'Sara', 'Simona',
  'Ștefania', 'Tamara', 'Teodora', 'Valentina', 'Veronica',
];

export const SURNAMES: string[] = [
  'Avram', 'Barbu', 'Bălan', 'Bucur', 'Chiriac', 'Ciobanu', 'Constantinescu', 'Cristea',
  'Dascălu', 'Diaconu', 'Dobre', 'Dragomir', 'Dumitrescu', 'Enache', 'Filip', 'Florea',
  'Gheorghe', 'Grigore', 'Ilie', 'Ionescu', 'Lazăr', 'Lungu', 'Manole', 'Marinescu',
  'Mateescu', 'Mocanu', 'Munteanu', 'Neagu', 'Nistor', 'Oprea', 'Pădurar', 'Popa',
  'Popescu', 'Radu', 'Roșu', 'Rusu', 'Sandu', 'Șerban', 'Stan', 'Stoica',
  'Șoimaru', 'Țăranu', 'Tănase', 'Toma', 'Țuțuianu', 'Ungureanu', 'Vasilescu', 'Zamfir',
];

export type Gender = 'male' | 'female';

export interface FakePerson {
  firstName: string;
  lastName: string;
  fullName: string;
}

export function fakePerson(rng: Rng, gender: Gender): FakePerson {
  const firstName = rng.pick(gender === 'male' ? MALE_FIRST : FEMALE_FIRST);
  const lastName = rng.pick(SURNAMES);
  return { firstName, lastName, fullName: `${firstName} ${lastName}` };
}

/** Fictitious phone in the format `07xx xxx xxx`. */
export function fakePhone(rng: Rng): string {
  const pad = (n: number, len: number) => String(n).padStart(len, '0');
  return `07${pad(rng.int(0, 99), 2)} ${pad(rng.int(0, 999), 3)} ${pad(rng.int(0, 999), 3)}`;
}

function ascii(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** `firstname.lastname<n>@local.test`, without diacritics. The .test domain never receives real email. */
export function fakeEmail(firstName: string, lastName: string, n: number): string {
  return `${ascii(firstName)}.${ascii(lastName)}${n}@local.test`;
}
