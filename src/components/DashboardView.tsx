import React, { useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  FileDown,
  Printer,
  Trash2,
  FolderOpen,
  CheckCircle2,
  XCircle,
  Plus,
  FilterX,
  ExternalLink,
  Layers,
  FileSpreadsheet,
  Table2,
} from 'lucide-react';
import {
  AssessmentModule,
  CriteriaSection,
  LanguageCode,
  SavedAssessmentSummary,
  SemesterNumber,
} from '../types/assessment';
import { formatMark, resolveRecordModuleIdentity } from '../data/defaultTemplate';
import { getTranslations } from '../i18n/translations';
import { formatDateDDMMYYYY } from '../utils/dateFormat';

interface DashboardViewProps {
  lang: LanguageCode;
  records: SavedAssessmentSummary[];
  modules: AssessmentModule[];
  currentBatch?: string;
  savedBatches?: string[];
  activeSections?: CriteriaSection[];
  driveFolderUrl?: string | null;
  isLoading: boolean;
  isExportingSheet?: boolean;
  error: string | null;
  onRefresh: () => void;
  onExportSummaryPDF: (recordsToExport: SavedAssessmentSummary[]) => void;
  onExportSummaryXlsx: (recordsToExport: SavedAssessmentSummary[]) => void;
  onExportSummaryGoogleSheet: (recordsToExport: SavedAssessmentSummary[]) => void;
  onOpenRecord: (record: SavedAssessmentSummary) => void;
  onExportRecordPDF: (record: SavedAssessmentSummary) => void;
  onPrintRecord: (record: SavedAssessmentSummary) => void;
  onDeleteRecord: (record: SavedAssessmentSummary) => void;
  onCreateNew: () => void;
}

type ScoreBand = 'all' | 'fail' | 'moderate' | 'good' | 'excellent';

const SEMESTERS: SemesterNumber[] = [1, 2, 3, 4];

export const DashboardView: React.FC<DashboardViewProps> = ({
  lang,
  records,
  modules,
  currentBatch,
  savedBatches,
  activeSections,
  driveFolderUrl,
  isLoading,
  isExportingSheet = false,
  error,
  onRefresh,
  onExportSummaryPDF,
  onExportSummaryXlsx,
  onExportSummaryGoogleSheet,
  onOpenRecord,
  onExportRecordPDF,
  onPrintRecord,
  onDeleteRecord,
  onCreateNew,
}) => {
  const t = getTranslations(lang);
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [semesterFilter, setSemesterFilter] = useState<'all' | SemesterNumber>('all');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [decisionFilter, setDecisionFilter] = useState<'all' | 'Terampil' | 'Tidak Terampil'>('all');
  const [scoreBandFilter, setScoreBandFilter] = useState<ScoreBand>('all');
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);

  // Helper to resolve batch / semester / exact module & sub-module identity cleanly
  const enrichedRecords = useMemo(() => {
    return records.map((rec) => {
      const identity = resolveRecordModuleIdentity(rec, modules);
      return {
        ...rec,
        resolvedBatch: identity.batchName,
        resolvedProgram: identity.programName,
        resolvedSemester: identity.semester,
        resolvedGroupName: identity.groupName,
        resolvedModuleKey: identity.bucketKey,
        resolvedModuleId: identity.moduleId,
        resolvedModuleCode: identity.moduleCode,
        resolvedModuleName: identity.moduleName,
      };
    });
  }, [records, modules]);

  // Distinct Batch options
  const availableBatches = useMemo(() => {
    const set = new Set<string>();
    if (currentBatch?.trim()) set.add(currentBatch.trim());
    (savedBatches || []).forEach((b) => {
      if (b?.trim()) set.add(b.trim());
    });
    enrichedRecords.forEach((r) => {
      if (r.resolvedBatch) set.add(r.resolvedBatch);
    });
    return Array.from(set).sort();
  }, [enrichedRecords, currentBatch, savedBatches]);

  // Distinct Module & Sub-Module options (respecting selected semester if set — NEVER merging distinct sub-modules)
  const availableModules = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        id?: string;
        groupName: string;
        code: string;
        name: string;
        semester?: SemesterNumber;
      }
    >();
    modules.forEach((m) => {
      if (semesterFilter === 'all' || m.semester === semesterFilter) {
        const key = `ID::${m.id}`;
        map.set(key, {
          key,
          id: m.id,
          groupName: (m.groupName || '').trim(),
          code: m.code,
          name: m.name,
          semester: m.semester,
        });
      }
    });
    enrichedRecords.forEach((r) => {
      if (
        r.resolvedModuleKey &&
        (semesterFilter === 'all' || r.resolvedSemester === semesterFilter) &&
        !map.has(r.resolvedModuleKey)
      ) {
        map.set(r.resolvedModuleKey, {
          key: r.resolvedModuleKey,
          id: r.resolvedModuleId,
          groupName: r.resolvedGroupName,
          code: r.resolvedModuleCode,
          name: r.resolvedModuleName,
          semester: r.resolvedSemester,
        });
      }
    });
    return Array.from(map.values());
  }, [modules, enrichedRecords, semesterFilter]);

  // Primary scope: Batch + Semester + exact Module/Sub-Module
  const scopedRecords = useMemo(() => {
    return enrichedRecords.filter((r) => {
      if (batchFilter !== 'all') {
        if (batchFilter === '__none__') {
          if (r.resolvedBatch) return false;
        } else if (r.resolvedBatch !== batchFilter) {
          return false;
        }
      }
      if (semesterFilter !== 'all' && r.resolvedSemester !== semesterFilter) return false;
      if (moduleFilter !== 'all' && r.resolvedModuleKey !== moduleFilter) return false;
      return true;
    });
  }, [enrichedRecords, batchFilter, semesterFilter, moduleFilter]);

  // Grouped summary breakdown by Batch, Semester, Group & exact Sub-Module
  const groupedBreakdown = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        batch: string;
        semester?: SemesterNumber;
        groupName: string;
        moduleKey: string;
        moduleCode: string;
        moduleName: string;
        total: number;
        terampil: number;
        sumMark: number;
      }
    >();

    enrichedRecords.forEach((r) => {
      const bKey = r.resolvedBatch || '__none__';
      const sKey = r.resolvedSemester ? String(r.resolvedSemester) : '0';
      const mKey = r.resolvedModuleKey || '-';
      const key = `${bKey}|${sKey}|${mKey}`;

      const existing = groups.get(key) || {
        key,
        batch: r.resolvedBatch,
        semester: r.resolvedSemester,
        groupName: r.resolvedGroupName,
        moduleKey: r.resolvedModuleKey,
        moduleCode: r.resolvedModuleCode,
        moduleName: r.resolvedModuleName,
        total: 0,
        terampil: 0,
        sumMark: 0,
      };
      existing.total += 1;
      if (r.keputusan === 'Terampil') existing.terampil += 1;
      existing.sumMark += r.jumlahMarkah;
      groups.set(key, existing);
    });

    return Array.from(groups.values()).sort((a, b) => {
      const batchCmp = (a.batch || 'zzz').localeCompare(b.batch || 'zzz');
      if (batchCmp !== 0) return batchCmp;
      const semCmp = (a.semester || 99) - (b.semester || 99);
      if (semCmp !== 0) return semCmp;
      const grpCmp = (a.groupName || 'zzz').localeCompare(b.groupName || 'zzz');
      if (grpCmp !== 0) return grpCmp;
      return (a.moduleCode || '').localeCompare(b.moduleCode || '');
    });
  }, [enrichedRecords]);

  const stats = useMemo(() => {
    const total = scopedRecords.length;
    if (total === 0) {
      return {
        total: 0,
        terampilCount: 0,
        tidakTerampilCount: 0,
        passRate: 0,
        avgTotal: 0,
        avgProses: 0,
        avgHasil: 0,
        avgSikap: 0,
        avgLisan: 0,
        bands: { fail: 0, moderate: 0, good: 0, excellent: 0 },
      };
    }

    let terampilCount = 0;
    let sumTotal = 0;
    let sumProses = 0;
    let sumHasil = 0;
    let sumSikap = 0;
    let sumLisan = 0;
    const bands = { fail: 0, moderate: 0, good: 0, excellent: 0 };

    scopedRecords.forEach((r) => {
      if (r.keputusan === 'Terampil') terampilCount += 1;
      sumTotal += r.jumlahMarkah;
      sumProses += r.markahProsesKerja;
      sumHasil += r.markahHasilKerja;
      sumSikap += r.markahSikap;
      sumLisan += r.markahLisan;

      if (r.jumlahMarkah <= 60) bands.fail += 1;
      else if (r.jumlahMarkah < 75) bands.moderate += 1;
      else if (r.jumlahMarkah < 85) bands.good += 1;
      else bands.excellent += 1;
    });

    return {
      total,
      terampilCount,
      tidakTerampilCount: total - terampilCount,
      passRate: (terampilCount / total) * 100,
      avgTotal: sumTotal / total,
      avgProses: sumProses / total,
      avgHasil: sumHasil / total,
      avgSikap: sumSikap / total,
      avgLisan: sumLisan / total,
      bands,
    };
  }, [scopedRecords]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedRecords.filter((r) => {
      if (decisionFilter !== 'all' && r.keputusan !== decisionFilter) return false;
      if (scoreBandFilter === 'fail' && r.jumlahMarkah > 60) return false;
      if (scoreBandFilter === 'moderate' && (r.jumlahMarkah <= 60 || r.jumlahMarkah >= 75)) return false;
      if (scoreBandFilter === 'good' && (r.jumlahMarkah < 75 || r.jumlahMarkah >= 85)) return false;
      if (scoreBandFilter === 'excellent' && r.jumlahMarkah < 85) return false;

      if (!q) return true;
      return (
        r.namaCalon.toLowerCase().includes(q) ||
        r.noKp.toLowerCase().includes(q) ||
        r.pegawaiPenilai.toLowerCase().includes(q) ||
        r.resolvedBatch.toLowerCase().includes(q) ||
        r.resolvedProgram.toLowerCase().includes(q) ||
        r.resolvedModuleCode.toLowerCase().includes(q) ||
        r.resolvedModuleName.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [scopedRecords, searchQuery, decisionFilter, scoreBandFilter]);

  const trendRecords = useMemo(() => {
    return [...scopedRecords].slice(0, 12).reverse();
  }, [scopedRecords]);

  const sectionsForWeights = useMemo(() => {
    if (moduleFilter !== 'all') {
      const chosen = availableModules.find((m) => m.key === moduleFilter);
      const mod = chosen?.id
        ? modules.find((m) => m.id === chosen.id)
        : modules.find((m) => m.code === chosen?.code);
      if (mod) return mod.sections;
    }
    return activeSections;
  }, [moduleFilter, availableModules, modules, activeSections]);

  const weightFor = (key: CriteriaSection['key'], fallback: number) =>
    sectionsForWeights?.find((s) => s.key === key)?.originalWeight ?? fallback;

  const wProses = weightFor('proses_kerja', 51);
  const wHasil = weightFor('hasil_kerja', 34);
  const wSikap = weightFor('sikap', 10);
  const wLisan = weightFor('lisan', 5);

  const criteriaAverages = [
    { label: t.dashboard.colProses, avg: stats.avgProses, weight: wProses },
    { label: t.dashboard.colHasil, avg: stats.avgHasil, weight: wHasil },
    { label: t.dashboard.colSikap, avg: stats.avgSikap, weight: wSikap },
    { label: t.dashboard.colLisan, avg: stats.avgLisan, weight: wLisan },
  ];

  const hasUnassignedBatchRecords = enrichedRecords.some((r) => !r.resolvedBatch);
  const hasAnyScopeFilter =
    batchFilter !== 'all' || semesterFilter !== 'all' || moduleFilter !== 'all';

  const resetScopeFilters = () => {
    setBatchFilter('all');
    setSemesterFilter('all');
    setModuleFilter('all');
  };

  // Donut stroke math
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const terampilStroke =
    stats.total > 0 ? (stats.terampilCount / stats.total) * circumference : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-slate-500">{t.dashboard.subtitle}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {t.dashboard.title}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {driveFolderUrl && (
            <a
              href={driveFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <span>{t.dashboard.driveFolderBtn}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => onExportSummaryPDF(filteredRecords)}
            disabled={filteredRecords.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>{t.dashboard.exportSummaryBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => onExportSummaryXlsx(filteredRecords)}
            disabled={filteredRecords.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Table2 className="h-3.5 w-3.5" />
            <span>{t.dashboard.exportDatasheetXlsxBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => onExportSummaryGoogleSheet(filteredRecords)}
            disabled={filteredRecords.length === 0 || isExportingSheet}
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>
              {isExportingSheet
                ? t.dashboard.exportingSheetsBtn
                : t.dashboard.exportDatasheetSheetsBtn}
            </span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{t.dashboard.refreshBtn}</span>
          </button>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t.dashboard.newAssessmentBtn}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Batch, Semester & Module Filter Bar */}
      <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-600">
              {t.dashboard.filterBatchLabel}
            </label>
            <select
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
            >
              <option value="all">{t.dashboard.allBatches}</option>
              {availableBatches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
              {hasUnassignedBatchRecords && (
                <option value="__none__">{t.dashboard.noBatchLabel}</option>
              )}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-600">
              {t.dashboard.filterSemesterLabel}
            </label>
            <select
              value={semesterFilter}
              onChange={(e) => {
                const val = e.target.value;
                setSemesterFilter(val === 'all' ? 'all' : (Number(val) as SemesterNumber));
                setModuleFilter('all');
              }}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
            >
              <option value="all">{t.dashboard.allSemesters}</option>
              {SEMESTERS.map((sem) => (
                <option key={sem} value={sem}>
                  SEMESTER {sem}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-600">
              {t.dashboard.filterModuleLabel}
            </label>
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
            >
              <option value="all">{t.dashboard.allModules}</option>
              {availableModules.map((mod) => (
                <option key={mod.key} value={mod.key}>
                  {mod.semester ? `SEM ${mod.semester} · ` : ''}
                  {mod.groupName ? `${mod.groupName} · ` : ''}
                  {mod.code}
                  {mod.name ? ` — ${mod.name}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-1 flex justify-end">
            <button
              type="button"
              onClick={resetScopeFilters}
              disabled={!hasAnyScopeFilter}
              title={t.dashboard.clearAllFilters}
              className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <FilterX className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.kpiTotalTitle}</div>
          <div className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900">
            {isLoading && records.length === 0 ? '...' : stats.total}
          </div>
          <div className="mt-1 text-xs text-slate-500">{t.dashboard.kpiTotalSub}</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.kpiPassRateTitle}</div>
          <div className="mt-2 text-3xl font-bold font-mono tabular-nums text-emerald-700">
            {formatMark(stats.passRate)}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.terampilCount} Terampil · {stats.tidakTerampilCount} Tidak Terampil
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.kpiAvgTitle}</div>
          <div className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900">
            {formatMark(stats.avgTotal)}%
          </div>
          <div className="mt-1 text-xs text-slate-500">{t.dashboard.kpiAvgSub}</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.kpiCoreTitle}</div>
          <div className="mt-2 text-3xl font-bold font-mono tabular-nums text-blue-700">
            {formatMark(stats.avgProses + stats.avgHasil)}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {t.dashboard.kpiCoreSub
              .replace('{core}', formatMark(wProses + wHasil))
              .replace('{p}', String(wProses))
              .replace('{h}', String(wHasil))}
          </div>
        </div>
      </div>

      {/* Grouped Summary by Batch, Semester & Module */}
      {groupedBreakdown.length > 0 && (
        <div className="mt-6 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-blue-700" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {t.dashboard.breakdownTitle}
                </h2>
                <p className="text-xs text-slate-500">{t.dashboard.breakdownSub}</p>
              </div>
            </div>
            {hasAnyScopeFilter && (
              <button
                type="button"
                onClick={resetScopeFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>{t.dashboard.clearAllFilters}</span>
              </button>
            )}
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-semibold">{t.dashboard.colBatchSemMod}</th>
                  <th className="py-2 px-3 text-right font-semibold">
                    {t.dashboard.colCandidatesCount}
                  </th>
                  <th className="py-2 px-3 text-right font-semibold">{t.dashboard.colPassRate}</th>
                  <th className="py-2 pl-3 text-right font-semibold">{t.dashboard.colAvgScore}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedBreakdown.map((grp) => {
                  const grpBatchVal = grp.batch || '__none__';
                  const grpSemVal = grp.semester || 'all';
                  const grpModVal = grp.moduleKey || 'all';
                  const isActiveRow =
                    batchFilter === grpBatchVal &&
                    semesterFilter === grpSemVal &&
                    moduleFilter === grpModVal;
                  const passRate = grp.total > 0 ? (grp.terampil / grp.total) * 100 : 0;
                  const avgScore = grp.total > 0 ? grp.sumMark / grp.total : 0;

                  return (
                    <tr
                      key={grp.key}
                      onClick={() => {
                        if (isActiveRow) {
                          resetScopeFilters();
                        } else {
                          setBatchFilter(grpBatchVal);
                          setSemesterFilter(grpSemVal);
                          setModuleFilter(grpModVal);
                        }
                      }}
                      className={`cursor-pointer transition-colors ${
                        isActiveRow ? 'bg-blue-50/80 font-semibold' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 pr-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                            {grp.batch || t.dashboard.noBatchLabel}
                          </span>
                          {grp.semester && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-blue-800">
                              SEM {grp.semester}
                            </span>
                          )}
                          {grp.groupName && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                              {grp.groupName}
                            </span>
                          )}
                          <span className="font-mono font-semibold text-slate-900">
                            {grp.moduleCode || '-'}
                          </span>
                          {grp.moduleName && (
                            <span className="text-slate-600 truncate max-w-[280px]">
                              — {grp.moduleName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {grp.total} ({grp.terampil} Terampil)
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatMark(passRate)}%
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatMark(avgScore)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Interactive Charts Grid */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Chart 1: 4 Criteria Mastery vs Original Weight */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {t.dashboard.chartCriteriaTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">{t.dashboard.chartCriteriaSub}</p>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {criteriaAverages.map((item) => {
              const masteryPct = item.weight > 0 ? (item.avg / item.weight) * 100 : 0;
              return (
                <div key={item.label}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{item.label}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      <strong className="text-slate-900">{formatMark(item.avg)}</strong> /{' '}
                      {item.weight}% ({formatMark(masteryPct)}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-3 w-full overflow-hidden rounded bg-slate-100">
                    <div
                      className="h-full rounded bg-blue-700 transition-all duration-300"
                      style={{ width: `${Math.min(100, masteryPct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Chart 2: Interactive Donut + Score Band Filter */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {t.dashboard.chartDistTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">{t.dashboard.chartDistSub}</p>
            </div>
            {scoreBandFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setScoreBandFilter('all')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>{t.dashboard.clearBandFilter}</span>
              </button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 items-center gap-6 sm:grid-cols-12">
            {/* SVG Donut */}
            <div className="flex flex-col items-center sm:col-span-5">
              <svg width="140" height="140" viewBox="0 0 140 140" className="overflow-visible">
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="16"
                />
                {stats.total > 0 && (
                  <>
                    <circle
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke="#dc2626"
                      strokeWidth="16"
                      strokeDasharray={`${circumference} ${circumference}`}
                      transform="rotate(-90 70 70)"
                    />
                    <circle
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke="#059669"
                      strokeWidth="16"
                      strokeDasharray={`${terampilStroke} ${circumference}`}
                      transform="rotate(-90 70 70)"
                      className="transition-all duration-300"
                    />
                  </>
                )}
                <text
                  x="70"
                  y="66"
                  textAnchor="middle"
                  className="fill-slate-900 font-mono text-lg font-bold"
                >
                  {formatMark(stats.passRate)}%
                </text>
                <text x="70" y="83" textAnchor="middle" className="fill-slate-500 text-[10px]">
                  Terampil
                </text>
              </svg>
              <div className="mt-2 flex items-center gap-4 text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() =>
                    setDecisionFilter(decisionFilter === 'Terampil' ? 'all' : 'Terampil')
                  }
                  className="flex items-center gap-1.5 hover:text-slate-900"
                >
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                  <span>Terampil ({stats.terampilCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDecisionFilter(
                      decisionFilter === 'Tidak Terampil' ? 'all' : 'Tidak Terampil'
                    )
                  }
                  className="flex items-center gap-1.5 hover:text-slate-900"
                >
                  <span className="h-2.5 w-2.5 rounded-xs bg-red-600" />
                  <span>Tidak Terampil ({stats.tidakTerampilCount})</span>
                </button>
              </div>
            </div>

            {/* Interactive Score Band Bars */}
            <div className="space-y-2.5 sm:col-span-7">
              {(
                [
                  {
                    key: 'excellent',
                    label: lang === 'en' ? 'Excellent (85% – 100%)' : 'Cemerlang (85% – 100%)',
                    count: stats.bands.excellent,
                    color: 'bg-emerald-600',
                  },
                  {
                    key: 'good',
                    label: lang === 'en' ? 'Good (75% – 84.9%)' : 'Baik (75% – 84.9%)',
                    count: stats.bands.good,
                    color: 'bg-blue-700',
                  },
                  {
                    key: 'moderate',
                    label:
                      lang === 'en' ? 'Moderate (> 60% – 74.9%)' : 'Sederhana (> 60% – 74.9%)',
                    count: stats.bands.moderate,
                    color: 'bg-amber-500',
                  },
                  {
                    key: 'fail',
                    label:
                      lang === 'en' ? 'Not Competent (≤ 60%)' : 'Tidak Terampil (≤ 60%)',
                    count: stats.bands.fail,
                    color: 'bg-red-600',
                  },
                ] as const
              ).map((band) => {
                const pct = stats.total > 0 ? (band.count / stats.total) * 100 : 0;
                const active = scoreBandFilter === band.key;
                return (
                  <button
                    key={band.key}
                    type="button"
                    onClick={() => setScoreBandFilter(active ? 'all' : band.key)}
                    className={`w-full rounded-md border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-blue-700 bg-blue-50/60'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{band.label}</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {band.count} ({formatMark(pct)}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded bg-slate-100">
                      <div
                        className={`h-full rounded ${band.color}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Chart 3: Recent Candidate Score Trend */}
        {trendRecords.length > 1 && (
          <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-12">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.trendTitle}</h2>
                <p className="mt-0.5 text-xs text-slate-500">{t.dashboard.trendSub}</p>
              </div>
              {hoveredTrendIdx !== null && trendRecords[hoveredTrendIdx] && (
                <div className="text-xs font-medium text-slate-800 font-mono tabular-nums">
                  {trendRecords[hoveredTrendIdx].namaCalon} ·{' '}
                  {formatMark(trendRecords[hoveredTrendIdx].jumlahMarkah)}% (
                  {trendRecords[hoveredTrendIdx].keputusan})
                </div>
              )}
            </div>

            <div className="mt-4 overflow-x-auto">
              <svg viewBox="0 0 800 170" className="h-44 w-full min-w-[540px]">
                {[0, 25, 60, 75, 100].map((val) => {
                  const y = 140 - (val / 100) * 115;
                  return (
                    <g key={val}>
                      <line
                        x1="40"
                        y1={y}
                        x2="780"
                        y2={y}
                        stroke={val === 60 ? '#dc2626' : '#e2e8f0'}
                        strokeWidth={val === 60 ? '1.2' : '1'}
                        strokeDasharray={val === 60 ? '4 4' : undefined}
                      />
                      <text x="8" y={y + 4} className="fill-slate-400 font-mono text-[10px]">
                        {val}%
                      </text>
                    </g>
                  );
                })}

                <polyline
                  fill="none"
                  stroke="#1d4ed8"
                  strokeWidth="2.5"
                  points={trendRecords
                    .map((rec, i) => {
                      const x = 45 + (i / Math.max(1, trendRecords.length - 1)) * (780 - 60);
                      const y = 140 - (Math.min(100, Math.max(0, rec.jumlahMarkah)) / 100) * 115;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />

                {trendRecords.map((rec, i) => {
                  const x = 45 + (i / Math.max(1, trendRecords.length - 1)) * (780 - 60);
                  const y = 140 - (Math.min(100, Math.max(0, rec.jumlahMarkah)) / 100) * 115;
                  const isPass = rec.keputusan === 'Terampil';
                  return (
                    <g
                      key={rec.id}
                      onMouseEnter={() => setHoveredTrendIdx(i)}
                      onMouseLeave={() => setHoveredTrendIdx(null)}
                      onClick={() => onOpenRecord(rec)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={x}
                        cy={y}
                        r={hoveredTrendIdx === i ? 6 : 4.5}
                        fill={isPass ? '#059669' : '#dc2626'}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                      <text
                        x={x}
                        y="162"
                        textAnchor="middle"
                        className="fill-slate-500 text-[9px]"
                      >
                        {rec.namaCalon.slice(0, 10)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* Candidate Records Table */}
      <div className="mt-6 rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.dashboard.searchPlaceholder}
              className="w-full rounded-md border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
            />
          </div>

          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
            {(['all', 'Terampil', 'Tidak Terampil'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setDecisionFilter(tab)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  decisionFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? t.dashboard.allFilter : tab}
              </button>
            ))}
          </div>
        </div>

        {isLoading && records.length === 0 ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-10 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              {records.length === 0 ? t.dashboard.emptyTitle : t.dashboard.emptyFilterTitle}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {records.length === 0 ? t.dashboard.emptyDesc : t.dashboard.emptyFilterDesc}
            </p>
            {records.length === 0 && (
              <button
                type="button"
                onClick={onCreateNew}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.dashboard.openFormBtn}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">{t.dashboard.colCandidate}</th>
                  <th className="px-4 py-3">{t.dashboard.colBatchSemMod}</th>
                  <th className="px-4 py-3">{t.dashboard.colDate}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colProses}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colHasil}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colSikap}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colLisan}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colTotal}</th>
                  <th className="px-4 py-3">{t.dashboard.colDecision}</th>
                  <th className="px-4 py-3 text-right">{t.dashboard.colAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRecords.map((rec) => (
                  <tr key={`${rec.id}-${rec.sheetRowNumber}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{rec.namaCalon}</div>
                      <div className="text-xs font-mono text-slate-500">
                        {rec.noKp} · {rec.pegawaiPenilai || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1 text-[11px]">
                        {rec.resolvedBatch && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700">
                            {rec.resolvedBatch}
                          </span>
                        )}
                        {rec.resolvedSemester && (
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono font-bold text-blue-700">
                            SEM {rec.resolvedSemester}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-slate-700">
                        {rec.resolvedModuleCode || '-'}
                        {rec.resolvedModuleName ? ` · ${rec.resolvedModuleName}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {formatDateDDMMYYYY(rec.tarikhPenilaian) || '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatMark(rec.markahProsesKerja)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatMark(rec.markahHasilKerja)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatMark(rec.markahSikap)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatMark(rec.markahLisan)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900">
                      {formatMark(rec.jumlahMarkah)}%
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          rec.keputusan === 'Terampil' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {rec.keputusan === 'Terampil' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        <span>{rec.keputusan}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenRecord(rec)}
                          className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title={lang === 'en' ? 'Open & edit' : 'Buka & sunting dalam borang'}
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onExportRecordPDF(rec)}
                          className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title={t.form.exportPdfBtn}
                        >
                          <FileDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintRecord(rec)}
                          className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title={t.form.printOriginalBtn}
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(rec)}
                          className="rounded border border-slate-200 p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          title={lang === 'en' ? 'Delete record' : 'Padam rekod'}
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
  );
};
