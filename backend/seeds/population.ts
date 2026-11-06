import { Rng } from './rng';
import { addDays, addYears, ageOn, minDate } from './dates';
import { fakeEmail, fakePerson, fakePhone, Gender } from './names';

/** The church's fictitious population: built purely from `Rng`, then `modules/members.ts` inserts it. */

export type Kind = 'husband' | 'wife' | 'child' | 'single' | 'parent' | 'former';
/** A member's code in `ctx.ids.memberKind` is the index in this list. */
export const KINDS: Kind[] = ['husband', 'wife', 'child', 'single', 'parent', 'former'];
export type MemberStatus = 'active' | 'transfer' | 'excluded' | 'deceased' | 'manual';

export const HOME_CHURCH = 'Biserica Exemplu';
const OTHER_CHURCHES = ['Biserica Penticostală Speranța', 'Biserica Penticostală Eben-Ezer', 'Biserica Penticostală Sion'];
const STREETS = ['Str. Florilor', 'Str. Libertății', 'Str. Păcii', 'Str. Speranței', 'Str. Livezilor',
  'Aleea Teilor', 'Str. Școlii', 'Str. Fântânii', 'Str. Viilor', 'Bd. Unirii'];
const TOWNS = ['Satu Nou', 'Valea Albă', 'Dealu Mare'];
const OTHER_RELIGIONS = ['Ortodoxă', 'Romano-Catolică', 'Greco-Catolică'];

export const TOTAL_MEMBERS = 150;
export const FAMILY_COUNT = 45;
const FORMER_COUNT = 10;
const MIN_SINGLES = 12;

export interface Address {
  city: string; street: string; streetNo: string;
  block: string | null; stairway: string | null; floor: number | null; apartment: number | null;
}

export interface PlannedMember {
  kind: Kind;
  familyIdx: number;
  firstName: string;
  lastName: string;
  gender: 'M' | 'F';
  birthDate: Date;
  marital: 'S' | 'M' | 'W' | 'D';
  spouseName: string | null;
  spouseReligion: string | null;
  baptismDate: Date | null;
  baptisedBy: string | null;
  baptismChurch: string | null;
  memberSince: Date | null;
  method: 'B' | 'T' | null;
  phone: string | null;
  email: string | null;
  address: Address;
  notes: string | null;
  status: MemberStatus;
  leftDate: Date | null;
  reason: string | null;
  transferTo: string | null;
}

export interface PlannedFamily { name: string; marriageDate: Date | null }
export interface Population { members: PlannedMember[]; families: PlannedFamily[] }

interface Draft {
  kind: Kind; firstName: string; lastName: string; gender: 'M' | 'F'; birthDate: Date;
  marital: 'S' | 'M' | 'W' | 'D'; spouseName?: string; spouseReligion?: string;
}
interface FamilyDraft { marriage: Date | null; adults: Draft[]; kids: Draft[] }

const g = (gender: Gender): 'M' | 'F' => (gender === 'male' ? 'M' : 'F');
const birthFor = (rng: Rng, today: Date, age: number): Date => addDays(addYears(today, -age), -rng.int(0, 364));
const randomGender = (rng: Rng): Gender => (rng.chance(0.5) ? 'male' : 'female');

function husbandAge(rng: Rng): number {
  const r = rng.next();
  if (r < 0.3) return rng.int(24, 35);
  if (r < 0.65) return rng.int(36, 50);
  if (r < 0.9) return rng.int(51, 65);
  return rng.int(66, 85);
}

function makeKids(rng: Rng, today: Date, marriage: Date, lastName: string, count: number): Draft[] {
  const kids: Draft[] = [];
  let born = addDays(marriage, rng.int(300, 1000));
  for (let i = 0; i < count; i++) {
    if (born.getTime() >= addDays(today, -7).getTime() || ageOn(born, today) > 35) break;
    const gender = randomGender(rng);
    kids.push({ kind: 'child', firstName: fakePerson(rng, gender).firstName, lastName, gender: g(gender), birthDate: born, marital: 'S' });
    born = addDays(born, rng.int(500, 1300));
  }
  return kids;
}

function buildCouple(rng: Rng, today: Date, mixed: boolean): FamilyDraft {
  const hAge = husbandAge(rng);
  const wAge = Math.max(21, hAge - rng.int(0, 6));
  const husband = fakePerson(rng, 'male');
  const wife = fakePerson(rng, 'female');
  const years = rng.int(1, Math.min(58, Math.max(1, Math.min(hAge, wAge) - 21)));
  const marriage = addDays(addYears(today, -years), -rng.int(0, 364));
  const spouseFull = `${wife.firstName} ${husband.lastName}`;
  const adults: Draft[] = [{
    kind: 'husband', firstName: husband.firstName, lastName: husband.lastName, gender: 'M',
    birthDate: birthFor(rng, today, hAge), marital: 'M', spouseName: spouseFull,
    spouseReligion: mixed ? rng.pick(OTHER_RELIGIONS) : undefined,
  }];
  if (!mixed) {
    adults.push({
      kind: 'wife', firstName: wife.firstName, lastName: husband.lastName, gender: 'F',
      birthDate: birthFor(rng, today, wAge), marital: 'M', spouseName: `${husband.firstName} ${husband.lastName}`,
    });
  }
  const kids = makeKids(rng, today, marriage, husband.lastName, rng.pick([0, 0, 0, 1, 1, 1, 2, 2, 2, 3]));
  return { marriage, adults, kids };
}

function buildSingleParent(rng: Rng, today: Date, index: number): FamilyDraft {
  const gender: Gender = index < 4 ? 'female' : 'male';
  const widowed = index % 3 !== 2;
  const age = rng.int(36, 72);
  const p = fakePerson(rng, gender);
  const late = fakePerson(rng, gender === 'female' ? 'male' : 'female');
  const parent: Draft = {
    kind: 'parent', firstName: p.firstName, lastName: p.lastName, gender: g(gender),
    birthDate: birthFor(rng, today, age), marital: widowed ? 'W' : 'D',
    spouseName: widowed ? `${late.firstName} ${p.lastName}` : undefined,
  };
  const kids: Draft[] = [];
  const kidCount = rng.int(1, 2);
  for (let i = 0; i < kidCount; i++) {
    const cg = randomGender(rng);
    kids.push({
      kind: 'child', firstName: fakePerson(rng, cg).firstName, lastName: p.lastName, gender: g(cg),
      birthDate: birthFor(rng, today, Math.max(0, age - rng.int(22, 36))), marital: 'S',
    });
  }
  return { marriage: null, adults: [parent], kids };
}

function buildSingle(rng: Rng, today: Date): Draft {
  const r = rng.next();
  const gender: Gender = r < 0.45 ? randomGender(rng) : rng.chance(0.75) ? 'female' : 'male';
  const p = fakePerson(rng, gender);
  const [age, marital] = r < 0.45 ? [rng.int(18, 34), 'S' as const]
    : r < 0.8 ? [rng.int(66, 90), 'W' as const]
    : [rng.int(35, 55), rng.pick(['S', 'S', 'D'] as const)];
  return { kind: 'single', firstName: p.firstName, lastName: p.lastName, gender: g(gender), birthDate: birthFor(rng, today, age), marital };
}

const FORMER_STATUSES: MemberStatus[] = ['transfer', 'transfer', 'transfer', 'transfer', 'transfer',
  'deceased', 'deceased', 'manual', 'manual', 'excluded'];

interface Finalizer {
  rng: Rng; today: Date; pastors: string[]; emailSeq: number;
}

function randomAddress(rng: Rng): Address {
  const city = rng.chance(0.8) ? 'Oraș Fictiv' : rng.pick(TOWNS);
  const base = { city, street: rng.pick(STREETS), streetNo: String(rng.int(1, 120)) };
  if (city === 'Oraș Fictiv' && rng.chance(0.3)) {
    return { ...base, block: `A${rng.int(1, 30)}`, stairway: rng.pick(['1', '2', 'B']), floor: rng.int(0, 8), apartment: rng.int(1, 60) };
  }
  return { ...base, block: null, stairway: null, floor: null, apartment: null };
}

function finalize(f: Finalizer, d: Draft, familyIdx: number, address: Address, former?: MemberStatus): PlannedMember {
  const { rng, today } = f;
  const age = ageOn(d.birthDate, today);
  const baptised = former !== undefined || rng.chance(age < 14 ? 0 : age < 18 ? 0.35 : 0.9);
  let baptismDate: Date | null = null;
  let memberSince: Date | null = null;
  let method: 'B' | 'T' | null = null;
  let baptismChurch: string | null = null;
  if (baptised) {
    const latest = addDays(today, -45);
    baptismDate = minDate(addDays(addYears(d.birthDate, rng.int(14, Math.max(14, Math.min(age, 40)))), rng.int(0, 364)), latest);
    method = rng.chance(0.85) ? 'B' : 'T';
    baptismChurch = method === 'B' ? HOME_CHURCH : rng.pick(OTHER_CHURCHES);
    memberSince = method === 'B'
      ? minDate(addDays(baptismDate, rng.int(0, 30)), addDays(today, -30))
      : minDate(addDays(baptismDate, rng.int(200, 4000)), addDays(today, -30));
  }
  const adult = age >= 14;
  const hasEmail = age >= 18 && rng.chance(0.85);
  f.emailSeq += hasEmail ? 1 : 0;
  const status: MemberStatus = former ?? 'active';
  const leftDate = former ? addDays(today, -rng.int(60, 1200)) : null;
  return {
    kind: d.kind, familyIdx, firstName: d.firstName, lastName: d.lastName, gender: d.gender,
    birthDate: d.birthDate, marital: d.marital, spouseName: d.spouseName ?? null, spouseReligion: d.spouseReligion ?? null,
    baptismDate, baptisedBy: baptised ? rng.pick(f.pastors) : null, baptismChurch, memberSince, method,
    phone: adult ? fakePhone(rng) : null,
    email: hasEmail ? fakeEmail(d.firstName, d.lastName, f.emailSeq) : null,
    address, notes: rng.chance(0.05) ? 'Preferă să fie contactat seara.' : null,
    status, leftDate,
    reason: former === 'transfer' ? 'Mutat în altă localitate'
      : former === 'deceased' ? 'Decedat' : former === 'manual' ? 'Retras la cerere'
      : former === 'excluded' ? 'Disciplinar, conform hotărârii adunării' : null,
    transferTo: former === 'transfer' ? rng.pick(OTHER_CHURCHES) : null,
  };
}

export function buildPopulation(rng: Rng, today: Date): Population {
  const drafts: FamilyDraft[] = [];
  for (let i = 0; i < 36; i++) drafts.push(buildCouple(rng, today, false));
  for (let i = 0; i < 3; i++) drafts.push(buildCouple(rng, today, true));
  for (let i = 0; i < 6; i++) drafts.push(buildSingleParent(rng, today, i));

  // Cut children (deterministically) so there is room left for single people and former members.
  const cap = TOTAL_MEMBERS - FORMER_COUNT - MIN_SINGLES;
  const size = () => drafts.reduce((n, f) => n + f.adults.length + f.kids.length, 0);
  while (size() > cap) {
    const withKids = drafts.filter(f => f.kids.length > 0);
    rng.pick(withKids).kids.pop();
  }
  const singlesCount = TOTAL_MEMBERS - FORMER_COUNT - size();

  const pastors = [fakePerson(rng, 'male'), fakePerson(rng, 'male'), fakePerson(rng, 'male')].map(p => `Pr. ${p.fullName}`);
  const f: Finalizer = { rng, today, pastors, emailSeq: 0 };
  const members: PlannedMember[] = [];
  const families: PlannedFamily[] = [];
  drafts.forEach((fd, idx) => {
    families.push({ name: `Familia ${fd.adults[0].lastName}`, marriageDate: fd.marriage });
    const address = randomAddress(rng);
    for (const d of [...fd.adults, ...fd.kids]) members.push(finalize(f, d, idx, address));
  });
  for (let i = 0; i < singlesCount; i++) members.push(finalize(f, buildSingle(rng, today), -1, randomAddress(rng)));
  for (let i = 0; i < FORMER_COUNT; i++) {
    const status = FORMER_STATUSES[i];
    const gender = randomGender(rng);
    const p = fakePerson(rng, gender);
    const age = status === 'deceased' ? rng.int(74, 92) : rng.int(22, 60);
    const draft: Draft = { kind: 'former', firstName: p.firstName, lastName: p.lastName, gender: g(gender), birthDate: birthFor(rng, today, age), marital: 'S' };
    members.push(finalize(f, draft, -1, randomAddress(rng), status));
  }
  return { members, families };
}
