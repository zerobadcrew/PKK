import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  RefreshCw,
  Search,
  AlertCircle,
} from 'lucide-react';
import { FolderPlacementMode, LanguageCode } from '../types/assessment';
import {
  DriveFolderInfo,
  extractDriveFolderId,
  findOrCreateDriveFolder,
  getDriveFolderMeta,
  listDriveFolderContents,
} from '../services/googleSheetsService';

export interface SelectedDriveFolderLocation {
  folderId: string;
  folderName: string;
  folderPath: string;
  placement: FolderPlacementMode;
}

interface DriveFolderPickerProps {
  lang: LanguageCode;
  accessToken: string | null;
  isLoggingIn: boolean;
  onGoogleLogin: () => void;
  entityType: 'program' | 'batch';
  entityName: string;
  value: SelectedDriveFolderLocation;
  onChange: (next: SelectedDriveFolderLocation) => void;
  defaultParentHint?: {
    folderId?: string;
    folderName?: string;
    folderPath?: string;
  };
}

interface BreadcrumbItem {
  id: string;
  name: string;
}

export const DriveFolderPicker: React.FC<DriveFolderPickerProps> = ({
  lang,
  accessToken,
  isLoggingIn,
  onGoogleLogin,
  entityType,
  entityName,
  value,
  onChange,
  defaultParentHint,
}) => {
  const isEn = lang === 'en';
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([
    { id: 'root', name: 'My Drive' },
  ]);
  const [folders, setFolders] = useState<DriveFolderInfo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newSubfolderName, setNewSubfolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [urlOrIdInput, setUrlOrIdInput] = useState('');

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] || { id: 'root', name: 'My Drive' };
  const currentBreadcrumbPath = breadcrumbs.map((b) => b.name).join(' / ');

  const loadFolders = useCallback(
    async (folderId: string, query = '') => {
      if (!accessToken) return;
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await listDriveFolderContents(accessToken, folderId, query);
        setFolders(res.folders);
      } catch (err: any) {
        setErrorMsg(
          err?.message ||
            (isEn ? 'Failed to load Google Drive folders.' : 'Gagal memuatkan folder Google Drive.')
        );
      } finally {
        setIsLoading(false);
      }
    },
    [accessToken, isEn]
  );

  useEffect(() => {
    if (accessToken) {
      loadFolders(currentFolder.id, '');
    }
  }, [accessToken, currentFolder.id, loadFolders]);

  const handleNavigateInto = (folder: DriveFolderInfo) => {
    setSearchQuery('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handleJumpBreadcrumb = (idx: number) => {
    setSearchQuery('');
    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
  };

  const handleSearchSubmit = () => {
    if (!accessToken) return;
    loadFolders(currentFolder.id, searchQuery.trim());
  };

  const handleSelectFolder = (
    folderId: string,
    folderName: string,
    folderPath: string,
    placement: FolderPlacementMode = value.placement
  ) => {
    onChange({
      folderId,
      folderName,
      folderPath,
      placement,
    });
  };

  const handleCreateSubfolder = async () => {
    const clean = newSubfolderName.trim() || entityName.trim();
    if (!clean || !accessToken) return;
    setIsCreatingFolder(true);
    setErrorMsg(null);
    try {
      const parentId = currentFolder.id === 'root' ? 'root' : currentFolder.id;
      const created = await findOrCreateDriveFolder(accessToken, clean, parentId);
      const nextPath = `${currentBreadcrumbPath} / ${created.name}`;
      setNewSubfolderName('');
      setShowNewFolderInput(false);
      handleSelectFolder(created.id, created.name, nextPath, 'use_selected');
      await loadFolders(currentFolder.id, searchQuery.trim());
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isEn ? 'Failed to create folder in Google Drive.' : 'Gagal mencipta folder di Google Drive.')
      );
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const handleApplyUrlOrId = async () => {
    const raw = urlOrIdInput.trim();
    if (!raw) return;
    const extracted = extractDriveFolderId(raw);
    if (accessToken && extracted) {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const meta = await getDriveFolderMeta(accessToken, extracted);
        handleSelectFolder(meta.id, meta.name, meta.name, value.placement);
        setUrlOrIdInput('');
      } catch (err: any) {
        setErrorMsg(err?.message || 'ID/pautan folder tidak sah.');
      } finally {
        setIsLoading(false);
      }
    } else {
      handleSelectFolder(
        extracted || raw,
        extracted ? `Folder (${extracted.slice(0, 8)}...)` : raw,
        raw,
        value.placement
      );
      setUrlOrIdInput('');
    }
  };

  const displayEntityLabel =
    entityName.trim() || (entityType === 'program' ? '[Nama Program]' : '[Nama Batch]');

  const computedEffectivePreview =
    value.placement === 'use_selected'
      ? value.folderPath || value.folderName || 'My Drive'
      : `${value.folderPath || value.folderName || 'My Drive'} / ${displayEntityLabel}`;

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
      {/* Placement Mode Toggle */}
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
          {isEn ? 'Folder Organization Mode' : 'Cara Penetapan Folder di Google Drive'}
        </div>
        <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                placement: 'create_inside',
              })
            }
            className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
              value.placement === 'create_inside'
                ? 'border-blue-700 bg-blue-50/80 text-blue-900 font-semibold'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <div>
              {isEn
                ? `Create "${displayEntityLabel}" inside selected folder`
                : `Cipta folder "${displayEntityLabel}" dalam lokasi dipilih`}
            </div>
            <div className="mt-0.5 text-[11px] font-normal text-slate-500">
              {isEn
                ? 'Recommended for clean Drive hierarchy'
                : 'Disyorkan untuk susunan folder Google Drive yang kemas'}
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                placement: 'use_selected',
              })
            }
            className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
              value.placement === 'use_selected'
                ? 'border-blue-700 bg-blue-50/80 text-blue-900 font-semibold'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <div>
              {isEn
                ? 'Use selected folder directly'
                : 'Guna folder yang dipilih secara terus'}
            </div>
            <div className="mt-0.5 text-[11px] font-normal text-slate-500">
              {isEn
                ? 'If you already created the exact folder in Drive'
                : 'Jika anda sudah sediakan folder khas dalam Drive'}
            </div>
          </button>
        </div>
      </div>

      {/* Selected Target Summary */}
      <div className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-700">
            {isEn ? 'Target Drive Path:' : 'Laluan Folder Google Drive:'}
          </span>
          {value.folderId && (
            <span className="font-mono text-[10px] text-emerald-700 font-semibold">
              {value.folderId === 'root'
                ? 'My Drive (Root)'
                : value.folderId === '__PROGRAM_PARENT__'
                  ? isEn
                    ? 'Active Program Folder'
                    : 'Folder Program Aktif'
                  : `ID: ${value.folderId.slice(0, 14)}...`}
            </span>
          )}
        </div>
        <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] font-semibold text-blue-800 break-all">
          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-blue-700" />
          <span>{computedEffectivePreview}</span>
        </div>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap items-center gap-2">
        {entityType === 'batch' && defaultParentHint && (
          <button
            type="button"
            onClick={() =>
              onChange({
                folderId: defaultParentHint.folderId || '__PROGRAM_PARENT__',
                folderName: defaultParentHint.folderName || 'Folder Program Aktif',
                folderPath: defaultParentHint.folderPath || defaultParentHint.folderName || 'Folder Program Aktif',
                placement: 'create_inside',
              })
            }
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-semibold ${
              value.folderId === (defaultParentHint.folderId || '__PROGRAM_PARENT__')
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FolderOpen className="h-3 w-3" />
            <span>
              {isEn
                ? `Inside Program (${defaultParentHint.folderName || 'Active'})`
                : `Dalam Folder Program (${defaultParentHint.folderName || 'Aktif'})`}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => handleSelectFolder('root', 'My Drive', 'My Drive', 'create_inside')}
          className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-semibold ${
            value.folderId === 'root'
              ? 'border-blue-700 bg-blue-700 text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          <HardDrive className="h-3 w-3" />
          <span>My Drive (Root)</span>
        </button>
      </div>

      {/* Google Drive Browser */}
      {accessToken ? (
        <div className="rounded-md border border-slate-200 bg-white">
          {/* Breadcrumbs + Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1 text-xs">
              {breadcrumbs.map((b, idx) => (
                <React.Fragment key={b.id}>
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                  <button
                    type="button"
                    onClick={() => handleJumpBreadcrumb(idx)}
                    className={`rounded px-1.5 py-0.5 font-medium hover:bg-slate-200/70 ${
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-blue-800'
                        : 'text-slate-600'
                    }`}
                  >
                    {b.name}
                  </button>
                </React.Fragment>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  handleSelectFolder(
                    currentFolder.id,
                    currentFolder.name,
                    currentBreadcrumbPath,
                    value.placement
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-blue-700 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
              >
                <Check className="h-3 w-3" />
                <span>{isEn ? 'Use This Folder' : 'Pilih Folder Ini'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewSubfolderName(entityName.trim());
                  setShowNewFolderInput((v) => !v);
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FolderPlus className="h-3 w-3" />
                <span>{isEn ? 'New Folder' : 'Folder Baharu'}</span>
              </button>
              <button
                type="button"
                onClick={() => loadFolders(currentFolder.id, searchQuery.trim())}
                disabled={isLoading}
                className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-50"
                title={isEn ? 'Refresh folders' : 'Muat semula folder'}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {showNewFolderInput && (
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-blue-50/40 px-3 py-2">
              <input
                type="text"
                value={newSubfolderName}
                onChange={(e) => setNewSubfolderName(e.target.value)}
                placeholder={
                  isEn ? 'New folder name inside current Drive folder...' : 'Nama folder baharu di sini...'
                }
                className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
              />
              <button
                type="button"
                onClick={handleCreateSubfolder}
                disabled={isCreatingFolder || !(newSubfolderName.trim() || entityName.trim())}
                className="inline-flex items-center gap-1 rounded bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {isCreatingFolder && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{isEn ? 'Create & Select' : 'Cipta & Pilih'}</span>
              </button>
            </div>
          )}

          {/* Search bar */}
          <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-2">
            <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSearchSubmit();
                }
              }}
              placeholder={
                isEn ? 'Search Google Drive folders...' : 'Cari nama folder dalam Google Drive...'
              }
              className="min-w-0 flex-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSearchSubmit}
              className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              {isEn ? 'Search' : 'Cari'}
            </button>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 border-b border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Folder List */}
          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                <span>{isEn ? 'Loading folders...' : 'Memuatkan folder Google Drive...'}</span>
              </div>
            ) : folders.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-slate-500">
                {isEn
                  ? 'No subfolders here. Click "Use This Folder" above or create a new folder.'
                  : 'Tiada subfolder di sini. Klik "Pilih Folder Ini" di atas atau cipta folder baharu.'}
              </div>
            ) : (
              folders.map((folder) => {
                const isSelected = value.folderId === folder.id;
                const folderPath = searchQuery.trim()
                  ? folder.name
                  : `${currentBreadcrumbPath} / ${folder.name}`;
                return (
                  <div
                    key={folder.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleNavigateInto(folder)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left text-slate-800 hover:text-blue-700"
                      title={isEn ? 'Open folder' : 'Buka folder'}
                    >
                      <FolderOpen className="h-4 w-4 shrink-0 text-amber-600" />
                      <span className="truncate font-medium">{folder.name}</span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectFolder(folder.id, folder.name, folderPath, value.placement)
                      }
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
                        isSelected
                          ? 'bg-blue-700 text-white'
                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                      <span>{isSelected ? (isEn ? 'Selected' : 'Dipilih') : isEn ? 'Select' : 'Pilih'}</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-amber-900">
              {isEn
                ? 'Connect Google account to browse & pick exact Google Drive folders (optional: default My Drive path can still be set).'
                : 'Sambungkan akaun Google untuk melayari folder Google Drive sebenar (atau teruskan dengan lokasi lalai My Drive / pautan folder).'}
            </span>
            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={isLoggingIn}
              className="rounded bg-blue-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              {isLoggingIn
                ? isEn
                  ? 'Connecting...'
                  : 'Menghubungkan...'
                : isEn
                  ? 'Connect Google Drive'
                  : 'Sambung Google Drive'}
            </button>
          </div>
        </div>
      )}

      {/* Paste Drive Folder URL / ID Fallback */}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={urlOrIdInput}
          onChange={(e) => setUrlOrIdInput(e.target.value)}
          placeholder={
            isEn
              ? 'Or paste Google Drive folder URL / ID...'
              : 'Atau tampal pautan / ID folder Google Drive...'
          }
          className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400"
        />
        <button
          type="button"
          onClick={handleApplyUrlOrId}
          disabled={!urlOrIdInput.trim() || isLoading}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
        >
          {isEn ? 'Set' : 'Tetapkan'}
        </button>
      </div>
    </div>
  );
};
