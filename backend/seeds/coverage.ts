import { prepareConnectionEnv, createPool } from './connection';

/** Tables intentionally left empty: table -> reason. A new table without a seed must be added here with a reason. */
export const INTENTIONALLY_EMPTY: Record<string, string> = {
  personal_unavailabilities: "created by members from their own accounts",
  schedule_coordinators: "designated by schedule managers",
  notification_queue: "created only for pending deliveries and retry history",
  notification_windows: "created on demand for approval notification grouping",
  geocoding_batches: 'created only when staff request an address comparison',
  geocoding_jobs: 'queued by address triggers for active members with a locality, drained by the optional geocoder',
  member_locations: 'populated only when a current address is located or confirmed',
  pgmigrations: 'evidența migrațiilor (gestionată de migrate.ts)',
  local_dev_marker: 'creat de seed; conține un rând doar după reset, nu e date de domeniu',
  app_version_history: 'written at startup when the running version changes',
  release_notice_seen: 'written when an administrator or secretary closes a release notice',
  refresh_tokens: 'tokenuri de sesiune, create la autentificare',
  password_reset_tokens: 'tokenuri temporare, create la resetarea parolei',
  webauthn_challenges: 'provocări temporare WebAuthn, create la autentificare',
  webauthn_credentials: 'chei de acces înregistrate de utilizatori din browser',
  public_api_rate_limits: 'contoare de limitare a cererilor publice, create la rulare',
  certificate_request_verifications: 'coduri de verificare trimise la cererile publice',
  ai_chat_messages: 'istoricul conversațiilor cu AI, creat din interfață',
  singing_ai_messages: 'istoricul conversațiilor cu AI, creat din interfață',
  secretariat_reports: 'necesită fișiere PPTX generate/încărcate',
  documents: 'necesită fișiere pe disc',
  certificates: 'necesită PDF-uri generate pe disc (cererile din seed rămân în așteptare, aprobate sau respinse)',
  email_settings: 'fără chei reale în local',
  sms_settings: 'fără chei reale în local',
  confidential_access_log: 'se scrie când pastorul schimbă cine vede scrisorile confidențiale',
  confidential_letter_reads: 'se scrie când cineva deschide o scrisoare confidențială',
  confidential_letter_readers: 'lista o completează pastorul din pagina Scrisori',
  letters: 'scrisorile se creează din interfață; cele emise necesită PDF-uri generate pe disc (tipul inițial vine din migrația 072)',
  app_keys: 'generated at start',
  schedule_notification_log: 'filled only by sent schedule notifications',
  push_subscriptions: 'abonamente la notificări, create din browser când utilizatorul le permite',
  oidc_payloads: 'short-lived login state, created only by real logins',
  oidc_clients: 'filled only when an administrator connects a songs hub',
};

async function main(): Promise<void> {
  prepareConnectionEnv();
  const pool = createPool();
  try {
    const tables = await pool.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
    );
    const missing: string[] = [];
    for (const { tablename } of tables.rows) {
      if (tablename in INTENTIONALLY_EMPTY) continue;
      const { rows } = await pool.query(
        `SELECT EXISTS (SELECT 1 FROM "${tablename}") AS has_rows`
      );
      if (!rows[0].has_rows) missing.push(tablename);
    }
    if (missing.length === 0) {
      console.log('✅ Toate tabelele au date de seed sau sunt goale intenționat.');
      return;
    }
    console.log(`❌ ${missing.length} tabele goale, fără seed și fără motiv în INTENTIONALLY_EMPTY:`);
    for (const t of missing) console.log(`   - ${t}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error(`❌ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
