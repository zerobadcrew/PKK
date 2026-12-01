import React, { useEffect, useRef, useState } from 'react';
import { FolderCog, X, AlertCircle, FolderOpen, ChevronDown, ChevronRight, CheckCircle2 } from 'lucide-react';
import { FolderPlacementMode, LanguageCode, ProgramConfig } from '../types/assessment';
import { DriveFolderPicker, SelectedDriveFolderLocation } from './DriveFolderPicker';

export interface CreateProgramPayload {
  name: string;
  driveFolderId: string;
  driveFolderName: string;
  driveFolderPath: string;
  folderPlacement: FolderPlacementMode;
  originalName?: string;
}

interface CreateProgramModalProps {
  open: boolean;
  lang: LanguageCode;
  accessToken: string | null;
  isLoggingIn: boolean;
  onGoogleLogin: () => void;
  existingProgram?: ProgramConfig | null;
  onClose: () => void;
  onSubmit: (payload: CreateProgramPayload) => Promise<void> | void;
}

export const CreateProgramModal: React.FC<CreateProgramModalProps> = ({
  open,
  lang,
  accessToken,
  isLoggingIn,
  onGoogleLogin,
  existingProgram,
  onClose,
  onSubmit,
}) => {
  const isEn = lang === 'en';
  const isEditMode = Boolean(existingProgram);

  const [programName, setProgramName] = useState('');
  const [folderLocation, setFolderLocation] = useState<SelectedDriveFolderLocation>({
    folderId: 'root',
    folderName: 'My Drive',
    folderPath: 'My Drive',
    placement: 'create_inside',
  });
  const [showAdvancedFolder, setShowAdvancedFolder] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const initKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open) {
      initKeyRef.current = '';
      return;
    }
    const nextInitKey = existingProgram?.name || '__NEW__';
    if (initKeyRef.current === nextInitKey) return;
    initKeyRef.current = nextInitKey;

    setError('');
    setShowAdvancedFolder(false);
    if (existingProgram) {
      setProgramName(existingProgram.name);
      setFolderLocation({
        folderId: existingProgram.driveFolderId || 'root',
        folderName: existingProgram.driveFolderName || 'My Drive',
        folderPath: existingProgram.driveFolderPath || existingProgram.driveFolderName || 'My Drive',
        placement: existingProgram.folderPlacement || 'create_inside',
      });
    } else {
      setProgramName('');
      setFolderLocation({
        folderId: 'root',
        folderName: 'My Drive',
        folderPath: 'My Drive',
        placement: 'create_inside',
      });
    }
  }, [open, existingProgram]);

  if (!open) return null;

  const displayProgName = programName.trim() || 'STAS03-SIJIL TEKNOLOGI AUTOMOTIF SERVIS';
  const autoProgramFolderPreview =
    folderLocation.folderId && folderLocation.folderId !== 'root'
      ? folderLocation.placement === 'use_selected'
        ? folderLocation.folderPath || folderLocation.folderName
        : `${folderLocation.folderPath || folderLocation.folderName} / ${displayProgName}`
      : `My Drive / ${displayProgName}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = programName.trim();
    if (!cleanName) {
      setError(
        isEn
          ? 'Program / Course name is required.'
          : 'Nama Program / Kursus wajib diisi.'
      );
      return;
    }
    setError('');
    setIsSubmitting(true);
    try {
      await onSubmit({
        name: cleanName,
        driveFolderId: folderLocation.folderId || 'root',
        driveFolderName: folderLocation.folderName || 'My Drive',
        driveFolderPath: folderLocation.folderPath || 'My Drive',
        folderPlacement: folderLocation.placement || 'create_inside',
        originalName: existingProgram?.name,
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
      aria-labelledby="create-program-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <FolderCog className="h-5 w-5" />
            </div>
            <div>
              <h2 id="create-program-title" className="text-base font-bold text-slate-900">
                {isEditMode
                  ? isEn
                    ? 'Program / Course Drive Sync Settings'
                    : 'Penyelarasan Folder Program / Kursus'
                  : isEn
                    ? 'Add Program / Course (Auto-Sync Folder)'
                    : 'Tambah Program / Kursus (Folder Automatik)'}
              </h2>
              <p className="text-xs text-slate-500">
                {isEn
                  ? 'Google Drive automatically builds the Program / Batch / Semester / Module Group / Ujian Amali folder hierarchy.'
                  : 'Folder Google Drive diselaraskan secara automatik mengikut Program / Batch / Semester / Kumpulan Modul / Ujian Amali tanpa perlu memilih fail.'}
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-slate-800">
              {isEn ? 'Program / Course Name' : 'Nama Program / Kursus'}{' '}
              <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={programName}
              onChange={(e) => {
                setProgramName(e.target.value);
                if (error) setError('');
              }}
              placeholder={
                isEn
                  ? 'Example: STAS03-SIJIL TEKNOLOGI AUTOMOTIF SERVIS'
                  : 'Contoh: STAS03-SIJIL TEKNOLOGI AUTOMOTIF SERVIS'
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
              autoFocus={!isEditMode}
              disabled={isEditMode}
            />
          </div>

          {/* Automatic Synchronized Drive Structure Preview */}
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  {isEn
                    ? 'Automatic Google Drive Hierarchy (No Manual File Setup Required)'
                    : 'Penyelarasan Folder Google Drive Automatik'}
                </span>
              </div>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-800">
                AUTO-SYNC
              </span>
            </div>
            <div className="flex items-start gap-2 rounded border border-emerald-200/80 bg-white px-3 py-2 text-[11px] font-mono font-semibold text-blue-800 break-all">
              <FolderOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
              <span>
                {autoProgramFolderPreview} / [Batch] / SEMESTER [N] / [Kumpulan Modul] / UJIAN AMALI 1
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              {isEn
                ? 'Folders are created and aligned automatically whenever a Batch, Semester, or Ujian Amali is selected or saved.'
                : 'Folder akan dicipta dan diselaraskan secara automatik di Google Drive tanpa perlu memilih tetapan fail lagi.'}
            </p>
          </div>

          {/* Optional Collapsible Advanced Folder Override */}
          <div className="rounded-md border border-slate-200 bg-slate-50/60">
            <button
              type="button"
              onClick={() => setShowAdvancedFolder((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100/70"
            >
              <span>
                {isEn
                  ? 'Optional: Choose Custom Root Folder in Drive'
                  : 'Pilihan Lanjutan: Tukar Folder Induk di Google Drive'}
              </span>
              {showAdvancedFolder ? (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-500" />
              )}
            </button>
            {showAdvancedFolder && (
              <div className="border-t border-slate-200 p-3">
                <DriveFolderPicker
                  lang={lang}
                  accessToken={accessToken}
                  isLoggingIn={isLoggingIn}
                  onGoogleLogin={onGoogleLogin}
                  entityType="program"
                  entityName={programName}
                  value={folderLocation}
                  onChange={setFolderLocation}
                />
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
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
                  ? 'Saving...'
                  : 'Menyimpan...'
                : isEditMode
                  ? isEn
                    ? 'Save Settings'
                    : 'Simpan Tetapan'
                  : isEn
                    ? 'Save Program'
                    : 'Simpan Program'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
