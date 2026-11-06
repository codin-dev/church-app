import { AuditLogRepository } from '../repositories/AuditLogRepository';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { AccessRoleRepository } from '../repositories/AccessRoleRepository';
import { AccessAuditRow, AccessHistoryView, toAccessHistoryEntry } from '../access/accessHistory';
import {
  AuditRow, HistoryPageDto, HistoryView, referencedIds, takeEntries, toHistoryEntries,
} from '../audit/history';

/** Entries shown per page */
const PAGE_SIZE = 10;
/** Rows read per page: room for whole transactions behind those entries */
const PAGE_ROWS = 60;

/** Who changed what, read back from the audit logs for a member's, family's, song's or role's page. */
export class HistoryService {
  constructor(
    private readonly auditLog = new AuditLogRepository(),
    private readonly accessAudit = new AccessAuditRepository(),
    private readonly roles = new AccessRoleRepository(),
  ) {}

  async forMember(memberId: number, beforeId?: number): Promise<HistoryPageDto> {
    return this.page(await this.auditLog.forMember(memberId, PAGE_ROWS + 1, beforeId), 'member');
  }

  async forFamily(familyId: number, beforeId?: number): Promise<HistoryPageDto> {
    return this.page(await this.auditLog.forFamily(familyId, PAGE_ROWS + 1, beforeId), 'family');
  }

  async forSong(songId: number, beforeId?: number): Promise<HistoryPageDto> {
    return this.page(await this.auditLog.forSong(songId, PAGE_ROWS + 1, beforeId), 'song');
  }

  /** A role's history comes from the access log: one row is one entry. */
  async forRole(roleId: number, beforeId?: number): Promise<HistoryPageDto> {
    const [rows, catalog] = await Promise.all([
      this.accessAudit.forRole(roleId, PAGE_SIZE + 1, beforeId),
      this.roles.permissionCatalog(),
    ]);
    return this.accessPage(rows, 'role', catalog);
  }

  /** An account's history: roles given and taken, invitation, deactivation, sessions. */
  async forUser(userId: number, beforeId?: number): Promise<HistoryPageDto> {
    return this.accessPage(await this.accessAudit.forUser(userId, PAGE_SIZE + 1, beforeId), 'user');
  }

  private accessPage(rows: AccessAuditRow[], view: AccessHistoryView, catalog?: Record<string, string>): HistoryPageDto {
    const kept = rows.slice(0, PAGE_SIZE);
    const hasMore = rows.length > PAGE_SIZE;
    return {
      entries: kept.map(row => toAccessHistoryEntry(row, view, catalog)),
      hasMore,
      nextBefore: hasMore ? Number(kept[kept.length - 1].id) : null,
    };
  }

  private async page(fetched: AuditRow[], view: HistoryView): Promise<HistoryPageDto> {
    const { rows, hasMore, nextBefore } = takeEntries(fetched, PAGE_ROWS, PAGE_SIZE);
    const { memberIds, familyIds, categoryIds } = referencedIds(rows);
    const names = await this.auditLog.names(memberIds, familyIds, categoryIds);
    return { entries: toHistoryEntries(rows, view, names), hasMore, nextBefore };
  }
}
