import { ApprovalAlertRepository } from '../../repositories/ApprovalAlertRepository';
import { Logger } from '../../utils/logger';
import { dispatch } from './dispatch';
import { readRules } from './rules';

const logger = new Logger('LoginNotification');

/** Only interactive logins, never token refreshes or failed attempts. */
export async function notifyLogin(userId: number) {
  try {
    const { rules } = await readRules();
    const rule = rules.find(row => row.id === 'login')!;
    if (!rule.email && !rule.sms && !rule.push) return;
    const people = await new ApprovalAlertRepository().requester(userId);
    await dispatch(rule, people, {
      path: '/dashboard/profile', footer: rules.find(item => item.id === 'footer')!.message,
    });
  } catch {
    logger.error('Login notification could not be queued');
  }
}
