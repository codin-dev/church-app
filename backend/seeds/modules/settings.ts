import type { SeedModule } from '../context';
import { StarterTemplateService } from '../../src/services/StarterTemplateService';

// Fictitious data; the IBAN is an example one, it belongs to no real account.
const SETTINGS: Record<string, string> = {
  church_name: 'Biserica Exemplu (date fictive)',
  church_address: 'Str. Exemplului nr. 1, Oraș Fictiv, România',
  church_email: 'contact@local.test',
  church_phone: '0700 000 000',
  church_iban: 'RO49 AAAA 1B31 0075 9384 0000',
  church_iban_note: 'IBAN de exemplu (fictiv), folosit doar în dezvoltarea locală.',
};

// email_settings and sms_settings stay untouched: no real keys locally.
export const settingsModule: SeedModule = {
  name: 'settings',
  async run({ client, log }) {
    for (const [key, value] of Object.entries(SETTINGS)) {
      await client.query(
        `INSERT INTO church_settings (setting_key, setting_value, updated_at)
         VALUES ($1, $2, CURRENT_TIMESTAMP)
         ON CONFLICT (setting_key)
         DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = CURRENT_TIMESTAMP`,
        [key, value]
      );
    }
    await client.query('INSERT INTO church_location_publication DEFAULT VALUES ON CONFLICT DO NOTHING');
    log(`church_settings: ${Object.keys(SETTINGS).length} chei`);

    // The fake data covers every feature: servant types, terms, commitments and the texts of the Pentecostal template
    // (migration 080 leaves a fresh database neutral; the template is applied on top of it)
    await new StarterTemplateService().apply('pentecostal', client);
    log('șablon de pornire: pentecostal (tipuri de slujitori, termeni, angajamente, modele de adeverințe și scrisori)');
  },
};
