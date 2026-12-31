import { DeliveryRejected, refusedBeforeSend } from '../utils/deliveryError';
import { createHash } from 'crypto';
import { queue } from '../repositories/NotificationQueueRepository';
import { formatted, readRules } from './notifications/rules';
import nodemailer, { Transporter } from 'nodemailer';
import { SettingsService } from './SettingsService';
import { config } from '../config/env';
import { EmailSettings, EmailSettingsService } from './EmailSettingsService';
import { verificationEmail, type VerificationPurpose } from '../utils/verificationMessages';
import { displayChurchName } from '../utils/churchName';

export interface EmailRecipient {
  id: number;
  email: string;
  full_name: string;
}

export interface EmailSendResult {
  sent: number;
  failed: number;
  skipped: number;
  failedEmails: string[];
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

export class EmailService {
  private settingsService: SettingsService;
  private emailSettingsService: EmailSettingsService;

  constructor() {
    this.settingsService = new SettingsService();
    this.emailSettingsService = new EmailSettingsService();
  }

  private async getTransport(): Promise<{ transporter: Transporter; from: string }> {
    const settings = await this.emailSettingsService.getSettings();
    const smtpSettings: EmailSettings = settings || {
      host: process.env.SMTP_HOST || (config.server.nodeEnv === 'development' ? 'smtp4dev' : config.email.smtpHost),
      port: parseInt(process.env.SMTP_PORT || (config.server.nodeEnv === 'development' ? '25' : String(config.email.smtpPort)), 10),
      secure: process.env.SMTP_SECURE === 'true',
      username: process.env.SMTP_USER || config.email.smtpUser,
      appPassword: process.env.SMTP_PASSWORD || '',
      senderName: await this.getChurchName(),
      senderEmail: process.env.SMTP_FROM_EMAIL || process.env.EMAIL_FROM || config.email.from,
    };

    if (!smtpSettings.username || !smtpSettings.appPassword) {
      throw new DeliveryRejected('Email delivery is not configured. Configure Gmail in administration settings.');
    }

    return {
      transporter: nodemailer.createTransport({
        host: smtpSettings.host,
        port: smtpSettings.port,
        secure: smtpSettings.secure,
        connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
        pool: true,
        maxConnections: 3,
        maxMessages: 100,
        auth: { user: smtpSettings.username, pass: smtpSettings.appPassword },
      }),
      from: `"${smtpSettings.senderName.replace(/[\r\n"\\]/g, '')}" <${smtpSettings.senderEmail}>`,
    };
  }

  private async send(
    to: string,
    subject: string,
    text: string,
    html?: string,
    headers?: Record<string, string>
  ): Promise<void> {
    const { transporter, from } = await this.getTransport();
    try {
      await transporter.sendMail({ from, to, subject, text, ...(html ? { html } : {}), ...(headers ? { headers } : {}) });
    } catch (error) {
      const { responseCode, command } = error as { responseCode?: number; command?: string };
      if (refusedBeforeSend(error) || (responseCode && responseCode >= 400 && responseCode < 600)
        || (command && ['CONN', 'AUTH', 'MAIL FROM', 'RCPT TO'].includes(command))) throw new DeliveryRejected();
      throw error;
    } finally {
      transporter.close();
    }
  }

  /** True when email settings exist to send with (nothing is sent to check). */
  async isConfigured(): Promise<boolean> {
    try {
      const { transporter } = await this.getTransport();
      transporter.close();
      return true;
    } catch {
      return false;
    }
  }

  /** One email with an HTML body and its plain-text part. */
  async sendHtmlEmail(to: string, subject: string, text: string, html: string): Promise<void> {
    await this.send(to, subject, text, html);
  }

  private async getChurchName(): Promise<string> {
    const churchName = await this.settingsService.getSetting('church_name');
    return displayChurchName(churchName);
  }

  async testConnection(testRecipient: string): Promise<void> {
    const { transporter, from } = await this.getTransport();
    try {
      const template = formatted((await readRules()).rules, 'testEmail');
      await transporter.verify();
      await transporter.sendMail({
        from,
        to: testRecipient,
        subject: template.subject,
        text: template.message,
      });
    } catch {
      throw new Error('Conexiunea Gmail nu a putut fi verificată sau mesajul de test nu a putut fi trimis.');
    } finally {
      transporter.close();
    }
  }

  async sendBulkMessage(
    recipients: EmailRecipient[],
    subject: string,
    message: string
  ): Promise<EmailSendResult> {
    let sent = 0;
    const failed = 0;
    let skipped = 0;
    const failedEmails: string[] = [];

    const eligibleRecipients = recipients.filter(recipient => {
      if (!recipient.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email)) {
        skipped++;
        return false;
      }
      return true;
    });
    if (eligibleRecipients.length === 0) return { sent, failed, skipped, failedEmails };

    const { rules } = await readRules();
    for (const recipient of eligibleRecipients) {
      const row = formatted(rules, 'broadcast', { name: recipient.full_name, title: subject, content: message });
      await queue.enqueue({ channel: 'email', ruleId: 'broadcast', memberId: recipient.id,
        to: recipient.email, subject: row.subject, text: row.message });
      sent++;
    }

    return { sent, failed, skipped, failedEmails };
  }

  private async queueAccountEmail(to: string, id: 'welcome' | 'changedPassword' | 'invite' | 'reset',
    name: string, link = '', validity = '', resetHash?: string) {
    const { rules } = await readRules();
    const { subject, message } = formatted(rules, id, { church: await this.getChurchName(), name, link, validity });
    const html = message.split('\n').map(line => {
      const safe = escapeHtml(line);
      if (link && line === link) return `<a href="${safe}">${safe}</a>`;
      return validity ? safe.replace(escapeHtml(validity), '<strong>' + escapeHtml(validity) + '</strong>') : safe;
    }).join('<br>');
    await queue.enqueue({ channel: 'email', to, subject, text: message, html, resetHash, ruleId: id }, { urgent: true });
  }

  async sendPasswordChangedEmail(to: string, userName: string): Promise<void> {
    await this.queueAccountEmail(to, 'changedPassword', userName);
  }

  async sendAccountWelcomeEmail(to: string, userName: string): Promise<void> {
    await this.queueAccountEmail(to, 'welcome', userName, new URL('/login', config.publicUrl.frontendUrl).href);
  }

  async sendRequestUpdate(to: string, subject: string, text: string): Promise<void> {
    await this.send(to, subject, text, `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`);
  }

  async sendCertificateVerificationCode(
    to: string,
    code: string,
    purpose: VerificationPurpose = 'certificate'
  ): Promise<void> {
    const { subject, text, html } = verificationEmail(await this.getChurchName(), code, purpose, (await readRules()).rules);
    await this.send(to, subject, text, html, {
      // Transactional, not bulk: no auto-replies, and not treated as a newsletter.
      'Auto-Submitted': 'auto-generated',
      'X-Auto-Response-Suppress': 'All',
    });
  }

  async sendPasswordResetEmail(
    to: string,
    resetToken: string,
    userName: string,
    options: { invitation: boolean; validForHours: number } = { invitation: false, validForHours: 1 }
  ): Promise<void> {
    const validity = options.validForHours % 24 === 0 ? `${options.validForHours / 24} zile` : options.validForHours === 1 ? '1 oră' : `${options.validForHours} ore`;
    const resetUrl = `${config.publicUrl.frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
    await this.queueAccountEmail(to, options.invitation ? 'invite' : 'reset', userName, resetUrl, validity,
      createHash('sha256').update(resetToken).digest('hex'));
  }
}
