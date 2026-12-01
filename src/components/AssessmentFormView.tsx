import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Pencil,
  Check,
  Printer,
  FileDown,
  Save,
  RotateCcw,
  FilePlus2,
  Eye,
  CheckCircle2,
  XCircle,
  SlidersHorizontal,
  Upload,
  Sparkles,
  Scale,
  Clock,
  Lock,
} from 'lucide-react';
import { formatDateDDMMYYYY } from '../utils/dateFormat';
import {
  AssessmentFormState,
  AssessmentModule,
  CriteriaKey,
  DecisionStatus,
  LanguageCode,
  RubricScore,
  SavedAssessmentSummary,
  StudentRosterItem,
  SubModule,
  UlasanMode,
} from '../types/assessment';
import {
  autoGenerateSectionScores,
  calculateAssessmentScores,
  createBlankSubModule,
  doesRecordMatchStudentAndModule,
  formatMark,
  generateAutoUlasan,
  getModuleTotalWeight,
  rebalanceSectionsTo100,
  resolveUlasanMode,
} from '../data/defaultTemplate';
import { getTranslations } from '../i18n/translations';
import { DateInputDDMMYYYY } from './DateInputDDMMYYYY';

function to24HourInput(raw?: string): string {
  const trimmed = (raw || '').trim().toLowerCase();
  const match12 = trimmed.match(/^(\d{1,2})[.:](\d{2})\s*(am|pm)$/);
  if (match12) {
    let hour = Number(match12[1]);
    const minute = match12[2];
    const period = match12[3];
    if (period === 'pm' && hour < 12) hour += 12;
    if (period === 'am' && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${minute}`;
  }
  const match24 = trimmed.match(/^(\d{2}):(\d{2})$/);
  if (match24) return trimmed;
  return '';
}

function from24HourTo12Dot(hhmm: string): string {
  const m = hhmm.match(/^(\d{2}):(\d{2})$/);
  if (!m) return hhmm;
  const h24 = Number(m[1]);
  const min = m[2];
  const period = h24 >= 12 ? 'pm' : 'am';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}.${min} ${period}`;
}

interface TimeInput12HProps {
  value: string;
  placeholder: string;
  onChange: (val: string) => void;
}

const TimeInput12H: React.FC<TimeInput12HProps> = ({ value, placeholder, onChange }) => {
  const time24 = to24HourInput(value);
  return (
    <div className="relative mt-1.5 flex items-center">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
      />
      <div
        className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"
        title="Pilih masa"
      >
        <Clock className="pointer-events-none h-4 w-4" />
        <input
          type="time"
          value={time24}
          onChange={(e) => {
            if (e.target.value) {
              onChange(from24HourTo12Dot(e.target.value));
            }
          }}
          aria-label="Time picker"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
};

interface AssessmentFormViewProps {
  lang: LanguageCode;
  form: AssessmentFormState;
  activeModule?: AssessmentModule;
  activeBatch?: string;
  students: StudentRosterItem[];
  savedRecords: SavedAssessmentSummary[];
  studentFilterMode: 'all' | 'unevaluated';
  onChangeStudentFilterMode: (mode: 'all' | 'unevaluated') => void;
  focusStudentListSignal?: number;
  onChange: (updated: AssessmentFormState) => void;
  onSelectStudent: (student: StudentRosterItem) => void;
  onOpenImportStudents: () => void;
  onOpenAutoGenerate: () => void;
  onSaveToSheets: () => void;
  onPrint: () => void;
  onExportPDF: () => void;
  onOpenPreview: () => void;
  onNewForm: () => void;
  onRequestResetTemplate: () => void;
  isSaving: boolean;
  isSheetConnected: boolean;
}

export const AssessmentFormView: React.FC<AssessmentFormViewProps> = ({
  lang,
  form,
  activeModule,
  activeBatch,
  students,
  savedRecords,
  studentFilterMode,
  onChangeStudentFilterMode,
  focusStudentListSignal = 0,
  onChange,
  onSelectStudent,
  onOpenImportStudents,
  onOpenAutoGenerate,
  onSaveToSheets,
  onPrint,
  onExportPDF,
  onOpenPreview,
  onNewForm,
  onRequestResetTemplate,
  isSaving,
  isSheetConnected,
}) => {
  const t = getTranslations(lang);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [showWeightControls, setShowWeightControls] = useState(false);
  const [autoTargetPercent, setAutoTargetPercent] = useState<string>('');
  const candidateSectionRef = useRef<HTMLElement>(null);
  const studentSelectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (focusStudentListSignal > 0) {
      candidateSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const timer = setTimeout(() => {
        studentSelectRef.current?.focus();
      }, 180);
      return () => clearTimeout(timer);
    }
  }, [focusStudentListSignal]);

  const calc = calculateAssessmentScores(form);
  const totalModuleWeight = getModuleTotalWeight(form.sections);
  const effectiveBatch = (activeBatch || form.batchName || '').trim();
  const normalizedActiveBatch = effectiveBatch.toUpperCase();
  const batchStudents = normalizedActiveBatch
    ? students.filter(
        (s) => (s.batchName || '').trim().toUpperCase() === normalizedActiveBatch
      )
    : students;

  const moduleScopeTarget =
    activeModule ||
    (form.moduleId || form.moduleCode
      ? {
          id: form.moduleId || '',
          groupName: form.moduleGroupName,
          code: form.moduleCode || '',
          name: form.moduleName || '',
          semester: form.moduleSemester || 1,
        }
      : undefined);

  const studentSavedMap = new Map<string, SavedAssessmentSummary>();
  batchStudents.forEach((stu) => {
    const match = savedRecords.find((r) =>
      doesRecordMatchStudentAndModule(r, stu, moduleScopeTarget, effectiveBatch)
    );
    if (match) {
      studentSavedMap.set(stu.id, match);
    }
  });

  const unevaluatedStudents = batchStudents.filter((stu) => !studentSavedMap.has(stu.id));
  const displayedStudents =
    studentFilterMode === 'unevaluated' ? unevaluatedStudents : batchStudents;

  const currentUlasanMode = resolveUlasanMode(form.evaluator);

  const emitFormChange = (nextForm: AssessmentFormState) => {
    if (resolveUlasanMode(nextForm.evaluator) === 'auto') {
      const nextCalc = calculateAssessmentScores(nextForm);
      onChange({
        ...nextForm,
        evaluator: {
          ...nextForm.evaluator,
          ulasanMode: 'auto',
          ulasan: generateAutoUlasan(nextForm, nextCalc, lang),
        },
      });
      return;
    }
    onChange(nextForm);
  };

  const handleUlasanModeChange = (mode: UlasanMode) => {
    if (mode === 'default') {
      onChange({
        ...form,
        evaluator: {
          ...form.evaluator,
          ulasanMode: 'default',
          ulasan: '-',
        },
      });
      return;
    }
    if (mode === 'auto') {
      const autoText = generateAutoUlasan(form, calc, lang);
      onChange({
        ...form,
        evaluator: {
          ...form.evaluator,
          ulasanMode: 'auto',
          ulasan: autoText,
        },
      });
      return;
    }
    onChange({
      ...form,
      evaluator: {
        ...form.evaluator,
        ulasanMode: 'manual',
        ulasan: form.evaluator.ulasan?.trim() === '-' ? '' : form.evaluator.ulasan,
      },
    });
  };

  const updateCandidate = (field: keyof AssessmentFormState['candidate'], value: string) => {
    emitFormChange({
      ...form,
      candidate: { ...form.candidate, [field]: value },
    });
  };

  const updateEvaluator = (field: keyof AssessmentFormState['evaluator'], value: string) => {
    onChange({
      ...form,
      evaluator: { ...form.evaluator, [field]: value },
    });
  };

  const updateSectionWeight = (sectionKey: CriteriaKey, weight: number) => {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(weight) ? weight : 0));
    emitFormChange({
      ...form,
      sections: form.sections.map((sec) =>
        sec.key === sectionKey ? { ...sec, originalWeight: clamped } : sec
      ),
    });
  };

  const selectRubricScore = (sectionKey: CriteriaKey, subId: string, score: RubricScore) => {
    emitFormChange({
      ...form,
      sections: form.sections.map((sec) =>
        sec.key !== sectionKey
          ? sec
          : {
              ...sec,
              subModules: sec.subModules.map((sub) =>
                sub.id === subId
                  ? { ...sub, selectedScore: sub.selectedScore === score ? null : score }
                  : sub
              ),
            }
      ),
    });
  };

  const addSubModule = (sectionKey: CriteriaKey) => {
    let createdId = '';
    emitFormChange({
      ...form,
      sections: form.sections.map((sec) => {
        if (sec.key !== sectionKey) return sec;
        const newSub = createBlankSubModule(sec);
        createdId = newSub.id;
        return {
          ...sec,
          subModules: [...sec.subModules, newSub],
        };
      }),
    });
    if (createdId) {
      setEditingSubId(createdId);
    }
  };

  const removeSubModule = (sectionKey: CriteriaKey, subId: string) => {
    emitFormChange({
      ...form,
      sections: form.sections.map((sec) => {
        if (sec.key !== sectionKey || sec.subModules.length <= 1) return sec;
        return {
          ...sec,
          subModules: sec.subModules.filter((sub) => sub.id !== subId),
        };
      }),
    });
    if (editingSubId === subId) {
      setEditingSubId(null);
    }
  };

  const updateSubModule = (
    sectionKey: CriteriaKey,
    subId: string,
    updater: (sub: SubModule) => SubModule
  ) => {
    emitFormChange({
      ...form,
      sections: form.sections.map((sec) =>
        sec.key !== sectionKey
          ? sec
          : {
              ...sec,
              subModules: sec.subModules.map((sub) => (sub.id === subId ? updater(sub) : sub)),
            }
      ),
    });
  };

  const equalizeSectionWeights = (sectionKey: CriteriaKey) => {
    emitFormChange({
      ...form,
      sections: form.sections.map((sec) => {
        if (sec.key !== sectionKey) return sec;
        const share = Number(
          (Math.max(1, sec.originalWeight) / sec.subModules.length).toFixed(2)
        );
        return {
          ...sec,
          subModules: sec.subModules.map((sub) => ({ ...sub, relativeWeight: share })),
        };
      }),
    });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Page Title & Quick Toolbar */}
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {form.moduleCode
              ? `${form.moduleSemester ? `SEM ${form.moduleSemester} · ` : ''}${
                  form.moduleGroupName ? `${form.moduleGroupName} · ` : ''
                }${form.moduleCode} · ${form.moduleName}`
              : t.home.subtitle}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {form.sheetRowNumber
              ? `${t.form.updateRecordTitle}: ${form.candidate.namaCalon || form.id}`
              : t.form.digitalFormTitle}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenAutoGenerate}
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-white px-3 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.home.autoGenerateBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowWeightControls((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showWeightControls
                ? 'border-blue-700 bg-blue-50 text-blue-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{t.form.editWeightsBtn}</span>
          </button>
          <button
            type="button"
            onClick={onRequestResetTemplate}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.form.resetOriginalBtn}</span>
          </button>
          <button
            type="button"
            onClick={onNewForm}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>{t.form.newFormBtn}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left Main Form Column */}
        <div className="space-y-6 lg:col-span-8">
          {/* Candidate Info Card (Droplist Only) */}
          <section
            ref={candidateSectionRef}
            className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t.form.candidateInfoTitle}
                </h2>
                <p className="text-xs text-slate-500">{t.form.candidateInfoDesc}</p>
              </div>
              <button
                type="button"
                onClick={onOpenImportStudents}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t.form.importStudentsBtn}</span>
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-6">
              <div className="sm:col-span-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {t.form.selectCandidateLabel} <span className="text-red-600">*</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {effectiveBatch && (
                      <span className="font-mono text-[11px] font-semibold text-blue-700 mr-1">
                        {effectiveBatch}
                      </span>
                    )}
                    <div className="inline-flex items-center rounded border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => onChangeStudentFilterMode('all')}
                        className={`rounded px-2 py-0.5 transition-colors ${
                          studentFilterMode === 'all'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.form.filterAllStudents.replace('{count}', String(batchStudents.length))}
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeStudentFilterMode('unevaluated')}
                        className={`rounded px-2 py-0.5 transition-colors ${
                          studentFilterMode === 'unevaluated'
                            ? 'bg-blue-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.form.filterUnevaluatedStudents.replace(
                          '{count}',
                          String(unevaluatedStudents.length)
                        )}
                      </button>
                    </div>
                  </div>
                </div>
                <select
                  ref={studentSelectRef}
                  value={
                    displayedStudents.find(
                      (s) =>
                        s.id === form.candidate.studentId ||
                        (s.nama.toUpperCase() === form.candidate.namaCalon.toUpperCase() &&
                          s.noKp === form.candidate.noKp)
                    )?.id || ''
                  }
                  onChange={(e) => {
                    const selected = batchStudents.find((s) => s.id === e.target.value);
                    if (selected) {
                      onSelectStudent(selected);
                    }
                  }}
                  className={`mt-1.5 w-full rounded-md border px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700 ${
                    studentFilterMode === 'unevaluated'
                      ? 'border-blue-400 bg-blue-50/30'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  <option value="">
                    {batchStudents.length === 0
                      ? effectiveBatch && students.length > 0
                        ? t.form.noStudentsInBatchOption.replace('{batch}', effectiveBatch)
                        : t.form.noStudentsOption
                      : studentFilterMode === 'unevaluated'
                        ? unevaluatedStudents.length === 0
                          ? t.form.noUnevaluatedOption.replace('{batch}', effectiveBatch || 'Batch')
                          : t.form.selectUnevaluatedOption.replace(
                              '{count}',
                              String(unevaluatedStudents.length)
                            )
                        : t.form.selectCandidateOption}
                  </option>
                  {displayedStudents.map((stu) => {
                    const savedMatch = studentSavedMap.get(stu.id);
                    const statusSuffix = savedMatch
                      ? ` · [${t.form.savedTag}: ${formatMark(savedMatch.jumlahMarkah)}% - ${savedMatch.keputusan}]`
                      : ` · [${t.form.notEvaluatedTag}]`;
                    return (
                      <option key={stu.id} value={stu.id}>
                        {stu.nama} ({stu.noKp || 'Tiada No. K/P'}){statusSuffix}
                      </option>
                    );
                  })}
                </select>
                {effectiveBatch && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {t.form.batchFilterNotice
                      .replace('{count}', String(batchStudents.length))
                      .replace('{batch}', effectiveBatch)
                      .replace('{unevaluated}', String(unevaluatedStudents.length))}
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  {t.form.icAutoLabel}
                </label>
                <input
                  type="text"
                  readOnly
                  value={form.candidate.noKp}
                  placeholder={t.form.icAutoPlaceholder}
                  className="mt-1.5 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono text-slate-700"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  {t.form.ndpAutoLabel}
                </label>
                <input
                  type="text"
                  value={form.candidate.ndp || ''}
                  onChange={(e) => updateCandidate('ndp', e.target.value.toUpperCase())}
                  placeholder={t.form.ndpAutoPlaceholder}
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  {t.form.startTimeLabel}
                </label>
                <TimeInput12H
                  value={form.candidate.masaMula}
                  placeholder="8.00 am"
                  onChange={(val) => updateCandidate('masaMula', val)}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  {t.form.endTimeLabel}
                </label>
                <TimeInput12H
                  value={form.candidate.masaTamat}
                  placeholder="4.30 pm"
                  onChange={(val) => updateCandidate('masaTamat', val)}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="flex items-center gap-1 text-xs font-medium text-slate-700">
                  <span>{t.form.dateLabel} (DD/MM/YYYY)</span>
                  <Lock className="h-3 w-3 text-slate-400" />
                </label>
                <input
                  type="text"
                  readOnly
                  value={formatDateDDMMYYYY(form.candidate.tarikh)}
                  className="mt-1.5 w-full cursor-default rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono text-slate-700"
                />
                <p className="mt-1 text-[11px] text-slate-500">{t.form.dateAutoSyncedHint}</p>
              </div>
            </div>
          </section>

          {/* Formula Reference Banner */}
          <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-600 sm:flex-row sm:items-center">
            <div>
              <span className="font-semibold text-slate-900">{t.form.formulaLabel} </span>
              <span className="font-mono text-slate-800">{t.form.formulaExpr}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`font-mono font-semibold ${
                  Math.abs(totalModuleWeight - 100) < 0.01 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {t.home.totalWeightLabel}: {formatMark(totalModuleWeight)}%
              </span>
              {Math.abs(totalModuleWeight - 100) >= 0.01 && (
                <button
                  type="button"
                  onClick={() =>
                    emitFormChange({
                      ...form,
                      sections: rebalanceSectionsTo100(form.sections),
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

          {/* 4 Criteria Sections */}
          {calc.sections.map((section) => (
            <section key={section.key} className="rounded-lg border border-slate-200 bg-white">
              {/* Section Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>
                      {t.form.sectionLabel} {section.bhgnNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.home.weightLabel} {section.originalWeight}%
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.form.scoredSubModules
                        .replace('{scored}', String(section.scoredCount))
                        .replace('{total}', String(section.totalCount))}
                    </span>
                  </div>
                  <h2 className="mt-0.5 text-base font-bold text-slate-900">
                    {section.title} ({section.originalWeight}%)
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {showWeightControls && (
                    <label className="flex items-center gap-1.5 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700">
                      <span>{t.form.sectionWeightInput}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={section.originalWeight}
                        onChange={(e) => updateSectionWeight(section.key, Number(e.target.value))}
                        className="w-16 rounded border border-slate-300 px-1.5 py-0.5 text-right font-mono text-xs font-bold text-blue-700"
                      />
                    </label>
                  )}
                  <div className="text-right">
                    <div className="text-xs text-slate-500">{t.form.sectionMarkLabel}</div>
                    <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                      {formatMark(section.earnedMark)}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        / {section.originalWeight}%
                      </span>
                    </div>
                  </div>
                  {showWeightControls && section.subModules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => equalizeSectionWeights(section.key)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      {t.form.equalizeBtn}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => addSubModule(section.key)}
                    className="inline-flex items-center gap-1 rounded-md border border-blue-700 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t.form.addSubModuleBtn}</span>
                  </button>
                </div>
              </div>

              {/* Sub-Modules List */}
              <div className="divide-y divide-slate-200">
                {section.subModules.map((sub) => {
                  const isEditing = editingSubId === sub.id;

                  return (
                    <div key={sub.id} className="p-5">
                      {/* Sub-module Header */}
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="flex-1">
                          {isEditing ? (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
                              <input
                                type="text"
                                value={sub.code}
                                onChange={(e) =>
                                  updateSubModule(section.key, sub.id, (prev) => ({
                                    ...prev,
                                    code: e.target.value,
                                  }))
                                }
                                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono font-semibold text-slate-900 sm:col-span-1"
                                placeholder="Kod"
                              />
                              <input
                                type="text"
                                value={sub.title}
                                onChange={(e) =>
                                  updateSubModule(section.key, sub.id, (prev) => ({
                                    ...prev,
                                    title: e.target.value,
                                  }))
                                }
                                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-semibold text-slate-900 sm:col-span-5"
                                placeholder="Tajuk sub-modul"
                              />
                            </div>
                          ) : (
                            <h3 className="text-sm font-semibold text-slate-900">
                              <span className="mr-1.5 font-mono text-slate-500">{sub.code}</span>
                              {sub.title}
                            </h3>
                          )}

                          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                            <span className="font-mono tabular-nums">
                              {t.home.weightLabel}: {formatMark(sub.effectiveWeight)}%
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-slate-800 font-medium">
                              {t.form.earnedMarkLabel}{' '}
                              {sub.selectedScore !== null
                                ? `${formatMark(sub.earnedMark)}%`
                                : t.form.notScoredYet}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {showWeightControls && (
                            <label className="flex items-center gap-1.5 text-xs text-slate-600">
                              <span>{t.home.ratioLabel}:</span>
                              <input
                                type="number"
                                min={1}
                                step={0.5}
                                value={sub.relativeWeight}
                                onChange={(e) => {
                                  const val = Math.max(0.5, Number(e.target.value) || 1);
                                  updateSubModule(section.key, sub.id, (prev) => ({
                                    ...prev,
                                    relativeWeight: val,
                                  }));
                                }}
                                className="w-16 rounded-md border border-slate-300 px-2 py-1 text-right font-mono text-xs text-slate-900"
                              />
                            </label>
                          )}

                          <button
                            type="button"
                            onClick={() => setEditingSubId(isEditing ? null : sub.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                          >
                            {isEditing ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span>{t.form.doneBtn}</span>
                              </>
                            ) : (
                              <>
                                <Pencil className="h-3.5 w-3.5" />
                                <span>{t.form.editBtn}</span>
                              </>
                            )}
                          </button>

                          {section.subModules.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeSubModule(section.key, sub.id)}
                              className="inline-flex items-center rounded-md border border-slate-200 p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 4 Rubric Options (3, 2, 1, 0) */}
                      <div className="mt-3.5 grid grid-cols-1 gap-2">
                        {sub.levels.map((lvl, lvlIndex) => {
                          const isSelected = sub.selectedScore === lvl.score;
                          return (
                            <div key={lvl.score} className="flex items-stretch gap-2">
                              {isEditing ? (
                                <div className="flex flex-1 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                                  <span className="w-6 text-xs font-mono font-semibold text-slate-500">
                                    {lvl.roman}.
                                  </span>
                                  <input
                                    type="text"
                                    value={lvl.description}
                                    onChange={(e) => {
                                      const nextVal = e.target.value;
                                      updateSubModule(section.key, sub.id, (prev) => {
                                        const nextLevels = [...prev.levels] as SubModule['levels'];
                                        nextLevels[lvlIndex] = {
                                          ...nextLevels[lvlIndex],
                                          description: nextVal,
                                        };
                                        return { ...prev, levels: nextLevels };
                                      });
                                    }}
                                    className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-900"
                                  />
                                  <span className="w-8 text-center font-mono text-sm font-bold text-slate-700">
                                    {lvl.score}
                                  </span>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => selectRubricScore(section.key, sub.id, lvl.score)}
                                  className={`flex w-full items-center justify-between gap-4 rounded-md border px-3.5 py-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 ${
                                    isSelected
                                      ? 'border-blue-700 bg-blue-50 text-slate-950 font-medium'
                                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                                  }`}
                                >
                                  <span className="leading-snug">
                                    <span className="mr-2 font-mono text-xs text-slate-500">
                                      {lvl.roman}.
                                    </span>
                                    {lvl.description}
                                  </span>
                                  <span
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold tabular-nums ${
                                      isSelected
                                        ? 'bg-blue-700 text-white'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {lvl.score}
                                  </span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          {/* Evaluator & Ulasan Section */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">
              {t.form.evaluatorSectionTitle}
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.form.evaluatorNameLabel}
                </label>
                <input
                  type="text"
                  value={form.evaluator.namaPegawai}
                  onChange={(e) => updateEvaluator('namaPegawai', e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.form.digitalSigLabel}
                </label>
                <input
                  type="text"
                  value={form.evaluator.tandatangan}
                  onChange={(e) => updateEvaluator('tandatangan', e.target.value)}
                  placeholder={t.form.digitalSigPlaceholder}
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm italic text-slate-900 placeholder:not-italic placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.form.confirmDateLabel} (DD/MM/YYYY)
                </label>
                <DateInputDDMMYYYY
                  value={form.evaluator.tarikh}
                  onChange={(val) => updateEvaluator('tarikh', val)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.form.passingThresholdLabel.replace(
                    '{threshold}',
                    String(form.passingThreshold)
                  )}
                </label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={form.passingThreshold}
                  onChange={(e) =>
                    emitFormChange({
                      ...form,
                      passingThreshold: Math.min(99, Math.max(1, Number(e.target.value) || 60)),
                    })
                  }
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
              </div>
              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {t.form.commentsLabel}
                  </label>
                  {currentUlasanMode !== 'manual' && (
                    <button
                      type="button"
                      onClick={() => handleUlasanModeChange('manual')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>{t.form.commentsEditManualBtn}</span>
                    </button>
                  )}
                </div>

                <select
                  value={currentUlasanMode}
                  onChange={(e) => handleUlasanModeChange(e.target.value as UlasanMode)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                >
                  <option value="default">{t.form.commentsModeEmpty}</option>
                  <option value="auto">{t.form.commentsModeAuto}</option>
                  <option value="manual">{t.form.commentsModeManual}</option>
                </select>

                {currentUlasanMode === 'default' && (
                  <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
                    <div className="font-mono font-semibold text-slate-900">-</div>
                    <p className="mt-0.5 text-xs text-slate-500">{t.form.commentsEmptyHint}</p>
                  </div>
                )}

                {currentUlasanMode === 'auto' && (
                  <div className="mt-2 rounded-md border border-blue-200 bg-blue-50/60 px-3 py-2.5 text-sm text-slate-900">
                    <div className="flex items-start gap-2">
                      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
                      <div className="space-y-1">
                        <p className="leading-relaxed text-slate-900">
                          {generateAutoUlasan(form, calc, lang)}
                        </p>
                        <p className="text-xs text-blue-800/80">{t.form.commentsAutoHint}</p>
                      </div>
                    </div>
                  </div>
                )}

                {currentUlasanMode === 'manual' && (
                  <textarea
                    rows={3}
                    value={form.evaluator.ulasan}
                    onChange={(e) =>
                      onChange({
                        ...form,
                        evaluator: {
                          ...form.evaluator,
                          ulasanMode: 'manual',
                          ulasan: e.target.value,
                        },
                      })
                    }
                    placeholder={t.form.commentsPlaceholder}
                    className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                  />
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Right Sticky Summary & Actions Deck */}
        <aside className="space-y-5 lg:sticky lg:top-20 lg:col-span-4">
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-slate-500">{t.form.totalScoreTitle}</span>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {calc.scoredSubModules}/{calc.totalSubModules} {t.form.itemsUnit}
              </span>
            </div>

            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-4xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
                {formatMark(calc.totalMark)}%
              </span>
              <span className="text-sm text-slate-500">/ 100%</span>
            </div>

            {/* Decision Status with explicit icon + text */}
            <div
              className={`mt-4 flex items-center justify-between rounded-md border px-3.5 py-2.5 ${
                calc.finalDecision === 'Terampil'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                {calc.finalDecision === 'Terampil' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-red-600" />
                )}
                <span>
                  {t.form.decisionPrefix}:{' '}
                  {calc.finalDecision === 'Terampil' ? t.form.competent : t.form.notCompetent}
                </span>
              </div>
              <span className="text-xs font-mono">&gt; {form.passingThreshold}%</span>
            </div>

            {/* Manual Decision Override */}
            <div className="mt-3">
              <div className="text-xs font-medium text-slate-500">
                {t.form.decisionOverrideLabel}
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-1">
                {(['Auto', 'Terampil', 'Tidak Terampil'] as const).map((opt) => {
                  const active =
                    (opt === 'Auto' && form.manualDecision === null) ||
                    form.manualDecision === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() =>
                        emitFormChange({
                          ...form,
                          manualDecision: opt === 'Auto' ? null : (opt as DecisionStatus),
                        })
                      }
                      className={`rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Auto Generate Markah */}
            <div className="mt-3 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  {t.form.autoScoreTitle}
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="1"
                  value={autoTargetPercent}
                  onChange={(e) => setAutoTargetPercent(e.target.value)}
                  placeholder={t.form.autoScoreTargetPlaceholder}
                  className="w-32 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const parsedTarget =
                    autoTargetPercent.trim() !== '' && Number.isFinite(Number(autoTargetPercent))
                      ? Math.max(0, Math.min(100, Number(autoTargetPercent)))
                      : null;
                  const generatedSections = autoGenerateSectionScores(
                    form.sections,
                    form.passingThreshold,
                    parsedTarget,
                    form.manualDecision
                  );
                  emitFormChange({
                    ...form,
                    sections: generatedSections,
                  });
                }}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-blue-700 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{t.form.autoScoreBtn}</span>
              </button>
              <p className="mt-1 text-[11px] text-slate-500">{t.form.autoScoreHint}</p>
            </div>

            {/* Section Breakdown Bars */}
            <div className="mt-6 space-y-3 border-t border-slate-100 pt-5">
              {calc.sections.map((sec) => {
                const pctOfSection =
                  sec.originalWeight > 0 ? (sec.earnedMark / sec.originalWeight) * 100 : 0;
                return (
                  <div key={sec.key}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 truncate pr-2">
                        {sec.bhgnNumber}. {sec.title}
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 shrink-0">
                        {formatMark(sec.earnedMark)} / {sec.originalWeight}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-blue-700 transition-all duration-200"
                        style={{ width: `${Math.min(100, Math.max(0, pctOfSection))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Action Buttons */}
            <div className="mt-6 space-y-2.5 border-t border-slate-100 pt-5">
              <button
                type="button"
                onClick={onSaveToSheets}
                disabled={isSaving}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>
                  {isSaving
                    ? t.form.savingBtn
                    : isSheetConnected
                      ? form.sheetRowNumber
                        ? t.form.updateSheetsPdfBtn
                        : t.form.saveSheetsPdfBtn
                      : t.form.saveLocalBtn}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onPrint}
                  className="flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t.form.printOriginalBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={onExportPDF}
                  className="flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>{t.form.exportPdfBtn}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenPreview}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>{t.form.previewLampiranBtn}</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
