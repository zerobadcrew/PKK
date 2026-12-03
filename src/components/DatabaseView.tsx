import React, { useState } from 'react';
import {
  FileSpreadsheet,
  ExternalLink,
  Plus,
  Link2,
  Download,
  RefreshCw,
  FolderOpen,
  Users,
  Upload,
  Trash2,
  FileText,
  AlertCircle,
  Check,
  FolderCog,
  Table2,
  Layers,
} from 'lucide-react';
import {
  AssessmentModule,
  BatchConfig,
  InstructorSettings,
  LanguageCode,
  ProgramConfig,
  SavedAssessmentSummary,
  StudentRosterItem,
} from '../types/assessment';
import { filterRecordsForModuleScope } from '../data/defaultTemplate';
import {
  buildAutoDrivePathPreview,
  DriveFolderInfo,
  SpreadsheetMetadata,
  UploadedDriveFileInfo,
} from '../services/googleSheetsService';
import { GoogleSignInButton } from './SignInPanel';
import { getTranslations } from '../i18n/translations';
import { formatDateTimeDDMMYYYY } from '../utils/dateFormat';

interface DatabaseViewProps {
  lang: LanguageCode;
  isGoogleConnected: boolean;
  isLoggingIn: boolean;
  userEmail?: string | null;
  onGoogleLogin: () => void;
  instructor: InstructorSettings;
  activeModule?: AssessmentModule;
  onUpdateInstructor: (updated: InstructorSettings) => void;
  onSelectProgram: (programName: string) => void;
  onOpenCreateProgram: (editExisting?: ProgramConfig) => void;
  onDeleteProgram: (programName: string) => void;
  onSelectBatch: (batchName: string) => void;
  onOpenCreateBatch: (editExisting?: BatchConfig) => void;
  onDeleteBatch: (batchName: string) => void;
  driveFoldersList: DriveFolderInfo[];
  isLoadingFolders: boolean;
  onLoadDriveFolders: () => void;
  onApplyFolderSettings: (overrideInstructor?: InstructorSettings) => void;
  sheetMeta: SpreadsheetMetadata | null;
  driveFolder: DriveFolderInfo | null;
  driveFiles: UploadedDriveFileInfo[];
  records: SavedAssessmentSummary[];
  students: StudentRosterItem[];
  isBusy: boolean;
  isUploadingPdf: boolean;
  isExportingSheet?: boolean;
  syncError: string | null;
  driveError: string | null;
  onConnectSheetId: (idOrUrl: string) => void;
  onCreateNewSheet: () => void;
  onSyncPdfToDrive: () => void;
  onDownloadSummaryPdf: () => void;
  onDownloadSummaryXlsx: () => void;
  onExportSummaryGoogleSheet: () => void;
  onDeleteDriveFile: (file: UploadedDriveFileInfo) => void;
  onOpenImportStudents: () => void;
  onDeleteStudent: (student: StudentRosterItem) => void;
  onDeleteStudentsBulk: (
    studentsToDelete: StudentRosterItem[],
    scopeLabel: string,
    onCleared?: () => void
  ) => void;
  onRefreshAll: () => void;
}

function formatBytes(bytesStr?: string): string {
  const bytes = Number(bytesStr || 0);
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const DatabaseView: React.FC<DatabaseViewProps> = ({
  lang,
  isGoogleConnected,
  isLoggingIn,
  userEmail,
  onGoogleLogin,
  instructor,
  activeModule,
  onUpdateInstructor,
  onSelectProgram,
  onOpenCreateProgram,
  onDeleteProgram,
  onSelectBatch,
  onOpenCreateBatch,
  onDeleteBatch,
  driveFoldersList,
  isLoadingFolders,
  onLoadDriveFolders,
  onApplyFolderSettings,
  sheetMeta,
  driveFolder,
  driveFiles,
  records,
  students,
  isBusy,
  isUploadingPdf,
  isExportingSheet = false,
  syncError,
  driveError,
  onConnectSheetId,
  onCreateNewSheet,
  onSyncPdfToDrive,
  onDownloadSummaryPdf,
  onDownloadSummaryXlsx,
  onExportSummaryGoogleSheet,
  onDeleteDriveFile,
  onOpenImportStudents,
  onDeleteStudent,
  onDeleteStudentsBulk,
  onRefreshAll,
}) => {
  const t = getTranslations(lang);
  const [sheetInput, setSheetInput] = useState('');
  const [manualInput, setManualInput] = useState(
    instructor.manualDriveFolderId || instructor.manualDriveFolderName || ''
  );
  const [selectedRosterBatchFilter, setSelectedRosterBatchFilter] = useState<string>('ALL');
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());

  const programsList =
    instructor.programsList && instructor.programsList.length > 0
      ? instructor.programsList
      : [instructor.program].filter(Boolean);
  const batchesList =
    instructor.batchesList && instructor.batchesList.length > 0
      ? instructor.batchesList
      : [instructor.batchName].filter(Boolean);

  const activeProgramConfig: ProgramConfig = (instructor.programConfigs || []).find(
    (p) => p.name.trim().toUpperCase() === instructor.program.trim().toUpperCase()
  ) || {
    name: instructor.program,
    driveFolderName: 'My Drive',
    driveFolderPath: 'My Drive',
    folderPlacement: 'create_inside',
  };

  const activeBatchConfig: BatchConfig = (instructor.batchConfigs || []).find(
    (b) => b.name.trim().toUpperCase() === instructor.batchName.trim().toUpperCase()
  ) || {
    name: instructor.batchName,
    programName: instructor.program,
    driveFolderName: activeProgramConfig.driveFolderName || instructor.program,
    driveFolderPath: activeProgramConfig.driveFolderPath || `My Drive / ${instructor.program}`,
    folderPlacement: 'create_inside',
  };

  const scopedModuleRecords = filterRecordsForModuleScope(records, activeModule);

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetInput.trim()) return;
    onConnectSheetId(sheetInput.trim());
    setSheetInput('');
  };

  const handlePickFolder = (folder: DriveFolderInfo) => {
    setManualInput(folder.id);
    const next: InstructorSettings = {
      ...instructor,
      pdfFolderMode: 'manual',
      manualDriveFolderId: folder.id,
      manualDriveFolderName: folder.name,
    };
    onUpdateInstructor(next);
    if (isGoogleConnected) {
      onApplyFolderSettings(next);
    }
  };

  const handleApplyManual = () => {
    const val = manualInput.trim();
    const next: InstructorSettings = {
      ...instructor,
      pdfFolderMode: 'manual',
      manualDriveFolderId: val,
      manualDriveFolderName: val,
    };
    onUpdateInstructor(next);
    if (isGoogleConnected) {
      onApplyFolderSettings(next);
    }
  };

  const autoPreviewPath = buildAutoDrivePathPreview({
    programName: instructor.program,
    programFolderId: activeProgramConfig.driveFolderId,
    programFolderPath: activeProgramConfig.driveFolderPath || activeProgramConfig.driveFolderName,
    programFolderPlacement: activeProgramConfig.folderPlacement,
    batchName: instructor.batchName,
    batchFolderId: activeBatchConfig.driveFolderId,
    batchFolderPath: activeBatchConfig.driveFolderPath || activeBatchConfig.driveFolderName,
    batchFolderPlacement: activeBatchConfig.folderPlacement,
    semester: activeModule?.semester,
    moduleGroupName: activeModule?.groupName,
    moduleCode: activeModule?.code,
    moduleName: activeModule?.name,
  });

  // Group students by Batch for clear separation in Pengurusan Pangkalan Data & Fail PDF
  const UNASSIGNED_BATCH_KEY = '__NO_BATCH__';
  const studentBatchMap = new Map<string, { label: string; items: StudentRosterItem[] }>();
  batchesList.forEach((b) => {
    const norm = b.trim().toUpperCase();
    if (norm && !studentBatchMap.has(norm)) {
      studentBatchMap.set(norm, { label: b.trim(), items: [] });
    }
  });
  students.forEach((stu) => {
    const rawBatch = (stu.batchName || '').trim();
    const key = rawBatch ? rawBatch.toUpperCase() : UNASSIGNED_BATCH_KEY;
    const existing = studentBatchMap.get(key);
    if (existing) {
      existing.items.push(stu);
    } else {
      studentBatchMap.set(key, {
        label: rawBatch || (lang === 'en' ? 'Unassigned Batch' : 'Tanpa Batch'),
        items: [stu],
      });
    }
  });

  const activeBatchUpper = (instructor.batchName || '').trim().toUpperCase();
  const batchRosterGroups = Array.from(studentBatchMap.entries())
    .filter(([key, grp]) => grp.items.length > 0 || key === activeBatchUpper)
    .sort(([keyA], [keyB]) => {
      if (keyA === activeBatchUpper) return -1;
      if (keyB === activeBatchUpper) return 1;
      if (keyA === UNASSIGNED_BATCH_KEY) return 1;
      if (keyB === UNASSIGNED_BATCH_KEY) return -1;
      return keyA.localeCompare(keyB);
    })
    .map(([key, grp]) => ({
      key,
      label: grp.label,
      isActive: key === activeBatchUpper,
      isUnassigned: key === UNASSIGNED_BATCH_KEY,
      items: grp.items,
    }));

  const effectiveRosterFilter =
    selectedRosterBatchFilter === 'ALL' ||
    batchRosterGroups.some((g) => g.key === selectedRosterBatchFilter)
      ? selectedRosterBatchFilter
      : 'ALL';

  const visibleBatchRosterGroups =
    effectiveRosterFilter === 'ALL'
      ? batchRosterGroups
      : batchRosterGroups.filter((g) => g.key === effectiveRosterFilter);

  const visibleStudents = visibleBatchRosterGroups.flatMap((g) => g.items);
  const existingStudentIdSet = new Set(students.map((s) => s.id));
  const selectedVisibleStudents = visibleStudents.filter(
    (s) => selectedStudentIds.has(s.id) && existingStudentIdSet.has(s.id)
  );
  const allVisibleSelected =
    visibleStudents.length > 0 && selectedVisibleStudents.length === visibleStudents.length;

  const toggleSelectStudent = (studentId: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
  };

  const toggleSelectBatchGroup = (groupItems: StudentRosterItem[]) => {
    const allInGroupSelected =
      groupItems.length > 0 && groupItems.every((s) => selectedStudentIds.has(s.id));
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (allInGroupSelected) {
        groupItems.forEach((s) => next.delete(s.id));
      } else {
        groupItems.forEach((s) => next.add(s.id));
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedStudentIds((prev) => {
        const next = new Set(prev);
        visibleStudents.forEach((s) => next.delete(s.id));
        return next;
      });
    } else {
      setSelectedStudentIds((prev) => {
        const next = new Set(prev);
        visibleStudents.forEach((s) => next.add(s.id));
        return next;
      });
    }
  };

  const clearSelectionForIds = (removed: StudentRosterItem[]) => {
    const removedSet = new Set(removed.map((s) => s.id));
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      removedSet.forEach((id) => next.delete(id));
      return next;
    });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-slate-500">{t.database.subtitle}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {t.database.title}
          </h1>
        </div>
        <button
          type="button"
          onClick={onRefreshAll}
          disabled={isBusy || !isGoogleConnected}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
          <span>{t.database.syncBtn}</span>
        </button>
      </div>

      {!isGoogleConnected && (
        <div className="mb-6 flex flex-col justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50/70 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t.database.connectCardTitle}</h2>
            <p className="mt-1 text-xs text-slate-600">
              {userEmail
                ? t.database.connectCardDescLogged.replace('{email}', userEmail)
                : t.database.connectCardDescGuest}
            </p>
          </div>
          <div className="shrink-0">
            <GoogleSignInButton
              onClick={onGoogleLogin}
              disabled={isLoggingIn}
              label={isLoggingIn ? t.auth.connecting : t.auth.signInWithGoogle}
            />
          </div>
        </div>
      )}

      {/* Explicit Error Diagnostics */}
      {(syncError || driveError) && (
        <div className="mb-6 space-y-2">
          {syncError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <div className="font-semibold">{t.database.sheetsErrorTitle}</div>
                <div className="text-xs text-red-700">{syncError}</div>
              </div>
            </div>
          )}
          {driveError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <div className="font-semibold">{t.database.driveErrorTitle}</div>
                <div className="text-xs text-amber-800">{driveError}</div>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Sheets Connection + Google Drive PDF Manager + Student Roster */}
        <div className="space-y-6 lg:col-span-7">
          {/* Google Sheets Card */}
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {sheetMeta ? sheetMeta.title : t.database.noSheetTitle}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {sheetMeta
                      ? `Tab: ${sheetMeta.recordsSheetName} · ${sheetMeta.studentsSheetName || 'Senarai_Pelajar'} (${records.length})`
                      : t.database.noSheetDesc}
                  </p>
                </div>
              </div>

              {sheetMeta && (
                <a
                  href={sheetMeta.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <span>{t.database.openSheetsBtn}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {sheetMeta && (
              <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-mono text-slate-600 break-all">
                ID: {sheetMeta.spreadsheetId}
              </div>
            )}

            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-semibold text-slate-900">
                {t.database.connectOtherTitle}
              </h3>
              <p className="mt-1 text-xs text-slate-500">{t.database.connectOtherDesc}</p>

              <form onSubmit={handleConnectSubmit} className="mt-3 flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="text"
                  value={sheetInput}
                  onChange={(e) => setSheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/... / ID"
                  className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
                <button
                  type="submit"
                  disabled={isBusy || !sheetInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>{t.database.linkIdBtn}</span>
                </button>
              </form>

              <div className="mt-4">
                <button
                  type="button"
                  onClick={onCreateNewSheet}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.database.createNewSheetBtn}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Google Drive PDF Manager Card with Auto (Batch & Module) / Manual Folder Config */}
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                  <FolderOpen className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {t.database.driveCardTitle} ({driveFolder?.name || 'PKK_PDF_Penilaian'})
                  </h2>
                  <p className="text-xs text-slate-500">
                    {driveFolder?.fullPath
                      ? `${driveFolder.fullPath} · `
                      : ''}
                    {t.database.driveFilesCount.replace('{count}', String(driveFiles.length))}
                  </p>
                </div>
              </div>

              {driveFolder && (
                <a
                  href={driveFolder.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <span>{t.database.openDriveFolderBtn}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {/* Folder Mode Configuration (Auto vs Manual) */}
            <div className="mt-5 rounded-md border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <FolderCog className="h-4 w-4 text-blue-700" />
                <span>{t.database.folderModeSectionTitle}</span>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-200/70 p-1">
                <button
                  type="button"
                  onClick={() => {
                    const next: InstructorSettings = {
                      ...instructor,
                      pdfFolderMode: 'auto',
                    };
                    onUpdateInstructor(next);
                  }}
                  className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                    instructor.pdfFolderMode === 'auto'
                      ? 'bg-white text-blue-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.database.folderModeAutoBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next: InstructorSettings = {
                      ...instructor,
                      pdfFolderMode: 'manual',
                    };
                    onUpdateInstructor(next);
                  }}
                  className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                    instructor.pdfFolderMode === 'manual'
                      ? 'bg-white text-blue-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.database.folderModeManualBtn}
                </button>
              </div>

              {instructor.pdfFolderMode === 'auto' ? (
                <div className="space-y-3">
                  {/* Program / Course Droplist */}
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-medium text-slate-600">
                        {t.database.programInputLabel}
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenCreateProgram()}
                          className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                        >
                          <Plus className="h-3 w-3" />
                          <span>{t.home.addProgramBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenCreateProgram(activeProgramConfig)}
                          className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                          title={t.home.configureProgramFolderTooltip}
                        >
                          <FolderOpen className="h-3 w-3" />
                        </button>
                        {programsList.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteProgram(instructor.program)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                            title={t.home.deleteProgramTooltip}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <select
                      value={instructor.program}
                      onChange={(e) => onSelectProgram(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
                    >
                      {programsList.map((prog) => (
                        <option key={prog} value={prog}>
                          {prog}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Batch / Cohort Droplist */}
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-medium text-slate-600">
                        {t.database.batchInputLabel}
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenCreateBatch()}
                          className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                        >
                          <Plus className="h-3 w-3" />
                          <span>{t.home.addBatchBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenCreateBatch(activeBatchConfig)}
                          className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                          title={t.home.configureBatchTooltip}
                        >
                          <FolderOpen className="h-3 w-3" />
                        </button>
                        {batchesList.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteBatch(instructor.batchName)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                            title={t.home.deleteBatchTooltip}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <select
                      value={instructor.batchName}
                      onChange={(e) => onSelectBatch(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
                    >
                      {batchesList.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="rounded border border-slate-200 bg-white px-3 py-2 text-[11px]">
                    <span className="font-semibold text-slate-700">
                      {t.database.autoPathPreview}{' '}
                    </span>
                    <span className="font-mono text-blue-700 break-all">{autoPreviewPath}</span>
                  </div>
                  <button
                    type="button"
                    disabled={!isGoogleConnected || isBusy}
                    onClick={() => onApplyFolderSettings()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>{t.database.applySyncFolderBtn}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      {t.database.manualFolderUrlLabel}
                    </label>
                    <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={manualInput}
                        onChange={(e) => setManualInput(e.target.value)}
                        placeholder={t.database.manualFolderUrlPlaceholder}
                        className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyManual}
                        disabled={!manualInput.trim() || isBusy}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{t.database.applyManualFolderBtn}</span>
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-slate-200 pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-600">
                        {t.database.pickExistingDriveFolder}
                      </span>
                      <button
                        type="button"
                        onClick={onLoadDriveFolders}
                        disabled={!isGoogleConnected || isLoadingFolders}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${isLoadingFolders ? 'animate-spin' : ''}`}
                        />
                        <span>{t.database.refreshDriveFolders}</span>
                      </button>
                    </div>

                    {driveFoldersList.length > 0 && (
                      <div className="mt-2 max-h-36 overflow-y-auto rounded border border-slate-200 bg-white divide-y divide-slate-100">
                        {driveFoldersList.map((f) => {
                          const isCurrent = driveFolder?.id === f.id;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => handlePickFolder(f)}
                              className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs ${
                                isCurrent
                                  ? 'bg-blue-50 font-semibold text-blue-800'
                                  : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span className="flex items-center gap-2 truncate">
                                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                                <span className="truncate">{f.name}</span>
                              </span>
                              {isCurrent && <Check className="h-3.5 w-3.5 shrink-0 text-blue-700" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Active Module & Sub-Module Scope Banner */}
            {activeModule && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50/50 px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Layers className="h-4 w-4 shrink-0 text-blue-700" />
                  <span className="truncate font-semibold text-slate-900">
                    {lang === 'en' ? 'Report Scope:' : 'Skop Senarai Rekod:'} SEM{' '}
                    {activeModule.semester || 1}
                    {activeModule.groupName ? ` · ${activeModule.groupName}` : ''} ·{' '}
                    {activeModule.code} — {activeModule.name}
                  </span>
                </div>
                <span className="font-mono text-[11px] font-semibold text-blue-800 shrink-0">
                  {scopedModuleRecords.length} {lang === 'en' ? 'records' : 'rekod'}
                </span>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={onSyncPdfToDrive}
                disabled={isBusy || isUploadingPdf}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {isUploadingPdf ? t.database.uploadingPdfBtn : t.database.uploadSummaryPdfBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={onDownloadSummaryPdf}
                disabled={scopedModuleRecords.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.database.downloadSummaryPdfBtn}</span>
              </button>

              <button
                type="button"
                onClick={onDownloadSummaryXlsx}
                disabled={scopedModuleRecords.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>{t.database.downloadSummaryDatasheetBtn}</span>
              </button>

              <button
                type="button"
                onClick={onExportSummaryGoogleSheet}
                disabled={scopedModuleRecords.length === 0 || isExportingSheet}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>
                  {isExportingSheet
                    ? t.database.uploadingSheetBtn
                    : t.database.uploadSummarySheetBtn}
                </span>
              </button>
            </div>

            {driveFiles.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">{t.database.noDriveFiles}</p>
            ) : (
              <div className="mt-4 max-h-60 overflow-y-auto rounded-md border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="border-b border-slate-200 px-3 py-2">
                        {lang === 'en' ? 'PDF File Name' : 'Nama Fail PDF'}
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2">
                        {lang === 'en' ? 'Size' : 'Saiz'}
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">
                        {t.dashboard.colAction}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {driveFiles.map((file) => (
                      <tr key={file.id}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2 font-medium text-slate-900">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-red-600" />
                            <span className="truncate max-w-[260px]">{file.name}</span>
                          </div>
                          {file.modifiedTime && (
                            <div className="pl-5 text-[11px] font-mono text-slate-400">
                              {formatDateTimeDDMMYYYY(file.modifiedTime)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap">
                          {formatBytes(file.size) || '-'}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <span>{lang === 'en' ? 'Open' : 'Buka'}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => onDeleteDriveFile(file)}
                              className="rounded border border-slate-200 p-1 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              title={lang === 'en' ? 'Delete PDF from Drive' : 'Padam fail PDF dari Drive'}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Student Roster Management (Divided per Batch) */}
        <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-5 lg:self-start">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Users className="h-5 w-5 text-blue-700" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t.database.studentListTitle} ({students.length})
                </h2>
                <p className="text-xs text-slate-500">{t.database.studentListDesc}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenImportStudents}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{t.database.importStudentsBtn}</span>
            </button>
          </div>

          {students.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              {lang === 'en'
                ? 'No students imported yet. Click "Import Students" to add names & IC numbers.'
                : 'Belum ada pelajar diimport. Klik "Import Pelajar" untuk memuat naik senarai nama & No. K/P.'}
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {/* Batch Filter Tabs to Distinguish Every Batch */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedRosterBatchFilter('ALL')}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    effectiveRosterFilter === 'ALL'
                      ? 'bg-blue-700 text-white shadow-xs'
                      : 'bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {lang === 'en' ? `All Batches (${students.length})` : `Semua Batch (${students.length})`}
                </button>
                {batchRosterGroups.map((grp) => {
                  const isTabActive = effectiveRosterFilter === grp.key;
                  return (
                    <button
                      key={grp.key}
                      type="button"
                      onClick={() => setSelectedRosterBatchFilter(grp.key)}
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-mono font-semibold transition-colors ${
                        isTabActive
                          ? 'bg-blue-700 text-white shadow-xs'
                          : grp.isActive
                            ? 'border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                            : 'bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>{grp.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                          isTabActive ? 'bg-blue-800 text-white' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {grp.items.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Bulk Selection & Delete Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/90 px-3 py-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 select-none">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    disabled={visibleStudents.length === 0}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    {lang === 'en'
                      ? `Select All (${selectedVisibleStudents.length}/${visibleStudents.length})`
                      : `Pilih Semua (${selectedVisibleStudents.length}/${visibleStudents.length})`}
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedVisibleStudents.length > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        const scope =
                          effectiveRosterFilter === 'ALL'
                            ? lang === 'en'
                              ? 'Selected Students'
                              : 'Pelajar Dipilih'
                            : `Batch ${visibleBatchRosterGroups[0]?.label || ''}`;
                        onDeleteStudentsBulk(selectedVisibleStudents, scope, () =>
                          clearSelectionForIds(selectedVisibleStudents)
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>
                        {lang === 'en'
                          ? `Delete Selected (${selectedVisibleStudents.length})`
                          : `Padam Dipilih (${selectedVisibleStudents.length})`}
                      </span>
                    </button>
                  )}

                  {visibleStudents.length > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        const isFilteredBatch =
                          effectiveRosterFilter !== 'ALL' && visibleBatchRosterGroups.length === 1;
                        const scope = isFilteredBatch
                          ? `Batch ${visibleBatchRosterGroups[0].label}`
                          : lang === 'en'
                            ? 'All Students'
                            : 'Semua Pelajar';
                        onDeleteStudentsBulk(visibleStudents, scope, () =>
                          clearSelectionForIds(visibleStudents)
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>
                        {effectiveRosterFilter !== 'ALL' && visibleBatchRosterGroups.length === 1
                          ? lang === 'en'
                            ? `Delete Batch (${visibleStudents.length})`
                            : `Padam Batch Ini (${visibleStudents.length})`
                          : lang === 'en'
                            ? `Delete All (${visibleStudents.length})`
                            : `Padam Semua (${visibleStudents.length})`}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Grouped Batch Sections */}
              <div className="max-h-[540px] space-y-3 overflow-y-auto pr-0.5">
                {visibleBatchRosterGroups.map((grp) => {
                  const groupSelectedCount = grp.items.filter((s) =>
                    selectedStudentIds.has(s.id)
                  ).length;
                  const allGroupSelected =
                    grp.items.length > 0 && groupSelectedCount === grp.items.length;

                  return (
                    <div
                      key={grp.key}
                      className={`overflow-hidden rounded-md border ${
                        grp.isActive ? 'border-blue-300 bg-white' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 ${
                          grp.isActive
                            ? 'border-blue-200 bg-blue-50/70'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {grp.items.length > 0 && (
                            <input
                              type="checkbox"
                              checked={allGroupSelected}
                              onChange={() => toggleSelectBatchGroup(grp.items)}
                              title={
                                lang === 'en'
                                  ? `Select all students in Batch ${grp.label}`
                                  : `Pilih semua pelajar dalam Batch ${grp.label}`
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
                            />
                          )}
                          <Layers className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                          <span className="truncate font-mono text-xs font-bold text-slate-900">
                            Batch: {grp.label}
                          </span>
                          {grp.isActive && (
                            <span className="rounded bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {lang === 'en' ? 'Active' : 'Aktif'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-600">
                            {grp.items.length} {lang === 'en' ? 'students' : 'pelajar'}
                          </span>
                          {!grp.isActive && !grp.isUnassigned && (
                            <button
                              type="button"
                              onClick={() => onSelectBatch(grp.label)}
                              className="rounded border border-blue-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-50"
                            >
                              {lang === 'en' ? 'Set Active' : 'Aktifkan'}
                            </button>
                          )}
                          {grp.items.length > 0 && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                onDeleteStudentsBulk(grp.items, `Batch ${grp.label}`, () =>
                                  clearSelectionForIds(grp.items)
                                )
                              }
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                              title={
                                lang === 'en'
                                  ? `Delete all students in Batch ${grp.label}`
                                  : `Padam semua pelajar dalam Batch ${grp.label}`
                              }
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>{lang === 'en' ? 'Delete Batch' : 'Padam Batch'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {grp.items.length === 0 ? (
                        <p className="px-3 py-3 text-xs italic text-slate-500">
                          {lang === 'en'
                            ? 'No students in this batch yet.'
                            : 'Tiada pelajar dalam batch ini.'}
                        </p>
                      ) : (
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="bg-slate-50/80 text-slate-600">
                            <tr>
                              <th className="w-8 border-b border-slate-200 px-2.5 py-1.5">
                                <input
                                  type="checkbox"
                                  checked={allGroupSelected}
                                  onChange={() => toggleSelectBatchGroup(grp.items)}
                                  aria-label={
                                    lang === 'en'
                                      ? `Select all in ${grp.label}`
                                      : `Pilih semua dalam ${grp.label}`
                                  }
                                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                                />
                              </th>
                              <th className="border-b border-slate-200 px-2 py-1.5">#</th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5">
                                {lang === 'en' ? 'Student Name' : 'Nama Pelajar'}
                              </th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5">
                                {lang === 'en' ? 'IC No.' : 'No. K/P'}
                              </th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5">NDP</th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                                {lang === 'en' ? 'Delete' : 'Padam'}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {grp.items.map((stu, idx) => {
                              const isSelected = selectedStudentIds.has(stu.id);
                              return (
                                <tr
                                  key={stu.id}
                                  className={
                                    isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'
                                  }
                                >
                                  <td className="px-2.5 py-1.5">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => toggleSelectStudent(stu.id)}
                                      aria-label={stu.nama}
                                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                                    />
                                  </td>
                                  <td className="px-2 py-1.5 font-mono text-slate-500">
                                    {idx + 1}
                                  </td>
                                  <td className="px-2.5 py-1.5 font-medium text-slate-900">
                                    {stu.nama}
                                  </td>
                                  <td className="px-2.5 py-1.5 font-mono text-slate-600">
                                    {stu.noKp || '-'}
                                  </td>
                                  <td className="px-2.5 py-1.5 font-mono text-slate-600">
                                    {stu.ndp || '-'}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right">
                                    <button
                                      type="button"
                                      onClick={() => onDeleteStudent(stu)}
                                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                      title={
                                        lang === 'en'
                                          ? 'Remove student'
                                          : 'Padam pelajar daripada senarai'
                                      }
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
