import { createHmac } from 'crypto';
import { ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import bcrypt from 'bcrypt';
import { pool } from '../config/database';
import type { PoolClient } from 'pg';
import { setAuditActor } from '../audit/actor';
import { EmailService } from './EmailService';
import { config } from '../config/env';
import { assignClaimRoles } from '../access/autoRoles';
import { contactClaimant, phoneDigitVariants } from '../utils/contactOwner';
import { isPlaceholderEmail, placeholderEmailVariants, PLACEHOLDER_DOMAIN } from '../access/format';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const logger = new Logger('AccountClaimService');
const alreadyActivatedMessage = 'Acest cont a fost deja activat. Încercați să vă autentificați.';
const nonMemberClaimMessage =
  'Datele confirmate nu sunt asociate unui membru activ. Folosește exact emailul sau numărul de telefon din cererea de înscriere ca membru; dacă datele nu mai sunt actuale, contactează secretarul bisericii sau un administrator al site-ului.';
const sharedContactMessage =
  'Acest email sau număr de telefon este trecut în evidență la mai multe persoane, deci nu poate fi folosit pentru activarea online. Contactează secretarul bisericii sau un administrator al site-ului ca fiecare persoană să aibă propriul email sau telefon.';
const takenContactMessage =
  'Acest email sau număr de telefon este deja folosit de un cont. Dacă ești altă persoană din familie, ai nevoie de propriul email sau telefon în evidență: contactează secretarul bisericii sau un administrator al site-ului.';

interface AccountClaimConsent {
  consentGiven: boolean;
  ipAddress: string;
  privacyPolicyVersion: string;
  termsVersion: string;
}

export class AccountClaimService {
  private emailService: EmailService;

  constructor() {
    this.emailService = new EmailService();
  }

  /** The member who may activate an account with the verified contact (see contactClaimant). */
  private async getEligibleMember(client: PoolClient, tokenHash: string): Promise<{
    id: number;
    full_name: string;
    email: string | null;
    church_position: string | null;
    emailForAccount: string;
    /** The member file has no real email, so the person may give one now. */
    needsEmail: boolean;
  }> {
    const verification = await client.query(
      `SELECT channel, contact
       FROM certificate_request_verifications
       WHERE verification_token_hash = $1
         AND verified_at > CURRENT_TIMESTAMP - INTERVAL '30 minutes'
         AND expires_at > CURRENT_TIMESTAMP
         AND consumed_at IS NULL
       FOR UPDATE`,
      [tokenHash]
    );
    if (!verification.rows[0]) {
      throw new ValidationError('Verificarea a expirat sau a fost deja folosită. Confirmați din nou datele de contact.');
    }

    const { channel, contact } = verification.rows[0] as {
      channel: 'email' | 'phone';
      contact: string;
    };
    const memberDigits = contact.replace(/\D/g, '');
    // Every active member listed with this contact, so the contact goes to one person only.
    // A member whose approved application gives another contact still counts, so it blocks
    // the others: which record is out of date is for the secretary to say, not the claimant.
    const memberResult = await client.query(
      `SELECT m.id, m.full_name, m.email, m.church_position, m.is_registered_member,
         (rr.id IS NULL OR ${
           channel === 'email'
             ? 'LOWER(BTRIM(rr.email)) = $1'
             : `REGEXP_REPLACE(rr.phone_number, '[^0-9]', '', 'g') = ANY($1::text[])`
         }) AS matches_application
       FROM members m
       LEFT JOIN LATERAL (
         SELECT rr.id, rr.email, rr.phone_number
         FROM registration_requests rr
         WHERE rr.member_id = m.id AND rr.status = 'approved'
         ORDER BY rr.reviewed_at DESC NULLS LAST, rr.id DESC
         LIMIT 1
       ) rr ON true
       WHERE m.deleted = false AND m.member_status = 'active' AND ${
         channel === 'email'
           ? 'LOWER(BTRIM(m.email)) = $1'
           : `REGEXP_REPLACE(m.phone_number, '[^0-9]', '', 'g') = ANY($1::text[])`
       }
       ORDER BY m.id
       FOR UPDATE OF m`,
      channel === 'email' ? [contact] : [phoneDigitVariants(contact)]
    );
    const rows = memberResult.rows as Array<{
      id: number;
      full_name: string;
      email: string | null;
      church_position: string | null;
      is_registered_member: boolean;
      matches_application: boolean;
    }>;
    if (rows.length === 0) {
      throw new ValidationError(nonMemberClaimMessage);
    }
    // Read accounts in a statement of its own, after the rows are locked: a claim that
    // committed while this one waited for the lock must count.
    const accounts = await client.query(
      'SELECT member_id FROM users WHERE member_id = ANY($1::int[])',
      [rows.map(row => row.id)]
    );
    const withAccount = new Set((accounts.rows as Array<{ member_id: number }>).map(row => row.member_id));
    const sharers = rows.map(row => ({ ...row, has_account: withAccount.has(row.id) }));

    const member = contactClaimant(sharers);
    if (member === 'shared') {
      throw new ValidationError(sharedContactMessage);
    }
    if (!member) {
      throw new ValidationError(sharers.length === 1 ? alreadyActivatedMessage : takenContactMessage);
    }
    if (!member.matches_application) {
      throw new ValidationError(sharers.length === 1 ? nonMemberClaimMessage : sharedContactMessage);
    }
    /** The account already using a login, if any, and whether a member is behind it. */
    const loginOwner = async (login: string) => {
      const taken = await client.query(
        'SELECT member_id FROM users WHERE LOWER(BTRIM(email)) = LOWER(BTRIM($1)) LIMIT 1',
        [login]
      );
      return taken.rows[0] as { member_id: number | null } | undefined;
    };

    // The login is the member's email when they may hold it, else the verified phone, else
    // (a dependent's earlier account already uses those) one built from the member's id.
    let emailForAccount = '';
    const memberEmail = member.email?.trim() && !isPlaceholderEmail(member.email.trim()) ? member.email.trim() : '';
    if (memberEmail) {
      if (channel === 'email') {
        emailForAccount = memberEmail;
      } else {
        const emailSharers = await client.query(
          `SELECT m.id, m.is_registered_member, EXISTS (SELECT 1 FROM users u WHERE u.member_id = m.id) AS has_account
           FROM members m
           WHERE m.deleted = false AND m.member_status = 'active' AND LOWER(BTRIM(m.email)) = LOWER($1)`,
          [memberEmail]
        );
        const emailClaimant = contactClaimant(
          emailSharers.rows as Array<{ id: number; is_registered_member: boolean; has_account: boolean }>
        );
        if (emailClaimant !== 'shared' && emailClaimant?.id === member.id) {
          emailForAccount = memberEmail;
        }
      }
    }
    const emailLogin = emailForAccount ? await loginOwner(emailForAccount) : undefined;
    if (emailLogin) {
      // An account with no member behind it already uses this email: it is this person's.
      if (emailLogin.member_id === null) throw new ValidationError(alreadyActivatedMessage);
      emailForAccount = '';
    }
    /** True when a placeholder with this local part exists under the current or the legacy domain. */
    const placeholderTaken = async (localPart: string) => {
      for (const login of placeholderEmailVariants(localPart)) {
        if (await loginOwner(login)) return true;
      }
      return false;
    };
    if (!emailForAccount && channel === 'phone' && !await placeholderTaken(memberDigits)) {
      emailForAccount = `${memberDigits}@${PLACEHOLDER_DOMAIN}`;
    }
    if (!emailForAccount) {
      if (await placeholderTaken(`membru${member.id}`)) throw new ValidationError(alreadyActivatedMessage);
      emailForAccount = `membru${member.id}@${PLACEHOLDER_DOMAIN}`;
    }

    return { ...member, emailForAccount, needsEmail: isPlaceholderEmail(emailForAccount) };
  }

  async checkClaimEligibility(verificationToken: string): Promise<{ name: string; needsEmail: boolean }> {
    if (!/^[0-9a-f]{64}$/i.test(verificationToken)) {
      throw new ValidationError('Verificați din nou datele de contact.');
    }

    const tokenHash = createHmac('sha256', config.publicCertificate.verificationSecret)
      .update(`token:${verificationToken}`)
      .digest('hex');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const member = await this.getEligibleMember(client, tokenHash);
      await client.query('COMMIT');
      return { name: member.full_name, needsEmail: member.needsEmail };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createAccountFromVerifiedContact(
    verificationToken: string,
    password: string,
    gdprConsent?: AccountClaimConsent,
    chosenEmail?: string
  ): Promise<{ email: string }> {
    const newEmail = chosenEmail?.trim().toLowerCase() || '';
    if (newEmail && (!EMAIL_PATTERN.test(newEmail) || isPlaceholderEmail(newEmail))) {
      throw new ValidationError('Adresa de email nu este validă.');
    }
    if (!/^[0-9a-f]{64}$/i.test(verificationToken)) {
      throw new ValidationError('Verificați din nou datele de contact.');
    }
    if (!gdprConsent || !gdprConsent.consentGiven) {
      throw new ValidationError('Trebuie să acceptați Politica de Confidențialitate și Termenii și Condițiile');
    }
    if (typeof password !== 'string' || password.length < 8) {
      throw new ValidationError('Parola trebuie să aibă minim 8 caractere');
    }

    const tokenHash = createHmac('sha256', config.publicCertificate.verificationSecret)
      .update(`token:${verificationToken}`)
      .digest('hex');
    const client = await pool.connect();
    let emailForAccount = '';
    let memberName = '';
    let memberId = 0;
    let userId = 0;

    try {
      await client.query('BEGIN');
      await setAuditActor(client, { userId: null, source: 'account_claim' });
      const member = await this.getEligibleMember(client, tokenHash);
      memberId = member.id;
      memberName = member.full_name;
      emailForAccount = member.emailForAccount;

      // Without a usable email the account gets a placeholder that stays out of the member file.
      if (member.needsEmail && newEmail) {
        const taken = await client.query('SELECT 1 FROM users WHERE LOWER(BTRIM(email)) = $1', [newEmail]);
        if (taken.rows[0]) {
          throw new ValidationError('Această adresă de email este folosită deja de alt cont. Alege altă adresă sau lasă câmpul gol.');
        }
        emailForAccount = newEmail;
        // A member file that shares a relative's email keeps it; only an empty one takes the new address.
        if (!member.email?.trim() || isPlaceholderEmail(member.email.trim())) {
          await client.query(
            'UPDATE members SET email = $1, updated_at = NOW() WHERE id = $2',
            [emailForAccount, memberId]
          );
        }
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const userResult = await client.query(
        `INSERT INTO users (email, password, member_id, is_active)
         VALUES ($1, $2, $3, true)
         RETURNING id`,
        [emailForAccount, hashedPassword, memberId]
      );
      userId = userResult.rows[0].id;

      await client.query(
        `UPDATE users SET
          gdpr_consent_given = true,
          gdpr_consent_date = CURRENT_TIMESTAMP,
          gdpr_consent_ip = $1,
          privacy_policy_version = $2,
          terms_version = $3
         WHERE id = $4`,
        [
          gdprConsent.ipAddress,
          gdprConsent.privacyPolicyVersion,
          gdprConsent.termsVersion,
          userId,
        ]
      );
      await assignClaimRoles(client, userId, member.church_position);
      await client.query(
        `UPDATE certificate_request_verifications
         SET consumed_at = CURRENT_TIMESTAMP
         WHERE verification_token_hash = $1 AND consumed_at IS NULL`,
        [tokenHash]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      // Another account for this member or login was created at the same moment.
      if ((error as { code?: string }).code === '23505') {
        throw new ValidationError(alreadyActivatedMessage);
      }
      throw error;
    } finally {
      client.release();
    }

    logger.info('Account claimed successfully', { memberId, email: emailForAccount });
    if (!isPlaceholderEmail(emailForAccount)) {
      void this.emailService.sendAccountWelcomeEmail(emailForAccount, memberName).catch(() => {
        logger.error('Account welcome notification could not be sent');
      });
    }

    return { email: emailForAccount };
  }
}
