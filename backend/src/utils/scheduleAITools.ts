import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { pool } from '../config/database';
import { Schedule, ScheduleRepository, ScheduleSlot } from '../repositories/ScheduleRepository';
import { Logger } from './logger';
import { buildDiacriticRegex } from './stringUtils';

const logger = new Logger('ScheduleAITools');

const DAY_NAMES_RO: Record<number, string> = {
  0: 'duminică', 1: 'luni', 2: 'marți', 3: 'miercuri', 4: 'joi', 5: 'vineri', 6: 'sâmbătă',
};

function toDateStr(val: string | Date): string {
  if (typeof val === 'string') return val.slice(0, 10);
  return val.toISOString().slice(0, 10);
}

function formatDate(dateVal: string | Date): string {
  const dateStr = toDateStr(dateVal);
  const d = new Date(dateStr + 'T12:00:00');
  const day = DAY_NAMES_RO[d.getDay()] || '';
  const num = d.getDate();
  const mon = d.toLocaleDateString('ro-RO', { month: 'short' });
  return `${day} ${num} ${mon}`;
}

function collectMemberIdsFromSchedule(schedule: Schedule & { slots: ScheduleSlot[] }): number[] {
  const ids = new Set<number>();
  const config = schedule.config as { personPool?: Record<string, number[]> };
  if (config.personPool) {
    for (const poolIds of Object.values(config.personPool)) {
      for (const id of poolIds) ids.add(id);
    }
  }
  for (const s of schedule.slots) {
    if (s.member_id) ids.add(s.member_id);
  }
  return [...ids];
}

/**
 * Creates AI tools for schedule manipulation.
 *
 * Note: We use `as any` for tool definitions to avoid TypeScript deep
 * instantiation errors caused by the AI SDK v6's complex generic types
 * combined with Zod schemas. The runtime behavior is correct.
 */
export function createScheduleAITools(
  scheduleId: number,
  scheduleRepository: ScheduleRepository,
  scheduleService?: { generateSlots: (id: number) => Promise<any> },
  userId?: number
): ToolSet {
  return {
    getScheduleContext: tool({
      description:
        'Citește starea curentă a programării: sloturi cu slotId (necesar pentru modificări), memberId, date, servicii, reguli active.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const schedule = await scheduleRepository.findById(scheduleId);
          if (!schedule) {
            return { error: 'Programarea nu a fost găsită.' };
          }

          const cfg = schedule.config as {
            days?: { dayOfWeek: number; services: string[] }[];
            roleTypes?: { id: number; name: string; countPerService: number }[];
            rules?: {
              noSameDay?: boolean;
              varyService?: boolean;
              maxFrequencyPerMonth?: number | null;
              noConsecutive?: boolean;
            };
          };
          const rules = cfg.rules || {};

          const activeRules: string[] = [];
          if (rules.noSameDay) activeRules.push('noSameDay: aceeași persoană nu poate fi și dimineața și seara în aceeași zi');
          if (rules.varyService) activeRules.push('varyService: fiecare persoană alternează între Dimineata și Seara');
          if (rules.noConsecutive && !rules.noSameDay) activeRules.push('noConsecutive (legacy): fără săptămâni consecutive');
          if (rules.maxFrequencyPerMonth) activeRules.push(`maxFrequencyPerMonth: max ${rules.maxFrequencyPerMonth}/lună`);

          // Flat table: one slot per row, sorted by date then service
          const sorted = [...schedule.slots].sort((a, b) => {
            const da = toDateStr(a.slot_date), db = toDateStr(b.slot_date);
            if (da !== db) return da.localeCompare(db);
            return (a.service_label || '').localeCompare(b.service_label || '');
          });

          // Build rows as plain objects (easier for LLM than nested JSON)
          const sloturi = sorted.map((s) => ({
            slotId: s.id,
            data: formatDate(s.slot_date),
            serviciu: s.service_label,
            rol: s.role_type_name,
            persoana: s.member_name || '(necompletat)',
            memberId: s.member_id ?? null,
          }));

          // Unique members with their IDs (needed for setMember / swapAllSlots)
          const memberMap = new Map<number, string>();
          for (const s of schedule.slots) {
            if (s.member_id && s.member_name) memberMap.set(s.member_id, s.member_name);
          }
          const persoane = Array.from(memberMap.entries()).map(([id, name]) => ({ memberId: id, nume: name }));

          // Fetch unavailabilities
          const allMemberIds = collectMemberIdsFromSchedule(schedule);
          const startDate = toDateStr(schedule.start_date);
          const endDate = toDateStr(schedule.end_date);
          const unavailRows = await scheduleRepository.getUnavailabilitiesWithNames(
            allMemberIds, startDate, endDate
          );
          const indisponibilitati = unavailRows.map((r) => ({
            memberId: r.member_id,
            nume: r.member_name,
            data: formatDate(r.unavailable_date),
            serviciu: r.service_label,
          }));

          return {
            dataDeAzi: formatDate(new Date()),
            titlu: schedule.title,
            perioada: `${formatDate(schedule.start_date)} — ${formatDate(schedule.end_date)}`,
            status: schedule.status,
            zileDeSlujba: cfg.days?.map((d) => ({
              zi: DAY_NAMES_RO[d.dayOfWeek] || `ziua ${d.dayOfWeek}`,
              servicii: d.services,
            })) || [],
            roluri: cfg.roleTypes?.map((r) => ({
              nume: r.name,
              perServiciuCount: r.countPerService,
            })) || [],
            reguliActive: activeRules.length > 0 ? activeRules : ['(nicio regulă activă)'],
            persoane,
            sloturi,
            indisponibilitati: indisponibilitati.length > 0 ? indisponibilitati : '(nicio indisponibilitate)',
          };
        } catch (err) {
          logger.error('Error in getScheduleContext', err instanceof Error ? err : undefined);
          return { error: 'Eroare la citirea programării.' };
        }
      },
    } as any),

    swapAllSlots: tool({
      description:
        'Interschimbă TOATE sloturile între două persoane din această programare. ' +
        'Persoana A va ocupa toate sloturile persoanei B și invers. ' +
        'Folosește asta când utilizatorul spune "schimbă pe X cu Y" sau "interschimb X și Y" fără să specifice sloturi individuale.',
      inputSchema: z.object({
        memberIdA: z.number().describe('memberId-ul primei persoane'),
        memberIdB: z.number().describe('memberId-ul celei de-a doua persoane'),
      }),
      execute: async ({ memberIdA, memberIdB }: { memberIdA: number; memberIdB: number }) => {
        try {
          // Fetch all slots for both members in this schedule
          const result = await pool.query(
            `SELECT ss.id, ss.member_id, ss.slot_date, ss.service_label, m.full_name
             FROM schedule_slots ss
             LEFT JOIN members m ON m.id = ss.member_id
             WHERE ss.schedule_id = $1 AND ss.member_id IN ($2, $3)
             ORDER BY ss.slot_date, ss.service_label`,
            [scheduleId, memberIdA, memberIdB]
          );

          const slotsA = result.rows.filter((r: { member_id: number }) => r.member_id === memberIdA);
          const slotsB = result.rows.filter((r: { member_id: number }) => r.member_id === memberIdB);

          if (slotsA.length === 0 && slotsB.length === 0) {
            return { error: 'Niciuna din persoane nu are sloturi în această programare.' };
          }

          const nameA = slotsA[0]?.full_name || result.rows.find((r: { member_id: number }) => r.member_id === memberIdA)?.full_name || `memberId ${memberIdA}`;
          const nameB = slotsB[0]?.full_name || result.rows.find((r: { member_id: number }) => r.member_id === memberIdB)?.full_name || `memberId ${memberIdB}`;

          // Put A into all B's slots, B into all A's slots
          for (const slot of slotsA) {
            await scheduleRepository.updateSlot(slot.id, memberIdB);
          }
          for (const slot of slotsB) {
            await scheduleRepository.updateSlot(slot.id, memberIdA);
          }

          const formatSlots = (slots: { slot_date: string | Date; service_label: string }[]) =>
            slots.map((s) => `${formatDate(s.slot_date)} ${s.service_label}`).join(', ');

          return {
            success: true,
            message:
              `Schimb complet realizat între **${nameA}** și **${nameB}**.\n` +
              `- ${nameA} preia sloturile lui ${nameB}: ${slotsB.length > 0 ? formatSlots(slotsB) : '(niciun slot)'}\n` +
              `- ${nameB} preia sloturile lui ${nameA}: ${slotsA.length > 0 ? formatSlots(slotsA) : '(niciun slot)'}`,
          };
        } catch (err) {
          logger.error('Error in swapAllSlots', err instanceof Error ? err : undefined);
          return { error: 'Eroare la interschimbarea sloturilor.' };
        }
      },
    } as any),

    swapAssignment: tool({
      description:
        'Schimbă între ele două persoane dintr-un singur pereche de sloturi. ' +
        'Folosește DOAR când utilizatorul specifică explicit două sloturi individuale (date + servicii precise). ' +
        'Dacă utilizatorul vrea să schimbe TOATE sloturile între două persoane, folosește swapAllSlots.',
      inputSchema: z.object({
        slotId1: z.number().describe('ID-ul primului slot'),
        slotId2: z.number().describe('ID-ul celui de-al doilea slot'),
      }),
      execute: async ({ slotId1, slotId2 }: { slotId1: number; slotId2: number }) => {
        try {
          const result1 = await pool.query(
            `SELECT ss.id, ss.member_id, ss.slot_date, ss.service_label, m.full_name
             FROM schedule_slots ss
             LEFT JOIN members m ON m.id = ss.member_id
             WHERE ss.id = $1 AND ss.schedule_id = $2`,
            [slotId1, scheduleId]
          );
          const result2 = await pool.query(
            `SELECT ss.id, ss.member_id, ss.slot_date, ss.service_label, m.full_name
             FROM schedule_slots ss
             LEFT JOIN members m ON m.id = ss.member_id
             WHERE ss.id = $1 AND ss.schedule_id = $2`,
            [slotId2, scheduleId]
          );

          if (result1.rows.length === 0 || result2.rows.length === 0) {
            return { error: 'Unul sau ambele sloturi nu au fost găsite în această programare.' };
          }

          const slot1 = result1.rows[0];
          const slot2 = result2.rows[0];

          if (!slot1.member_id || !slot2.member_id) {
            return { error: 'Ambele sloturi trebuie să aibă persoane asignate pentru a face un schimb.' };
          }

          await scheduleRepository.updateSlot(slotId1, slot2.member_id);
          await scheduleRepository.updateSlot(slotId2, slot1.member_id);

          const date1 = formatDate(slot1.slot_date);
          const date2 = formatDate(slot2.slot_date);

          return {
            success: true,
            message: `Schimb realizat: **${slot1.full_name}** (${date1}, ${slot1.service_label}) ↔ **${slot2.full_name}** (${date2}, ${slot2.service_label})`,
          };
        } catch (err) {
          logger.error('Error in swapAssignment', err instanceof Error ? err : undefined);
          return { error: 'Eroare la schimbarea asignărilor.' };
        }
      },
    } as any),

    setMember: tool({
      description:
        'Operație atomică: setează sau golește o singură asignare. ' +
        'memberId = null → golește slotul. ' +
        'Folosește pentru orice operație pe care macro-urile nu o acoperă: ' +
        'ex. \"golește toată programarea pe 26 apr\", \"pune X la toate slujbele de Dimineata\", ' +
        '\"mută tot Seara pe 19 apr la Dimineata pe 26 apr\". ' +
        'Apelează de N ori pentru operații compuse. ' +
        'IMPORTANT: dacă ai mai mult de 8 setMember-uri de făcut și se apropie limita de pași, ' +
        'oprește-te, listează ce ai făcut și ce rămâne, și întreabă utilizatorul dacă continuă.',
      inputSchema: z.object({
        slotId: z.number().describe('ID-ul slotului de modificat (din secțiunea SLOTURI din context)'),
        memberId: z.number().nullable().describe('memberId-ul persoanei de asignat, sau null pentru a goli slotul'),
      }),
      execute: async ({ slotId, memberId }: { slotId: number; memberId: number | null }) => {
        try {
          const slotResult = await pool.query(
            `SELECT ss.id, ss.slot_date, ss.service_label, m.full_name as old_name
             FROM schedule_slots ss
             LEFT JOIN members m ON m.id = ss.member_id
             WHERE ss.id = $1 AND ss.schedule_id = $2`,
            [slotId, scheduleId]
          );

          if (slotResult.rows.length === 0) {
            return { error: `Slotul ${slotId} nu există în această programare.` };
          }

          let newMemberName: string | null = null;
          if (memberId !== null) {
            const memberResult = await pool.query(
              'SELECT full_name FROM members WHERE id = $1',
              [memberId]
            );
            if (memberResult.rows.length === 0) {
              return { error: `Persoana cu memberId ${memberId} nu a fost găsită.` };
            }
            newMemberName = memberResult.rows[0].full_name;
          }

          await scheduleRepository.updateSlot(slotId, memberId);

          const slot = slotResult.rows[0];
          const dateLabel = formatDate(slot.slot_date);
          const oldName = slot.old_name || '(necompletat)';
          const newName = newMemberName || '(golit)';

          return {
            success: true,
            message: `${dateLabel}, ${slot.service_label}: ${oldName} → ${newName}`,
          };
        } catch (err) {
          logger.error('Error in setMember', err instanceof Error ? err : undefined);
          return { error: 'Eroare la setarea asignării.' };
        }
      },
    } as any),

    validateSchedule: tool({
      description:
        'Verifică regulile programării și returnează lista de încălcări: aceeași persoană dimineata+seara, frecvență excesivă, sloturi goale, etc.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const schedule = await scheduleRepository.findById(scheduleId);
          if (!schedule) {
            return { error: 'Programarea nu a fost găsită.' };
          }

          const cfg = schedule.config as {
            rules?: {
              noSameDay?: boolean;
              varyService?: boolean;
              maxFrequencyPerMonth?: number | null;
              noConsecutive?: boolean;
            };
            days?: { dayOfWeek: number; services: string[] }[];
          };
          const rules = cfg.rules || {};

          const violations: string[] = [];

          // Build slot map per member
          const slotsByMember: Record<number, { date: string; service_label: string; role_type_name: string; name: string }[]> = {};

          for (const slot of schedule.slots) {
            if (slot.member_id === null) continue;
            const dateStr = toDateStr(slot.slot_date);
            if (!slotsByMember[slot.member_id]) slotsByMember[slot.member_id] = [];
            slotsByMember[slot.member_id].push({
              date: dateStr,
              service_label: slot.service_label,
              role_type_name: slot.role_type_name,
              name: slot.member_name || `Persoana #${slot.member_id}`,
            });
          }

          // P1: noSameDay — same person both Dimineata AND Seara on same date
          if (rules.noSameDay) {
            for (const slots of Object.values(slotsByMember)) {
              const byDate: Record<string, string[]> = {};
              for (const s of slots) {
                if (!byDate[s.date]) byDate[s.date] = [];
                byDate[s.date].push(s.service_label);
              }
              for (const [date, services] of Object.entries(byDate)) {
                if (services.length > 1) {
                  const name = slots[0].name;
                  violations.push(`⚠️ ${name} este programat(ă) atât ${services.join(' cât și ')} în ${formatDate(date)} (încalcă noSameDay).`);
                }
              }
            }
          }


          // P5: maxFrequencyPerMonth
          if (rules.maxFrequencyPerMonth) {
            const maxFreq = rules.maxFrequencyPerMonth;
            for (const slots of Object.values(slotsByMember)) {
              const byMonth: Record<string, number> = {};
              for (const slot of slots) {
                const month = slot.date.slice(0, 7);
                byMonth[month] = (byMonth[month] || 0) + 1;
              }
              for (const [month, count] of Object.entries(byMonth)) {
                if (count > maxFreq) {
                  const name = slots[0].name;
                  const [year, mon] = month.split('-');
                  const monthLabel = new Date(`${year}-${mon}-01`).toLocaleDateString('ro-RO', { month: 'long', year: 'numeric' });
                  violations.push(`⚠️ ${name} are ${count} apariții în ${monthLabel} (max permis: ${maxFreq}).`);
                }
              }
            }
          }

          // P0: Unavailability violations
          const valMemberIds = collectMemberIdsFromSchedule(schedule);
          const unavailRows = await scheduleRepository.getUnavailabilitiesWithNames(
            valMemberIds, toDateStr(schedule.start_date), toDateStr(schedule.end_date)
          );

          // Build lookup sets for O(1) checks
          const unavailByService = new Set<string>(); // "memberId-date-service"
          const unavailWholeDay = new Set<string>();   // "memberId-date"
          const unavailNameMap = new Map<number, string>();
          for (const row of unavailRows) {
            unavailNameMap.set(row.member_id, row.member_name);
            const dateStr = toDateStr(row.unavailable_date);
            if (row.service_label) {
              unavailByService.add(`${row.member_id}-${dateStr}-${row.service_label}`);
            } else {
              unavailWholeDay.add(`${row.member_id}-${dateStr}`);
            }
          }

          for (const slot of schedule.slots) {
            if (!slot.member_id) continue;
            const dateStr = toDateStr(slot.slot_date);
            const isUnavailable = unavailByService.has(`${slot.member_id}-${dateStr}-${slot.service_label}`)
              || unavailWholeDay.has(`${slot.member_id}-${dateStr}`);
            if (isUnavailable) {
              const name = unavailNameMap.get(slot.member_id) || slot.member_name || `Persoana #${slot.member_id}`;
              violations.push(`🚫 ${name} este programat(ă) ${formatDate(slot.slot_date)} ${slot.service_label}, dar are indisponibilitate (încalcă P0).`);
            }
          }

          // Check unassigned slots
          const unassigned = schedule.slots.filter((s) => s.member_id === null);
          if (unassigned.length > 0) {
            violations.push(`ℹ️ Există ${unassigned.length} sloturi fără persoane asignate.`);
          }

          return {
            valid: violations.length === 0,
            violations,
            totalSloturi: schedule.slots.length,
            sloturiAsignate: schedule.slots.length - unassigned.length,
            sloturiGoale: unassigned.length,
          };
        } catch (err) {
          logger.error('Error in validateSchedule', err instanceof Error ? err : undefined);
          return { error: 'Eroare la validarea programării.' };
        }
      },
    } as any),

    // --- Read-only tools (available in both draft and readonly modes) ---

    findScheduleByDate: tool({
      description:
        'Caută o programare care acoperă o anumită dată. ' +
        'Folosește când utilizatorul întreabă despre o dată din AFARA perioadei programării curente ' +
        '(ex. "cine e programat duminica viitoare?" dar programarea curentă e din altă lună). ' +
        'Returnează id-ul și titlul programării găsite, pentru a oferi link.',
      inputSchema: z.object({
        date: z.string().describe('Data în format YYYY-MM-DD pentru care se caută programarea'),
      }),
      execute: async ({ date }: { date: string }) => {
        try {
          const found = await scheduleRepository.findByDate(date);
          if (!found) {
            return { found: false, message: `Nu există nicio programare care să acopere data ${formatDate(date)}.` };
          }
          return {
            found: true,
            scheduleId: found.id,
            titlu: found.title,
            link: `[${found.title}](/dashboard/schedules/${found.id})`,
          };
        } catch (err) {
          logger.error('Error in findScheduleByDate', err instanceof Error ? err : undefined);
          return { error: 'Eroare la căutarea programării.' };
        }
      },
    } as any),

    searchMembers: tool({
      description:
        'Caută membri activi (bărbați, membri botezați) în baza de date. ' +
        'Folosește când utilizatorul vrea să adauge o persoană nouă în programare care nu e deja în pool. ' +
        'Căutarea ignoră diacriticele (Stefan = Ștefan). ' +
        'Returnează memberId + nume + roluri de slujire.',
      inputSchema: z.object({
        query: z.string().describe('Numele sau parte din numele persoanei căutate'),
      }),
      execute: async ({ query }: { query: string }) => {
        try {
          const regex = buildDiacriticRegex(query);

          const result = await pool.query(
            `SELECT m.id, m.full_name,
                    COALESCE(
                      array_agg(DISTINCT mr.name) FILTER (WHERE mr.name IS NOT NULL),
                      ARRAY[]::text[]
                    ) as ministry_roles
             FROM members m
             LEFT JOIN member_ministry_roles mmr ON mmr.member_id = m.id
             LEFT JOIN ministry_roles mr ON mr.id = mmr.ministry_role_id
             WHERE m.gender = 'M'
               AND m.member_status = 'active'
               AND m.is_registered_member = true
               AND m.deleted = false
               AND m.full_name ~* $1
             GROUP BY m.id, m.full_name
             ORDER BY m.full_name
             LIMIT 10`,
            [regex]
          );

          if (result.rows.length === 0) {
            return { found: false, message: `Nu am găsit niciun membru activ cu numele "${query}".` };
          }

          return {
            found: true,
            members: result.rows.map((r: { id: number; full_name: string; ministry_roles: string[] }) => ({
              memberId: r.id,
              nume: r.full_name,
              roluri: r.ministry_roles.length > 0 ? r.ministry_roles : ['(niciun rol de slujire)'],
            })),
          };
        } catch (err) {
          logger.error('Error in searchMembers', err instanceof Error ? err : undefined);
          return { error: 'Eroare la căutarea membrilor.' };
        }
      },
    } as any),

    addToPersonPool: tool({
      description:
        'Adaugă un membru în pool-ul de persoane al programării curente pentru un anumit rol. ' +
        'Folosește DUPĂ searchMembers, când ai memberId-ul persoanei. ' +
        'roleTypeId trebuie să fie unul din rolurile din configurația programării (vizibile în context la secțiunea ROLURI).',
      inputSchema: z.object({
        memberId: z.number().describe('memberId-ul persoanei de adăugat (obținut din searchMembers)'),
        roleTypeId: z.number().describe('ID-ul tipului de rol (din configurația programării)'),
      }),
      execute: async ({ memberId, roleTypeId }: { memberId: number; roleTypeId: number }) => {
        try {
          const memberResult = await pool.query(
            `SELECT full_name FROM members
             WHERE id = $1 AND gender = 'M' AND member_status = 'active'
               AND is_registered_member = true AND deleted = false`,
            [memberId]
          );
          if (memberResult.rows.length === 0) {
            return { error: `Membrul cu id ${memberId} nu a fost găsit sau nu este eligibil.` };
          }

          const schedule = await scheduleRepository.findById(scheduleId);
          if (!schedule) return { error: 'Programarea nu a fost găsită.' };

          const cfg = schedule.config as { roleTypes?: { id: number; name: string }[] };
          const roleType = cfg.roleTypes?.find((r) => r.id === roleTypeId);
          if (!roleType) {
            const available = cfg.roleTypes?.map((r) => `${r.name} (roleTypeId=${r.id})`).join(', ') || 'niciun rol';
            return { error: `roleTypeId ${roleTypeId} nu există. Roluri disponibile: ${available}` };
          }

          await scheduleRepository.addToPersonPool(scheduleId, memberId, roleTypeId);

          const memberName = memberResult.rows[0].full_name;
          return {
            success: true,
            message: `**${memberName}** a fost adăugat(ă) în pool-ul de persoane pentru rolul **${roleType.name}**.`,
          };
        } catch (err) {
          logger.error('Error in addToPersonPool', err instanceof Error ? err : undefined);
          return { error: 'Eroare la adăugarea în pool.' };
        }
      },
    } as any),

    manageUnavailability: tool({
      description:
        'Adaugă sau elimină o indisponibilitate pentru un membru. ' +
        'action="add" → persoana NU poate fi programată la acea dată. ' +
        'action="remove" → elimină restricția, persoana poate fi programată din nou. ' +
        'serviceLabel opțional: null = toată ziua, "Dimineata"/"Seara" = doar acel serviciu.',
      inputSchema: z.object({
        action: z.enum(['add', 'remove']).describe('"add" pentru a marca indisponibilitate, "remove" pentru a o elimina'),
        memberId: z.number().describe('memberId-ul persoanei'),
        date: z.string().describe('Data în format YYYY-MM-DD'),
        serviceLabel: z.string().nullable().optional().describe('Serviciul specific (Dimineata/Seara) sau null pentru toată ziua'),
      }),
      execute: async ({ action, memberId, date, serviceLabel }: {
        action: 'add' | 'remove';
        memberId: number;
        date: string;
        serviceLabel?: string | null;
      }) => {
        try {
          const memberResult = await pool.query(
            'SELECT full_name FROM members WHERE id = $1 AND deleted = false',
            [memberId]
          );
          if (memberResult.rows.length === 0) {
            return { error: `Membrul cu id ${memberId} nu a fost găsit.` };
          }
          const memberName = memberResult.rows[0].full_name;
          const svc = serviceLabel || null;

          if (action === 'add') {
            await scheduleRepository.setUnavailability(memberId, date, null, userId ?? 0, svc);
            const label = svc ? `${svc}` : 'toată ziua';
            return {
              success: true,
              message: `Indisponibilitate adăugată: **${memberName}** nu poate fi programat(ă) pe ${formatDate(date)} (${label}).`,
            };
          } else {
            await scheduleRepository.removeUnavailability(memberId, date, svc);
            const label = svc ? `${svc}` : 'toată ziua';
            return {
              success: true,
              message: `Indisponibilitate eliminată: **${memberName}** poate fi programat(ă) pe ${formatDate(date)} (${label}).`,
            };
          }
        } catch (err) {
          logger.error('Error in manageUnavailability', err instanceof Error ? err : undefined);
          return { error: 'Eroare la gestionarea indisponibilității.' };
        }
      },
    } as any),

    regenerateSchedule: tool({
      description:
        'Regenerează complet programarea folosind algoritmul automat. ' +
        'ATENȚIE: Aceasta va ȘTERGE toate asignările actuale și va genera unele noi de la zero. ' +
        'Folosește DOAR când utilizatorul cere explicit regenerarea. ' +
        'Confirmă întotdeauna cu utilizatorul înainte de a apela acest tool.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          if (!scheduleService) {
            return { error: 'Regenerarea nu este disponibilă.' };
          }

          const result = await scheduleService.generateSlots(scheduleId);
          if (!result) {
            return { error: 'Programarea nu a fost găsită.' };
          }

          const assignedCount = result.slots.filter((s: { member_id: number | null }) => s.member_id !== null).length;
          const totalCount = result.slots.length;
          const memberSet = new Set(result.slots.filter((s: { member_id: number | null }) => s.member_id).map((s: { member_id: number }) => s.member_id));

          return {
            success: true,
            message:
              `Programarea a fost regenerată complet.\n` +
              `- Total sloturi: ${totalCount}\n` +
              `- Sloturi asignate: ${assignedCount}\n` +
              `- Sloturi goale: ${totalCount - assignedCount}\n` +
              `- Persoane distincte: ${memberSet.size}`,
          };
        } catch (err) {
          logger.error('Error in regenerateSchedule', err instanceof Error ? err : undefined);
          return { error: 'Eroare la regenerarea programării.' };
        }
      },
    } as any),
  };
}

const READONLY_TOOL_NAMES = ['getScheduleContext', 'validateSchedule', 'findScheduleByDate'];

export function createScheduleAIReadonlyTools(
  scheduleId: number,
  scheduleRepository: ScheduleRepository
): ToolSet {
  const allTools = createScheduleAITools(scheduleId, scheduleRepository);
  const readonlyTools: ToolSet = {};
  for (const name of READONLY_TOOL_NAMES) {
    if (allTools[name]) readonlyTools[name] = allTools[name];
  }
  return readonlyTools;
}
