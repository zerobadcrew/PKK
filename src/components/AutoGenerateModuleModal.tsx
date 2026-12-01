import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileUp,
  FileText,
  Sparkles,
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Scale,
  FolderOpen,
  Folder,
  ChevronRight,
  ArrowLeft,
  Search,
  RefreshCw,
  HardDrive,
  Layers,
  Plus,
} from 'lucide-react';
import {
  AssessmentModule,
  CriteriaSection,
  LanguageCode,
  SemesterNumber,
} from '../types/assessment';
import {
  formatMark,
  getModuleTotalWeight,
  rebalanceSectionsTo100,
} from '../data/defaultTemplate';
import { getTranslations } from '../i18n/translations';
import {
  downloadDriveFileForAutoGenerate,
  DriveFolderInfo,
  DriveImportFileItem,
  listDriveFolderContents,
  listDriveFolders,
} from '../services/googleSheetsService';
import { formatDateDDMMYYYY } from '../utils/dateFormat';

export interface AutoGenPlacementPreset {
  mode: 'newGroup' | 'addSub';
  semester?: SemesterNumber;
  groupName?: string;
  targetModuleId?: string;
}

interface AutoGenerateModuleModalProps {
  open: boolean;
  lang: LanguageCode;
  modules: AssessmentModule[];
  activeModule: AssessmentModule | undefined;
  defaultSemester?: SemesterNumber;
  initialPlacement?: AutoGenPlacementPreset | null;
  existingGroups?: string[];
  accessToken: string | null;
  isLoggingIn: boolean;
  onGoogleLogin: () => Promise<void> | void;
  onClose: () => void;
  onApplyGeneratedModule: (
    generated: AssessmentModule,
    mode: 'new' | 'replace',
    targetModuleId?: string
  ) => void;
}

const ACCEPTED_EXTENSIONS = '.pdf,.docx,.xlsx,.xls,.csv,.txt,.md,.png,.jpg,.jpeg,.webp';
const SEMESTERS: SemesterNumber[] = [1, 2, 3, 4];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca fail daripada peranti anda.'));
    reader.readAsDataURL(file);
  });
}

function getMimeBadge(mimeType: string): string {
  const m = mimeType.toLowerCase();
  if (m.includes('pdf')) return 'PDF';
  if (m.includes('wordprocessingml')) return 'DOCX';
  if (m.includes('spreadsheetml') || m.includes('ms-excel')) return 'EXCEL';
  if (m === 'application/vnd.google-apps.document') return 'G-DOCS';
  if (m === 'application/vnd.google-apps.spreadsheet') return 'G-SHEETS';
  if (m.includes('csv')) return 'CSV';
  if (m.startsWith('image/')) return 'IMAGE';
  return 'DOC';
}

const UNGROUPED_SENTINEL = '__UNGROUPED__';

export const AutoGenerateModuleModal: React.FC<AutoGenerateModuleModalProps> = ({
  open,
  lang,
  modules,
  activeModule,
  defaultSemester = 1,
  initialPlacement = null,
  existingGroups = [],
  accessToken,
  isLoggingIn,
  onGoogleLogin,
  onClose,
  onApplyGeneratedModule,
}) => {
  const t = getTranslations(lang);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sourceTab, setSourceTab] = useState<'local' | 'drive'>('local');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedDriveFile, setSelectedDriveFile] = useState<DriveImportFileItem | null>(null);
  const [driveViewMode, setDriveViewMode] = useState<'browse' | 'allFolders'>('browse');
  const [driveBreadcrumbs, setDriveBreadcrumbs] = useState<Array<{ id: string; name: string }>>([
    { id: 'root', name: 'My Drive' },
  ]);
  const [driveFolders, setDriveFolders] = useState<DriveFolderInfo[]>([]);
  const [driveFiles, setDriveFiles] = useState<DriveImportFileItem[]>([]);
  const [driveSearch, setDriveSearch] = useState('');
  const [hasLoadedDrive, setHasLoadedDrive] = useState(false);
  const [isLoadingDriveFiles, setIsLoadingDriveFiles] = useState(false);

  // Synced Semester + Group / Sub-Assessment placement state
  const [targetSemester, setTargetSemester] = useState<SemesterNumber | null>(defaultSemester);
  const [placementMode, setPlacementMode] = useState<'addSub' | 'newGroup'>('addSub');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>('');
  const [subAction, setSubAction] = useState<'new' | 'replace'>('new');
  const [targetSubModuleId, setTargetSubModuleId] = useState<string>('');
  const [newGroupInput, setNewGroupInput] = useState<string>('');
  const [customSubCode, setCustomSubCode] = useState<string>('UA 1');
  const [customSubName, setCustomSubName] = useState<string>('UJIAN AMALI 1');

  const [instructionHint, setInstructionHint] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draftModule, setDraftModule] = useState<AssessmentModule | null>(null);

  const currentFolderId = driveBreadcrumbs[driveBreadcrumbs.length - 1]?.id || 'root';

  const getGroupSiblings = useCallback(
    (sem: SemesterNumber, groupKey: string): AssessmentModule[] => {
      const inSem = modules.filter((m) => (m.semester || 1) === sem);
      if (!groupKey) return [];
      if (groupKey === UNGROUPED_SENTINEL) {
        return inSem.filter((m) => !(m.groupName || '').trim());
      }
      const norm = groupKey.trim().toUpperCase();
      return inSem.filter((m) => (m.groupName || '').trim().toUpperCase() === norm);
    },
    [modules]
  );

  const getSemesterGroupSummary = useCallback(
    (sem: SemesterNumber) => {
      const inSem = modules.filter((m) => (m.semester || 1) === sem);
      const namedInSem: Array<{ name: string; count: number }> = [];
      const seen = new Set<string>();
      inSem.forEach((m) => {
        const g = (m.groupName || '').trim();
        if (!g) return;
        const norm = g.toUpperCase();
        if (!seen.has(norm)) {
          seen.add(norm);
          const count = inSem.filter((x) => (x.groupName || '').trim().toUpperCase() === norm).length;
          namedInSem.push({ name: g, count });
        }
      });
      const ungroupedCount = inSem.filter((m) => !(m.groupName || '').trim()).length;

      const otherSemesterGroups: string[] = [];
      const seenAll = new Set(seen);
      modules.forEach((m) => {
        const g = (m.groupName || '').trim();
        if (!g) return;
        const norm = g.toUpperCase();
        if (!seenAll.has(norm)) {
          seenAll.add(norm);
          otherSemesterGroups.push(g);
        }
      });

      return { namedInSem, ungroupedCount, otherSemesterGroups };
    },
    [modules]
  );

  // Sync placement controls whenever modal opens or preset changes
  useEffect(() => {
    if (!open) return;

    const semToUse: SemesterNumber =
      initialPlacement?.semester ?? defaultSemester ?? activeModule?.semester ?? 1;
    setTargetSemester(semToUse);
    setErrorMsg(null);
    setDraftModule(null);

    const { namedInSem, ungroupedCount, otherSemesterGroups } = getSemesterGroupSummary(semToUse);

    if (initialPlacement?.mode === 'newGroup') {
      setPlacementMode('newGroup');
      setNewGroupInput(initialPlacement.groupName || '');
      setSubAction('new');
      setCustomSubCode('UA 1');
      setCustomSubName('UJIAN AMALI 1');
      setSelectedGroupKey(namedInSem[0]?.name || otherSemesterGroups[0] || '');
      return;
    }

    // Resolve group for addSub
    let defaultGroupKey = '';
    if (initialPlacement?.groupName !== undefined) {
      if (initialPlacement.groupName.trim() === '') {
        defaultGroupKey =
          ungroupedCount > 0 ? UNGROUPED_SENTINEL : namedInSem[0]?.name || otherSemesterGroups[0] || '';
      } else {
        defaultGroupKey = initialPlacement.groupName.trim();
      }
    } else if (activeModule && (activeModule.semester || 1) === semToUse) {
      const ag = (activeModule.groupName || '').trim();
      defaultGroupKey = ag || (ungroupedCount > 0 ? UNGROUPED_SENTINEL : namedInSem[0]?.name || '');
    } else {
      defaultGroupKey =
        namedInSem[0]?.name ||
        (ungroupedCount > 0 ? UNGROUPED_SENTINEL : otherSemesterGroups[0] || '');
    }

    if (defaultGroupKey) {
      setPlacementMode('addSub');
      setSelectedGroupKey(defaultGroupKey);
      const siblings = getGroupSiblings(semToUse, defaultGroupKey);
      const nextNum = siblings.length + 1;
      setSubAction('new');
      setCustomSubCode(`UA ${nextNum}`);
      setCustomSubName(`UJIAN AMALI ${nextNum}`);
      const preferredTarget =
        (initialPlacement?.targetModuleId &&
          siblings.find((s) => s.id === initialPlacement.targetModuleId)?.id) ||
        (activeModule && siblings.find((s) => s.id === activeModule.id)?.id) ||
        siblings[0]?.id ||
        '';
      setTargetSubModuleId(preferredTarget);
      setNewGroupInput('');
    } else {
      setPlacementMode('newGroup');
      setSelectedGroupKey('');
      setNewGroupInput('');
      setSubAction('new');
      setCustomSubCode('UA 1');
      setCustomSubName('UJIAN AMALI 1');
      setTargetSubModuleId('');
    }
  }, [open, initialPlacement, defaultSemester, activeModule, getSemesterGroupSummary, getGroupSiblings]);

  const fetchDriveDirectory = useCallback(
    async (
      folderId = currentFolderId,
      query = '',
      mode: 'browse' | 'allFolders' = driveViewMode
    ) => {
      if (!accessToken) return;
      setIsLoadingDriveFiles(true);
      setErrorMsg(null);
      try {
        if (mode === 'allFolders') {
          const allFolders = await listDriveFolders(accessToken, query);
          setDriveFolders(allFolders);
          setDriveFiles([]);
        } else {
          const result = await listDriveFolderContents(accessToken, folderId, query);
          setDriveFolders(result.folders);
          setDriveFiles(result.files);
        }
        setHasLoadedDrive(true);
      } catch (err: any) {
        setErrorMsg(
          err?.message ||
            (lang === 'en'
              ? 'Failed to load folders & files from Google Drive.'
              : 'Gagal memuatkan folder & fail daripada Google Drive.')
        );
      } finally {
        setIsLoadingDriveFiles(false);
      }
    },
    [accessToken, currentFolderId, driveViewMode, lang]
  );

  useEffect(() => {
    if (open && sourceTab === 'drive' && accessToken && !hasLoadedDrive) {
      fetchDriveDirectory(currentFolderId, driveSearch, driveViewMode);
    }
  }, [
    open,
    sourceTab,
    accessToken,
    hasLoadedDrive,
    currentFolderId,
    driveSearch,
    driveViewMode,
    fetchDriveDirectory,
  ]);

  if (!open) return null;

  const resetModalState = () => {
    setSourceTab('local');
    setSelectedFile(null);
    setSelectedDriveFile(null);
    setDriveViewMode('browse');
    setDriveBreadcrumbs([{ id: 'root', name: 'My Drive' }]);
    setDriveSearch('');
    setHasLoadedDrive(false);
    setInstructionHint('');
    setIsGenerating(false);
    setErrorMsg(null);
    setDraftModule(null);
  };

  const handleClose = () => {
    if (isGenerating) return;
    resetModalState();
    onClose();
  };

  const handleSemesterSelect = (sem: SemesterNumber) => {
    setTargetSemester(sem);
    setErrorMsg(null);
    const { namedInSem, ungroupedCount, otherSemesterGroups } = getSemesterGroupSummary(sem);
    if (placementMode === 'addSub') {
      const currentExistsInSem =
        selectedGroupKey === UNGROUPED_SENTINEL
          ? ungroupedCount > 0
          : namedInSem.some(
              (g) => g.name.toUpperCase() === selectedGroupKey.trim().toUpperCase()
            );
      const nextGroupKey = currentExistsInSem
        ? selectedGroupKey
        : namedInSem[0]?.name || (ungroupedCount > 0 ? UNGROUPED_SENTINEL : otherSemesterGroups[0] || '');
      setSelectedGroupKey(nextGroupKey);
      const siblings = getGroupSiblings(sem, nextGroupKey);
      const nextNum = siblings.length + 1;
      setCustomSubCode(`UA ${nextNum}`);
      setCustomSubName(`UJIAN AMALI ${nextNum}`);
      setTargetSubModuleId(siblings[0]?.id || '');
      if (siblings.length === 0) {
        setSubAction('new');
      }
    }
  };

  const handleGroupSelectChange = (nextGroupKey: string) => {
    setSelectedGroupKey(nextGroupKey);
    setErrorMsg(null);
    if (!targetSemester) return;
    const siblings = getGroupSiblings(targetSemester, nextGroupKey);
    const nextNum = siblings.length + 1;
    setCustomSubCode(`UA ${nextNum}`);
    setCustomSubName(`UJIAN AMALI ${nextNum}`);
    setTargetSubModuleId(siblings[0]?.id || '');
    if (siblings.length === 0) {
      setSubAction('new');
    }
  };

  const handlePlacementTabSwitch = (nextMode: 'addSub' | 'newGroup') => {
    setPlacementMode(nextMode);
    setErrorMsg(null);
    const sem = targetSemester || 1;
    if (nextMode === 'newGroup') {
      setSubAction('new');
      setCustomSubCode('UA 1');
      setCustomSubName('UJIAN AMALI 1');
    } else {
      const { namedInSem, ungroupedCount, otherSemesterGroups } = getSemesterGroupSummary(sem);
      const fallbackGroup =
        selectedGroupKey ||
        namedInSem[0]?.name ||
        (ungroupedCount > 0 ? UNGROUPED_SENTINEL : otherSemesterGroups[0] || '');
      setSelectedGroupKey(fallbackGroup);
      const siblings = getGroupSiblings(sem, fallbackGroup);
      const nextNum = siblings.length + 1;
      setCustomSubCode(`UA ${nextNum}`);
      setCustomSubName(`UJIAN AMALI ${nextNum}`);
      setTargetSubModuleId(siblings[0]?.id || '');
      if (siblings.length === 0) setSubAction('new');
    }
  };

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 18 * 1024 * 1024) {
      setErrorMsg(
        lang === 'en'
          ? 'File size is too large (maximum 18MB). Please choose a smaller file.'
          : 'Saiz fail terlalu besar (maksimum 18MB). Sila muat naik fail yang lebih kecil.'
      );
      return;
    }
    setErrorMsg(null);
    setSelectedFile(file);
    setSelectedDriveFile(null);
  };

  const handleSelectDriveFile = (item: DriveImportFileItem) => {
    setErrorMsg(null);
    setSelectedDriveFile(item);
    setSelectedFile(null);
  };

  const handleOpenDriveFolder = (folder: DriveFolderInfo) => {
    setErrorMsg(null);
    setDriveSearch('');
    setDriveViewMode('browse');
    const existingIdx = driveBreadcrumbs.findIndex((b) => b.id === folder.id);
    const nextCrumbs =
      existingIdx >= 0
        ? driveBreadcrumbs.slice(0, existingIdx + 1)
        : driveViewMode === 'allFolders'
          ? [{ id: 'root', name: t.autoGen.driveRootLabel }, { id: folder.id, name: folder.name }]
          : [...driveBreadcrumbs, { id: folder.id, name: folder.name }];
    setDriveBreadcrumbs(nextCrumbs);
    fetchDriveDirectory(folder.id, '', 'browse');
  };

  const handleBreadcrumbJump = (index: number) => {
    const nextCrumbs = driveBreadcrumbs.slice(0, index + 1);
    const target = nextCrumbs[nextCrumbs.length - 1];
    if (!target) return;
    setDriveSearch('');
    setDriveViewMode('browse');
    setDriveBreadcrumbs(nextCrumbs);
    fetchDriveDirectory(target.id, '', 'browse');
  };

  const handleGenerate = async () => {
    if (!targetSemester) {
      setErrorMsg(t.autoGen.mandatorySemesterError);
      return;
    }

    if (placementMode === 'newGroup' && !newGroupInput.trim()) {
      setErrorMsg(t.autoGen.mandatoryNewGroupError);
      return;
    }

    if (placementMode === 'addSub' && !selectedGroupKey) {
      setErrorMsg(t.autoGen.mandatorySelectGroupError);
      return;
    }

    if (sourceTab === 'local' && !selectedFile) {
      setErrorMsg(
        lang === 'en'
          ? 'Please select a document file (PDF, Word, Excel, CSV, Text or Image) first.'
          : 'Sila pilih fail dokumen (PDF, Word, Excel, CSV, Teks atau Gambar) terlebih dahulu.'
      );
      return;
    }

    if (sourceTab === 'drive' && !selectedDriveFile) {
      setErrorMsg(
        lang === 'en'
          ? 'Please select a file from your Google Drive list first.'
          : 'Sila pilih satu fail daripada senarai Google Drive anda terlebih dahulu.'
      );
      return;
    }

    setIsGenerating(true);
    setErrorMsg(null);

    try {
      let payload: {
        fileName: string;
        mimeType: string;
        base64Data?: string;
        textContent?: string;
        instructionHint?: string;
      };

      if (sourceTab === 'drive' && selectedDriveFile) {
        if (!accessToken) {
          throw new Error(
            lang === 'en'
              ? 'Google Drive session expired. Please reconnect your Google account.'
              : 'Sesi Google Drive tidak aktif. Sila sambungkan semula akaun Google anda.'
          );
        }
        const rawDriveSize = Number(selectedDriveFile.size || 0);
        if (rawDriveSize > 25 * 1024 * 1024) {
          throw new Error(
            lang === 'en'
              ? 'Google Drive file size is too large (maximum 25MB). Please choose a smaller file.'
              : 'Saiz fail Google Drive terlalu besar (maksimum 25MB). Sila pilih fail yang lebih kecil.'
          );
        }
        const downloaded = await downloadDriveFileForAutoGenerate(accessToken, selectedDriveFile);
        payload = {
          fileName: downloaded.fileName,
          mimeType: downloaded.mimeType,
          base64Data: downloaded.base64Data,
          textContent: downloaded.textContent,
          instructionHint: instructionHint.trim(),
        };
      } else if (selectedFile) {
        const lowerName = selectedFile.name.toLowerCase();
        const isPlainText =
          selectedFile.type.startsWith('text/') ||
          /\.(txt|csv|md|json)$/i.test(lowerName);

        payload = {
          fileName: selectedFile.name,
          mimeType: selectedFile.type || 'application/octet-stream',
          instructionHint: instructionHint.trim(),
        };

        if (isPlainText) {
          payload.textContent = await selectedFile.text();
        } else {
          payload.base64Data = await fileToBase64(selectedFile);
        }
      } else {
        throw new Error('Tiada fail dipilih.');
      }

      const res = await fetch('/api/generate-form-from-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const rawResponseText = await res.text();
      let data: any = {};
      try {
        data = rawResponseText ? JSON.parse(rawResponseText) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        throw new Error(data?.error || `Ralat pelayan (${res.status}) semasa menjana borang.`);
      }
      if (!data?.module || !Array.isArray(data.module.sections)) {
        throw new Error(
          lang === 'en'
            ? 'Incomplete response format. Please try again.'
            : 'Format respons tidak lengkap. Sila cuba muat naik semula fail anda.'
        );
      }

      const generatedMod = data.module as AssessmentModule;
      const resolvedGroupName =
        placementMode === 'newGroup'
          ? newGroupInput.trim()
          : selectedGroupKey === UNGROUPED_SENTINEL
            ? undefined
            : selectedGroupKey.trim() || undefined;

      const targetSubMod =
        placementMode === 'addSub' && subAction === 'replace'
          ? modules.find((m) => m.id === targetSubModuleId)
          : undefined;

      const resolvedCode =
        placementMode === 'addSub' && subAction === 'replace'
          ? targetSubMod?.code || generatedMod.code
          : customSubCode.trim() || generatedMod.code;

      const resolvedName =
        placementMode === 'addSub' && subAction === 'replace'
          ? targetSubMod?.name || generatedMod.name
          : customSubName.trim() || generatedMod.name;

      setDraftModule({
        ...generatedMod,
        semester: targetSemester,
        groupName: resolvedGroupName,
        code: resolvedCode,
        name: resolvedName,
      });
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (lang === 'en'
            ? 'Failed to generate digital form from file.'
            : 'Gagal menjana borang digital daripada fail.')
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const updateDraftSectionWeight = (sectionKey: CriteriaSection['key'], weightVal: number) => {
    if (!draftModule) return;
    const clamped = Math.max(0, Math.min(100, Number.isFinite(weightVal) ? weightVal : 0));
    setDraftModule({
      ...draftModule,
      sections: draftModule.sections.map((s) =>
        s.key === sectionKey ? { ...s, originalWeight: clamped } : s
      ),
    });
  };

  const updateDraftSectionTitle = (sectionKey: CriteriaSection['key'], titleVal: string) => {
    if (!draftModule) return;
    setDraftModule({
      ...draftModule,
      sections: draftModule.sections.map((s) =>
        s.key === sectionKey ? { ...s, title: titleVal } : s
      ),
    });
  };

  const handleConfirmApply = () => {
    if (!draftModule) return;
    const finalSem = draftModule.semester || targetSemester;
    if (!finalSem) {
      setErrorMsg(t.autoGen.mandatorySemesterError);
      return;
    }
    const isReplacingSub =
      placementMode === 'addSub' && subAction === 'replace' && Boolean(targetSubModuleId);
    onApplyGeneratedModule(
      {
        ...draftModule,
        semester: finalSem,
        groupName: draftModule.groupName?.trim() || undefined,
      },
      isReplacingSub ? 'replace' : 'new',
      isReplacingSub ? targetSubModuleId : undefined
    );
    resetModalState();
  };

  const draftTotalWeight = draftModule ? getModuleTotalWeight(draftModule.sections) : 0;
  const hasSelectedInput =
    sourceTab === 'local' ? Boolean(selectedFile) : Boolean(selectedDriveFile);
  const currentSemSummary = getSemesterGroupSummary(targetSemester || 1);
  const currentGroupSiblings = targetSemester
    ? getGroupSiblings(targetSemester, selectedGroupKey)
    : [];
  const hasAnySelectableGroup =
    currentSemSummary.namedInSem.length > 0 ||
    currentSemSummary.ungroupedCount > 0 ||
    currentSemSummary.otherSemesterGroups.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-blue-700">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">{t.autoGen.title}</h2>
              <p className="text-xs text-slate-500">{t.autoGen.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isGenerating}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            aria-label={t.autoGen.cancelBtn}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!draftModule ? (
            <>
              {/* MANDATORY Semester Assignment */}
              <div className="rounded-md border border-blue-200 bg-blue-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    {t.autoGen.mandatorySemesterTitle}
                  </span>
                  {!targetSemester && (
                    <span className="text-[11px] font-semibold text-amber-700">
                      {lang === 'en' ? 'Required' : 'Wajib dipilih'}
                    </span>
                  )}
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {SEMESTERS.map((sem) => {
                    const active = targetSemester === sem;
                    return (
                      <button
                        key={sem}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => handleSemesterSelect(sem)}
                        className={`rounded-md border px-3 py-2 text-xs font-bold transition-colors ${
                          active
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50'
                        }`}
                      >
                        SEMESTER {sem}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SYNCED Placement with Pilih Modul Penilaian: + Tambah Sub-Penilaian / Kumpulan Baharu */}
              <div className="rounded-md border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    {t.autoGen.targetModeLabel}
                  </span>
                  <div className="inline-flex rounded-md bg-slate-200/70 p-0.5">
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => handlePlacementTabSwitch('addSub')}
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        placementMode === 'addSub'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Plus className="h-3 w-3" />
                      <span>{t.autoGen.placementAddSubTab}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => handlePlacementTabSwitch('newGroup')}
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        placementMode === 'newGroup'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Layers className="h-3 w-3" />
                      <span>{t.autoGen.placementNewGroupTab}</span>
                    </button>
                  </div>
                </div>

                {placementMode === 'addSub' ? (
                  hasAnySelectableGroup ? (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">
                          {t.autoGen.selectGroupLabel}
                        </label>
                        <select
                          value={selectedGroupKey}
                          disabled={isGenerating}
                          onChange={(e) => handleGroupSelectChange(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                        >
                          {currentSemSummary.namedInSem.map((g) => (
                            <option key={g.name} value={g.name}>
                              {g.name} (
                              {t.home.subAssessmentsCount.replace('{count}', String(g.count))})
                            </option>
                          ))}
                          {currentSemSummary.ungroupedCount > 0 && (
                            <option value={UNGROUPED_SENTINEL}>
                              {t.home.ungroupedTitle} (
                              {t.home.subAssessmentsCount.replace(
                                '{count}',
                                String(currentSemSummary.ungroupedCount)
                              )}
                              )
                            </option>
                          )}
                          {currentSemSummary.otherSemesterGroups.length > 0 && (
                            <optgroup label={t.autoGen.otherSemesterGroupsOptgroup}>
                              {currentSemSummary.otherSemesterGroups.map((g) => (
                                <option key={`other-${g}`} value={g}>
                                  {g}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>

                      {/* Inside Group: Add New Sub vs Update Existing Sub */}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          disabled={isGenerating}
                          onClick={() => setSubAction('new')}
                          className={`rounded-md border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                            subAction === 'new'
                              ? 'border-blue-700 bg-blue-50 text-blue-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {t.autoGen.subActionNew}
                        </button>
                        <button
                          type="button"
                          disabled={isGenerating || currentGroupSiblings.length === 0}
                          onClick={() => {
                            setSubAction('replace');
                            if (!targetSubModuleId && currentGroupSiblings[0]) {
                              setTargetSubModuleId(currentGroupSiblings[0].id);
                            }
                          }}
                          className={`rounded-md border px-3 py-2 text-left text-xs font-semibold transition-colors disabled:opacity-50 ${
                            subAction === 'replace'
                              ? 'border-blue-700 bg-blue-50 text-blue-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {t.autoGen.subActionReplace} ({currentGroupSiblings.length})
                        </button>
                      </div>

                      {subAction === 'new' ? (
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <div className="sm:col-span-1">
                            <label className="block text-[11px] font-medium text-slate-600">
                              {t.autoGen.subCodeLabel}
                            </label>
                            <input
                              type="text"
                              value={customSubCode}
                              disabled={isGenerating}
                              onChange={(e) => setCustomSubCode(e.target.value)}
                              placeholder={t.autoGen.subCodePlaceholder}
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-600">
                              {t.autoGen.subNameLabel}
                            </label>
                            <input
                              type="text"
                              value={customSubName}
                              disabled={isGenerating}
                              onChange={(e) => setCustomSubName(e.target.value)}
                              placeholder={t.autoGen.subNamePlaceholder}
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
                            />
                          </div>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600">
                            {t.autoGen.selectExistingSubLabel}
                          </label>
                          <select
                            value={targetSubModuleId}
                            disabled={isGenerating}
                            onChange={(e) => setTargetSubModuleId(e.target.value)}
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
                          >
                            {currentGroupSiblings.map((sub) => (
                              <option key={sub.id} value={sub.id}>
                                {sub.code} — {sub.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-600">
                      <span>{t.autoGen.noGroupsInSemesterHint}</span>
                      <button
                        type="button"
                        onClick={() => handlePlacementTabSwitch('newGroup')}
                        className="inline-flex items-center gap-1 rounded bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800"
                      >
                        <Layers className="h-3 w-3" />
                        <span>{t.autoGen.switchToNewGroupBtn}</span>
                      </button>
                    </div>
                  )
                ) : (
                  <div className="space-y-2.5">
                    <datalist id="pkk-autogen-step1-groups">
                      {existingGroups.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        {t.autoGen.newGroupNameLabel}
                      </label>
                      <input
                        type="text"
                        list="pkk-autogen-step1-groups"
                        value={newGroupInput}
                        disabled={isGenerating}
                        onChange={(e) => {
                          setNewGroupInput(e.target.value);
                          setErrorMsg(null);
                        }}
                        placeholder={t.autoGen.newGroupNamePlaceholder}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div className="sm:col-span-1">
                        <label className="block text-[11px] font-medium text-slate-600">
                          {t.autoGen.subCodeLabel}
                        </label>
                        <input
                          type="text"
                          value={customSubCode}
                          disabled={isGenerating}
                          onChange={(e) => setCustomSubCode(e.target.value)}
                          placeholder={t.autoGen.subCodePlaceholder}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600">
                          {t.autoGen.subNameLabel}
                        </label>
                        <input
                          type="text"
                          value={customSubName}
                          disabled={isGenerating}
                          onChange={(e) => setCustomSubName(e.target.value)}
                          placeholder={t.autoGen.subNamePlaceholder}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Source Switcher: Local Device vs Google Drive */}
              <div>
                <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => {
                      setSourceTab('local');
                      setErrorMsg(null);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded px-3 py-2 text-xs font-semibold transition-colors ${
                      sourceTab === 'local'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    <span>{t.autoGen.sourceLocalTab}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => {
                      setSourceTab('drive');
                      setErrorMsg(null);
                      if (accessToken && !hasLoadedDrive) {
                        fetchDriveDirectory(currentFolderId, driveSearch, driveViewMode);
                      }
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded px-3 py-2 text-xs font-semibold transition-colors ${
                      sourceTab === 'drive'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>{t.autoGen.sourceDriveTab}</span>
                  </button>
                </div>

                {sourceTab === 'local' ? (
                  /* Local File Dropzone */
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleFilePick(e.dataTransfer.files?.[0]);
                    }}
                    onClick={() => !isGenerating && fileInputRef.current?.click()}
                    className="mt-3 cursor-pointer rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center transition-colors hover:border-blue-600 hover:bg-blue-50/30"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={ACCEPTED_EXTENSIONS}
                      className="hidden"
                      onChange={(e) => handleFilePick(e.target.files?.[0])}
                    />
                    <FileUp className="mx-auto h-8 w-8 text-blue-700" />
                    {selectedFile ? (
                      <div className="mt-3">
                        <div className="inline-flex items-center gap-2 rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900">
                          <FileText className="h-3.5 w-3.5 text-blue-700" />
                          <span>{selectedFile.name}</span>
                          <span className="font-mono font-normal text-slate-500">
                            ({(selectedFile.size / 1024).toFixed(1)} KB)
                          </span>
                        </div>
                        <p className="mt-2 text-[11px] text-slate-500">
                          {t.autoGen.clickToChangeFile}
                        </p>
                      </div>
                    ) : (
                      <div className="mt-3">
                        <p className="text-sm font-semibold text-slate-900">
                          {t.autoGen.dropzoneTitle}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">{t.autoGen.dropzoneSubtitle}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Google Drive Browser */
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
                    {!accessToken ? (
                      <div className="py-5 text-center">
                        <FolderOpen className="mx-auto h-8 w-8 text-blue-700" />
                        <h3 className="mt-2 text-sm font-semibold text-slate-900">
                          {t.autoGen.driveNotConnectedTitle}
                        </h3>
                        <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                          {t.autoGen.driveNotConnectedDesc}
                        </p>
                        <button
                          type="button"
                          onClick={onGoogleLogin}
                          disabled={isLoggingIn}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>
                            {isLoggingIn ? t.auth.connecting : t.autoGen.driveConnectBtn}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              value={driveSearch}
                              onChange={(e) => setDriveSearch(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  fetchDriveDirectory(currentFolderId, driveSearch, driveViewMode);
                                }
                              }}
                              placeholder={t.autoGen.driveSearchPlaceholder}
                              className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              fetchDriveDirectory(currentFolderId, driveSearch, driveViewMode)
                            }
                            disabled={isLoadingDriveFiles}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${isLoadingDriveFiles ? 'animate-spin' : ''}`}
                            />
                            <span>{t.autoGen.driveSearchBtn}</span>
                          </button>
                        </div>

                        {/* Folder Breadcrumbs & View Mode Switcher */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                            {driveViewMode === 'browse' ? (
                              <>
                                {driveBreadcrumbs.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleBreadcrumbJump(driveBreadcrumbs.length - 2)
                                    }
                                    className="mr-1 inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                    title={t.autoGen.driveBackBtn}
                                  >
                                    <ArrowLeft className="h-3 w-3" />
                                    <span>{t.autoGen.driveBackBtn}</span>
                                  </button>
                                )}
                                {driveBreadcrumbs.map((crumb, idx) => {
                                  const isLast = idx === driveBreadcrumbs.length - 1;
                                  return (
                                    <React.Fragment key={crumb.id}>
                                      {idx > 0 && (
                                        <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleBreadcrumbJump(idx)}
                                        className={`max-w-[160px] truncate rounded px-1.5 py-0.5 text-[11px] transition-colors ${
                                          isLast
                                            ? 'font-bold text-blue-800 bg-blue-50'
                                            : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                                        }`}
                                      >
                                        {idx === 0 ? t.autoGen.driveRootLabel : crumb.name}
                                      </button>
                                    </React.Fragment>
                                  );
                                })}
                              </>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-blue-800 text-[11px]">
                                <FolderOpen className="h-3.5 w-3.5" />
                                <span>{t.autoGen.driveAllFoldersBtn}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 rounded bg-slate-100 p-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setDriveViewMode('browse');
                                fetchDriveDirectory(currentFolderId, driveSearch, 'browse');
                              }}
                              className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                driveViewMode === 'browse'
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {t.autoGen.driveBrowseMyDriveBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDriveViewMode('allFolders');
                                fetchDriveDirectory(currentFolderId, driveSearch, 'allFolders');
                              }}
                              className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                driveViewMode === 'allFolders'
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {t.autoGen.driveAllFoldersBtn}
                            </button>
                          </div>
                        </div>

                        {selectedDriveFile && (
                          <div className="flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-700" />
                              <span className="font-semibold text-slate-900 truncate">
                                {selectedDriveFile.name}
                              </span>
                            </div>
                            <span className="text-[11px] font-medium text-blue-800 shrink-0">
                              {t.autoGen.driveSelectedBadge}
                            </span>
                          </div>
                        )}

                        {isLoadingDriveFiles ? (
                          <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                            <span>{t.autoGen.driveLoading}</span>
                          </div>
                        ) : driveFolders.length === 0 && driveFiles.length === 0 ? (
                          <p className="py-6 text-center text-xs text-slate-500">
                            {t.autoGen.driveEmpty}
                          </p>
                        ) : (
                          <div className="max-h-56 overflow-y-auto rounded-md border border-slate-200 bg-white divide-y divide-slate-100">
                            {driveFolders.map((folder) => (
                              <button
                                key={`folder-${folder.id}`}
                                type="button"
                                onClick={() => handleOpenDriveFolder(folder)}
                                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors hover:bg-amber-50/70"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Folder className="h-4 w-4 shrink-0 text-amber-500 fill-amber-100" />
                                  <span className="truncate font-semibold text-slate-800">
                                    {folder.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                                    {t.autoGen.driveFolderBadge}
                                  </span>
                                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                                </div>
                              </button>
                            ))}

                            {driveFiles.map((item) => {
                              const active = selectedDriveFile?.id === item.id;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => handleSelectDriveFile(item)}
                                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors ${
                                    active ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <FileText
                                      className={`h-3.5 w-3.5 shrink-0 ${
                                        active ? 'text-blue-700' : 'text-slate-400'
                                      }`}
                                    />
                                    <span className="truncate font-medium">{item.name}</span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                      {getMimeBadge(item.mimeType)}
                                    </span>
                                    {item.modifiedTime && (
                                      <span className="hidden sm:inline font-mono text-[11px] text-slate-400">
                                        {formatDateDDMMYYYY(item.modifiedTime)}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Optional Hint */}
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.autoGen.hintLabel}
                </label>
                <textarea
                  rows={2}
                  value={instructionHint}
                  onChange={(e) => setInstructionHint(e.target.value)}
                  disabled={isGenerating}
                  placeholder={t.autoGen.hintPlaceholder}
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
              </div>
            </>
          ) : (
            /* Step 2: Review & Adjust Generated Module + Confirm Semester */
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    {t.autoGen.successBanner.replace(
                      '{sem}',
                      String(draftModule.semester || targetSemester || 1)
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDraftModule(null)}
                  className="font-semibold text-emerald-900 underline shrink-0"
                >
                  {t.autoGen.reuploadBtn}
                </button>
              </div>

              {/* Group, Semester Assignment + Module Code & Name */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="sm:col-span-4">
                  <datalist id="pkk-autogen-group-list">
                    {existingGroups.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                  <label className="block text-xs font-medium text-slate-700">
                    {t.home.groupLabel}
                  </label>
                  <input
                    type="text"
                    list="pkk-autogen-group-list"
                    value={draftModule.groupName || ''}
                    onChange={(e) =>
                      setDraftModule({ ...draftModule, groupName: e.target.value })
                    }
                    placeholder={t.home.groupPlaceholder}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {t.home.semesterLabel} *
                  </label>
                  <select
                    value={draftModule.semester}
                    onChange={(e) =>
                      setDraftModule({
                        ...draftModule,
                        semester: Number(e.target.value) as SemesterNumber,
                      })
                    }
                    className="mt-1 w-full rounded-md border border-blue-300 bg-blue-50/40 px-2.5 py-1.5 text-xs font-bold text-blue-800"
                  >
                    {SEMESTERS.map((sem) => (
                      <option key={sem} value={sem}>
                        SEMESTER {sem}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {lang === 'en' ? 'Module Code' : 'Kod Modul'}
                  </label>
                  <input
                    type="text"
                    value={draftModule.code}
                    onChange={(e) => setDraftModule({ ...draftModule, code: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {lang === 'en' ? 'Module Name' : 'Nama Modul'}
                  </label>
                  <input
                    type="text"
                    value={draftModule.name}
                    onChange={(e) => setDraftModule({ ...draftModule, name: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-700">
                    {lang === 'en' ? 'Description' : 'Keterangan'}
                  </label>
                  <input
                    type="text"
                    value={draftModule.description}
                    onChange={(e) =>
                      setDraftModule({ ...draftModule, description: e.target.value })
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700"
                  />
                </div>
              </div>

              {/* Editable Section Weights + Extracted Sub-Modules */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900">
                    {lang === 'en'
                      ? 'Generated Section Weights & Sub-Modules'
                      : 'Pemberat Bahagian & Sub-Modul Dijana'}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-xs font-bold ${
                        Math.abs(draftTotalWeight - 100) < 0.01
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {lang === 'en' ? 'Total' : 'Jumlah'}: {formatMark(draftTotalWeight)}%
                    </span>
                    {Math.abs(draftTotalWeight - 100) >= 0.01 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraftModule({
                            ...draftModule,
                            sections: rebalanceSectionsTo100(draftModule.sections),
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                      >
                        <Scale className="h-3 w-3" />
                        <span>{t.home.rebalanceBtn}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  {draftModule.sections.map((sec) => (
                    <div
                      key={sec.key}
                      className="rounded-md border border-slate-200 bg-slate-50/60 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-1 items-center gap-2 min-w-[200px]">
                          <span className="font-mono text-xs font-bold text-slate-500">
                            {sec.bhgnNumber}.
                          </span>
                          <input
                            type="text"
                            value={sec.title}
                            onChange={(e) => updateDraftSectionTitle(sec.key, e.target.value)}
                            className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900"
                          />
                        </div>
                        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                          <span>{t.form.sectionWeightInput}</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.5}
                            value={sec.originalWeight}
                            onChange={(e) =>
                              updateDraftSectionWeight(sec.key, Number(e.target.value))
                            }
                            className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs font-bold text-blue-700"
                          />
                        </label>
                      </div>

                      <ul className="mt-2.5 space-y-1 text-xs text-slate-600">
                        {sec.subModules.map((sub) => (
                          <li key={sub.id} className="flex items-baseline justify-between gap-2">
                            <span className="truncate">
                              <span className="mr-1.5 font-mono text-slate-400">{sub.code}</span>
                              {sub.title}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 shrink-0">
                              {t.home.ratioLabel.toLowerCase()} {sub.relativeWeight}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={handleClose}
            disabled={isGenerating}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {t.autoGen.cancelBtn}
          </button>

          {!draftModule ? (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || !hasSelectedInput || !targetSemester}
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t.autoGen.generatingBtn}</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t.autoGen.generateBtn}</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConfirmApply}
              className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{t.autoGen.confirmApplyBtn}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
