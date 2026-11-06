import type { SeedModule } from '../context';
import { addDays, iso } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';

type Category = 'furniture' | 'electronics' | 'musical_instruments' | 'kitchen' | 'office' | 'sound_light' | 'decoration' | 'books' | 'other';
type Condition = 'new' | 'good' | 'fair' | 'poor' | 'broken';
type Status = 'active' | 'stored' | 'defective' | 'sold' | 'donated' | 'lost' | 'written_off';

/** `path` = stările prin care a trecut obiectul după „active”, cu numărul de zile de la ultima schimbare până azi. */
interface Item {
  name: string; category: Category; price: number; condition: Condition; location: string;
  ageDays: number; path?: { status: Status; daysAgo: number; note: string }[]; deleted?: boolean;
}

const ITEMS: Item[] = [
  { name: 'Pian digital', category: 'musical_instruments', price: 6200, condition: 'good', location: 'Sala mare', ageDays: 900 },
  { name: 'Chitară acustică', category: 'musical_instruments', price: 850, condition: 'good', location: 'Sala mare', ageDays: 700 },
  { name: 'Chitară bas', category: 'musical_instruments', price: 1300, condition: 'good', location: 'Sala mare', ageDays: 640 },
  { name: 'Set de tobe', category: 'musical_instruments', price: 3400, condition: 'fair', location: 'Sala mare', ageDays: 1300 },
  { name: 'Orgă veche', category: 'musical_instruments', price: 2500, condition: 'poor', location: 'Magazie', ageDays: 3000,
    path: [{ status: 'stored', daysAgo: 600, note: 'Mutată în magazie după cumpărarea pianului digital.' }] },
  { name: 'Consolă de mixaj', category: 'sound_light', price: 4800, condition: 'good', location: 'Cabina de sunet', ageDays: 800 },
  { name: 'Boxe de scenă (pereche)', category: 'sound_light', price: 3900, condition: 'good', location: 'Sala mare', ageDays: 800 },
  { name: 'Microfon fără fir', category: 'sound_light', price: 750, condition: 'fair', location: 'Cabina de sunet', ageDays: 500,
    path: [{ status: 'defective', daysAgo: 45, note: 'Nu mai încarcă bateria.' }, { status: 'active', daysAgo: 12, note: 'Reparat și repus în folosință.' }] },
  { name: 'Microfon cu fir', category: 'sound_light', price: 280, condition: 'good', location: 'Cabina de sunet', ageDays: 1500 },
  { name: 'Proiector video', category: 'electronics', price: 2900, condition: 'good', location: 'Sala mare', ageDays: 620 },
  { name: 'Ecran de proiecție', category: 'electronics', price: 600, condition: 'good', location: 'Sala mare', ageDays: 620 },
  { name: 'Laptop secretariat', category: 'electronics', price: 3100, condition: 'good', location: 'Birou', ageDays: 400 },
  { name: 'Laptop vechi', category: 'electronics', price: 2200, condition: 'broken', location: 'Birou', ageDays: 2100,
    path: [{ status: 'defective', daysAgo: 300, note: 'Ecranul nu mai funcționează.' }, { status: 'written_off', daysAgo: 120, note: 'Casat, nu merită reparat.' }] },
  { name: 'Imprimantă multifuncțională', category: 'office', price: 950, condition: 'fair', location: 'Birou', ageDays: 950 },
  { name: 'Dulap de dosare', category: 'office', price: 700, condition: 'good', location: 'Birou', ageDays: 1800 },
  { name: 'Birou secretariat', category: 'furniture', price: 1200, condition: 'good', location: 'Birou', ageDays: 1700 },
  { name: 'Scaune pliante (set de 50)', category: 'furniture', price: 3750, condition: 'good', location: 'Sala mare', ageDays: 1100 },
  { name: 'Mese pliante (set de 10)', category: 'furniture', price: 2800, condition: 'good', location: 'Sala de mese', ageDays: 1100 },
  { name: 'Amvon', category: 'furniture', price: 1900, condition: 'good', location: 'Sala mare', ageDays: 2500 },
  { name: 'Canapea veche', category: 'furniture', price: 900, condition: 'poor', location: 'Magazie', ageDays: 2800,
    path: [{ status: 'donated', daysAgo: 200, note: 'Donată unei familii din comunitate.' }] },
  { name: 'Aragaz industrial', category: 'kitchen', price: 4200, condition: 'good', location: 'Bucătărie', ageDays: 750 },
  { name: 'Frigider', category: 'kitchen', price: 1800, condition: 'fair', location: 'Bucătărie', ageDays: 1400 },
  { name: 'Set de vase (50 de persoane)', category: 'kitchen', price: 1500, condition: 'good', location: 'Bucătărie', ageDays: 900 },
  { name: 'Urnă de cafea', category: 'kitchen', price: 480, condition: 'good', location: 'Bucătărie', ageDays: 300 },
  { name: 'Cuptor cu microunde', category: 'kitchen', price: 350, condition: 'new', location: 'Bucătărie', ageDays: 40 },
  { name: 'Candelabre', category: 'decoration', price: 1100, condition: 'good', location: 'Sala mare', ageDays: 2000 },
  { name: 'Decorațiuni de Crăciun', category: 'decoration', price: 800, condition: 'fair', location: 'Magazie', ageDays: 1200,
    path: [{ status: 'stored', daysAgo: 280, note: 'Depozitate după sărbători.' }] },
  { name: 'Biblii (set de 40)', category: 'books', price: 2000, condition: 'good', location: 'Sala mare', ageDays: 1000 },
  { name: 'Cărți de cântări', category: 'books', price: 1600, condition: 'fair', location: 'Sala mare', ageDays: 1900 },
  { name: 'Aparat foto', category: 'electronics', price: 2400, condition: 'good', location: 'Birou', ageDays: 480,
    path: [{ status: 'lost', daysAgo: 90, note: 'Dispărut după tabăra de vară.' }] },
  { name: 'Remorcă mică', category: 'other', price: 3500, condition: 'good', location: 'Curte', ageDays: 1600,
    path: [{ status: 'sold', daysAgo: 150, note: 'Vândută; banii merg la fondul clădirii.' }] },
  { name: 'Cort pentru tabără', category: 'other', price: 1900, condition: 'poor', location: 'Magazie', ageDays: 1500, deleted: true },
];

/** ~30 de obiecte de inventar cu istoric de stare (inițial „active”, apoi mutări/defecțiuni/vânzări) și jurnal de modificări. */
export const inventoryModule: SeedModule = {
  name: 'inventory',
  async run({ client, rng, today, ids, log }) {
    const adminUser = ids.users[ACCOUNT_INDEX.admin];
    const secretaryUser = ids.users[ACCOUNT_INDEX.secretar];
    const year = today.getFullYear();
    let history = 0;
    let changes = 0;
    const itemIds: number[] = [];

    for (const [i, item] of ITEMS.entries()) {
      const purchased = addDays(today, -item.ageDays);
      const last = item.path?.[item.path.length - 1];
      const finalStatus: Status = last?.status ?? 'active';
      const updatedAt = last ? addDays(today, -last.daysAgo) : purchased;
      const { rows } = await client.query(
        `INSERT INTO inventory_items (inventory_number, name, category, purchase_price, estimated_value, purchase_date, condition, status,
           location, description, notes, created_by, created_at, updated_by, updated_at, deleted, deleted_at, deleted_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
        [`INV-${year}-${String(i + 1).padStart(4, '0')}`, item.name, item.category, item.price,
          Math.round(item.price * (item.condition === 'new' ? 1 : item.condition === 'good' ? 0.7 : 0.4)), iso(purchased), item.condition,
          finalStatus, item.location, null, rng.chance(0.2) ? 'Verificat la ultimul inventar anual.' : null,
          adminUser, purchased, last ? secretaryUser : adminUser, updatedAt,
          item.deleted === true, item.deleted ? addDays(today, -20) : null, item.deleted ? adminUser : null]
      );
      const id: number = rows[0].id;
      itemIds.push(id);

      // Declanșatorul din baza de date scrie istoricul doar la UPDATE; aici îl scriem noi, cu date din trecut.
      await client.query(
        `INSERT INTO inventory_status_history (inventory_item_id, old_status, new_status, changed_by, changed_at, notes) VALUES ($1, NULL, 'active', $2, $3, 'Achiziție')`,
        [id, adminUser, purchased]
      );
      await client.query(
        `INSERT INTO inventory_change_log (inventory_item_id, action, changed_by, changed_at) VALUES ($1, 'created', $2, $3)`,
        [id, adminUser, purchased]
      );
      history++; changes++;
      let previous: Status = 'active';
      for (const step of item.path ?? []) {
        const when = addDays(today, -step.daysAgo);
        await client.query(
          `INSERT INTO inventory_status_history (inventory_item_id, old_status, new_status, changed_by, changed_at, notes) VALUES ($1,$2,$3,$4,$5,$6)`,
          [id, previous, step.status, secretaryUser, when, step.note]
        );
        await client.query(
          `INSERT INTO inventory_change_log (inventory_item_id, action, field_name, old_value, new_value, changed_by, changed_at)
           VALUES ($1, 'status_changed', 'status', $2, $3, $4, $5)`,
          [id, previous, step.status, secretaryUser, when]
        );
        previous = step.status;
        history++; changes++;
      }
      if (item.condition === 'poor' || item.condition === 'fair') {
        await client.query(
          `INSERT INTO inventory_change_log (inventory_item_id, action, field_name, old_value, new_value, changed_by, changed_at)
           VALUES ($1, 'updated', 'condition', 'good', $2, $3, $4)`,
          [id, item.condition, adminUser, addDays(today, -rng.int(30, 365))]
        );
        changes++;
      }
    }
    ids.inventory = itemIds;
    log(`inventory: ${itemIds.length} obiecte, ${history} schimbări de stare, ${changes} intrări în jurnal`);
  },
};
