import type { SeedModule } from '../context';
import { ACCOUNT_INDEX } from '../accounts';

/** Example tags (invented) and a few members carrying them, plus the built-in «Necesită actualizare». */
export const memberTagsModule: SeedModule = {
  name: 'memberTags',
  async run({ client, rng, ids, log }) {
    const secretary = ids.users[ACCOUNT_INDEX.secretar];
    const { rows: created } = await client.query(
      `INSERT INTO member_tags (name, name_key, created_by) VALUES
         ('Vizită pastorală', 'vizita pastorala', $1),
         ('Necesită clarificarea membralității', 'necesita clarificarea membralitatii', $1)
       ON CONFLICT (name_key) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [secretary]
    );
    const { rows: builtIn } = await client.query(`SELECT id FROM member_tags WHERE system_key = 'needs_update'`);
    const tagIds = [builtIn[0].id, ...created.map(row => row.id)];

    const { rows } = await client.query(
      `SELECT id FROM members WHERE deleted = false AND member_status = 'active' ORDER BY id`
    );
    const picked = rng.shuffle<{ id: number }>(rows).slice(0, 12);
    let count = 0;
    for (const [index, member] of picked.entries()) {
      // The first six get the built-in tag, the next ones one of the example tags, two get both
      const tags = index < 6 ? [tagIds[0]] : [tagIds[1 + (index % 2)]];
      if (index === 0 || index === 6) tags.push(tagIds[2]);
      for (const tag of tags) {
        const inserted = await client.query(
          `INSERT INTO member_tag_assignments (member_id, tag_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [member.id, tag, secretary]
        );
        count += inserted.rowCount ?? 0;
      }
    }
    log(`${tagIds.length} etichete, ${count} puse pe membri`);
  },
};
