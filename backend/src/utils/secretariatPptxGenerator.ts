import PptxGenJS from 'pptxgenjs';
import * as path from 'path';
import * as fs from 'fs/promises';

const COLORS = {
  primary: '2563EB',
  primaryDark: '1E40AF',
  success: '16A34A',
  warning: 'F59E0B',
  danger: 'DC2626',
  gray: '6B7280',
  lightGray: 'F3F4F6',
  white: 'FFFFFF',
  black: '1F2937',
};

export class SecretariatPptxGenerator {
  private pptx: PptxGenJS;

  constructor(private readonly churchName: string = '') {
    this.pptx = new PptxGenJS();
    this.pptx.layout = 'LAYOUT_16x9';
    this.pptx.author = this.churchName || 'Portalul bisericii';
  }

  async generate(reportData: Record<string, unknown>, outputDir: string): Promise<string> {
    const data = reportData as any;
    const year = data.year;

    this.addCoverSlide(year);
    this.addSummarySlide(data.summary, year);

    if (data.memberAgeDistribution?.length > 0) {
      this.addAgeDistributionSlide(data.memberAgeDistribution, `Distribuție pe vârste — Membri ${year}`, COLORS.primary);
    }

    if (data.dependentAgeDistribution?.length > 0) {
      this.addAgeDistributionSlide(data.dependentAgeDistribution, `Distribuție pe vârste — Aparținători ${year}`, COLORS.success);
    }

    this.addGenderSlide(data.genderDistribution, year);

    if (data.newMembers?.length > 0) {
      this.addNewMembersSlide(data.newMembers, year);
    }

    const events = data.events || {};
    if (events.baptisms?.length > 0) this.addBaptismsSlide(events.baptisms, year);
    if (events.blessings?.length > 0) this.addBlessingsSlide(events.blessings, year);
    if (events.weddings?.length > 0) this.addWeddingsSlide(events.weddings, year);
    if (events.ordinations?.length > 0) this.addOrdinationsSlide(events.ordinations, year);
    if (events.funerals?.length > 0) this.addFuneralsSlide(events.funerals, year);

    await fs.mkdir(outputDir, { recursive: true });
    const fileName = `secretariat-report-${year}-${Date.now()}.pptx`;
    const filePath = path.join(outputDir, fileName);
    await this.pptx.writeFile({ fileName: filePath });
    return filePath;
  }

  private addCoverSlide(year: number): void {
    const slide = this.pptx.addSlide();
    slide.background = { color: COLORS.primaryDark };

    slide.addText('Dare de Seamă Secretariat', {
      x: 0.5, y: 1.5, w: 9, h: 1.2,
      fontSize: 36, color: COLORS.white, bold: true, align: 'center',
    });
    slide.addText(String(year), {
      x: 0.5, y: 2.8, w: 9, h: 1,
      fontSize: 48, color: COLORS.white, bold: true, align: 'center',
    });
    if (this.churchName) {
      slide.addText(this.churchName, {
        x: 0.5, y: 4.2, w: 9, h: 0.6,
        fontSize: 18, color: COLORS.white, align: 'center',
      });
    }
  }

  private addSummarySlide(summary: any, year: number): void {
    const slide = this.pptx.addSlide();
    slide.addText(`Sumar ${year}`, {
      x: 0.5, y: 0.3, w: 9, h: 0.6,
      fontSize: 24, color: COLORS.black, bold: true,
    });

    const cards = [
      { label: 'Membri Înscriși', value: summary.totalMembers, color: COLORS.primary },
      { label: 'Aparținători', value: summary.totalDependents, color: COLORS.success },
      { label: 'Familii', value: summary.totalFamilies, color: COLORS.warning },
    ];

    cards.forEach((card, i) => {
      const x = 0.5 + i * 3.1;
      slide.addShape(this.pptx.ShapeType.roundRect, {
        x, y: 1.5, w: 2.8, h: 2.5,
        fill: { color: card.color },
        rectRadius: 0.1,
      });
      slide.addText(String(card.value), {
        x, y: 1.8, w: 2.8, h: 1.2,
        fontSize: 48, color: COLORS.white, bold: true, align: 'center',
      });
      slide.addText(card.label, {
        x, y: 3.0, w: 2.8, h: 0.6,
        fontSize: 16, color: COLORS.white, align: 'center',
      });
    });
  }

  private addAgeDistributionSlide(distribution: any[], title: string, color: string): void {
    const slide = this.pptx.addSlide();
    slide.addText(title, {
      x: 0.5, y: 0.3, w: 9, h: 0.6,
      fontSize: 24, color: COLORS.black, bold: true,
    });

    slide.addChart(this.pptx.ChartType.bar, [
      {
        name: 'Persoane',
        labels: distribution.map((d: any) => d.range),
        values: distribution.map((d: any) => d.count),
      },
    ], {
      x: 0.5, y: 1.2, w: 9, h: 4,
      showValue: true,
      catAxisLabelFontSize: 12,
      chartColors: [color],
      catAxisOrientation: 'minMax',
    });
  }

  private addGenderSlide(genderDist: any, year: number): void {
    const slide = this.pptx.addSlide();
    slide.addText(`Distribuție pe gen — Membri ${year}`, {
      x: 0.5, y: 0.3, w: 9, h: 0.6,
      fontSize: 24, color: COLORS.black, bold: true,
    });

    slide.addChart(this.pptx.ChartType.pie, [
      {
        name: 'Gen',
        labels: ['Bărbați', 'Femei'],
        values: [genderDist.M || 0, genderDist.F || 0],
      },
    ], {
      x: 1.5, y: 1.2, w: 7, h: 4,
      showPercent: true,
      showLegend: true,
      legendPos: 'b',
      legendFontSize: 14,
      chartColors: [COLORS.primary, COLORS.danger],
    });
  }

  private makeTableHeader(columns: string[], color: string): any[] {
    return columns.map(text => ({
      text,
      options: { bold: true, color: COLORS.white, fill: { color }, fontSize: 12 },
    }));
  }

  private makeTableRow(cells: string[]): any[] {
    return cells.map(text => ({
      text: text || '-',
      options: { fontSize: 11 },
    }));
  }

  private addNewMembersSlide(newMembers: any[], year: number): void {
    const slide = this.pptx.addSlide();
    slide.addText(`Membri Noi în ${year}`, {
      x: 0.5, y: 0.3, w: 9, h: 0.6,
      fontSize: 24, color: COLORS.black, bold: true,
    });

    const headerRow = this.makeTableHeader(['#', 'Nume', 'Data', 'Metoda'], COLORS.primary);
    const dataRows = newMembers.map((m: any, i: number) =>
      this.makeTableRow([String(i + 1), m.name, m.date, m.method === 'B' ? 'Botez' : 'Transfer'])
    );

    slide.addTable([headerRow, ...dataRows], {
      x: 0.5, y: 1.2, w: 9,
      colW: [0.6, 4, 2.2, 2.2],
      border: { type: 'solid', pt: 0.5, color: 'CCCCCC' },
      rowH: 0.4,
    });
  }

  private addBaptismsSlide(baptisms: any[], year: number): void {
    const slide = this.pptx.addSlide();
    slide.addText(`Botezuri ${year}`, {
      x: 0.5, y: 0.3, w: 9, h: 0.6,
      fontSize: 24, color: COLORS.black, bold: true,
    });

    const headerRow = this.makeTableHeader(['Data', 'Nume', 'Nr.', 'Slujitori'], COLORS.primary);
    const dataRows = baptisms.map((b: any) =>
      this.makeTableRow([b.date, b.names || '', String(b.count || 0), b.ministers || ''])
    );

    slide.addTable([headerRow, ...dataRows], {
      x: 0.5, y: 1.2, w: 9,
      colW: [1.5, 3, 0.8, 3.7],
      border: { type: 'solid', pt: 0.5, color: 'CCCCCC' },
      rowH: 0.4,
    });
  }

  private addBlessingsSlide(blessings: any[], year: number): void {
    const slide = this.pptx.addSlide();
    slide.addText(`Binecuvântări de Copii ${year}`, {
      x: 0.5, y: 0.3, w: 9, h: 0.6,
      fontSize: 24, color: COLORS.black, bold: true,
    });

    const headerRow = this.makeTableHeader(['Data', 'Copil', 'Părinți'], COLORS.success);
    const dataRows = blessings.map((b: any) =>
      this.makeTableRow([b.date, b.childName || '', b.parents || ''])
    );

    slide.addTable([headerRow, ...dataRows], {
      x: 0.5, y: 1.2, w: 9,
      colW: [1.5, 3, 4.5],
      border: { type: 'solid', pt: 0.5, color: 'CCCCCC' },
      rowH: 0.4,
    });
  }

  private addWeddingsSlide(weddings: any[], year: number): void {
    const slide = this.pptx.addSlide();
    slide.addText(`Nunți ${year}`, {
      x: 0.5, y: 0.3, w: 9, h: 0.6,
      fontSize: 24, color: COLORS.black, bold: true,
    });

    const headerRow = this.makeTableHeader(['Data', 'Mire', 'Mireasă', 'Slujitori'], COLORS.danger);
    const dataRows = weddings.map((w: any) =>
      this.makeTableRow([w.date, w.groom || '', w.bride || '', w.ministers || ''])
    );

    slide.addTable([headerRow, ...dataRows], {
      x: 0.5, y: 1.2, w: 9,
      colW: [1.5, 2.5, 2.5, 2.5],
      border: { type: 'solid', pt: 0.5, color: 'CCCCCC' },
      rowH: 0.4,
    });
  }

  private addOrdinationsSlide(ordinations: any[], year: number): void {
    const slide = this.pptx.addSlide();
    slide.addText(`Ordinări ${year}`, {
      x: 0.5, y: 0.3, w: 9, h: 0.6,
      fontSize: 24, color: COLORS.black, bold: true,
    });

    const headerRow = this.makeTableHeader(['Data', 'Persoana', 'Funcția'], '7C3AED');
    const dataRows = ordinations.map((o: any) =>
      this.makeTableRow([o.date, o.person || '', o.role || ''])
    );

    slide.addTable([headerRow, ...dataRows], {
      x: 0.5, y: 1.2, w: 9,
      colW: [1.5, 4, 3.5],
      border: { type: 'solid', pt: 0.5, color: 'CCCCCC' },
      rowH: 0.4,
    });
  }

  private addFuneralsSlide(funerals: any[], year: number): void {
    const slide = this.pptx.addSlide();
    slide.addText(`Înmormântări ${year}`, {
      x: 0.5, y: 0.3, w: 9, h: 0.6,
      fontSize: 24, color: COLORS.black, bold: true,
    });

    const headerRow = this.makeTableHeader(['Data', 'Decedat', 'Slujitori'], COLORS.gray);
    const dataRows = funerals.map((f: any) =>
      this.makeTableRow([f.date, f.deceased || '', f.ministers || ''])
    );

    slide.addTable([headerRow, ...dataRows], {
      x: 0.5, y: 1.2, w: 9,
      colW: [1.5, 4, 3.5],
      border: { type: 'solid', pt: 0.5, color: 'CCCCCC' },
      rowH: 0.4,
    });
  }
}
