import { db } from '../access/transaction';

export const ALERT_KEY = 'approval_alerts';
export interface Approver {
  id: number;
  email: string | null;
  phone: string | null;
  push: boolean;
}

export class ApprovalAlertRepository {
  async read(): Promise<string | undefined> {
    const result = await db().query('SELECT setting_value FROM church_settings WHERE setting_key = $1', [ALERT_KEY]);
    return result.rows[0]?.setting_value;
  }

  async requester(userId: number): Promise<Approver[]> {
    const result = await db().query<Approver>(
      `SELECT u.id, u.notify_push AS push, CASE WHEN u.notify_email THEN u.email END AS email,
              CASE WHEN u.notify_sms THEN m.phone_number END AS phone
       FROM users u
       LEFT JOIN members m ON m.id = u.member_id AND NOT m.deleted AND m.member_status = 'active'
       WHERE u.id = $1 AND u.is_active AND u.approval_status = 'approved'`, [userId]);
    return result.rows;
  }

  async approvers(permission: string): Promise<Approver[]> {
    const result = await db().query<Approver>(
      `SELECT DISTINCT u.id, u.notify_push AS push,
              CASE WHEN u.notify_email THEN u.email END AS email,
              CASE WHEN u.notify_sms THEN m.phone_number END AS phone
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = ur.role_id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       LEFT JOIN members m ON m.id = u.member_id AND NOT m.deleted AND m.member_status = 'active'
       WHERE u.is_active AND u.approval_status = 'approved' AND (r.name = 'admin' OR p.name = $1)`, [permission]);
    return result.rows;
  }
}
