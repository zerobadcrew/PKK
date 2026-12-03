import {
  AssessmentFormState,
  AssessmentModule,
  DecisionStatus,
  FolderPlacementMode,
  InstructorSettings,
  LanguageCode,
  SavedAssessmentSummary,
  SemesterNumber,
  StudentRosterItem,
} from '../types/assessment';
import {
  calculateAssessmentScores,
  groupRecordsByModuleAndSubModule,
} from '../data/defaultTemplate';
import {
  buildBucketRowsForDatasheet,
  SummaryExportScopeContext,
} from '../utils/datasheetExport';
import { formatDateDDMMYYYY } from '../utils/dateFormat';

const DB_FILENAME = 'PKK_Penilaian_Prestasi_DB';
const CLOUD_CONFIG_FILENAME = 'PKK_Konfigurasi_Sistem.json';
const SHEET_RECORDS = 'Penilaian_PKK';
const SHEET_STUDENTS = 'Senarai_Pelajar';
const PDF_DRIVE_FOLDER_NAME = 'PKK_PDF_Penilaian';

const RECORD_HEADERS = [
  'ID',
  'Tarikh_Simpan',
  'Pengguna_Email',
  'Nama_Calon',
  'No_KP',
  'Tarikh_Penilaian',
  'Masa_Mula',
  'Masa_Tamat',
  'Markah_Proses_Kerja',
  'Markah_Hasil_Kerja',
  'Markah_Sikap',
  'Markah_Lisan',
  'Jumlah_Markah',
  'Keputusan',
  'Pegawai_Penilai',
  'Ulasan',
  'Submodul_JSON',
];

const STUDENT_HEADERS = ['ID_Pelajar', 'Nama_Pelajar', 'No_KP', 'Tarikh_Import', 'Batch', 'NDP'];

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  url: string;
  recordsSheetName: string;
  recordsSheetGid: number;
  studentsSheetName: string | null;
  studentsSheetGid: number | null;
}

export interface DriveFolderInfo {
  id: string;
  name: string;
  webViewLink: string;
  fullPath?: string;
  discoveredBatches?: string[];
}

export interface UploadedDriveFileInfo {
  id: string;
  name: string;
  webViewLink: string;
  modifiedTime?: string;
  size?: string;
}

export interface DriveImportFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

async function apiFetch(url: string, accessToken: string, init?: RequestInit) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
  };
  if (init?.body) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  if (res.status === 401) {
    const err = new Error('Sesi akses Google telah tamat tempoh. Sila sambung semula log masuk Google anda.');
    (err as Error & { code?: number }).code = 401;
    throw err;
  }

  if (res.status === 204) {
    return {};
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message || `Ralat API Google (${res.status})`;
    throw new Error(message);
  }
  return data;
}

export async function findExistingDatabaseSheet(accessToken: string): Promise<string | null> {
  const q = encodeURIComponent(
    `name = '${DB_FILENAME}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=5`;
  const data = await apiFetch(url, accessToken);
  if (Array.isArray(data.files) && data.files.length > 0) {
    return data.files[0].id as string;
  }
  return null;
}

export async function createDatabaseSpreadsheet(accessToken: string): Promise<SpreadsheetMetadata> {
  const body = {
    properties: {
      title: DB_FILENAME,
    },
    sheets: [
      {
        properties: {
          title: SHEET_RECORDS,
          gridProperties: { frozenRowCount: 1 },
        },
      },
      {
        properties: {
          title: SHEET_STUDENTS,
          gridProperties: { frozenRowCount: 1 },
        },
      },
    ],
  };

  const created = await apiFetch('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  const spreadsheetId = created.spreadsheetId as string;

  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `'${SHEET_RECORDS}'!A1:Q1`,
            values: [RECORD_HEADERS],
          },
          {
            range: `'${SHEET_STUDENTS}'!A1:F1`,
            values: [STUDENT_HEADERS],
          },
        ],
      }),
    }
  );

  const sheetsToFormat = (created.sheets || []).filter((s: any) =>
    [SHEET_RECORDS, SHEET_STUDENTS].includes(s.properties?.title)
  );
  const formatRequests = sheetsToFormat.map((sheet: any) => ({
    repeatCell: {
      range: {
        sheetId: sheet.properties.sheetId,
        startRowIndex: 0,
        endRowIndex: 1,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
          textFormat: {
            foregroundColor: { red: 1, green: 1, blue: 1 },
            bold: true,
          },
        },
      },
      fields: 'userEnteredFormat(backgroundColor,textFormat)',
    },
  }));

  if (formatRequests.length > 0) {
    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: formatRequests }),
      }
    ).catch(() => {
      // Non-critical styling failure
    });
  }

  return getSpreadsheetMetadata(accessToken, spreadsheetId);
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const data = await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
    accessToken
  );

  let sheets = (data.sheets || []) as Array<{ properties: { sheetId: number; title: string } }>;
  if (sheets.length === 0) {
    throw new Error('Fail Google Sheets ini tidak mempunyai sebarang helaian.');
  }

  // Ensure Senarai_Pelajar tab exists even on older spreadsheets
  let studentsSheet = sheets.find((s) => s.properties.title === SHEET_STUDENTS) || null;
  if (!studentsSheet) {
    const addRes = await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              addSheet: {
                properties: {
                  title: SHEET_STUDENTS,
                  gridProperties: { frozenRowCount: 1 },
                },
              },
            },
          ],
        }),
      }
    );
    const addedProps = addRes?.replies?.[0]?.addSheet?.properties;
    if (addedProps) {
      studentsSheet = { properties: { sheetId: addedProps.sheetId, title: addedProps.title } };
      await apiFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/'${encodeURIComponent(
          SHEET_STUDENTS
        )}'!A1:F1?valueInputOption=USER_ENTERED`,
        accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [STUDENT_HEADERS] }),
        }
      );
    }
  } else {
    const studentHeaderCheck = await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/'${encodeURIComponent(
        studentsSheet.properties.title
      )}'!A1:F1`,
      accessToken
    ).catch(() => ({ values: [] }));
    const firstRow: string[] = studentHeaderCheck?.values?.[0] || [];
    if (firstRow.length < 6 || !firstRow[4] || !firstRow[5]) {
      await apiFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/'${encodeURIComponent(
          studentsSheet.properties.title
        )}'!A1:F1?valueInputOption=USER_ENTERED`,
        accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [STUDENT_HEADERS] }),
        }
      ).catch(() => {});
    }
  }

  const recordsSheet = sheets.find((s) => s.properties.title === SHEET_RECORDS) || sheets[0];

  const headerCheck = await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/'${encodeURIComponent(
      recordsSheet.properties.title
    )}'!A1:Q1`,
    accessToken
  );

  if (!headerCheck.values || headerCheck.values.length === 0) {
    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/'${encodeURIComponent(
        recordsSheet.properties.title
      )}'!A1:Q1?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [RECORD_HEADERS] }),
      }
    );
  }

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || DB_FILENAME,
    url: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
    recordsSheetName: recordsSheet.properties.title,
    recordsSheetGid: recordsSheet.properties.sheetId,
    studentsSheetName: studentsSheet ? studentsSheet.properties.title : null,
    studentsSheetGid: studentsSheet ? studentsSheet.properties.sheetId : null,
  };
}

function formToRowValues(form: AssessmentFormState): (string | number)[] {
  const calc = calculateAssessmentScores(form);
  const proses = calc.sections.find((s) => s.key === 'proses_kerja')?.earnedMark ?? 0;
  const hasil = calc.sections.find((s) => s.key === 'hasil_kerja')?.earnedMark ?? 0;
  const sikap = calc.sections.find((s) => s.key === 'sikap')?.earnedMark ?? 0;
  const lisan = calc.sections.find((s) => s.key === 'lisan')?.earnedMark ?? 0;

  return [
    form.id,
    new Date().toISOString(),
    form.createdByEmail || '',
    form.candidate.namaCalon || 'Tanpa Nama',
    form.candidate.noKp || '',
    formatDateDDMMYYYY(form.candidate.tarikh) || '',
    form.candidate.masaMula || '',
    form.candidate.masaTamat || '',
    proses,
    hasil,
    sikap,
    lisan,
    calc.totalMark,
    calc.finalDecision,
    form.evaluator.namaPegawai || '',
    form.evaluator.ulasan?.trim() || '-',
    JSON.stringify({
      ...form,
      updatedAt: new Date().toISOString(),
    }),
  ];
}

export async function listAssessments(
  accessToken: string,
  meta: SpreadsheetMetadata
): Promise<SavedAssessmentSummary[]> {
  const range = encodeURIComponent(`'${meta.recordsSheetName}'!A2:Q1000`);
  const data = await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}/values/${range}`,
    accessToken
  );

  const rows: string[][] = data.values || [];
  const results: SavedAssessmentSummary[] = [];

  rows.forEach((row, idx) => {
    if (!row || row.length === 0 || !row[0]) return;
    let parsedForm: AssessmentFormState | null = null;
    if (row[16]) {
      try {
        parsedForm = JSON.parse(row[16]) as AssessmentFormState;
        parsedForm.sheetRowNumber = idx + 2;
      } catch {
        parsedForm = null;
      }
    }

    const decision: DecisionStatus =
      row[13] === 'Tidak Terampil' ? 'Tidak Terampil' : 'Terampil';

    const rawSem = Number(parsedForm?.moduleSemester);
    const moduleSemester: SemesterNumber | undefined =
      rawSem === 1 || rawSem === 2 || rawSem === 3 || rawSem === 4 ? rawSem : undefined;

    results.push({
      id: row[0] || `ROW-${idx + 2}`,
      sheetRowNumber: idx + 2,
      tarikhSimpan: row[1] || '',
      penggunaEmail: row[2] || '',
      namaCalon: row[3] || 'Tanpa Nama',
      noKp: row[4] || '-',
      tarikhPenilaian: formatDateDDMMYYYY(row[5]) || '-',
      masaMula: row[6] || '',
      masaTamat: row[7] || '',
      markahProsesKerja: Number(row[8]) || 0,
      markahHasilKerja: Number(row[9]) || 0,
      markahSikap: Number(row[10]) || 0,
      markahLisan: Number(row[11]) || 0,
      jumlahMarkah: Number(row[12]) || 0,
      keputusan: decision,
      pegawaiPenilai: row[14] || '',
      ulasan: row[15] || '-',
      moduleGroupName: parsedForm?.moduleGroupName,
      moduleCode: parsedForm?.moduleCode,
      moduleName: parsedForm?.moduleName,
      moduleSemester,
      programName: parsedForm?.programName,
      batchName: parsedForm?.batchName,
      formState: parsedForm,
    });
  });

  return results.sort((a, b) => b.tarikhSimpan.localeCompare(a.tarikhSimpan));
}

export async function appendAssessment(
  accessToken: string,
  meta: SpreadsheetMetadata,
  form: AssessmentFormState
): Promise<number> {
  const values = [formToRowValues(form)];
  const range = encodeURIComponent(`'${meta.recordsSheetName}'!A:Q`);
  const res = await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values }),
    }
  );

  const updatedRange: string = res?.updates?.updatedRange || '';
  const match = updatedRange.match(/![A-Z]+(\d+):/);
  return match ? Number(match[1]) : 0;
}

export async function updateAssessmentRow(
  accessToken: string,
  meta: SpreadsheetMetadata,
  rowNumber: number,
  form: AssessmentFormState
): Promise<void> {
  const values = [formToRowValues(form)];
  const range = encodeURIComponent(`'${meta.recordsSheetName}'!A${rowNumber}:Q${rowNumber}`);
  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values }),
    }
  );
}

export async function deleteAssessmentRow(
  accessToken: string,
  meta: SpreadsheetMetadata,
  rowNumber: number
): Promise<void> {
  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: meta.recordsSheetGid,
                dimension: 'ROWS',
                startIndex: rowNumber - 1,
                endIndex: rowNumber,
              },
            },
          },
        ],
      }),
    }
  );
}

/* ---------------- Student Roster Operations ---------------- */

export async function listStudents(
  accessToken: string,
  meta: SpreadsheetMetadata
): Promise<StudentRosterItem[]> {
  if (!meta.studentsSheetName) return [];
  const range = encodeURIComponent(`'${meta.studentsSheetName}'!A2:F1000`);
  const data = await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}/values/${range}`,
    accessToken
  );

  const rows: string[][] = data.values || [];
  return rows
    .map((row, idx) => ({
      id: row[0] || `STU-${idx + 2}`,
      sheetRowNumber: idx + 2,
      nama: (row[1] || '').trim(),
      noKp: (row[2] || '').trim(),
      createdAt: row[3] || '',
      batchName: (row[4] || '').trim(),
      ndp: (row[5] || '').trim(),
    }))
    .filter((s) => s.nama.length > 0);
}

export async function appendStudents(
  accessToken: string,
  meta: SpreadsheetMetadata,
  students: Array<{ nama: string; noKp: string; ndp?: string; batchName: string }>
): Promise<void> {
  if (!meta.studentsSheetName || students.length === 0) return;
  const now = new Date().toISOString();
  const values = students.map((s, idx) => [
    `STU-${Date.now().toString(36).toUpperCase()}-${idx + 1}`,
    s.nama.trim(),
    s.noKp.trim(),
    now,
    s.batchName.trim(),
    (s.ndp || '').trim(),
  ]);
  const range = encodeURIComponent(`'${meta.studentsSheetName}'!A:F`);
  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values }),
    }
  );
}

export async function deleteStudentRow(
  accessToken: string,
  meta: SpreadsheetMetadata,
  rowNumber: number
): Promise<void> {
  if (meta.studentsSheetGid === null) return;
  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: meta.studentsSheetGid,
                dimension: 'ROWS',
                startIndex: rowNumber - 1,
                endIndex: rowNumber,
              },
            },
          },
        ],
      }),
    }
  );
}

export async function deleteStudentRows(
  accessToken: string,
  meta: SpreadsheetMetadata,
  rowNumbers: number[]
): Promise<void> {
  if (meta.studentsSheetGid === null) return;
  const uniqueDescending = Array.from(
    new Set(rowNumbers.filter((n) => Number.isInteger(n) && n >= 2))
  ).sort((a, b) => b - a);
  if (uniqueDescending.length === 0) return;

  const requests = uniqueDescending.map((rowNumber) => ({
    deleteDimension: {
      range: {
        sheetId: meta.studentsSheetGid,
        dimension: 'ROWS',
        startIndex: rowNumber - 1,
        endIndex: rowNumber,
      },
    },
  }));

  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests }),
    }
  );
}

/* ---------------- Google Drive PDF Upload & Browse Operations ---------------- */

function sanitizeDriveFolderName(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 100) : fallback;
}

export function extractDriveFolderId(idOrUrl: string): string {
  const trimmed = idOrUrl.trim();
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{18,}$/.test(trimmed) && !trimmed.includes(' ')) {
    return trimmed;
  }
  return '';
}

export async function findOrCreateDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<DriveFolderInfo> {
  const safeName = sanitizeDriveFolderName(folderName, PDF_DRIVE_FOLDER_NAME);
  const querySafe = safeName.replace(/'/g, "\\'");
  const parentClause = parentId ? ` and '${parentId}' in parents` : '';
  const q = encodeURIComponent(
    `name = '${querySafe}' and mimeType = 'application/vnd.google-apps.folder'${parentClause} and trashed = false`
  );

  const existing = await apiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&pageSize=5`,
    accessToken
  );

  if (Array.isArray(existing.files) && existing.files.length > 0) {
    const f = existing.files[0];
    return {
      id: f.id,
      name: f.name,
      webViewLink: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`,
    };
  }

  const body: Record<string, unknown> = {
    name: safeName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId && parentId !== 'root') {
    body.parents = [parentId];
  }

  const created = await apiFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );

  return {
    id: created.id,
    name: created.name,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

export async function listChildDriveFolders(
  accessToken: string,
  parentId: string
): Promise<DriveFolderInfo[]> {
  const q = encodeURIComponent(
    `'${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const data = await apiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&orderBy=name&pageSize=100`,
    accessToken
  );
  return ((data.files || []) as DriveFolderInfo[]).map((f) => ({
    id: f.id,
    name: f.name,
    webViewLink: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`,
  }));
}

export async function ensurePdfDriveFolder(accessToken: string): Promise<DriveFolderInfo> {
  const folder = await findOrCreateDriveFolder(accessToken, PDF_DRIVE_FOLDER_NAME);
  return { ...folder, fullPath: folder.name };
}

export interface ResolveDriveFolderOptions {
  mode: 'auto' | 'manual';
  programName?: string;
  programFolderId?: string;
  programFolderPlacement?: FolderPlacementMode;
  batchName?: string;
  batchFolderId?: string;
  batchFolderPlacement?: FolderPlacementMode;
  semester?: number;
  moduleGroupName?: string;
  moduleCode?: string;
  moduleName?: string;
  manualFolderIdOrUrl?: string;
  manualFolderName?: string;
}

export function buildAutoDrivePathPreview(options: {
  programName?: string;
  programFolderPath?: string;
  programFolderPlacement?: FolderPlacementMode;
  programFolderId?: string;
  batchName?: string;
  batchFolderPath?: string;
  batchFolderPlacement?: FolderPlacementMode;
  batchFolderId?: string;
  semester?: number;
  moduleGroupName?: string;
  moduleCode?: string;
  moduleName?: string;
}): string {
  const progLabel = sanitizeDriveFolderName(
    options.programName || 'PROGRAM SIJIL - PENILAIAN KERJA KURSUS (PKK)',
    'PROGRAM SIJIL'
  );
  const hasCustomProgParent = Boolean(
    options.programFolderId && options.programFolderId !== 'root'
  );
  const progSegment = hasCustomProgParent
    ? options.programFolderPlacement === 'use_selected'
      ? options.programFolderPath || progLabel
      : `${options.programFolderPath || 'My Drive'} / ${progLabel}`
    : progLabel;

  const batchLabel = sanitizeDriveFolderName(options.batchName || 'BATCH 2026', 'BATCH 2026');
  const hasCustomBatchParent = Boolean(
    options.batchFolderId &&
      options.batchFolderId !== 'root' &&
      options.batchFolderId !== '__PROGRAM_PARENT__'
  );
  const batchSegment = hasCustomBatchParent
    ? options.batchFolderPlacement === 'use_selected'
      ? options.batchFolderPath || batchLabel
      : `${options.batchFolderPath || progSegment} / ${batchLabel}`
    : `${progSegment} / ${batchLabel}`;

  const semSegment = `SEMESTER ${options.semester || 1}`;
  const groupClean = (options.moduleGroupName || '').trim();
  const assessmentName = groupClean
    ? sanitizeDriveFolderName(
        options.moduleName?.trim() || options.moduleCode?.trim() || 'UJIAN AMALI 1',
        'UJIAN AMALI 1'
      )
    : sanitizeDriveFolderName(
        [options.moduleCode || '', options.moduleName || ''].filter(Boolean).join(' - ') ||
          'UJIAN AMALI 1',
        'UJIAN AMALI 1'
      );

  const parts = [batchSegment, semSegment];
  if (groupClean) {
    parts.push(sanitizeDriveFolderName(groupClean, 'KUMPULAN MODUL'));
  }
  parts.push(assessmentName);
  return parts.join(' / ');
}

export async function getDriveFolderMeta(
  accessToken: string,
  folderIdOrUrl: string
): Promise<DriveFolderInfo> {
  const extracted = extractDriveFolderId(folderIdOrUrl) || folderIdOrUrl.trim();
  if (!extracted) {
    throw new Error('ID atau pautan folder Google Drive tidak sah.');
  }
  const meta = await apiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(extracted)}?fields=id,name,webViewLink,mimeType,trashed&supportsAllDrives=true`,
    accessToken
  );
  if (meta.trashed) {
    throw new Error('Folder Google Drive yang dipilih telah dipadam (trashed).');
  }
  if (meta.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error('ID yang dimasukkan bukan folder Google Drive yang sah.');
  }
  return {
    id: meta.id,
    name: meta.name,
    webViewLink: meta.webViewLink || `https://drive.google.com/drive/folders/${meta.id}`,
  };
}

export async function resolveTargetPdfDriveFolder(
  accessToken: string,
  options: ResolveDriveFolderOptions
): Promise<DriveFolderInfo> {
  if (options.mode === 'manual') {
    const rawIdOrUrl = (options.manualFolderIdOrUrl || '').trim();
    const extractedId = rawIdOrUrl ? extractDriveFolderId(rawIdOrUrl) : '';

    if (extractedId) {
      const meta = await getDriveFolderMeta(accessToken, extractedId);
      return {
        ...meta,
        fullPath: `Manual: ${meta.name}`,
      };
    }

    const customName = (options.manualFolderName || rawIdOrUrl || '').trim();
    if (customName) {
      const customFolder = await findOrCreateDriveFolder(accessToken, customName);
      return {
        ...customFolder,
        fullPath: `Manual: ${customFolder.name}`,
      };
    }

    return ensurePdfDriveFolder(accessToken);
  }

  // Automatic 5-level synchronized folder: Program / Batch / Semester / Kumpulan Modul / Ujian Amali
  const programLabel = sanitizeDriveFolderName(
    options.programName || 'PROGRAM SIJIL - PENILAIAN KERJA KURSUS (PKK)',
    'PROGRAM SIJIL'
  );

  let programFolder: DriveFolderInfo;
  const rawProgFolderId = (options.programFolderId || '').trim();
  if (rawProgFolderId && rawProgFolderId !== 'root') {
    try {
      const configuredProgFolder = await getDriveFolderMeta(accessToken, rawProgFolderId);
      if (options.programFolderPlacement === 'use_selected') {
        programFolder = configuredProgFolder;
      } else {
        programFolder = await findOrCreateDriveFolder(
          accessToken,
          programLabel,
          configuredProgFolder.id
        );
      }
    } catch {
      programFolder = await findOrCreateDriveFolder(accessToken, programLabel, 'root');
    }
  } else {
    programFolder = await findOrCreateDriveFolder(accessToken, programLabel, 'root');
  }

  const batchLabel = sanitizeDriveFolderName(options.batchName || 'BATCH 2026', 'BATCH 2026');
  let batchFolder: DriveFolderInfo;
  const rawBatchFolderId = (options.batchFolderId || '').trim();
  if (rawBatchFolderId && rawBatchFolderId !== 'root' && rawBatchFolderId !== '__PROGRAM_PARENT__') {
    try {
      const configuredBatchFolder = await getDriveFolderMeta(accessToken, rawBatchFolderId);
      if (options.batchFolderPlacement === 'use_selected') {
        batchFolder = configuredBatchFolder;
      } else {
        batchFolder = await findOrCreateDriveFolder(
          accessToken,
          batchLabel,
          configuredBatchFolder.id
        );
      }
    } catch {
      batchFolder = await findOrCreateDriveFolder(accessToken, batchLabel, programFolder.id);
    }
  } else {
    batchFolder = await findOrCreateDriveFolder(accessToken, batchLabel, programFolder.id);
  }

  // Sync any existing batch folders inside this Program folder on Drive
  let discoveredBatches: string[] = [];
  try {
    const childBatches = await listChildDriveFolders(accessToken, programFolder.id);
    discoveredBatches = childBatches.map((b) => b.name).filter(Boolean);
  } catch {
    discoveredBatches = [];
  }

  const semesterLabel = sanitizeDriveFolderName(
    options.semester ? `SEMESTER ${options.semester}` : 'SEMESTER 1',
    'SEMESTER 1'
  );
  const semesterFolder = await findOrCreateDriveFolder(accessToken, semesterLabel, batchFolder.id);

  const rawGroupName = (options.moduleGroupName || '').trim();
  let parentForAssessment = semesterFolder;
  let groupFolder: DriveFolderInfo | null = null;

  if (rawGroupName) {
    const groupFolderName = sanitizeDriveFolderName(rawGroupName, 'KUMPULAN MODUL');
    groupFolder = await findOrCreateDriveFolder(
      accessToken,
      groupFolderName,
      semesterFolder.id
    );
    parentForAssessment = groupFolder;
  }

  const assessmentRaw = rawGroupName
    ? options.moduleName?.trim() || options.moduleCode?.trim() || 'UJIAN AMALI 1'
    : [options.moduleCode || '', options.moduleName || ''].filter(Boolean).join(' - ') ||
      'UJIAN AMALI 1';

  const assessmentFolderName = sanitizeDriveFolderName(assessmentRaw, 'UJIAN AMALI 1');
  const assessmentFolder = await findOrCreateDriveFolder(
    accessToken,
    assessmentFolderName,
    parentForAssessment.id
  );

  const pathParts = [programFolder.name, batchFolder.name, semesterFolder.name];
  if (groupFolder) {
    pathParts.push(groupFolder.name);
  }
  pathParts.push(assessmentFolder.name);

  return {
    ...assessmentFolder,
    fullPath: pathParts.join(' / '),
    discoveredBatches,
  };
}

export async function listDriveFolders(
  accessToken: string,
  searchQuery = ''
): Promise<DriveFolderInfo[]> {
  const safeSearch = searchQuery.trim().replace(/'/g, "\\'");
  const nameFilter = safeSearch ? ` and name contains '${safeSearch}'` : '';
  const q = encodeURIComponent(
    `mimeType = 'application/vnd.google-apps.folder'${nameFilter} and trashed = false`
  );
  const data = await apiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&orderBy=modifiedTime desc&pageSize=30&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    accessToken
  );
  return ((data.files || []) as DriveFolderInfo[]).map((f) => ({
    id: f.id,
    name: f.name,
    webViewLink: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`,
  }));
}

const SUPPORTED_AUTO_GENERATE_MIMES = [
  "mimeType = 'application/pdf'",
  "mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'",
  "mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'",
  "mimeType = 'application/vnd.ms-excel'",
  "mimeType = 'application/vnd.google-apps.document'",
  "mimeType = 'application/vnd.google-apps.spreadsheet'",
  "mimeType = 'text/csv'",
  "mimeType = 'text/plain'",
  "mimeType = 'text/markdown'",
  "mimeType = 'image/png'",
  "mimeType = 'image/jpeg'",
  "mimeType = 'image/webp'",
  "fileExtension = 'pdf'",
  "fileExtension = 'docx'",
  "fileExtension = 'xlsx'",
  "fileExtension = 'xls'",
  "fileExtension = 'csv'",
  "fileExtension = 'txt'",
].join(' or ');

export interface DriveBrowseResult {
  folders: DriveFolderInfo[];
  files: DriveImportFileItem[];
}

export async function listDriveFolderContents(
  accessToken: string,
  folderId = 'root',
  searchQuery = ''
): Promise<DriveBrowseResult> {
  const safeSearch = searchQuery.trim().replace(/'/g, "\\'");
  const isSearching = safeSearch.length > 0;
  const safeFolderId = folderId.replace(/'/g, "\\'");
  const parentClause = isSearching ? '' : `'${safeFolderId}' in parents and `;
  const nameClause = isSearching ? ` and name contains '${safeSearch}'` : '';

  const folderQ = encodeURIComponent(
    `${parentClause}mimeType = 'application/vnd.google-apps.folder'${nameClause} and trashed = false`
  );
  const fileQ = encodeURIComponent(
    `${parentClause}(${SUPPORTED_AUTO_GENERATE_MIMES})${nameClause} and trashed = false`
  );

  const [folderData, fileData] = await Promise.all([
    apiFetch(
      `https://www.googleapis.com/drive/v3/files?q=${folderQ}&fields=files(id,name,webViewLink)&orderBy=${isSearching ? 'modifiedTime desc' : 'name'}&pageSize=50&includeItemsFromAllDrives=true&supportsAllDrives=true`,
      accessToken
    ),
    apiFetch(
      `https://www.googleapis.com/drive/v3/files?q=${fileQ}&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)&orderBy=modifiedTime desc&pageSize=50&includeItemsFromAllDrives=true&supportsAllDrives=true`,
      accessToken
    ),
  ]);

  const folders = ((folderData.files || []) as DriveFolderInfo[]).map((f) => ({
    id: f.id,
    name: f.name,
    webViewLink: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`,
  }));
  const files = (fileData.files || []) as DriveImportFileItem[];

  return { folders, files };
}

export async function listDriveImportableFiles(
  accessToken: string,
  searchQuery = ''
): Promise<DriveImportFileItem[]> {
  const safeSearch = searchQuery.trim().replace(/'/g, "\\'");
  const nameFilter = safeSearch ? ` and name contains '${safeSearch}'` : '';
  const q = encodeURIComponent(
    `(${SUPPORTED_AUTO_GENERATE_MIMES})${nameFilter} and trashed = false`
  );

  const data = await apiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)&orderBy=modifiedTime desc&pageSize=40&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    accessToken
  );
  return (data.files || []) as DriveImportFileItem[];
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function downloadDriveFileForAutoGenerate(
  accessToken: string,
  file: DriveImportFileItem
): Promise<{
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}> {
  // Handle native Google Workspace Docs via text export, falling back to PDF export if empty/image-based
  if (file.mimeType === 'application/vnd.google-apps.document') {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (res.status === 401) {
      const err = new Error('Sesi akses Google telah tamat tempoh.');
      (err as Error & { code?: number }).code = 401;
      throw err;
    }
    if (res.ok) {
      const textContent = await res.text();
      if (textContent.trim().length > 20) {
        return {
          fileName: `${file.name}.txt`,
          mimeType: 'text/plain',
          textContent,
        };
      }
    }

    const pdfRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (pdfRes.status === 401) {
      const err = new Error('Sesi akses Google telah tamat tempoh.');
      (err as Error & { code?: number }).code = 401;
      throw err;
    }
    if (!pdfRes.ok) {
      throw new Error(`Gagal mengeksport Google Docs "${file.name}" (${pdfRes.status}).`);
    }
    const pdfBuf = await pdfRes.arrayBuffer();
    return {
      fileName: `${file.name}.pdf`,
      mimeType: 'application/pdf',
      base64Data: arrayBufferToBase64(pdfBuf),
    };
  }

  if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/csv`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (res.status === 401) {
      const err = new Error('Sesi akses Google telah tamat tempoh.');
      (err as Error & { code?: number }).code = 401;
      throw err;
    }
    if (res.ok) {
      const textContent = await res.text();
      if (textContent.trim()) {
        return {
          fileName: `${file.name}.csv`,
          mimeType: 'text/csv',
          textContent,
        };
      }
    }

    const pdfRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (pdfRes.status === 401) {
      const err = new Error('Sesi akses Google telah tamat tempoh.');
      (err as Error & { code?: number }).code = 401;
      throw err;
    }
    if (!pdfRes.ok) {
      throw new Error(`Gagal mengeksport Google Sheets "${file.name}" (${pdfRes.status}).`);
    }
    const pdfBuf = await pdfRes.arrayBuffer();
    return {
      fileName: `${file.name}.pdf`,
      mimeType: 'application/pdf',
      base64Data: arrayBufferToBase64(pdfBuf),
    };
  }

  // Binary or uploaded text files (include supportsAllDrives=true for Shared Drives)
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (res.status === 401) {
    const err = new Error('Sesi akses Google telah tamat tempoh.');
    (err as Error & { code?: number }).code = 401;
    throw err;
  }
  if (!res.ok) {
    throw new Error(`Gagal memuat turun fail "${file.name}" dari Google Drive (${res.status}).`);
  }

  const lowerMime = file.mimeType.toLowerCase();
  const lowerName = file.name.toLowerCase();
  if (lowerMime.startsWith('text/') || /\.(txt|csv|md)$/i.test(lowerName)) {
    const textContent = await res.text();
    return {
      fileName: file.name,
      mimeType: file.mimeType || 'text/plain',
      textContent,
    };
  }

  const buffer = await res.arrayBuffer();
  return {
    fileName: file.name,
    mimeType: file.mimeType || 'application/octet-stream',
    base64Data: arrayBufferToBase64(buffer),
  };
}

export async function uploadPdfToDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  pdfBlob: Blob
): Promise<UploadedDriveFileInfo> {
  const safeQueryName = fileName.replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name = '${safeQueryName}' and '${folderId}' in parents and trashed = false`
  );
  const search = await apiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&pageSize=1`,
    accessToken
  );

  const existingId: string | null =
    Array.isArray(search.files) && search.files.length > 0 ? search.files[0].id : null;

  const boundary = `pkk_pdf_boundary_${Date.now()}`;
  const metadata = existingId
    ? { name: fileName, mimeType: 'application/pdf' }
    : { name: fileName, mimeType: 'application/pdf', parents: [folderId] };

  const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
    metadata
  )}\r\n`;
  const fileHeader = `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`;
  const endBoundary = `\r\n--${boundary}--`;

  const multipartBody = new Blob([metaPart, fileHeader, pdfBlob, endBoundary], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const url = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart&fields=id,name,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink';

  const res = await fetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (res.status === 401) {
    const err = new Error('Sesi akses Google telah tamat tempoh.');
    (err as Error & { code?: number }).code = 401;
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gagal memuat naik PDF ke Google Drive (${res.status})`);
  }

  return {
    id: data.id,
    name: data.name,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    modifiedTime: data.modifiedTime,
    size: data.size,
  };
}

export async function listPdfFilesInFolder(
  accessToken: string,
  folderId: string
): Promise<UploadedDriveFileInfo[]> {
  const q = encodeURIComponent(
    `'${folderId}' in parents and mimeType = 'application/pdf' and trashed = false`
  );
  const data = await apiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink,modifiedTime,size)&orderBy=modifiedTime desc&pageSize=100`,
    accessToken
  );
  const files = (data.files || []) as UploadedDriveFileInfo[];
  return files.map((f) => ({
    id: f.id,
    name: f.name,
    webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
    modifiedTime: f.modifiedTime,
    size: f.size,
  }));
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  await apiFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, accessToken, {
    method: 'DELETE',
  });
}

function sanitizeGoogleSheetTabTitle(raw: string, used: Set<string>): string {
  const base =
    raw
      .replace(/[\\/?*[\]:']/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90) || 'Rekod_PKK';

  let candidate = base;
  let n = 2;
  while (used.has(candidate.toUpperCase())) {
    const suffix = ` (${n})`;
    candidate = `${base.slice(0, Math.max(1, 90 - suffix.length))}${suffix}`;
    n += 1;
  }
  used.add(candidate.toUpperCase());
  return candidate;
}

export interface ExportedGoogleSheetResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetCount: number;
}

export async function exportSummaryToGoogleSheet(
  accessToken: string,
  records: SavedAssessmentSummary[],
  modules: AssessmentModule[] = [],
  options?: {
    targetFolderId?: string;
    context?: SummaryExportScopeContext;
  }
): Promise<ExportedGoogleSheetResult> {
  const buckets = groupRecordsByModuleAndSubModule(records, modules);
  const dateTag = formatDateDDMMYYYY(new Date()).replace(/\//g, '-');
  const modTag =
    buckets.length === 1 && buckets[0].moduleCode
      ? `_${buckets[0].moduleCode.replace(/[^a-zA-Z0-9_-]+/g, '_')}`
      : options?.context?.moduleCode
        ? `_${options.context.moduleCode.replace(/[^a-zA-Z0-9_-]+/g, '_')}`
        : '_Mengikut_Modul';
  const title = `Senarai_Rekod_PKK${modTag}_${dateTag}`;

  const usedTabs = new Set<string>();
  const effectiveBuckets =
    buckets.length > 0
      ? buckets
      : [
          {
            bucketKey: 'EMPTY',
            semester: options?.context?.semester,
            groupName: options?.context?.groupName || '',
            moduleCode: options?.context?.moduleCode || 'MODUL',
            moduleName: options?.context?.moduleName || '',
            programName: options?.context?.programName || '',
            batchName: options?.context?.batchName || '',
            records: [],
          },
        ];

  const tabSpecs = effectiveBuckets.map((bucket) => {
    const rawTab = [
      bucket.semester ? `SEM${bucket.semester}` : '',
      bucket.moduleCode || 'MODUL',
      bucket.moduleName || '',
    ]
      .filter(Boolean)
      .join(' - ');
    return {
      tabTitle: sanitizeGoogleSheetTabTitle(rawTab, usedTabs),
      bucket,
    };
  });

  const created = await apiFetch('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: tabSpecs.map((spec) => ({
        properties: {
          title: spec.tabTitle,
          gridProperties: { frozenRowCount: 7 },
        },
      })),
    }),
  });

  const spreadsheetId = created.spreadsheetId as string;
  const spreadsheetUrl =
    (created.spreadsheetUrl as string) ||
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;

  // Move into target Google Drive folder if provided
  if (options?.targetFolderId) {
    try {
      const fileInfo = await apiFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=parents`,
        accessToken
      );
      const prevParents = Array.isArray(fileInfo.parents) ? fileInfo.parents.join(',') : '';
      const addParam = encodeURIComponent(options.targetFolderId);
      const removeParam = prevParents ? `&removeParents=${encodeURIComponent(prevParents)}` : '';
      await apiFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?addParents=${addParam}${removeParam}&supportsAllDrives=true`,
        accessToken,
        { method: 'PATCH' }
      );
    } catch {
      // Non-fatal if moving parent folder fails
    }
  }

  const valueData = tabSpecs.map((spec) => {
    const rows = buildBucketRowsForDatasheet(spec.bucket, options?.context);
    return {
      range: `'${spec.tabTitle}'!A1`,
      values: rows,
    };
  });

  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueData,
      }),
    }
  );

  // Format header banner and column header row per tab
  const createdSheets = (created.sheets || []) as Array<{ properties: { sheetId: number } }>;
  const styleRequests = createdSheets.flatMap((sh) => [
    {
      repeatCell: {
        range: {
          sheetId: sh.properties.sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: 16,
        },
        cell: {
          userEnteredFormat: {
            textFormat: { bold: true, fontSize: 12 },
          },
        },
        fields: 'userEnteredFormat.textFormat',
      },
    },
    {
      repeatCell: {
        range: {
          sheetId: sh.properties.sheetId,
          startRowIndex: 6,
          endRowIndex: 7,
          startColumnIndex: 0,
          endColumnIndex: 16,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
            textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    },
  ]);

  if (styleRequests.length > 0) {
    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: styleRequests }),
      }
    ).catch(() => {
      // Non-critical styling failure
    });
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    title,
    sheetCount: tabSpecs.length,
  };
}

export interface CloudAppConfig {
  version: 1;
  updatedAt: string;
  instructor: InstructorSettings;
  modules: AssessmentModule[];
  activeModuleId: string;
  language?: LanguageCode;
}

export async function findCloudConfigFile(accessToken: string): Promise<string | null> {
  const q = encodeURIComponent(
    `name = '${CLOUD_CONFIG_FILENAME}' and trashed = false`
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=3`;
  const data = await apiFetch(url, accessToken);
  if (Array.isArray(data.files) && data.files.length > 0) {
    return data.files[0].id as string;
  }
  return null;
}

export async function loadCloudAppConfig(
  accessToken: string
): Promise<{ fileId: string; config: CloudAppConfig } | null> {
  const fileId = await findCloudConfigFile(accessToken);
  if (!fileId) return null;

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    const err = new Error(
      'Sesi akses Google telah tamat tempoh. Sila sambung semula log masuk Google anda.'
    );
    (err as Error & { code?: number }).code = 401;
    throw err;
  }

  if (res.status === 404) {
    return null;
  }

  if (!res.ok) {
    throw new Error(`Gagal memuat turun fail konfigurasi awan (${res.status}).`);
  }

  const parsed = (await res.json().catch(() => null)) as Partial<CloudAppConfig> | null;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.modules) ||
    !parsed.instructor
  ) {
    return null;
  }

  return {
    fileId,
    config: {
      version: 1,
      updatedAt: parsed.updatedAt || new Date(0).toISOString(),
      instructor: parsed.instructor,
      modules: parsed.modules,
      activeModuleId: parsed.activeModuleId || parsed.modules[0]?.id || '',
      language: parsed.language === 'en' ? 'en' : 'ms',
    },
  };
}

export async function saveCloudAppConfig(
  accessToken: string,
  config: CloudAppConfig,
  existingFileId?: string | null
): Promise<string> {
  const payloadJson = JSON.stringify(config);
  const targetFileId = existingFileId || (await findCloudConfigFile(accessToken));

  if (targetFileId) {
    const patchRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        targetFileId
      )}?uploadType=media&fields=id`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: payloadJson,
      }
    );

    if (patchRes.status === 401) {
      const err = new Error(
        'Sesi akses Google telah tamat tempoh. Sila sambung semula log masuk Google anda.'
      );
      (err as Error & { code?: number }).code = 401;
      throw err;
    }

    if (patchRes.ok) {
      const updated = await patchRes.json().catch(() => ({ id: targetFileId }));
      return (updated.id as string) || targetFileId;
    }
    // If file is missing or cannot be patched, fall through to create a fresh config file
  }

  const boundary = `pkk_cfg_boundary_${Date.now()}`;
  const metadata = {
    name: CLOUD_CONFIG_FILENAME,
    mimeType: 'application/json',
  };

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    payloadJson,
    `--${boundary}--`,
  ].join('\r\n');

  const createRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (createRes.status === 401) {
    const err = new Error(
      'Sesi akses Google telah tamat tempoh. Sila sambung semula log masuk Google anda.'
    );
    (err as Error & { code?: number }).code = 401;
    throw err;
  }

  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created.id) {
    throw new Error(
      created?.error?.message || `Gagal menyimpan konfigurasi awan (${createRes.status}).`
    );
  }

  return created.id as string;
}

export interface DriveUserProfile {
  displayName: string;
  emailAddress: string;
}

export async function getDriveUserProfile(
  accessToken: string
): Promise<DriveUserProfile | null> {
  const data = await apiFetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
    accessToken
  );
  const displayName = String(data?.user?.displayName || '').trim();
  const emailAddress = String(data?.user?.emailAddress || '').trim();
  if (!displayName && !emailAddress) return null;
  return { displayName, emailAddress };
}


