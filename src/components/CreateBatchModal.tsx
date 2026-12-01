import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  BatchConfig,
  FolderPlacementMode,
  LanguageCode,
  ProgramConfig,
} from '../types/assessment';
import {
  ParsedStudent,
  parseStudentFile,
  parseStudentLines,
} from '../utils/studentParser';
import { DriveFolderPicker, SelectedDriveFolderLocation } from './DriveFolderPicker';

export interface CreateBatchPayload {
  name: string;
  programName: string;
  driveFolderId: string;
  driveFolderName: string;
  driveFolderPath: string;
  folderPlacement: FolderPlacementMode;
  students: ParsedStudent[];
  originalName?: string;
}

interface CreateBatchModalProps {
  open: boolean;
  lang: LanguageCode;
  accessToken: string | null;
  isLoggingIn: boolean;
  onGoogleLogin: () => void;
  activeProgram: string;
  activeProgramConfig?: ProgramConfig;
  existingBatch?: BatchConfig | null;
  existingBatchStudentCount?: number;
  onClose: () => void;
  onSubmit: (payload: CreateBatchPayload) => Promise<void> | void;
}

export const CreateBatchModal: React.FC<CreateBatchModalProps> = ({
  open,
  lang,
  accessToken,
  isLoggingIn,
  onGoogleLogin,
  activeProgram,
  activeProgramConfig,
  existingBatch,
  existingBatchStudentCount = 0,
  onClose,
  onSubmit,
}) => {
  const isEn = lang === 'en';
  const isEditMode = Boolean(existingBatch);

  const [batchName, setBatchName] = useState('');
  const [folderLocation, setFolderLocation] = useState<SelectedDriveFolderLocation>({
    folderId: '__PROGRAM_PARENT__',
    folderName: activeProgramConfig?.driveFolderName || activeProgram || 'Folder Program Aktif',
    folderPath:
      activeProgramConfig?.driveFolderPath ||
      activeProgramConfig?.driveFolderName ||
      activeProgram ||
      'Folder Program Aktif',
    placement: 'create_inside',
  });
  const [showAdvancedFolder, setShowAdvancedFolder] = useState(false);

  const [studentsList, setStudentsList] = useState<ParsedStudent[]>([]);
  const [pasteText, setPasteText] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualKp, setManualKp] = useState('');
  const [manualNdp, setManualNdp] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const defaultProgramParentPath = activeProgramConfig?.driveFolderId && activeProgramConfig.driveFolderId !== 'root'
    ? activeProgramConfig.folderPlacement === 'use_selected'
      ? activeProgramConfig.driveFolderPath || activeProgramConfig.driveFolderName || activeProgram
      : `${activeProgramConfig.driveFolderPath || activeProgramConfig.driveFolderName || 'My Drive'} / ${activeProgram}`
    : `${activeProgram}`;

  const defaultParentHint = useMemo(
    () => ({
      folderId: '__PROGRAM_PARENT__',
      folderName: activeProgram,
      folderPath: defaultProgramParentPath,
    }),
    [activeProgram, defaultProgramParentPath]
  );

  const initKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open) {
      initKeyRef.current = '';
      return;
    }
    const nextInitKey = `${existingBatch?.name || '__NEW__'}::${activeProgram}`;
    if (initKeyRef.current === nextInitKey) return;
    initKeyRef.current = nextInitKey;

    setError('');
    setShowAdvancedFolder(false);
    setPasteText('');
    setManualName('');
    setManualKp('');
    setManualNdp('');
    setUploadedFileName('');
    setStudentsList([]);

    if (existingBatch) {
      setBatchName(existingBatch.name);
      setFolderLocation({
        folderId:
          existingBatch.driveFolderId || '__PROGRAM_PARENT__',
        folderName:
          existingBatch.driveFolderName ||
          activeProgramConfig?.driveFolderName ||
          activeProgram,
        folderPath:
          existingBatch.driveFolderPath ||
          existingBatch.driveFolderName ||
          defaultProgramParentPath,
        placement: existingBatch.folderPlacement || 'create_inside',
      });
    } else {
      setBatchName('');
      setFolderLocation({
        folderId: '__PROGRAM_PARENT__',
        folderName: activeProgram,
        folderPath: defaultProgramParentPath,
        placement: 'create_inside',
      });
    }
  }, [open, existingBatch, activeProgram, activeProgramConfig, defaultProgramParentPath]);

  if (!open) return null;

  const displayBatchLabel = batchName.trim() || '2-2025';
  const autoBatchPathPreview =
    folderLocation.folderId &&
    folderLocation.folderId !== '__PROGRAM_PARENT__' &&
    folderLocation.folderId !== 'root'
      ? folderLocation.placement === 'use_selected'
        ? folderLocation.folderPath || folderLocation.folderName
        : `${folderLocation.folderPath || folderLocation.folderName} / ${displayBatchLabel}`
      : `${defaultProgramParentPath} / ${displayBatchLabel}`;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = await parseStudentFile(file);
    if (parsed.length === 0) {
      setError(
        isEn
          ? `No student names found in "${file.name}". Please ensure it contains a Name / Nama column.`
          : `Tiada senarai nama pelajar ditemui dalam fail "${file.name}". Pastikan terdapat lajur Nama.`
      );
    } else {
      setError('');
      setUploadedFileName(file.name);
      setStudentsList((prev) => [...prev, ...parsed]);
    }
    e.target.value = '';
  };

  const handleParsePaste = () => {
    const parsed = parseStudentLines(pasteText);
    if (parsed.length === 0) return;
    setStudentsList((prev) => [...prev, ...parsed]);
    setPasteText('');
    setError('');
  };

  const handleAddManual = () => {
    if (!manualName.trim()) return;
    setStudentsList((prev) => [
      ...prev,
      {
        nama: manualName.trim().toUpperCase(),
        noKp: manualKp.trim(),
        ndp: manualNdp.trim().toUpperCase(),
      },
    ]);
    setManualName('');
    setManualKp('');
    setManualNdp('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = batchName.trim();
    if (!cleanName) {
      setError(isEn ? 'Batch / Cohort name is required.' : 'Nama Batch / Kohort wajib diisi.');
      return;
    }
    if (!isEditMode && studentsList.length === 0) {
      setError(
        isEn
          ? 'Student name list is mandatory when creating a Batch. Please upload Excel/CSV/TXT or add at least 1 student.'
          : 'Wajib muat naik atau masukkan senarai nama pelajar (sekurang-kurangnya 1 pelajar) untuk mencipta Batch.'
      );
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      const normalizedFolderId =
        folderLocation.folderId === '__PROGRAM_PARENT__' || folderLocation.folderId === 'root'
          ? ''
          : folderLocation.folderId;
      await onSubmit({
        name: cleanName,
        programName: activeProgram,
        driveFolderId: normalizedFolderId,
        driveFolderName: folderLocation.folderName,
        driveFolderPath: folderLocation.folderPath,
        folderPlacement: folderLocation.placement,
        students: studentsList,
        originalName: existingBatch?.name,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-batch-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 id="create-batch-title" className="text-base font-bold text-slate-900">
                {isEditMode
                  ? isEn
                    ? `Batch Roster & Sync: ${existingBatch?.name}`
                    : `Senarai Pelajar & Folder Batch: ${existingBatch?.name}`
                  : isEn
                    ? 'Create New Batch (Student List Required)'
                    : 'Cipta Batch Baharu (Wajib Senarai Nama Pelajar)'}
              </h2>
              <p className="text-xs text-slate-500">
                {isEn
                  ? 'Upload the student roster once when creating the Batch — folder hierarchy syncs automatically.'
                  : 'Muat naik senarai nama pelajar sekali sahaja semasa mencipta Batch — folder Google Drive diselaraskan secara automatik.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Step 1: Batch Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-800">
              {isEn ? '1. Batch / Cohort Name' : '1. Nama Batch / Kohort'}{' '}
              <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={batchName}
              onChange={(e) => {
                setBatchName(e.target.value);
                if (error) setError('');
              }}
              placeholder={isEn ? 'Example: 2-2025 or BATCH 2026' : 'Contoh: 2-2025 atau BATCH 2026'}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
              autoFocus={!isEditMode}
              disabled={isEditMode}
            />
          </div>

          {/* Automatic Synchronized Drive Folder Preview */}
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  {isEn
                    ? 'Auto-Aligned Drive Folder Structure'
                    : 'Folder Google Drive Diselaraskan Secara Automatik'}
                </span>
              </div>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-800">
                AUTO-SYNC
              </span>
            </div>
            <div className="flex items-start gap-2 rounded border border-emerald-200/80 bg-white px-3 py-2 text-[11px] font-mono font-semibold text-blue-800 break-all">
              <FolderOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
              <span>
                {autoBatchPathPreview} / SEMESTER [N] / [Kumpulan Modul] / UJIAN AMALI 1
              </span>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowAdvancedFolder((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-blue-700"
              >
                {showAdvancedFolder ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                <span>
                  {isEn
                    ? 'Optional: Override folder location manually'
                    : 'Pilihan Lanjutan: Ubah lokasi folder khas (tidak wajib)'}
                </span>
              </button>
              {showAdvancedFolder && (
                <div className="mt-2">
                  <DriveFolderPicker
                    lang={lang}
                    accessToken={accessToken}
                    isLoggingIn={isLoggingIn}
                    onGoogleLogin={onGoogleLogin}
                    entityType="batch"
                    entityName={batchName}
                    value={folderLocation}
                    onChange={setFolderLocation}
                    defaultParentHint={defaultParentHint}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Mandatory Student Name List Upload */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  {isEditMode
                    ? isEn
                      ? `2. Add More Students to Batch (${existingBatchStudentCount} existing)`
                      : `2. Tambah Senarai Nama Pelajar (${existingBatchStudentCount} sedia ada)`
                    : isEn
                      ? '2. Upload Student Name List (Mandatory)'
                      : '2. Muat Naik Senarai Nama Pelajar (Wajib)'}{' '}
                  {!isEditMode && <span className="text-red-600">*</span>}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isEn
                    ? 'All modules will automatically display these students when this Batch is active.'
                    : 'Apabila Batch ini dipilih, senarai pelajar akan terpapar automatik dalam semua modul penilaian.'}
                </p>
              </div>
              {studentsList.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    {studentsList.length} {isEn ? 'students ready' : 'pelajar sedia'}
                  </span>
                </span>
              )}
            </div>

            {/* File Upload Zone */}
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-blue-300 bg-white px-4 py-4 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40">
              <Upload className="h-5 w-5 text-blue-700" />
              <span className="mt-1.5 text-xs font-semibold text-slate-800">
                {uploadedFileName
                  ? `${isEn ? 'Uploaded:' : 'Fail dimuat naik:'} ${uploadedFileName} (${isEn ? 'click to add more' : 'klik untuk tambah lagi'})`
                  : isEn
                    ? 'Click to upload Excel (.xlsx/.xls), CSV, or TXT student list'
                    : 'Klik untuk muat naik fail Excel (.xlsx/.xls), CSV, atau TXT senarai nama pelajar'}
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500">
                {isEn
                  ? 'Supports columns: Nama Pelajar, No. K/P, NDP'
                  : 'Sokongan lajur: Nama Pelajar, No. K/P, NDP'}
              </span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            {/* Paste & Manual Entry */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-md border border-slate-200 bg-white p-3">
                <label className="block text-[11px] font-semibold text-slate-700">
                  {isEn ? 'Or Paste from Excel / Spreadsheet' : 'Atau Tampal daripada Excel'}
                </label>
                <textarea
                  rows={2}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={'ALI BIN ABU\t050101101234\t2301001'}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                />
                <button
                  type="button"
                  onClick={handleParsePaste}
                  disabled={!pasteText.trim()}
                  className="mt-1.5 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {isEn ? 'Add Pasted Rows' : 'Tambah Baris Tampalan'}
                </button>
              </div>

              <div className="rounded-md border border-slate-200 bg-white p-3">
                <label className="block text-[11px] font-semibold text-slate-700">
                  {isEn ? 'Or Add Student Manually' : 'Atau Tambah Seorang Pelajar'}
                </label>
                <div className="mt-1 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  <input
                    type="text"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder={isEn ? 'Full Name' : 'Nama Penuh'}
                    className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-3"
                  />
                  <input
                    type="text"
                    value={manualKp}
                    onChange={(e) => setManualKp(e.target.value)}
                    placeholder={isEn ? 'IC No.' : 'No. K/P'}
                    className="rounded border border-slate-300 px-2 py-1 font-mono text-xs sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={manualNdp}
                    onChange={(e) => setManualNdp(e.target.value)}
                    placeholder="NDP"
                    className="rounded border border-slate-300 px-2 py-1 font-mono text-xs sm:col-span-1"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddManual}
                  disabled={!manualName.trim()}
                  className="mt-1.5 inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" />
                  <span>{isEn ? 'Add Student' : 'Tambah'}</span>
                </button>
              </div>
            </div>

            {/* Preview Table */}
            {studentsList.length > 0 && (
              <div className="max-h-44 overflow-y-auto rounded-md border border-slate-200 bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="border-b border-slate-200 px-2.5 py-1.5">#</th>
                      <th className="border-b border-slate-200 px-2.5 py-1.5">
                        {isEn ? 'Student Name' : 'Nama Pelajar'}
                      </th>
                      <th className="border-b border-slate-200 px-2.5 py-1.5">
                        {isEn ? 'IC No.' : 'No. K/P'}
                      </th>
                      <th className="border-b border-slate-200 px-2.5 py-1.5">NDP</th>
                      <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                        {isEn ? 'Remove' : 'Padam'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentsList.map((stu, idx) => (
                      <tr key={`${stu.nama}-${stu.noKp}-${idx}`}>
                        <td className="px-2.5 py-1.5 font-mono text-slate-500">{idx + 1}</td>
                        <td className="px-2.5 py-1.5 font-medium text-slate-900">{stu.nama}</td>
                        <td className="px-2.5 py-1.5 font-mono text-slate-600">
                          {stu.noKp || '-'}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-slate-600">
                          {stu.ndp || '-'}
                        </td>
                        <td className="px-2.5 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setStudentsList((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <FolderOpen className="h-3.5 w-3.5 text-blue-700" />
              <span>
                {isEn
                  ? 'Roster links automatically to all modules for this Batch.'
                  : 'Senarai nama pelajar dipautkan automatik kepada semua modul.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {isEn ? 'Cancel' : 'Batal'}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {isSubmitting
                  ? isEn
                    ? 'Saving Batch...'
                    : 'Menyimpan Batch...'
                  : isEditMode
                    ? isEn
                      ? 'Save Batch Settings'
                      : 'Simpan Tetapan Batch'
                    : isEn
                      ? `Create Batch (${studentsList.length} Students)`
                      : `Cipta Batch (${studentsList.length} Pelajar)`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
