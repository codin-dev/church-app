import crypto from 'crypto';
import { pool } from '../config/database';
import { ValidationError } from '../utils/errors';

export interface EmailSettingsInput {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  appPassword?: string;
  senderName: string;
  senderEmail: string;
}

export interface EmailSettings extends Omit<EmailSettingsInput, 'appPassword'> {
  appPassword: string;
}

export interface PublicEmailSettings extends Omit<EmailSettings, 'appPassword'> {
  appPasswordConfigured: boolean;
}

/** The format of the email encryption key: 64 hexadecimal characters (32 bytes). */
export const EMAIL_KEY_FORMAT = /^[a-f\d]{64}$/i;

function getEncryptionKey(): Buffer {
  const configuredKey = process.env.EMAIL_SETTINGS_ENCRYPTION_KEY || '';
  if (!EMAIL_KEY_FORMAT.test(configuredKey)) {
    throw new Error('EMAIL_SETTINGS_ENCRYPTION_KEY must be a 64-character hexadecimal key');
  }
  return Buffer.from(configuredKey, 'hex');
}

export function encryptEmailPassword(password: string, key = getEncryptionKey()): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptEmailPassword(value: string, key = getEncryptionKey()): string {
  const [ivHex, tagHex, encryptedHex] = value.split(':');
  if (!ivHex || !tagHex || !encryptedHex) {
    throw new Error('Stored email credential has an invalid format');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

export class EmailSettingsService {
  async getSettings(): Promise<EmailSettings | null> {
    const result = await pool.query(
      `SELECT host, port, secure, username, password_encrypted, sender_name, sender_email
       FROM email_settings WHERE id = 1`
    );
    const row = result.rows[0];
    if (!row) return null;

    return {
      host: row.host,
      port: row.port,
      secure: row.secure,
      username: row.username,
      appPassword: decryptEmailPassword(row.password_encrypted),
      senderName: row.sender_name,
      senderEmail: row.sender_email,
    };
  }

  async getPublicSettings(): Promise<PublicEmailSettings | null> {
    const settings = await this.getSettings();
    if (!settings) return null;
    const { appPassword, ...publicSettings } = settings;
    return { ...publicSettings, appPasswordConfigured: Boolean(appPassword) };
  }

  async save(settings: EmailSettingsInput, userId: number): Promise<PublicEmailSettings> {
    const host = settings.host.trim();
    const username = settings.username.trim();
    const senderName = settings.senderName.trim();
    const senderEmail = settings.senderEmail.trim();
    if (!host || !username || !senderName || !senderEmail) {
      throw new ValidationError('Completați toate câmpurile obligatorii.');
    }
    const atIndex = senderEmail.indexOf('@');
    const domain = senderEmail.slice(atIndex + 1);
    if (
      atIndex <= 0
      || atIndex !== senderEmail.lastIndexOf('@')
      || !domain.includes('.')
      || domain.startsWith('.')
      || domain.endsWith('.')
      || /\s/.test(senderEmail)
    ) {
      throw new ValidationError('Adresa expeditorului nu este validă.');
    }

    const existing = await pool.query(
      'SELECT password_encrypted FROM email_settings WHERE id = 1'
    );
    const appPassword = settings.appPassword?.trim();
    if (!appPassword && !existing.rows[0]?.password_encrypted) {
      throw new ValidationError('Introduceți parola de aplicație Gmail.');
    }
    const passwordEncrypted = appPassword
      ? encryptEmailPassword(appPassword)
      : existing.rows[0].password_encrypted;

    await pool.query(
      `INSERT INTO email_settings
         (id, host, port, secure, username, password_encrypted, sender_name, sender_email, updated_by)
       VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         host = EXCLUDED.host,
         port = EXCLUDED.port,
         secure = EXCLUDED.secure,
         username = EXCLUDED.username,
         password_encrypted = EXCLUDED.password_encrypted,
         sender_name = EXCLUDED.sender_name,
         sender_email = EXCLUDED.sender_email,
         updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP`,
      [host, settings.port, settings.secure, username, passwordEncrypted, senderName, senderEmail, userId]
    );

    const saved = await this.getPublicSettings();
    if (!saved) throw new Error('Email settings could not be read after saving');
    return saved;
  }
}
