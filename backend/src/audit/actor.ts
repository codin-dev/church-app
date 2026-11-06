import { PoolClient } from 'pg';
import { inTransaction } from '../access/transaction';

/** Where a change came from, when it is not a plain edit of the record. Read back by the history view. */
export type AuditSource =
  | 'profile' | 'import' | 'registration' | 'account_claim' | 'phone_cleanup'
  | 'diagnostics' | 'certificate' | 'cascade_transfer' | 'family' | 'church_servants' | 'migration'
  | 'ai_assistant' | 'registry';

export interface AuditActor {
  userId: number | null;
  source?: AuditSource;
}

/**
 * Names the actor for every audited write in the current transaction (read by the
 * audit triggers, see migration 057). Transaction-local, so pooled connections never
 * carry it over to the next request.
 */
export async function setAuditActor(client: PoolClient, actor: AuditActor): Promise<void> {
  await client.query(
    `SELECT set_config('app.actor_user_id', $1, true), set_config('app.audit_source', $2, true)`,
    [actor.userId === null ? '' : String(actor.userId), actor.source ?? '']
  );
}

/** Runs `work` in a transaction whose audited writes are attributed to `actor`. */
export function withAuditActor<T>(actor: AuditActor, work: (client: PoolClient) => Promise<T>): Promise<T> {
  return inTransaction(async client => {
    await setAuditActor(client, actor);
    return work(client);
  });
}
