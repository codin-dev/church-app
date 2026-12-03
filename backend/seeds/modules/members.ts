import type { SeedModule } from '../context';
import { iso, toDayNumber } from '../dates';
import { buildPopulation, KINDS } from '../population';

/**
 * Inserts ~150 fictitious members (active and former). For the following modules it publishes in `ctx.ids`:
 * - `members`: the ids, in plan order (families, then single people, then former members);
 * - `memberFamilyIdx`: the family's index in `ids.families` (or -1);
 * - `memberKind`: the index in `KINDS` (husband, wife, child, single, single parent, former);
 * - `familyMarriageDay`: the marriage date of each family (number of days since the epoch, 0 = unknown).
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
      // A former member's departure is also the last entry of their status history
      if (m.status !== 'active') {
        await client.query(
          `INSERT INTO member_status_history (member_id, status, effective_date, reason, transfer_to_church)
           VALUES ($1, $2, $3, $4, $5)`,
          [rows[0].id, m.status, iso(m.leftDate ?? today), m.reason, m.transferTo]
        );
      }
    }
    ctx.ids.members = ids;
    ctx.ids.memberFamilyIdx = members.map(m => m.familyIdx);
    ctx.ids.memberKind = members.map(m => KINDS.indexOf(m.kind));
    // The families are created by the `families` module; the marriage date passes through ids as a number of days (0 = unknown).
    ctx.ids.familyMarriageDay = families.map(f => (f.marriageDate ? toDayNumber(f.marriageDate) : 0));

    const baptised = members.filter(m => m.baptismDate && m.status === 'active').length;
    const active = members.filter(m => m.status === 'active').length;
    log(`members: ${members.length} (${active} activi, ${members.length - active} foști), ${baptised} botezați`);
  },
};
