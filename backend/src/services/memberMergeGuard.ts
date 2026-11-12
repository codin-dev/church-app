import { PoolClient } from 'pg';
import { ValidationError } from '../utils/errors';

/**
 * The merge exists for one person entered twice, so it takes only a pair that the duplicates list shows:
 * the same first name, last name (any letter case) and birth date, as in DiagnosticsService.findDuplicateMembers.
 */
export async function assertDuplicatePair(client: PoolClient, keepMemberId: number, removeMemberId: number): Promise<void> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM members a JOIN members b
       ON LOWER(a.first_name) = LOWER(b.first_name)
      AND LOWER(a.last_name) = LOWER(b.last_name)
      AND a.birth_date IS NOT DISTINCT FROM b.birth_date
     WHERE a.id = $1 AND b.id = $2`,
    [keepMemberId, removeMemberId]
  );
  if (!rowCount) {
    throw new ValidationError('Se pot uni doar dublurile: același nume și aceeași dată de naștere.');
  }
}
