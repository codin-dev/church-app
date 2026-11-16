import { MemberRepository, MemberFilters } from '../repositories/MemberRepository';
import { FamilyRepository } from '../repositories/FamilyRepository';
import { exportUtils, ExportColumn } from '../utils/exportUtils';
import { Logger } from '../utils/logger';
import { pool } from '../config/database';
import { MemberStatus } from '../types';
import { familyRole } from '../utils/familyRole';
import { MemberTagService } from './MemberTagService';

const logger = new Logger('ReportService');

export class ReportService {
  private memberRepository: MemberRepository;
  private familyRepository: FamilyRepository;
  private memberTags = new MemberTagService();

  constructor() {
    this.memberRepository = new MemberRepository();
    this.familyRepository = new FamilyRepository();
  }

  /**
   * Get standard export columns definition
   * Shared between export and template generation
   */
  private getEnhancedExportColumns(): ExportColumn[] {
    return [
      // Basic info
      { header: 'Prenume', key: 'prenume', width: 20 },
      { header: 'Nume', key: 'nume', width: 20 },
      { header: 'Nume Complet', key: 'nume_complet', width: 25 },
      { header: 'Data Nașterii', key: 'data_nasterii', width: 15 },
      { header: 'Vârstă', key: 'varsta', width: 10 },
      { header: 'Gen', key: 'gen', width: 12 },
      { header: 'Stare Civilă', key: 'stare_civila', width: 15 },

      // Contact
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Telefon', key: 'telefon', width: 15 },

      // Address
      { header: 'Oraș', key: 'oras', width: 20 },
      { header: 'Strada', key: 'strada', width: 25 },
      { header: 'Număr', key: 'numar', width: 10 },
      { header: 'Bloc', key: 'bloc', width: 10 },
      { header: 'Scara', key: 'scara', width: 10 },
      { header: 'Etaj', key: 'etaj', width: 10 },
      { header: 'Apartament', key: 'apartament', width: 12 },

      // Membership
      { header: 'Membru Înregistrat', key: 'membru_inregistrat', width: 18 },
      { header: 'Membru Din', key: 'membru_din', width: 15 },
      { header: 'Metoda', key: 'metoda', width: 12 },
      { header: 'Status', key: 'status', width: 15 },

      // Baptism
      { header: 'Botezat De', key: 'botezat_de', width: 25 },
      { header: 'Biserica Botez', key: 'biserica_botez', width: 25 },
      { header: 'Data Botez', key: 'data_botez', width: 15 },

      // Spouse (external)
      { header: 'Nume Soț/Soție (Extern)', key: 'nume_sot_sotie', width: 25 },
      { header: 'Religie Soț/Soție', key: 'religie_sot_sotie', width: 20 },

      // Family relationships
      { header: 'Familie', key: 'familie_nume', width: 30 },
      { header: 'Relație în Familie', key: 'relatie_in_familie', width: 18 },
      { header: 'Soț/Soție', key: 'sot_sotie', width: 25 },
      { header: 'Soț/Soție Data Nașterii', key: 'sot_sotie_data_nasterii', width: 20 },
      { header: 'Părinți', key: 'parinti', width: 30 },
      { header: 'Părinți Data Nașterii', key: 'parinti_data_nasterii', width: 25 },

      // Notes
      { header: 'Observații', key: 'observatii', width: 40 },
    ];
  }

  async generateMemberReport(
    filters: MemberFilters,
    format: 'excel' | 'csv'
  ): Promise<string> {
    const { members } = await this.memberRepository.findAll(filters, {
      page: 1,
      limit: 10000,
      sortBy: 'full_name',
      sortOrder: 'ASC',
    });

    const exportData = members.map(member => ({
      nume_complet: member.full_name,
      data_nasterii: exportUtils.formatDateForExport(member.birth_date),
      varsta: exportUtils.calculateAge(member.birth_date),
      gen: member.gender === 'M' ? 'Masculin' : 'Feminin',
      stare_civila: this.getMaritalStatusLabel(member.marital_status),
      membru_inregistrat: member.is_registered_member ? 'Da' : 'Nu',
      membru_din: exportUtils.formatDateForExport(member.member_since),
      metoda: member.member_method === 'B' ? 'Botez' : member.member_method === 'T' ? 'Transfer' : '',
      email: member.email || '',
      telefon: member.phone_number || '',
      oras: member.address_city || '',
      data_botez: member.baptism_date || '',
      biserica_botez: member.baptism_church || '',
    }));

    const columns: ExportColumn[] = [
      { header: 'Nume Complet', key: 'nume_complet', width: 25 },
      { header: 'Data Nașterii', key: 'data_nasterii', width: 15 },
      { header: 'Vârstă', key: 'varsta', width: 10 },
      { header: 'Gen', key: 'gen', width: 12 },
      { header: 'Stare Civilă', key: 'stare_civila', width: 15 },
      { header: 'Membru Înregistrat', key: 'membru_inregistrat', width: 18 },
      { header: 'Membru Din', key: 'membru_din', width: 15 },
      { header: 'Metoda', key: 'metoda', width: 12 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Telefon', key: 'telefon', width: 15 },
      { header: 'Oraș', key: 'oras', width: 20 },
      { header: 'Data Botez', key: 'data_botez', width: 15 },
      { header: 'Biserica Botez', key: 'biserica_botez', width: 25 },
    ];

    const fileName = `membri_${Date.now()}`;

    let filePath: string;
    if (format === 'excel') {
      filePath = await exportUtils.exportToExcel(exportData, columns, fileName);
    } else {
      filePath = await exportUtils.exportToCSV(exportData, columns, fileName);
    }

    logger.info('Member report generated', {
      format,
      totalMembers: members.length,
      filePath,
    });

    return filePath;
  }

  async generateDemographicsReport(): Promise<Record<string, unknown>> {
    const { members: allMembers } = await this.memberRepository.findAll({}, {
      page: 1,
      limit: 10000,
    });

    const totalMembers = allMembers.length;
    const registeredMembers = allMembers.filter(m => m.is_registered_member).length;
    const maleMembers = allMembers.filter(m => m.gender === 'M').length;
    const femaleMembers = allMembers.filter(m => m.gender === 'F').length;

    const ageGroups = {
      '0-12': 0,
      '13-17': 0,
      '18-35': 0,
      '36-55': 0,
      '56+': 0,
    };

    allMembers.forEach(member => {
      const age = exportUtils.calculateAge(member.birth_date);
      if (age <= 12) ageGroups['0-12']++;
      else if (age <= 17) ageGroups['13-17']++;
      else if (age <= 35) ageGroups['18-35']++;
      else if (age <= 55) ageGroups['36-55']++;
      else ageGroups['56+']++;
    });

    const maritalStatus = {
      single: allMembers.filter(m => m.marital_status === 'S').length,
      married: allMembers.filter(m => m.marital_status === 'M').length,
      widowed: allMembers.filter(m => m.marital_status === 'W').length,
      divorced: allMembers.filter(m => m.marital_status === 'D').length,
    };

    const membershipMethod = {
      baptism: allMembers.filter(m => m.member_method === 'B').length,
      transfer: allMembers.filter(m => m.member_method === 'T').length,
      notApplicable: allMembers.filter(m => !m.member_method).length,
    };

    logger.info('Demographics report generated', { totalMembers });

    return {
      totalMembers,
      registeredMembers,
      aparținători: totalMembers - registeredMembers,
      gender: {
        male: maleMembers,
        female: femaleMembers,
      },
      ageGroups,
      maritalStatus,
      membershipMethod,
    };
  }

  async generateBirthdayReport(month: number): Promise<string> {
    const { members } = await this.memberRepository.findAll({}, {
      page: 1,
      limit: 10000,
      sortBy: 'birth_date',
      sortOrder: 'ASC',
    });

    const birthdayMembers = members.filter(member => {
      const birthDate = new Date(member.birth_date);
      return birthDate.getMonth() + 1 === month;
    });

    const exportData = birthdayMembers.map(member => {
      const birthDate = new Date(member.birth_date);
      return {
        nume_complet: member.full_name,
        data_nasterii: exportUtils.formatDateForExport(member.birth_date),
        ziua: birthDate.getDate(),
        varsta: exportUtils.calculateAge(member.birth_date),
        telefon: member.phone_number || '',
        email: member.email || '',
      };
    }).sort((a, b) => a.ziua - b.ziua);

    const columns: ExportColumn[] = [
      { header: 'Nume Complet', key: 'nume_complet', width: 25 },
      { header: 'Data Nașterii', key: 'data_nasterii', width: 15 },
      { header: 'Ziua', key: 'ziua', width: 10 },
      { header: 'Vârstă', key: 'varsta', width: 10 },
      { header: 'Telefon', key: 'telefon', width: 15 },
      { header: 'Email', key: 'email', width: 30 },
    ];

    const monthNames = [
      'Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie',
      'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie',
    ];

    const fileName = `aniversari_${monthNames[month - 1]}_${Date.now()}`;

    const filePath = await exportUtils.exportToExcel(exportData, columns, fileName);

    logger.info('Birthday report generated', {
      month,
      totalBirthdays: birthdayMembers.length,
      filePath,
    });

    return filePath;
  }

  async generateGrowthReport(
    startDate: string,
    endDate: string
  ): Promise<string> {
    const { members } = await this.memberRepository.findAll(
      {
        memberSinceFrom: startDate,
        memberSinceTo: endDate,
      },
      {
        page: 1,
        limit: 10000,
        sortBy: 'member_since',
        sortOrder: 'ASC',
      }
    );

    const exportData = members.map(member => ({
      nume_complet: member.full_name,
      membru_din: exportUtils.formatDateForExport(member.member_since),
      metoda: member.member_method === 'B' ? 'Botez' : member.member_method === 'T' ? 'Transfer' : '',
      varsta: exportUtils.calculateAge(member.birth_date),
      gen: member.gender === 'M' ? 'Masculin' : 'Feminin',
    }));

    const columns: ExportColumn[] = [
      { header: 'Nume Complet', key: 'nume_complet', width: 25 },
      { header: 'Membru Din', key: 'membru_din', width: 15 },
      { header: 'Metoda', key: 'metoda', width: 12 },
      { header: 'Vârstă', key: 'varsta', width: 10 },
      { header: 'Gen', key: 'gen', width: 12 },
    ];

    const fileName = `crestere_${Date.now()}`;

    const filePath = await exportUtils.exportToExcel(exportData, columns, fileName);

    logger.info('Growth report generated', {
      startDate,
      endDate,
      newMembers: members.length,
      filePath,
    });

    return filePath;
  }

  async generateFamilyStatistics(): Promise<Record<string, unknown>> {
    const families = await this.familyRepository.getAllFamiliesWithStats();

    const totalFamilies = families.length;
    const familiesWithHead = families.filter(f => f.head_of_household_id).length;

    // Get marriage date statistics
    const marriageResult = await pool.query(
      `SELECT COUNT(*) as total,
        COUNT(marriage_date) as with_marriage_date,
        AVG(EXTRACT(YEAR FROM AGE(CURRENT_DATE, marriage_date)))::int as avg_marriage_years
      FROM families`
    );

    const totalMembers = families.reduce((sum, f) => sum + f.member_count, 0);
    const avgFamilySize = totalFamilies > 0 ? (totalMembers / totalFamilies).toFixed(2) : '0';

    // Family size distribution
    const sizeDistribution = {
      '1': families.filter(f => f.member_count === 1).length,
      '2': families.filter(f => f.member_count === 2).length,
      '3': families.filter(f => f.member_count === 3).length,
      '4': families.filter(f => f.member_count === 4).length,
      '5+': families.filter(f => f.member_count >= 5).length,
    };

    logger.info('Family statistics generated', { totalFamilies });

    return {
      totalFamilies,
      familiesWithHead,
      totalMembers,
      avgFamilySize: parseFloat(avgFamilySize),
      sizeDistribution,
      marriageStats: {
        totalWithMarriageDate: parseInt(marriageResult.rows[0].with_marriage_date),
        avgMarriageYears: marriageResult.rows[0].avg_marriage_years || 0,
      },
    };
  }

  async generateFamilyReport(format: 'excel' | 'csv'): Promise<string> {
    const families = await this.familyRepository.getAllFamiliesWithStats();

    // Get marriage dates
    const marriageData = await pool.query(
      `SELECT id, marriage_date FROM families`
    );
    const marriageMap = new Map(
      marriageData.rows.map(row => [row.id, row.marriage_date])
    );

    const exportData = families.map(family => ({
      nume_familie: family.family_name,
      sef_familie: family.head_name || 'Nu există',
      numar_membri: family.member_count,
      data_casatoriei: family.id && marriageMap.get(family.id)
        ? exportUtils.formatDateForExport(marriageMap.get(family.id))
        : '',
      ani_casatorie: family.id && marriageMap.get(family.id)
        ? exportUtils.calculateAge(marriageMap.get(family.id))
        : '',
      data_crearii: exportUtils.formatDateForExport(family.created_at),
    }));

    const columns: ExportColumn[] = [
      { header: 'Nume Familie', key: 'nume_familie', width: 30 },
      { header: 'Cap Familie', key: 'sef_familie', width: 25 },
      { header: 'Număr Membri', key: 'numar_membri', width: 15 },
      { header: 'Data Căsătoriei', key: 'data_casatoriei', width: 18 },
      { header: 'Ani Căsătorie', key: 'ani_casatorie', width: 15 },
      { header: 'Data Creării', key: 'data_crearii', width: 18 },
    ];

    const fileName = `familii_${Date.now()}`;

    let filePath: string;
    if (format === 'excel') {
      filePath = await exportUtils.exportToExcel(exportData, columns, fileName);
    } else {
      filePath = await exportUtils.exportToCSV(exportData, columns, fileName);
    }

    logger.info('Family report generated', {
      format,
      totalFamilies: families.length,
      filePath,
    });

    return filePath;
  }

  /**
   * Generate import template with same structure as enhanced export
   * Returns a CSV/Excel file with column headers and one example row
   * Uses shared column definitions to stay in sync with export
   */
  async generateImportTemplate(format: 'excel' | 'csv'): Promise<string> {
    // Get columns from shared method
    const columns = this.getEnhancedExportColumns();

    // Create a single example row showing valid values
    const exampleData = [
      {
        // Basic info
        prenume: 'Ion',
        nume: 'Popescu',
        nume_complet: 'Ion Popescu',
        data_nasterii: '1990-05-15',
        varsta: '(calculat automat)',
        gen: 'M sau F',
        stare_civila: 'S/M/W/D (Necăsătorit/Căsătorit/Văduv/Divorțat)',

        // Contact
        email: 'ion.popescu@exemplu.ro',
        telefon: '0721234567',

        // Address
        oras: 'București',
        strada: 'Strada Exemplu',
        numar: '10',
        bloc: 'A1',
        scara: 'B',
        etaj: '3',
        apartament: '12',

        // Membership
        membru_inregistrat: 'Da sau Nu',
        membru_din: '2020-01-15',
        metoda: 'B (Botez) sau T (Transfer)',
        status: 'active/transfer/excluded/deceased/manual',

        // Baptism
        botezat_de: 'Pastor Gheorghe Ionescu',
        biserica_botez: 'Biserica Exemplu',
        data_botez: '2020-01-20',

        // Spouse (if external to church)
        nume_sot_sotie: 'Maria Popescu (dacă nu e membru)',
        religie_sot_sotie: 'Creștină',

        // Family relationships
        familie_nume: 'Familia Popescu',
        relatie_in_familie: 'Cap/Sot/Sotie/Parinte/Copil',
        sot_sotie: 'Maria Popescu (dacă e membru)',
        sot_sotie_data_nasterii: '1992-03-20',
        parinti: 'Gheorghe Popescu; Ana Popescu',
        parinti_data_nasterii: '1960-01-10; 1962-05-15',

        // Notes
        observatii: 'Orice observații relevante',
      }
    ];

    const fileName = `template_import_membri`;

    let filePath: string;
    if (format === 'excel') {
      filePath = await exportUtils.exportToExcel(exampleData, columns, fileName);
    } else {
      filePath = await exportUtils.exportToCSV(exampleData, columns, fileName);
    }

    logger.info('Import template generated', { format, filePath });

    return filePath;
  }

  /**
   * Enhanced member export with ALL fields + family relationships
   * No IDs - uses smart detection based on names and dates
   */
  async generateEnhancedMemberExport(
    filters: MemberFilters,
    format: 'excel' | 'csv'
  ): Promise<string> {
    const { members } = await this.memberRepository.findAll(filters, {
      page: 1,
      limit: 10000,
      sortBy: 'full_name',
      sortOrder: 'ASC',
    });

    // Get all family relationships for these members
    const memberIds = members.map(m => m.id);
    const tagsByMember = await this.memberTags.tagsForMembers(memberIds);
    const familyRelationshipsQuery = await pool.query(
      `SELECT
        fr.member_id,
        fr.relationship_type,
        fr.related_member_id,
        fr.non_member_spouse_name,
        fr.non_member_spouse_is_alive,
        f.family_name,
        f.head_of_household_id,
        related.full_name as related_member_name,
        related.birth_date as related_member_birth_date
      FROM family_relationships fr
      INNER JOIN families f ON f.id = fr.family_id
      LEFT JOIN members related ON related.id = fr.related_member_id
      WHERE fr.member_id = ANY($1)
      ORDER BY fr.member_id, fr.relationship_type`,
      [memberIds]
    );

    // Build a map of member relationships
    const relationshipsMap = new Map<number, any[]>();
    familyRelationshipsQuery.rows.forEach(row => {
      if (!relationshipsMap.has(row.member_id)) {
        relationshipsMap.set(row.member_id, []);
      }
      relationshipsMap.get(row.member_id)!.push(row);
    });

    const exportData = members.map(member => {
      const relationships = relationshipsMap.get(member.id) || [];

      // Find family name (from any relationship)
      const familyName = relationships.length > 0 ? relationships[0].family_name : '';

      // Find relationship to family head
      const isHead = relationships.some(r => r.head_of_household_id === member.id);
      let relationshipToHead = '';
      if (isHead) {
        relationshipToHead = 'Cap';
      } else {
        // Check if spouse, parent, or child
        const role = familyRole(member.id, relationships);

        if (role === 'spouse') {
          relationshipToHead = member.gender === 'M' ? 'Sot' : 'Sotie';
        } else if (role === 'parent') {
          relationshipToHead = 'Parinte';
        } else if (role === 'child') {
          relationshipToHead = 'Copil';
        }
      }

      // Find spouse information (name + birth_date for smart detection)
      const spouseRelationship = relationships.find(r => r.relationship_type === 'spouse');
      let spouseName = '';
      let spouseBirthDate = '';
      if (spouseRelationship) {
        if (spouseRelationship.related_member_id) {
          spouseName = spouseRelationship.related_member_name || '';
          spouseBirthDate = spouseRelationship.related_member_birth_date
            ? exportUtils.formatDateForExport(spouseRelationship.related_member_birth_date)
            : '';
        } else {
          spouseName = spouseRelationship.non_member_spouse_name || '';
          spouseBirthDate = ''; // Non-members don't have birth dates in our system
        }
      }

      // Find parent information (for children) - name + birth_date
      const parentRelationships = relationships.filter(r => r.relationship_type === 'parent' && r.related_member_id);
      const parentNames = parentRelationships
        .filter(r => r.related_member_name)
        .map(r => r.related_member_name)
        .join('; ');
      const parentBirthDates = parentRelationships
        .filter(r => r.related_member_birth_date)
        .map(r => exportUtils.formatDateForExport(r.related_member_birth_date))
        .join('; ');

      return {
        // Basic info
        prenume: member.first_name,
        nume: member.last_name,
        nume_complet: member.full_name,
        data_nasterii: exportUtils.formatDateForExport(member.birth_date),
        varsta: exportUtils.calculateAge(member.birth_date),
        gen: member.gender === 'M' ? 'Masculin' : 'Feminin',
        stare_civila: this.getMaritalStatusLabel(member.marital_status),

        // Contact
        email: member.email || '',
        telefon: member.phone_number || '',

        // Address
        oras: member.address_city || '',
        strada: member.address_street || '',
        numar: member.address_street_no || '',
        bloc: member.address_block_no || '',
        scara: member.address_stairway || '',
        etaj: member.address_floor !== null ? member.address_floor.toString() : '',
        apartament: member.address_appartment_no !== null ? member.address_appartment_no.toString() : '',

        // Membership
        membru_inregistrat: member.is_registered_member ? 'Da' : 'Nu',
        membru_din: exportUtils.formatDateForExport(member.member_since),
        metoda: member.member_method === 'B' ? 'Botez' : member.member_method === 'T' ? 'Transfer' : '',
        status: this.getMemberStatusLabel(member.member_status),

        // Baptism
        botezat_de: member.baptised_by || '',
        biserica_botez: member.baptism_church || '',
        data_botez: member.baptism_date || '',

        // Spouse (if external to church)
        nume_sot_sotie: member.spouse_name || '',
        religie_sot_sotie: member.spouse_religion || '',

        // Family relationships
        familie_nume: familyName,
        relatie_in_familie: relationshipToHead,
        sot_sotie: spouseName,
        sot_sotie_data_nasterii: spouseBirthDate,
        parinti: parentNames,
        parinti_data_nasterii: parentBirthDates,

        // Notes
        observatii: member.notes || '',

        etichete: (tagsByMember.get(member.id) ?? []).map(tag => tag.name).join(', '),
      };
    });

    // The shared columns, plus the tags: export only, the import template has no tags column
    const columns = [...this.getEnhancedExportColumns(), { header: 'Etichete', key: 'etichete', width: 30 }];

    const fileName = `membri_export_complet_${Date.now()}`;

    let filePath: string;
    if (format === 'excel') {
      filePath = await exportUtils.exportToExcel(exportData, columns, fileName);
    } else {
      filePath = await exportUtils.exportToCSV(exportData, columns, fileName);
    }

    logger.info('Enhanced member export generated', {
      format,
      totalMembers: members.length,
      filePath,
    });

    return filePath;
  }

  private getMemberStatusLabel(status: MemberStatus): string {
    const labels: Record<MemberStatus, string> = {
      active: 'Activ',
      transfer: 'Transfer',
      excluded: 'Exclus',
      deceased: 'Decedat',
      manual: 'Manual',
    };
    return labels[status] || '';
  }

  private getMaritalStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      S: 'Necăsătorit(ă)',
      M: 'Căsătorit(ă)',
      W: 'Văduv(ă)',
      D: 'Divorțat(ă)',
    };
    return labels[status] || '';
  }
}
