import { AuditActor, withAuditActor } from '../audit/actor';
import { isPlaceholderEmail } from '../access/format';
import { Channel, MemberContactRow, MemberUpdateRequestRepository } from '../repositories/MemberUpdateRequestRepository';
import { contactClaimant, phoneDigitVariants } from '../utils/contactOwner';
import { displayChurchName } from '../utils/churchName';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { smsService } from '../utils/smsService';
import { EmailService } from './EmailService';
import { MemberTagService } from './MemberTagService';
import { MemberUpdateRequestTemplateService, siteLinks } from './MemberUpdateRequestTemplateService';
import { SettingsService } from './SettingsService';
import { UpdateRequestValues, renderEmail, renderShort, whatsappNumber, whatsappUrl } from './updateRequestText';

export type { Channel };

/**
 * A data update request sent from a member's record: SMS and email go out from the app, WhatsApp opens on
 * the sender's device. See docs/superpowers/specs/2026-11-16-member-update-request-design.md.
 */
export interface UpdateRequestContext {
  variant: 'no_account' | 'with_account';
  /** Why nothing can be sent yet (the secretary is missing), or null */
  blocked: string | null;
  channels: Array<{ channel: Channel; available: boolean; reason: string | null }>;
  warnings: string[];
  shortText: string;
  email: { subject: string; html: string } | null;
  whatsappUrl: string | null;
  lastRequest: { sentAt: string; channels: Channel[] } | null;
}

export type ChannelResult = 'sent' | 'opened' | 'failed';

const CHANNEL_NAMES: Record<Channel, string> = { sms: 'SMS', email: 'Email', whatsapp: 'WhatsApp' };

const NO_SECRETARY = 'Alegeți secretarul în Slujitori biserică → Semnatari documente, apoi trimiteți cererea.';
const SECRETARY_WITHOUT_PHONE = 'Secretarul ales nu are telefon în fișă. Completați-l, apoi trimiteți cererea.';
const CANNOT_CLAIM = 'Cu datele de contact din fișă, membrul nu își poate activa singur contul (de exemplu, telefonul este al unui părinte). Puteți trimite cererea, dar va avea nevoie de ajutor.';
const ACCOUNT_PENDING = 'Contul membrului așteaptă aprobarea. Aprobați-l înainte, ca să poată intra în cont.';
const ACCOUNT_OFF = 'Contul membrului este dezactivat. Activați-l înainte, ca să poată intra în cont.';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const logger = new Logger('MemberUpdateRequestService');

/** The member's email when it can receive mail: not a placeholder, shaped like an address */
function usableEmail(email: string | null): string | null {
  const clean = email?.trim() ?? '';
  return clean && EMAIL_PATTERN.test(clean) && !isPlaceholderEmail(clean) ? clean : null;
}

const usablePhone = (phone: string | null): string | null => (phone && whatsappNumber(phone) ? phone.trim() : null);

interface Prepared {
  context: UpdateRequestContext;
  member: MemberContactRow;
  email: { to: string; subject: string; html: string; text: string } | null;
}

export class MemberUpdateRequestService {
  private repository = new MemberUpdateRequestRepository();
  private templates = new MemberUpdateRequestTemplateService();
  private settingsService = new SettingsService();
  private emailService = new EmailService();
  private tags = new MemberTagService();

  async context(memberId: number): Promise<UpdateRequestContext> {
    return (await this.prepare(memberId)).context;
  }

  async send(memberId: number, channels: Channel[], actor: AuditActor): Promise<{
    results: Partial<Record<Channel, ChannelResult>>; tagged: boolean; recorded: boolean;
  }> {
    const { context, member, email } = await this.prepare(memberId);
    if (context.blocked) throw new ValidationError(context.blocked);
    const wanted = [...new Set(channels)];
    if (wanted.length === 0) throw new ValidationError('Alegeți cel puțin un canal');
    for (const channel of wanted) {
      if (!context.channels.some(c => c.channel === channel && c.available)) {
        throw new ValidationError(`Canal indisponibil: ${CHANNEL_NAMES[channel] ?? channel}`);
      }
    }

    const results: Partial<Record<Channel, ChannelResult>> = {};
    for (const channel of wanted) {
      if (channel === 'whatsapp') {
        results.whatsapp = 'opened';
      } else if (channel === 'sms') {
        // International form: the providers take the number as given (0722… would go out as +0722…)
        const to = `+${whatsappNumber(member.phone_number!)}`;
        results.sms = (await smsService.sendMessage(to, context.shortText)) ? 'sent' : 'failed';
      } else {
        try {
          await this.emailService.sendHtmlEmail(email!.to, email!.subject, email!.text, email!.html);
          results.email = 'sent';
        } catch (error) {
          logger.error('Update request email failed', error as Error, { memberId });
          results.email = 'failed';
        }
      }
    }

    const done = wanted.filter(channel => results[channel] !== 'failed');
    if (done.length === 0) return { results, tagged: false, recorded: false };
    try {
      await withAuditActor(actor, async client => {
        await this.repository.record(memberId, done, actor.userId, client);
        await this.tags.addSystemTag(memberId, 'needs_update', actor, client);
      });
    } catch (error) {
      // The messages are already out: answering with an error would make the sender try again and send twice
      logger.error('Update request delivered but not recorded', error as Error, { memberId, channels: done });
      return { results, tagged: false, recorded: false };
    }
    return { results, tagged: true, recorded: true };
  }

  private async prepare(memberId: number): Promise<Prepared> {
    const member = await this.repository.findMember(memberId);
    if (!member) throw new NotFoundError('Membrul nu există');
    const settings = await this.settingsService.getSettings();
    const secretary = settings.secretary_member_id
      ? await this.repository.findMember(Number(settings.secretary_member_id))
      : null;
    const blocked = !secretary ? NO_SECRETARY : !secretary.phone_number?.trim() ? SECRETARY_WITHOUT_PHONE : null;

    const account = await this.repository.accountOf(memberId);
    const variant = account ? 'with_account' : 'no_account';
    const phone = usablePhone(member.phone_number);
    const emailAddress = usableEmail(member.email);

    const values: UpdateRequestValues = {
      prenume: member.first_name?.trim() || member.full_name?.trim() || '',
      nume: member.full_name?.trim() ?? '',
      biserica: displayChurchName(settings.church_name),
      ...siteLinks(),
      secretar_nume: secretary ? [secretary.first_name, secretary.last_name].filter(Boolean).join(' ').trim() : '',
      secretar_telefon: secretary?.phone_number?.trim() ?? '',
    };
    const shortText = renderShort((await this.templates.get(`short_${variant}`)).body, values);
    let email: Prepared['email'] = null;
    if (emailAddress) {
      const template = await this.templates.get(`email_${variant}`);
      email = { to: emailAddress, ...renderEmail(template.subject ?? '', template.body, values) };
    }

    const channels: UpdateRequestContext['channels'] = [];
    if (phone) {
      channels.push({ channel: 'whatsapp', available: true, reason: null });
      const ready = await smsService.isReady();
      channels.push({ channel: 'sms', available: ready, reason: ready ? null : 'SMS-ul nu este configurat (Setări → SMS).' });
    }
    if (emailAddress) {
      const ready = await this.emailService.isConfigured();
      channels.push({ channel: 'email', available: ready, reason: ready ? null : 'Emailul nu este configurat (Setări → Email).' });
    }

    const warnings: string[] = [];
    if (!account && (phone || emailAddress) && !(await this.canClaim(memberId, phone, emailAddress))) warnings.push(CANNOT_CLAIM);
    if (account?.approval_status === 'pending') warnings.push(ACCOUNT_PENDING);
    else if (account && !account.is_active) warnings.push(ACCOUNT_OFF);

    return {
      member,
      email,
      context: {
        variant,
        blocked,
        channels,
        warnings,
        shortText,
        email: email ? { subject: email.subject, html: email.html } : null,
        whatsappUrl: phone ? whatsappUrl(phone, shortText) : null,
        lastRequest: await this.repository.lastRequest(memberId),
      },
    };
  }

  /** True when one of the contacts on the record lets this member activate an account (see contactClaimant) */
  private async canClaim(memberId: number, phone: string | null, email: string | null): Promise<boolean> {
    const owns = (claimant: ReturnType<typeof contactClaimant>) => claimant !== 'shared' && claimant?.id === memberId;
    if (phone && owns(contactClaimant(await this.repository.phoneSharers(phoneDigitVariants(phone))))) return true;
    if (email && owns(contactClaimant(await this.repository.emailSharers(email)))) return true;
    return false;
  }
}

