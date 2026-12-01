import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Users,
  BarChart3,
  FileSpreadsheet,
  Sparkles,
  SlidersHorizontal,
  Scale,
  RotateCcw,
  FolderOpen,
  Layers,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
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
} from '../types/assessment';
import {
  DEFAULT_SECTIONS,
  formatMark,
  getModuleTotalWeight,
  rebalanceSectionsTo100,
} from '../data/defaultTemplate';
import { getTranslations } from '../i18n/translations';
import { DateInputDDMMYYYY } from './DateInputDDMMYYYY';
import { AutoGenPlacementPreset } from './AutoGenerateModuleModal';
import { buildAutoDrivePathPreview } from '../services/googleSheetsService';

interface TeacherHomeViewProps {
  lang: LanguageCode;
  instructor: InstructorSettings;
  modules: AssessmentModule[];
  activeModuleId: string;
  selectedSemesterTab: SemesterNumber;
  onSelectSemesterTab: (sem: SemesterNumber) => void;
  students: StudentRosterItem[];
  records: SavedAssessmentSummary[];
  isGoogleConnected: boolean;
  sheetTitle?: string | null;
  onUpdateInstructor: (updated: InstructorSettings) => void;
  onSelectProgram: (programName: string) => void;
  onOpenCreateProgram: (editExisting?: ProgramConfig) => void;
  onDeleteProgram: (programName: string) => void;
  onSelectBatch: (batchName: string) => void;
  onOpenCreateBatch: (editExisting?: BatchConfig) => void;
  onDeleteBatch: (batchName: string) => void;
  onSelectModule: (moduleId: string) => void;
  onAddModule: (
    code: string,
    name: string,
    description: string,
    customWeights?: Partial<Record<CriteriaKey, number>>,
    semester?: SemesterNumber,
    groupName?: string
  ) => void;
  onUpdateModule: (
    moduleId: string,
    code: string,
    name: string,
    description: string,
    semester: SemesterNumber,
    groupName?: string
  ) => void;
  onRenameModuleGroup: (
    semester: SemesterNumber,
    oldGroupName: string,
    newGroupName: string
  ) => void;
  onUpdateModuleSections: (moduleId: string, sections: CriteriaSection[]) => void;
  onDeleteModule: (moduleId: string) => void;
  onStartAssessment: () => void;
  onOpenAutoGenerate: (preset?: AutoGenPlacementPreset) => void;
  onOpenImportStudents: () => void;
  onGoToDashboard: () => void;
  onGoToDatabase: () => void;
}

const SEMESTERS: SemesterNumber[] = [1, 2, 3, 4];

export const TeacherHomeView: React.FC<TeacherHomeViewProps> = ({
  lang,
  instructor,
  modules,
  activeModuleId,
  selectedSemesterTab,
  onSelectSemesterTab,
  students,
  records,
  isGoogleConnected,
  sheetTitle,
  onUpdateInstructor,
  onSelectProgram,
  onOpenCreateProgram,
  onDeleteProgram,
  onSelectBatch,
  onOpenCreateBatch,
  onDeleteBatch,
  onSelectModule,
  onAddModule,
  onUpdateModule,
  onRenameModuleGroup,
  onUpdateModuleSections,
  onDeleteModule,
  onStartAssessment,
  onOpenAutoGenerate,
  onOpenImportStudents,
  onGoToDashboard,
  onGoToDatabase,
}) => {
  const t = getTranslations(lang);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newSemester, setNewSemester] = useState<SemesterNumber>(selectedSemesterTab);
  const [newWeights, setNewWeights] = useState<Record<CriteriaKey, number>>({
    proses_kerja: 51,
    hasil_kerja: 34,
    sikap: 10,
    lisan: 5,
  });

  const [editingModId, setEditingModId] = useState<string | null>(null);
  const [editGroupName, setEditGroupName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editSemester, setEditSemester] = useState<SemesterNumber>(1);
  const [editingGroupKey, setEditingGroupKey] = useState<string | null>(null);
  const [editGroupTitleInput, setEditGroupTitleInput] = useState('');
  const [collapsedGroupKeys, setCollapsedGroupKeys] = useState<Record<string, boolean>>({});
  const [isEditingWeights, setIsEditingWeights] = useState(false);

  const activeModule = modules.find((m) => m.id === activeModuleId) || modules[0];
  const modulesInCurrentSemester = modules.filter(
    (m) => (m.semester || 1) === selectedSemesterTab
  );

  // Distinct group names across all modules (for datalist suggestions)
  const existingGroupNames = Array.from(
    new Set(
      modules
        .map((m) => (m.groupName || '').trim())
        .filter((g) => g.length > 0)
    )
  );

  // Organize modules in active semester tab by Group Penilaian
  const groupedSemesterModules: Array<{
    groupKey: string;
    groupTitle: string;
    isUngrouped: boolean;
    items: AssessmentModule[];
  }> = [];
  const groupBucketMap = new Map<string, number>();

  modulesInCurrentSemester.forEach((mod) => {
    const cleanGroup = (mod.groupName || '').trim();
    const bucketKey = cleanGroup ? cleanGroup.toUpperCase() : '__UNGROUPED__';
    const existingIdx = groupBucketMap.get(bucketKey);
    if (existingIdx !== undefined) {
      groupedSemesterModules[existingIdx].items.push(mod);
    } else {
      groupBucketMap.set(bucketKey, groupedSemesterModules.length);
      groupedSemesterModules.push({
        groupKey: `${selectedSemesterTab}::${bucketKey}`,
        groupTitle: cleanGroup || t.home.ungroupedTitle,
        isUngrouped: !cleanGroup,
        items: [mod],
      });
    }
  });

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

  const activeBatchStudentCount = students.filter(
    (s) =>
      (s.batchName || '').trim().toUpperCase() ===
      (instructor.batchName || '').trim().toUpperCase()
  ).length;

  const handleCreateModule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || !newName.trim()) return;
    onAddModule(newCode, newName, newDesc, newWeights, newSemester, newGroupName.trim());
    onSelectSemesterTab(newSemester);
    setNewGroupName('');
    setNewCode('');
    setNewName('');
    setNewDesc('');
    setNewWeights({ proses_kerja: 51, hasil_kerja: 34, sikap: 10, lisan: 5 });
    setShowAddForm(false);
  };

  const openAddFormForGroup = (prefillGroup = '') => {
    setNewSemester(selectedSemesterTab);
    setNewGroupName(prefillGroup);
    if (prefillGroup) {
      const siblingCount = modulesInCurrentSemester.filter(
        (m) => (m.groupName || '').trim().toUpperCase() === prefillGroup.trim().toUpperCase()
      ).length;
      setNewCode(`UA ${siblingCount + 1}`);
      setNewName(`UJIAN AMALI ${siblingCount + 1}`);
    } else {
      setNewCode('');
      setNewName('');
    }
    setNewDesc('');
    setShowAddForm(true);
  };

  const startEditModule = (mod: AssessmentModule) => {
    setEditingModId(mod.id);
    setEditGroupName(mod.groupName || '');
    setEditCode(mod.code);
    setEditName(mod.name);
    setEditDesc(mod.description);
    setEditSemester(mod.semester || 1);
  };

  const saveEditModule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingModId || !editCode.trim() || !editName.trim()) return;
    onUpdateModule(editingModId, editCode, editName, editDesc, editSemester, editGroupName.trim());
    onSelectSemesterTab(editSemester);
    setEditingModId(null);
  };

  const handleSaveRenameGroup = (oldTitle: string) => {
    const trimmed = editGroupTitleInput.trim();
    if (!trimmed) return;
    onRenameModuleGroup(selectedSemesterTab, oldTitle, trimmed);
    setEditingGroupKey(null);
    setEditGroupTitleInput('');
  };

  const updateActiveSectionWeight = (sectionKey: CriteriaKey, value: number) => {
    if (!activeModule) return;
    const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
    const updated = activeModule.sections.map((sec) =>
      sec.key === sectionKey ? { ...sec, originalWeight: clamped } : sec
    );
    onUpdateModuleSections(activeModule.id, updated);
  };

  const updateActiveSectionTitle = (sectionKey: CriteriaKey, title: string) => {
    if (!activeModule) return;
    const updated = activeModule.sections.map((sec) =>
      sec.key === sectionKey ? { ...sec, title } : sec
    );
    onUpdateModuleSections(activeModule.id, updated);
  };

  const updateActiveSubModuleWeight = (
    sectionKey: CriteriaKey,
    subId: string,
    relativeWeight: number
  ) => {
    if (!activeModule) return;
    const safeWeight = Math.max(0.5, Number.isFinite(relativeWeight) ? relativeWeight : 1);
    const updated = activeModule.sections.map((sec) =>
      sec.key !== sectionKey
        ? sec
        : {
            ...sec,
            subModules: sec.subModules.map((sub) =>
              sub.id === subId ? { ...sub, relativeWeight: safeWeight } : sub
            ),
          }
    );
    onUpdateModuleSections(activeModule.id, updated);
  };

  const resetActiveModuleDefaultWeights = () => {
    if (!activeModule) return;
    const updated = activeModule.sections.map((sec) => {
      const defSec = DEFAULT_SECTIONS.find((d) => d.key === sec.key);
      return defSec ? { ...sec, originalWeight: defSec.originalWeight } : sec;
    });
    onUpdateModuleSections(activeModule.id, updated);
  };

  const activeTotalWeight = activeModule ? getModuleTotalWeight(activeModule.sections) : 100;
  const newWeightsTotal =
    (Number(newWeights.proses_kerja) || 0) +
    (Number(newWeights.hasil_kerja) || 0) +
    (Number(newWeights.sikap) || 0) +
    (Number(newWeights.lisan) || 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-slate-500">{t.home.subtitle}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {t.home.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              onOpenAutoGenerate({
                mode: groupedSemesterModules.length > 0 ? 'addSub' : 'newGroup',
                semester: selectedSemesterTab,
                groupName:
                  activeModule && (activeModule.semester || 1) === selectedSemesterTab
                    ? activeModule.groupName
                    : undefined,
              })
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-700 bg-white px-3.5 py-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.home.autoGenerateBtn}</span>
          </button>

          <button
            type="button"
            onClick={onStartAssessment}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <span>
              {t.home.startAssessment} ({activeModule?.code || 'Modul'})
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Instructor Settings, Batch/Drive Summary & Quick Links */}
        <div className="space-y-6 lg:col-span-4">
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">
              {t.home.instructorCardTitle}
            </h2>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.home.instructorName}
                </label>
                <input
                  type="text"
                  value={instructor.namaPengajar}
                  onChange={(e) =>
                    onUpdateInstructor({ ...instructor, namaPengajar: e.target.value })
                  }
                  placeholder="Contoh: MOHD SABRI BIN MOHD SARIF"
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
              </div>

              {/* Program / Course Droplist + Mandatory Folder Setup Modal */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {t.home.programLabel}
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenCreateProgram()}
                      className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50/70 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{t.home.addProgramBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCreateProgram(activeProgramConfig)}
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                      title={t.home.configureProgramFolderTooltip}
                    >
                      <FolderOpen className="h-3 w-3" />
                    </button>
                    {programsList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProgram(instructor.program)}
                        className="rounded border border-slate-200 p-1 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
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
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                >
                  {programsList.map((prog) => (
                    <option key={prog} value={prog}>
                      {prog}
                    </option>
                  ))}
                </select>
                <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 truncate">
                  <FolderOpen className="h-3 w-3 shrink-0 text-blue-600" />
                  <span className="truncate">
                    {activeProgramConfig.driveFolderId && activeProgramConfig.driveFolderId !== 'root'
                      ? activeProgramConfig.folderPlacement === 'use_selected'
                        ? activeProgramConfig.driveFolderPath || activeProgramConfig.driveFolderName
                        : `${activeProgramConfig.driveFolderPath || activeProgramConfig.driveFolderName || 'My Drive'} / ${instructor.program}`
                      : `My Drive / ${instructor.program}`}
                  </span>
                </div>
              </div>

              {/* Batch / Cohort Name Droplist + Mandatory Roster & Folder Setup Modal */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {t.home.batchLabel}
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenCreateBatch()}
                      className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50/70 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{t.home.addBatchBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCreateBatch(activeBatchConfig)}
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                      title={t.home.configureBatchTooltip}
                    >
                      <FolderOpen className="h-3 w-3" />
                    </button>
                    {batchesList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteBatch(instructor.batchName)}
                        className="rounded border border-slate-200 p-1 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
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
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                >
                  {batchesList.map((b) => {
                    const count = students.filter(
                      (s) => (s.batchName || '').trim().toUpperCase() === b.trim().toUpperCase()
                    ).length;
                    return (
                      <option key={b} value={b}>
                        {b} ({count} pelajar)
                      </option>
                    );
                  })}
                </select>
                <div className="mt-1.5 rounded border border-blue-100 bg-blue-50/50 px-2.5 py-1.5 text-[11px] text-slate-600 space-y-0.5">
                  <div className="flex items-center gap-1 font-medium text-blue-800">
                    <Users className="h-3 w-3 shrink-0" />
                    <span>
                      {t.home.batchAutoRosterHint.replace('{count}', String(activeBatchStudentCount))}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 truncate">
                    <FolderOpen className="h-3 w-3 shrink-0 text-slate-400" />
                    <span className="truncate">
                      {activeBatchConfig.driveFolderId && activeBatchConfig.driveFolderId !== 'root'
                        ? activeBatchConfig.folderPlacement === 'use_selected'
                          ? activeBatchConfig.driveFolderPath || activeBatchConfig.driveFolderName
                          : `${activeBatchConfig.driveFolderPath || activeBatchConfig.driveFolderName} / ${instructor.batchName}`
                        : `${instructor.program} / ${instructor.batchName}`}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.home.signatureLabel}
                </label>
                <input
                  type="text"
                  value={instructor.tandatangan}
                  onChange={(e) =>
                    onUpdateInstructor({ ...instructor, tandatangan: e.target.value })
                  }
                  placeholder={t.home.signaturePlaceholder}
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm italic text-slate-900 placeholder:not-italic placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.home.passingThresholdLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={instructor.passingThreshold}
                  onChange={(e) =>
                    onUpdateInstructor({
                      ...instructor,
                      passingThreshold: Math.min(99, Math.max(1, Number(e.target.value) || 60)),
                    })
                  }
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {t.home.passingHint.replace('{threshold}', String(instructor.passingThreshold))}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.home.assessmentDateLabel}
                </label>
                <DateInputDDMMYYYY
                  value={instructor.tarikhPenilaian || new Date().toISOString().split('T')[0]}
                  onChange={(val) =>
                    onUpdateInstructor({
                      ...instructor,
                      tarikhPenilaian: val,
                    })
                  }
                />
                <p className="mt-1 text-[11px] text-slate-500">{t.home.assessmentDateHint}</p>
              </div>

              {/* Drive PDF Folder Mode Quick Card */}
              <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <FolderOpen className="h-3.5 w-3.5 text-blue-700" />
                    {t.home.driveFolderSettingSummary}
                  </span>
                  <button
                    type="button"
                    onClick={onGoToDatabase}
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    {t.home.manageBtn}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-600 break-words">
                  {instructor.pdfFolderMode === 'manual'
                    ? `${t.home.driveModeManual}: ${
                        instructor.manualDriveFolderName ||
                        instructor.manualDriveFolderId ||
                        'PKK_PDF_Penilaian'
                      }`
                    : `${t.home.driveModeAuto}: ${buildAutoDrivePathPreview({
                        programName: instructor.program,
                        programFolderId: activeProgramConfig.driveFolderId,
                        programFolderPath:
                          activeProgramConfig.driveFolderPath || activeProgramConfig.driveFolderName,
                        programFolderPlacement: activeProgramConfig.folderPlacement,
                        batchName: instructor.batchName,
                        batchFolderId: activeBatchConfig.driveFolderId,
                        batchFolderPath:
                          activeBatchConfig.driveFolderPath || activeBatchConfig.driveFolderName,
                        batchFolderPlacement: activeBatchConfig.folderPlacement,
                        semester: activeModule?.semester,
                        moduleGroupName: activeModule?.groupName,
                        moduleCode: activeModule?.code,
                        moduleName: activeModule?.name,
                      })}`}
                </p>
              </div>
            </div>
          </section>

          {/* Quick Operations Card */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">
              {t.home.quickLinksTitle}
            </h2>

            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Users className="h-4 w-4 text-blue-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">{t.home.studentList}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {t.home.candidatesInDroplist.replace(
                        '{count}',
                        String(
                          students.filter(
                            (s) =>
                              (s.batchName || '').trim().toUpperCase() ===
                              (instructor.batchName || '').trim().toUpperCase()
                          ).length
                        )
                      )}{' '}
                      ({instructor.batchName})
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenImportStudents}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3 w-3" />
                  <span>{t.home.importBtn}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BarChart3 className="h-4 w-4 text-blue-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      {t.home.assessmentRecords}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {t.home.recordsSaved.replace('{count}', String(records.length))}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoToDashboard}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {t.home.dashboardBtn}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      {t.home.sheetsAndPdf}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {isGoogleConnected
                        ? sheetTitle || t.home.connected
                        : t.home.localModeHint}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoToDatabase}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {t.home.manageBtn}
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Right Main Column: Semester Tabs, Module Selector & Criteria Structure */}
        <div className="space-y-6 lg:col-span-8">
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t.home.moduleSelectorTitle} ({modules.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">{t.home.moduleSelectorSubtitle}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (showAddForm && !newGroupName) {
                      setShowAddForm(false);
                    } else {
                      openAddFormForGroup('');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Layers className="h-3.5 w-3.5 text-blue-700" />
                  <span>{t.home.addGroupBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (showAddForm) {
                      setShowAddForm(false);
                    } else {
                      openAddFormForGroup(activeModule?.groupName || '');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.home.addModuleBtn}</span>
                </button>
              </div>
            </div>

            {/* SEMESTER 1, 2, 3, 4 TABS */}
            <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1 sm:grid-cols-4">
              {SEMESTERS.map((sem) => {
                const count = modules.filter((m) => (m.semester || 1) === sem).length;
                const active = selectedSemesterTab === sem;
                return (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => onSelectSemesterTab(sem)}
                    className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold transition-colors ${
                      active
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>SEMESTER {sem}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                        active ? 'bg-blue-50 text-blue-700' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Add New Module Inline Form */}
            {showAddForm && (
              <form
                onSubmit={handleCreateModule}
                className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900">
                    {t.home.registerModuleTitle}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddForm(false);
                        onOpenAutoGenerate({
                          mode: newGroupName.trim() ? 'addSub' : 'newGroup',
                          semester: newSemester,
                          groupName: newGroupName.trim() || undefined,
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{t.home.autoGenFromFormBtn}</span>
                    </button>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        Math.abs(newWeightsTotal - 100) < 0.01 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {t.home.totalWeightLabel}: {formatMark(newWeightsTotal)}%
                    </span>
                  </div>
                </div>
                <datalist id="pkk-group-names-datalist">
                  {existingGroupNames.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    {t.home.groupLabel}
                  </label>
                  <input
                    type="text"
                    list="pkk-group-names-datalist"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder={t.home.groupPlaceholder}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                  <select
                    value={newSemester}
                    onChange={(e) => setNewSemester(Number(e.target.value) as SemesterNumber)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-blue-800 sm:col-span-1"
                  >
                    {SEMESTERS.map((sem) => (
                      <option key={sem} value={sem}>
                        SEMESTER {sem}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder={t.home.moduleCodePlaceholder}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 sm:col-span-1"
                    required
                  />
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={t.home.moduleNamePlaceholder}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 sm:col-span-3"
                    required
                  />
                </div>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={t.home.moduleDescPlaceholder}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {(
                    [
                      {
                        key: 'proses_kerja',
                        label: lang === 'en' ? 'Work Process (%)' : 'Proses Kerja (%)',
                      },
                      {
                        key: 'hasil_kerja',
                        label: lang === 'en' ? 'Work Result (%)' : 'Hasil Kerja (%)',
                      },
                      {
                        key: 'sikap',
                        label: lang === 'en' ? 'Attitude (%)' : 'Sikap (%)',
                      },
                      {
                        key: 'lisan',
                        label: lang === 'en' ? 'Oral (%)' : 'Lisan (%)',
                      },
                    ] as const
                  ).map((item) => (
                    <label key={item.key} className="block text-[11px] font-medium text-slate-600">
                      <span>{item.label}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={newWeights[item.key]}
                        onChange={(e) =>
                          setNewWeights((prev) => ({
                            ...prev,
                            [item.key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          }))
                        }
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-xs font-semibold text-slate-900"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {t.home.cancelBtn}
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    {t.home.saveModuleBtn}
                  </button>
                </div>
              </form>
            )}

            {/* Grouped Module Selection List Filtered by Semester Tab */}
            <div className="mt-4 space-y-4">
              {groupedSemesterModules.length === 0 ? (
                <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center">
                  <p className="text-sm font-semibold text-slate-800">
                    {t.home.noModulesInSemester.replace('{sem}', String(selectedSemesterTab))}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{t.home.addOrAutoGenHint}</p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAutoGenerate({
                          mode: 'newGroup',
                          semester: selectedSemesterTab,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{t.home.autoGenNewGroupBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddFormForGroup('')}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Layers className="h-3.5 w-3.5 text-blue-700" />
                      <span>{t.home.addGroupBtn}</span>
                    </button>
                  </div>
                </div>
              ) : (
                groupedSemesterModules.map((group) => {
                  const isCollapsed = Boolean(collapsedGroupKeys[group.groupKey]);
                  const hasActiveInGroup = group.items.some((m) => m.id === activeModule?.id);
                  const isRenamingGroup = editingGroupKey === group.groupKey;

                  return (
                    <div
                      key={group.groupKey}
                      className={`overflow-hidden rounded-lg border ${
                        hasActiveInGroup
                          ? 'border-blue-300 bg-blue-50/20'
                          : 'border-slate-200 bg-slate-50/40'
                      }`}
                    >
                      {/* Group Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100/80 px-4 py-2.5">
                        {isRenamingGroup ? (
                          <div className="flex flex-1 flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={editGroupTitleInput}
                              onChange={(e) => setEditGroupTitleInput(e.target.value)}
                              placeholder={t.home.groupPlaceholder}
                              className="min-w-[220px] flex-1 rounded border border-blue-400 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleSaveRenameGroup(group.isUngrouped ? '' : group.groupTitle)
                              }
                              className="rounded bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800"
                            >
                              {t.home.saveBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingGroupKey(null)}
                              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                            >
                              {t.home.cancelBtn}
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedGroupKeys((prev) => ({
                                  ...prev,
                                  [group.groupKey]: !prev[group.groupKey],
                                }))
                              }
                              className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            >
                              {isCollapsed ? (
                                <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                              ) : (
                                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                              )}
                              <Layers
                                className={`h-4 w-4 shrink-0 ${
                                  hasActiveInGroup ? 'text-blue-700' : 'text-slate-500'
                                }`}
                              />
                              <span className="truncate text-xs font-bold tracking-tight text-slate-900">
                                {group.groupTitle}
                              </span>
                              <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 border border-slate-200 shrink-0">
                                {t.home.subAssessmentsCount.replace(
                                  '{count}',
                                  String(group.items.length)
                                )}
                              </span>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenAutoGenerate({
                                    mode: 'addSub',
                                    semester: selectedSemesterTab,
                                    groupName: group.isUngrouped ? '' : group.groupTitle,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                              >
                                <Sparkles className="h-3 w-3" />
                                <span>{t.home.autoGenSubBtn}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openAddFormForGroup(group.isUngrouped ? '' : group.groupTitle)
                                }
                                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                              >
                                <Plus className="h-3 w-3" />
                                <span>{t.home.addSubToGroupBtn}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGroupKey(group.groupKey);
                                  setEditGroupTitleInput(
                                    group.isUngrouped ? '' : group.groupTitle
                                  );
                                }}
                                className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                                title={t.home.editGroupTooltip}
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Sub-assessments inside Group */}
                      {!isCollapsed && (
                        <div className="space-y-2.5 p-3">
                          {group.items.map((mod) => {
                            const isSelected = mod.id === activeModule?.id;
                            const totalSub = mod.sections.reduce(
                              (acc, s) => acc + s.subModules.length,
                              0
                            );
                            const weightSummary = mod.sections
                              .map((s) => `${s.originalWeight}%`)
                              .join(' / ');

                            if (editingModId === mod.id) {
                              return (
                                <form
                                  key={mod.id}
                                  onSubmit={saveEditModule}
                                  className="rounded-md border border-blue-700 bg-blue-50/40 p-4 space-y-3"
                                >
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-700">
                                      {t.home.groupLabel}
                                    </label>
                                    <input
                                      type="text"
                                      list="pkk-group-names-datalist"
                                      value={editGroupName}
                                      onChange={(e) => setEditGroupName(e.target.value)}
                                      placeholder={t.home.groupPlaceholder}
                                      className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                                    />
                                  </div>
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                                    <select
                                      value={editSemester}
                                      onChange={(e) =>
                                        setEditSemester(Number(e.target.value) as SemesterNumber)
                                      }
                                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-800 sm:col-span-1"
                                    >
                                      {SEMESTERS.map((sem) => (
                                        <option key={sem} value={sem}>
                                          SEMESTER {sem}
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="text"
                                      value={editCode}
                                      onChange={(e) => setEditCode(e.target.value)}
                                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 sm:col-span-1"
                                      required
                                    />
                                    <input
                                      type="text"
                                      value={editName}
                                      onChange={(e) => setEditName(e.target.value)}
                                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 sm:col-span-3"
                                      required
                                    />
                                  </div>
                                  <input
                                    type="text"
                                    value={editDesc}
                                    onChange={(e) => setEditDesc(e.target.value)}
                                    placeholder={t.home.moduleDescPlaceholder}
                                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingModId(null)}
                                      className="rounded border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700"
                                    >
                                      {t.home.cancelBtn}
                                    </button>
                                    <button
                                      type="submit"
                                      className="rounded bg-blue-700 px-3 py-1 text-xs font-semibold text-white"
                                    >
                                      {t.home.saveBtn}
                                    </button>
                                  </div>
                                </form>
                              );
                            }

                            return (
                              <div
                                key={mod.id}
                                className={`rounded-md border p-3.5 transition-colors ${
                                  isSelected
                                    ? 'border-blue-700 bg-white shadow-xs ring-1 ring-blue-700/20'
                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                }`}
                              >
                                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                                  <button
                                    type="button"
                                    onClick={() => onSelectModule(mod.id)}
                                    className="flex-1 text-left"
                                  >
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                                        SEM {mod.semester || 1}
                                      </span>
                                      <span className="font-mono font-semibold text-blue-700">
                                        {mod.code}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums">
                                        {t.home.subModulesCount.replace(
                                          '{count}',
                                          String(totalSub)
                                        )}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums text-slate-600">
                                        {t.home.weightLabel}: {weightSummary}
                                      </span>
                                      {isSelected && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                            <Check className="h-3 w-3" />
                                            {t.home.activeModuleBadge}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                    <h3 className="mt-1 text-sm font-semibold text-slate-900">
                                      {mod.name}
                                    </h3>
                                    {mod.description && (
                                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                                        {mod.description}
                                      </p>
                                    )}
                                  </button>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {!isSelected && (
                                      <button
                                        type="button"
                                        onClick={() => onSelectModule(mod.id)}
                                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                      >
                                        {t.home.selectBtn}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => startEditModule(mod)}
                                      className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                      title={t.home.editModuleTooltip}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    {modules.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => onDeleteModule(mod.id)}
                                        className="rounded-md border border-slate-200 p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                        title={t.home.deleteModuleTooltip}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Active Module Criteria Overview & Editable Weights */}
          {activeModule && (
            <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  {activeModule.groupName && (
                    <div className="mb-1 inline-flex items-center gap-1.5 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                      <Layers className="h-3 w-3" />
                      <span>{activeModule.groupName}</span>
                    </div>
                  )}
                  <h2 className="text-base font-semibold text-slate-900">
                    {t.home.criteriaTitle}: {activeModule.code} (SEM {activeModule.semester || 1})
                  </h2>
                  <p className="text-xs text-slate-500">
                    {activeModule.name} ·{' '}
                    <span
                      className={`font-mono font-semibold ${
                        Math.abs(activeTotalWeight - 100) < 0.01
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {t.home.totalWeightLabel}: {formatMark(activeTotalWeight)}%
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingWeights((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isEditingWeights
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>
                      {isEditingWeights ? t.home.doneWeightsBtn : t.home.editWeightsBtn}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onStartAssessment}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <span>{t.home.openFormBtn}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {isEditingWeights && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50/50 px-3.5 py-2.5 text-xs">
                  <span className="text-slate-700">
                    {t.home.weightsEditHelp.replace('{code}', activeModule.code)}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {Math.abs(activeTotalWeight - 100) >= 0.01 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateModuleSections(
                            activeModule.id,
                            rebalanceSectionsTo100(activeModule.sections)
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-100"
                      >
                        <Scale className="h-3 w-3" />
                        <span>{t.home.rebalanceBtn}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={resetActiveModuleDefaultWeights}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{t.home.defaultWeightsBtn}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {activeModule.sections.map((sec) => {
                  const totalRel = sec.subModules.reduce(
                    (sum, s) => sum + (s.relativeWeight > 0 ? s.relativeWeight : 1),
                    0
                  );
                  return (
                    <div
                      key={sec.key}
                      className="rounded-md border border-slate-200 bg-slate-50/60 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        {isEditingWeights ? (
                          <>
                            <div className="flex flex-1 items-center gap-1.5 min-w-0">
                              <span className="font-mono font-bold text-slate-500">
                                {sec.bhgnNumber}.
                              </span>
                              <input
                                type="text"
                                value={sec.title}
                                onChange={(e) => updateActiveSectionTitle(sec.key, e.target.value)}
                                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900"
                              />
                            </div>
                            <label className="flex items-center gap-1 shrink-0">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={0.5}
                                value={sec.originalWeight}
                                onChange={(e) =>
                                  updateActiveSectionWeight(sec.key, Number(e.target.value))
                                }
                                className="w-16 rounded border border-blue-300 bg-white px-2 py-1 text-right font-mono text-xs font-bold text-blue-700"
                              />
                              <span className="font-mono font-bold text-blue-700">%</span>
                            </label>
                          </>
                        ) : (
                          <>
                            <span className="font-semibold text-slate-900">
                              {sec.bhgnNumber}. {sec.title}
                            </span>
                            <span className="font-mono font-bold text-blue-700">
                              {sec.originalWeight}%
                            </span>
                          </>
                        )}
                      </div>

                      <ul className="mt-2.5 space-y-1.5 text-xs text-slate-600">
                        {sec.subModules.map((sub) => {
                          const rel = sub.relativeWeight > 0 ? sub.relativeWeight : 1;
                          const eff = totalRel > 0 ? (rel / totalRel) * sec.originalWeight : 0;
                          return (
                            <li key={sub.id} className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                <span className="mr-1.5 font-mono text-slate-400">{sub.code}</span>
                                {sub.title}
                              </span>
                              {isEditingWeights ? (
                                <label className="flex items-center gap-1 shrink-0 text-[11px] text-slate-500">
                                  <span>{t.home.ratioLabel}</span>
                                  <input
                                    type="number"
                                    min={0.5}
                                    step={0.5}
                                    value={sub.relativeWeight}
                                    onChange={(e) =>
                                      updateActiveSubModuleWeight(
                                        sec.key,
                                        sub.id,
                                        Number(e.target.value)
                                      )
                                    }
                                    className="w-14 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-900"
                                  />
                                </label>
                              ) : (
                                <span className="font-mono text-[11px] text-slate-400 shrink-0">
                                  {formatMark(eff)}%
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
