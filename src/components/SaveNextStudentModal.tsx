import React from 'react';
import {
  CheckCircle2,
  Users,
  ArrowRight,
  UserCheck,
  ExternalLink,
  X,
  FilePlus2,
} from 'lucide-react';
import { DecisionStatus, LanguageCode, StudentRosterItem } from '../types/assessment';
import { formatMark } from '../data/defaultTemplate';
import { getTranslations } from '../i18n/translations';

export interface SaveSuccessPopupState {
  isUpdate: boolean;
  candidateName: string;
  totalMark: number;
  decision: DecisionStatus;
  moduleLabel: string;
  batchName: string;
  totalBatchStudents: number;
  remainingStudents: StudentRosterItem[];
  driveFolderUrl?: string;
}

interface SaveNextStudentModalProps {
  open: boolean;
  lang: LanguageCode;
  data: SaveSuccessPopupState | null;
  onGoToUnevaluatedList: () => void;
  onSelectNextStudent: (student: StudentRosterItem) => void;
  onNewForm: () => void;
  onStay: () => void;
}

export const SaveNextStudentModal: React.FC<SaveNextStudentModalProps> = ({
  open,
  lang,
  data,
  onGoToUnevaluatedList,
  onSelectNextStudent,
  onNewForm,
  onStay,
}) => {
  if (!open || !data) return null;
  const t = getTranslations(lang);
  const hasRemaining = data.remainingStudents.length > 0;
  const firstNext = data.remainingStudents[0] || null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-popup-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h3 id="save-popup-title" className="text-base font-bold text-slate-900">
                {data.isUpdate ? t.savePopup.titleUpdate : t.savePopup.titleNew}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">{data.moduleLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onStay}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label={t.savePopup.closeBtn}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {/* Saved Candidate Summary */}
          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-slate-500">
                  {t.savePopup.savedForLabel}
                </div>
                <div className="mt-0.5 text-sm font-bold text-slate-900">
                  {data.candidateName}
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-base font-bold text-slate-900">
                  {formatMark(data.totalMark)}%
                </div>
                <span
                  className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                    data.decision === 'Terampil'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {data.decision}
                </span>
              </div>
            </div>

            {data.driveFolderUrl && (
              <div className="mt-2.5 border-t border-slate-200 pt-2">
                <a
                  href={data.driveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
                >
                  <span>{t.dashboard.driveFolderBtn}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>

          {/* Remaining Unevaluated Students */}
          {hasRemaining ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Users className="h-4 w-4 text-blue-700" />
                <span>
                  {t.savePopup.remainingTitle.replace(
                    '{count}',
                    String(data.remainingStudents.length)
                  )}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                {t.savePopup.remainingDesc
                  .replace('{count}', String(data.remainingStudents.length))
                  .replace('{batch}', data.batchName || 'Batch semasa')}
              </p>

              <div className="max-h-48 overflow-y-auto rounded-md border border-slate-200 divide-y divide-slate-100 bg-white">
                {data.remainingStudents.map((stu, idx) => (
                  <button
                    key={stu.id}
                    type="button"
                    onClick={() => onSelectNextStudent(stu)}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-blue-50"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {idx + 1}. {stu.nama}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {stu.noKp || 'Tiada No. K/P'}
                        {stu.ndp ? ` · NDP: ${stu.ndp}` : ''}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 shrink-0">
                      <span>{t.home.selectBtn}</span>
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
              <div className="flex items-center gap-2 font-bold">
                <UserCheck className="h-4 w-4 text-emerald-600" />
                <span>{t.savePopup.allDoneTitle}</span>
              </div>
              <p className="mt-1 leading-relaxed text-emerald-800">
                {data.totalBatchStudents > 0
                  ? t.savePopup.allDoneDesc
                      .replace('{total}', String(data.totalBatchStudents))
                      .replace('{batch}', data.batchName || 'Batch semasa')
                  : lang === 'en'
                    ? 'No unevaluated students remaining in the active roster.'
                    : 'Tiada pelajar belum dinilai dalam senarai aktif.'}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onStay}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {t.savePopup.stayBtn}
          </button>

          {hasRemaining ? (
            <>
              {firstNext && (
                <button
                  type="button"
                  onClick={() => onSelectNextStudent(firstNext)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span className="max-w-[190px] truncate">
                    {t.savePopup.assessNextBtn.replace('{name}', firstNext.nama)}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onGoToUnevaluatedList}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Users className="h-3.5 w-3.5" />
                <span>{t.savePopup.goToUnevaluatedBtn}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onNewForm}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>{t.savePopup.newFormBtn}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
