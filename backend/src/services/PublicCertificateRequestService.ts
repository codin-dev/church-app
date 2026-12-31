import { notifyApprovers, notifyApplicant, certificateApplicant } from './approvalNotifier';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import { pool } from '../config/database';
import { CertificateRepository, CertificateRequest } from '../repositories/CertificateRepository';
import { EmailService } from './EmailService';
import { smsService } from '../utils/smsService';
import { verificationSms } from '../utils/verificationMessages';
import { rateLimitAddress } from '../utils/rateLimitAddress';
import { SettingsService } from './SettingsService';
import { AppError, ValidationError } from '../utils/errors';
import { config } from '../config/env';
import { Logger } from '../utils/logger';
import { displayChurchName } from '../utils/churchName';

const logger = new Logger('PublicCertificateRequestService');
const allowedTypes = ['sunday_school', 'sunday_school_initial'];

function getTodayInRomania(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export interface PublicCertificateChild {
  childName: string;
  schoolName: string;
  className: string;
  /** Boy or girl, asked when the family's records don't say; picks the certificate's text */
  childGender?: 'M' | 'F';
  grades?: Array<{ date: string; grade: string }>;
}

/**
 * One request from a verified contact, for one child or several (siblings): each child gets
 * a certificate request of its own, all of the same type. The single-child fields are the
 * original shape and are still accepted.
 */
export interface PublicCertificateRequestInput extends Partial<PublicCertificateChild> {
  verificationToken: string;
  certificateType: string;
  applicantName?: string;
  children?: PublicCertificateChild[];
  privacyNoticeAccepted: boolean;
}

export const maxChildrenPerRequest = 5;

/** The children a request is for: the `children` list, or the single-child fields. */
export function requestedChildren(input: PublicCertificateRequestInput): PublicCertificateChild[] {
  if (input.children !== undefined) {
    if (!Array.isArray(input.children) || input.children.length < 1 || input.children.length > maxChildrenPerRequest) {
      throw new ValidationError(`Adăugați între 1 și ${maxChildrenPerRequest} copii într-o cerere.`);
    }
    return input.children;
  }
  return [{
    childName: input.childName as string,
    schoolName: input.schoolName as string,
    className: input.className as string,
    childGender: input.childGender,
    grades: input.grades,
  }];
}

export interface PublicCertificatePrefill {
  applicantName: string;
  childName: string;
  childNames: string[];
  /** Boy (M) or girl (F) for the children above whose records say, so the form asks only for the others */
  childGenders: Record<string, 'M' | 'F'>;
}

export function validatePublicCertificateRequest(input: PublicCertificateRequestInput): void {
  if (!allowedTypes.includes(input.certificateType)) {
    throw new ValidationError('Tipul de adeverință selectat nu este disponibil.');
  }
  if (!input.privacyNoticeAccepted) {
    throw new ValidationError('Este necesar să confirmați informarea privind datele personale.');
  }
  const applicantName = input.applicantName ?? '';
  if (typeof applicantName !== 'string' || applicantName.trim().length > 255 ||
      (applicantName.trim().length > 0 && applicantName.trim().length < 2)) {
    throw new ValidationError('Numele părintelui sau tutorelui nu este valid.');
  }
  const children = requestedChildren(input);
  const seen = new Set<string>();
  for (const child of children) {
    validateChild(input.certificateType, child, children.length > 1);
    const key = child.childName.trim().toLocaleLowerCase('ro-RO');
    if (seen.has(key)) {
      throw new ValidationError(`${child.childName.trim()} apare de mai multe ori în cerere.`);
    }
    seen.add(key);
  }
}

function validateChild(certificateType: string, child: PublicCertificateChild, named: boolean): void {
  if (!child || typeof child !== 'object') {
    throw new ValidationError('Completați datele fiecărui copil.');
  }
  const who = named && typeof child.childName === 'string' && child.childName.trim()
    ? ` (${child.childName.trim().slice(0, 60)})`
    : '';
  for (const [label, value] of [
    ['Numele copilului', child.childName],
    ['Numele școlii', child.schoolName],
    ['Clasa', child.className],
  ]) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 255) {
      throw new ValidationError(`${label}${who} este obligatoriu.`);
    }
  }
  if (child.childGender !== undefined && child.childGender !== 'M' && child.childGender !== 'F') {
    throw new ValidationError(`Alegeți dacă este băiat sau fată${who}.`);
  }

  if (certificateType === 'sunday_school') {
    if (!Array.isArray(child.grades) || child.grades.length < 1 || child.grades.length > 30) {
      throw new ValidationError(`Adăugați cel puțin o notă (maximum 30)${who}.`);
    }
    for (const item of child.grades) {
      if (!item || typeof item.date !== 'string' || typeof item.grade !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
          Number.isNaN(Date.parse(`${item.date}T00:00:00Z`)) ||
          new Date(`${item.date}T00:00:00Z`).toISOString().slice(0, 10) !== item.date ||
          item.date > getTodayInRomania() ||
          !item.grade.trim() || item.grade.trim().length > 20) {
        throw new ValidationError(`Verificați data și valoarea fiecărei note${who}.`);
      }
    }
  } else if (child.grades?.length) {
    throw new ValidationError('Notele nu sunt necesare pentru acest tip de adeverință.');
  }
}

/** „un minut”, „5 minute”, „25 de minute”. */
const romanianMinutes = (minutes: number) =>
  minutes === 1 ? 'un minut' : minutes % 100 >= 20 || minutes % 100 === 0 ? `${minutes} de minute` : `${minutes} minute`;

/** Verification limits: generous enough for a code lost in spam, tight enough against abuse. */
const maxSendsPerChallenge = 3;
const maxAttemptsPerChallenge = 5;
const maxFailedAttemptsPerContactPerDay = 10;
const maxRequestsPerContactPerDay = 15;
const maxFailedAttemptsPerNetworkPerDay = 20;
const maxChallengesPerContactPerHour = 5;
const maxChallengesPerIpPerHour = 30;

export class PublicCertificateRequestService {
  private certificateRepository = new CertificateRepository();
  private emailService = new EmailService();

  constructor() {
    const cleanupTimer = setInterval(() => {
      void pool.query(
        `DELETE FROM certificate_request_verifications
         WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '1 day'`
      ).catch(error => {
        logger.warn('Expired certificate verification cleanup failed', {
          errorType: error instanceof Error ? error.name : 'UnknownError',
        });
      });
    }, 60 * 60 * 1000);
    cleanupTimer.unref();
  }

  private async churchName(): Promise<string> {
    return displayChurchName(await new SettingsService().getSetting('church_name').catch(() => null));
  }

  private hash(value: string): string {
    return createHmac('sha256', config.publicCertificate.verificationSecret).update(value).digest('hex');
  }

  private normalizeContact(channel: 'email' | 'phone', rawContact: string): string {
    const contact = rawContact.trim();
    if (channel === 'email') {
      const normalized = contact.toLowerCase();
      if (normalized.length > 254 ||
          !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(normalized)) {
        throw new ValidationError('Adresa de email nu pare validă.');
      }
      return normalized;
    }

    const digits = contact.replace(/[^\d+]/g, '');
    let normalized = digits;
    if (/^0\d{9}$/.test(digits)) normalized = `+40${digits.slice(1)}`;
    else if (/^40\d{9}$/.test(digits)) normalized = `+${digits}`;
    else if (/^7\d{8}$/.test(digits)) normalized = `+40${digits}`;
    if (!/^\+407\d{8}$/.test(normalized)) {
      throw new ValidationError('Introduceți un număr mobil din România, de exemplu 07xx xxx xxx.');
    }
    return normalized;
  }

  private async isMemberContact(channel: 'email' | 'phone', contact: string): Promise<boolean> {
    const isEmail = channel === 'email';
    const digits = contact.replace(/\D/g, '');
    const result = await pool.query(
      isEmail
        ? `SELECT EXISTS (
             SELECT 1 FROM members
             WHERE deleted = false AND member_status = 'active' AND LOWER(BTRIM(email)) = $1
           ) AS exists`
        : `SELECT EXISTS (
             SELECT 1 FROM members
             WHERE deleted = false AND member_status = 'active'
               AND REGEXP_REPLACE(phone_number, '[^0-9]', '', 'g') = ANY($1::text[])
           ) AS exists`,
      isEmail ? [contact] : [[digits, `0${digits.slice(2)}`]]
    );
    return result.rows[0]?.exists === true;
  }

  /**
   * The code of a challenge, derived with the server secret from a random seed that is stored
   * but never sent to the client, so a resend can repeat the very same code (a first message
   * that landed in spam still works) while the challenge id the client holds reveals nothing.
   */
  private challengeCode(seed: string): string {
    return (100000 + parseInt(this.hash(`otp:${seed}`).slice(0, 12), 16) % 900000).toString();
  }

  async sendVerificationCode(
    channel: 'email' | 'phone',
    rawContact: string,
    ipAddress: string,
    purpose: 'certificate' | 'account_claim' = 'certificate'
  ): Promise<{ challengeId: string; reused: boolean; resent: boolean }> {
    if (channel !== 'email' && channel !== 'phone') {
      throw new ValidationError('Alegeți emailul sau telefonul.');
    }
    const contact = this.normalizeContact(channel, rawContact);
    const isMemberContact = await this.isMemberContact(channel, contact);
    // A code for a contact that is not an active member's is never sent, for a certificate or an account
    // claim alike: anyone can type any number or address, and the church must not pay for messages to it or
    // be used to flood it. The response does not say so, to keep membership private, and an undelivered
    // code uses up no sending budget.
    const willDeliver = isMemberContact;
    const contactHash = this.hash(`contact:${contact}`);
    const ipHash = this.hash(`ip:${rateLimitAddress(ipAddress)}`);
    const client = await pool.connect();
    let challengeId: string = randomUUID();
    let seed = randomBytes(32).toString('hex');
    let reused = false;
    let resend = false;

    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`certificate-contact:${contactHash}`]);
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`certificate-ip:${ipHash}`]);
      await client.query(
        `DELETE FROM certificate_request_verifications
         WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '1 day'`
      );
      if (channel === 'phone') {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['certificate-global-sms-rate']);
      }
      const smsSentLastHour = async () => {
        const sms = await client.query(
          `SELECT COALESCE(SUM(delivered_count), 0) AS sms_count
           FROM certificate_request_verifications
           WHERE channel = 'phone' AND last_sent_at > CURRENT_TIMESTAMP - INTERVAL '1 hour'`
        );
        return Number(sms.rows[0].sms_count);
      };

      // Every check below that can change the response counts requests (`send_count`), which
      // are the same whether or not the contact is a member; only the SMS budget itself
      // counts real deliveries. Otherwise the answers would tell members from non-members.

      // Over a day: wrong codes per contact (guessing), wrong codes from this network
      // (an attacker locking contacts out), and requests per contact (message bombing).
      const daily = await client.query(
        `SELECT COALESCE(SUM(attempts) FILTER (WHERE contact_hash = $1), 0) AS failed_attempts,
           COALESCE(SUM(attempts) FILTER (WHERE ip_hash = $2), 0) AS network_failed_attempts,
           COALESCE(SUM(send_count) FILTER (WHERE contact_hash = $1), 0) AS requested
         FROM certificate_request_verifications
         WHERE created_at > CURRENT_TIMESTAMP - INTERVAL '1 day'`,
        [contactHash, ipHash]
      );
      if (Number(daily.rows[0].failed_attempts) >= maxFailedAttemptsPerContactPerDay) {
        throw new AppError(429,
          'Au fost introduse prea multe coduri greșite pentru aceste date de contact. Încercați din nou mâine sau contactați secretarul bisericii.');
      }
      if (Number(daily.rows[0].network_failed_attempts) >= maxFailedAttemptsPerNetworkPerDay) {
        throw new AppError(429,
          'Din această rețea au fost introduse prea multe coduri greșite. Încercați din nou mâine sau contactați secretarul bisericii.');
      }
      const dailySendsLeft = Number(daily.rows[0].requested) < maxRequestsPerContactPerDay;
      const smsBudgetLeft = async () => channel !== 'phone' ||
        await smsSentLastHour() < config.publicCertificate.verificationSmsMaxPerHour;

      const activeChallenge = await client.query(
        `SELECT id, code_seed, send_count,
           last_sent_at > CURRENT_TIMESTAMP - INTERVAL '1 minute' AS sent_recently
         FROM certificate_request_verifications
         WHERE contact_hash = $1 AND verified_at IS NULL AND consumed_at IS NULL
           AND expires_at > CURRENT_TIMESTAMP AND attempts < $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [contactHash, maxAttemptsPerChallenge]
      );
      const active = activeChallenge.rows[0] as
        | { id: string; code_seed: string | null; send_count: number; sent_recently: boolean }
        | undefined;
      if (active) {
        // The same code again, at most three times and once a minute. A challenge from before
        // codes had a seed cannot be repeated and simply stays active.
        challengeId = active.id;
        reused = true;
        resend = !active.sent_recently && active.send_count < maxSendsPerChallenge &&
          active.code_seed !== null && dailySendsLeft && await smsBudgetLeft();
        if (resend) {
          seed = active.code_seed!;
          await client.query(
            `UPDATE certificate_request_verifications
             SET send_count = send_count + 1, delivered_count = delivered_count + $2,
                 last_sent_at = CURRENT_TIMESTAMP,
                 expires_at = CURRENT_TIMESTAMP + INTERVAL '10 minutes'
             WHERE id = $1`,
            [active.id, willDeliver ? 1 : 0]
          );
        }
        await client.query('COMMIT');
      } else {
        const rate = await client.query(
          `SELECT
            COUNT(*) FILTER (WHERE contact_hash = $1) AS contact_count,
            COALESCE(SUM(send_count) FILTER (WHERE ip_hash = $2), 0) AS ip_count,
            CEIL(EXTRACT(EPOCH FROM (
              MIN(created_at) FILTER (WHERE contact_hash = $1) + INTERVAL '1 hour' - CURRENT_TIMESTAMP
            )) / 60) AS contact_retry_minutes,
            CEIL(EXTRACT(EPOCH FROM (
              MIN(created_at) FILTER (WHERE ip_hash = $2) + INTERVAL '1 hour' - CURRENT_TIMESTAMP
            )) / 60) AS ip_retry_minutes,
            BOOL_OR(last_sent_at > CURRENT_TIMESTAMP - INTERVAL '1 minute')
              FILTER (WHERE contact_hash = $1) AS contact_rate_limited
           FROM certificate_request_verifications
           WHERE created_at > CURRENT_TIMESTAMP - INTERVAL '1 hour'`,
          [contactHash, ipHash]
        );
        const {
          contact_count, ip_count, contact_retry_minutes, ip_retry_minutes, contact_rate_limited,
        } = rate.rows[0];
        if (contact_rate_limited) {
          throw new AppError(429, 'Ați cerut un cod acum câteva secunde. Așteptați un minut și încercați din nou.');
        }
        const contactLimited = Number(contact_count) >= maxChallengesPerContactPerHour;
        if (contactLimited || Number(ip_count) >= maxChallengesPerIpPerHour || !dailySendsLeft) {
          const minutes = Math.max(1, Number(contactLimited ? contact_retry_minutes : ip_retry_minutes) || 60);
          throw new AppError(429,
            (dailySendsLeft
              ? `Ați solicitat prea multe coduri. Puteți cere unul nou peste aproximativ ${romanianMinutes(minutes)}. `
              : 'Ați solicitat prea multe coduri astăzi. Încercați din nou mâine sau contactați secretarul bisericii. ') +
            'Între timp, verificați și dosarul Spam sau Mesaje nedorite: codurile trimise rămân valabile 10 minute.');
        }
        if (!await smsBudgetLeft()) {
          throw new AppError(429, 'Momentan nu putem trimite SMS-uri. Încercați cu adresa de email sau reveniți puțin mai târziu.');
        }

        await client.query(
          `INSERT INTO certificate_request_verifications
            (id, channel, contact, contact_hash, ip_hash, code_hash, code_seed, delivered_count, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP + INTERVAL '10 minutes')`,
          [challengeId, channel, contact, contactHash, ipHash,
            this.hash(`code:${challengeId}:${this.challengeCode(seed)}`), seed, willDeliver ? 1 : 0]
        );
        await client.query('COMMIT');
      }
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    if (reused && !resend) {
      return { challengeId, reused: true, resent: false };
    }

    if (!willDeliver) {
      return { challengeId, reused, resent: reused };
    }

    const code = this.challengeCode(seed);
    try {
      const sent = channel === 'phone'
        ? await smsService.sendVerificationCode(
          contact, code, verificationSms(await this.churchName(), code, purpose)
        )
        : await this.emailService.sendCertificateVerificationCode(contact, code, purpose).then(() => true);
      if (!sent) throw new Error('Verification message could not be delivered');
    } catch (error) {
      // A first message that never left is not a challenge; a failed resend leaves the
      // challenge and its earlier messages as they were.
      if (!reused) {
        await pool.query('DELETE FROM certificate_request_verifications WHERE id = $1', [challengeId]);
      }
      logger.warn('Certificate request verification delivery failed', {
        channel,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
      throw new AppError(503, 'Nu am putut trimite codul. Verificați datele și încercați din nou.');
    }

    return { challengeId, reused, resent: reused };
  }

  private async getPrefill(channel: 'email' | 'phone', contact: string): Promise<PublicCertificatePrefill> {
    const prefill: PublicCertificatePrefill = { applicantName: '', childName: '', childNames: [], childGenders: {} };
    const digits = contact.replace(/\D/g, '');
    const members = await pool.query(
      `SELECT m.full_name, m.gender,
        CASE
          WHEN m.birth_date <= CURRENT_DATE
            AND m.birth_date > CURRENT_DATE - INTERVAL '19 years' THEN TRUE
          ELSE FALSE
        END AS is_child,
        COALESCE((
          SELECT ARRAY_AGG(DISTINCT parent.full_name ORDER BY parent.full_name)
          FROM family_relationships fr
          JOIN members parent ON parent.id = CASE
              WHEN fr.member_id = m.id THEN fr.related_member_id
              ELSE fr.member_id
            END
            AND parent.deleted = false AND parent.member_status = 'active'
          WHERE (fr.member_id = m.id OR fr.related_member_id = m.id)
            AND fr.relationship_type IN ('parent', 'child')
        ), ARRAY[]::text[]) AS parent_names,
        COALESCE((
          SELECT ARRAY_AGG(DISTINCT child.full_name ORDER BY child.full_name)
          FROM family_relationships fr
          JOIN members child ON child.id = CASE
              WHEN fr.member_id = m.id THEN fr.related_member_id
              ELSE fr.member_id
            END
            AND child.deleted = false AND child.member_status = 'active'
            AND child.birth_date <= CURRENT_DATE
            AND child.birth_date > CURRENT_DATE - INTERVAL '19 years'
          WHERE (fr.member_id = m.id OR fr.related_member_id = m.id)
            AND fr.relationship_type IN ('parent', 'child')
        ), ARRAY[]::text[]) AS child_names,
        COALESCE((
          SELECT JSON_OBJECT_AGG(child.full_name, child.gender)
          FROM family_relationships fr
          JOIN members child ON child.id = CASE
              WHEN fr.member_id = m.id THEN fr.related_member_id
              ELSE fr.member_id
            END
            AND child.deleted = false AND child.member_status = 'active'
            AND child.gender IN ('M', 'F')
          WHERE (fr.member_id = m.id OR fr.related_member_id = m.id)
            AND fr.relationship_type IN ('parent', 'child')
        ), '{}'::json) AS child_genders
       FROM members m
       WHERE m.deleted = false AND m.member_status = 'active' AND ${
         channel === 'email'
           ? 'LOWER(BTRIM(m.email)) = $1'
           : `REGEXP_REPLACE(m.phone_number, '[^0-9]', '', 'g') = ANY($1::text[])`
       }`,
      channel === 'email' ? [contact] : [[digits, `0${digits.slice(2)}`]]
    );

    if (members.rows.length === 1) {
      const member = members.rows[0];
      const parentNames = (member.parent_names as string[]).filter(Boolean);
      const childNames = (member.child_names as string[]).filter(Boolean);
      const genders = (member.child_genders ?? {}) as Record<string, string>;
      if (member.is_child) {
        prefill.applicantName = parentNames.join(' și ');
        prefill.childName = member.full_name;
        if (member.gender === 'M' || member.gender === 'F') prefill.childGenders[member.full_name] = member.gender;
      } else {
        prefill.applicantName = member.full_name;
        prefill.childNames = childNames;
        if (childNames.length === 1) prefill.childName = childNames[0];
        for (const name of childNames) {
          if (genders[name] === 'M' || genders[name] === 'F') prefill.childGenders[name] = genders[name] as 'M' | 'F';
        }
      }
    }

    return prefill;
  }

  private async isChildLinkedToContact(
    channel: 'email' | 'phone',
    contact: string,
    childName: string
  ): Promise<boolean> {
    const digits = contact.replace(/\D/g, '');
    const result = await pool.query(
      `WITH matching_members AS (
         SELECT m.id, m.full_name, m.birth_date
         FROM members m
         WHERE m.deleted = false AND m.member_status = 'active' AND ${
           channel === 'email'
             ? 'LOWER(BTRIM(m.email)) = $1'
             : `REGEXP_REPLACE(m.phone_number, '[^0-9]', '', 'g') = ANY($1::text[])`
         }
       ),
       verified_member AS (
         SELECT id, full_name, birth_date
         FROM matching_members
         WHERE (SELECT COUNT(*) FROM matching_members) = 1
       ),
       allowed_children AS (
         SELECT full_name
         FROM verified_member
         WHERE birth_date <= CURRENT_DATE
           AND birth_date > CURRENT_DATE - INTERVAL '19 years'
         UNION
         SELECT child.full_name
         FROM verified_member parent
         JOIN family_relationships fr
           ON (fr.member_id = parent.id OR fr.related_member_id = parent.id)
           AND fr.relationship_type IN ('parent', 'child')
         JOIN members child ON child.id = CASE
             WHEN fr.member_id = parent.id THEN fr.related_member_id
             ELSE fr.member_id
           END
           AND child.deleted = false AND child.member_status = 'active'
           AND child.birth_date <= CURRENT_DATE
           AND child.birth_date > CURRENT_DATE - INTERVAL '19 years'
       )
       SELECT EXISTS (
         SELECT 1 FROM allowed_children
         WHERE LOWER(BTRIM(full_name)) = LOWER(BTRIM($2))
       ) AS allowed`,
      [
        channel === 'email' ? contact : [digits, `0${digits.slice(2)}`],
        childName.trim(),
      ]
    );
    return result.rows[0]?.allowed === true;
  }

  async getSchoolPrefill(verificationToken: string, childName: string): Promise<{ schoolName: string }> {
    if (!/^[0-9a-f]{64}$/i.test(verificationToken) ||
        typeof childName !== 'string' || childName.trim().length < 2 || childName.trim().length > 255) {
      throw new ValidationError('Verificați din nou datele cererii.');
    }

    const verification = await pool.query(
      `SELECT contact, channel
       FROM certificate_request_verifications
       WHERE verification_token_hash = $1
         AND verified_at > CURRENT_TIMESTAMP - INTERVAL '30 minutes'
         AND expires_at > CURRENT_TIMESTAMP
         AND consumed_at IS NULL`,
      [this.hash(`token:${verificationToken}`)]
    );
    if (!verification.rows[0]) {
      throw new ValidationError('Verificarea a expirat. Confirmați din nou datele de contact.');
    }

    const { contact, channel } = verification.rows[0];
    if (!await this.isChildLinkedToContact(channel, contact, childName)) {
      throw new ValidationError('Verificați din nou datele cererii.');
    }

    const previousRequests = await pool.query(
      `SELECT notes
       FROM certificate_requests
       WHERE request_source = 'public'
         AND applicant_contact = $1
         AND applicant_contact_method = $2
         AND certificate_type IN ('sunday_school', 'sunday_school_initial')
       ORDER BY requested_at DESC`,
      [contact, channel]
    );
    const requestedChild = childName.trim().toLocaleLowerCase();
    for (const row of previousRequests.rows) {
      if (typeof row.notes !== 'string') continue;
      try {
        const notes = JSON.parse(row.notes);
        if (typeof notes.childName === 'string' &&
            notes.childName.trim().toLocaleLowerCase() === requestedChild) {
          return { schoolName: typeof notes.schoolName === 'string' ? notes.schoolName : '' };
        }
      } catch {
        // Ignore historical notes that are not valid JSON.
      }
    }
    return { schoolName: '' };
  }

  async verifyCode(
    challengeId: string,
    code: string
  ): Promise<{ verificationToken: string; prefill: PublicCertificatePrefill }> {
    const client = await pool.connect();
    const verificationToken = randomBytes(32).toString('hex');
    let incorrectCode = false;
    let verifiedContact: { channel: 'email' | 'phone'; contact: string } | undefined;

    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT code_hash, attempts, channel, contact, contact_hash
         FROM certificate_request_verifications
         WHERE id = $1 AND expires_at > CURRENT_TIMESTAMP
           AND verified_at IS NULL AND consumed_at IS NULL
         FOR UPDATE`,
        [challengeId]
      );
      const challenge = result.rows[0];
      if (!challenge || challenge.attempts >= maxAttemptsPerChallenge) {
        throw new ValidationError('Codul nu este valid sau a expirat. Solicitați un cod nou.');
      }
      // Wrong codes for this contact across all of the day's challenges.
      const failedToday = await client.query(
        `SELECT COALESCE(SUM(attempts), 0) AS failed_attempts
         FROM certificate_request_verifications
         WHERE contact_hash = $1 AND created_at > CURRENT_TIMESTAMP - INTERVAL '1 day'`,
        [challenge.contact_hash]
      );
      if (Number(failedToday.rows[0].failed_attempts) >= maxFailedAttemptsPerContactPerDay) {
        throw new AppError(429,
          'Au fost introduse prea multe coduri greșite pentru aceste date de contact. Încercați din nou mâine sau contactați secretarul bisericii.');
      }

      const suppliedHash = Buffer.from(this.hash(`code:${challengeId}:${code}`), 'hex');
      const savedHash = Buffer.from(challenge.code_hash, 'hex');
      const validCode = suppliedHash.length === savedHash.length && timingSafeEqual(suppliedHash, savedHash);
      if (!validCode) {
        await client.query(
          `UPDATE certificate_request_verifications SET attempts = attempts + 1 WHERE id = $1`,
          [challengeId]
        );
        await client.query('COMMIT');
        incorrectCode = true;
      } else {
        await client.query(
          `UPDATE certificate_request_verifications
           SET verified_at = CURRENT_TIMESTAMP,
               expires_at = CURRENT_TIMESTAMP + INTERVAL '30 minutes',
               verification_token_hash = $2
           WHERE id = $1`,
          [challengeId, this.hash(`token:${verificationToken}`)]
        );
        verifiedContact = { channel: challenge.channel, contact: challenge.contact };
        await client.query('COMMIT');
      }
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    if (incorrectCode) {
      throw new ValidationError('Cod incorect. Verificați codul și încercați din nou.');
    }
    const prefill = await this.getPrefill(verifiedContact!.channel, verifiedContact!.contact);
    return { verificationToken, prefill };
  }

  /** All the children's requests, or none: one verification covers the whole submission. */
  async submitRequest(input: PublicCertificateRequestInput): Promise<CertificateRequest[]> {
    validatePublicCertificateRequest(input);
    if (!/^[0-9a-f]{64}$/i.test(input.verificationToken)) {
      throw new ValidationError('Verificarea a expirat. Confirmați din nou datele de contact.');
    }
    const children = requestedChildren(input);
    const applicantName = input.applicantName?.trim() || '';
    const months = ['Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie', 'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'];

    const client = await pool.connect();
    const requests: CertificateRequest[] = [];
    try {
      await client.query('BEGIN');
      const verification = await client.query(
        `UPDATE certificate_request_verifications
         SET consumed_at = CURRENT_TIMESTAMP
         WHERE verification_token_hash = $1
           AND verified_at > CURRENT_TIMESTAMP - INTERVAL '30 minutes'
           AND expires_at > CURRENT_TIMESTAMP
           AND consumed_at IS NULL
         RETURNING contact, channel`,
        [this.hash(`token:${input.verificationToken}`)]
      );
      if (!verification.rows[0]) {
        throw new ValidationError('Verificarea a expirat sau a fost deja folosită. Confirmați din nou datele de contact.');
      }

      for (const child of children) {
        const additionalData: Record<string, unknown> = {
          applicantName,
          childName: child.childName.trim(),
          schoolName: child.schoolName.trim(),
          className: child.className.trim(),
          manualVerificationRequired: true,
        };
        if (child.childGender) additionalData.childGender = child.childGender;
        if (children.length > 1) {
          additionalData.siblings = children
            .filter(other => other !== child)
            .map(other => other.childName.trim());
        }
        if (input.certificateType === 'sunday_school') {
          additionalData.grades = child.grades!.map(({ date, grade }) => {
            const [year, month, day] = date.split('-').map(Number);
            return { date: `${day} ${months[month - 1]} ${year}`, grade: grade.trim() };
          });
        }

        requests.push(await this.certificateRepository.createPublicRequest({
          applicantName: applicantName || child.childName.trim(),
          contact: verification.rows[0].contact,
          contactMethod: verification.rows[0].channel,
          certificateType: input.certificateType,
          notes: JSON.stringify(additionalData),
        }, client));
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    for (const request of requests) {
      void notifyApprovers('certificate');
      void notifyApplicant(certificateApplicant(request), 'received');
    }
    return requests;
  }
}
