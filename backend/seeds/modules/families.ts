import type { SeedModule } from '../context';
import { fromDayNumber, iso } from '../dates';
import { KINDS } from '../population';

const SPOUSE = 'spouse';

/**
 * Creates the families and their relationships (spouse/spouse both ways, parent -> child and child -> parent),
 * exactly like `FamilyService.createFamilyWithRelationships`. Result: `ctx.ids.families`.
 */
export const familiesModule: SeedModule = {
  name: 'families',
  async run({ client, ids, log }) {
    const memberIds = ids.members;
    const groups = new Map<number, { adults: number[]; kids: number[] }>();
    memberIds.forEach((id, i) => {
      const fam = ids.memberFamilyIdx[i];
      if (fam < 0) return;
      const group = groups.get(fam) ?? { adults: [], kids: [] };
      (KINDS[ids.memberKind[i]] === 'child' ? group.kids : group.adults).push(id);
      groups.set(fam, group);
    });

    const lastNames = new Map<number, { last_name: string; spouse_name: string | null; marital_status: string }>();
    const { rows: heads } = await client.query(
      'SELECT id, last_name, spouse_name, marital_status FROM members WHERE id = ANY($1)',
      [memberIds]
    );
    for (const h of heads) lastNames.set(h.id, h);

    const familyIds: number[] = [];
    let relationships = 0;
    const rel = async (familyId: number, memberId: number, type: string, related: number | null, nonMember?: string | null, alive = true) => {
      await client.query(
        `INSERT INTO family_relationships (family_id, member_id, relationship_type, related_member_id,
           non_member_spouse_name, non_member_spouse_is_alive)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [familyId, memberId, type, related, nonMember ?? null, alive]
      );
      relationships++;
    };

    for (const fam of [...groups.keys()].sort((a, b) => a - b)) {
      const { adults, kids } = groups.get(fam)!;
      const head = adults[0];
      const marriageDay = ids.familyMarriageDay[fam];
      const { rows } = await client.query(
        `INSERT INTO families (family_name, head_of_household_id, marriage_date) VALUES ($1, $2, $3) RETURNING id`,
        [`Familia ${lastNames.get(head)!.last_name}`, head, marriageDay ? iso(fromDayNumber(marriageDay)) : null]
      );
      const familyId = rows[0].id;
      familyIds[fam] = familyId;

      if (adults.length === 2) {
        await rel(familyId, adults[0], SPOUSE, adults[1]);
        await rel(familyId, adults[1], SPOUSE, adults[0]);
      } else {
        const lone = lastNames.get(head)!;
        // A spouse who is not a member (mixed marriage or widowhood); divorced people have no spouse row.
        if (lone.spouse_name) await rel(familyId, head, SPOUSE, null, lone.spouse_name, lone.marital_status !== 'W');
      }
      for (const child of kids) {
        for (const parent of adults) {
          await rel(familyId, parent, 'child', child);
          await rel(familyId, child, 'parent', parent);
        }
      }
    }
    ids.families = familyIds;
    log(`families: ${familyIds.length} familii, ${relationships} relații`);
  },
};
