import * as XLSX from 'xlsx';
import {
  AssessmentModule,
  SavedAssessmentSummary,
  SemesterNumber,
} from '../types/assessment';
import {
  formatMark,
  groupRecordsByModuleAndSubModule,
  ModuleRecordBucket,
} from '../data/defaultTemplate';
import { formatDateDDMMYYYY } from './dateFormat';

export interface SummaryExportScopeContext {
  programName?: string;
  batchName?: string;
  semester?: SemesterNumber;
  groupName?: string;
  moduleCode?: string;
  moduleName?: string;
}

function sanitizeSheetTabName(raw: string, usedNames: Set<string>): string {
  // Excel sheet names cannot contain \ / ? * [ ] : and max length is 31 chars
  const base =
    raw
      .replace(/[\\/?*[\]:]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || 'Rekod_PKK';

  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate.toUpperCase())) {
    const suffix = ` (${counter})`;
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    counter += 1;
  }
  usedNames.add(candidate.toUpperCase());
  return candidate;
}

export function buildBucketRowsForDatasheet(
  bucket: ModuleRecordBucket,
  context?: SummaryExportScopeContext
): (string | number)[][] {
  const terampilCount = bucket.records.filter((r) => r.keputusan === 'Terampil').length;
  const tidakTerampilCount = bucket.records.length - terampilCount;

  const programDisplay = bucket.programName || context?.programName || '-';
  const batchDisplay = bucket.batchName || context?.batchName || '-';
  const semesterDisplay = bucket.semester
    ? `SEMESTER ${bucket.semester}`
    : context?.semester
      ? `SEMESTER ${context.semester}`
      : '-';
  const groupDisplay = bucket.groupName || context?.groupName || '-';
  const moduleCodeDisplay = bucket.moduleCode || context?.moduleCode || '-';
  const moduleNameDisplay = bucket.moduleName || context?.moduleName || '-';

  const rows: (string | number)[][] = [
    ['SENARAI REKOD PENILAIAN PRESTASI - PENILAIAN KERJA KURSUS (PKK) PROGRAM SIJIL'],
    ['Program / Kursus', programDisplay, '', 'Batch / Kohort', batchDisplay],
    ['Semester', semesterDisplay, '', 'Kumpulan Penilaian', groupDisplay],
    ['Kod Sub-Modul', moduleCodeDisplay, '', 'Nama Sub-Modul', moduleNameDisplay],
    [
      'Tarikh Dijana',
      formatDateDDMMYYYY(new Date()),
      '',
      'Ringkasan',
      `Jumlah: ${bucket.records.length} | Terampil: ${terampilCount} | Tidak Terampil: ${tidakTerampilCount}`,
    ],
    [],
    [
      'Bil',
      'Nama Calon',
      'No. K/P',
      'NDP',
      'Batch',
      'Tarikh Penilaian',
      'Masa Mula',
      'Masa Tamat',
      'Proses Kerja',
      'Hasil Kerja',
      'Sikap',
      'Lisan',
      'Jumlah (%)',
      'Keputusan',
      'Pegawai Penilai',
      'Ulasan',
    ],
  ];

  bucket.records.forEach((rec, index) => {
    const ndp = rec.formState?.candidate?.ndp || '';
    const batch = rec.batchName || rec.formState?.batchName || batchDisplay;
    rows.push([
      index + 1,
      rec.namaCalon || '-',
      rec.noKp || '-',
      ndp || '-',
      batch || '-',
      formatDateDDMMYYYY(rec.tarikhPenilaian) || '-',
      rec.masaMula || '-',
      rec.masaTamat || '-',
      Number(rec.markahProsesKerja.toFixed(2)),
      Number(rec.markahHasilKerja.toFixed(2)),
      Number(rec.markahSikap.toFixed(2)),
      Number(rec.markahLisan.toFixed(2)),
      Number(rec.jumlahMarkah.toFixed(2)),
      rec.keputusan,
      rec.pegawaiPenilai || '-',
      rec.ulasan?.trim() || '-',
    ]);
  });

  if (bucket.records.length > 0) {
    const avgTotal =
      bucket.records.reduce((sum, r) => sum + r.jumlahMarkah, 0) / bucket.records.length;
    rows.push([]);
    rows.push([
      '',
      'PURATA KESELURUHAN',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      Number(formatMark(avgTotal)),
      `${terampilCount}/${bucket.records.length} Terampil`,
      '',
      '',
    ]);
  }

  return rows;
}

export function exportSummaryListToXlsx(
  records: SavedAssessmentSummary[],
  modules: AssessmentModule[] = [],
  context?: SummaryExportScopeContext
): void {
  const buckets = groupRecordsByModuleAndSubModule(records, modules);
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  if (buckets.length === 0) {
    const emptyBucket: ModuleRecordBucket = {
      bucketKey: 'EMPTY',
      semester: context?.semester,
      groupName: context?.groupName || '',
      moduleCode: context?.moduleCode || 'MODUL',
      moduleName: context?.moduleName || '',
      programName: context?.programName || '',
      batchName: context?.batchName || '',
      records: [],
    };
    const ws = XLSX.utils.aoa_to_sheet(buildBucketRowsForDatasheet(emptyBucket, context));
    XLSX.utils.book_append_sheet(workbook, ws, sanitizeSheetTabName('Tiada Rekod', usedNames));
  } else {
    buckets.forEach((bucket) => {
      const sheetRows = buildBucketRowsForDatasheet(bucket, context);
      const ws = XLSX.utils.aoa_to_sheet(sheetRows);
      ws['!cols'] = [
        { wch: 5 },
        { wch: 30 },
        { wch: 16 },
        { wch: 14 },
        { wch: 16 },
        { wch: 15 },
        { wch: 11 },
        { wch: 11 },
        { wch: 13 },
        { wch: 13 },
        { wch: 10 },
        { wch: 10 },
        { wch: 12 },
        { wch: 16 },
        { wch: 24 },
        { wch: 32 },
      ];
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 15 } }];

      const rawTab = [
        bucket.semester ? `S${bucket.semester}` : '',
        bucket.moduleCode || 'MODUL',
        bucket.moduleName || '',
      ]
        .filter(Boolean)
        .join(' ');
      const sheetName = sanitizeSheetTabName(rawTab, usedNames);
      XLSX.utils.book_append_sheet(workbook, ws, sheetName);
    });
  }

  const dateTag = formatDateDDMMYYYY(new Date()).replace(/\//g, '-');
  const modTag =
    buckets.length === 1 && buckets[0].moduleCode
      ? `_${buckets[0].moduleCode.replace(/[^a-zA-Z0-9_-]+/g, '_')}`
      : context?.moduleCode
        ? `_${context.moduleCode.replace(/[^a-zA-Z0-9_-]+/g, '_')}`
        : '_Mengikut_Modul';
  XLSX.writeFile(workbook, `Senarai_Penilaian_PKK${modTag}_${dateTag}.xlsx`);
}
