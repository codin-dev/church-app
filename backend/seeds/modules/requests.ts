import type { SeedModule, SeedContext } from '../context';
import { addDays, addYears, iso } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';
import { fakeEmail, fakePerson, fakePhone } from '../names';

type Status = 'pending' | 'approved' | 'rejected';

const TOWNS = ['Satu Nou', 'Valea Albă', 'Dealu Mare'];
const STREETS = ['Str. Florilor', 'Str. Păcii', 'Str. Speranței', 'Str. Livezilor', 'Str. Școlii'];
const REJECTIONS = ['Datele din cerere nu au putut fi confirmate.', 'Solicitantul nu a răspuns la apelul secretariatului.', 'Cererea a fost trimisă de două ori.'];

/** Membership requests: 3 pending, 2 approved (linked to existing records), 2 rejected. */
async function registrations({ client, rng, today, ids }: SeedContext): Promise<number> {
  const secretary = ids.users[ACCOUNT_INDEX.secretar];
  const { rows: recent } = await client.query(
    `SELECT * FROM members WHERE member_status = 'active' AND is_registered_member = true AND email IS NOT NULL ORDER BY member_since DESC NULLS LAST, id LIMIT 6`
  );
  const plan: { status: Status; ago: number }[] = [
    { status: 'pending', ago: 1 }, { status: 'pending', ago: 4 }, { status: 'pending', ago: 9 },
    { status: 'approved', ago: 40 }, { status: 'approved', ago: 75 }, { status: 'rejected', ago: 55 }, { status: 'rejected', ago: 120 },
  ];
  for (const [i, p] of plan.entries()) {
    const existing = p.status === 'approved' ? recent[i - 3] : null;
    const gender = rng.chance(0.5) ? 'male' : 'female';
    const person = existing ? { firstName: existing.first_name, lastName: existing.last_name } : fakePerson(rng, gender);
    const submitted = addDays(today, -p.ago);
    await client.query(
      `INSERT INTO registration_requests (member_id, status, first_name, last_name, birth_date, gender, email, phone_number, marital_status,
         baptism_date, baptism_church, baptised_by, address_city, address_street, address_street_no, submitted_at, reviewed_at, reviewed_by, rejection_reason, notes,
         address_block_no, address_appartment_no, children, commitments_accepted_at, consent_accepted_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$16,$16)`,
      [existing?.id ?? null, p.status, person.firstName, person.lastName,
        existing ? existing.birth_date : iso(addYears(today, -rng.int(18, 55))), existing ? existing.gender : (gender === 'male' ? 'M' : 'F'),
        existing ? existing.email : fakeEmail(person.firstName, person.lastName, 800 + i), existing ? existing.phone_number : fakePhone(rng),
        rng.pick(['S', 'M']), existing ? existing.baptism_date : iso(addYears(today, -rng.int(1, 10))),
        'Biserica Exemplu', 'Pastor Fictiv', rng.pick(TOWNS), rng.pick(STREETS), String(rng.int(1, 60)),
        submitted, p.status === 'pending' ? null : addDays(submitted, rng.int(2, 6)), p.status === 'pending' ? null : secretary,
        p.status === 'rejected' ? REJECTIONS[i % REJECTIONS.length] : null,
        p.status === 'pending' && i === 0 ? 'Doresc să mă înscriu după botezul din vară.' : null,
        i % 2 ? `B${rng.int(1, 20)}` : null, i % 2 ? String(rng.int(1, 40)) : null,
        JSON.stringify(i === 1 ? [{ first_name: 'Ana', last_name: person.lastName, birth_date: iso(addYears(today, -7)), gender: 'F' }] : [])]
    );
  }
  return plan.length;
}

/** Baptism requests: 2 pending, 2 approved (with a future date), one completed, one rejected. */
async function baptisms({ client, rng, today }: SeedContext): Promise<number> {
  const plan: { status: 'pending' | 'approved' | 'rejected' | 'completed'; ago: number; baptismIn?: number }[] = [
    { status: 'pending', ago: 2 }, { status: 'pending', ago: 8 },
    { status: 'approved', ago: 20, baptismIn: 21 }, { status: 'approved', ago: 14, baptismIn: 35 },
    { status: 'completed', ago: 90, baptismIn: -60 }, { status: 'rejected', ago: 50 },
  ];
  for (const [i, p] of plan.entries()) {
    const person = fakePerson(rng, rng.chance(0.5) ? 'male' : 'female');
    const created = addDays(today, -p.ago);
    const reviewed = p.status === 'pending' ? null : addDays(created, rng.int(2, 5));
    await client.query(
      `INSERT INTO baptism_requests (first_name, last_name, birth_date, birth_place, birth_county, residence_city, residence_address, phone, email,
         baptism_date, notes, status, rejection_reason, approved_at, completed_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,'Județ Fictiv',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15)`,
      [person.firstName, person.lastName, iso(addYears(today, -rng.int(14, 40))), rng.pick(TOWNS), rng.pick(TOWNS),
        `${rng.pick(STREETS)} ${rng.int(1, 60)}`, fakePhone(rng), fakeEmail(person.firstName, person.lastName, 700 + i),
        p.baptismIn !== undefined ? iso(addDays(today, p.baptismIn)) : null,
        p.status === 'pending' ? 'Am urmat cursul de pregătire pentru botez.' : null,
        p.status, p.status === 'rejected' ? 'Pregătirea pentru botez nu a fost finalizată.' : null,
        p.status === 'approved' || p.status === 'completed' ? reviewed : null,
        p.status === 'completed' ? addDays(today, -60) : null, created]
    );
  }
  return plan.length;
}

/** Certificate requests (from members and public), without the `issued` status (that one needs a PDF generated on disk). */
async function certificates({ client, rng, today, ids }: SeedContext): Promise<number> {
  const secretary = ids.users[ACCOUNT_INDEX.secretar];
  const memberUser = ids.users[ACCOUNT_INDEX.membru];
  const { rows: members } = await client.query(
    `SELECT * FROM members WHERE member_status = 'active' AND is_registered_member = true ORDER BY id`
  );
  const plan: { type: string; status: Status; ago: number; source: 'member' | 'public'; own?: boolean }[] = [
    { type: 'membership', status: 'pending', ago: 1, source: 'member', own: true },
    { type: 'membership', status: 'pending', ago: 3, source: 'member' },
    { type: 'sunday_school', status: 'pending', ago: 5, source: 'public' },
    { type: 'membership', status: 'approved', ago: 12, source: 'member' },
    { type: 'sunday_school_initial', status: 'approved', ago: 25, source: 'member' },
    { type: 'membership', status: 'approved', ago: 40, source: 'public' },
    { type: 'transfer', status: 'rejected', ago: 33, source: 'member' },
    { type: 'membership', status: 'rejected', ago: 70, source: 'public' },
  ];
  for (const p of plan) {
    const own = p.own === true;
    const m = own ? members.find(x => x.id === ids.testAccountMembers[ACCOUNT_INDEX.membru]) : rng.pick(members);
    const requested = addDays(today, -p.ago);
    const decided = p.status === 'pending' ? null : addDays(requested, rng.int(1, 5));
    const isPublic = p.source === 'public';
    const contact = isPublic ? m.email : null;
    await client.query(
      `INSERT INTO certificate_requests (member_id, certificate_type, status, requested_at, requested_by, approved_at, approved_by, notes,
         member_full_name, member_email, member_phone_number, member_birth_date, member_gender, member_address_city, member_address_street,
         member_address_street_no, member_baptism_date, member_baptism_church, member_baptised_by, member_since, member_method,
         rejection_reason, request_source, applicant_contact, applicant_contact_method, privacy_notice_accepted_at, applicant_verified_at, applicant_verified_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)`,
      [m.id, p.type, p.status, requested, isPublic ? null : (own ? memberUser : null), p.status === 'approved' ? decided : null,
        p.status === 'approved' ? secretary : null, p.status === 'pending' && !isPublic ? 'Pentru dosarul de la serviciu.' : null,
        m.full_name, m.email, m.phone_number, m.birth_date, m.gender, m.address_city, m.address_street, m.address_street_no,
        m.baptism_date, m.baptism_church, m.baptised_by, m.member_since, m.member_method,
        p.status === 'rejected' ? 'Datele solicitantului nu corespund cu fișa din registru.' : null,
        p.source, contact, contact ? 'email' : null, isPublic ? requested : null, isPublic && p.status !== 'rejected' ? addDays(requested, 0) : null,
        isPublic && p.status !== 'rejected' ? secretary : null]
    );
  }
  return plan.length;
}

/** Requests in different states: membership, baptism and certificate. */
export const requestsModule: SeedModule = {
  name: 'requests',
  async run(ctx) {
    const r = await registrations(ctx);
    const b = await baptisms(ctx);
    const c = await certificates(ctx);
    ctx.log(`requests: ${r} cereri de înscriere, ${b} de botez, ${c} de adeverință`);
  },
};
