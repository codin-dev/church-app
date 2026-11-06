import type { SeedModule } from '../context';
import { addDays } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';

interface Log {
  by: 'admin' | 'secretar' | 'pastor'; type: 'email' | 'sms'; ago: number; recipients: number; failed: number;
  subject: string | null; message: string; filter: Record<string, unknown>;
}

const LOGS: Log[] = [
  { by: 'secretar', type: 'email', ago: 3, recipients: 118, failed: 2, subject: 'Program de duminică',
    message: 'Dragi frați și surori, duminică serviciul începe la ora 10:00. Vă așteptăm cu drag.', filter: { member_status: 'active' } },
  { by: 'pastor', type: 'email', ago: 12, recipients: 96, failed: 0, subject: 'Adunarea generală',
    message: 'Vă invităm la adunarea generală. Ordinea de zi este atașată la anunț.', filter: { member_status: 'active', is_registered_member: true } },
  { by: 'admin', type: 'sms', ago: 20, recipients: 64, failed: 1, subject: null,
    message: 'Reamintire: repetiția corului are loc joi seara, la ora 19:00.', filter: { age_min: 18, age_max: 65 } },
  { by: 'secretar', type: 'sms', ago: 41, recipients: 22, failed: 0, subject: null,
    message: 'Întâlnirea tinerilor se mută sâmbătă, la ora 18:00.', filter: { age_min: 16, age_max: 30 } },
  { by: 'secretar', type: 'email', ago: 75, recipients: 45, failed: 4, subject: 'Colectă pentru clădirea nouă',
    message: 'Mulțumim tuturor celor care au contribuit. Etapa următoare începe în curând.', filter: { member_status: 'active', gender: 'M' } },
];

/** A few sent messages (email and SMS) with the filters used, for the history on the communication screen. */
export const communicationModule: SeedModule = {
  name: 'communication',
  async run({ client, today, ids, log }) {
    for (const l of LOGS) {
      await client.query(
        `INSERT INTO communication_logs (sent_by, recipient_count, message_type, subject, message, sent_at, filter_criteria, attempted_count, failed_count)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$2,$8)`,
        [ids.users[ACCOUNT_INDEX[l.by]], l.recipients, l.type, l.subject, l.message, addDays(today, -l.ago), JSON.stringify(l.filter), l.failed]
      );
    }
    log(`communication: ${LOGS.length} mesaje trimise`);
  },
};
