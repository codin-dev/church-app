import { db } from '../access/transaction';

export interface PushSubscriptionRow {
  id: number;
  user_id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushMemberFilters {
  gender?: 'M' | 'F';
  isRegistered?: boolean;
  minAge?: number;
  maxAge?: number;
}

/** Devices kept per user; the oldest are dropped beyond this. */
const MAX_DEVICES_PER_USER = 10;

// Same eligibility rules as the email recipients in Communication (active members, age by birth date).
const MEMBER_FILTER_SQL = `
  m.deleted = false
  AND m.member_status = 'active'
  AND u.is_active = true
  AND ($1::text IS NULL OR m.gender = $1)
  AND ($2::boolean IS NULL OR m.is_registered_member = $2)
  AND ($3::int IS NULL OR m.birth_date <= CURRENT_DATE - ($3 * INTERVAL '1 year'))
  AND ($4::int IS NULL OR m.birth_date > CURRENT_DATE - (($4 + 1) * INTERVAL '1 year'))`;

function filterParams(filters: PushMemberFilters) {
  return [filters.gender || null, filters.isRegistered ?? null, filters.minAge ?? null, filters.maxAge ?? null];
}

export class PushSubscriptionRepository {
  /**
   * Saves a device. A device already saved for another account moves only when the same browser
   * re-sends it (matching keys), so knowing someone's endpoint is not enough to take it over.
   */
  async upsert(userId: number, endpoint: string, p256dh: string, auth: string, userAgent: string | null): Promise<void> {
    await db().query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE
         SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
             user_agent = EXCLUDED.user_agent, last_seen_at = NOW()
       WHERE push_subscriptions.user_id = EXCLUDED.user_id
          OR (push_subscriptions.p256dh = EXCLUDED.p256dh AND push_subscriptions.auth = EXCLUDED.auth)`,
      [userId, endpoint, p256dh, auth, userAgent]
    );
    await db().query(
      `DELETE FROM push_subscriptions
       WHERE user_id = $1 AND id NOT IN (
         SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY last_seen_at DESC LIMIT $2
       )`,
      [userId, MAX_DEVICES_PER_USER]
    );
  }

  async deleteForUser(userId: number, endpoint: string): Promise<void> {
    await db().query('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [userId, endpoint]);
  }

  async deleteByEndpoints(endpoints: string[]): Promise<void> {
    if (endpoints.length === 0) return;
    await db().query('DELETE FROM push_subscriptions WHERE endpoint = ANY($1::text[])', [endpoints]);
  }

  async findByUserIds(userIds: number[]): Promise<PushSubscriptionRow[]> {
    if (userIds.length === 0) return [];
    const result = await db().query<PushSubscriptionRow>(
      `SELECT ps.id, ps.user_id, ps.endpoint, ps.p256dh, ps.auth
       FROM push_subscriptions ps
       JOIN users u ON u.id = ps.user_id AND u.is_active = true AND u.notify_push = true
       WHERE ps.user_id = ANY($1::int[])`,
      [userIds]
    );
    return result.rows;
  }

  async findUserIdsWithPermission(permission: string): Promise<number[]> {
    const result = await db().query<{ user_id: number }>(
      `SELECT DISTINCT ur.user_id
       FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       JOIN permissions p ON p.id = rp.permission_id
       JOIN users u ON u.id = ur.user_id AND u.is_active = true
       WHERE p.name = $1`,
      [permission]
    );
    return result.rows.map(row => row.user_id);
  }

  async findUserIdsByMemberIds(memberIds: number[]): Promise<Map<number, number[]>> {
    const byMember = new Map<number, number[]>();
    if (memberIds.length === 0) return byMember;
    const result = await db().query<{ id: number; member_id: number }>(
      `SELECT u.id, u.member_id
       FROM users u
       JOIN members m ON m.id = u.member_id AND m.deleted = false AND m.member_status = 'active'
       WHERE u.member_id = ANY($1::int[]) AND u.is_active = true`,
      [memberIds]
    );
    for (const row of result.rows) {
      byMember.set(row.member_id, [...(byMember.get(row.member_id) || []), row.id]);
    }
    return byMember;
  }

  /** Accounts of active members (matching the filters) that have at least one device subscribed. */
  async findSubscribedUserIdsForMembers(filters: PushMemberFilters): Promise<number[]> {
    const result = await db().query<{ user_id: number }>(
      `SELECT DISTINCT u.id AS user_id
       FROM members m
       JOIN users u ON u.member_id = m.id AND u.notify_push = true
       JOIN push_subscriptions ps ON ps.user_id = u.id
       WHERE ${MEMBER_FILTER_SQL}`,
      filterParams(filters)
    );
    return result.rows.map(row => row.user_id);
  }
}
