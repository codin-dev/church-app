import { MemberLeaderGuard } from './MemberLeaderGuard';
import type { ServantActor } from './ServantLeadership';
import { pool } from '../config/database';
import { setAuditActor } from '../audit/actor';
import { Logger } from '../utils/logger';
import { Member } from '../types';
import * as Papa from 'papaparse';
import * as fs from 'fs';

const logger = new Logger('MemberImportService');

// Import result types
export interface ImportValidationError {
  row: number;
  field: string;
  message: string;
  value?: any;
}

export interface ImportPreviewRow {
  rowNumber: number;
  data: Partial<Member>;
  familyName?: string;
  relationshipToHead?: string;
  spouseName?: string;
  spouseBirthDate?: string;
  parentNames?: string;
  parentBirthDates?: string;
  warnings: string[];
  errors: ImportValidationError[];
  isDuplicate: boolean;
  duplicateOf?: string;
  action: 'create' | 'update' | 'skip';
}

export interface ImportResult {
  success: boolean;
  totalRows: number;
  created: number;
  updated: number;
  skipped: number;
  errors: ImportValidationError[];
  preview?: ImportPreviewRow[];
}

// CSV column mapping (flexible - supports various naming)
const COLUMN_MAPPINGS: Record<string, string[]> = {
  prenume: ['prenume', 'first_name', 'firstName'],
  nume: ['nume', 'last_name', 'lastName'],
  nume_complet: ['nume_complet', 'nume complet', 'full_name', 'fullName'],
  data_nasterii: ['data_nasterii', 'data nasterii', 'birth_date', 'birthDate', 'data_nașterii'],
  gen: ['gen', 'gender', 'sex'],
  stare_civila: ['stare_civila', 'stare civila', 'marital_status', 'maritalStatus'],
  email: ['email', 'e-mail'],
  telefon: ['telefon', 'phone', 'phone_number', 'phoneNumber'],
  oras: ['oras', 'oraș', 'city', 'address_city'],
  strada: ['strada', 'street', 'address_street'],
  numar: ['numar', 'număr', 'street_no', 'address_street_no'],
  bloc: ['bloc', 'block', 'address_block_no'],
  scara: ['scara', 'scară', 'stairway', 'address_stairway'],
  etaj: ['etaj', 'floor', 'address_floor'],
  apartament: ['apartament', 'apartment', 'address_appartment_no'],
  membru_inregistrat: ['membru_inregistrat', 'membru inregistrat', 'is_registered_member', 'registered'],
  membru_din: ['membru_din', 'membru din', 'member_since', 'memberSince'],
  metoda: ['metoda', 'metodă', 'method', 'member_method'],
  status: ['status', 'member_status', 'memberStatus'],
  botezat_de: ['botezat_de', 'botezat de', 'baptised_by', 'baptisedBy'],
  biserica_botez: ['biserica_botez', 'biserica botez', 'baptism_church', 'baptismChurch'],
  data_botez: ['data_botez', 'data botez', 'baptism_date', 'baptismDate'],
  nume_sot_sotie: ['nume_sot_sotie', 'nume sot sotie', 'spouse_name', 'spouseName'],
  religie_sot_sotie: ['religie_sot_sotie', 'religie sot sotie', 'spouse_religion', 'spouseReligion'],
  familie_nume: ['familie_nume', 'familie nume', 'family_name', 'familyName', 'familie'],
  relatie_in_familie: ['relatie_in_familie', 'relatie in familie', 'relationship_to_head', 'relationshipToHead', 'relație în familie'],
  sot_sotie: ['sot_sotie', 'sot sotie', 'spouse', 'soț soție'],
  sot_sotie_data_nasterii: ['sot_sotie_data_nasterii', 'sot sotie data nasterii', 'spouse_birth_date', 'spouseBirthDate', 'soț soție data nașterii'],
  parinti: ['parinti', 'părinți', 'parents', 'parent_names'],
  parinti_data_nasterii: ['parinti_data_nasterii', 'parinti data nasterii', 'parents_birth_dates', 'părinți data nașterii'],
  observatii: ['observatii', 'observații', 'notes', 'observații'],
};

// Required fields for member creation
const REQUIRED_FIELDS = ['prenume', 'nume', 'data_nasterii', 'gen'];

export class MemberImportService {
  private leaderGuard = new MemberLeaderGuard();

  /**
   * Normalize string for matching: lowercase + remove diacritics
   */
  private normalizeString(str: string): string {
    return str
      .toLowerCase()
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
      .replace(/ă/g, 'a')
      .replace(/â/g, 'a')
      .replace(/î/g, 'i')
      .replace(/ș/g, 's')
      .replace(/ț/g, 't');
  }

  /**
   * Parse and validate CSV file
   */
  async parseCSV(filePath: string): Promise<{ headers: string[]; rows: any[] }> {
    const fileContent = fs.readFileSync(filePath, 'utf8');

    return new Promise((resolve, reject) => {
      Papa.parse(fileContent, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (header: string) => this.normalizeString(header),
        complete: (results) => {
          resolve({
            headers: results.meta.fields || [],
            rows: results.data as any[],
          });
        },
        error: (error: any) => {
          reject(new Error(`Eroare la parsarea CSV: ${error.message}`));
        },
      });
    });
  }

  /**
   * Map CSV column to internal field name
   */
  private mapColumn(csvColumn: string): string | null {
    const normalized = this.normalizeString(csvColumn);

    for (const [internalField, aliases] of Object.entries(COLUMN_MAPPINGS)) {
      // Also normalize aliases for comparison
      const normalizedAliases = aliases.map(a => this.normalizeString(a));
      if (normalizedAliases.includes(normalized)) {
        return internalField;
      }
    }

    return null;
  }

  /**
   * Validate CSV headers - check if required fields are present
   */
  validateHeaders(headers: string[]): { valid: boolean; missing: string[]; mapped: Record<string, string>; foundHeaders: string[] } {
    const mapped: Record<string, string> = {};
    const missing: string[] = [];
    const foundHeaders: string[] = [];

    // Map all headers
    headers.forEach(header => {
      const mappedField = this.mapColumn(header);
      if (mappedField) {
        mapped[header] = mappedField;
        foundHeaders.push(mappedField);
      }
    });

    // Check for required fields
    REQUIRED_FIELDS.forEach(required => {
      const found = Object.values(mapped).includes(required);
      if (!found) {
        missing.push(required);
      }
    });

    return {
      valid: missing.length === 0,
      missing,
      mapped,
      foundHeaders,
    };
  }

  /**
   * Transform CSV row data to internal format
   */
  private transformRow(row: any, columnMapping: Record<string, string>): any {
    const transformed: any = {};

    Object.entries(row).forEach(([csvColumn, value]) => {
      const internalField = columnMapping[csvColumn];
      if (internalField) {
        transformed[internalField] = this.transformValue(internalField, value);
      }
    });

    return transformed;
  }

  /**
   * Convert date from DD.MM.YYYY to YYYY-MM-DD
   */
  private convertDateFormat(dateStr: string): string {
    if (!dateStr) return dateStr;

    // If already in YYYY-MM-DD format, return as is
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return dateStr;
    }

    // Convert DD.MM.YYYY to YYYY-MM-DD
    if (/^\d{2}\.\d{2}\.\d{4}$/.test(dateStr)) {
      const [day, month, year] = dateStr.split('.');
      return `${year}-${month}-${day}`;
    }

    // Convert DD/MM/YYYY to YYYY-MM-DD
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) {
      const [day, month, year] = dateStr.split('/');
      return `${year}-${month}-${day}`;
    }

    return dateStr;
  }

  /**
   * Transform individual values based on field type
   */
  private transformValue(field: string, value: any): any {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const strValue = String(value).trim();

    switch (field) {
      case 'data_nasterii':
      case 'membru_din':
      case 'sot_sotie_data_nasterii':
      case 'parinti_data_nasterii':
        // Convert date format
        return this.convertDateFormat(strValue);

      case 'data_botez':
        // Keep as free text (e.g., "iulie 2020", "vara anului 1986")
        return strValue;
      case 'gen':
        // Transform gender: Masculin/Bărbat/M -> M, Feminin/Femeie/F -> F
        const upperValue = strValue.toUpperCase();
        if (upperValue.startsWith('M') || upperValue.startsWith('B')) return 'M';
        if (upperValue.startsWith('F')) return 'F';
        return strValue;

      case 'stare_civila':
        // Transform marital status
        const maritalUpper = strValue.toUpperCase();
        if (maritalUpper.includes('NECĂ') || maritalUpper === 'S' || maritalUpper === 'SINGLE') return 'S';
        if (maritalUpper.includes('CĂS') || maritalUpper === 'M' || maritalUpper === 'MARRIED') return 'M';
        if (maritalUpper.includes('VĂD') || maritalUpper === 'W' || maritalUpper === 'WIDOWED') return 'W';
        if (maritalUpper.includes('DIV') || maritalUpper === 'D' || maritalUpper === 'DIVORCED') return 'D';
        return strValue;

      case 'membru_inregistrat':
        // Transform boolean: Da/Yes/True/1 -> true
        const boolUpper = strValue.toUpperCase();
        return boolUpper === 'DA' || boolUpper === 'YES' || boolUpper === 'TRUE' || boolUpper === '1';

      case 'metoda':
        // Transform member method: Botez/B -> B, Transfer/T -> T
        const methodUpper = strValue.toUpperCase();
        if (methodUpper.startsWith('B')) return 'B';
        if (methodUpper.startsWith('T')) return 'T';
        return null;

      case 'status':
        // Transform member status
        const statusLower = strValue.toLowerCase();
        if (statusLower.includes('activ')) return 'active';
        if (statusLower.includes('transfer')) return 'transfer';
        if (statusLower.includes('exclu')) return 'excluded';
        if (statusLower.includes('dece')) return 'deceased';
        return 'active'; // Default

      case 'relatie_in_familie':
        // Normalize relationship: Cap/Sot/Sotie/Parinte/Copil
        const relUpper = strValue.toUpperCase();
        if (relUpper.includes('CAP')) return 'Cap';
        if (relUpper.includes('SOT') && !relUpper.includes('IE')) return 'Sot';
        if (relUpper.includes('SOTIE') || relUpper.includes('SOȚIE')) return 'Sotie';
        if (relUpper.includes('PARINTE') || relUpper.includes('PĂRINTE')) return 'Parinte';
        if (relUpper.includes('COPIL')) return 'Copil';
        return strValue;

      case 'etaj':
      case 'apartament':
        // Parse as integer
        const parsed = parseInt(strValue);
        return isNaN(parsed) ? null : parsed;

      default:
        return strValue;
    }
  }

  /**
   * Validate a single row of data
   */
  private validateRow(rowData: any, rowNumber: number): ImportValidationError[] {
    const errors: ImportValidationError[] = [];

    // Check required fields
    if (!rowData.prenume) {
      errors.push({
        row: rowNumber,
        field: 'prenume',
        message: 'Prenumele este obligatoriu',
      });
    }

    if (!rowData.nume) {
      errors.push({
        row: rowNumber,
        field: 'nume',
        message: 'Numele este obligatoriu',
      });
    }

    if (!rowData.data_nasterii) {
      errors.push({
        row: rowNumber,
        field: 'data_nasterii',
        message: 'Data nașterii este obligatorie',
      });
    } else {
      // Validate date format
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(rowData.data_nasterii)) {
        errors.push({
          row: rowNumber,
          field: 'data_nasterii',
          message: 'Data nașterii trebuie să fie în format YYYY-MM-DD',
          value: rowData.data_nasterii,
        });
      }
    }

    if (!rowData.gen || (rowData.gen !== 'M' && rowData.gen !== 'F')) {
      errors.push({
        row: rowNumber,
        field: 'gen',
        message: 'Genul trebuie să fie M sau F',
        value: rowData.gen,
      });
    }

    // Validate email format if provided
    if (rowData.email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(rowData.email)) {
        errors.push({
          row: rowNumber,
          field: 'email',
          message: 'Formatul email-ului este invalid',
          value: rowData.email,
        });
      }
    }

    return errors;
  }

  /**
   * Check for duplicate members using smart detection:
   * - full_name + birth_date + email (if exists)
   */
  private async findDuplicateMember(rowData: any): Promise<Member | null> {
    // IMPORTANT: Use same logic as createMember/updateMember for consistency
    const fullName = rowData.nume_complet || `${rowData.prenume} ${rowData.nume}`.trim();

    let query = `
      SELECT * FROM members
      WHERE deleted = false
        AND full_name ILIKE $1
        AND birth_date = $2
    `;
    const params: any[] = [fullName, rowData.data_nasterii];

    // If email is provided, use it for better matching
    if (rowData.email) {
      query += ` AND email ILIKE $3`;
      params.push(rowData.email);
    }

    query += ` LIMIT 1`;

    const result = await pool.query(query, params);
    return result.rows[0] || null;
  }

  /**
   * Preview import - validate and show what will happen
   */
  async previewImport(filePath: string): Promise<ImportResult> {
    try {
      // Parse CSV
      const { headers, rows } = await this.parseCSV(filePath);

      // Validate row count (max 1000 rows)
      if (rows.length > 1000) {
        return {
          success: false,
          totalRows: rows.length,
          created: 0,
          updated: 0,
          skipped: 0,
          errors: [
            {
              row: 0,
              field: 'file',
              message: `Fișierul CSV conține ${rows.length} rânduri. Maximum permis: 1000 rânduri. Împărțiți fișierul în mai multe părți mai mici.`,
            }
          ],
        };
      }

      // Validate headers
      const headerValidation = this.validateHeaders(headers);
      if (!headerValidation.valid) {
        const fieldLabels: Record<string, string> = {
          prenume: 'Prenume',
          nume: 'Nume',
          data_nasterii: 'Data Nașterii',
          gen: 'Gen',
        };

        return {
          success: false,
          totalRows: 0,
          created: 0,
          updated: 0,
          skipped: 0,
          errors: [
            {
              row: 0,
              field: 'headers',
              message: `Coloane obligatorii lipsesc: ${headerValidation.missing.map(f => fieldLabels[f] || f).join(', ')}. Coloane găsite: ${headerValidation.foundHeaders.length > 0 ? headerValidation.foundHeaders.join(', ') : 'niciuna'}`,
            }
          ],
        };
      }

      // Process rows
      const preview: ImportPreviewRow[] = [];
      const allErrors: ImportValidationError[] = [];
      let created = 0;
      let updated = 0;
      let skipped = 0;

      for (let i = 0; i < rows.length; i++) {
        const rowNumber = i + 2; // +2 because: +1 for 1-based indexing, +1 for header row
        const row = rows[i];

        // Transform row data
        const rowData = this.transformRow(row, headerValidation.mapped);

        // Validate row
        const rowErrors = this.validateRow(rowData, rowNumber);

        // Determine action
        let action: 'create' | 'update' | 'skip' = 'skip';
        let duplicate: Member | null = null;
        let isDuplicate = false;

        if (rowErrors.length > 0) {
          // Has validation errors - will be skipped
          allErrors.push(...rowErrors);
          skipped++;
          action = 'skip';
        } else {
          // Valid row - check for duplicates
          duplicate = await this.findDuplicateMember(rowData);
          isDuplicate = duplicate !== null;
          action = isDuplicate ? 'update' : 'create';

          if (isDuplicate) {
            updated++;
          } else {
            created++;
          }
        }

        const warnings: string[] = [];

        // Add warnings for missing optional but important fields
        if (!rowData.email) warnings.push('Email lipsește');
        if (!rowData.telefon) warnings.push('Telefon lipsește');
        if (!rowData.familie_nume) warnings.push('Numele familiei lipsește');

        // Always add to preview - even if has errors
        preview.push({
          rowNumber,
          data: rowData,
          familyName: rowData.familie_nume,
          relationshipToHead: rowData.relatie_in_familie,
          spouseName: rowData.sot_sotie,
          spouseBirthDate: rowData.sot_sotie_data_nasterii,
          parentNames: rowData.parinti,
          parentBirthDates: rowData.parinti_data_nasterii,
          warnings,
          errors: rowErrors, // Include errors per row
          isDuplicate,
          duplicateOf: isDuplicate ? duplicate!.full_name : undefined,
          action,
        });
      }

      return {
        success: allErrors.length === 0,
        totalRows: rows.length,
        created,
        updated,
        skipped,
        errors: allErrors,
        preview: preview, // Return all rows (max 1000 validated above)
      };
    } catch (error) {
      const err = error as Error;
      logger.error('Preview import failed', err);
      return {
        success: false,
        totalRows: 0,
        created: 0,
        updated: 0,
        skipped: 0,
        errors: [{
          row: 0,
          field: 'file',
          message: err.message,
        }],
      };
    }
  }

  /**
   * Execute import - actually create/update members and families
   * @param selectedRows - Optional array of row numbers to import (if not provided, import all valid rows)
   */
  async executeImport(
    filePath: string,
    userId: number,
    selectedRows?: number[],
    actor: ServantActor = { id: userId, roles: [], isAdmin: false }
  ): Promise<ImportResult> {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      await setAuditActor(client, { userId, source: 'import' });

      // Parse CSV
      const { headers, rows } = await this.parseCSV(filePath);

      // Validate row count (max 1000 rows)
      if (rows.length > 1000) {
        await client.query('ROLLBACK');
        return {
          success: false,
          totalRows: rows.length,
          created: 0,
          updated: 0,
          skipped: 0,
          errors: [
            {
              row: 0,
              field: 'file',
              message: `Fișierul CSV conține ${rows.length} rânduri. Maximum permis: 1000 rânduri.`,
            }
          ],
        };
      }

      // Validate headers
      const headerValidation = this.validateHeaders(headers);
      if (!headerValidation.valid) {
        await client.query('ROLLBACK');
        return {
          success: false,
          totalRows: 0,
          created: 0,
          updated: 0,
          skipped: 0,
          errors: headerValidation.missing.map(field => ({
            row: 0,
            field,
            message: `Coloana obligatorie lipsește: ${field}`,
          })),
        };
      }

      const errors: ImportValidationError[] = [];
      let created = 0;
      let updated = 0;
      let skipped = 0;

      // Track families to create (name -> family_id)
      const familyMap = new Map<string, number>();

      // Create set for faster lookup if selectedRows provided
      const selectedRowsSet = selectedRows ? new Set(selectedRows) : null;

      // Process rows
      for (let i = 0; i < rows.length; i++) {
        const rowNumber = i + 2;
        const row = rows[i];

        // Skip if row is not in selectedRows (when selective import is enabled)
        if (selectedRowsSet && !selectedRowsSet.has(rowNumber)) {
          skipped++;
          continue;
        }

        try {
          // Transform row data
          const rowData = this.transformRow(row, headerValidation.mapped);

          // Validate row
          const rowErrors = this.validateRow(rowData, rowNumber);
          if (rowErrors.length > 0) {
            errors.push(...rowErrors);
            skipped++;
            continue;
          }

          // Check for duplicates
          const duplicate = await this.findDuplicateMember(rowData);

          let memberId: number;

          if (duplicate) {
            // A leader's file changes only the way the member flow allows; the row is reported and skipped otherwise
            await this.assertLeaderRowAllowed(duplicate, rowData, actor);
            // Update existing member
            memberId = await this.updateMember(client, duplicate.id, rowData, userId);
            updated++;
          } else {
            // Create new member
            memberId = await this.createMember(client, rowData, userId);
            created++;
          }

          // Handle family and relationships if provided
          if (rowData.familie_nume) {
            const familyId = await this.getOrCreateFamily(client, rowData.familie_nume, familyMap, userId);

            // Add member to family with relationship
            await this.addMemberToFamily(
              client,
              familyId,
              memberId,
              rowData.relatie_in_familie,
              rowData.sot_sotie,
              rowData.sot_sotie_data_nasterii,
              rowData.parinti,
              rowData.parinti_data_nasterii
            );
          }
        } catch (error: any) {
          errors.push({
            row: rowNumber,
            field: 'processing',
            message: error.message,
          });
          skipped++;
        }
      }

      // If there are critical errors, rollback
      if (errors.length > rows.length * 0.5) { // More than 50% errors
        await client.query('ROLLBACK');
        return {
          success: false,
          totalRows: rows.length,
          created: 0,
          updated: 0,
          skipped: rows.length,
          errors,
        };
      }

      await client.query('COMMIT');

      logger.info('Import completed', { totalRows: rows.length, created, updated, skipped });

      return {
        success: true,
        totalRows: rows.length,
        created,
        updated,
        skipped,
        errors,
      };
    } catch (error) {
      const err = error as Error;
      await client.query('ROLLBACK');
      logger.error('Import failed', err);

      return {
        success: false,
        totalRows: 0,
        created: 0,
        updated: 0,
        skipped: 0,
        errors: [{
          row: 0,
          field: 'import',
          message: err.message,
        }],
      };
    } finally {
      client.release();
    }
  }

  /**
   * Create a new member
   */
  private async createMember(client: any, rowData: any, userId: number): Promise<number> {
    const fullName = rowData.nume_complet || `${rowData.prenume} ${rowData.nume}`.trim();

    const result = await client.query(
      `INSERT INTO members (
        first_name, last_name, full_name, birth_date, gender, marital_status,
        spouse_name, spouse_religion, email, phone_number,
        baptised_by, baptism_church, baptism_date, member_since, member_method,
        address_city, address_street, address_street_no, address_block_no,
        address_stairway, address_floor, address_appartment_no, notes,
        is_registered_member, member_status, created_by, updated_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
        $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27
      ) RETURNING id`,
      [
        rowData.prenume,
        rowData.nume,
        fullName,
        rowData.data_nasterii,
        rowData.gen,
        rowData.stare_civila || 'S',
        rowData.nume_sot_sotie,
        rowData.religie_sot_sotie,
        rowData.email,
        rowData.telefon,
        rowData.botezat_de,
        rowData.biserica_botez,
        rowData.data_botez,
        rowData.membru_din,
        rowData.metoda,
        rowData.oras,
        rowData.strada,
        rowData.numar,
        rowData.bloc,
        rowData.scara,
        rowData.etaj,
        rowData.apartament,
        rowData.observatii,
        rowData.membru_inregistrat || false,
        rowData.status || 'active',
        userId,
        userId,
      ]
    );

    return result.rows[0].id;
  }

  /**
   * Same rules as editing the member file: a leader cannot be unregistered from here (that goes through the servants
   * flow, which takes the Pastor role back), and the contact of a leader without an account changes only by who may
   * give the Pastor role. Throws a Romanian message, which becomes the error of that row.
   */
  private async assertLeaderRowAllowed(existing: Member, rowData: any, actor: ServantActor): Promise<void> {
    if (rowData.membru_inregistrat === false && existing.is_registered_member) {
      await this.leaderGuard.assertCanLeaveList(existing.id);
    }
    const differs = (next: unknown, now: string | null) =>
      typeof next === 'string' && next.trim() !== '' && next.trim() !== (now ?? '').trim();
    if (differs(rowData.email, existing.email) || differs(rowData.telefon, existing.phone_number)) {
      await this.leaderGuard.assertMayChangeContact(actor, existing.id);
    }
  }

  /**
   * Update an existing member
   */
  private async updateMember(client: any, memberId: number, rowData: any, userId: number): Promise<number> {
    const fullName = rowData.nume_complet || `${rowData.prenume} ${rowData.nume}`.trim();

    await client.query(
      `UPDATE members SET
        first_name = $1,
        last_name = $2,
        full_name = $3,
        birth_date = $4,
        gender = $5,
        marital_status = COALESCE($6, marital_status),
        spouse_name = COALESCE($7, spouse_name),
        spouse_religion = COALESCE($8, spouse_religion),
        email = COALESCE($9, email),
        phone_number = COALESCE($10, phone_number),
        baptised_by = COALESCE($11, baptised_by),
        baptism_church = COALESCE($12, baptism_church),
        baptism_date = COALESCE($13, baptism_date),
        member_since = COALESCE($14, member_since),
        member_method = COALESCE($15, member_method),
        address_city = COALESCE($16, address_city),
        address_street = COALESCE($17, address_street),
        address_street_no = COALESCE($18, address_street_no),
        address_block_no = COALESCE($19, address_block_no),
        address_stairway = COALESCE($20, address_stairway),
        address_floor = COALESCE($21, address_floor),
        address_appartment_no = COALESCE($22, address_appartment_no),
        notes = COALESCE($23, notes),
        is_registered_member = COALESCE($24, is_registered_member),
        member_status = COALESCE($25, member_status),
        updated_by = $26,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $27 AND deleted = false`,
      [
        rowData.prenume,
        rowData.nume,
        fullName,
        rowData.data_nasterii,
        rowData.gen,
        rowData.stare_civila,
        rowData.nume_sot_sotie,
        rowData.religie_sot_sotie,
        rowData.email,
        rowData.telefon,
        rowData.botezat_de,
        rowData.biserica_botez,
        rowData.data_botez,
        rowData.membru_din,
        rowData.metoda,
        rowData.oras,
        rowData.strada,
        rowData.numar,
        rowData.bloc,
        rowData.scara,
        rowData.etaj,
        rowData.apartament,
        rowData.observatii,
        rowData.membru_inregistrat,
        rowData.status,
        userId,
        memberId,
      ]
    );

    return memberId;
  }

  /**
   * Get or create family by name
   * Smart naming: ensures unique family names
   */
  private async getOrCreateFamily(
    client: any,
    familyName: string,
    familyMap: Map<string, number>,
    userId: number
  ): Promise<number> {
    // Check cache first
    if (familyMap.has(familyName)) {
      return familyMap.get(familyName)!;
    }

    // Check if family exists in database
    const existingFamily = await client.query(
      `SELECT id FROM families WHERE family_name = $1`,
      [familyName]
    );

    if (existingFamily.rows.length > 0) {
      const familyId = existingFamily.rows[0].id;
      familyMap.set(familyName, familyId);
      return familyId;
    }

    // Create new family
    const newFamily = await client.query(
      `INSERT INTO families (family_name, created_by, updated_by)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [familyName, userId, userId]
    );

    const familyId = newFamily.rows[0].id;
    familyMap.set(familyName, familyId);

    return familyId;
  }

  /**
   * Add member to family with relationships
   */
  private async addMemberToFamily(
    client: any,
    familyId: number,
    memberId: number,
    relationshipToHead: string | null,
    spouseName: string | null,
    spouseBirthDate: string | null,
    parentNames: string | null,
    parentBirthDates: string | null
  ): Promise<void> {
    // Check if member is already in this family
    const existing = await client.query(
      `SELECT id FROM family_relationships WHERE family_id = $1 AND member_id = $2`,
      [familyId, memberId]
    );

    if (existing.rows.length > 0) {
      // Already exists, skip
      return;
    }

    // Set as head if relationship is 'Cap'
    if (relationshipToHead === 'Cap') {
      await client.query(
        `UPDATE families SET head_of_household_id = $1 WHERE id = $2`,
        [memberId, familyId]
      );
    }

    // Add spouse relationship if provided
    if (spouseName && (relationshipToHead === 'Sot' || relationshipToHead === 'Sotie')) {
      const spouseMember = await this.findMemberByNameAndDate(client, spouseName, spouseBirthDate);

      if (spouseMember) {
        // Link to existing member
        await client.query(
          `INSERT INTO family_relationships (family_id, member_id, relationship_type, related_member_id)
           VALUES ($1, $2, 'spouse', $3)
           ON CONFLICT DO NOTHING`,
          [familyId, memberId, spouseMember.id]
        );

        // Add reciprocal relationship
        await client.query(
          `INSERT INTO family_relationships (family_id, member_id, relationship_type, related_member_id)
           VALUES ($1, $2, 'spouse', $3)
           ON CONFLICT DO NOTHING`,
          [familyId, spouseMember.id, memberId]
        );
      } else {
        // Non-member spouse
        await client.query(
          `INSERT INTO family_relationships (family_id, member_id, relationship_type, non_member_spouse_name)
           VALUES ($1, $2, 'spouse', $3)
           ON CONFLICT DO NOTHING`,
          [familyId, memberId, spouseName]
        );
      }
    }

    // Add parent relationships if provided
    if (parentNames && relationshipToHead === 'Copil') {
      const parentNameList = parentNames.split(';').map(n => n.trim()).filter(n => n);
      const parentDateList = parentBirthDates ? parentBirthDates.split(';').map(d => d.trim()).filter(d => d) : [];

      for (let i = 0; i < parentNameList.length; i++) {
        const parentName = parentNameList[i];
        const parentDate = parentDateList[i] || null;

        const parentMember = await this.findMemberByNameAndDate(client, parentName, parentDate);

        if (parentMember) {
          // Link to existing parent member
          await client.query(
            `INSERT INTO family_relationships (family_id, member_id, relationship_type, related_member_id)
             VALUES ($1, $2, 'parent', $3)
             ON CONFLICT DO NOTHING`,
            [familyId, memberId, parentMember.id]
          );

          // Add reciprocal child relationship
          await client.query(
            `INSERT INTO family_relationships (family_id, member_id, relationship_type, related_member_id)
             VALUES ($1, $2, 'child', $3)
             ON CONFLICT DO NOTHING`,
            [familyId, parentMember.id, memberId]
          );
        }
      }
    }

    // Add basic family membership (no specific relationship)
    const basicRelType = relationshipToHead === 'Copil' ? 'child' :
                         (relationshipToHead === 'Parinte' ? 'parent' :
                         (relationshipToHead === 'Sot' || relationshipToHead === 'Sotie' ? 'spouse' : 'child'));

    await client.query(
      `INSERT INTO family_relationships (family_id, member_id, relationship_type)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [familyId, memberId, basicRelType]
    );
  }

  /**
   * Find member by name and birth date (smart detection)
   */
  private async findMemberByNameAndDate(
    client: any,
    name: string,
    birthDate: string | null
  ): Promise<{ id: number; full_name: string } | null> {
    if (!name) return null;

    let query = `
      SELECT id, full_name FROM members
      WHERE deleted = false AND full_name ILIKE $1
    `;
    const params: any[] = [name];

    if (birthDate) {
      query += ` AND birth_date = $2`;
      params.push(birthDate);
    }

    query += ` LIMIT 1`;

    const result = await client.query(query, params);
    return result.rows[0] || null;
  }
}
