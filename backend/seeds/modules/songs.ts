import type { SeedModule } from '../context';
import { addDays, iso, sundayOnOrBefore } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';
import { fakePerson } from '../names';

/** Fictitious titles (no real lyrics). The first part of the list also gets a sample ChordPro source. */
const TITLES: string[] = [
  'Pe malul liniștii', 'Lumina de la fereastră', 'Poarta dimineții', 'Drumul spre casă', 'Izvor de pace',
  'Cântec pentru seară', 'Ușa deschisă', 'Pașii pe nisip', 'Lampa din tindă', 'Grădina tăcută',
  'Vântul de toamnă', 'Podul de lemn', 'Stele peste câmp', 'Pâinea de dimineață', 'Casa de pe deal',
  'Clopotul îndepărtat', 'Cărarea îngustă', 'Apa limpede', 'Seara blândă', 'Ceasul de rugăciune',
  'Fântâna veche', 'Cântă, vale!', 'Mantia de lumină', 'Ploaie de vară', 'Tren spre răsărit',
  'Barca mică', 'Focul din sobă', 'Masa întinsă', 'Strigăt de bucurie', 'Mulțumire de toamnă',
  'Colindul din prag', 'Steaua de pe acoperiș', 'Noapte de iarnă', 'Zăpada care tace', 'Vești de sărbătoare',
  'Dimineața de Paște', 'Mormântul gol', 'Primăvară în suflet', 'Floarea de cireș', 'Ziua învierii',
  'Cântecul copiilor', 'Mâini mici', 'Jocul din curte', 'Culorile curcubeului', 'Ghiozdanul nou',
  'Tinerii la drum', 'Tabăra de vară', 'Foc de tabără', 'Rucsacul plin', 'Cer deschis',
  'Spre cei de departe', 'Vestea bună', 'Felinarul pe uliță', 'Porți deschise', 'Mulțimea la poartă',
  'Pâine și vin', 'Cina de seară', 'Lumânarea mică', 'Rugăciunea de la prânz',
];

const KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'Bb', 'Em', 'Am', 'Dm'];
const TEMPOS = ['Lent', 'Moderat', 'Vioi'];
const SIGNATURES = ['4/4', '4/4', '3/4', '6/8'];

interface PlaylistPlan { name: string; sundayOffset: number; active?: boolean; archived?: boolean; notes?: string }

const PLAYLISTS: PlaylistPlan[] = [
  { name: 'Serviciu duminică dimineața', sundayOffset: -28, archived: true },
  { name: 'Serviciu duminică dimineața', sundayOffset: -21, archived: true },
  { name: 'Serviciu de Cină', sundayOffset: -14, archived: true, notes: 'Cântări de liniște pentru Cina Domnului.' },
  { name: 'Serviciu duminică dimineața', sundayOffset: -7, archived: true },
  { name: 'Serviciu duminică dimineața', sundayOffset: 0, active: true, notes: 'Lista activă a serviciului de duminică.' },
  { name: 'Serviciu de seară', sundayOffset: 7 },
  { name: 'Serviciu de tineret', sundayOffset: 14 },
];

function chordPro(title: string, key: string): string {
  return `{title: ${title}}\n{key: ${key}}\n\n[${key}]Versuri fictive de [F]probă,\n[G]scrise doar pentru [${key}]dezvoltare.\n`;
}

/** Fictitious songs in the categories from the migrations (~60), plus service lists (one active) with songs. Publishes `ids.songs` and `ids.playlists`. */
export const songsModule: SeedModule = {
  name: 'songs',
  async run({ client, rng, today, ids, log }) {
    const adminUser = ids.users[ACCOUNT_INDEX.admin];
    const singerUser = ids.users[ACCOUNT_INDEX.cantaret];
    const { rows: categories } = await client.query('SELECT id FROM song_categories ORDER BY id');
    const categoryIds: number[] = categories.map(r => r.id);

    const songIds: number[] = [];
    for (const [i, title] of TITLES.entries()) {
      const key = rng.pick(KEYS);
      const author = fakePerson(rng, rng.chance(0.5) ? 'male' : 'female').fullName;
      const added = addDays(today, -rng.int(5, 700));
      // The last song is soft-deleted (the trash in the interface).
      const deleted = i === TITLES.length - 1;
      const { rows } = await client.query(
        `INSERT INTO songs (title, number, original_key, tempo, time_signature, category_id, notes, author, copyright,
           created_by, created_at, chordpro_source, deleted, deleted_at, deleted_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Cântec fictiv, fără drepturi de autor', $9, $10, $11, $12, $13, $14) RETURNING id`,
        [title, String(i + 1), key, rng.pick(TEMPOS), rng.pick(SIGNATURES), rng.pick(categoryIds),
          rng.chance(0.2) ? 'Se cântă în doi, cu refren repetat.' : null, author, adminUser, added,
          i < 12 ? chordPro(title, key) : null, deleted, deleted ? addDays(today, -3) : null, deleted ? adminUser : null]
      );
      songIds.push(rows[0].id);
    }
    const liveSongs = songIds.slice(0, -1);

    const sunday = sundayOnOrBefore(today);
    const playlistIds: number[] = [];
    let entries = 0;
    for (const plan of PLAYLISTS) {
      const date = addDays(sunday, plan.sundayOffset);
      const { rows } = await client.query(
        `INSERT INTO service_playlists (name, service_date, is_active, notes, created_by, created_at, archived_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [`${plan.name} - ${iso(date)}`, iso(date), plan.active === true, plan.notes ?? null,
          rng.chance(0.5) ? adminUser : singerUser, addDays(date, -5), plan.archived ? addDays(date, 1) : null]
      );
      playlistIds.push(rows[0].id);
      const chosen = rng.shuffle(liveSongs).slice(0, rng.int(4, 7));
      for (const [order, songId] of chosen.entries()) {
        await client.query(
          `INSERT INTO service_playlist_songs (playlist_id, song_id, order_index, added_by, added_at) VALUES ($1, $2, $3, $4, $5)`,
          [rows[0].id, songId, order + 1, adminUser, addDays(date, -4)]
        );
        entries++;
      }
    }

    ids.songs = songIds;
    ids.playlists = playlistIds;
    log(`songs: ${songIds.length} cântări, ${playlistIds.length} liste de serviciu cu ${entries} cântări`);
  },
};
