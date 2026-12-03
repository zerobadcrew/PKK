import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Printer,
  FileDown,
  LogOut,
  CheckCircle2,
  AlertCircle,
  X,
  ArrowLeft,
  ExternalLink,
  Languages,
} from 'lucide-react';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  AssessmentFormState,
  AssessmentModule,
  BatchConfig,
  CriteriaKey,
  CriteriaSection,
  InstructorSettings,
  LanguageCode,
  ProgramConfig,
  SavedAssessmentSummary,
  SemesterNumber,
  StudentRosterItem,
} from './types/assessment';
import {
  calculateAssessmentScores,
  cloneSections,
  createBlankModule,
  createNewAssessment,
  DEFAULT_END_TIME,
  DEFAULT_INSTRUCTOR_SETTINGS,
  DEFAULT_MODULES,
  DEFAULT_SECTIONS,
  DEFAULT_START_TIME,
  doesRecordMatchStudentAndModule,
  filterRecordsForModuleScope,
  resolveUlasanMode,
} from './data/defaultTemplate';
import { formatDateDDMMYYYY } from './utils/dateFormat';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/authService';
import {
  appendAssessment,
  appendStudents,
  CloudAppConfig,
  createDatabaseSpreadsheet,
  deleteAssessmentRow,
  deleteDriveFile,
  deleteStudentRow,
  deleteStudentRows,
  DriveFolderInfo,
  exportSummaryToGoogleSheet,
  findExistingDatabaseSheet,
  getDriveUserProfile,
  getSpreadsheetMetadata,
  listAssessments,
  listDriveFolders,
  listPdfFilesInFolder,
  listStudents,
  loadCloudAppConfig,
  resolveTargetPdfDriveFolder,
  saveCloudAppConfig,
  SpreadsheetMetadata,
  updateAssessmentRow,
  UploadedDriveFileInfo,
  uploadPdfToDrive,
} from './services/googleSheetsService';
import {
  deleteSharedModule,
  sanitizeModuleId,
  seedMissingSharedModules,
  subscribeToSharedModules,
  upsertSharedModule,
} from './services/sharedModulesService';
import {
  buildAssessmentPDFBlob,
  buildSummaryListPDFBlob,
  exportAssessmentToPDF,
  exportSummaryListToPDF,
} from './utils/pdfExport';
import { exportSummaryListToXlsx } from './utils/datasheetExport';
import { getTranslations } from './i18n/translations';
import { TeacherHomeView } from './components/TeacherHomeView';
import { AssessmentFormView } from './components/AssessmentFormView';
import { PrintFormSheet } from './components/PrintFormSheet';
import { DashboardView } from './components/DashboardView';
import { DatabaseView } from './components/DatabaseView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ImportStudentsModal, ParsedStudent } from './components/ImportStudentsModal';
import {
  AutoGenerateModuleModal,
  AutoGenPlacementPreset,
} from './components/AutoGenerateModuleModal';
import { SaveNextStudentModal, SaveSuccessPopupState } from './components/SaveNextStudentModal';
import { CreateProgramModal, CreateProgramPayload } from './components/CreateProgramModal';
import { CreateBatchModal, CreateBatchPayload } from './components/CreateBatchModal';

type ActiveTab = 'home' | 'form' | 'preview' | 'dashboard' | 'database';

interface ToastState {
  type: 'success' | 'error';
  message: string;
  linkUrl?: string;
  linkLabel?: string;
}

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  variant: 'primary' | 'danger';
  action: () => Promise<void> | void;
}

const STORAGE_SHEET_ID_KEY = 'pkk_last_spreadsheet_id';
const STORAGE_INSTRUCTOR_KEY = 'pkk_instructor_settings';
const STORAGE_MODULES_KEY = 'pkk_modules';
const STORAGE_ACTIVE_MODULE_KEY = 'pkk_active_module_id';
const STORAGE_LOCAL_STUDENTS_KEY = 'pkk_local_students';
const STORAGE_LOCAL_RECORDS_KEY = 'pkk_local_records';
const STORAGE_LANGUAGE_KEY = 'pkk_language';
const STORAGE_CONFIG_UPDATED_AT_KEY = 'pkk_config_updated_at';

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeSemester(val: unknown): SemesterNumber {
  const num = Number(val);
  if (num === 2 || num === 3 || num === 4) return num;
  return 1;
}

function normalizeUniqueStringList(list: unknown, requiredItem: string): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const addItem = (val: unknown) => {
    const trimmed = typeof val === 'string' ? val.trim() : '';
    if (!trimmed) return;
    const key = trimmed.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  };
  if (Array.isArray(list)) {
    list.forEach(addItem);
  }
  addItem(requiredItem);
  return result;
}

function normalizeInstructorPayload(saved: Partial<InstructorSettings>): InstructorSettings {
  const program = (saved.program || '').trim() || DEFAULT_INSTRUCTOR_SETTINGS.program;
  const batchName = (saved.batchName || '').trim() || DEFAULT_INSTRUCTOR_SETTINGS.batchName;
  const tarikhPenilaian =
    (saved.tarikhPenilaian || '').trim() || new Date().toISOString().split('T')[0];
  const programsList = normalizeUniqueStringList(saved.programsList, program);
  const batchesList = normalizeUniqueStringList(saved.batchesList, batchName);
  const savedProgConfigs = Array.isArray(saved.programConfigs) ? saved.programConfigs : [];
  const savedBatchConfigs = Array.isArray(saved.batchConfigs) ? saved.batchConfigs : [];

  const programConfigs: ProgramConfig[] = programsList.map((name) => {
    const existing = savedProgConfigs.find(
      (c) => c.name.trim().toUpperCase() === name.trim().toUpperCase()
    );
    return existing || { name, driveFolderName: 'My Drive', driveFolderPath: 'My Drive', folderPlacement: 'create_inside' };
  });
  const batchConfigs: BatchConfig[] = batchesList.map((name) => {
    const existing = savedBatchConfigs.find(
      (c) => c.name.trim().toUpperCase() === name.trim().toUpperCase()
    );
    return existing || { name, programName: program, folderPlacement: 'create_inside' };
  });

  return {
    ...DEFAULT_INSTRUCTOR_SETTINGS,
    ...saved,
    program,
    programsList,
    programConfigs,
    batchName,
    batchesList,
    batchConfigs,
    tarikhPenilaian,
    pdfFolderMode: saved.pdfFolderMode === 'manual' ? 'manual' : 'auto',
    manualDriveFolderId: saved.manualDriveFolderId || '',
    manualDriveFolderName: saved.manualDriveFolderName || '',
  };
}

function loadNormalizedInstructor(): InstructorSettings {
  const saved = loadFromStorage<Partial<InstructorSettings>>(STORAGE_INSTRUCTOR_KEY, {});
  return normalizeInstructorPayload(saved);
}

function getConfiguredDriveFolderArgs(inst: InstructorSettings) {
  const progCfg = (inst.programConfigs || []).find(
    (p) => p.name.trim().toUpperCase() === inst.program.trim().toUpperCase()
  );
  const batchCfg = (inst.batchConfigs || []).find(
    (b) => b.name.trim().toUpperCase() === inst.batchName.trim().toUpperCase()
  );
  return {
    programFolderId: progCfg?.driveFolderId || undefined,
    programFolderPlacement: progCfg?.folderPlacement || 'create_inside',
    batchFolderId: batchCfg?.driveFolderId || undefined,
    batchFolderPlacement: batchCfg?.folderPlacement || 'create_inside',
  };
}

function normalizeModulesPayload(saved: unknown): AssessmentModule[] {
  const list = Array.isArray(saved) && saved.length > 0 ? (saved as AssessmentModule[]) : DEFAULT_MODULES;
  return list.map((m) => {
    const hasOldTitle = /PENILAIAN\s+PRESTASI/i.test(m.name || '');
    const nextName = hasOldTitle
      ? m.name.replace(/PENILAIAN\s+PRESTASI/gi, 'UJIAN AMALI')
      : m.name;
    const nextCode =
      hasOldTitle && /^PP\s+\d+$/i.test((m.code || '').trim())
        ? m.code.trim().replace(/^PP\s+/i, 'UA ')
        : m.code;
    return {
      ...m,
      code: nextCode,
      name: nextName,
      semester: normalizeSemester(m.semester),
    };
  });
}

function loadNormalizedModules(): AssessmentModule[] {
  const saved = loadFromStorage<AssessmentModule[]>(STORAGE_MODULES_KEY, DEFAULT_MODULES);
  return normalizeModulesPayload(saved);
}

function mergeCloudAndLocalConfig(
  cloud: CloudAppConfig,
  local: {
    instructor: InstructorSettings;
    modules: AssessmentModule[];
    activeModuleId: string;
    language: LanguageCode;
    localUpdatedAt: string | null;
  }
): {
  instructor: InstructorSettings;
  modules: AssessmentModule[];
  activeModuleId: string;
  language: LanguageCode;
  updatedAt: string;
  needsPushBack: boolean;
} {
  const cloudInstructor = normalizeInstructorPayload(cloud.instructor);
  const cloudModules = normalizeModulesPayload(cloud.modules);
  const cloudActiveId =
    cloudModules.find((m) => m.id === cloud.activeModuleId)?.id || cloudModules[0].id;
  const cloudTime = Date.parse(cloud.updatedAt || '') || 0;
  const localTime = local.localUpdatedAt ? Date.parse(local.localUpdatedAt) || 0 : 0;

  // Fresh device / cleared cache or cloud is equally fresh / newer -> restore cloud 100%
  if (!local.localUpdatedAt || cloudTime >= localTime) {
    return {
      instructor: cloudInstructor,
      modules: cloudModules,
      activeModuleId: cloudActiveId,
      language: cloud.language === 'en' ? 'en' : local.language,
      updatedAt: cloud.updatedAt || new Date().toISOString(),
      needsPushBack: false,
    };
  }

  // Local device has newer offline edits -> merge non-destructively (keeping newer updatedAt per module) and push merged config to cloud
  const localModules = normalizeModulesPayload(local.modules);
  const cloudModMap = new Map<string, AssessmentModule>(
    cloudModules.map((cm) => [cm.id, cm])
  );
  const mergedModules: AssessmentModule[] = localModules.map((lm) => {
    const cm = cloudModMap.get(lm.id);
    if (!cm) return lm;
    const cmTime = Date.parse(cm.updatedAt || '') || 0;
    const lmTime = Date.parse(lm.updatedAt || '') || 0;
    return cmTime > lmTime ? cm : lm;
  });
  const localModIds = new Set(localModules.map((m) => m.id));
  cloudModules.forEach((cm) => {
    if (!localModIds.has(cm.id)) {
      mergedModules.push(cm);
    }
  });

  const mergedProgramsList = normalizeUniqueStringList(
    [...(local.instructor.programsList || []), ...(cloudInstructor.programsList || [])],
    local.instructor.program || cloudInstructor.program
  );
  const mergedBatchesList = normalizeUniqueStringList(
    [...(local.instructor.batchesList || []), ...(cloudInstructor.batchesList || [])],
    local.instructor.batchName || cloudInstructor.batchName
  );
  const mergedProgramConfigs: ProgramConfig[] = mergedProgramsList.map((name) => {
    const key = name.trim().toUpperCase();
    return (
      (local.instructor.programConfigs || []).find((p) => p.name.trim().toUpperCase() === key) ||
      (cloudInstructor.programConfigs || []).find((p) => p.name.trim().toUpperCase() === key) || {
        name,
        driveFolderName: 'My Drive',
        driveFolderPath: 'My Drive',
        folderPlacement: 'create_inside',
      }
    );
  });
  const mergedBatchConfigs: BatchConfig[] = mergedBatchesList.map((name) => {
    const key = name.trim().toUpperCase();
    return (
      (local.instructor.batchConfigs || []).find((b) => b.name.trim().toUpperCase() === key) ||
      (cloudInstructor.batchConfigs || []).find((b) => b.name.trim().toUpperCase() === key) || {
        name,
        programName: local.instructor.program || cloudInstructor.program,
        folderPlacement: 'create_inside',
      }
    );
  });

  const mergedInstructor = normalizeInstructorPayload({
    ...cloudInstructor,
    ...local.instructor,
    programsList: mergedProgramsList,
    programConfigs: mergedProgramConfigs,
    batchesList: mergedBatchesList,
    batchConfigs: mergedBatchConfigs,
    tandatangan: local.instructor.tandatangan || cloudInstructor.tandatangan,
  });

  const mergedActiveId =
    mergedModules.find((m) => m.id === local.activeModuleId)?.id ||
    mergedModules.find((m) => m.id === cloudActiveId)?.id ||
    mergedModules[0].id;

  return {
    instructor: mergedInstructor,
    modules: mergedModules,
    activeModuleId: mergedActiveId,
    language: local.language,
    updatedAt: new Date().toISOString(),
    needsPushBack: true,
  };
}

function stripSectionScores(sections: CriteriaSection[]): CriteriaSection[] {
  return cloneSections(sections).map((sec) => ({
    ...sec,
    subModules: sec.subModules.map((sub) => ({ ...sub, selectedScore: null })),
  }));
}

function getSectionStructureSignature(sections: CriteriaSection[]): string {
  return JSON.stringify(
    sections.map((sec) => ({
      key: sec.key,
      title: sec.title,
      originalWeight: sec.originalWeight,
      subModules: sec.subModules.map((sub) => ({
        id: sub.id,
        code: sub.code,
        title: sub.title,
        relativeWeight: sub.relativeWeight,
        levels: sub.levels,
      })),
    }))
  );
}

function buildLocalSummaryFromForm(
  formState: AssessmentFormState,
  existingRowNumber = 0
): SavedAssessmentSummary {
  const calc = calculateAssessmentScores(formState);
  const byKey = (key: string) =>
    calc.sections.find((s) => s.key === key)?.earnedMark ?? 0;

  return {
    id: formState.id,
    sheetRowNumber: existingRowNumber,
    tarikhSimpan: new Date().toISOString(),
    penggunaEmail: formState.createdByEmail || 'tempatan',
    namaCalon: formState.candidate.namaCalon,
    noKp: formState.candidate.noKp,
    tarikhPenilaian: formatDateDDMMYYYY(formState.candidate.tarikh) || '-',
    masaMula: formState.candidate.masaMula,
    masaTamat: formState.candidate.masaTamat,
    markahProsesKerja: byKey('proses_kerja'),
    markahHasilKerja: byKey('hasil_kerja'),
    markahSikap: byKey('sikap'),
    markahLisan: byKey('lisan'),
    jumlahMarkah: calc.totalMark,
    keputusan: calc.finalDecision,
    pegawaiPenilai: formState.evaluator.namaPegawai,
    ulasan: formState.evaluator.ulasan?.trim() || '-',
    moduleCode: formState.moduleCode,
    moduleName: formState.moduleName,
    moduleSemester: formState.moduleSemester,
    programName: formState.programName,
    batchName: formState.batchName,
    formState: {
      ...formState,
      sections: cloneSections(formState.sections),
    },
  };
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [language, setLanguage] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem(STORAGE_LANGUAGE_KEY);
    return saved === 'en' ? 'en' : 'ms';
  });
  const t = useMemo(() => getTranslations(language), [language]);

  const handleLanguageChange = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    try {
      localStorage.setItem(STORAGE_LANGUAGE_KEY, nextLang);
    } catch {
      // Ignore storage error
    }
  };

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');

  const [instructor, setInstructor] = useState<InstructorSettings>(loadNormalizedInstructor);
  const [modules, setModules] = useState<AssessmentModule[]>(loadNormalizedModules);
  const [activeModuleId, setActiveModuleId] = useState<string>(() => {
    const savedId = localStorage.getItem(STORAGE_ACTIVE_MODULE_KEY);
    return savedId || DEFAULT_MODULES[0].id;
  });

  const activeModule = useMemo(
    () => modules.find((m) => m.id === activeModuleId) || modules[0],
    [modules, activeModuleId]
  );

  const [selectedSemesterTab, setSelectedSemesterTab] = useState<SemesterNumber>(() =>
    normalizeSemester(activeModule?.semester)
  );

  const [form, setForm] = useState<AssessmentFormState>(() => {
    const initInstructor = loadNormalizedInstructor();
    const modList = loadNormalizedModules();
    const savedId = localStorage.getItem(STORAGE_ACTIVE_MODULE_KEY);
    const initMod = modList.find((m) => m.id === savedId) || modList[0];

    return createNewAssessment(
      initInstructor.namaPengajar,
      '',
      '',
      initMod.sections,
      {
        id: initMod.id,
        groupName: initMod.groupName,
        code: initMod.code,
        name: initMod.name,
        semester: initMod.semester,
      },
      initInstructor.passingThreshold,
      initInstructor.tandatangan,
      initInstructor.batchName,
      initInstructor.program,
      initInstructor.tarikhPenilaian
    );
  });
  const [printOverrideForm, setPrintOverrideForm] = useState<AssessmentFormState | null>(null);

  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMetadata | null>(null);
  const [driveFolder, setDriveFolder] = useState<DriveFolderInfo | null>(null);
  const [driveFiles, setDriveFiles] = useState<UploadedDriveFileInfo[]>([]);
  const [driveFoldersList, setDriveFoldersList] = useState<DriveFolderInfo[]>([]);
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);

  const [records, setRecords] = useState<SavedAssessmentSummary[]>(() =>
    loadFromStorage<SavedAssessmentSummary[]>(STORAGE_LOCAL_RECORDS_KEY, [])
  );
  const [students, setStudents] = useState<StudentRosterItem[]>(() =>
    loadFromStorage<StudentRosterItem[]>(STORAGE_LOCAL_STUDENTS_KEY, [])
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [isExportingSheet, setIsExportingSheet] = useState(false);
  const [isImportingStudents, setIsImportingStudents] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showCreateProgramModal, setShowCreateProgramModal] = useState(false);
  const [editingProgramConfig, setEditingProgramConfig] = useState<ProgramConfig | null>(null);
  const [showCreateBatchModal, setShowCreateBatchModal] = useState(false);
  const [editingBatchConfig, setEditingBatchConfig] = useState<BatchConfig | null>(null);
  const [showAutoGenModal, setShowAutoGenModal] = useState(false);
  const [autoGenPreset, setAutoGenPreset] = useState<AutoGenPlacementPreset | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);
  const [studentFilterMode, setStudentFilterMode] = useState<'all' | 'unevaluated'>('all');
  const [focusStudentListSignal, setFocusStudentListSignal] = useState(0);
  const [saveSuccessPopup, setSaveSuccessPopup] = useState<SaveSuccessPopupState | null>(null);

  const cloudConfigFileIdRef = useRef<string | null>(null);
  const cloudConfigHydratedRef = useRef<boolean>(false);
  const sharedModuleIdsRef = useRef<Set<string>>(new Set());
  const sharedModulesRef = useRef<AssessmentModule[]>([]);
  const sharedHydratedRef = useRef<boolean>(false);
  const seededSharedOnSessionRef = useRef<boolean>(false);
  const suppressNextCloudPushRef = useRef<boolean>(false);
  const isFirstConfigEffectRef = useRef<boolean>(true);
  const pendingCloudSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSharedSectionSyncRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestConfigRef = useRef({
    instructor,
    modules,
    activeModuleId,
    language,
  });
  latestConfigRef.current = {
    instructor,
    modules,
    activeModuleId,
    language,
  };

  const showToast = useCallback(
    (type: 'success' | 'error', message: string, linkUrl?: string, linkLabel?: string) => {
      setToast({ type, message, linkUrl, linkLabel });
    },
    []
  );

  const flushCloudConfigSave = useCallback(async (tokenOverride?: string) => {
    if (pendingCloudSaveTimerRef.current) {
      clearTimeout(pendingCloudSaveTimerRef.current);
      pendingCloudSaveTimerRef.current = null;
    }
    const token = tokenOverride || getAccessToken();
    if (!token || !cloudConfigHydratedRef.current) return;

    const nowIso = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_CONFIG_UPDATED_AT_KEY, nowIso);
    } catch {
      // Ignore storage error
    }

    const snap = latestConfigRef.current;
    try {
      const savedId = await saveCloudAppConfig(
        token,
        {
          version: 1,
          updatedAt: nowIso,
          instructor: snap.instructor,
          modules: snap.modules,
          activeModuleId: snap.activeModuleId,
          language: snap.language,
        },
        cloudConfigFileIdRef.current
      );
      cloudConfigFileIdRef.current = savedId;
    } catch (err: any) {
      if (err?.code === 401) {
        clearAccessToken();
        setAccessToken(null);
      }
      console.warn('Auto cloud config sync failed:', err?.message || err);
    }
  }, []);

  // Automatically sync Semester 1-4 modules, programs, batches & instructor settings to Google Drive
  // IMPORTANT: Do NOT depend on accessToken here — logging in must NOT stamp localUpdatedAt before cloud config hydrates!
  useEffect(() => {
    if (isFirstConfigEffectRef.current) {
      isFirstConfigEffectRef.current = false;
      return;
    }
    if (suppressNextCloudPushRef.current) {
      suppressNextCloudPushRef.current = false;
      return;
    }

    const nowIso = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_CONFIG_UPDATED_AT_KEY, nowIso);
    } catch {
      // Ignore storage error
    }

    const activeToken = getAccessToken();
    if (!activeToken || !cloudConfigHydratedRef.current) {
      return;
    }

    if (pendingCloudSaveTimerRef.current) {
      clearTimeout(pendingCloudSaveTimerRef.current);
    }
    pendingCloudSaveTimerRef.current = setTimeout(() => {
      pendingCloudSaveTimerRef.current = null;
      flushCloudConfigSave(activeToken);
    }, 600);

    return () => {
      if (pendingCloudSaveTimerRef.current) {
        clearTimeout(pendingCloudSaveTimerRef.current);
        pendingCloudSaveTimerRef.current = null;
      }
    };
  }, [instructor, modules, activeModuleId, language, flushCloudConfigSave]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Listen to Firebase Auth state (non-blocking optional cloud sync)
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
      },
      (maybeUser) => {
        setUser(maybeUser);
        setAccessToken(null);
        const profileName = (maybeUser?.displayName || '').trim().toUpperCase();
        if (profileName) {
          setInstructor((prev) => {
            const currentName = (prev.namaPengajar || '').trim().toUpperCase();
            if (
              !currentName ||
              currentName === DEFAULT_INSTRUCTOR_SETTINGS.namaPengajar.toUpperCase()
            ) {
              const next = { ...prev, namaPengajar: profileName };
              saveToStorage(STORAGE_INSTRUCTOR_KEY, next);
              return next;
            }
            return prev;
          });
          setForm((prevForm) => {
            if (prevForm.sheetRowNumber) return prevForm;
            const currentEval = (prevForm.evaluator.namaPegawai || '').trim().toUpperCase();
            if (
              !currentEval ||
              currentEval === DEFAULT_INSTRUCTOR_SETTINGS.namaPengajar.toUpperCase()
            ) {
              return {
                ...prevForm,
                evaluator: {
                  ...prevForm.evaluator,
                  namaPegawai: profileName,
                },
              };
            }
            return prevForm;
          });
        }
      }
    );
    return () => unsubscribe();
  }, []);

  // Real-time Firestore sync for shared Semester 1–4 assessment module templates across all instructor accounts
  useEffect(() => {
    if (!user?.uid) {
      sharedHydratedRef.current = false;
      seededSharedOnSessionRef.current = false;
      sharedModuleIdsRef.current = new Set();
      sharedModulesRef.current = [];
      return;
    }

    const defaultIds = new Set(DEFAULT_MODULES.map((m) => sanitizeModuleId(m.id)));
    const unsubscribe = subscribeToSharedModules(
      (sharedRecords) => {
        const remoteModules = sharedRecords.map((r) => r.module);
        sharedModulesRef.current = remoteModules;
        const incomingIds = new Set(remoteModules.map((m) => sanitizeModuleId(m.id)));
        const prevSharedIds = sharedModuleIdsRef.current;
        const currentSnap = latestConfigRef.current;

        if (!sharedHydratedRef.current) {
          sharedHydratedRef.current = true;
          sharedModuleIdsRef.current = new Set(incomingIds);

          if (remoteModules.length === 0) {
            // First-ever initialization: publish current modules (defaults + owner's custom modules) to shared Firestore library
            if (!seededSharedOnSessionRef.current && user.emailVerified) {
              seededSharedOnSessionRef.current = true;
              const creatorLabel =
                currentSnap.instructor.namaPengajar || user.displayName || 'Pengajar';
              seedMissingSharedModules(
                currentSnap.modules,
                sharedModuleIdsRef.current,
                creatorLabel
              ).catch((err) => console.warn('Initial shared module seed failed:', err));
            }
            return;
          }

          // Firestore already has shared modules: publish any pre-existing local custom modules that aren't in Firestore yet
          const unsyncedLocalCustom = currentSnap.modules.filter((m) => {
            const safeId = sanitizeModuleId(m.id);
            return !incomingIds.has(safeId) && !defaultIds.has(safeId);
          });

          if (unsyncedLocalCustom.length > 0 && !seededSharedOnSessionRef.current && user.emailVerified) {
            seededSharedOnSessionRef.current = true;
            const creatorLabel =
              currentSnap.instructor.namaPengajar || user.displayName || 'Pengajar';
            seedMissingSharedModules(
              unsyncedLocalCustom,
              sharedModuleIdsRef.current,
              creatorLabel
            ).catch((err) => console.warn('Custom shared module migration failed:', err));
          }

          const mergedList = [...remoteModules, ...unsyncedLocalCustom];
          suppressNextCloudPushRef.current = true;
          setModules(mergedList);
          saveToStorage(STORAGE_MODULES_KEY, mergedList);

          const activeStillExists = mergedList.some((m) => m.id === currentSnap.activeModuleId);
          const nextActive = activeStillExists
            ? mergedList.find((m) => m.id === currentSnap.activeModuleId)!
            : mergedList[0];

          if (nextActive) {
            if (!activeStillExists) {
              setActiveModuleId(nextActive.id);
              try {
                localStorage.setItem(STORAGE_ACTIVE_MODULE_KEY, nextActive.id);
              } catch {
                // Ignore storage error
              }
              setSelectedSemesterTab(normalizeSemester(nextActive.semester));
            }
            setForm((prevForm) => {
              if (prevForm.candidate.namaCalon.trim() || prevForm.sheetRowNumber) {
                return prevForm;
              }
              if (prevForm.moduleId !== nextActive.id) {
                return createNewAssessment(
                  currentSnap.instructor.namaPengajar,
                  user.email || '',
                  user.displayName || '',
                  nextActive.sections,
                  {
                    id: nextActive.id,
                    groupName: nextActive.groupName,
                    code: nextActive.code,
                    name: nextActive.name,
                    semester: nextActive.semester,
                  },
                  currentSnap.instructor.passingThreshold,
                  currentSnap.instructor.tandatangan,
                  currentSnap.instructor.batchName,
                  currentSnap.instructor.program,
                  currentSnap.instructor.tarikhPenilaian
                );
              }
              return prevForm;
            });
          }
          return;
        }

        // Subsequent real-time snapshot updates from Firestore
        const deletedIds = new Set<string>();
        prevSharedIds.forEach((oldId) => {
          if (!incomingIds.has(oldId)) {
            deletedIds.add(oldId);
          }
        });
        sharedModuleIdsRef.current = new Set(incomingIds);

        const remoteById = new Map<string, AssessmentModule>();
        remoteModules.forEach((m) => remoteById.set(sanitizeModuleId(m.id), m));

        const keptLocalOnly = currentSnap.modules.filter((m) => {
          const safeId = sanitizeModuleId(m.id);
          return !remoteById.has(safeId) && !deletedIds.has(safeId) && !defaultIds.has(safeId);
        });
        const nextModules =
          remoteModules.length > 0
            ? [...remoteModules, ...keptLocalOnly]
            : currentSnap.modules.filter((m) => !deletedIds.has(sanitizeModuleId(m.id)));

        if (nextModules.length === 0) return;

        suppressNextCloudPushRef.current = true;
        setModules(nextModules);
        saveToStorage(STORAGE_MODULES_KEY, nextModules);

        const nextActive =
          nextModules.find((m) => m.id === currentSnap.activeModuleId) || nextModules[0];
        if (nextActive && nextActive.id !== currentSnap.activeModuleId) {
          setActiveModuleId(nextActive.id);
          try {
            localStorage.setItem(STORAGE_ACTIVE_MODULE_KEY, nextActive.id);
          } catch {
            // Ignore storage error
          }
          setSelectedSemesterTab(normalizeSemester(nextActive.semester));
        }
      },
      (err) => {
        console.warn('Shared Firestore modules listener warning:', err.message);
      }
    );

    return () => unsubscribe();
  }, [user?.uid, user?.emailVerified, user?.email, user?.displayName]);

  // Cleanup print override after printing
  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintOverrideForm(null);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  const syncDriveFolderData = useCallback(
    async (
      token: string,
      overrideInstructor?: InstructorSettings,
      overrideModule?: AssessmentModule
    ) => {
      setDriveError(null);
      const effectiveInstructor = overrideInstructor || instructor;
      const effectiveModule = overrideModule || activeModule;
      try {
        const folderArgs = getConfiguredDriveFolderArgs(effectiveInstructor);
        const folder = await resolveTargetPdfDriveFolder(token, {
          mode: effectiveInstructor.pdfFolderMode,
          programName: effectiveInstructor.program,
          ...folderArgs,
          batchName: effectiveInstructor.batchName,
          semester: effectiveModule?.semester,
          moduleGroupName: effectiveModule?.groupName,
          moduleCode: effectiveModule?.code,
          moduleName: effectiveModule?.name,
          manualFolderIdOrUrl: effectiveInstructor.manualDriveFolderId,
          manualFolderName: effectiveInstructor.manualDriveFolderName,
        });
        setDriveFolder(folder);

        if (
          effectiveInstructor.pdfFolderMode === 'auto' &&
          folder.discoveredBatches &&
          folder.discoveredBatches.length > 0
        ) {
          setInstructor((prev) => {
            const base = overrideInstructor || prev;
            const existing = base.batchesList || [base.batchName];
            const seen = new Set(existing.map((b) => b.trim().toUpperCase()));
            const additions = folder.discoveredBatches!.filter(
              (b) => b.trim() && !seen.has(b.trim().toUpperCase())
            );
            if (additions.length === 0) return prev;
            const merged = [...existing, ...additions];
            const next = { ...base, batchesList: merged };
            saveToStorage(STORAGE_INSTRUCTOR_KEY, next);
            return next;
          });
        }

        const files = await listPdfFilesInFolder(token, folder.id);
        setDriveFiles(files);
        return folder;
      } catch (err: any) {
        if (err?.code === 401) {
          clearAccessToken();
          setAccessToken(null);
        }
        const msg =
          err?.message ||
          (language === 'en'
            ? 'Failed to access Google Drive PDF folder.'
            : 'Gagal mengakses folder PDF Google Drive.');
        setDriveError(msg);
        return null;
      }
    },
    [instructor, activeModule, language]
  );

  const handleLoadDriveFolders = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      showToast(
        'error',
        language === 'en'
          ? 'Please connect Google account first to browse Drive folders.'
          : 'Sila sambungkan akaun Google terlebih dahulu untuk memaparkan folder Drive.'
      );
      return;
    }
    setIsLoadingFolders(true);
    try {
      const list = await listDriveFolders(token);
      setDriveFoldersList(list);
    } catch (err: any) {
      if (err?.code === 401) {
        clearAccessToken();
        setAccessToken(null);
      }
      showToast(
        'error',
        err?.message ||
          (language === 'en'
            ? 'Failed to load Google Drive folders.'
            : 'Gagal memuatkan senarai folder Google Drive.')
      );
    } finally {
      setIsLoadingFolders(false);
    }
  }, [language, showToast]);

  const handleApplyFolderSettings = useCallback(
    async (overrideInstructor?: InstructorSettings) => {
      const token = getAccessToken();
      if (!token) {
        showToast(
          'error',
          language === 'en'
            ? 'Please connect Google account first.'
            : 'Sila sambungkan akaun Google terlebih dahulu.'
        );
        return;
      }
      const folder = await syncDriveFolderData(token, overrideInstructor, activeModule);
      if (folder) {
        showToast(
          'success',
          language === 'en'
            ? `Active PDF Drive folder set to "${folder.fullPath || folder.name}".`
            : `Folder PDF Drive aktif ditetapkan kepada "${folder.fullPath || folder.name}".`,
          folder.webViewLink,
          t.database.openDriveFolderBtn
        );
      }
    },
    [syncDriveFolderData, activeModule, language, showToast, t.database.openDriveFolderBtn]
  );

  const syncSpreadsheetData = useCallback(
    async (token: string, explicitId?: string, fallbackDisplayName?: string | null) => {
      setIsSyncing(true);
      setSyncError(null);
      try {
        let meta: SpreadsheetMetadata;

        if (explicitId) {
          meta = await getSpreadsheetMetadata(token, explicitId);
        } else {
          let targetId = localStorage.getItem(STORAGE_SHEET_ID_KEY) || null;
          if (!targetId) {
            try {
              targetId = await findExistingDatabaseSheet(token);
            } catch {
              targetId = null;
            }
          }

          if (targetId) {
            try {
              meta = await getSpreadsheetMetadata(token, targetId);
            } catch {
              let foundId: string | null = null;
              try {
                foundId = await findExistingDatabaseSheet(token);
              } catch {
                foundId = null;
              }
              meta = foundId
                ? await getSpreadsheetMetadata(token, foundId)
                : await createDatabaseSpreadsheet(token);
            }
          } else {
            meta = await createDatabaseSpreadsheet(token);
          }
        }

        localStorage.setItem(STORAGE_SHEET_ID_KEY, meta.spreadsheetId);
        setSheetMeta(meta);

        // 1. Load all Semester 1-4 records, students, cloud config, and Google Drive user profile
        let cloudLoadFailed = false;
        const [initialRecords, initialStudents, loadedCloudCfg, driveProfile] = await Promise.all([
          listAssessments(token, meta),
          listStudents(token, meta),
          loadCloudAppConfig(token).catch((cfgErr) => {
            cloudLoadFailed = true;
            console.warn('Could not load cloud config from Google Drive:', cfgErr);
            return null;
          }),
          getDriveUserProfile(token).catch(() => null),
        ]);
        const googleProfileName = (
          driveProfile?.displayName ||
          fallbackDisplayName ||
          ''
        )
          .trim()
          .toUpperCase();

        let finalRecords = initialRecords;
        let finalStudents = initialStudents;

        // 2. Push any unsynced offline records/students (sheetRowNumber === 0) up to Google Sheets
        const localOfflineRecords = loadFromStorage<SavedAssessmentSummary[]>(
          STORAGE_LOCAL_RECORDS_KEY,
          []
        ).filter((r) => !r.sheetRowNumber && r.formState);
        const existingCloudRecordIds = new Set(initialRecords.map((r) => r.id));
        const recordsToPush = localOfflineRecords.filter(
          (r) => !existingCloudRecordIds.has(r.id)
        );

        const localOfflineStudents = loadFromStorage<StudentRosterItem[]>(
          STORAGE_LOCAL_STUDENTS_KEY,
          []
        ).filter((s) => !s.sheetRowNumber);
        const studentKey = (s: { nama: string; noKp: string; batchName?: string }) =>
          `${s.nama.trim().toUpperCase()}|${s.noKp.trim().toUpperCase()}|${(s.batchName || '').trim().toUpperCase()}`;
        const existingCloudStudentKeys = new Set(initialStudents.map((s) => studentKey(s)));
        const studentsToPush = localOfflineStudents.filter(
          (s) => !existingCloudStudentKeys.has(studentKey(s))
        );

        let pushedOfflineData = false;
        if (recordsToPush.length > 0) {
          for (const rec of recordsToPush) {
            if (rec.formState) {
              await appendAssessment(token, meta, rec.formState).catch(() => {});
            }
          }
          pushedOfflineData = true;
        }
        if (studentsToPush.length > 0) {
          const fallbackBatch = latestConfigRef.current.instructor.batchName;
          await appendStudents(
            token,
            meta,
            studentsToPush.map((s) => ({
              nama: s.nama,
              noKp: s.noKp,
              ndp: s.ndp,
              batchName: s.batchName || fallbackBatch,
            }))
          ).catch(() => {});
          pushedOfflineData = true;
        }

        if (pushedOfflineData) {
          const [refreshedRecs, refreshedStuds] = await Promise.all([
            listAssessments(token, meta),
            listStudents(token, meta),
          ]);
          finalRecords = refreshedRecs;
          finalStudents = refreshedStuds;
        }

        setRecords(finalRecords);
        setStudents(finalStudents);
        // Cache synced records & students locally (all have sheetRowNumber >= 2 so they won't re-upload)
        saveToStorage(STORAGE_LOCAL_RECORDS_KEY, finalRecords);
        saveToStorage(STORAGE_LOCAL_STUDENTS_KEY, finalStudents);

        // 3. Hydrate or initialize cloud config (Semester 1-4 modules, programs, batches, instructor settings)
        const currentSnap = latestConfigRef.current;
        let effectiveInstructor = currentSnap.instructor;
        let effectiveModules = currentSnap.modules;
        let effectiveActiveId = currentSnap.activeModuleId;
        let effectiveLang = currentSnap.language;

        if (loadedCloudCfg) {
          cloudConfigFileIdRef.current = loadedCloudCfg.fileId;
          const localUpdatedAt = localStorage.getItem(STORAGE_CONFIG_UPDATED_AT_KEY);
          const merged = mergeCloudAndLocalConfig(loadedCloudCfg.config, {
            instructor: currentSnap.instructor,
            modules: currentSnap.modules,
            activeModuleId: currentSnap.activeModuleId,
            language: currentSnap.language,
            localUpdatedAt,
          });

          effectiveInstructor = googleProfileName
            ? { ...merged.instructor, namaPengajar: googleProfileName }
            : merged.instructor;

          // Always preserve live shared Firestore modules so another account's older Drive backup never hides them
          if (sharedModulesRef.current.length > 0) {
            const defaultIds = new Set(DEFAULT_MODULES.map((m) => sanitizeModuleId(m.id)));
            const driveOnlyCustom = merged.modules.filter((m) => {
              const safeId = sanitizeModuleId(m.id);
              return !sharedModuleIdsRef.current.has(safeId) && !defaultIds.has(safeId);
            });
            effectiveModules = [...sharedModulesRef.current, ...driveOnlyCustom];
          } else {
            effectiveModules = merged.modules;
          }

          effectiveActiveId =
            effectiveModules.find((m) => m.id === merged.activeModuleId)?.id ||
            effectiveModules[0]?.id ||
            merged.activeModuleId;
          effectiveLang = merged.language;

          suppressNextCloudPushRef.current = true;
          setInstructor(effectiveInstructor);
          setModules(effectiveModules);
          setActiveModuleId(effectiveActiveId);
          setLanguage(effectiveLang);

          const restoredActiveMod =
            effectiveModules.find((m) => m.id === effectiveActiveId) || effectiveModules[0];
          setSelectedSemesterTab(normalizeSemester(restoredActiveMod?.semester));

          // Update form template & instructor fields if current form hasn't started grading a candidate yet
          setForm((prevForm) => {
            if (prevForm.candidate.namaCalon.trim() || prevForm.sheetRowNumber) {
              return {
                ...prevForm,
                programName: effectiveInstructor.program,
                batchName: effectiveInstructor.batchName,
                passingThreshold: effectiveInstructor.passingThreshold,
                evaluator: {
                  ...prevForm.evaluator,
                  namaPegawai: prevForm.sheetRowNumber
                    ? prevForm.evaluator.namaPegawai
                    : effectiveInstructor.namaPengajar || prevForm.evaluator.namaPegawai,
                  tandatangan: effectiveInstructor.tandatangan || prevForm.evaluator.tandatangan,
                },
              };
            }
            return createNewAssessment(
              effectiveInstructor.namaPengajar,
              '',
              '',
              restoredActiveMod.sections,
              {
                id: restoredActiveMod.id,
                groupName: restoredActiveMod.groupName,
                code: restoredActiveMod.code,
                name: restoredActiveMod.name,
                semester: restoredActiveMod.semester,
              },
              effectiveInstructor.passingThreshold,
              effectiveInstructor.tandatangan,
              effectiveInstructor.batchName,
              effectiveInstructor.program,
              effectiveInstructor.tarikhPenilaian
            );
          });

          saveToStorage(STORAGE_INSTRUCTOR_KEY, effectiveInstructor);
          saveToStorage(STORAGE_MODULES_KEY, effectiveModules);
          try {
            localStorage.setItem(STORAGE_ACTIVE_MODULE_KEY, effectiveActiveId);
            localStorage.setItem(STORAGE_LANGUAGE_KEY, effectiveLang);
            localStorage.setItem(STORAGE_CONFIG_UPDATED_AT_KEY, merged.updatedAt);
          } catch {
            // Ignore storage error
          }

          const profileChangedName =
            Boolean(googleProfileName) &&
            googleProfileName !== (merged.instructor.namaPengajar || '').trim().toUpperCase();

          if (merged.needsPushBack || profileChangedName) {
            const updatedFileId = await saveCloudAppConfig(
              token,
              {
                version: 1,
                updatedAt: profileChangedName ? new Date().toISOString() : merged.updatedAt,
                instructor: effectiveInstructor,
                modules: effectiveModules,
                activeModuleId: effectiveActiveId,
                language: effectiveLang,
              },
              loadedCloudCfg.fileId
            ).catch(() => loadedCloudCfg.fileId);
            cloudConfigFileIdRef.current = updatedFileId;
          }

          // Also publish any custom modules restored from this account's Google Drive into shared Firestore library
          if (sharedHydratedRef.current) {
            const defaultIds = new Set(DEFAULT_MODULES.map((m) => sanitizeModuleId(m.id)));
            const driveCustomMissing = effectiveModules.filter((m) => {
              const safeId = sanitizeModuleId(m.id);
              return !sharedModuleIdsRef.current.has(safeId) && !defaultIds.has(safeId);
            });
            if (driveCustomMissing.length > 0) {
              seedMissingSharedModules(
                driveCustomMissing,
                sharedModuleIdsRef.current,
                effectiveInstructor.namaPengajar || googleProfileName || 'Pengajar'
              ).catch((err) => console.warn('Drive-to-Firestore shared module sync failed:', err));
            }
          }
        } else if (!cloudLoadFailed) {
          // First time syncing to Google Drive -> apply Google Drive profile name & upload current Semester 1-4 modules & settings
          if (googleProfileName) {
            effectiveInstructor = {
              ...effectiveInstructor,
              namaPengajar: googleProfileName,
            };
            suppressNextCloudPushRef.current = true;
            setInstructor(effectiveInstructor);
            saveToStorage(STORAGE_INSTRUCTOR_KEY, effectiveInstructor);
            setForm((prevForm) =>
              prevForm.sheetRowNumber
                ? prevForm
                : {
                    ...prevForm,
                    evaluator: {
                      ...prevForm.evaluator,
                      namaPegawai: googleProfileName,
                    },
                  }
            );
          }
          const nowIso = new Date().toISOString();
          try {
            localStorage.setItem(STORAGE_CONFIG_UPDATED_AT_KEY, nowIso);
          } catch {
            // Ignore storage error
          }
          const createdFileId = await saveCloudAppConfig(token, {
            version: 1,
            updatedAt: nowIso,
            instructor: effectiveInstructor,
            modules: effectiveModules,
            activeModuleId: effectiveActiveId,
            language: effectiveLang,
          }).catch(() => null);
          cloudConfigFileIdRef.current = createdFileId;
        } else if (googleProfileName) {
          // Even if cloud config failed to load, still reflect Google Drive profile name locally
          effectiveInstructor = {
            ...effectiveInstructor,
            namaPengajar: googleProfileName,
          };
          setInstructor(effectiveInstructor);
          saveToStorage(STORAGE_INSTRUCTOR_KEY, effectiveInstructor);
          setForm((prevForm) =>
            prevForm.sheetRowNumber
              ? prevForm
              : {
                  ...prevForm,
                  evaluator: {
                    ...prevForm.evaluator,
                    namaPegawai: googleProfileName,
                  },
                }
          );
        }

        if (!cloudLoadFailed) {
          cloudConfigHydratedRef.current = true;
        }

        const effectiveActiveModule =
          effectiveModules.find((m) => m.id === effectiveActiveId) || effectiveModules[0];
        await syncDriveFolderData(token, effectiveInstructor, effectiveActiveModule);
      } catch (err: any) {
        if (err?.code === 401) {
          clearAccessToken();
          setAccessToken(null);
        }
        const msg =
          err?.message ||
          (language === 'en'
            ? 'Failed to sync data with Google Sheets.'
            : 'Gagal menyegerakkan data dengan Google Sheets.');
        setSyncError(msg);
        showToast('error', msg);
      } finally {
        setIsSyncing(false);
      }
    },
    [showToast, syncDriveFolderData, language]
  );

  const handleLogin = async () => {
    setIsLoggingIn(true);
    try {
      const { user: authedUser, accessToken: token } = await googleSignIn(user?.email);
      setUser(authedUser);
      setAccessToken(token);
      setForm((prev) => ({
        ...prev,
        createdByEmail: authedUser.email || prev.createdByEmail,
        createdByName: authedUser.displayName || prev.createdByName,
      }));
      await syncSpreadsheetData(token, undefined, authedUser.displayName);
      showToast(
        'success',
        language === 'en'
          ? `Connected to Google (${authedUser.email || 'Google Account'}). All Semester 1–4 modules, settings & records are synced.`
          : `Berjaya disambungkan ke Google (${authedUser.email || 'Akaun Google'}). Semua modul Semester 1–4, tetapan & rekod telah disegerakkan.`
      );
    } catch (err: any) {
      showToast(
        'error',
        err?.message ||
          (language === 'en'
            ? 'Google sign-in failed or was cancelled.'
            : 'Log masuk Google gagal atau dibatalkan.')
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    if (pendingCloudSaveTimerRef.current && accessToken && cloudConfigHydratedRef.current) {
      await flushCloudConfigSave(accessToken);
    }
    cloudConfigHydratedRef.current = false;
    cloudConfigFileIdRef.current = null;
    sharedHydratedRef.current = false;
    seededSharedOnSessionRef.current = false;
    sharedModuleIdsRef.current = new Set();
    sharedModulesRef.current = [];
    await logout();
    setUser(null);
    setAccessToken(null);
    setSheetMeta(null);
    setDriveFolder(null);
    setDriveFiles([]);
    setDriveFoldersList([]);
    setSyncError(null);
    setDriveError(null);
    setRecords(loadFromStorage<SavedAssessmentSummary[]>(STORAGE_LOCAL_RECORDS_KEY, []));
    setStudents(loadFromStorage<StudentRosterItem[]>(STORAGE_LOCAL_STUDENTS_KEY, []));
    showToast(
      'success',
      language === 'en'
        ? 'Google disconnected. Local data remains available.'
        : 'Sambungan Google diputuskan. Data tempatan kekal tersedia.'
    );
  };

  // Instructor & Module Handlers (Teacher Home Page)
  const handleUpdateInstructor = (updated: InstructorSettings) => {
    const prevInstructor = instructor;
    const batchChanged =
      prevInstructor.batchName.trim().toUpperCase() !==
      updated.batchName.trim().toUpperCase();
    setInstructor(updated);
    saveToStorage(STORAGE_INSTRUCTOR_KEY, updated);

    setForm((prevForm) => {
      let nextCandidate = prevForm.candidate;
      if (batchChanged && !prevForm.sheetRowNumber && prevForm.candidate.namaCalon) {
        const matchedStudent = students.find(
          (s) =>
            s.id === prevForm.candidate.studentId ||
            (s.nama.toUpperCase() === prevForm.candidate.namaCalon.toUpperCase() &&
              s.noKp === prevForm.candidate.noKp)
        );
        const studentBatch = (matchedStudent?.batchName || '').trim().toUpperCase();
        if (studentBatch !== updated.batchName.trim().toUpperCase()) {
          nextCandidate = {
            ...prevForm.candidate,
            studentId: undefined,
            namaCalon: '',
            noKp: '',
          };
        }
      }
      const nextDate =
        (updated.tarikhPenilaian || '').trim() ||
        prevInstructor.tarikhPenilaian ||
        prevForm.candidate.tarikh;
      return {
        ...prevForm,
        programName: updated.program,
        batchName: updated.batchName,
        candidate: {
          ...nextCandidate,
          tarikh: nextDate,
        },
        passingThreshold: updated.passingThreshold,
        evaluator: {
          ...prevForm.evaluator,
          namaPegawai:
            !prevForm.evaluator.namaPegawai ||
            prevForm.evaluator.namaPegawai === prevInstructor.namaPengajar
              ? updated.namaPengajar
              : prevForm.evaluator.namaPegawai,
          tandatangan:
            prevForm.evaluator.tandatangan === prevInstructor.tandatangan
              ? updated.tandatangan
              : prevForm.evaluator.tandatangan,
          tarikh:
            !prevForm.evaluator.tarikh ||
            prevForm.evaluator.tarikh === prevInstructor.tarikhPenilaian
              ? nextDate
              : prevForm.evaluator.tarikh,
        },
      };
    });
  };

  const syncFolderAfterProgramOrBatchChange = async (
    nextInstructor: InstructorSettings,
    label: string
  ) => {
    const token = getAccessToken();
    if (token && nextInstructor.pdfFolderMode === 'auto') {
      const folder = await syncDriveFolderData(token, nextInstructor, activeModule);
      if (folder) {
        showToast(
          'success',
          language === 'en'
            ? `${label} synced with Google Drive: "${folder.fullPath || folder.name}".`
            : `${label} disegerakkan ke folder Google Drive: "${folder.fullPath || folder.name}".`,
          folder.webViewLink,
          t.database.openDriveFolderBtn
        );
      }
      return;
    }
    showToast(
      'success',
      language === 'en'
        ? `${label} selected.`
        : `${label} dipilih.`
    );
  };

  const handleSelectProgram = (programName: string) => {
    const trimmed = programName.trim();
    if (!trimmed) return;
    const nextPrograms = normalizeUniqueStringList(instructor.programsList, trimmed);
    const updated: InstructorSettings = {
      ...instructor,
      program: trimmed,
      programsList: nextPrograms,
    };
    handleUpdateInstructor(updated);
    syncFolderAfterProgramOrBatchChange(
      updated,
      language === 'en' ? `Program "${trimmed}"` : `Program "${trimmed}"`
    );
  };

  const handleOpenCreateProgram = (editExisting?: ProgramConfig) => {
    setEditingProgramConfig(editExisting || null);
    setShowCreateProgramModal(true);
  };

  const handleSaveProgramConfig = async (payload: CreateProgramPayload) => {
    const trimmed = payload.name.trim();
    if (!trimmed) return;
    const existingMatch = (instructor.programsList || []).find(
      (p) => p.trim().toUpperCase() === trimmed.toUpperCase()
    );
    const chosen = existingMatch || trimmed;
    const nextPrograms = normalizeUniqueStringList(instructor.programsList, chosen);

    const prevConfigs = instructor.programConfigs || [];
    const nextConfig: ProgramConfig = {
      name: chosen,
      driveFolderId: payload.driveFolderId || undefined,
      driveFolderName: payload.driveFolderName || 'My Drive',
      driveFolderPath: payload.driveFolderPath || payload.driveFolderName || 'My Drive',
      folderPlacement: payload.folderPlacement,
    };
    const nextConfigs = [
      ...prevConfigs.filter((c) => c.name.trim().toUpperCase() !== chosen.toUpperCase()),
      nextConfig,
    ];

    const updated: InstructorSettings = {
      ...instructor,
      program: chosen,
      programsList: nextPrograms,
      programConfigs: nextConfigs,
    };
    handleUpdateInstructor(updated);
    setShowCreateProgramModal(false);
    setEditingProgramConfig(null);

    await syncFolderAfterProgramOrBatchChange(
      updated,
      language === 'en'
        ? `Program "${chosen}" (${nextConfig.driveFolderPath})`
        : `Program "${chosen}" (${nextConfig.driveFolderPath})`
    );
  };

  const handleDeleteProgram = (programName: string) => {
    const list = instructor.programsList || [instructor.program];
    if (list.length <= 1) {
      showToast(
        'error',
        language === 'en'
          ? 'At least one Program / Course must be kept.'
          : 'Sekurang-kurangnya satu Program / Kursus perlu dikekalkan.'
      );
      return;
    }
    setPendingConfirm({
      title:
        language === 'en'
          ? 'Remove Program / Course from Droplist?'
          : 'Padam Program / Kursus daripada Droplist?',
      description:
        language === 'en'
          ? `Remove "${programName}" from the droplist? Existing PDF files already saved in Google Drive will remain untouched.`
          : `Adakah anda pasti mahu memadam "${programName}" daripada senarai droplist? Fail PDF sedia ada dalam Google Drive tidak akan dipadam.`,
      confirmLabel: language === 'en' ? 'Remove' : 'Padam',
      variant: 'danger',
      action: () => {
        const remaining = list.filter((p) => p !== programName);
        const nextActive =
          instructor.program === programName ? remaining[0] : instructor.program;
        const remainingConfigs = (instructor.programConfigs || []).filter(
          (c) => c.name.trim().toUpperCase() !== programName.trim().toUpperCase()
        );
        const updated: InstructorSettings = {
          ...instructor,
          program: nextActive,
          programsList: remaining,
          programConfigs: remainingConfigs,
        };
        handleUpdateInstructor(updated);
        const token = getAccessToken();
        if (token && updated.pdfFolderMode === 'auto') {
          syncDriveFolderData(token, updated, activeModule);
        }
        showToast(
          'success',
          language === 'en'
            ? `Program "${programName}" removed from droplist.`
            : `Program "${programName}" dipadam daripada droplist.`
        );
      },
    });
  };

  const handleSelectBatch = (batchName: string) => {
    const trimmed = batchName.trim();
    if (!trimmed) return;
    const nextBatches = normalizeUniqueStringList(instructor.batchesList, trimmed);
    const updated: InstructorSettings = {
      ...instructor,
      batchName: trimmed,
      batchesList: nextBatches,
    };
    handleUpdateInstructor(updated);
    const batchCount = students.filter(
      (s) => (s.batchName || '').trim().toUpperCase() === trimmed.toUpperCase()
    ).length;
    syncFolderAfterProgramOrBatchChange(
      updated,
      language === 'en'
        ? `Batch "${trimmed}" (${batchCount} students auto-loaded)`
        : `Batch "${trimmed}" (${batchCount} pelajar dimuatkan automatik)`
    );
  };

  const handleOpenCreateBatch = (editExisting?: BatchConfig) => {
    setEditingBatchConfig(editExisting || null);
    setShowCreateBatchModal(true);
  };

  const handleSaveBatchConfig = async (payload: CreateBatchPayload) => {
    const trimmed = payload.name.trim();
    if (!trimmed) return;
    const existingMatch = (instructor.batchesList || []).find(
      (b) => b.trim().toUpperCase() === trimmed.toUpperCase()
    );
    const resolvedBatch = existingMatch || trimmed;
    const nextBatches = normalizeUniqueStringList(instructor.batchesList, resolvedBatch);

    const prevConfigs = instructor.batchConfigs || [];
    const nextConfig: BatchConfig = {
      name: resolvedBatch,
      programName: payload.programName || instructor.program,
      driveFolderId: payload.driveFolderId || undefined,
      driveFolderName: payload.driveFolderName || undefined,
      driveFolderPath: payload.driveFolderPath || undefined,
      folderPlacement: payload.folderPlacement,
    };
    const nextConfigs = [
      ...prevConfigs.filter((c) => c.name.trim().toUpperCase() !== resolvedBatch.toUpperCase()),
      nextConfig,
    ];

    const updatedInstructor: InstructorSettings = {
      ...instructor,
      batchName: resolvedBatch,
      batchesList: nextBatches,
      batchConfigs: nextConfigs,
    };
    handleUpdateInstructor(updatedInstructor);

    // Import mandatory student list for this Batch
    let addedCount = 0;
    if (payload.students.length > 0) {
      const existingKeys = new Set(
        students.map(
          (s) =>
            `${s.nama.toUpperCase()}|${s.noKp.trim()}|${(s.batchName || '').trim().toUpperCase()}`
        )
      );
      const uniqueToAdd = payload.students
        .filter((item) => {
          const key = `${item.nama.toUpperCase()}|${item.noKp.trim()}|${resolvedBatch.toUpperCase()}`;
          if (existingKeys.has(key)) return false;
          existingKeys.add(key);
          return true;
        })
        .map((item) => ({
          ...item,
          batchName: resolvedBatch,
        }));

      addedCount = uniqueToAdd.length;
      if (uniqueToAdd.length > 0) {
        const token = getAccessToken();
        if (token && sheetMeta) {
          await appendStudents(token, sheetMeta, uniqueToAdd);
          const refreshedStudents = await listStudents(token, sheetMeta);
          setStudents(refreshedStudents);
        } else {
          const now = new Date().toISOString();
          const added: StudentRosterItem[] = uniqueToAdd.map((item, idx) => ({
            id: `STU-LOCAL-${Date.now()}-${idx}`,
            nama: item.nama,
            noKp: item.noKp,
            ndp: item.ndp || '',
            batchName: resolvedBatch,
            createdAt: now,
          }));
          const nextStudents = [...students, ...added];
          setStudents(nextStudents);
          saveToStorage(STORAGE_LOCAL_STUDENTS_KEY, nextStudents);
        }
      }
    }

    setShowCreateBatchModal(false);
    setEditingBatchConfig(null);

    const token = getAccessToken();
    if (token && updatedInstructor.pdfFolderMode === 'auto') {
      const folder = await syncDriveFolderData(token, updatedInstructor, activeModule);
      if (folder) {
        showToast(
          'success',
          language === 'en'
            ? `Batch "${resolvedBatch}" saved (${addedCount} students added) & Drive folder "${folder.fullPath || folder.name}" ready.`
            : `Batch "${resolvedBatch}" berjaya disimpan (${addedCount} pelajar ditambah) & folder Drive "${folder.fullPath || folder.name}" disediakan.`,
          folder.webViewLink,
          t.database.openDriveFolderBtn
        );
        return;
      }
    }

    showToast(
      'success',
      language === 'en'
        ? `Batch "${resolvedBatch}" saved with ${addedCount} students. Roster now auto-loads across all modules.`
        : `Batch "${resolvedBatch}" berjaya disimpan (${addedCount} pelajar). Senarai pelajar akan terpapar automatik bagi semua modul.`
    );
  };

  const handleDeleteBatch = (batchName: string) => {
    const list = instructor.batchesList || [instructor.batchName];
    if (list.length <= 1) {
      showToast(
        'error',
        language === 'en'
          ? 'At least one Batch / Cohort must be kept.'
          : 'Sekurang-kurangnya satu Batch / Kohort perlu dikekalkan.'
      );
      return;
    }
    setPendingConfirm({
      title:
        language === 'en'
          ? 'Remove Batch / Cohort from Droplist?'
          : 'Padam Batch / Kohort daripada Droplist?',
      description:
        language === 'en'
          ? `Remove "${batchName}" from the droplist? Existing PDF files already saved in Google Drive will remain untouched.`
          : `Adakah anda pasti mahu memadam "${batchName}" daripada senarai droplist? Fail PDF sedia ada dalam Google Drive tidak akan dipadam.`,
      confirmLabel: language === 'en' ? 'Remove' : 'Padam',
      variant: 'danger',
      action: () => {
        const remaining = list.filter((b) => b !== batchName);
        const nextActive =
          instructor.batchName === batchName ? remaining[0] : instructor.batchName;
        const remainingConfigs = (instructor.batchConfigs || []).filter(
          (c) => c.name.trim().toUpperCase() !== batchName.trim().toUpperCase()
        );
        const updated: InstructorSettings = {
          ...instructor,
          batchName: nextActive,
          batchesList: remaining,
          batchConfigs: remainingConfigs,
        };
        handleUpdateInstructor(updated);
        const token = getAccessToken();
        if (token && updated.pdfFolderMode === 'auto') {
          syncDriveFolderData(token, updated, activeModule);
        }
        showToast(
          'success',
          language === 'en'
            ? `Batch "${batchName}" removed from droplist.`
            : `Batch "${batchName}" dipadam daripada droplist.`
        );
      },
    });
  };

  const handleSelectModule = (moduleId: string) => {
    const found = modules.find((m) => m.id === moduleId);
    if (!found) return;
    setActiveModuleId(found.id);
    localStorage.setItem(STORAGE_ACTIVE_MODULE_KEY, found.id);
    setSelectedSemesterTab(normalizeSemester(found.semester));
    setStudentFilterMode('all');

    // Reset the form cleanly so previous student & previous assessment scores do NOT follow
    setForm(
      createNewAssessment(
        instructor.namaPengajar,
        user?.email || '',
        user?.displayName || '',
        found.sections,
        {
          id: found.id,
          groupName: found.groupName,
          code: found.code,
          name: found.name,
          semester: found.semester,
        },
        instructor.passingThreshold,
        instructor.tandatangan,
        instructor.batchName,
        instructor.program,
        instructor.tarikhPenilaian
      )
    );

    const token = getAccessToken();
    if (token && instructor.pdfFolderMode === 'auto') {
      syncDriveFolderData(token, instructor, found);
    }

    showToast(
      'success',
      language === 'en'
        ? `Active module switched to SEM ${found.semester} · ${found.code} — ${found.name}. Student list refreshed for this module.`
        : `Modul aktif ditukar kepada SEM ${found.semester} · ${found.code} — ${found.name}. Senarai pelajar disegarkan mengikut modul semasa.`
    );
  };

  const handleAddModule = (
    code: string,
    name: string,
    description: string,
    customWeights?: Partial<Record<CriteriaKey, number>>,
    semester: SemesterNumber = selectedSemesterTab,
    groupName = ''
  ) => {
    const newMod = createBlankModule(code, name, description, customWeights, semester, groupName);
    const updatedList = [...modules, newMod];
    setModules(updatedList);
    saveToStorage(STORAGE_MODULES_KEY, updatedList);
    setActiveModuleId(newMod.id);
    localStorage.setItem(STORAGE_ACTIVE_MODULE_KEY, newMod.id);
    setSelectedSemesterTab(newMod.semester);
    setStudentFilterMode('all');

    setForm(
      createNewAssessment(
        instructor.namaPengajar,
        user?.email || '',
        user?.displayName || '',
        newMod.sections,
        {
          id: newMod.id,
          groupName: newMod.groupName,
          code: newMod.code,
          name: newMod.name,
          semester: newMod.semester,
        },
        instructor.passingThreshold,
        instructor.tandatangan,
        instructor.batchName,
        instructor.program,
        instructor.tarikhPenilaian
      )
    );

    const token = getAccessToken();
    if (token && instructor.pdfFolderMode === 'auto') {
      syncDriveFolderData(token, instructor, newMod);
    }

    if (user?.emailVerified) {
      upsertSharedModule(newMod, instructor.namaPengajar || user.displayName || '').catch((err) =>
        console.warn('Shared Firestore save after add module failed:', err)
      );
    }

    showToast(
      'success',
      language === 'en'
        ? `New module "${newMod.code}" added to Semester ${newMod.semester} and shared across all accounts.`
        : `Modul baharu "${newMod.code}" berjaya didaftarkan dalam Semester ${newMod.semester} dan disegerakkan untuk semua akaun.`
    );
  };

  const handleUpdateModule = (
    moduleId: string,
    code: string,
    name: string,
    description: string,
    semester: SemesterNumber,
    groupName = ''
  ) => {
    const trimmedGroup = groupName.trim();
    const trimmedCode = code.trim().toUpperCase();
    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    const updatedList = modules.map((m) =>
      m.id === moduleId
        ? {
            ...m,
            groupName: trimmedGroup || undefined,
            code: trimmedCode,
            name: trimmedName,
            description: trimmedDesc,
            semester,
            updatedAt: new Date().toISOString(),
          }
        : m
    );
    setModules(updatedList);
    saveToStorage(STORAGE_MODULES_KEY, updatedList);

    if (form.moduleId === moduleId) {
      setForm((prev) => ({
        ...prev,
        moduleGroupName: trimmedGroup || undefined,
        moduleCode: trimmedCode,
        moduleName: trimmedName,
        moduleSemester: semester,
      }));
    }
    const updatedMod = updatedList.find((m) => m.id === moduleId);
    if (activeModuleId === moduleId) {
      const token = getAccessToken();
      if (token && updatedMod && instructor.pdfFolderMode === 'auto') {
        syncDriveFolderData(token, instructor, updatedMod);
      }
    }
    if (user?.emailVerified && updatedMod) {
      upsertSharedModule(updatedMod, instructor.namaPengajar || user.displayName || '').catch((err) =>
        console.warn('Shared Firestore update module failed:', err)
      );
    }
    showToast(
      'success',
      language === 'en'
        ? `Module "${trimmedCode}" updated (Semester ${semester}).`
        : `Maklumat modul "${trimmedCode}" telah dikemaskini (Semester ${semester}).`
    );
  };

  const handleRenameModuleGroup = (
    semester: SemesterNumber,
    oldGroupName: string,
    newGroupName: string
  ) => {
    const cleanNew = newGroupName.trim();
    if (!cleanNew) return;
    const oldNorm = oldGroupName.trim().toUpperCase();
    const updatedList = modules.map((m) => {
      if ((m.semester || 1) !== semester) return m;
      const modGroupNorm = (m.groupName || '').trim().toUpperCase();
      if (modGroupNorm === oldNorm) {
        return { ...m, groupName: cleanNew, updatedAt: new Date().toISOString() };
      }
      return m;
    });
    setModules(updatedList);
    saveToStorage(STORAGE_MODULES_KEY, updatedList);

    if (
      (form.moduleSemester || 1) === semester &&
      (form.moduleGroupName || '').trim().toUpperCase() === oldNorm
    ) {
      setForm((prev) => ({ ...prev, moduleGroupName: cleanNew }));
    }

    if (user?.emailVerified) {
      const renamedMods = updatedList.filter(
        (m) => (m.semester || 1) === semester && (m.groupName || '').trim() === cleanNew
      );
      renamedMods.forEach((m) => {
        upsertSharedModule(m, instructor.namaPengajar || user.displayName || '').catch((err) =>
          console.warn('Shared Firestore group rename sync failed:', err)
        );
      });
    }

    showToast(
      'success',
      language === 'en'
        ? `Assessment group renamed to "${cleanNew}".`
        : `Kumpulan penilaian dikemaskini kepada "${cleanNew}".`
    );
  };

  const handleUpdateModuleSections = (
    moduleId: string,
    updatedSections: CriteriaSection[]
  ) => {
    const cleaned = stripSectionScores(updatedSections);
    const updatedList = modules.map((m) =>
      m.id === moduleId
        ? { ...m, sections: cleaned, updatedAt: new Date().toISOString() }
        : m
    );
    setModules(updatedList);
    saveToStorage(STORAGE_MODULES_KEY, updatedList);

    if (form.moduleId === moduleId) {
      setForm((prev) => ({
        ...prev,
        sections: prev.sections.map((sec) => {
          const matchSec = updatedSections.find((u) => u.key === sec.key);
          if (!matchSec) return sec;
          return {
            ...sec,
            title: matchSec.title,
            originalWeight: matchSec.originalWeight,
            subModules: sec.subModules.map((sub) => {
              const matchSub = matchSec.subModules.find((us) => us.id === sub.id);
              return matchSub ? { ...sub, relativeWeight: matchSub.relativeWeight } : sub;
            }),
          };
        }),
      }));
    }

    if (user?.emailVerified) {
      const updatedMod = updatedList.find((m) => m.id === moduleId);
      if (updatedMod) {
        upsertSharedModule(updatedMod, instructor.namaPengajar || user.displayName || '').catch(
          (err) => console.warn('Shared Firestore section update sync failed:', err)
        );
      }
    }
  };

  const handleOpenAutoGenerate = (preset?: AutoGenPlacementPreset) => {
    setAutoGenPreset(preset || null);
    setShowAutoGenModal(true);
  };

  const handleApplyGeneratedModule = (
    generated: AssessmentModule,
    mode: 'new' | 'replace',
    targetModuleId?: string
  ) => {
    const targetSemester = normalizeSemester(generated.semester);
    const targetMod =
      mode === 'replace'
        ? (targetModuleId ? modules.find((m) => m.id === targetModuleId) : undefined) || activeModule
        : undefined;

    if (mode === 'replace' && targetMod) {
      const updatedModule: AssessmentModule = {
        ...targetMod,
        groupName: (generated.groupName ?? targetMod.groupName)?.trim() || undefined,
        code: generated.code,
        name: generated.name,
        description: generated.description,
        semester: targetSemester,
        sections: stripSectionScores(generated.sections),
        updatedAt: new Date().toISOString(),
      };
      const updatedList = modules.map((m) =>
        m.id === targetMod.id ? updatedModule : m
      );
      setModules(updatedList);
      saveToStorage(STORAGE_MODULES_KEY, updatedList);
      setActiveModuleId(updatedModule.id);
      localStorage.setItem(STORAGE_ACTIVE_MODULE_KEY, updatedModule.id);
      setSelectedSemesterTab(targetSemester);
      setStudentFilterMode('all');
      setForm(
        createNewAssessment(
          instructor.namaPengajar,
          user?.email || '',
          user?.displayName || '',
          updatedModule.sections,
          {
            id: updatedModule.id,
            groupName: updatedModule.groupName,
            code: updatedModule.code,
            name: updatedModule.name,
            semester: updatedModule.semester,
          },
          instructor.passingThreshold,
          instructor.tandatangan,
          instructor.batchName,
          instructor.program,
          instructor.tarikhPenilaian
        )
      );

      const token = getAccessToken();
      if (token) {
        const nowIso = new Date().toISOString();
        try {
          localStorage.setItem(STORAGE_CONFIG_UPDATED_AT_KEY, nowIso);
        } catch {
          // Ignore storage error
        }
        saveCloudAppConfig(
          token,
          {
            version: 1,
            updatedAt: nowIso,
            instructor,
            modules: updatedList,
            activeModuleId: updatedModule.id,
            language,
          },
          cloudConfigFileIdRef.current
        )
          .then((savedId) => {
            cloudConfigFileIdRef.current = savedId;
            cloudConfigHydratedRef.current = true;
          })
          .catch((err) => console.warn('Immediate cloud save after replace failed:', err));

        if (instructor.pdfFolderMode === 'auto') {
          syncDriveFolderData(token, instructor, updatedModule);
        }
      }

      if (user?.emailVerified) {
        upsertSharedModule(updatedModule, instructor.namaPengajar || user.displayName || '').catch(
          (err) => console.warn('Shared Firestore sync after replace failed:', err)
        );
      }

      setShowAutoGenModal(false);
      setAutoGenPreset(null);
      setActiveTab('form');
      showToast(
        'success',
        language === 'en'
          ? `Module "${updatedModule.code}" updated in Semester ${targetSemester} and shared across all accounts.`
          : `Modul "${updatedModule.code}" berjaya dikemaskini dalam Semester ${targetSemester} & disegerakkan untuk semua akaun.`
      );
      return;
    }

    const cleanMod: AssessmentModule = {
      ...generated,
      groupName: generated.groupName?.trim() || undefined,
      semester: targetSemester,
      sections: stripSectionScores(generated.sections),
      updatedAt: new Date().toISOString(),
    };
    const updatedList = [...modules, cleanMod];
    setModules(updatedList);
    saveToStorage(STORAGE_MODULES_KEY, updatedList);
    setActiveModuleId(cleanMod.id);
    localStorage.setItem(STORAGE_ACTIVE_MODULE_KEY, cleanMod.id);
    setSelectedSemesterTab(targetSemester);
    setStudentFilterMode('all');

    setForm(
      createNewAssessment(
        instructor.namaPengajar,
        user?.email || '',
        user?.displayName || '',
        cleanMod.sections,
        {
          id: cleanMod.id,
          groupName: cleanMod.groupName,
          code: cleanMod.code,
          name: cleanMod.name,
          semester: cleanMod.semester,
        },
        instructor.passingThreshold,
        instructor.tandatangan,
        instructor.batchName,
        instructor.program,
        instructor.tarikhPenilaian
      )
    );

    const token = getAccessToken();
    if (token) {
      const nowIso = new Date().toISOString();
      try {
        localStorage.setItem(STORAGE_CONFIG_UPDATED_AT_KEY, nowIso);
      } catch {
        // Ignore storage error
      }
      saveCloudAppConfig(
        token,
        {
          version: 1,
          updatedAt: nowIso,
          instructor,
          modules: updatedList,
          activeModuleId: cleanMod.id,
          language,
        },
        cloudConfigFileIdRef.current
      )
        .then((savedId) => {
          cloudConfigFileIdRef.current = savedId;
          cloudConfigHydratedRef.current = true;
        })
        .catch((err) => console.warn('Immediate cloud save after auto-generate failed:', err));

      if (instructor.pdfFolderMode === 'auto') {
        syncDriveFolderData(token, instructor, cleanMod);
      }
    }

    if (user?.emailVerified) {
      upsertSharedModule(cleanMod, instructor.namaPengajar || user.displayName || '').catch((err) =>
        console.warn('Shared Firestore sync after auto-generate failed:', err)
      );
    }

    setShowAutoGenModal(false);
    setAutoGenPreset(null);
    setActiveTab('form');
    showToast(
      'success',
      language === 'en'
        ? `Digital form "${cleanMod.code} — ${cleanMod.name}" generated in Semester ${targetSemester} and shared across all accounts!`
        : `Borang digital "${cleanMod.code} — ${cleanMod.name}" berjaya dijana dalam Semester ${targetSemester} & disegerakkan untuk semua akaun!`
    );
  };

  const handleDeleteModule = (moduleId: string) => {
    if (modules.length <= 1) {
      showToast(
        'error',
        language === 'en'
          ? 'At least one module must be kept.'
          : 'Sekurang-kurangnya satu modul perlu dikekalkan.'
      );
      return;
    }
    const target = modules.find((m) => m.id === moduleId);
    if (!target) return;

    setPendingConfirm({
      title: language === 'en' ? 'Delete Assessment Module?' : 'Padam Modul Penilaian?',
      description:
        language === 'en'
          ? `Are you sure you want to delete module "${target.code} — ${target.name}"?`
          : `Adakah anda pasti mahu memadam modul "${target.code} — ${target.name}" daripada senarai modul?`,
      confirmLabel: language === 'en' ? 'Delete Module' : 'Padam Modul',
      variant: 'danger',
      action: async () => {
        if (user?.emailVerified && sharedModuleIdsRef.current.has(sanitizeModuleId(moduleId))) {
          try {
            const delRes = await deleteSharedModule(moduleId);
            if (delRes.permissionDenied) {
              showToast(
                'error',
                language === 'en'
                  ? 'Only the original creator or admin can delete this shared module.'
                  : 'Hanya pencipta asal modul atau admin boleh memadam modul kongsi ini.'
              );
              return;
            }
          } catch (err) {
            console.warn('Shared Firestore module delete failed:', err);
          }
        }

        const remaining = modules.filter((m) => m.id !== moduleId);
        setModules(remaining);
        saveToStorage(STORAGE_MODULES_KEY, remaining);

        if (activeModuleId === moduleId && remaining[0]) {
          const fallback = remaining[0];
          setActiveModuleId(fallback.id);
          localStorage.setItem(STORAGE_ACTIVE_MODULE_KEY, fallback.id);
          setSelectedSemesterTab(normalizeSemester(fallback.semester));
          setForm(
            createNewAssessment(
              instructor.namaPengajar,
              user?.email || '',
              user?.displayName || '',
              fallback.sections,
              {
                id: fallback.id,
                groupName: fallback.groupName,
                code: fallback.code,
                name: fallback.name,
                semester: fallback.semester,
              },
              instructor.passingThreshold,
              instructor.tandatangan,
              instructor.batchName,
              instructor.program,
              instructor.tarikhPenilaian
            )
          );
        }
        showToast(
          'success',
          language === 'en'
            ? `Module "${target.code}" deleted.`
            : `Modul "${target.code}" telah dipadam.`
        );
      },
    });
  };

  const handleStartAssessment = () => {
    if (activeModule && form.moduleId !== activeModule.id) {
      setStudentFilterMode('all');
      setForm(
        createNewAssessment(
          instructor.namaPengajar,
          user?.email || '',
          user?.displayName || '',
          activeModule.sections,
          {
            id: activeModule.id,
            groupName: activeModule.groupName,
            code: activeModule.code,
            name: activeModule.name,
            semester: activeModule.semester,
          },
          instructor.passingThreshold,
          instructor.tandatangan,
          instructor.batchName,
          instructor.program,
          instructor.tarikhPenilaian
        )
      );
    }
    setActiveTab('form');
  };

  const handleFormChange = (updatedForm: AssessmentFormState) => {
    const prevSig = getSectionStructureSignature(form.sections);
    const nextSig = getSectionStructureSignature(updatedForm.sections);

    setForm(updatedForm);

    if (prevSig !== nextSig && updatedForm.moduleId) {
      const cleanedSections = stripSectionScores(updatedForm.sections);
      const updatedModules = modules.map((m) =>
        m.id === updatedForm.moduleId
          ? { ...m, sections: cleanedSections, updatedAt: new Date().toISOString() }
          : m
      );
      setModules(updatedModules);
      saveToStorage(STORAGE_MODULES_KEY, updatedModules);

      if (user?.emailVerified) {
        const changedMod = updatedModules.find((m) => m.id === updatedForm.moduleId);
        if (changedMod) {
          if (pendingSharedSectionSyncRef.current) {
            clearTimeout(pendingSharedSectionSyncRef.current);
          }
          pendingSharedSectionSyncRef.current = setTimeout(() => {
            pendingSharedSectionSyncRef.current = null;
            upsertSharedModule(
              changedMod,
              instructor.namaPengajar || user.displayName || ''
            ).catch((err) => console.warn('Debounced shared module rubric sync failed:', err));
          }, 800);
        }
      }
    }
  };

  const handleSelectStudent = (student: StudentRosterItem) => {
    const existingRecord = records.find((r) =>
      doesRecordMatchStudentAndModule(r, student, activeModule, instructor.batchName)
    );

    if (existingRecord && existingRecord.formState) {
      setForm({
        ...existingRecord.formState,
        sheetRowNumber: existingRecord.sheetRowNumber,
        moduleGroupName: existingRecord.formState.moduleGroupName || activeModule?.groupName,
        candidate: {
          ...existingRecord.formState.candidate,
          studentId: student.id,
          namaCalon: student.nama,
          noKp: student.noKp,
          ndp: student.ndp || existingRecord.formState.candidate.ndp || '',
          masaMula: existingRecord.formState.candidate.masaMula || DEFAULT_START_TIME,
          masaTamat: existingRecord.formState.candidate.masaTamat || DEFAULT_END_TIME,
        },
        evaluator: {
          ...existingRecord.formState.evaluator,
          ulasanMode: resolveUlasanMode(existingRecord.formState.evaluator),
          ulasan: existingRecord.formState.evaluator?.ulasan?.trim() || '-',
        },
      });
      showToast(
        'success',
        language === 'en'
          ? `Saved record for "${student.nama}" loaded for this module.`
          : `Rekod tersimpan bagi "${student.nama}" bagi modul ini dimuatkan.`
      );
      return;
    }

    const syncedDate =
      (instructor.tarikhPenilaian || '').trim() || new Date().toISOString().split('T')[0];
    setForm((prev) => ({
      ...prev,
      id: `PKK-${Date.now().toString(36).toUpperCase()}`,
      sheetRowNumber: undefined,
      moduleId: activeModule?.id || prev.moduleId,
      moduleGroupName: activeModule?.groupName ?? prev.moduleGroupName,
      moduleCode: activeModule?.code || prev.moduleCode,
      moduleName: activeModule?.name || prev.moduleName,
      moduleSemester: activeModule?.semester || prev.moduleSemester,
      programName: instructor.program,
      batchName: student.batchName || instructor.batchName,
      candidate: {
        studentId: student.id,
        namaCalon: student.nama,
        noKp: student.noKp,
        ndp: student.ndp || '',
        masaMula: DEFAULT_START_TIME,
        masaTamat: DEFAULT_END_TIME,
        tarikh: syncedDate,
      },
      sections: stripSectionScores(activeModule?.sections || prev.sections),
      evaluator: {
        ...prev.evaluator,
        namaPegawai: instructor.namaPengajar || prev.evaluator.namaPegawai,
        tandatangan: instructor.tandatangan,
        tarikh: syncedDate,
        ulasan: '-',
        ulasanMode: 'default',
      },
      passingThreshold: instructor.passingThreshold,
      manualDecision: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleImportStudents = async (
    newList: ParsedStudent[],
    batchName: string
  ) => {
    const cleanBatch = batchName.trim();
    if (!cleanBatch) {
      showToast(
        'error',
        language === 'en'
          ? 'Batch name is required before importing students.'
          : 'Nama Batch wajib dipilih atau diisi sebelum mengimport pelajar.'
      );
      return;
    }

    const matchedExistingBatch = (instructor.batchesList || []).find(
      (b) => b.trim().toUpperCase() === cleanBatch.toUpperCase()
    );
    const resolvedBatch = matchedExistingBatch || cleanBatch;

    const existingKeys = new Set(
      students.map(
        (s) =>
          `${s.nama.toUpperCase()}|${s.noKp.trim()}|${(s.batchName || '').trim().toUpperCase()}`
      )
    );
    const uniqueToAdd = newList
      .filter((item) => {
        const key = `${item.nama.toUpperCase()}|${item.noKp.trim()}|${resolvedBatch.toUpperCase()}`;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      })
      .map((item) => ({
        ...item,
        batchName: resolvedBatch,
      }));

    if (uniqueToAdd.length === 0) {
      showToast(
        'error',
        language === 'en'
          ? `All students in this import list already exist in Batch "${resolvedBatch}".`
          : `Semua pelajar dalam senarai import ini telah wujud dalam Batch "${resolvedBatch}".`
      );
      setShowImportModal(false);
      return;
    }

    // Ensure the selected/new batch is stored in batchesList and active
    const nextBatchesList = normalizeUniqueStringList(instructor.batchesList, resolvedBatch);
    const updatedInstructor: InstructorSettings = {
      ...instructor,
      batchName: resolvedBatch,
      batchesList: nextBatchesList,
    };
    const batchChanged =
      instructor.batchName.trim().toUpperCase() !== resolvedBatch.toUpperCase();
    handleUpdateInstructor(updatedInstructor);

    const token = getAccessToken();
    if (token && batchChanged && updatedInstructor.pdfFolderMode === 'auto') {
      syncDriveFolderData(token, updatedInstructor, activeModule);
    }

    if (token && sheetMeta) {
      setIsImportingStudents(true);
      try {
        await appendStudents(token, sheetMeta, uniqueToAdd);
        const refreshedStudents = await listStudents(token, sheetMeta);
        setStudents(refreshedStudents);
        setShowImportModal(false);
        showToast(
          'success',
          language === 'en'
            ? `${uniqueToAdd.length} students imported to Batch "${resolvedBatch}" and saved to Google Sheets.`
            : `${uniqueToAdd.length} pelajar berjaya diimport ke Batch "${resolvedBatch}" dan disimpan ke Google Sheets.`
        );
      } catch (err: any) {
        if (err?.code === 401) {
          clearAccessToken();
          setAccessToken(null);
        }
        showToast('error', err?.message || 'Gagal mengimport senarai pelajar.');
      } finally {
        setIsImportingStudents(false);
      }
    } else {
      const now = new Date().toISOString();
      const added: StudentRosterItem[] = uniqueToAdd.map((item, idx) => ({
        id: `STU-LOCAL-${Date.now()}-${idx}`,
        nama: item.nama,
        noKp: item.noKp,
        ndp: item.ndp || '',
        batchName: resolvedBatch,
        createdAt: now,
      }));
      const nextStudents = [...students, ...added];
      setStudents(nextStudents);
      saveToStorage(STORAGE_LOCAL_STUDENTS_KEY, nextStudents);
      setShowImportModal(false);
      showToast(
        'success',
        language === 'en'
          ? `${added.length} students added to droplist for Batch "${resolvedBatch}".`
          : `${added.length} pelajar dimasukkan ke senarai droplist bagi Batch "${resolvedBatch}".`
      );
    }
  };

  const handleDeleteStudent = (student: StudentRosterItem) => {
    const token = getAccessToken();
    if (token && sheetMeta && student.sheetRowNumber) {
      setPendingConfirm({
        title:
          language === 'en'
            ? 'Delete Student from Droplist?'
            : 'Padam Pelajar daripada Senarai Droplist?',
        description:
          language === 'en'
            ? `Delete "${student.nama}" (${student.noKp || '-'}) from Senarai_Pelajar in Google Sheets?`
            : `Adakah anda pasti mahu memadam "${student.nama}" (${student.noKp || '-'}) daripada tab Senarai_Pelajar dalam Google Sheets?`,
        confirmLabel: language === 'en' ? 'Delete Student' : 'Padam Pelajar',
        variant: 'danger',
        action: async () => {
          await deleteStudentRow(token, sheetMeta, student.sheetRowNumber!);
          const refreshed = await listStudents(token, sheetMeta);
          setStudents(refreshed);
          showToast(
            'success',
            language === 'en'
              ? `Student "${student.nama}" removed.`
              : `Pelajar "${student.nama}" dipadam daripada senarai.`
          );
        },
      });
      return;
    }

    setPendingConfirm({
      title:
        language === 'en'
          ? 'Delete Student from Local List?'
          : 'Padam Pelajar daripada Senarai Tempatan?',
      description:
        language === 'en'
          ? `Delete "${student.nama}" (${student.noKp || '-'}) from local droplist?`
          : `Adakah anda pasti mahu memadam "${student.nama}" (${student.noKp || '-'}) daripada senarai droplist tempatan?`,
      confirmLabel: language === 'en' ? 'Delete Student' : 'Padam Pelajar',
      variant: 'danger',
      action: () => {
        const nextStudents = students.filter((s) => s.id !== student.id);
        setStudents(nextStudents);
        saveToStorage(STORAGE_LOCAL_STUDENTS_KEY, nextStudents);
        showToast(
          'success',
          language === 'en'
            ? `Student "${student.nama}" removed.`
            : `Pelajar "${student.nama}" dipadam daripada senarai.`
        );
      },
    });
  };

  const handleDeleteStudentsBulk = (
    targetStudents: StudentRosterItem[],
    scopeLabel: string,
    onCleared?: () => void
  ) => {
    if (targetStudents.length === 0) return;
    const count = targetStudents.length;
    const previewNames = targetStudents
      .slice(0, 4)
      .map((s) => s.nama)
      .join(', ');
    const moreText =
      count > 4
        ? language === 'en'
          ? ` and ${count - 4} more`
          : ` dan ${count - 4} lagi`
        : '';

    const token = getAccessToken();
    const sheetRows = targetStudents
      .map((s) => s.sheetRowNumber)
      .filter((n): n is number => typeof n === 'number' && n >= 2);

    if (token && sheetMeta && sheetRows.length > 0) {
      setPendingConfirm({
        title:
          language === 'en'
            ? `Delete ${count} Student(s) (${scopeLabel})?`
            : `Padam ${count} Pelajar (${scopeLabel})?`,
        description:
          language === 'en'
            ? `Permanently delete ${count} student(s) (${previewNames}${moreText}) from Senarai_Pelajar in Google Sheets? This action cannot be undone.`
            : `Adakah anda pasti mahu memadam ${count} pelajar (${previewNames}${moreText}) daripada tab Senarai_Pelajar dalam Google Sheets? Tindakan ini tidak boleh dibatalkan.`,
        confirmLabel:
          language === 'en' ? `Delete ${count} Student(s)` : `Padam ${count} Pelajar`,
        variant: 'danger',
        action: async () => {
          await deleteStudentRows(token, sheetMeta, sheetRows);
          const refreshed = await listStudents(token, sheetMeta);
          setStudents(refreshed);
          saveToStorage(STORAGE_LOCAL_STUDENTS_KEY, refreshed);
          onCleared?.();
          showToast(
            'success',
            language === 'en'
              ? `${count} student(s) removed from "${scopeLabel}".`
              : `${count} pelajar berjaya dipadam (${scopeLabel}).`
          );
        },
      });
      return;
    }

    setPendingConfirm({
      title:
        language === 'en'
          ? `Delete ${count} Student(s) (${scopeLabel})?`
          : `Padam ${count} Pelajar (${scopeLabel})?`,
      description:
        language === 'en'
          ? `Permanently delete ${count} student(s) (${previewNames}${moreText}) from the local droplist?`
          : `Adakah anda pasti mahu memadam ${count} pelajar (${previewNames}${moreText}) daripada senarai droplist tempatan?`,
      confirmLabel:
        language === 'en' ? `Delete ${count} Student(s)` : `Padam ${count} Pelajar`,
      variant: 'danger',
      action: () => {
        const removeIds = new Set(targetStudents.map((s) => s.id));
        const nextStudents = students.filter((s) => !removeIds.has(s.id));
        setStudents(nextStudents);
        saveToStorage(STORAGE_LOCAL_STUDENTS_KEY, nextStudents);
        onCleared?.();
        showToast(
          'success',
          language === 'en'
            ? `${count} student(s) removed from "${scopeLabel}".`
            : `${count} pelajar berjaya dipadam (${scopeLabel}).`
        );
      },
    });
  };

  const openPostSavePopup = (
    savedPayload: AssessmentFormState,
    updatedRecords: SavedAssessmentSummary[],
    isUpdate: boolean,
    driveFolderUrl?: string
  ) => {
    const calc = calculateAssessmentScores(savedPayload);
    const activeBatchName = (savedPayload.batchName || instructor.batchName || '').trim();
    const normBatch = activeBatchName.toUpperCase();
    const batchRoster = normBatch
      ? students.filter((s) => (s.batchName || '').trim().toUpperCase() === normBatch)
      : students;

    const modScope =
      modules.find((m) => m.id === savedPayload.moduleId) ||
      activeModule || {
        id: savedPayload.moduleId || '',
        groupName: savedPayload.moduleGroupName,
        code: savedPayload.moduleCode || '',
        name: savedPayload.moduleName || '',
        semester: savedPayload.moduleSemester || 1,
      };

    const savedNoKp = (savedPayload.candidate.noKp || '').trim();
    const savedNama = (savedPayload.candidate.namaCalon || '').trim().toUpperCase();

    const remainingStudents = batchRoster.filter((stu) => {
      const isJustSavedStudent =
        stu.id === savedPayload.candidate.studentId ||
        (savedNoKp.length > 0 && stu.noKp.trim() === savedNoKp) ||
        stu.nama.trim().toUpperCase() === savedNama;
      if (isJustSavedStudent) return false;
      return !updatedRecords.some((r) =>
        doesRecordMatchStudentAndModule(r, stu, modScope, activeBatchName)
      );
    });

    const modLabelParts = [
      modScope.semester ? `SEM ${modScope.semester}` : '',
      modScope.groupName || '',
      [modScope.code, modScope.name].filter(Boolean).join(' — '),
    ].filter(Boolean);

    setSaveSuccessPopup({
      isUpdate,
      candidateName: savedPayload.candidate.namaCalon,
      totalMark: calc.totalMark,
      decision: calc.finalDecision,
      moduleLabel: modLabelParts.join(' · '),
      batchName: activeBatchName,
      totalBatchStudents: batchRoster.length,
      remainingStudents,
      driveFolderUrl,
    });
  };

  const executeSaveAssessment = async () => {
    const token = getAccessToken();
    if (!token || !sheetMeta) {
      const wasExistingLocal = records.some((r) => r.id === form.id);
      const payload: AssessmentFormState = {
        ...form,
        moduleGroupName: form.moduleGroupName || activeModule?.groupName,
        programName: instructor.program,
        batchName: instructor.batchName,
        moduleSemester: form.moduleSemester || activeModule?.semester || 1,
        updatedAt: new Date().toISOString(),
      };
      const localSummary = buildLocalSummaryFromForm(payload, 0);
      const existsIdx = records.findIndex((r) => r.id === payload.id);
      const nextRecords =
        existsIdx >= 0
          ? records.map((r, i) => (i === existsIdx ? localSummary : r))
          : [localSummary, ...records];
      setRecords(nextRecords);
      saveToStorage(STORAGE_LOCAL_RECORDS_KEY, nextRecords);
      setForm(payload);
      showToast(
        'success',
        language === 'en'
          ? `Assessment record for "${payload.candidate.namaCalon}" saved locally.`
          : `Rekod penilaian "${payload.candidate.namaCalon}" disimpan secara tempatan.`
      );
      openPostSavePopup(payload, nextRecords, wasExistingLocal);
      return;
    }

    setIsSaving(true);
    try {
      const payload: AssessmentFormState = {
        ...form,
        moduleGroupName: form.moduleGroupName || activeModule?.groupName,
        programName: instructor.program,
        batchName: instructor.batchName,
        moduleSemester: form.moduleSemester || activeModule?.semester || 1,
        createdByEmail: user?.email || form.createdByEmail,
        createdByName: user?.displayName || form.createdByName,
        updatedAt: new Date().toISOString(),
      };

      const isUpdate = Boolean(payload.sheetRowNumber);
      if (payload.sheetRowNumber) {
        await updateAssessmentRow(token, sheetMeta, payload.sheetRowNumber, payload);
      } else {
        const insertedRow = await appendAssessment(token, sheetMeta, payload);
        payload.sheetRowNumber = insertedRow || undefined;
        setForm(payload);
      }

      const refreshed = await listAssessments(token, sheetMeta);
      setRecords(refreshed);

      let uploadedFolderUrl: string | undefined;
      try {
        const targetMod = modules.find((m) => m.id === payload.moduleId) || activeModule;
        const folderArgs = getConfiguredDriveFolderArgs(instructor);
        const folder = await resolveTargetPdfDriveFolder(token, {
          mode: instructor.pdfFolderMode,
          programName: instructor.program,
          ...folderArgs,
          batchName: instructor.batchName,
          semester: payload.moduleSemester || targetMod?.semester,
          moduleGroupName: payload.moduleGroupName || targetMod?.groupName,
          moduleCode: payload.moduleCode || targetMod?.code,
          moduleName: payload.moduleName || targetMod?.name,
          manualFolderIdOrUrl: instructor.manualDriveFolderId,
          manualFolderName: instructor.manualDriveFolderName,
        });
        setDriveFolder(folder);
        setDriveError(null);
        uploadedFolderUrl = folder.webViewLink;

        const safeCandidateName = (payload.candidate.namaCalon || 'Calon')
          .trim()
          .replace(/[^a-zA-Z0-9_-]+/g, '_');
        const safeKp = (payload.candidate.noKp || '')
          .trim()
          .replace(/[^a-zA-Z0-9_-]+/g, '');
        const candidatePdfName = safeKp
          ? `PKK_${safeCandidateName}_${safeKp}.pdf`
          : `PKK_${safeCandidateName}.pdf`;

        const scopedSummaryRecords = filterRecordsForModuleScope(refreshed, targetMod);
        const safeModCode = (payload.moduleCode || targetMod?.code || 'MODUL')
          .trim()
          .replace(/[^a-zA-Z0-9_-]+/g, '_');
        const summaryPdfFilename = `Senarai_Penilaian_PKK_${safeModCode}.pdf`;

        const [candidatePdfBlob, summaryPdfBlob] = [
          buildAssessmentPDFBlob(payload),
          buildSummaryListPDFBlob(scopedSummaryRecords, modules, {
            programName: instructor.program,
            batchName: instructor.batchName,
            semester: payload.moduleSemester || targetMod?.semester,
            groupName: payload.moduleGroupName || targetMod?.groupName,
            moduleCode: payload.moduleCode || targetMod?.code,
            moduleName: payload.moduleName || targetMod?.name,
          }),
        ];

        await Promise.all([
          uploadPdfToDrive(token, folder.id, candidatePdfName, candidatePdfBlob),
          uploadPdfToDrive(token, folder.id, summaryPdfFilename, summaryPdfBlob),
        ]);

        const updatedFiles = await listPdfFilesInFolder(token, folder.id);
        setDriveFiles(updatedFiles);

        showToast(
          'success',
          language === 'en'
            ? `${
                isUpdate ? 'Record updated' : 'Record saved'
              } to Google Sheets & PDF uploaded to Drive folder "${folder.fullPath || folder.name}".`
            : `${
                isUpdate ? 'Rekod dikemaskini' : 'Rekod disimpan'
              } ke Google Sheets & fail PDF dimuat naik ke folder Drive "${folder.fullPath || folder.name}".`,
          folder.webViewLink,
          t.dashboard.driveFolderBtn
        );
      } catch (driveErr: any) {
        const dMsg = driveErr?.message || 'Gagal memuat naik PDF ke Google Drive.';
        setDriveError(dMsg);
        showToast(
          'error',
          language === 'en'
            ? `Saved to Google Sheets, but Drive PDF upload failed: ${dMsg}`
            : `Rekod disimpan di Google Sheets, tetapi muat naik PDF ke Google Drive gagal: ${dMsg}`
        );
      }

      openPostSavePopup(payload, refreshed, isUpdate, uploadedFolderUrl);
    } catch (err: any) {
      if (err?.code === 401) {
        clearAccessToken();
        setAccessToken(null);
      }
      showToast('error', err?.message || 'Gagal menyimpan rekod ke Google Sheets.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRequestSave = () => {
    if (!form.candidate.namaCalon.trim()) {
      showToast(
        'error',
        language === 'en'
          ? 'Please select a Candidate Name from the droplist first.'
          : 'Sila pilih Nama Calon daripada senarai droplist terlebih dahulu.'
      );
      return;
    }

    if (accessToken && sheetMeta && form.sheetRowNumber) {
      setPendingConfirm({
        title:
          language === 'en'
            ? 'Update Record in Google Sheets & Drive PDF?'
            : 'Kemaskini Rekod di Google Sheets & PDF Drive?',
        description:
          language === 'en'
            ? `Update assessment data for "${form.candidate.namaCalon}" (row ${form.sheetRowNumber}) in Google Sheets and update PDF in "${driveFolder?.fullPath || driveFolder?.name || 'PKK_PDF_Penilaian'}"?`
            : `Adakah anda pasti mahu mengemaskini data penilaian bagi "${form.candidate.namaCalon}" (baris ${form.sheetRowNumber}) dalam Google Sheets dan mengemaskini fail PDF dalam folder Google Drive "${driveFolder?.fullPath || driveFolder?.name || 'PKK_PDF_Penilaian'}"?`,
        confirmLabel: language === 'en' ? 'Yes, Update & Save PDF' : 'Ya, Kemaskini & Simpan PDF',
        variant: 'primary',
        action: executeSaveAssessment,
      });
    } else {
      executeSaveAssessment();
    }
  };

  const handleSyncPdfToDrive = async () => {
    const token = getAccessToken();
    if (!token) {
      showToast(
        'error',
        language === 'en'
          ? 'Please connect Google account first to upload to Drive.'
          : 'Sila sambungkan akaun Google terlebih dahulu untuk muat naik ke Drive.'
      );
      return;
    }
    setIsUploadingPdf(true);
    setDriveError(null);
    try {
      const folderArgs = getConfiguredDriveFolderArgs(instructor);
      const folder = await resolveTargetPdfDriveFolder(token, {
        mode: instructor.pdfFolderMode,
        programName: instructor.program,
        ...folderArgs,
        batchName: instructor.batchName,
        semester: activeModule?.semester,
        moduleGroupName: activeModule?.groupName,
        moduleCode: activeModule?.code,
        moduleName: activeModule?.name,
        manualFolderIdOrUrl: instructor.manualDriveFolderId,
        manualFolderName: instructor.manualDriveFolderName,
      });
      setDriveFolder(folder);

      const scopedSummaryRecords = filterRecordsForModuleScope(records, activeModule);
      const safeModCode = (activeModule?.code || 'MODUL')
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '_');
      const summaryPdfFilename = `Senarai_Penilaian_PKK_${safeModCode}.pdf`;
      const summaryPdfBlob = buildSummaryListPDFBlob(scopedSummaryRecords, modules, {
        programName: instructor.program,
        batchName: instructor.batchName,
        semester: activeModule?.semester,
        groupName: activeModule?.groupName,
        moduleCode: activeModule?.code,
        moduleName: activeModule?.name,
      });
      await uploadPdfToDrive(token, folder.id, summaryPdfFilename, summaryPdfBlob);
      const updatedFiles = await listPdfFilesInFolder(token, folder.id);
      setDriveFiles(updatedFiles);
      showToast(
        'success',
        language === 'en'
          ? `${summaryPdfFilename} uploaded to Drive folder "${folder.fullPath || folder.name}".`
          : `Fail ${summaryPdfFilename} berjaya dimuat naik ke folder Drive "${folder.fullPath || folder.name}".`,
        folder.webViewLink,
        t.dashboard.driveFolderBtn
      );
    } catch (err: any) {
      if (err?.code === 401) {
        clearAccessToken();
        setAccessToken(null);
      }
      const msg = err?.message || 'Gagal memuat naik fail PDF ke Google Drive.';
      setDriveError(msg);
      showToast('error', msg);
    } finally {
      setIsUploadingPdf(false);
    }
  };

  const handleExportSummaryGoogleSheet = async (
    targetRecords: SavedAssessmentSummary[],
    context?: {
      programName?: string;
      batchName?: string;
      semester?: SemesterNumber;
      groupName?: string;
      moduleCode?: string;
      moduleName?: string;
    }
  ) => {
    const token = getAccessToken();
    if (!token) {
      showToast(
        'error',
        language === 'en'
          ? 'Please connect your Google account first to export directly to Google Sheets.'
          : 'Sila sambungkan akaun Google terlebih dahulu untuk mengeksport terus ke Google Sheets.'
      );
      return;
    }
    setIsExportingSheet(true);
    try {
      let targetFolderId = driveFolder?.id;
      if (!targetFolderId) {
        const folderArgs = getConfiguredDriveFolderArgs(instructor);
        const resolvedFolder = await resolveTargetPdfDriveFolder(token, {
          mode: instructor.pdfFolderMode,
          programName: instructor.program,
          ...folderArgs,
          batchName: instructor.batchName,
          semester: context?.semester || activeModule?.semester,
          moduleGroupName: context?.groupName || activeModule?.groupName,
          moduleCode: context?.moduleCode || activeModule?.code,
          moduleName: context?.moduleName || activeModule?.name,
          manualFolderIdOrUrl: instructor.manualDriveFolderId,
          manualFolderName: instructor.manualDriveFolderName,
        });
        targetFolderId = resolvedFolder.id;
        setDriveFolder(resolvedFolder);
      }

      const exported = await exportSummaryToGoogleSheet(token, targetRecords, modules, {
        targetFolderId,
        context,
      });
      showToast(
        'success',
        language === 'en'
          ? `Google Sheet "${exported.title}" generated (${exported.sheetCount} tab(s), separated per Module & Sub-Module).`
          : `Datasheet Google Sheets "${exported.title}" berjaya dijana (${exported.sheetCount} tab mengikut setiap Modul & Sub-Modul).`,
        exported.spreadsheetUrl,
        t.database.openSheetsBtn
      );
    } catch (err: any) {
      if (err?.code === 401) {
        clearAccessToken();
        setAccessToken(null);
      }
      showToast(
        'error',
        err?.message ||
          (language === 'en'
            ? 'Failed to generate Google Sheet datasheet.'
            : 'Gagal menjana datasheet Google Sheets.')
      );
    } finally {
      setIsExportingSheet(false);
    }
  };

  const handleDeleteDriveFile = (file: UploadedDriveFileInfo) => {
    const token = getAccessToken();
    if (!token) {
      showToast(
        'error',
        language === 'en'
          ? 'Google session inactive. Please reconnect your Google account.'
          : 'Sesi Google tidak aktif. Sila sambungkan semula akaun Google.'
      );
      return;
    }
    setPendingConfirm({
      title: language === 'en' ? 'Delete PDF File from Drive?' : 'Padam Fail PDF dari Google Drive?',
      description:
        language === 'en'
          ? `Are you sure you want to delete "${file.name}" from Google Drive?`
          : `Adakah anda pasti mahu memadam fail "${file.name}" daripada folder Google Drive?`,
      confirmLabel: language === 'en' ? 'Delete PDF' : 'Padam Fail PDF',
      variant: 'danger',
      action: async () => {
        await deleteDriveFile(token, file.id);
        if (driveFolder) {
          const updated = await listPdfFilesInFolder(token, driveFolder.id);
          setDriveFiles(updated);
        } else {
          setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
        }
        showToast(
          'success',
          language === 'en'
            ? `File "${file.name}" deleted from Google Drive.`
            : `Fail "${file.name}" telah dipadam dari Google Drive.`
        );
      },
    });
  };

  const handleDeleteRecord = (rec: SavedAssessmentSummary) => {
    const token = getAccessToken();
    if (token && sheetMeta && rec.sheetRowNumber > 0) {
      setPendingConfirm({
        title: language === 'en' ? 'Delete Assessment Record?' : 'Padam Rekod Penilaian?',
        description:
          language === 'en'
            ? `Permanently delete record for "${rec.namaCalon}" (${rec.noKp}) at row ${rec.sheetRowNumber} from Google Sheets "${sheetMeta.title}"?`
            : `Tindakan ini akan memadam rekod calon "${rec.namaCalon}" (${rec.noKp}) pada baris ${rec.sheetRowNumber} secara kekal daripada Google Sheets "${sheetMeta.title}".`,
        confirmLabel: language === 'en' ? 'Delete Record' : 'Padam Rekod',
        variant: 'danger',
        action: async () => {
          await deleteAssessmentRow(token, sheetMeta, rec.sheetRowNumber);
          if (form.id === rec.id) {
            setForm((prev) => ({ ...prev, sheetRowNumber: undefined }));
          }
          const refreshed = await listAssessments(token, sheetMeta);
          setRecords(refreshed);
          showToast(
            'success',
            language === 'en'
              ? `Record "${rec.namaCalon}" deleted from Google Sheets.`
              : `Rekod "${rec.namaCalon}" telah dipadam dari Google Sheets.`
          );
        },
      });
      return;
    }

    setPendingConfirm({
      title:
        language === 'en' ? 'Delete Local Assessment Record?' : 'Padam Rekod Penilaian Tempatan?',
      description:
        language === 'en'
          ? `Delete record for "${rec.namaCalon}" (${rec.noKp || '-'}) from local storage?`
          : `Adakah anda pasti mahu memadam rekod calon "${rec.namaCalon}" (${rec.noKp || '-'}) daripada storan tempatan?`,
      confirmLabel: language === 'en' ? 'Delete Record' : 'Padam Rekod',
      variant: 'danger',
      action: () => {
        const nextRecords = records.filter((r) => r.id !== rec.id);
        setRecords(nextRecords);
        saveToStorage(STORAGE_LOCAL_RECORDS_KEY, nextRecords);
        showToast(
          'success',
          language === 'en'
            ? `Record "${rec.namaCalon}" deleted.`
            : `Rekod "${rec.namaCalon}" telah dipadam.`
        );
      },
    });
  };

  const handleOpenRecord = (rec: SavedAssessmentSummary) => {
    if (rec.formState) {
      setForm({
        ...rec.formState,
        sheetRowNumber: rec.sheetRowNumber,
        evaluator: {
          ...rec.formState.evaluator,
          ulasanMode: resolveUlasanMode(rec.formState.evaluator),
          ulasan: rec.formState.evaluator?.ulasan?.trim() || '-',
        },
      });
      setActiveTab('form');
      showToast(
        'success',
        language === 'en'
          ? `Record "${rec.namaCalon}" opened for review or editing.`
          : `Rekod "${rec.namaCalon}" dibuka untuk semakan atau suntingan.`
      );
    } else {
      showToast(
        'error',
        language === 'en'
          ? 'Detailed sub-module data not found for this record.'
          : 'Data struktur sub-modul terperinci tidak ditemui pada rekod ini.'
      );
    }
  };

  const handlePrintForm = (target?: AssessmentFormState) => {
    if (target) {
      setPrintOverrideForm(target);
      setTimeout(() => {
        window.print();
      }, 80);
    } else {
      setPrintOverrideForm(null);
      setTimeout(() => {
        window.print();
      }, 40);
    }
  };

  const handleConnectSheetId = (idOrUrl: string) => {
    const token = getAccessToken();
    if (!token) {
      showToast(
        'error',
        language === 'en'
          ? 'Please connect Google account first via Sign in with Google.'
          : 'Sila sambungkan akaun Google terlebih dahulu melalui butang Sign in with Google.'
      );
      return;
    }
    const match = idOrUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    const extractedId = match ? match[1] : idOrUrl.trim();
    syncSpreadsheetData(token, extractedId);
  };

  const handleCreateNewSheet = () => {
    const token = getAccessToken();
    if (!token) {
      showToast(
        'error',
        language === 'en'
          ? 'Please connect Google account first.'
          : 'Sila sambungkan akaun Google terlebih dahulu melalui butang Sign in with Google.'
      );
      return;
    }
    setPendingConfirm({
      title: language === 'en' ? 'Create New Google Sheet?' : 'Cipta Fail Google Sheets Baharu?',
      description:
        language === 'en'
          ? 'This will create a new Google Sheet named "PKK_Penilaian_Prestasi_DB" in your Google Drive and set it as active database.'
          : 'Aplikasi akan mencipta fail Google Sheets baharu bernama "PKK_Penilaian_Prestasi_DB" dalam Google Drive anda dan menukarnya sebagai pangkalan data aktif.',
      confirmLabel: language === 'en' ? 'Create New Sheet' : 'Cipta Fail Baharu',
      variant: 'primary',
      action: async () => {
        const meta = await createDatabaseSpreadsheet(token);
        localStorage.setItem(STORAGE_SHEET_ID_KEY, meta.spreadsheetId);
        setSheetMeta(meta);
        setSyncError(null);
        setRecords([]);
        setStudents([]);
        await syncDriveFolderData(token);
        showToast(
          'success',
          language === 'en'
            ? `New database "${meta.title}" created.`
            : `Pangkalan data baharu "${meta.title}" berjaya dicipta.`
        );
      },
    });
  };

  const handleRequestResetTemplate = () => {
    setPendingConfirm({
      title:
        language === 'en'
          ? 'Reset to Original Lampiran 1 Criteria?'
          : 'Set Semula ke Kriteria Asal Lampiran 1?',
      description:
        language === 'en'
          ? 'All unsaved custom sub-modules will be replaced with original Lampiran 1 criteria (2.1 to 5.1) and current form scores will be cleared.'
          : 'Semua sub-modul tambahan yang belum disimpan akan digantikan semula dengan struktur asal Lampiran 1 (2.1 hingga 5.1) dan markah borang semasa akan dikosongkan.',
      confirmLabel: language === 'en' ? 'Reset' : 'Set Semula',
      variant: 'danger',
      action: () => {
        const defaultSecs = cloneSections(DEFAULT_SECTIONS);
        setForm((prev) => ({
          ...prev,
          sections: defaultSecs,
        }));
        if (activeModule) {
          const updatedModules = modules.map((m) =>
            m.id === activeModule.id
              ? { ...m, sections: cloneSections(DEFAULT_SECTIONS), updatedAt: new Date().toISOString() }
              : m
          );
          setModules(updatedModules);
          saveToStorage(STORAGE_MODULES_KEY, updatedModules);
        }
        showToast(
          'success',
          language === 'en'
            ? 'Form reset to original Lampiran 1 structure.'
            : 'Borang ditetapkan semula kepada struktur asal Lampiran 1.'
        );
      },
    });
  };

  const handleNewForm = () => {
    setForm(
      createNewAssessment(
        instructor.namaPengajar,
        user?.email || '',
        user?.displayName || '',
        activeModule?.sections,
        activeModule
          ? {
              id: activeModule.id,
              groupName: activeModule.groupName,
              code: activeModule.code,
              name: activeModule.name,
              semester: activeModule.semester,
            }
          : undefined,
        instructor.passingThreshold,
        instructor.tandatangan,
        instructor.batchName,
        instructor.program,
        instructor.tarikhPenilaian
      )
    );
    setActiveTab('form');
  };

  const handleConfirmProceed = async () => {
    if (!pendingConfirm) return;
    setIsConfirmBusy(true);
    try {
      await pendingConfirm.action();
      setPendingConfirm(null);
    } catch (err: any) {
      showToast('error', err?.message || 'Operasi gagal dilaksanakan.');
    } finally {
      setIsConfirmBusy(false);
    }
  };

  const isAuthenticatedWithToken = Boolean(user && accessToken);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Screen Workspace (Hidden during print) */}
      <div className="no-print">
        {/* Strict 3-Zone Top Bar Contract */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
            {/* Zone 1: Single-line Brand Wordmark */}
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              {t.brand}
            </button>

            {/* Zone 2: Clean Single-Line Nav Links */}
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
              {(
                [
                  { id: 'home', label: t.nav.home },
                  { id: 'form', label: t.nav.form },
                  { id: 'preview', label: t.nav.preview },
                  { id: 'dashboard', label: t.nav.dashboard },
                  { id: 'database', label: t.nav.database },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`border-b-2 py-5 transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === item.id
                      ? 'border-blue-700 text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {/* Zone 3: Install App + Language Switcher + Google Account Action */}
            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton lang={language} />
              <div
                className="inline-flex items-center rounded-md border border-slate-300 bg-slate-50 p-0.5 text-xs font-semibold"
                role="group"
                aria-label="Language switcher"
              >
                <Languages className="mx-1.5 h-3.5 w-3.5 text-slate-500 hidden sm:block" />
                <button
                  type="button"
                  onClick={() => handleLanguageChange('ms')}
                  className={`rounded px-2 py-1 text-[11px] font-bold transition-colors ${
                    language === 'ms'
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  BM
                </button>
                <button
                  type="button"
                  onClick={() => handleLanguageChange('en')}
                  className={`rounded px-2 py-1 text-[11px] font-bold transition-colors ${
                    language === 'en'
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  EN
                </button>
              </div>

              {isAuthenticatedWithToken ? (
                <div className="flex items-center gap-2.5">
                  <span className="hidden lg:inline max-w-[140px] truncate text-xs font-medium text-slate-600">
                    {user?.displayName || user?.email}
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t.auth.logout}</span>
                  </button>
                </div>
              ) : user ? (
                <div className="flex items-center gap-2">
                  <span className="hidden lg:inline max-w-[120px] truncate text-xs font-medium text-slate-600">
                    {user.displayName || user.email}
                  </span>
                  <button
                    type="button"
                    onClick={handleLogin}
                    disabled={isLoggingIn}
                    className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isLoggingIn
                      ? t.auth.connecting
                      : language === 'en'
                        ? 'Reconnect Drive'
                        : 'Sambung Drive'}
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title={t.auth.logout}
                    aria-label={t.auth.logout}
                    className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50 shrink-0"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={isLoggingIn}
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {isLoggingIn ? t.auth.connecting : t.auth.connect}
                </button>
              )}
            </div>
          </div>

          {/* Mobile Tab Bar */}
          <div className="flex items-center gap-3 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden">
            {(
              [
                { id: 'home', label: t.nav.homeShort },
                { id: 'form', label: t.nav.formShort },
                { id: 'preview', label: t.nav.previewShort },
                { id: 'dashboard', label: t.nav.dashboardShort },
                { id: 'database', label: t.nav.databaseShort },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        {/* Toast Notification */}
        {toast && (
          <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6 lg:px-8">
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
                toast.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {toast.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                )}
                <span>{toast.message}</span>
              </div>
              <div className="flex items-center gap-3">
                {toast.linkUrl && (
                  <a
                    href={toast.linkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                  >
                    <span>{toast.linkLabel || 'Buka Pautan'}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="rounded p-1 hover:bg-black/5"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main>
          {activeTab === 'home' && (
            <TeacherHomeView
              lang={language}
              instructor={instructor}
              modules={modules}
              activeModuleId={activeModule?.id || ''}
              selectedSemesterTab={selectedSemesterTab}
              onSelectSemesterTab={setSelectedSemesterTab}
              students={students}
              records={records}
              isGoogleConnected={Boolean(isAuthenticatedWithToken && sheetMeta)}
              sheetTitle={sheetMeta?.title}
              onUpdateInstructor={handleUpdateInstructor}
              onSelectProgram={handleSelectProgram}
              onOpenCreateProgram={handleOpenCreateProgram}
              onDeleteProgram={handleDeleteProgram}
              onSelectBatch={handleSelectBatch}
              onOpenCreateBatch={handleOpenCreateBatch}
              onDeleteBatch={handleDeleteBatch}
              onSelectModule={handleSelectModule}
              onAddModule={handleAddModule}
              onUpdateModule={handleUpdateModule}
              onRenameModuleGroup={handleRenameModuleGroup}
              onUpdateModuleSections={handleUpdateModuleSections}
              onDeleteModule={handleDeleteModule}
              onStartAssessment={handleStartAssessment}
              onOpenAutoGenerate={handleOpenAutoGenerate}
              onOpenImportStudents={() => setShowImportModal(true)}
              onGoToDashboard={() => setActiveTab('dashboard')}
              onGoToDatabase={() => setActiveTab('database')}
            />
          )}

          {activeTab === 'form' && (
            <AssessmentFormView
              lang={language}
              form={form}
              activeModule={activeModule}
              activeBatch={instructor.batchName}
              students={students}
              savedRecords={records}
              studentFilterMode={studentFilterMode}
              onChangeStudentFilterMode={setStudentFilterMode}
              focusStudentListSignal={focusStudentListSignal}
              onChange={handleFormChange}
              onSelectStudent={handleSelectStudent}
              onOpenImportStudents={() => setShowImportModal(true)}
              onOpenAutoGenerate={() =>
                handleOpenAutoGenerate({
                  mode: 'addSub',
                  semester: activeModule?.semester || selectedSemesterTab,
                  groupName: activeModule?.groupName,
                  targetModuleId: activeModule?.id,
                })
              }
              onSaveToSheets={handleRequestSave}
              onPrint={() => handlePrintForm()}
              onExportPDF={() => exportAssessmentToPDF(form)}
              onOpenPreview={() => setActiveTab('preview')}
              onNewForm={handleNewForm}
              onRequestResetTemplate={handleRequestResetTemplate}
              isSaving={isSaving}
              isSheetConnected={Boolean(isAuthenticatedWithToken && sheetMeta)}
            />
          )}

          {activeTab === 'preview' && (
            <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab('form')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{t.preview.backToForm}</span>
                  </button>
                  <div>
                    <h1 className="text-lg font-bold text-slate-900">{t.preview.title}</h1>
                    <p className="text-xs text-slate-500">{t.preview.subtitle}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handlePrintForm()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Printer className="h-4 w-4" />
                    <span>{t.preview.printNow}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportAssessmentToPDF(form)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    <FileDown className="h-4 w-4" />
                    <span>{t.preview.exportPdf}</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-300 bg-slate-200/70 p-4 sm:p-8">
                <div className="mx-auto w-fit shadow-lg">
                  <PrintFormSheet form={form} />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              lang={language}
              records={records}
              modules={modules}
              currentBatch={instructor.batchName}
              savedBatches={instructor.batchesList}
              activeSections={activeModule?.sections}
              driveFolderUrl={driveFolder?.webViewLink}
              isLoading={isSyncing}
              isExportingSheet={isExportingSheet}
              error={syncError}
              onRefresh={() => {
                if (accessToken) {
                  syncSpreadsheetData(accessToken, sheetMeta?.spreadsheetId);
                } else {
                  setRecords(
                    loadFromStorage<SavedAssessmentSummary[]>(STORAGE_LOCAL_RECORDS_KEY, [])
                  );
                  showToast(
                    'success',
                    language === 'en'
                      ? 'Local records refreshed.'
                      : 'Paparan rekod tempatan dikemaskini.'
                  );
                }
              }}
              onExportSummaryPDF={(filtered) =>
                exportSummaryListToPDF(filtered, modules, {
                  programName: instructor.program,
                  batchName: instructor.batchName,
                })
              }
              onExportSummaryXlsx={(filtered) =>
                exportSummaryListToXlsx(filtered, modules, {
                  programName: instructor.program,
                  batchName: instructor.batchName,
                })
              }
              onExportSummaryGoogleSheet={(filtered) =>
                handleExportSummaryGoogleSheet(filtered, {
                  programName: instructor.program,
                  batchName: instructor.batchName,
                })
              }
              onOpenRecord={handleOpenRecord}
              onExportRecordPDF={(rec) => {
                if (rec.formState) {
                  exportAssessmentToPDF(rec.formState);
                } else {
                  showToast(
                    'error',
                    language === 'en'
                      ? 'Detailed form data unavailable for this record.'
                      : 'Data terperinci borang tidak tersedia untuk rekod ini.'
                  );
                }
              }}
              onPrintRecord={(rec) => {
                if (rec.formState) {
                  handlePrintForm(rec.formState);
                } else {
                  showToast(
                    'error',
                    language === 'en'
                      ? 'Detailed form data unavailable for printing.'
                      : 'Data terperinci borang tidak tersedia untuk dicetak.'
                  );
                }
              }}
              onDeleteRecord={handleDeleteRecord}
              onCreateNew={handleNewForm}
            />
          )}

          {activeTab === 'database' && (
            <DatabaseView
              lang={language}
              isGoogleConnected={isAuthenticatedWithToken}
              isLoggingIn={isLoggingIn}
              userEmail={user?.email}
              onGoogleLogin={handleLogin}
              instructor={instructor}
              activeModule={activeModule}
              onUpdateInstructor={handleUpdateInstructor}
              onSelectProgram={handleSelectProgram}
              onOpenCreateProgram={handleOpenCreateProgram}
              onDeleteProgram={handleDeleteProgram}
              onSelectBatch={handleSelectBatch}
              onOpenCreateBatch={handleOpenCreateBatch}
              onDeleteBatch={handleDeleteBatch}
              driveFoldersList={driveFoldersList}
              isLoadingFolders={isLoadingFolders}
              onLoadDriveFolders={handleLoadDriveFolders}
              onApplyFolderSettings={handleApplyFolderSettings}
              sheetMeta={sheetMeta}
              driveFolder={driveFolder}
              driveFiles={driveFiles}
              records={records}
              students={students}
              isBusy={isSyncing}
              isUploadingPdf={isUploadingPdf}
              isExportingSheet={isExportingSheet}
              syncError={syncError}
              driveError={driveError}
              onConnectSheetId={handleConnectSheetId}
              onCreateNewSheet={handleCreateNewSheet}
              onSyncPdfToDrive={handleSyncPdfToDrive}
              onDownloadSummaryPdf={() =>
                exportSummaryListToPDF(filterRecordsForModuleScope(records, activeModule), modules, {
                  programName: instructor.program,
                  batchName: instructor.batchName,
                  semester: activeModule?.semester,
                  groupName: activeModule?.groupName,
                  moduleCode: activeModule?.code,
                  moduleName: activeModule?.name,
                })
              }
              onDownloadSummaryXlsx={() =>
                exportSummaryListToXlsx(filterRecordsForModuleScope(records, activeModule), modules, {
                  programName: instructor.program,
                  batchName: instructor.batchName,
                  semester: activeModule?.semester,
                  groupName: activeModule?.groupName,
                  moduleCode: activeModule?.code,
                  moduleName: activeModule?.name,
                })
              }
              onExportSummaryGoogleSheet={() =>
                handleExportSummaryGoogleSheet(filterRecordsForModuleScope(records, activeModule), {
                  programName: instructor.program,
                  batchName: instructor.batchName,
                  semester: activeModule?.semester,
                  groupName: activeModule?.groupName,
                  moduleCode: activeModule?.code,
                  moduleName: activeModule?.name,
                })
              }
              onDeleteDriveFile={handleDeleteDriveFile}
              onOpenImportStudents={() => setShowImportModal(true)}
              onDeleteStudent={handleDeleteStudent}
              onDeleteStudentsBulk={handleDeleteStudentsBulk}
              onRefreshAll={() =>
                accessToken &&
                syncSpreadsheetData(accessToken, sheetMeta?.spreadsheetId)
              }
            />
          )}
        </main>
      </div>

      {/* Dedicated Print-Only Container matching exact Lampiran 1 A4 layout */}
      <div className="hidden print-only-container">
        <PrintFormSheet form={printOverrideForm || form} />
      </div>

      {/* Auto Generate Digital Form From File Modal */}
      <AutoGenerateModuleModal
        open={showAutoGenModal}
        lang={language}
        modules={modules}
        activeModule={activeModule}
        defaultSemester={selectedSemesterTab}
        initialPlacement={autoGenPreset}
        existingGroups={Array.from(
          new Set(modules.map((m) => (m.groupName || '').trim()).filter(Boolean))
        )}
        accessToken={accessToken}
        isLoggingIn={isLoggingIn}
        onGoogleLogin={handleLogin}
        onClose={() => {
          setShowAutoGenModal(false);
          setAutoGenPreset(null);
        }}
        onApplyGeneratedModule={handleApplyGeneratedModule}
      />

      {/* Import Student Roster Modal */}
      <ImportStudentsModal
        open={showImportModal}
        lang={language}
        isBusy={isImportingStudents}
        existingCount={students.length}
        availableBatches={instructor.batchesList || [instructor.batchName]}
        defaultBatch={instructor.batchName}
        onClose={() => !isImportingStudents && setShowImportModal(false)}
        onImport={handleImportStudents}
      />

      {/* Create / Configure Program & Drive Folder Modal */}
      <CreateProgramModal
        open={showCreateProgramModal}
        lang={language}
        accessToken={accessToken}
        isLoggingIn={isLoggingIn}
        onGoogleLogin={handleLogin}
        existingProgram={editingProgramConfig}
        onClose={() => {
          setShowCreateProgramModal(false);
          setEditingProgramConfig(null);
        }}
        onSubmit={handleSaveProgramConfig}
      />

      {/* Create / Configure Batch (Mandatory Name List + Folder) Modal */}
      <CreateBatchModal
        open={showCreateBatchModal}
        lang={language}
        accessToken={accessToken}
        isLoggingIn={isLoggingIn}
        onGoogleLogin={handleLogin}
        activeProgram={instructor.program}
        activeProgramConfig={(instructor.programConfigs || []).find(
          (p) => p.name.trim().toUpperCase() === instructor.program.trim().toUpperCase()
        )}
        existingBatch={editingBatchConfig}
        existingBatchStudentCount={
          editingBatchConfig
            ? students.filter(
                (s) =>
                  (s.batchName || '').trim().toUpperCase() ===
                  editingBatchConfig.name.trim().toUpperCase()
              ).length
            : 0
        }
        onClose={() => {
          setShowCreateBatchModal(false);
          setEditingBatchConfig(null);
        }}
        onSubmit={handleSaveBatchConfig}
      />

      {/* Post-Save / Post-Update Confirmation & Auto Jump to Unevaluated Students */}
      <SaveNextStudentModal
        open={Boolean(saveSuccessPopup)}
        lang={language}
        data={saveSuccessPopup}
        onGoToUnevaluatedList={() => {
          setSaveSuccessPopup(null);
          handleNewForm();
          setStudentFilterMode('unevaluated');
          setFocusStudentListSignal((n) => n + 1);
        }}
        onSelectNextStudent={(student) => {
          setSaveSuccessPopup(null);
          setActiveTab('form');
          setStudentFilterMode('unevaluated');
          handleSelectStudent(student);
          setFocusStudentListSignal((n) => n + 1);
        }}
        onNewForm={() => {
          setSaveSuccessPopup(null);
          setStudentFilterMode('all');
          handleNewForm();
        }}
        onStay={() => setSaveSuccessPopup(null)}
      />

      {/* Mandatory Confirmation Modal for mutating / destructive actions */}
      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        lang={language}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        confirmLabel={pendingConfirm?.confirmLabel}
        variant={pendingConfirm?.variant}
        isLoading={isConfirmBusy}
        onConfirm={handleConfirmProceed}
        onCancel={() => !isConfirmBusy && setPendingConfirm(null)}
      />

      <OfflineIndicator lang={language} />
    </div>
  );
}
