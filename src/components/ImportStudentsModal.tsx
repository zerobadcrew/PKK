import React, { useEffect, useState } from 'react';
import { Upload, Plus, Trash2, X, Users, AlertCircle, Layers } from 'lucide-react';
import { LanguageCode } from '../types/assessment';
import {
  ParsedStudent,
  parseStudentFile,
  parseStudentLines,
} from '../utils/studentParser';

export type { ParsedStudent };

interface ImportStudentsModalProps {
  open: boolean;
  lang: LanguageCode;
  isBusy: boolean;
  existingCount: number;
  availableBatches: string[];
  defaultBatch: string;
  onClose: () => void;
  onImport: (students: ParsedStudent[], batchName: string) => Promise<void> | void;
}

export const ImportStudentsModal: React.FC<ImportStudentsModalProps> = ({
  open,
  lang,
  isBusy,
  existingCount,
  availableBatches,
  defaultBatch,
  onClose,
  onImport,
}) => {
  const [pasteText, setPasteText] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualKp, setManualKp] = useState('');
  const [manualNdp, setManualNdp] = useState('');
  const [previewList, setPreviewList] = useState<ParsedStudent[]>([]);
  const [selectedBatchOption, setSelectedBatchOption] = useState<string>('');
  const [customBatchInput, setCustomBatchInput] = useState<string>('');
  const [batchError, setBatchError] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    const trimmedDefault = (defaultBatch || '').trim();
    if (trimmedDefault) {
      setSelectedBatchOption(trimmedDefault);
    } else if (availableBatches.length > 0) {
      setSelectedBatchOption(availableBatches[0]);
    } else {
      setSelectedBatchOption('__NEW__');
    }
    setCustomBatchInput('');
    setBatchError('');
  }, [open, defaultBatch, availableBatches]);

  if (!open) return null;

  const isEn = lang === 'en';
  const uniqueBatches = Array.from(
    new Set(
      [...availableBatches, defaultBatch]
        .map((b) => (b || '').trim())
        .filter((b) => b.length > 0)
    )
  );

  const effectiveBatch = (
    selectedBatchOption === '__NEW__' ? customBatchInput : selectedBatchOption
  ).trim();

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = await parseStudentFile(file);
    if (parsed.length > 0) {
      setPreviewList((prev) => [...prev, ...parsed]);
    }
    e.target.value = '';
  };

  const handleParsePaste = () => {
    const parsed = parseStudentLines(pasteText);
    if (parsed.length === 0) return;
    setPreviewList((prev) => [...prev, ...parsed]);
    setPasteText('');
  };

  const handleAddManual = () => {
    if (!manualName.trim()) return;
    setPreviewList((prev) => [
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
  };

  const handleConfirmImport = async () => {
    if (!effectiveBatch) {
      setBatchError(
        isEn
          ? 'Please select or enter a Batch name before importing students.'
          : 'Sila pilih atau masukkan nama Batch sebelum mengimport senarai pelajar.'
      );
      return;
    }
    if (previewList.length === 0) return;
    setBatchError('');
    await onImport(previewList, effectiveBatch);
    setPreviewList([]);
    setCustomBatchInput('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-students-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-blue-700" />
            <div>
              <h3 id="import-students-title" className="text-base font-semibold text-slate-900">
                {isEn
                  ? 'Import Student Names, IC & NDP'
                  : 'Import Senarai Nama Pelajar, No. K/P & NDP'}
              </h3>
              <p className="text-xs text-slate-500">
                {isEn
                  ? `${existingCount} existing students in form droplist`
                  : `${existingCount} pelajar sedia ada dalam senarai droplist borang`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label={isEn ? 'Close modal' : 'Tutup modal'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Mandatory Batch Selection */}
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-4">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-blue-700 shrink-0" />
              <label className="block text-xs font-semibold text-slate-900">
                {isEn ? 'Target Batch / Cohort (Required)' : 'Tetapkan Batch / Kohort Pelajar (Wajib)'}{' '}
                <span className="text-red-600">*</span>
              </label>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              {isEn
                ? 'Every imported student must belong to a Batch. When that Batch is active, only students in that Batch will appear in the digital form droplist.'
                : 'Setiap pelajar yang diimport wajib ditetapkan kepada satu Batch. Apabila Batch tersebut dipilih, hanya senarai pelajar Batch itu sahaja dipaparkan dalam droplist borang digital.'}
            </p>

            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={selectedBatchOption}
                onChange={(e) => {
                  setSelectedBatchOption(e.target.value);
                  setBatchError('');
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
              >
                <option value="">
                  {isEn ? '-- Select Batch (Required) --' : '-- Pilih Batch (Wajib) --'}
                </option>
                {uniqueBatches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                <option value="__NEW__">
                  {isEn ? '+ Add New Batch Name...' : '+ Tambah Nama Batch Baharu...'}
                </option>
              </select>

              {selectedBatchOption === '__NEW__' && (
                <input
                  type="text"
                  value={customBatchInput}
                  onChange={(e) => {
                    setCustomBatchInput(e.target.value);
                    setBatchError('');
                  }}
                  placeholder={isEn ? 'e.g. BATCH 2026 / SESI 2' : 'cth: BATCH 2026 / SESI 2'}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                />
              )}
            </div>

            {(!effectiveBatch || batchError) && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-red-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {batchError ||
                    (isEn
                      ? 'Batch is required before importing students.'
                      : 'Nama Batch wajib dipilih atau diisi sebelum mengimport pelajar.')}
                </span>
              </div>
            )}
          </div>

          {/* Method 1: Upload Excel / CSV / TXT */}
          <div>
            <label className="block text-xs font-semibold text-slate-800">
              {isEn ? '1. Upload Excel / CSV / TXT File' : '1. Muat Naik Fail Excel / CSV / TXT'}
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              {isEn ? 'Column format: ' : 'Format lajur: '}
              <span className="font-mono">
                {isEn ? 'Student Name, IC No, NDP' : 'Nama Pelajar, No KP, NDP'}
              </span>{' '}
              {isEn ? '(auto-detects header columns)' : '(mengesan tajuk lajur secara automatik)'}
            </p>
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              <span>
                {isEn
                  ? 'Choose File (.xlsx / .csv / .txt)'
                  : 'Pilih Fail (.xlsx / .csv / .txt)'}
              </span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.txt,.tsv"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          {/* Method 2: Paste from Excel / Google Sheets */}
          <div className="border-t border-slate-100 pt-4">
            <label className="block text-xs font-semibold text-slate-800">
              {isEn
                ? '2. Paste Directly from Excel or Google Sheets'
                : '2. Tampal Terus dari Excel atau Google Sheets'}
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              {isEn
                ? 'Copy columns (Name, IC No., NDP) and paste below, then click Process Paste.'
                : 'Salin lajur (Nama, No. K/P, NDP) dan tampal di ruang bawah, kemudian klik Proses Senarai.'}
            </p>
            <textarea
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={
                'AHMAD FARIS BIN ZULKIFLI\t040512-10-1234\t23226001\nNURUL AIN BINTI HASSAN\t040821-08-5678\t23226002'
              }
              className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
            />
            <button
              type="button"
              onClick={handleParsePaste}
              disabled={!pasteText.trim()}
              className="mt-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {isEn ? 'Process Pasted List' : 'Proses Teks Tampalan'}
            </button>
          </div>

          {/* Method 3: Add Individual Student */}
          <div className="border-t border-slate-100 pt-4">
            <label className="block text-xs font-semibold text-slate-800">
              {isEn ? '3. Add Individual Student' : '3. Tambah Pelajar Secara Individu'}
            </label>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder={isEn ? 'Student Full Name' : 'Nama Penuh Pelajar'}
                className="sm:col-span-5 rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
              />
              <input
                type="text"
                value={manualKp}
                onChange={(e) => setManualKp(e.target.value)}
                placeholder={isEn ? 'IC No.' : 'No. K/P'}
                className="sm:col-span-3 rounded-md border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
              />
              <input
                type="text"
                value={manualNdp}
                onChange={(e) => setManualNdp(e.target.value)}
                placeholder={isEn ? 'NDP (e.g. 23226001)' : 'NDP (cth: 23226001)'}
                className="sm:col-span-2 rounded-md border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
              />
              <button
                type="button"
                onClick={handleAddManual}
                disabled={!manualName.trim()}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isEn ? 'Add' : 'Tambah'}</span>
              </button>
            </div>
          </div>

          {/* Preview Parsed List */}
          {previewList.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  {isEn
                    ? `Import Preview (${previewList.length} students)`
                    : `Pratonton untuk Diimport (${previewList.length} pelajar)`}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewList([])}
                  className="text-xs font-medium text-red-600 hover:underline"
                >
                  {isEn ? 'Clear List' : 'Kosongkan Senarai'}
                </button>
              </div>
              <div className="mt-2 max-h-44 overflow-y-auto rounded-md border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="border-b border-slate-200 px-3 py-2">#</th>
                      <th className="border-b border-slate-200 px-3 py-2">
                        {isEn ? 'Student Name' : 'Nama Pelajar'}
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2">
                        {isEn ? 'IC No.' : 'No. K/P'}
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2">NDP</th>
                      <th className="border-b border-slate-200 px-3 py-2">Batch</th>
                      <th className="border-b border-slate-200 px-3 py-2 text-right">
                        {isEn ? 'Remove' : 'Buang'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewList.map((stu, idx) => (
                      <tr key={`${stu.nama}-${stu.noKp}-${idx}`}>
                        <td className="px-3 py-1.5 font-mono text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-1.5 font-medium text-slate-900">{stu.nama}</td>
                        <td className="px-3 py-1.5 font-mono text-slate-600">{stu.noKp || '-'}</td>
                        <td className="px-3 py-1.5 font-mono text-slate-600">{stu.ndp || '-'}</td>
                        <td className="px-3 py-1.5 font-mono text-[11px] font-semibold text-blue-700">
                          {effectiveBatch || (
                            <span className="text-red-600">
                              {isEn ? 'Required' : 'Wajib'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewList((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {isEn ? 'Cancel' : 'Batal'}
          </button>
          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={isBusy || previewList.length === 0 || !effectiveBatch}
            className="rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {isBusy
              ? isEn
                ? 'Saving...'
                : 'Menyimpan...'
              : isEn
                ? `Import ${previewList.length} Students`
                : `Import ${previewList.length} Pelajar`}
          </button>
        </div>
      </div>
    </div>
  );
};


