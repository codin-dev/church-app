import type { SeedModule } from '../context';
import { ACCOUNT_INDEX } from '../accounts';

/**
 * A few data update requests already sent, on members who carry «Necesită actualizare» (put by memberTags,
 * which runs before), so the history and the dialog's «Ultima cerere» have something to show. Also picks the
 * secretary the messages sign with, when none is picked.
 */
export const memberUpdateRequestsModule: SeedModule = {
  name: 'memberUpdateRequests',
  async run({ client, ids, log }) {
    const secretary = ids.users[ACCOUNT_INDEX.secretar];
    // The request needs a secretary with a phone: the secretar@ test account's member, unless one is picked
    await client.query(
      `INSERT INTO church_settings (setting_key, setting_value) VALUES ('secretary_member_id', $1)
       ON CONFLICT (setting_key) DO NOTHING`,
      [String(ids.testAccountMembers[ACCOUNT_INDEX.secretar])]
    );
    const { rows } = await client.query(
      `SELECT a.member_id FROM member_tag_assignments a
       JOIN member_tags t ON t.id = a.tag_id
       JOIN members m ON m.id = a.member_id
       WHERE t.system_key = 'needs_update' AND NULLIF(BTRIM(m.phone_number), '') IS NOT NULL
       ORDER BY a.member_id LIMIT 3`
    );
    const sendings: string[][] = [['sms'], ['whatsapp'], ['sms', 'email']];
    let count = 0;
    for (const [index, row] of rows.entries()) {
      const inserted = await client.query(
        `INSERT INTO member_update_requests (member_id, channel, sent_by, sent_at)
         SELECT $1, UNNEST($2::text[]), $3, NOW() - ($4::int * INTERVAL '1 day')`,
        [row.member_id, sendings[index], secretary, 3 + index * 4]
      );
      count += inserted.rowCount ?? 0;
    }
    log(`${count} cereri de actualizare trimise`);
  },
};
