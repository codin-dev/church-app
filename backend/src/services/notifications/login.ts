import { ApprovalAlertRepository } from '../../repositories/ApprovalAlertRepository';
import { dispatch } from './dispatch';
import { readRules } from './rules';

/** Only interactive logins, never token refreshes or failed attempts. */
export async function notifyLogin(userId: number) {
  const { rules } = await readRules();
  const rule = rules.find(row => row.id === 'login')!;
  if (!rule.email && !rule.sms && !rule.push) return;
  const people = await new ApprovalAlertRepository().requester(userId);
  await dispatch(rule, people, {
    path: '/dashboard/profile', footer: rules.find(item => item.id === 'footer')!.message,
  });
}
