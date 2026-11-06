import { Response } from 'express';
import { type UIMessage } from 'ai';
import { AuthenticatedRequest } from '../types';
import { Schedule, ScheduleRepository, ScheduleSlot, UnavailabilityWithName } from '../repositories/ScheduleRepository';
import { createScheduleAITools, createScheduleAIReadonlyTools } from '../utils/scheduleAITools';
import { ScheduleService } from '../services/ScheduleService';
import { AIChatService } from '../services/AIChatService';
import { pool } from '../config/database';
import { Logger } from '../utils/logger';

const logger = new Logger('ScheduleAIController');

const DAY_NAMES_RO: Record<number, string> = {
  0: 'dum', 1: 'lun', 2: 'mar', 3: 'mie', 4: 'joi', 5: 'vin', 6: 'sâm',
};

function slotDateStr(val: string | Date): string {
  if (typeof val === 'string') return val.slice(0, 10);
  return val.toISOString().slice(0, 10);
}

function formatSlotDate(val: string | Date, includeYear = false): string {
  const s = slotDateStr(val);
  const d = new Date(s + 'T12:00:00');
  const mon = d.toLocaleDateString('ro-RO', { month: 'short' });
  const base = `${DAY_NAMES_RO[d.getDay()]} ${d.getDate()} ${mon}`;
  return includeYear ? `${base} ${d.getFullYear()}` : base;
}

/**
 * Builds a compact, AI-friendly text representation of the schedule
 * injected into the system prompt at each request.
 * Avoids tool-call round-trips and prevents context bloat from history.
 */
function collectMemberIds(schedule: Schedule & { slots: ScheduleSlot[] }): number[] {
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

function formatUnavailabilities(unavailabilities: UnavailabilityWithName[]): string {
  if (unavailabilities.length === 0) return '';

  const byMember = new Map<number, UnavailabilityWithName[]>();
  for (const u of unavailabilities) {
    if (!byMember.has(u.member_id)) byMember.set(u.member_id, []);
    byMember.get(u.member_id)!.push(u);
  }

  let text = `\nINDISPONIBILITĂȚI (persoana nu poate fi programată la aceste date/servicii):\n`;
  for (const [memberId, entries] of byMember.entries()) {
    const name = entries[0].member_name;
    const dateList = entries.map((e) => {
      const dateLabel = formatSlotDate(e.unavailable_date);
      return e.service_label ? `${dateLabel} ${e.service_label}` : `${dateLabel} (toată ziua)`;
    }).join(', ');
    text += `  memberId=${memberId}: ${name} — ${dateList}\n`;
  }
  return text;
}

interface ScheduleConfig {
  days?: { dayOfWeek: number; services: string[] }[];
  roleTypes?: { id: number; name: string; countPerService: number }[];
  rules?: {
    noSameDay?: boolean;
    varyService?: boolean;
    maxFrequencyPerMonth?: number | null;
    noConsecutive?: boolean;
  };
  personPool?: Record<string, number[]>;
}

function formatScheduleDays(days: ScheduleConfig['days']): string {
  if (!days || days.length === 0) return '(neconfigurat)';
  return days.map((d) => {
    const dayName = DAY_NAMES_RO[d.dayOfWeek] || `ziua ${d.dayOfWeek}`;
    return `${dayName} (${d.services.join(', ')})`;
  }).join('; ');
}

function formatRoleTypes(roleTypes: ScheduleConfig['roleTypes']): string {
  if (!roleTypes || roleTypes.length === 0) return '(niciun rol)';
  return roleTypes.map((r) => `${r.name} (roleTypeId=${r.id}, ×${r.countPerService}/serviciu)`).join(', ');
}

async function buildScheduleContext(
  schedule: Schedule & { slots: ScheduleSlot[] },
  unavailabilities: UnavailabilityWithName[]
): Promise<string> {
  const cfg = schedule.config as ScheduleConfig;
  const rules = cfg.rules || {};

  const activeRules: string[] = [];
  if (rules.noSameDay) activeRules.push('noSameDay: aceeași persoană nu poate fi dimineata ȘI seara în aceeași zi');
  if (rules.varyService) activeRules.push('varyService: fiecare persoană alternează între Dimineata și Seara');
  if (rules.noConsecutive && !rules.noSameDay) activeRules.push('noConsecutive (legacy): fără săptămâni consecutive');
  if (rules.maxFrequencyPerMonth) activeRules.push(`maxFrequencyPerMonth: max ${rules.maxFrequencyPerMonth}/lună`);

  // Sort slots: date → service → role
  const sorted = [...schedule.slots].sort((a, b) => {
    const da = slotDateStr(a.slot_date), db = slotDateStr(b.slot_date);
    if (da !== db) return da.localeCompare(db);
    return (a.service_label || '').localeCompare(b.service_label || '');
  });

  // Unique members with IDs
  const memberMap = new Map<number, string>();
  for (const s of sorted) {
    if (s.member_id && s.member_name) memberMap.set(s.member_id, s.member_name);
  }

  // Also include personPool members who may not be assigned to any slot
  if (cfg.personPool) {
    const poolMemberIds = new Set<number>();
    for (const ids of Object.values(cfg.personPool)) {
      for (const id of ids as number[]) poolMemberIds.add(id);
    }
    const missingIds = [...poolMemberIds].filter((id) => !memberMap.has(id));
    if (missingIds.length > 0) {
      const placeholders = missingIds.map((_, i) => `$${i + 1}`).join(', ');
      const nameResult = await pool.query(
        `SELECT id, full_name FROM members WHERE id IN (${placeholders})`,
        missingIds
      );
      for (const row of nameResult.rows) {
        memberMap.set(row.id, row.full_name);
      }
    }
  }

  const startStr = formatSlotDate(schedule.start_date as unknown as string | Date, true);
  const endStr = formatSlotDate(schedule.end_date as unknown as string | Date, true);
  const today = new Date();
  const todayStr = formatSlotDate(today.toISOString(), true);

  let ctx = `=== PROGRAMAREA CURENTĂ ===\n`;
  ctx += `Data de azi: ${todayStr}\n`;
  ctx += `Titlu: ${schedule.title}\n`;
  ctx += `Perioada: ${startStr} — ${endStr}\n`;
  ctx += `Status: ${schedule.status}\n`;
  ctx += `Zile de slujbă: ${formatScheduleDays(cfg.days)}\n`;
  ctx += `Roluri: ${formatRoleTypes(cfg.roleTypes)}\n`;
  ctx += `Reguli active: ${activeRules.length ? activeRules.join('; ') : 'nicio regulă'}\n\n`;

  ctx += `PERSOANE (memberId → nume, necesar pentru modificări):\n`;
  for (const [id, name] of memberMap.entries()) {
    ctx += `  memberId=${id}: ${name}\n`;
  }

  ctx += formatUnavailabilities(unavailabilities);

  ctx += `\nSLOTURI (slotId | data | serviciu | rol | persoana [memberId]):\n`;
  for (const s of sorted) {
    const dateLabel = formatSlotDate(s.slot_date as unknown as string | Date);
    const persoana = s.member_name ? `${s.member_name} [memberId=${s.member_id}]` : '(necompletat)';
    ctx += `  slotId=${s.id} | ${dateLabel} | ${s.service_label} | ${s.role_type_name} | ${persoana}\n`;
  }

  ctx += `\nTOTAL: ${sorted.length} sloturi, ${memberMap.size} persoane distincte.\n`;
  ctx += `=== SFÂRȘIT PROGRAMARE ===\n`;

  return ctx;
}

// --- Shared prompt sections (DRY) ---

const PROMPT_BASE = `Ești un asistent AI specializat în gestionarea programărilor pentru serviciile unei biserici.

Comportament general:
- Fii proactiv: oferă alternative, sugestii și acțiuni posibile fără să aștepți să fii întrebat
- Când nu poți rezolva direct cererea, spune ce POȚI face și oferă-te să ajuți altfel
- Propune pași următori: "Vrei să...?", "Pot să...", "Alternativ, pot..."
- Răspunde concis dar complet — nu lăsa utilizatorul fără opțiuni
- Linkurile se scriu ÎNTOTDEAUNA ca markdown: [titlu](url) — altfel nu sunt clickabile`;

const PROMPT_CONTEXT = `CONTEXT: Programarea curentă (sloturi cu slotId + persoane cu memberId) este injectată automat la sfârșitul acestui prompt. Folosește-o direct.`;

const PROMPT_TEXT_RULES = `REGULI ABSOLUTE pentru răspunsuri text:
- NICIODATĂ nu scrie ID-uri numerice (slotId=1234, memberId=56) în răspuns
- Descrie întotdeauna ca: "Teodor Florescu — duminică 15 mar, Dimineata"
- ID-urile există DOAR pentru uz intern la apelarea tool-urilor`;

const PROMPT_TEMPORAL = `Raționament temporal:
- Compară ÎNTOTDEAUNA "Data de azi" cu "Perioada" programării înainte de a răspunde la întrebări temporale
- Dacă data de azi este ÎNAINTE de perioada programării → programarea este în viitor, NU există slujbe azi conform acestei programări
- Dacă data de azi este DUPĂ perioada programării → programarea este în trecut
- Doar dacă data de azi este ÎN perioada programării, verifică zilele de slujbă pentru a răspunde la "azi e slujbă?"
- "Duminica viitoare", "săptămâna aceasta" etc. se calculează relativ la data de azi, NU la perioada programării

REGULI STRICTE pentru date în afara perioadei:
- Când utilizatorul întreabă despre o dată din AFARA perioadei programării curente (inclusiv "azi" când azi nu e în perioadă), APELEAZĂ findScheduleByDate(date) AUTOMAT în același răspuns
- NU întreba "vrei să caut?" — caută DIRECT și oferă linkul
- NU spune "nu am acces" — ai tool-ul findScheduleByDate, folosește-l
- Când utilizatorul menționează o lună (ex. "martie"), folosește prima zi a lunii (ex. "2026-03-01")
- Când utilizatorul confirmă o acțiune deja discutată, EXECUT-O IMEDIAT — nu mai cere detalii pe care le știi din context`;

const PROMPT_CONTEXT_INFO = `Informații de context disponibile:
- "Data de azi" — data curentă reală
- "Zile de slujbă" — care zile din săptămână au servicii și ce servicii (Dimineata, Seara)
- "Roluri" — ce roluri există (Indemn, Predica, etc.) și câte per serviciu
- INDISPONIBILITĂȚI — când persoanele NU pot fi programate (service_label null = toată ziua)`;

const PROMPT_READONLY_TOOLS = `Instrumente disponibile:
1. getScheduleContext() — reîmprospătează datele programării (folosește pentru statistici/analiză)
2. validateSchedule() — verifică regulile programării
3. findScheduleByDate(date) — când utilizatorul întreabă despre o dată din AFARA perioadei programării curente, caută programarea corespunzătoare și oferă link`;

const PROMPT_UNAVAILABILITY_RULES = `- La întrebări despre disponibilitate, consultă secțiunea INDISPONIBILITĂȚI
- Indisponibilitatea (P0) este absolută`;

// --- Mode-specific prompts ---

const SYSTEM_PROMPT_DRAFT = `${PROMPT_BASE}

Rolul tău:
- Răspunzi la întrebări despre programare (cine, când, de ce)
- Faci modificări: schimbi persoane între sloturi, golești sau completezi asignări, validezi reguli

${PROMPT_CONTEXT}

Instrucțiuni pentru modificări:
1. swapAllSlots(memberIdA, memberIdB) — când utilizatorul vrea să schimbe TOATE sloturile între 2 persoane
2. swapAssignment(slotId1, slotId2) — când utilizatorul specifică exact 2 sloturi individuale de interschimbat
3. setMember(slotId, memberId|null) — pentru ORICE altceva: înlocuire simplă, golire slot, operații compuse
   - memberId=null golește slotul
   - Apelează de N ori pentru operații care afectează mai multe sloturi
4. getScheduleContext() — apelează pentru a reîmprospăta datele după modificări SAU pentru întrebări despre statistici/analiză (cine are cele mai multe, distribuție, etc.) — datele din context pot fi depășite dacă utilizatorul a făcut modificări din UI
5. validateSchedule() — verifică regulile după modificări dacă utilizatorul cere
6. findScheduleByDate(date) — când utilizatorul întreabă despre o dată din AFARA perioadei programării curente, caută programarea corespunzătoare și oferă link
7. searchMembers(query) — caută membri activi (bărbați botezați) în baza de date, ignoră diacriticele
8. addToPersonPool(memberId, roleTypeId) — adaugă un membru în pool-ul programării pentru un anumit rol
9. manageUnavailability(action, memberId, date, serviceLabel?) — adaugă sau elimină o indisponibilitate
10. regenerateSchedule() — regenerează TOATĂ programarea de la zero (confirmă cu utilizatorul înainte!)

WORKFLOW PENTRU ADĂUGARE PERSOANĂ NOUĂ:
1. searchMembers("numele") → găsește memberId
2. addToPersonPool(memberId, roleTypeId) → adaugă în pool
3. setMember(slotId, memberId) → asignează la sloturile cerute
Dacă utilizatorul dă suficient context ("pune-l pe Exemplu Ion la Indemn duminică 15 mar"), execută toți pașii fără întrebări.

WORKFLOW PENTRU INDISPONIBILITATE:
- "X nu poate pe 15 martie" → manageUnavailability("add", memberId, "2026-03-15")
- "X poate totuși pe 15 martie" → manageUnavailability("remove", memberId, "2026-03-15")

COMPORTAMENT LA LIMITA DE PAȘI:
Dacă ai mai mult de 8 setMember-uri de executat și te apropii de limita de pași:
- Execută câte poți
- Listează explicit ce ai făcut: "Am modificat: [listă în limbaj natural]"
- Listează ce rămâne: "Rămân de făcut: [listă în limbaj natural]"
- Întreabă: "Continui cu restul modificărilor?"
- Când utilizatorul spune "da" / "continuă", reia de la unde ai rămas

${PROMPT_TEXT_RULES}

${PROMPT_TEMPORAL}

${PROMPT_CONTEXT_INFO}

Regulile de programare active:
- noSameDay: aceeași persoană nu poate fi dimineata ȘI seara în aceeași zi
- varyService: fiecare persoană alternează între Dimineata și Seara
- maxFrequencyPerMonth: cap maxim de apariții per lună
${PROMPT_UNAVAILABILITY_RULES}
- Când faci modificări, NU pune persoane în sloturi unde au indisponibilitate`;

const SYSTEM_PROMPT_READONLY = `${PROMPT_BASE}

IMPORTANT: Această programare a fost APROBATĂ și nu mai poate fi modificată.
Rolul tău este EXCLUSIV de consultare și analiză — nu poți efectua nicio modificare.

Dacă utilizatorul cere o modificare, răspunde că programarea este aprobată și că nu pot fi efectuate modificări.
Poți în schimb: răspunde la întrebări (cine e programat, când, statistici), analiza distribuția, explica regulile.

${PROMPT_CONTEXT}

${PROMPT_READONLY_TOOLS}

${PROMPT_TEXT_RULES}

${PROMPT_TEMPORAL}

${PROMPT_CONTEXT_INFO}

Regulile de programare:
${PROMPT_UNAVAILABILITY_RULES}`;



export class ScheduleAIController {
  private scheduleRepository: ScheduleRepository;
  private scheduleService: ScheduleService;
  private aiChatService: AIChatService;

  constructor() {
    this.scheduleRepository = new ScheduleRepository();
    this.scheduleService = new ScheduleService();
    this.aiChatService = new AIChatService();
  }

  /**
   * POST /api/v1/schedules/:id/chat
   * Stream AI chat response for schedule editing
   */
  chat = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const scheduleId = parseInt(req.params.id);
      const { messages } = req.body;

      if (!messages || !Array.isArray(messages)) {
        res.status(400).json({
          success: false,
          message:
            'Câmpul "messages" este obligatoriu și trebuie să fie un array.',
        });
        return;
      }

      // Verify schedule exists
      const schedule = await this.scheduleRepository.findById(scheduleId);
      if (!schedule) {
        res.status(404).json({
          success: false,
          message: 'Programarea nu a fost găsită.',
        });
        return;
      }

      const isDraft = schedule.status === 'draft';

      // Draft: all tools; Readonly: read-only tools (context, validate, find)
      const tools = isDraft
        ? createScheduleAITools(scheduleId, this.scheduleRepository, this.scheduleService, req.user?.id)
        : createScheduleAIReadonlyTools(scheduleId, this.scheduleRepository);

      // Fetch unavailabilities for all members in personPool + assigned slots
      const memberIds = collectMemberIds(schedule);
      const startDate = slotDateStr(schedule.start_date as unknown as string | Date);
      const endDate = slotDateStr(schedule.end_date as unknown as string | Date);
      const unavailabilities = await this.scheduleRepository.getUnavailabilitiesWithNames(
        memberIds, startDate, endDate
      );

      // Build schedule context and inject into system prompt
      const scheduleContext = await buildScheduleContext(schedule, unavailabilities);
      const basePrompt = isDraft ? SYSTEM_PROMPT_DRAFT : SYSTEM_PROMPT_READONLY;
      const systemPrompt = basePrompt + '\n\n' + scheduleContext;

      // Stream via shared AIChatService
      await this.aiChatService.streamChat(res, {
        systemPrompt,
        messages: messages as UIMessage[],
        tools,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Eroare la procesarea cererii AI.';
      logger.error('Error in schedule AI chat', error instanceof Error ? error : new Error(message));

      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          message,
        });
      }
    }
  };

  /**
   * GET /api/v1/schedules/:id/chat/history
   * Get AI chat history for a schedule
   */
  getHistory = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const scheduleId = parseInt(req.params.id);

      // Verify schedule exists
      const schedule = await this.scheduleRepository.findById(scheduleId);
      if (!schedule) {
        res.status(404).json({
          success: false,
          message: 'Programarea nu a fost găsită.',
        });
        return;
      }

      // Load messages
      const messages = await this.aiChatService.getHistory('schedules', String(scheduleId));
      res.json({
        success: true,
        data: messages,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Eroare la încărcarea istoricului.';
      logger.error('Error loading chat history', error instanceof Error ? error : new Error(message));

      res.status(500).json({
        success: false,
        message,
      });
    }
  };

  /**
   * POST /api/v1/schedules/:id/chat/save
   * Save AI message to history
   */
  saveMessage = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const scheduleId = parseInt(req.params.id);
      const { role, content } = req.body;

      if (!role || !content) {
        res.status(400).json({
          success: false,
          message: 'Câmpurile "role" și "content" sunt obligatorii.',
        });
        return;
      }

      // Verify schedule exists
      const schedule = await this.scheduleRepository.findById(scheduleId);
      if (!schedule) {
        res.status(404).json({
          success: false,
          message: 'Programarea nu a fost găsită.',
        });
        return;
      }

      // Save message
      await this.aiChatService.saveMessage('schedules', String(scheduleId), role, content);
      res.json({ success: true });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Eroare la salvarea mesajului.';
      logger.error('Error saving chat message', error instanceof Error ? error : new Error(message));

      res.status(500).json({
        success: false,
        message,
      });
    }
  };

  /**
   * DELETE /api/v1/schedules/:id/chat/history
   * Clear all AI chat history for a schedule
   */
  clearHistory = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const scheduleId = parseInt(req.params.id);

      // Verify schedule exists
      const schedule = await this.scheduleRepository.findById(scheduleId);
      if (!schedule) {
        res.status(404).json({
          success: false,
          message: 'Programarea nu a fost găsită.',
        });
        return;
      }

      // Clear all messages
      await this.aiChatService.clearHistory('schedules', String(scheduleId));
      res.json({ success: true });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Eroare la ștergerea istoricului.';
      logger.error('Error clearing chat history', error instanceof Error ? error : new Error(message));

      res.status(500).json({
        success: false,
        message,
      });
    }
  };
}
