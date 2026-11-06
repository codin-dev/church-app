import type { SeedModule } from '../context';
import { iso, toDayNumber } from '../dates';
import { buildPopulation, KINDS } from '../population';

/**
 * Inserează ~150 de membri fictivi (activi și foști). Pentru modulele următoare publică în `ctx.ids`:
 * - `members`: id-urile, în ordinea planului (familii, apoi persoane singure, apoi foști membri);
 * - `memberFamilyIdx`: indexul familiei din `ids.families` (sau -1);
 * - `memberKind`: indexul în `KINDS` (soț, soție, copil, singur, părinte singur, fost);
 * - `familyMarriageDay`: data căsătoriei fiecărei familii (nr. de zile de la epocă, 0 = necunoscută).
 */
export const membersModule: SeedModule = {
  name: 'members',
  async run(ctx) {
    const { client, rng, today, log } = ctx;
    const { members, families } = buildPopulation(rng, today);

    const ids: number[] = [];
    for (const m of members) {
      const a = m.address;
      const { rows } = await client.query(
        `INSERT INTO members (
           first_name, last_name, full_name, birth_date, gender, marital_status,
           spouse_name, spouse_religion, email, phone_number,
           baptised_by, baptism_church, baptism_date, member_since, member_method,
           address_city, address_street, address_street_no, address_block_no,
           address_stairway, address_floor, address_appartment_no, notes,
           is_registered_member, member_status, left_date, reason_for_leaving, transfer_to_church
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)
         RETURNING id`,
        [
          m.firstName, m.lastName, `${m.firstName} ${m.lastName}`, iso(m.birthDate), m.gender, m.marital,
          m.spouseName, m.spouseReligion, m.email, m.phone,
          m.baptisedBy, m.baptismChurch, m.baptismDate ? iso(m.baptismDate) : null,
          m.memberSince ? iso(m.memberSince) : null, m.method,
          a.city, a.street, a.streetNo, a.block, a.stairway, a.floor, a.apartment, m.notes,
          m.baptismDate !== null, m.status, m.leftDate ? iso(m.leftDate) : null, m.reason, m.transferTo,
        ]
      );
      ids.push(rows[0].id);
    }
    ctx.ids.members = ids;
    ctx.ids.memberFamilyIdx = members.map(m => m.familyIdx);
    ctx.ids.memberKind = members.map(m => KINDS.indexOf(m.kind));
    // Familiile le creează modulul `families`; data căsătoriei trece prin ids ca nr. de zile (0 = necunoscută).
    ctx.ids.familyMarriageDay = families.map(f => (f.marriageDate ? toDayNumber(f.marriageDate) : 0));

    const baptised = members.filter(m => m.baptismDate && m.status === 'active').length;
    const active = members.filter(m => m.status === 'active').length;
    log(`members: ${members.length} (${active} activi, ${members.length - active} foști), ${baptised} botezați`);
  },
};
