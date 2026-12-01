import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  calculateAssessmentScores,
  formatMark,
  groupRecordsByModuleAndSubModule,
  ModuleRecordBucket,
} from '../data/defaultTemplate';
import {
  AssessmentFormState,
  AssessmentModule,
  SavedAssessmentSummary,
  SemesterNumber,
} from '../types/assessment';
import { formatDateDDMMYYYY } from './dateFormat';

export interface SummaryPdfScopeContext {
  programName?: string;
  batchName?: string;
  semester?: SemesterNumber;
  groupName?: string;
  moduleCode?: string;
  moduleName?: string;
}

export function buildAssessmentPDFDoc(form: AssessmentFormState): jsPDF {
  const calc = calculateAssessmentScores(form);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const marginX = 11;
  const contentWidth = pageWidth - marginX * 2; // 188mm

  // Top right: LAMPIRAN 1
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text('LAMPIRAN 1', pageWidth - marginX, 10, { align: 'right' });

  // Main Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    'SKEMA PEMARKAHAN PENILAIAN PRESTASI - PENILAIAN KERJA KURSUS (PKK) PROGRAM SIJIL',
    pageWidth / 2,
    15.5,
    { align: 'center' }
  );

  // Candidate Information Table
  autoTable(doc, {
    startY: 18.5,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: { top: 1.4, right: 2, bottom: 1.4, left: 2 },
    },
    body: [
      [
        {
          content: `NAMA CALON: ${form.candidate.namaCalon || ''}`,
          colSpan: 2,
          styles: { fontStyle: 'bold' },
        },
        { content: `NO. K/P: ${form.candidate.noKp || ''}`, styles: { fontStyle: 'bold' } },
      ],
      [
        { content: `MASA MULA: ${form.candidate.masaMula || ''}`, styles: { fontStyle: 'bold' } },
        { content: `MASA TAMAT: ${form.candidate.masaTamat || ''}`, styles: { fontStyle: 'bold' } },
        { content: `TARIKH: ${formatDateDDMMYYYY(form.candidate.tarikh)}`, styles: { fontStyle: 'bold' } },
      ],
    ],
    columnStyles: {
      0: { cellWidth: contentWidth * 0.32 },
      1: { cellWidth: contentWidth * 0.36 },
      2: { cellWidth: contentWidth * 0.32 },
    },
  });

  // Pengiraan Pemarkahan Box
  const afterInfoY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 1.5;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.rect(marginX, afterInfoY, contentWidth, 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.text('Pengiraan Pemarkahan:', marginX + 2, afterInfoY + 4);

  const fracX = marginX + 52;
  doc.text('Markah Diperolehi', fracX, afterInfoY + 4.5, { align: 'center' });
  doc.setLineWidth(0.3);
  doc.line(fracX - 15, afterInfoY + 5.7, fracX + 15, afterInfoY + 5.7);
  doc.text('Markah Penuh', fracX, afterInfoY + 9.2, { align: 'center' });

  doc.text('X  % Pemberat', fracX + 20, afterInfoY + 6.8);
  doc.text(
    '% Pemberat akan ditentukan oleh pakar yang membangunkan soalan',
    marginX + 105,
    afterInfoY + 6.8
  );

  // Build Main Evaluation Table Body
  const tableBody: any[] = [];
  const selectedScoreCells = new WeakSet<object>();
  const selectedScoreRowIndices = new Set<number>();

  calc.sections.forEach((sec) => {
    const totalSectionRows = 1 + sec.subModules.length * 5 + 1;

    tableBody.push([
      {
        content: String(sec.bhgnNumber),
        rowSpan: totalSectionRows,
        styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fillColor: [255, 255, 255] },
      },
      {
        content: `${sec.title} (${sec.originalWeight}%)`,
        colSpan: 2,
        styles: { fontStyle: 'bold', fillColor: [243, 244, 246] },
      },
      {
        content: '% Pemberat',
        styles: { halign: 'center', fontStyle: 'bold', fillColor: [243, 244, 246] },
      },
      {
        content: 'Markah',
        styles: { halign: 'center', fontStyle: 'bold', fillColor: [243, 244, 246] },
      },
    ]);

    sec.subModules.forEach((sub) => {
      tableBody.push([
        {
          content: `${sub.code} ${sub.title}`,
          colSpan: 2,
          styles: { fontStyle: 'bold', fillColor: [217, 217, 217] },
        },
        {
          content: `${formatMark(sub.effectiveWeight)}%`,
          rowSpan: 5,
          styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fontSize: 8.5 },
        },
        {
          content: sub.selectedScore !== null ? formatMark(sub.earnedMark) : '-',
          rowSpan: 5,
          styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fontSize: 8.5 },
        },
      ]);

      sub.levels.forEach((lvl) => {
        const isSelected = sub.selectedScore === lvl.score;
        const scoreCell = {
          content: String(lvl.score),
          styles: {
            halign: 'center' as const,
            valign: 'middle' as const,
            fontStyle: (isSelected ? 'bold' : 'normal') as 'bold' | 'normal',
            fillColor: (isSelected ? [219, 234, 254] : [255, 255, 255]) as [number, number, number],
          },
        };
        if (isSelected) {
          selectedScoreCells.add(scoreCell);
          selectedScoreRowIndices.add(tableBody.length);
        }
        tableBody.push([
          {
            content: `${lvl.roman}. ${lvl.description}`,
            styles: {
              fontStyle: isSelected ? 'bold' : 'normal',
              fillColor: isSelected ? [239, 246, 255] : [255, 255, 255],
            },
          },
          scoreCell,
        ]);
      });
    });

    tableBody.push([
      {
        content: `Markah diperolehi - (Bahagian ${sec.bhgnNumber})`,
        colSpan: 3,
        styles: { halign: 'center', fontStyle: 'bold', fillColor: [255, 255, 255] },
      },
      {
        content: formatMark(sec.earnedMark),
        styles: { halign: 'center', fontStyle: 'bold', fontSize: 8.5 },
      },
    ]);
  });

  const totalSectionWeight = calc.sections.reduce((sum, s) => sum + s.originalWeight, 0);

  tableBody.push([
    {
      content: `JUMLAH MARKAH KESELURUHAN\n(Bahagian 1 + Bahagian 2 + Bahagian 3 + Bahagian 4) ${formatMark(totalSectionWeight)}%`,
      colSpan: 4,
      styles: { halign: 'center', fontStyle: 'bold', fillColor: [217, 217, 217] },
    },
    {
      content: `${formatMark(calc.totalMark)}%`,
      styles: {
        halign: 'center',
        valign: 'middle',
        fontStyle: 'bold',
        fontSize: 9.5,
        fillColor: [217, 217, 217],
      },
    },
  ]);

  autoTable(doc, {
    startY: afterInfoY + 14,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.1,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: { top: 1.0, right: 1.6, bottom: 1.0, left: 1.6 },
      overflow: 'linebreak',
    },
    head: [
      [
        { content: 'BHGN', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'KRITERIA PENILAIAN', colSpan: 2, rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'MARKAH', colSpan: 2, styles: { halign: 'center' } },
      ],
      [
        { content: '% Pemberat', styles: { halign: 'center' } },
        { content: 'Markah', styles: { halign: 'center' } },
      ],
    ],
    headStyles: {
      fillColor: [217, 217, 217],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      fontSize: 7.3,
    },
    body: tableBody,
    columnStyles: {
      0: { cellWidth: 13 },
      1: { cellWidth: contentWidth - 13 - 10 - 22 - 22 },
      2: { cellWidth: 10 },
      3: { cellWidth: 22 },
      4: { cellWidth: 22 },
    },
    didDrawCell: (data) => {
      if (data.section !== 'body') return;
      const isTargetByRef =
        Boolean(data.cell.raw) &&
        typeof data.cell.raw === 'object' &&
        selectedScoreCells.has(data.cell.raw as object);
      const isTargetByIndex =
        data.column.index === 2 && selectedScoreRowIndices.has(data.row.index);
      if (!isTargetByRef && !isTargetByIndex) return;

      const cx = data.cell.x + data.cell.width / 2;
      const cy = data.cell.y + data.cell.height / 2;
      const maxHalf = Math.min(data.cell.width, data.cell.height) / 2 - 0.55;
      const radius = Math.max(1.6, Math.min(2.35, maxHalf));
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.45);
      doc.circle(cx, cy, radius, 'S');
    },
  });

  let footerY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  if (footerY > 250) {
    doc.addPage();
    footerY = 18;
  }

  const decisionY = footerY + 1;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  const label = 'Keputusan: ';
  doc.text(label, marginX, decisionY);
  const labelWidth = doc.getTextWidth(label);

  const terampilText = 'Terampil';
  const slashText = ' / ';
  const tidakText = 'Tidak Terampil*';

  const terampilX = marginX + labelWidth;
  doc.text(terampilText, terampilX, decisionY);
  const terampilW = doc.getTextWidth(terampilText);

  if (calc.finalDecision !== 'Terampil') {
    doc.setLineWidth(0.45);
    doc.line(terampilX, decisionY - 1.1, terampilX + terampilW, decisionY - 1.1);
  }

  const slashX = terampilX + terampilW;
  doc.text(slashText, slashX, decisionY);
  const slashW = doc.getTextWidth(slashText);

  const tidakX = slashX + slashW;
  doc.text(tidakText, tidakX, decisionY);
  const tidakW = doc.getTextWidth(tidakText);

  if (calc.finalDecision !== 'Tidak Terampil') {
    doc.setLineWidth(0.45);
    doc.line(tidakX, decisionY - 1.1, tidakX + tidakW, decisionY - 1.1);
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.text('(*potong yang mana tidak berkenaan)', marginX, decisionY + 4);

  autoTable(doc, {
    startY: decisionY + 6.5,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: { top: 1.8, right: 2.5, bottom: 1.8, left: 2.5 },
    },
    body: [
      [
        { content: 'NAMA PEGAWAI PENILAI', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: form.evaluator.namaPegawai || '', styles: { halign: 'center', fontStyle: 'bold' } },
      ],
      [
        { content: 'TANDATANGAN PEGAWAI PENILAI', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: form.evaluator.tandatangan || '', styles: { halign: 'center', fontStyle: 'italic' } },
      ],
      [
        { content: 'TARIKH', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: formatDateDDMMYYYY(form.evaluator.tarikh), styles: { halign: 'center' } },
      ],
      [
        { content: 'ULASAN (jika ada)', styles: { halign: 'center', fontStyle: 'bold' } },
        { content: form.evaluator.ulasan?.trim() || '-', styles: { halign: 'left' } },
      ],
    ],
    columnStyles: {
      0: { cellWidth: 68 },
      1: { cellWidth: contentWidth - 68 },
    },
  });

  return doc;
}

export function exportAssessmentToPDF(form: AssessmentFormState): void {
  const doc = buildAssessmentPDFDoc(form);
  const safeName = (form.candidate.namaCalon || 'Calon')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Skema_Pemarkahan_PKK_${safeName}.pdf`);
}

export function buildAssessmentPDFBlob(form: AssessmentFormState): Blob {
  const doc = buildAssessmentPDFDoc(form);
  return doc.output('blob');
}

function renderSummaryBucketPage(
  doc: jsPDF,
  bucket: ModuleRecordBucket,
  context?: SummaryPdfScopeContext
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text(
    'SENARAI REKOD PENILAIAN PRESTASI - PENILAIAN KERJA KURSUS (PKK) PROGRAM SIJIL',
    pageWidth / 2,
    13,
    { align: 'center' }
  );

  const programText = bucket.programName || context?.programName || '-';
  const batchText = bucket.batchName || context?.batchName || '-';
  const semNum = bucket.semester || context?.semester;
  const semText = semNum ? `SEMESTER ${semNum}` : '-';
  const groupText = bucket.groupName || context?.groupName || '-';
  const subModuleText = [bucket.moduleCode || context?.moduleCode, bucket.moduleName || context?.moduleName]
    .filter(Boolean)
    .join(' — ') || '-';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    `Program: ${programText}   |   Batch: ${batchText}   |   ${semText}`,
    pageWidth / 2,
    18.5,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const modHeaderLine =
    groupText && groupText !== '-'
      ? `Kumpulan Modul: ${groupText}   |   Sub-Modul: ${subModuleText}`
      : `Modul / Sub-Modul: ${subModuleText}`;
  doc.text(modHeaderLine, pageWidth / 2, 23, { align: 'center' });

  const terampilCount = bucket.records.filter((r) => r.keputusan === 'Terampil').length;
  doc.setFontSize(8);
  doc.text(
    `Tarikh Dijana: ${formatDateDDMMYYYY(new Date())}  |  Jumlah Calon: ${bucket.records.length}  |  Terampil: ${terampilCount}  |  Tidak Terampil: ${bucket.records.length - terampilCount}`,
    pageWidth / 2,
    27.5,
    { align: 'center' }
  );

  autoTable(doc, {
    startY: 31,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: 1.8,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    head: [
      [
        'Bil',
        'Nama Calon',
        'No. K/P',
        'NDP',
        'Tarikh',
        'Proses Kerja',
        'Hasil Kerja',
        'Sikap',
        'Lisan',
        'Jumlah (%)',
        'Keputusan',
        'Pegawai Penilai',
      ],
    ],
    body:
      bucket.records.length > 0
        ? bucket.records.map((rec, index) => [
            { content: String(index + 1), styles: { halign: 'center' } },
            { content: rec.namaCalon },
            { content: rec.noKp || '-', styles: { halign: 'center' } },
            { content: rec.formState?.candidate?.ndp || '-', styles: { halign: 'center' } },
            { content: formatDateDDMMYYYY(rec.tarikhPenilaian) || '-', styles: { halign: 'center' } },
            { content: formatMark(rec.markahProsesKerja), styles: { halign: 'right' } },
            { content: formatMark(rec.markahHasilKerja), styles: { halign: 'right' } },
            { content: formatMark(rec.markahSikap), styles: { halign: 'right' } },
            { content: formatMark(rec.markahLisan), styles: { halign: 'right' } },
            { content: `${formatMark(rec.jumlahMarkah)}%`, styles: { halign: 'right', fontStyle: 'bold' } },
            {
              content: rec.keputusan,
              styles: {
                halign: 'center',
                fontStyle: 'bold',
                textColor: rec.keputusan === 'Terampil' ? [5, 150, 105] : [220, 38, 38],
              },
            },
            { content: rec.pegawaiPenilai || '-' },
          ])
        : [
            [
              {
                content: 'Tiada rekod penilaian bagi modul & sub-modul ini.',
                colSpan: 12,
                styles: { halign: 'center', fontStyle: 'italic' },
              },
            ],
          ],
  });
}

export function buildSummaryListPDFDoc(
  records: SavedAssessmentSummary[],
  modules: AssessmentModule[] = [],
  context?: SummaryPdfScopeContext
): jsPDF {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const buckets = groupRecordsByModuleAndSubModule(records, modules);

  if (buckets.length === 0) {
    renderSummaryBucketPage(
      doc,
      {
        bucketKey: 'EMPTY',
        semester: context?.semester,
        groupName: context?.groupName || '',
        moduleCode: context?.moduleCode || 'MODUL',
        moduleName: context?.moduleName || '',
        programName: context?.programName || '',
        batchName: context?.batchName || '',
        records: [],
      },
      context
    );
    return doc;
  }

  buckets.forEach((bucket, idx) => {
    if (idx > 0) {
      doc.addPage('a4', 'landscape');
    }
    renderSummaryBucketPage(doc, bucket, context);
  });

  return doc;
}

export function exportSummaryListToPDF(
  records: SavedAssessmentSummary[],
  modules: AssessmentModule[] = [],
  context?: SummaryPdfScopeContext
): void {
  const doc = buildSummaryListPDFDoc(records, modules, context);
  const buckets = groupRecordsByModuleAndSubModule(records, modules);
  const dateTag = formatDateDDMMYYYY(new Date()).replace(/\//g, '-');
  const modTag =
    buckets.length === 1 && buckets[0].moduleCode
      ? `_${buckets[0].moduleCode.replace(/[^a-zA-Z0-9_-]+/g, '_')}`
      : context?.moduleCode
        ? `_${context.moduleCode.replace(/[^a-zA-Z0-9_-]+/g, '_')}`
        : '_Mengikut_Modul';
  doc.save(`Senarai_Penilaian_PKK${modTag}_${dateTag}.pdf`);
}

export function buildSummaryListPDFBlob(
  records: SavedAssessmentSummary[],
  modules: AssessmentModule[] = [],
  context?: SummaryPdfScopeContext
): Blob {
  const doc = buildSummaryListPDFDoc(records, modules, context);
  return doc.output('blob');
}
