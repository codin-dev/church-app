import type { SeedModule, SeedContext } from '../context';
import { addDays, iso } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';
import { splitAmount } from '../amounts';

/** How the money for a stage is raised: exact total, number of contributions, the window in days from today and how many belong to `membru@local.test`. */
interface Money { total: number; n: number; from: number; to: number; step: number; collectShare: number; ownCount?: number; thisMonth?: boolean }

interface StagePlan {
  title: string; description: string; mode: 'fixed' | 'open' | 'none'; target?: number; auto?: boolean;
  style?: 'bar' | 'bricks'; brick?: number; status: 'planned' | 'active' | 'completed'; completedAgo?: number;
  thresholds?: [number, string][]; money?: Money;
}

interface ProjectPlan {
  title: string; slug: string; description: string; visibility: 'draft' | 'members' | 'public'; info: string;
  createdAgo: number; stages: StagePlan[]; general?: Money;
}

const COLLECTS = ['Colecta de duminică', 'Colectă specială pentru proiect', 'Cutia de la intrare', 'Colecta din serviciul de seară'];
const NOTES = ['Confirmat de casier.', 'Bani predați în plic sigilat.', 'Donație pentru memoria unei rude.', 'Plătit la casierie, cu chitanță.'];

function plans(iban: string): ProjectPlan[] {
  return [
    {
      title: 'Clădirea nouă a bisericii', slug: 'cladirea-noua', visibility: 'public', createdAgo: 400,
      description: 'Construim împreună noua clădire a bisericii, etapă cu etapă. Fiecare contribuție contează, mică sau mare.',
      info: `Poți contribui în cutia de la intrare, la casierie sau prin transfer în contul bisericii (${iban}). La mențiune scrie „Clădirea nouă”.`,
      general: { total: 9800, n: 12, from: 340, to: 5, step: 50, collectShare: 0.25 },
      stages: [
        { title: 'Fundația', description: 'Săpături, armătură și turnarea fundației.', mode: 'fixed', target: 120000, status: 'completed', completedAgo: 275,
          money: { total: 120000, n: 38, from: 365, to: 280, step: 50, collectShare: 0.35, ownCount: 1 } },
        { title: 'Structura', description: 'Stâlpi, grinzi și pereții de rezistență.', mode: 'fixed', target: 310000, status: 'completed', completedAgo: 165,
          money: { total: 310000, n: 55, from: 280, to: 170, step: 50, collectShare: 0.35, ownCount: 2 } },
        { title: 'Acoperișul', description: 'Șarpantă, învelitoare și jgheaburi.', mode: 'fixed', target: 144000, status: 'completed', completedAgo: 55,
          money: { total: 144000, n: 40, from: 170, to: 60, step: 50, collectShare: 0.35, ownCount: 2 } },
        { title: 'Grupurile sanitare', description: 'Instalații, gresie și obiecte sanitare pentru etaj și parter.', mode: 'fixed', target: 60000, status: 'active',
          money: { total: 38450, n: 30, from: 58, to: 0, step: 50, collectShare: 0.35, ownCount: 2, thisMonth: true } },
        { title: 'Încălzirea', description: 'Centrala termică, conductele și caloriferele.', mode: 'open', auto: true, status: 'planned',
          thresholds: [[15000, 'Centrala termică'], [40000, 'Conducte și calorifere la parter'], [60000, 'Încălzire în toată clădirea']] },
        { title: 'Finisajele', description: 'Tencuieli, vopsitorii și amenajarea sălii mari.', mode: 'open', auto: true, status: 'planned' },
      ],
    },
    {
      title: 'Tabăra de vară', slug: 'tabara-de-vara', visibility: 'members', createdAgo: 130,
      description: 'Sprijinim copiii și tinerii care merg în tabăra de vară. O cărămidă acoperă cazarea și masa pentru o zi.',
      info: 'Poți contribui la casierie sau în cutia de la intrare. Pentru transfer, cere detaliile la secretariat.',
      stages: [
        { title: 'Cazare și mese', description: 'Cazarea și mesele pentru toți participanții.', mode: 'fixed', target: 20000, status: 'active',
          style: 'bricks', brick: 1000, money: { total: 12500, n: 10, from: 120, to: 0, step: 500, collectShare: 0.2, ownCount: 1 } },
        { title: 'Activități și materiale', description: 'Materiale pentru ateliere și jocuri.', mode: 'none', status: 'planned' },
      ],
    },
    {
      title: 'Sala copiilor', slug: 'sala-copiilor', visibility: 'draft', createdAgo: 6,
      description: 'Renovarea sălii în care se întâlnesc copiii la școala duminicală.',
      info: 'Proiectul nu este încă public.',
      stages: [{ title: 'Zugrăveli și mobilier', description: 'Vopsea, covor și rafturi noi.', mode: 'fixed', target: 15000, status: 'planned' }],
    },
  ];
}

/** Inserts the contributions of a stage (or of the project, `stageId = null`). The sums add up exactly to `money.total`. */
async function contribute(
  { client, rng, today, ids }: SeedContext,
  projectId: number, stageId: number | null, money: Money, donors: number[], ownMember: number,
): Promise<number> {
  const adminUser = ids.users[ACCOUNT_INDEX.admin];
  const secretaryUser = ids.users[ACCOUNT_INDEX.secretar];
  const kinds = Array.from({ length: money.n }, () => (rng.chance(money.collectShare) ? 'aggregate' : 'individual'));
  if (money.thisMonth) kinds[0] = 'individual';
  const amounts = splitAmount(rng, money.total, money.n, money.step, kinds.map(k => (k === 'aggregate' ? 2 + rng.next() * 2 : 0.3 + rng.next() * 0.9)));
  let ownLeft = money.ownCount ?? 0;
  for (let i = 0; i < money.n; i++) {
    const kind = kinds[i];
    const daysAgo = money.thisMonth && i === 0 ? Math.min(2, today.getDate() - 1) : rng.int(money.to, money.from);
    const date = addDays(today, -daysAgo);
    let memberId: number | null = null;
    let method: string | null = null;
    let description: string | null = null;
    let envelopes: number | null = null;
    if (kind === 'individual') {
      const own = ownLeft > 0;
      if (own) ownLeft--;
      memberId = own ? ownMember : (rng.chance(0.7) ? rng.pick(donors) : null);
      method = memberId === null ? rng.pick(['cash', 'cash', 'cash', 'transfer']) : rng.pick(['cash', 'transfer', 'card']);
    } else {
      description = rng.pick(COLLECTS);
      envelopes = rng.chance(0.6) ? rng.int(15, 60) : null;
    }
    await client.query(
      `INSERT INTO project_contributions (project_id, stage_id, kind, amount, contributed_on, member_id, method, description, envelope_count,
         internal_note, created_by, updated_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$12)`,
      [projectId, stageId, kind, amounts[i], iso(date), memberId, method, description, envelopes,
        rng.chance(0.08) ? rng.pick(NOTES) : null, rng.chance(0.7) ? secretaryUser : adminUser, new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)]
    );
  }
  return money.n;
}

/** Projects (screens A–J): the new building (public), the camp (members only), a draft; stages, thresholds and contributions over 12 months. Publishes `ids.projects`. */
export const projectsModule: SeedModule = {
  name: 'projects',
  async run(ctx) {
    const { client, today, ids, log } = ctx;
    const adminUser = ids.users[ACCOUNT_INDEX.admin];
    const { rows: link } = await client.query(`SELECT member_id FROM users WHERE email = 'membru@local.test'`);
    const ownMember: number = link[0].member_id;
    const { rows: donorRows } = await client.query(
      `SELECT id FROM members WHERE member_status = 'active' AND is_registered_member = true AND id <> $1 ORDER BY id`, [ownMember]
    );
    const donors: number[] = donorRows.map(r => r.id);
    const { rows: iban } = await client.query(`SELECT setting_value FROM church_settings WHERE setting_key = 'church_iban'`);

    const projectIds: number[] = [];
    let stages = 0;
    let contributions = 0;
    for (const plan of plans(iban[0]?.setting_value ?? 'IBAN de exemplu')) {
      const created = addDays(today, -plan.createdAgo);
      const { rows } = await client.query(
        `INSERT INTO projects (title, slug, description, visibility, status, contribution_info, created_by, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'active',$5,$6,$7,$7) RETURNING id`,
        [plan.title, plan.slug, plan.description, plan.visibility, plan.info, adminUser, created]
      );
      const projectId: number = rows[0].id;
      projectIds.push(projectId);
      for (const [i, s] of plan.stages.entries()) {
        const { rows: st } = await client.query(
          `INSERT INTO project_stages (project_id, position, title, description, target_mode, target_amount, auto_thresholds, display_style,
             brick_value, status, completed_at, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12) RETURNING id`,
          [projectId, i + 1, s.title, s.description, s.mode, s.target ?? null, s.auto ?? true, s.style ?? 'bar', s.brick ?? null,
            s.status, s.completedAgo ? iso(addDays(today, -s.completedAgo)) : null, created]
        );
        stages++;
        for (const [amount, label] of s.thresholds ?? []) {
          await client.query('INSERT INTO project_stage_thresholds (stage_id, amount, label) VALUES ($1, $2, $3)', [st[0].id, amount, label]);
        }
        if (s.money) contributions += await contribute(ctx, projectId, st[0].id, s.money, donors, ownMember);
        if (s.title === 'Grupurile sanitare') {
          // A wrong contribution, soft-deleted: it does not count in the totals (the “deleted history” screen).
          await client.query(
            `INSERT INTO project_contributions (project_id, stage_id, kind, amount, contributed_on, method, internal_note, created_by,
               created_at, deleted_at, deleted_by)
             VALUES ($1,$2,'individual',500,$3,'cash','Introdusă de două ori din greșeală.',$4,$5,$6,$4)`,
            [projectId, st[0].id, iso(addDays(today, -6)), adminUser, addDays(today, -6), addDays(today, -5)]
          );
          contributions++;
        }
      }
      if (plan.general) contributions += await contribute(ctx, projectId, null, plan.general, donors, ownMember);
    }
    ids.projects = projectIds;
    log(`projects: ${projectIds.length} proiecte, ${stages} etape, ${contributions} contribuții`);
  },
};
