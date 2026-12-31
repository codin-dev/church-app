import { inTransaction } from '../access/transaction';
import { queuePush } from './notifications/dispatch';
import { formatted, readRules } from './notifications/rules';
import { pool } from '../config/database';
import { ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { EmailService } from './EmailService';
import { PushService } from './PushService';
import { PushSubscriptionRepository } from '../repositories/PushSubscriptionRepository';

interface RecipientFilters {
  gender?: 'M' | 'F';
  isRegistered?: boolean;
  minAge?: number;
  maxAge?: number;
  offset?: number;
}

export class CommunicationService {
  private emailService: EmailService;
  private pushService = new PushService();
  private pushSubscriptions = new PushSubscriptionRepository();
  private logger = new Logger('CommunicationService');

  constructor() {
    this.emailService = new EmailService();
  }

  async getEmailRecipients(filters: RecipientFilters): Promise<{
    recipients: Array<{ id: number; email: string; full_name: string }>;
    total: number;
  }> {
    if (filters.minAge !== undefined && filters.maxAge !== undefined && filters.minAge > filters.maxAge) {
      throw new ValidationError('Vârsta minimă nu poate depăși vârsta maximă.');
    }
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM members
       WHERE deleted = false
         AND member_status = 'active'
         AND email IS NOT NULL
         AND BTRIM(email) <> ''
         AND NOT EXISTS (SELECT 1 FROM users u WHERE u.member_id = members.id AND u.is_active = true AND u.notify_email = false)
         AND ($1::text IS NULL OR gender = $1)
         AND ($2::boolean IS NULL OR is_registered_member = $2)
         AND ($3::int IS NULL OR birth_date <= CURRENT_DATE - ($3 * INTERVAL '1 year'))
         AND ($4::int IS NULL OR birth_date > CURRENT_DATE - (($4 + 1) * INTERVAL '1 year'))`,
      [
        filters.gender || null,
        filters.isRegistered ?? null,
        filters.minAge ?? null,
        filters.maxAge ?? null,
      ]
    );
    const result = await pool.query(
      `SELECT id, email, full_name
       FROM members
       WHERE deleted = false
         AND member_status = 'active'
         AND email IS NOT NULL
         AND BTRIM(email) <> ''
         AND NOT EXISTS (SELECT 1 FROM users u WHERE u.member_id = members.id AND u.is_active = true AND u.notify_email = false)
         AND ($1::text IS NULL OR gender = $1)
         AND ($2::boolean IS NULL OR is_registered_member = $2)
         AND ($3::int IS NULL OR birth_date <= CURRENT_DATE - ($3 * INTERVAL '1 year'))
         AND ($4::int IS NULL OR birth_date > CURRENT_DATE - (($4 + 1) * INTERVAL '1 year'))
       ORDER BY full_name, id
       LIMIT 100 OFFSET $5`,
      [
        filters.gender || null,
        filters.isRegistered ?? null,
        filters.minAge ?? null,
        filters.maxAge ?? null,
        filters.offset ?? 0,
      ]
    );
    return { recipients: result.rows, total: countResult.rows[0].total };
  }

  async sendBulkEmail(
    memberIds: number[],
    subject: string,
    message: string,
    filters: RecipientFilters,
    senderId: number
  ): Promise<{ sent: number; failed: number; skipped: number; failedMemberIds: number[] }> {
    const uniqueIds = [...new Set(memberIds)];
    if (uniqueIds.length === 0 || uniqueIds.length > 500) {
      throw new ValidationError('Selectați între 1 și 500 de destinatari pentru fiecare trimitere.');
    }
    if (!subject.trim() || subject.trim().length > 200 || !message.trim() || message.length > 10000) {
      throw new ValidationError('Subiectul și mesajul sunt obligatorii. Limite: 200, respectiv 10.000 de caractere.');
    }
    if (filters.minAge !== undefined && filters.maxAge !== undefined && filters.minAge > filters.maxAge) {
      throw new ValidationError('Vârsta minimă nu poate depăși vârsta maximă.');
    }

    const result = await pool.query(
      `SELECT id, email, full_name
       FROM members
       WHERE id = ANY($1::int[])
         AND deleted = false
         AND member_status = 'active'
         AND NOT EXISTS (SELECT 1 FROM users u WHERE u.member_id = members.id AND u.is_active = true AND u.notify_email = false)
         AND ($2::text IS NULL OR gender = $2)
         AND ($3::boolean IS NULL OR is_registered_member = $3)
         AND ($4::int IS NULL OR birth_date <= CURRENT_DATE - ($4 * INTERVAL '1 year'))
         AND ($5::int IS NULL OR birth_date > CURRENT_DATE - (($5 + 1) * INTERVAL '1 year'))
       ORDER BY full_name`,
      [
        uniqueIds,
        filters.gender || null,
        filters.isRegistered ?? null,
        filters.minAge ?? null,
        filters.maxAge ?? null,
      ]
    );

    const seenEmails = new Set<string>();
    const recipients = result.rows.filter((recipient: { email: string | null }) => {
      const email = recipient.email?.trim().toLowerCase();
      if (!email || seenEmails.has(email)) return false;
      seenEmails.add(email);
      recipient.email = recipient.email!.trim();
      return true;
    });
    const invalidOrDuplicateCount = result.rows.length - recipients.length;
    const notEligibleCount = uniqueIds.length - result.rows.length;
    return inTransaction(async client => {
      const delivery = await this.emailService.sendBulkMessage(recipients, subject.trim(), message.trim());
      const skipped = delivery.skipped + invalidOrDuplicateCount + notEligibleCount;
      const failedEmails = new Set(delivery.failedEmails.map(email => email.toLowerCase()));
      const failedMemberIds = recipients
        .filter((recipient: { id: number; email: string }) => failedEmails.has(recipient.email.toLowerCase()))
        .map((recipient: { id: number }) => recipient.id);
      const counts = { sent: delivery.sent, failed: delivery.failed, skipped, failedMemberIds };

      await client.query(
        `INSERT INTO communication_logs
           (sent_by, recipient_count, attempted_count, failed_count, message_type, subject, message, filter_criteria)
         VALUES ($1, $2, $3, $4, 'email', $5, $6, $7)`,
        [
          senderId,
          counts.sent,
          recipients.length,
          counts.failed,
          subject.trim(),
          message.trim(),
          JSON.stringify({ ...filters, requestedMemberCount: uniqueIds.length, skippedCount: skipped }),
        ]
      );

      this.logger.info('Bulk email queued', {
        senderId,
        sent: counts.sent,
        failed: counts.failed,
        skipped: counts.skipped,
      });
      return counts;
    });

  }

  /** Members (matching the filters) who allowed notifications on at least one device. */
  async countPushRecipients(filters: RecipientFilters): Promise<number> {
    this.validateAgeRange(filters);
    return (await this.pushSubscriptions.findSubscribedUserIdsForMembers(filters)).length;
  }

  async sendBulkPush(
    title: string,
    message: string,
    filters: RecipientFilters,
    senderId: number
  ): Promise<{ sent: number; failed: number }> {
    if (!title.trim() || title.trim().length > 100 || !message.trim() || message.trim().length > 300) {
      throw new ValidationError('Titlul și mesajul sunt obligatorii. Limite: 100, respectiv 300 de caractere.');
    }
    this.validateAgeRange(filters);
    if (!this.pushService.getPublicKey()) {
      throw new ValidationError('Notificările nu sunt configurate pe server.');
    }

    const userIds = await this.pushSubscriptions.findSubscribedUserIdsForMembers(filters);
    const template = formatted((await readRules()).rules, 'broadcast', { title: title.trim(), content: message.trim() });
    if (template.title.length > 100 || template.body.length > 300) {
      throw new ValidationError('Mesajul cu șablon depășește limita de 100 de caractere pentru titlu sau 300 pentru text.');
    }
    return inTransaction(async client => {
      const sent = await queuePush(userIds, { title: template.title, body: template.body, url: '/dashboard' }, {}, 'broadcast');
      const delivery = { sent, failed: userIds.length - sent };

      await client.query(
        `INSERT INTO communication_logs
           (sent_by, recipient_count, attempted_count, failed_count, message_type, subject, message, filter_criteria)
         VALUES ($1, $2, $3, $4, 'push', $5, $6, $7)`,
        [senderId, delivery.sent, userIds.length, delivery.failed, title.trim(), message.trim(), JSON.stringify(filters)]
      );
      this.logger.info('Bulk push queued', { senderId, ...delivery });
      return delivery;
    });

  }

  private validateAgeRange(filters: RecipientFilters): void {
    if (filters.minAge !== undefined && filters.maxAge !== undefined && filters.minAge > filters.maxAge) {
      throw new ValidationError('Vârsta minimă nu poate depăși vârsta maximă.');
    }
  }
}
