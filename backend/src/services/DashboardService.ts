import { pool } from '../config/database';

export class DashboardService {
  async getStatistics() {
    const [
      registeredMembersResult,
      relativesResult,
      registrationsResult,
      certificatesResult,
      formerMembersResult,
      accountClaimsResult,
    ] = await Promise.all([
      pool.query("SELECT COUNT(*) as count FROM members WHERE deleted = false AND member_status = 'active' AND is_registered_member = true"),
      pool.query("SELECT COUNT(*) as count FROM members WHERE deleted = false AND member_status = 'active' AND is_registered_member = false"),
      pool.query("SELECT COUNT(*) as count FROM registration_requests WHERE status = 'pending'"),
      pool.query("SELECT COUNT(*) as count FROM certificate_requests WHERE status = 'pending'"),
      pool.query("SELECT COUNT(*) as count FROM members WHERE deleted = false AND member_status != 'active'"),
      pool.query("SELECT COUNT(*) as count FROM users WHERE approval_status = 'pending'"),
    ]);

    const registeredMembers = parseInt(registeredMembersResult.rows[0]?.count || '0');
    const relatives = parseInt(relativesResult.rows[0]?.count || '0');
    const totalMembers = registeredMembers + relatives;
    const pendingRegistrations = parseInt(registrationsResult.rows[0]?.count || '0');
    const pendingCertificates = parseInt(certificatesResult.rows[0]?.count || '0');
    const formerMembers = parseInt(formerMembersResult.rows[0]?.count || '0');
    const pendingAccountClaims = parseInt(accountClaimsResult.rows[0]?.count || '0');

    return {
      totalMembers,
      registeredMembers,
      relatives,
      pendingRegistrations,
      pendingCertificates,
      formerMembers,
      pendingAccountClaims,
      reportsGenerated: 0, // This would require a reports log table to track
    };
  }

  async getRecentActivity(limit: number = 10) {
    const result = await pool.query(
      `SELECT
        'registration' as type,
        id,
        first_name || ' ' || last_name as description,
        submitted_at as timestamp
      FROM registration_requests
      WHERE status = 'pending'
      UNION ALL
      SELECT
        'certificate' as type,
        cr.id,
        'Cerere adeverință: ' || cr.member_full_name as description,
        cr.requested_at as timestamp
      FROM certificate_requests cr
      WHERE cr.status = 'pending'
      UNION ALL
      SELECT
        'account_claim' as type,
        u.id,
        'Activare cont: ' || m.full_name as description,
        u.claim_requested_at as timestamp
      FROM users u
      JOIN members m ON m.id = u.member_id
      WHERE u.approval_status = 'pending'
      ORDER BY timestamp DESC
      LIMIT $1`,
      [limit]
    );

    return result.rows;
  }
}
