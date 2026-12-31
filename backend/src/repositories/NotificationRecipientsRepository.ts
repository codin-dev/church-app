import { db } from '../access/transaction';

export type RecipientAccount = { userId: number; email: string; email_on: boolean; push_on: boolean; sms_on: boolean };

/** A member who can be told something: their phone (from the member record) and their active accounts. */
export type Recipient = { memberId: number; phone: string | null; accounts: RecipientAccount[] };

export class NotificationRecipientsRepository {
  /** Active, non-deleted members with at least one active account; members without an account are absent. */
  async forMembers(memberIds: number[]): Promise<Map<number, Recipient>> {
    const map = new Map<number, Recipient>();
    if (memberIds.length === 0) return map;
    const result = await db().query<{ member_id: number; phone: string | null } & RecipientAccount>(
      `SELECT m.id AS member_id, m.phone_number AS phone, u.id AS "userId", u.email,
              u.notify_email AS email_on, u.notify_push AS push_on, u.notify_sms AS sms_on
       FROM members m
       JOIN users u ON u.member_id = m.id AND u.is_active = true
       WHERE m.id = ANY($1::int[]) AND m.deleted = false AND m.member_status = 'active'
       ORDER BY m.id, u.id`,
      [[...new Set(memberIds)]]
    );
    for (const { member_id, phone, ...account } of result.rows) {
      const recipient = map.get(member_id) ?? { memberId: member_id, phone, accounts: [] };
      recipient.accounts.push(account);
      map.set(member_id, recipient);
    }
    return map;
  }
}
