import nodemailer, { Transporter } from 'nodemailer';
import { Logger } from '../utils/logger';
import { SettingsService } from './SettingsService';
import { config } from '../config/env';
import { EmailSettings, EmailSettingsService } from './EmailSettingsService';
import { verificationEmail, type VerificationPurpose } from '../utils/verificationMessages';
import { displayChurchName } from '../utils/churchName';

export const NOTIFICATION_FOOTER = 'Puteți schimba oricând cum primiți anunțurile din Profilul Meu → Notificări.';

const logger = new Logger('EmailService');

export interface EmailRecipient {
  id: number;
  email: string;
  fullName: string;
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
      throw new Error('Email delivery is not configured. Configure Gmail in administration settings.');
    }

    return {
      transporter: nodemailer.createTransport({
        host: smtpSettings.host,
        port: smtpSettings.port,
        secure: smtpSettings.secure,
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
      await transporter.verify();
      await transporter.sendMail({
        from,
        to: testRecipient,
        subject: 'Test conexiune email',
        text: 'Configurarea email a fost testată cu succes.',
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
    let failed = 0;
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

    const { transporter, from } = await this.getTransport();
    try {
      for (const recipient of eligibleRecipients) {
        const greeting = recipient.fullName ? `Bună, ${recipient.fullName},\n\n` : '';
        const text = `${greeting}${message}`;
        const html = `<p>${escapeHtml(greeting).replace(/\n/g, '<br>')}${escapeHtml(message).replace(/\n/g, '<br>')}</p>`;
        try {
          await transporter.sendMail({ from, to: recipient.email, subject, text, html });
          sent++;
        } catch {
          failed++;
          failedEmails.push(recipient.email);
        }
      }
    } finally {
      transporter.close();
    }

    return { sent, failed, skipped, failedEmails };
  }

  /** A notification the person can switch off; always ends with where to change that. */
  async sendNotificationEmail(to: string, subject: string, text: string): Promise<void> {
    const body = `${text}\n\n${NOTIFICATION_FOOTER}`;
    await this.send(to, subject, body, `<p>${escapeHtml(body).replace(/\n/g, '<br>')}</p>`);
  }

  async sendPasswordChangedEmail(to: string, userName: string): Promise<void> {
    const churchName = await this.getChurchName();
    await this.send(
      to,
      `Parola a fost schimbată - ${churchName}`,
      `Bună ${userName},\n\nParola contului tău a fost schimbată. Dacă nu ai făcut această modificare, contactează imediat un administrator.`,
      `<p>Bună ${escapeHtml(userName)},</p><p>Parola contului tău a fost schimbată. Dacă nu ai făcut această modificare, contactează imediat un administrator.</p>`
    );
  }

  async sendAccountWelcomeEmail(to: string, userName: string): Promise<void> {
    const churchName = await this.getChurchName();
    const loginUrl = `${config.publicUrl.frontendUrl}/login`;
    await this.send(
      to,
      `Bun venit la ${churchName}`,
      `Bună ${userName},\n\nContul tău pentru portalul ${churchName} a fost creat. Te poți autentifica aici: ${loginUrl}`,
      `<p>Bună ${escapeHtml(userName)},</p><p>Contul tău pentru portalul ${escapeHtml(churchName)} a fost creat.</p><p><a href="${escapeHtml(loginUrl)}">Autentifică-te în portal</a></p>`
    );
  }

  async sendRegistrationRequestConfirmation(to: string, userName: string): Promise<void> {
    const churchName = await this.getChurchName();
    const safeUserName = escapeHtml(userName);
    const message = `Am primit cererea ta de înscriere ca membru la ${churchName}. Aceasta este doar o cerere și nu creează un cont pe site-ul bisericii. Administratorii vor analiza solicitarea și te vor contacta.`;
    await this.send(
      to,
      `Confirmare cerere de înscriere ca membru - ${churchName}`,
      `Bună ${userName},\n\n${message}`,
      `<p>Bună ${safeUserName},</p><p>${escapeHtml(message)}</p>`
    );
  }

  async sendBaptismRequestConfirmation(to: string, userName: string): Promise<void> {
    const churchName = await this.getChurchName();
    const message = `Am primit cererea ta de botez. Un reprezentant al bisericii te va contacta pentru a discuta pașii următori, inclusiv cursurile de cateheză și stabilirea datei botezului.`;
    await this.send(
      to,
      `Confirmare cerere de botez - ${churchName}`,
      `Bună ${userName},\n\n${message}`,
      `<p>Bună ${escapeHtml(userName)},</p><p>${escapeHtml(message)}</p>`
    );
  }

  async sendCertificateReadyEmail(
    to: string,
    userName: string,
    certificateNumber: string | null
  ): Promise<void> {
    const churchName = await this.getChurchName();
    const requestsUrl = `${config.publicUrl.frontendUrl}/dashboard/requests`;
    const numberText = certificateNumber ? ` cu numărul ${certificateNumber}` : '';
    await this.send(
      to,
      'Adeverința ta este gata de descărcare',
      `Bună ${userName},\n\nAdeverința ta${numberText} a fost emisă și este disponibilă în secțiunea „Adeverințele mele” din portalul ${churchName}.\n\nDescarcă adeverința: ${requestsUrl}`,
      `<p>Bună ${escapeHtml(userName)},</p><p>Adeverința ta${escapeHtml(numberText)} a fost emisă și este disponibilă în secțiunea „Adeverințele mele” din portalul ${escapeHtml(churchName)}.</p><p><a href="${escapeHtml(requestsUrl)}">Descarcă adeverința</a></p>`
    );
  }

  async sendCertificateVerificationCode(
    to: string,
    code: string,
    purpose: VerificationPurpose = 'certificate'
  ): Promise<void> {
    const { subject, text, html } = verificationEmail(await this.getChurchName(), code, purpose);
    await this.send(to, subject, text, html, {
      // Transactional, not bulk: no auto-replies, and not treated as a newsletter.
      'Auto-Submitted': 'auto-generated',
      'X-Auto-Response-Suppress': 'All',
    });
  }

  async sendPublicCertificateRequestUpdate(
    to: string,
    reference: number,
    status: 'issued' | 'rejected',
    reason?: string
  ): Promise<void> {
    const churchName = await this.getChurchName();
    const statusText = status === 'issued'
      ? 'Cererea a fost aprobată, iar adeverința a fost emisă.'
      : `Cererea nu a putut fi aprobată. Motiv: ${reason || 'Vă rugăm să contactați secretariatul.'}`;
    const message = `${statusText}\n\nNumărul de referință: #${reference}. Pentru detalii sau pentru a ridica adeverința, contactați secretariatul bisericii.`;
    await this.send(
      to,
      `Actualizare cerere de adeverință - ${churchName}`,
      message,
      `<p>${escapeHtml(statusText)}</p><p>Numărul de referință: <strong>#${reference}</strong>.</p><p>Pentru detalii sau pentru a ridica adeverința, contactați secretariatul bisericii.</p>`
    );
  }

  async sendPasswordResetEmail(
    to: string,
    resetToken: string,
    userName: string,
    options: { invitation: boolean; validForHours: number } = { invitation: false, validForHours: 1 }
  ): Promise<void> {
    const validity = options.validForHours % 24 === 0 ? `${options.validForHours / 24} zile` : options.validForHours === 1 ? '1 oră' : `${options.validForHours} ore`;
    const resetUrl = `${config.publicUrl.frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
    const churchName = await this.getChurchName();
    const safeChurchName = escapeHtml(churchName);
    const safeUserName = escapeHtml(userName);
    const safeResetUrl = escapeHtml(resetUrl);

    const title = options.invitation ? 'Invitație în aplicația bisericii' : 'Resetare Parolă';
    const ignoreLine = options.invitation
      ? 'Dacă nu știi despre ce e vorba, te rugăm să ignori acest email'
      : 'Dacă nu ai solicitat resetarea parolei, te rugăm să ignori acest email';
    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: #2563eb; color: white; padding: 20px; text-align: center; }
            .content { background: #f9fafb; padding: 30px; }
            .button {
              display: inline-block;
              background: #2563eb;
              color: white;
              padding: 12px 30px;
              text-decoration: none;
              border-radius: 5px;
              margin: 20px 0;
            }
            .footer { text-align: center; margin-top: 30px; font-size: 12px; color: #6b7280; }
            .warning { background: #fef3c7; border-left: 4px solid #f59e0b; padding: 15px; margin: 20px 0; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>${safeChurchName}</h1>
            </div>
            <div class="content">
              <h2>${title}</h2>
              <p>Bună ${safeUserName},</p>
              <p>${options.invitation ? 'Ți-am creat un cont în aplicația bisericii.' : 'Am primit o cerere de resetare a parolei pentru contul tău.'}</p>
              <p>${options.invitation ? 'Ca să intri, alege-ți o parolă apăsând butonul de mai jos:' : 'Pentru a reseta parola, te rugăm să dai click pe butonul de mai jos:'}</p>
              <div style="text-align: center;">
                <a href="${safeResetUrl}" class="button">Resetează Parola</a>
              </div>
              <p>Sau copiază și lipește următorul link în browser:</p>
              <p style="word-break: break-all; color: #2563eb;">${safeResetUrl}</p>
              <div class="warning">
                <strong>⚠️ Important:</strong>
                <ul>
                  <li>Acest link este valabil timp de <strong>${validity}</strong></li>
                  <li>Poate fi folosit o singură dată</li>
                  <li>${ignoreLine}</li>
                </ul>
              </div>
              <p>Dacă întâmpini probleme, te rugăm să contactezi un administrator.</p>
            </div>
            <div class="footer">
              <p>Acest email a fost trimis automat. Te rugăm să nu răspunzi.</p>
              <p>&copy; ${new Date().getFullYear()} ${safeChurchName}. Toate drepturile rezervate.</p>
            </div>
          </div>
        </body>
      </html>
    `;

    const textContent = `
${title}

Bună ${userName},

${options.invitation ? 'Ți-am creat un cont în aplicația bisericii.' : 'Am primit o cerere de resetare a parolei pentru contul tău.'}

${options.invitation ? 'Ca să intri, alege-ți o parolă accesând următorul link:' : 'Pentru a reseta parola, accesează următorul link:'}
${resetUrl}

⚠️ Important:
- Acest link este valabil timp de ${validity}
- Poate fi folosit o singură dată
- ${ignoreLine}

Dacă întâmpini probleme, te rugăm să contactezi un administrator.

---
Acest email a fost trimis automat. Te rugăm să nu răspunzi.
© ${new Date().getFullYear()} ${churchName}. Toate drepturile rezervate.
    `;

    await this.send(to, `${title} - ${churchName}`, textContent, htmlContent);

    logger.info('Password reset email sent');
  }
}
