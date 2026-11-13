import { pool } from '../config/database';

export type NotificationChoices = { email: boolean; push: boolean; sms: boolean };

export type NotificationPreferencesRow = NotificationChoices & { promptAnswered: boolean; hasMember: boolean; hasPhone: boolean };

const SELECT = `SELECT u.notify_email AS email, u.notify_push AS push, u.notify_sms AS sms,
                       u.notification_prompt_answered_at IS NOT NULL AS "promptAnswered",
                       m.id IS NOT NULL AS "hasMember",
                       COALESCE(btrim(m.phone_number), '') <> '' AS "hasPhone"
                FROM users u
                LEFT JOIN members m ON m.id = u.member_id AND m.deleted = false
                WHERE u.id = $1`;

export class NotificationPreferencesRepository {
  async find(userId: number): Promise<NotificationPreferencesRow | null> {
    return (await pool.query<NotificationPreferencesRow>(SELECT, [userId])).rows[0] ?? null;
  }

  async save(userId: number, choices: NotificationChoices): Promise<void> {
    await pool.query(
      `UPDATE users SET notify_email = $2, notify_push = $3, notify_sms = $4, notification_prompt_answered_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [userId, choices.email, choices.push, choices.sms]
    );
  }
}
