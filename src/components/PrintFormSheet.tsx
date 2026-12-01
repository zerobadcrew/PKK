import React from 'react';
import { AssessmentFormState } from '../types/assessment';
import { calculateAssessmentScores, formatMark } from '../data/defaultTemplate';
import { formatDateDDMMYYYY } from '../utils/dateFormat';

interface PrintFormSheetProps {
  form: AssessmentFormState;
}

export const PrintFormSheet: React.FC<PrintFormSheetProps> = ({ form }) => {
  const calc = calculateAssessmentScores(form);
  const totalSectionWeight = calc.sections.reduce((sum, s) => sum + s.originalWeight, 0);

  return (
    <div id="lampiran1-print-sheet" className="lampiran-sheet mx-auto bg-white text-black">
      {/* Top right header */}
      <div className="flex items-center justify-between text-[9pt]">
        <span className="font-semibold uppercase">
          {form.moduleCode ? `${form.moduleCode}${form.moduleName ? ` — ${form.moduleName}` : ''}` : ''}
        </span>
        <span className="text-[10pt] font-normal tracking-wide">LAMPIRAN 1</span>
      </div>

      {/* Title */}
      <h1 className="mt-1 mb-2.5 text-center text-[10.5pt] font-bold uppercase tracking-tight">
        SKEMA PEMARKAHAN PENILAIAN PRESTASI - PENILAIAN KERJA KURSUS (PKK) PROGRAM SIJIL
      </h1>

      {/* Candidate Info Table */}
      <table className="lampiran-table mb-1.5">
        <colgroup>
          <col style={{ width: '32%' }} />
          <col style={{ width: '36%' }} />
          <col style={{ width: '32%' }} />
        </colgroup>
        <tbody>
          <tr>
            <td colSpan={2} className="font-bold">
              NAMA CALON: <span className="font-normal uppercase">{form.candidate.namaCalon}</span>
            </td>
            <td className="font-bold">
              NO. K/P: <span className="font-normal">{form.candidate.noKp}</span>
            </td>
          </tr>
          <tr>
            <td className="font-bold">
              MASA MULA: <span className="font-normal">{form.candidate.masaMula}</span>
            </td>
            <td className="font-bold">
              MASA TAMAT: <span className="font-normal">{form.candidate.masaTamat}</span>
            </td>
            <td className="font-bold">
              TARIKH: <span className="font-normal">{formatDateDDMMYYYY(form.candidate.tarikh)}</span>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Pengiraan Pemarkahan Formula Box */}
      <div className="mb-1.5 border border-black px-2 py-1.5 text-[8.5pt]">
        <div className="font-bold">Pengiraan Pemarkahan:</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-4 pl-16">
          <div className="inline-flex items-center gap-2 font-bold">
            <div className="text-center leading-tight">
              <div className="border-b border-black px-2 pb-0.5">Markah Diperolehi</div>
              <div className="pt-0.5">Markah Penuh</div>
            </div>
            <span>X % Pemberat</span>
          </div>
          <div className="ml-6 font-bold">
            % Pemberat akan ditentukan oleh pakar yang membangunkan soalan
          </div>
        </div>
      </div>

      {/* Main Evaluation Table */}
      <table className="lampiran-table">
        <colgroup>
          <col style={{ width: '7%' }} />
          <col style={{ width: '63%' }} />
          <col style={{ width: '6%' }} />
          <col style={{ width: '12%' }} />
          <col style={{ width: '12%' }} />
        </colgroup>
        <thead>
          <tr className="bg-[#d9d9d9]">
            <th rowSpan={2} className="text-center font-bold">
              BHGN
            </th>
            <th colSpan={2} rowSpan={2} className="text-center font-bold">
              KRITERIA PENILAIAN
            </th>
            <th colSpan={2} className="text-center font-bold">
              MARKAH
            </th>
          </tr>
          <tr className="bg-[#d9d9d9]">
            <th className="text-center font-bold">% Pemberat</th>
            <th className="text-center font-bold">Markah</th>
          </tr>
        </thead>
        <tbody>
          {calc.sections.map((section) => {
            const totalSectionRows = 1 + section.subModules.length * 5 + 1;
            return (
              <React.Fragment key={section.key}>
                {/* Section Header Row */}
                <tr>
                  <td rowSpan={totalSectionRows} className="text-center font-bold">
                    {section.bhgnNumber}
                  </td>
                  <td colSpan={2} className="bg-[#f3f4f6] font-bold">
                    {section.title} ({section.originalWeight}%)
                  </td>
                  <td className="bg-[#f3f4f6] text-center font-bold">% Pemberat</td>
                  <td className="bg-[#f3f4f6] text-center font-bold">Markah</td>
                </tr>

                {/* Sub-modules */}
                {section.subModules.map((sub) => (
                  <React.Fragment key={sub.id}>
                    <tr>
                      <td colSpan={2} className="bg-[#d9d9d9] font-bold">
                        {sub.code} {sub.title}
                      </td>
                      <td rowSpan={5} className="text-center text-[10pt] font-bold tabular-nums">
                        {formatMark(sub.effectiveWeight)}%
                      </td>
                      <td rowSpan={5} className="text-center text-[10pt] font-bold tabular-nums">
                        {sub.selectedScore !== null ? formatMark(sub.earnedMark) : '-'}
                      </td>
                    </tr>
                    {sub.levels.map((lvl) => {
                      const isSelected = sub.selectedScore === lvl.score;
                      return (
                        <tr key={lvl.score} className={isSelected ? 'bg-blue-50/70' : ''}>
                          <td className={isSelected ? 'font-bold' : ''}>
                            {lvl.roman}. {lvl.description}
                          </td>
                          <td className="text-center tabular-nums">
                            {isSelected ? (
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-black font-bold">
                                {lvl.score}
                              </span>
                            ) : (
                              <span>{lvl.score}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}

                {/* Section Total Row */}
                <tr>
                  <td colSpan={3} className="text-center font-bold">
                    Markah diperolehi - (Bahagian {section.bhgnNumber})
                  </td>
                  <td className="text-center text-[10pt] font-bold tabular-nums">
                    {formatMark(section.earnedMark)}
                  </td>
                </tr>
              </React.Fragment>
            );
          })}

          {/* Grand Total Row */}
          <tr className="bg-[#d9d9d9]">
            <td colSpan={4} className="text-center font-bold">
              <div>JUMLAH MARKAH KESELURUHAN</div>
              <div className="text-[7.5pt]">
                (Bahagian 1 + Bahagian 2 + Bahagian 3 + Bahagian 4) {formatMark(totalSectionWeight)}%
              </div>
            </td>
            <td className="text-center text-[11pt] font-bold tabular-nums">
              {formatMark(calc.totalMark)}%
            </td>
          </tr>
        </tbody>
      </table>

      {/* Footer Keputusan */}
      <div className="mt-4 break-inside-avoid">
        <div className="text-[10pt] font-bold">
          Keputusan:{' '}
          <span className={calc.finalDecision !== 'Terampil' ? 'line-through decoration-2' : 'underline'}>
            Terampil
          </span>
          {' / '}
          <span
            className={
              calc.finalDecision !== 'Tidak Terampil' ? 'line-through decoration-2' : 'underline'
            }
          >
            Tidak Terampil*
          </span>
        </div>
        <div className="text-[8.5pt] italic">(*potong yang mana tidak berkenaan)</div>

        {/* Evaluator Table */}
        <table className="lampiran-table mt-3">
          <colgroup>
            <col style={{ width: '36%' }} />
            <col style={{ width: '64%' }} />
          </colgroup>
          <tbody>
            <tr>
              <td className="text-center font-bold">NAMA PEGAWAI PENILAI</td>
              <td className="text-center font-bold uppercase">{form.evaluator.namaPegawai}</td>
            </tr>
            <tr>
              <td className="text-center font-bold">TANDATANGAN PEGAWAI PENILAI</td>
              <td className="h-7 text-center italic">{form.evaluator.tandatangan}</td>
            </tr>
            <tr>
              <td className="text-center font-bold">TARIKH</td>
              <td className="text-center">{formatDateDDMMYYYY(form.evaluator.tarikh)}</td>
            </tr>
            <tr>
              <td className="text-center font-bold">ULASAN (jika ada)</td>
              <td className="min-h-8 text-left">{form.evaluator.ulasan?.trim() || '-'}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
