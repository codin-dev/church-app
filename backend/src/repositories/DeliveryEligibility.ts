import { pool } from '../config/database';
import { config } from '../config/env';
import { inTransaction } from '../access/transaction';
import { normalizePhoneNumber } from '../utils/phoneValidator';
import { whatsappNumber } from '../services/updateRequestText';
import type { Delivery } from '../services/notifications/delivery';

export class DeliveryEligibility {
  /** A delayed message cannot follow an account to a different person or outlive an opt-out. */
  async allowed(job: Exclude<Delivery, { challenge: string }>): Promise<boolean> {
    if (job.channel === 'email' && job.resetHash) {
      const result = await pool.query(
        `SELECT 1 FROM password_reset_tokens t JOIN users u ON u.id = t.user_id
         WHERE t.token = $1 AND NOT t.used AND t.expires_at > now() AND lower(u.email) = lower($2)
         AND u.is_active AND u.approval_status = 'approved'`, [job.resetHash, job.to]);
      return result.rows.length > 0;
    }
    if (job.userId) {
      // A replacement may have been designated while the alert was queued.
      if (job.ruleId === 'availabilityConflict') {
        const kind = job.permission === 'manage_singing' ? 'singing' : 'preaching';
        const current = await pool.query(
          'SELECT 1 FROM schedule_coordinators WHERE kind=$1 AND user_id=$2', [kind, job.userId]);
        if (!current.rowCount) return false;
      }
      const { rows } = await pool.query(
        `SELECT u.notify_push, u.notify_email, u.notify_sms, u.email, m.phone_number
         FROM users u LEFT JOIN members m ON m.id = u.member_id AND NOT m.deleted AND m.member_status = 'active'
         WHERE u.id = $1 AND u.is_active AND u.approval_status = 'approved'
         AND ($2::int IS NULL OR m.id = $2)
         AND ($3::text IS NULL OR EXISTS (
           SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
           LEFT JOIN role_permissions rp ON rp.role_id = r.id LEFT JOIN permissions p ON p.id = rp.permission_id
           WHERE ur.user_id = u.id AND (r.name = 'admin' OR p.name = $3)))`,
        [job.userId, job.memberId, job.permission]);
      const row = rows[0];
      if (!row) return false;
      if (job.channel === 'push') return row.notify_push;
      if (job.channel === 'sms') return row.notify_sms && normalizePhoneNumber(row.phone_number) === job.to;
      return row.notify_email && row.email.trim().toLowerCase() === job.to.toLowerCase();
    }
    if (job.memberId && job.channel !== 'push') {
      const { rows } = await pool.query(
        `SELECT email, phone_number FROM members m WHERE id = $1 AND NOT deleted
           AND (NOT $2::boolean OR (member_status = 'active' AND NOT EXISTS (
             SELECT 1 FROM users u WHERE u.member_id = m.id AND u.is_active AND NOT u.notify_email)))`,
        [job.memberId, job.ruleId === 'broadcast']);
      if (!rows[0]) return false;
      return job.channel === 'email' ? rows[0].email?.trim().toLowerCase() === job.to.toLowerCase()
        : '+' + whatsappNumber(rows[0].phone_number || '') === job.to;
    }
    return true;
  }

  async challenge(id: string, sms: boolean, retry: boolean) {
    return inTransaction(async client => {
      if (sms && retry) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['certificate-global-sms-rate']);
        const budget = await client.query(`SELECT coalesce(sum(delivered_count), 0) AS total
          FROM certificate_request_verifications WHERE channel = 'phone' AND last_sent_at > now() - interval '1 hour'`);
        if (Number(budget.rows[0].total) >= config.publicCertificate.verificationSmsMaxPerHour) return null;
      }
      const result = await client.query<{ contact: string; code_seed: string }>(
        `SELECT contact, code_seed FROM certificate_request_verifications
         WHERE id = $1 AND channel = $2 AND code_seed IS NOT NULL AND verified_at IS NULL
           AND consumed_at IS NULL AND expires_at > now() AND attempts < 5 AND delivered_count > 0 FOR UPDATE`,
        [id, sms ? 'phone' : 'email']);
      if (!result.rows.length) return null;
      if (sms && retry) await client.query(
        'UPDATE certificate_request_verifications SET delivered_count = delivered_count + 1 WHERE id = $1', [id]);
      return result.rows[0];
    });
  }
}
