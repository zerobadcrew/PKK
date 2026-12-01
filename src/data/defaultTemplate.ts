import {
  AssessmentCalculation,
  AssessmentFormState,
  AssessmentModule,
  CalculatedSection,
  CriteriaSection,
  DecisionStatus,
  EvaluatorInfo,
  InstructorSettings,
  LanguageCode,
  RubricScore,
  SavedAssessmentSummary,
  SemesterNumber,
  StudentRosterItem,
  SubModule,
  UlasanMode,
} from '../types/assessment';

export const DEFAULT_START_TIME = '8.00 am';
export const DEFAULT_END_TIME = '4.30 pm';

export const DEFAULT_INSTRUCTOR_SETTINGS: InstructorSettings = {
  namaPengajar: 'MOHD SABRI BIN MOHD SARIF',
  program: 'PROGRAM SIJIL — PENILAIAN KERJA KURSUS (PKK)',
  programsList: ['PROGRAM SIJIL — PENILAIAN KERJA KURSUS (PKK)'],
  tandatangan: '',
  passingThreshold: 60,
  tarikhPenilaian: new Date().toISOString().split('T')[0],
  batchName: 'BATCH 2026',
  batchesList: ['BATCH 2026'],
  pdfFolderMode: 'auto',
  manualDriveFolderId: '',
  manualDriveFolderName: '',
};

export const DEFAULT_SECTIONS: CriteriaSection[] = [
  {
    key: 'proses_kerja',
    bhgnNumber: 1,
    title: 'Proses kerja',
    originalWeight: 51,
    subModules: [
      {
        id: 'pm-2-1',
        code: '2.1',
        title: 'Bahan dan peralatan dipilih mengikut senarai bahan dan peralatan.',
        relativeWeight: 17,
        selectedScore: null,
        levels: [
          { score: 3, roman: 'i', description: 'Pemilihan bahan dan peralatan tepat.' },
          { score: 2, roman: 'ii', description: 'Pemilihan bahan atau peralatan tepat.' },
          { score: 1, roman: 'iii', description: 'Pemilihan bahan dan peralatan tidak tepat.' },
          { score: 0, roman: 'iv', description: 'Tidak menyediakan bahan dan peralatan.' },
        ],
      },
      {
        id: 'pm-2-2',
        code: '2.2',
        title: 'Guna scan tool mengikut prosedur yang betul.',
        relativeWeight: 17,
        selectedScore: null,
        levels: [
          { score: 3, roman: 'i', description: 'Prosedur dilakukan dengan betul dan sempurna.' },
          { score: 2, roman: 'ii', description: 'Prosedur dilakukan dengan betul tetapi tidak sempurna.' },
          { score: 1, roman: 'iii', description: 'Prosedur dilakukan tidak betul dan tidak sempurna.' },
          { score: 0, roman: 'iv', description: 'Prosedur tidak dilakukan.' },
        ],
      },
      {
        id: 'pm-2-3',
        code: '2.3',
        title: 'Diagnosis troubleshooting dengan rujuk kertas laporan',
        relativeWeight: 17,
        selectedScore: null,
        levels: [
          { score: 3, roman: 'i', description: 'Diagnosis yang betul dan tepat.' },
          { score: 2, roman: 'ii', description: 'Diagnosis yang betul tetapi tidak tepat.' },
          { score: 1, roman: 'iii', description: 'Diagnosis tidak betul dan tidak tepat.' },
          { score: 0, roman: 'iv', description: 'Diagnosis tidak dilakukan.' },
        ],
      },
    ],
  },
  {
    key: 'hasil_kerja',
    bhgnNumber: 2,
    title: 'Hasil kerja',
    originalWeight: 34,
    subModules: [
      {
        id: 'hk-3-1',
        code: '3.1',
        title: 'Kerja disiapkan dalam tempoh yang ditetapkan.',
        relativeWeight: 11,
        selectedScore: null,
        levels: [
          { score: 3, roman: 'i', description: 'Kerja siap dalam tempoh yang telah ditetapkan' },
          { score: 2, roman: 'ii', description: 'Kerja siap tidak mengikut tempoh masa ditetapkan' },
          { score: 1, roman: 'iii', description: 'Kerja siap dalam tempoh yang lama' },
          { score: 0, roman: 'iv', description: 'Kerja tidak siap dilakukan' },
        ],
      },
      {
        id: 'hk-3-2',
        code: '3.2',
        title: 'Penggunaan peralatan/ kelengkapan yang betul',
        relativeWeight: 11,
        selectedScore: null,
        levels: [
          {
            score: 3,
            roman: 'i',
            description: 'Penggunaan peralatan/ kelengkapan yang sesuai dan kerja selamat dilakukan',
          },
          { score: 2, roman: 'ii', description: 'Penggunaan peralatan/ kelengkapan tidak sesuai' },
          { score: 1, roman: 'iii', description: 'Penggunaan peralatan/ kelengkapan yang salah' },
          { score: 0, roman: 'iv', description: 'Tidak tahu penggunaan peralatan/ kelengkapan' },
        ],
      },
      {
        id: 'hk-3-3',
        code: '3.3',
        title: 'Merekodkan hasil pemeriksaan',
        relativeWeight: 12,
        selectedScore: null,
        levels: [
          { score: 3, roman: 'i', description: 'Rekod pemeriksaan lengkap dan teratur' },
          { score: 2, roman: 'ii', description: 'Rekod pemeriksaan yang tidak lengkap' },
          { score: 1, roman: 'iii', description: 'Tidak merekodkan pemeriksaan' },
          { score: 0, roman: 'iv', description: 'Tidak menyediakan report hasil pemeriksaan' },
        ],
      },
    ],
  },
  {
    key: 'sikap',
    bhgnNumber: 3,
    title: 'Sikap/Keselamatan dan Persekitaran',
    originalWeight: 10,
    subModules: [
      {
        id: 'sk-4-1',
        code: '4.1',
        title: 'Hadir penilaian tepat pada masa yang ditetapkan.',
        relativeWeight: 5,
        selectedScore: null,
        levels: [
          { score: 3, roman: 'i', description: 'Hadir penilaian tepat pada masa yang ditetapkan.' },
          {
            score: 2,
            roman: 'ii',
            description: 'Hadir penilaian lewat dalam lingkungan 10 minit dari masa mula ujian.',
          },
          {
            score: 1,
            roman: 'iii',
            description: 'Hadir penilaian lewat selepas 15 minit masa ujian berjalan.',
          },
          {
            score: 0,
            roman: 'iv',
            description: 'Hadir penilaian lewat selepas 30 minit masa ujian berjalan.',
          },
        ],
      },
      {
        id: 'sk-4-2',
        code: '4.2',
        title: 'Maklumat dikumpul, diolah dan diaplikasi mengikut keperluan.',
        relativeWeight: 5,
        selectedScore: null,
        levels: [
          {
            score: 3,
            roman: 'i',
            description: 'Maklumat dikumpul, diolah dan diaplikasi mengikut keperluan.',
          },
          {
            score: 2,
            roman: 'ii',
            description: 'Maklumat dikumpul dan diolah mengikut keperluan tetapi tidak diaplikasi.',
          },
          {
            score: 1,
            roman: 'iii',
            description: 'Maklumat dikumpul tapi tidak diolah dan tidak diaplikasi mengikut keperluan.',
          },
          {
            score: 0,
            roman: 'iv',
            description: 'Maklumat tidak dikumpul, diolah dan diaplikasi mengikut keperluan.',
          },
        ],
      },
    ],
  },
  {
    key: 'lisan',
    bhgnNumber: 4,
    title: 'Lisan',
    originalWeight: 5,
    subModules: [
      {
        id: 'ls-5-1',
        code: '5.1',
        title: 'Penilaian Lisan dan Soal Jawab',
        relativeWeight: 5,
        selectedScore: null,
        levels: [
          { score: 3, roman: 'i', description: 'Jawapan sangat memuaskan.' },
          { score: 2, roman: 'ii', description: 'Jawapan memuaskan.' },
          { score: 1, roman: 'iii', description: 'Jawapan tidak memuaskan.' },
          { score: 0, roman: 'iv', description: 'Tiada jawapan diberikan.' },
        ],
      },
    ],
  },
];

export function cloneSections(sections: CriteriaSection[]): CriteriaSection[] {
  return sections.map((sec) => ({
    ...sec,
    subModules: sec.subModules.map((sub) => ({
      ...sub,
      levels: [
        { ...sub.levels[0] },
        { ...sub.levels[1] },
        { ...sub.levels[2] },
        { ...sub.levels[3] },
      ],
    })),
  }));
}

export const DEFAULT_MODULES: AssessmentModule[] = [
  {
    id: 'mod-pkk-01',
    groupName: 'STAS03-33-02 — ELECTRICAL & ELECTRONIC SYSTEM DIAGNOSIS',
    code: 'UA 1',
    name: 'UJIAN AMALI 1',
    description:
      'Diagnosis Scan Tool & Troubleshooting (Lampiran 1 Asal) — pemilihan bahan, penggunaan scan tool, diagnosis laporan, hasil kerja, sikap, dan lisan.',
    semester: 1,
    sections: cloneSections(DEFAULT_SECTIONS),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'mod-pkk-02',
    groupName: 'STAS03-33-03 — VEHICLE PERIODIC MAINTENANCE',
    code: 'UA 1',
    name: 'UJIAN AMALI 1',
    description:
      'Servis & Penyelenggaraan Berkala Sistem Kenderaan mengikut pemberat asal 51% Proses Kerja, 34% Hasil Kerja, 10% Sikap, dan 5% Lisan.',
    semester: 2,
    sections: cloneSections(DEFAULT_SECTIONS),
    updatedAt: new Date().toISOString(),
  },
];

export function getModuleTotalWeight(sections: CriteriaSection[]): number {
  return roundMark(sections.reduce((sum, sec) => sum + (Number(sec.originalWeight) || 0), 0));
}

export function rebalanceSectionsTo100(sections: CriteriaSection[]): CriteriaSection[] {
  const cloned = cloneSections(sections);
  const total = cloned.reduce((sum, sec) => sum + Math.max(0, Number(sec.originalWeight) || 0), 0);

  if (total <= 0) {
    const equal = roundMark(100 / Math.max(1, cloned.length));
    let running = 0;
    return cloned.map((sec, idx) => {
      if (idx === cloned.length - 1) {
        return { ...sec, originalWeight: roundMark(Math.max(0, 100 - running)) };
      }
      running += equal;
      return { ...sec, originalWeight: equal };
    });
  }

  let running = 0;
  return cloned.map((sec, idx) => {
    if (idx === cloned.length - 1) {
      return { ...sec, originalWeight: roundMark(Math.max(0, 100 - running)) };
    }
    const scaled = roundMark((Math.max(0, Number(sec.originalWeight) || 0) / total) * 100);
    running += scaled;
    return { ...sec, originalWeight: scaled };
  });
}

export function createBlankModule(
  code: string,
  name: string,
  description = '',
  customWeights?: Partial<Record<CriteriaSection['key'], number>>,
  semester: SemesterNumber = 1,
  groupName = ''
): AssessmentModule {
  const sections = cloneSections(DEFAULT_SECTIONS).map((sec) => {
    const customW = customWeights?.[sec.key];
    return typeof customW === 'number' && Number.isFinite(customW) && customW >= 0
      ? { ...sec, originalWeight: roundMark(customW) }
      : sec;
  });

  return {
    id: `mod-${Date.now().toString(36)}`,
    groupName: groupName.trim() || undefined,
    code: code.trim().toUpperCase(),
    name: name.trim(),
    description: description.trim(),
    semester,
    sections,
    updatedAt: new Date().toISOString(),
  };
}

export function createNewAssessment(
  evaluatorName = DEFAULT_INSTRUCTOR_SETTINGS.namaPengajar,
  userEmail = '',
  userName = '',
  customSections?: CriteriaSection[],
  moduleInfo?: {
    id: string;
    groupName?: string;
    code: string;
    name: string;
    semester?: SemesterNumber;
  },
  passingThreshold = 60,
  tandatangan = '',
  batchName = DEFAULT_INSTRUCTOR_SETTINGS.batchName,
  programName = DEFAULT_INSTRUCTOR_SETTINGS.program,
  assessmentDate?: string
): AssessmentFormState {
  const today = new Date().toISOString().split('T')[0];
  const resolvedDate = (assessmentDate || '').trim() || today;
  const baseSections = customSections ? cloneSections(customSections) : cloneSections(DEFAULT_SECTIONS);
  baseSections.forEach((sec) =>
    sec.subModules.forEach((sub) => {
      sub.selectedScore = null;
    })
  );

  return {
    id: `PKK-${Date.now().toString(36).toUpperCase()}`,
    moduleId: moduleInfo?.id,
    moduleGroupName: moduleInfo?.groupName?.trim() || undefined,
    moduleCode: moduleInfo?.code,
    moduleName: moduleInfo?.name,
    moduleSemester: moduleInfo?.semester,
    programName,
    batchName,
    candidate: {
      namaCalon: '',
      noKp: '',
      ndp: '',
      masaMula: DEFAULT_START_TIME,
      masaTamat: DEFAULT_END_TIME,
      tarikh: resolvedDate,
    },
    sections: baseSections,
    evaluator: {
      namaPegawai: evaluatorName || DEFAULT_INSTRUCTOR_SETTINGS.namaPengajar,
      tandatangan,
      tarikh: resolvedDate,
      ulasan: '-',
      ulasanMode: 'default',
    },
    passingThreshold,
    manualDecision: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdByEmail: userEmail,
    createdByName: userName,
  };
}

export function createBlankSubModule(section: CriteriaSection): SubModule {
  const nextIndex = section.subModules.length + 1;
  const prefix = section.bhgnNumber + 1;
  const avgWeight =
    section.subModules.length > 0
      ? Number(
          (
            section.subModules.reduce((acc, s) => acc + Math.max(1, s.relativeWeight), 0) /
            section.subModules.length
          ).toFixed(2)
        )
      : section.originalWeight;

  return {
    id: `sub-${section.key}-${Date.now().toString(36)}`,
    code: `${prefix}.${nextIndex}`,
    title: `Kriteria Tambahan ${prefix}.${nextIndex}`,
    relativeWeight: avgWeight,
    selectedScore: null,
    levels: [
      { score: 3, roman: 'i', description: 'Dilaksanakan dengan sangat baik, tepat dan sempurna.' },
      { score: 2, roman: 'ii', description: 'Dilaksanakan dengan betul tetapi kurang sempurna.' },
      { score: 1, roman: 'iii', description: 'Dilaksanakan dengan tidak tepat atau tidak lengkap.' },
      { score: 0, roman: 'iv', description: 'Tidak dilaksanakan langsung.' },
    ],
  };
}

export function roundMark(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatMark(value: number): string {
  const rounded = roundMark(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

export function calculateAssessmentScores(form: AssessmentFormState): AssessmentCalculation {
  let totalMarkRaw = 0;
  let scoredSubModules = 0;
  let totalSubModules = 0;

  const calculatedSections: CalculatedSection[] = form.sections.map((section) => {
    const totalRelWeight = section.subModules.reduce(
      (sum, sub) => sum + (sub.relativeWeight > 0 ? sub.relativeWeight : 1),
      0
    );

    let sectionEarnedRaw = 0;
    let sectionScoredCount = 0;

    const calculatedSubModules = section.subModules.map((sub) => {
      const rel = sub.relativeWeight > 0 ? sub.relativeWeight : 1;
      const effectiveWeight =
        totalRelWeight > 0 ? (rel / totalRelWeight) * section.originalWeight : 0;

      const isScored = sub.selectedScore !== null;
      const scoreVal = sub.selectedScore ?? 0;
      const earnedMarkRaw = isScored ? (scoreVal / 3) * effectiveWeight : 0;

      if (isScored) {
        sectionScoredCount += 1;
        scoredSubModules += 1;
      }
      totalSubModules += 1;
      sectionEarnedRaw += earnedMarkRaw;

      return {
        ...sub,
        effectiveWeight: roundMark(effectiveWeight),
        earnedMark: roundMark(earnedMarkRaw),
      };
    });

    const sectionEarned = roundMark(sectionEarnedRaw);
    totalMarkRaw += sectionEarnedRaw;

    return {
      ...section,
      subModules: calculatedSubModules,
      earnedMark: sectionEarned,
      scoredCount: sectionScoredCount,
      totalCount: section.subModules.length,
    };
  });

  const totalMark = roundMark(totalMarkRaw);
  const autoDecision = totalMark > form.passingThreshold ? 'Terampil' : 'Tidak Terampil';
  const finalDecision = form.manualDecision ?? autoDecision;

  return {
    sections: calculatedSections,
    totalMark,
    autoDecision,
    finalDecision,
    isComplete: totalSubModules > 0 && scoredSubModules === totalSubModules,
    scoredSubModules,
    totalSubModules,
  };
}

export function resolveUlasanMode(evaluator?: Partial<EvaluatorInfo>): UlasanMode {
  if (
    evaluator?.ulasanMode === 'default' ||
    evaluator?.ulasanMode === 'auto' ||
    evaluator?.ulasanMode === 'manual'
  ) {
    return evaluator.ulasanMode;
  }
  const trimmed = (evaluator?.ulasan || '').trim();
  if (!trimmed || trimmed === '-') return 'default';
  return 'manual';
}

export function generateAutoUlasan(
  form: AssessmentFormState,
  calcInput?: AssessmentCalculation,
  lang: LanguageCode = 'ms'
): string {
  const calc = calcInput ?? calculateAssessmentScores(form);

  if (calc.scoredSubModules === 0) {
    return lang === 'en'
      ? 'Candidate performance assessment is currently in progress; no scores have been recorded yet.'
      : 'Penilaian prestasi calon sedang dijalankan; markah belum direkodkan.';
  }

  const sortedByPct = [...calc.sections].sort((a, b) => {
    const pctA = a.originalWeight > 0 ? a.earnedMark / a.originalWeight : 0;
    const pctB = b.originalWeight > 0 ? b.earnedMark / b.originalWeight : 0;
    return pctB - pctA;
  });

  const topTitle = sortedByPct[0]?.title || 'Proses kerja';
  const lowTitle = sortedByPct[sortedByPct.length - 1]?.title || 'Hasil kerja';
  const scoreText = `${formatMark(calc.totalMark)}%`;

  if (lang === 'en') {
    if (calc.finalDecision === 'Terampil') {
      if (calc.totalMark >= 85) {
        return `Candidate demonstrated excellent performance (${scoreText}) with strong mastery in ${topTitle}, fully meeting competency standards.`;
      }
      if (calc.totalMark >= 70) {
        return `Candidate achieved Competent status (${scoreText}) with solid execution in ${topTitle}; maintain consistent work standards.`;
      }
      return `Candidate achieved Competent status (${scoreText}), with room to enhance precision in ${lowTitle}.`;
    }
    if (calc.totalMark >= 45) {
      return `Candidate has not yet achieved Competent status (${scoreText}) and requires targeted guidance in ${lowTitle}.`;
    }
    return `Candidate has not mastered the required competencies (${scoreText}) and requires intensive retraining in ${lowTitle}.`;
  }

  if (calc.finalDecision === 'Terampil') {
    if (calc.totalMark >= 85) {
      return `Calon mempamerkan prestasi cemerlang (${scoreText}) serta menguasai bahagian ${topTitle} dengan sangat baik dan menepati piawaian kompetensi.`;
    }
    if (calc.totalMark >= 70) {
      return `Calon mencapai tahap Terampil (${scoreText}) dengan penguasaan yang baik dalam bahagian ${topTitle}; teruskan amalan kerja yang konsisten.`;
    }
    return `Calon mencapai tahap Terampil (${scoreText}), namun digalakkan meningkatkan ketelitian pada bahagian ${lowTitle}.`;
  }

  if (calc.totalMark >= 45) {
    return `Calon belum mencapai tahap Terampil (${scoreText}) dan memerlukan bimbingan serta latihan penambahbaikan pada bahagian ${lowTitle}.`;
  }
  return `Calon belum menguasai kompetensi yang ditetapkan (${scoreText}) dan perlu mengulang latihan serta bimbingan intensif dalam bahagian ${lowTitle}.`;
}

export function autoGenerateSectionScores(
  sections: CriteriaSection[],
  passingThreshold: number,
  targetPercent?: number | null,
  manualDecision?: DecisionStatus | null
): CriteriaSection[] {
  const cloned = cloneSections(sections);
  const items: Array<{ secIdx: number; subIdx: number; weight: number }> = [];
  let totalMaxWeight = 0;

  cloned.forEach((sec, secIdx) => {
    const totalRel = sec.subModules.reduce(
      (sum, sub) => sum + (sub.relativeWeight > 0 ? sub.relativeWeight : 1),
      0
    );
    sec.subModules.forEach((sub, subIdx) => {
      const rel = sub.relativeWeight > 0 ? sub.relativeWeight : 1;
      const effWeight = totalRel > 0 ? (rel / totalRel) * sec.originalWeight : 0;
      items.push({ secIdx, subIdx, weight: effWeight });
      totalMaxWeight += effWeight;
    });
  });

  if (items.length === 0 || totalMaxWeight <= 0) {
    return cloned;
  }

  let resolvedTarget: number;
  if (typeof targetPercent === 'number' && Number.isFinite(targetPercent)) {
    resolvedTarget = Math.max(0, Math.min(totalMaxWeight, targetPercent));
  } else if (manualDecision === 'Tidak Terampil') {
    const maxFail = Math.max(20, Math.min(totalMaxWeight, passingThreshold - 4));
    const minFail = Math.max(15, maxFail - 22);
    resolvedTarget = minFail + Math.random() * Math.max(1, maxFail - minFail);
  } else {
    const minPass = Math.min(totalMaxWeight, Math.max(passingThreshold + 8, 70));
    const maxPass = Math.min(totalMaxWeight, 94);
    resolvedTarget =
      maxPass > minPass
        ? minPass + Math.random() * (maxPass - minPass)
        : Math.min(totalMaxWeight, passingThreshold + 5);
  }

  const targetRatio = Math.max(0, Math.min(1, resolvedTarget / totalMaxWeight));
  const scores: Array<0 | 1 | 2 | 3> = items.map(() => {
    const noisy = targetRatio * 3 + (Math.random() - 0.5) * 1.1;
    const clamped = Math.max(0, Math.min(3, Math.round(noisy)));
    return clamped as 0 | 1 | 2 | 3;
  });

  const computeSum = (arr: Array<0 | 1 | 2 | 3>): number =>
    arr.reduce<number>((sum, sc, idx) => sum + (sc / 3) * items[idx].weight, 0);

  let currentSum = computeSum(scores);
  let bestDiff = Math.abs(currentSum - resolvedTarget);
  const scoreChoices: Array<0 | 1 | 2 | 3> = [0, 1, 2, 3];

  for (let iter = 0; iter < 320 && bestDiff > 0.15; iter++) {
    let improved = false;
    const order = items.map((_, i) => i).sort(() => Math.random() - 0.5);

    for (const i of order) {
      const origScore = scores[i];
      const shuffledChoices = [...scoreChoices].sort(() => Math.random() - 0.5);
      for (const candidateScore of shuffledChoices) {
        if (candidateScore === origScore) continue;
        const nextSum =
          currentSum -
          (origScore / 3) * items[i].weight +
          (candidateScore / 3) * items[i].weight;
        const nextDiff = Math.abs(nextSum - resolvedTarget);
        if (nextDiff < bestDiff - 1e-6) {
          scores[i] = candidateScore;
          currentSum = nextSum;
          bestDiff = nextDiff;
          improved = true;
          break;
        }
      }
      if (bestDiff <= 0.15) break;
    }

    if (!improved) break;
  }

  items.forEach((item, idx) => {
    cloned[item.secIdx].subModules[item.subIdx].selectedScore = scores[idx];
  });

  return cloned;
}

export function doesRecordMatchModule(
  record: SavedAssessmentSummary,
  module?: Pick<AssessmentModule, 'id' | 'code' | 'name' | 'semester' | 'groupName'> | null
): boolean {
  if (!module) return true;

  const recModuleId = (record.formState?.moduleId || '').trim();
  if (recModuleId) {
    return recModuleId === module.id;
  }

  const recCode = (record.moduleCode || record.formState?.moduleCode || '').trim().toUpperCase();
  const recName = (record.moduleName || record.formState?.moduleName || '').trim().toUpperCase();
  const recGroup = (record.moduleGroupName || record.formState?.moduleGroupName || '')
    .trim()
    .toUpperCase();
  const modGroup = (module.groupName || '').trim().toUpperCase();
  const recSem = record.moduleSemester ?? record.formState?.moduleSemester;

  if (recCode || recName) {
    if (recCode && recCode !== module.code.trim().toUpperCase()) return false;
    if (recName && recName !== module.name.trim().toUpperCase()) return false;
    if (modGroup && recGroup && recGroup !== modGroup) {
      return false;
    }
    if (Boolean(modGroup) !== Boolean(recGroup)) {
      return false;
    }
    if (recSem && recSem !== module.semester) return false;
    return true;
  }

  return module.id === DEFAULT_MODULES[0]?.id;
}

export function doesRecordMatchStudentAndModule(
  record: SavedAssessmentSummary,
  student: Pick<StudentRosterItem, 'nama' | 'noKp' | 'batchName'>,
  module?: Pick<AssessmentModule, 'id' | 'code' | 'name' | 'semester' | 'groupName'> | null,
  activeBatch?: string
): boolean {
  const targetBatch = (student.batchName || activeBatch || '').trim().toUpperCase();
  const recBatch = (record.batchName || record.formState?.batchName || '').trim().toUpperCase();
  if (recBatch && targetBatch && recBatch !== targetBatch) {
    return false;
  }

  const studentNoKp = (student.noKp || '').trim();
  const recNoKp = (record.noKp || '').trim();
  const studentMatch =
    (studentNoKp.length > 0 && recNoKp === studentNoKp) ||
    record.namaCalon.trim().toUpperCase() === student.nama.trim().toUpperCase();
  if (!studentMatch) {
    return false;
  }

  return doesRecordMatchModule(record, module);
}

export interface ModuleRecordBucket {
  bucketKey: string;
  moduleId?: string;
  semester?: SemesterNumber;
  groupName: string;
  moduleCode: string;
  moduleName: string;
  programName: string;
  batchName: string;
  records: SavedAssessmentSummary[];
}

export function resolveRecordModuleIdentity(
  record: SavedAssessmentSummary,
  modules: AssessmentModule[] = []
): {
  bucketKey: string;
  moduleId?: string;
  semester?: SemesterNumber;
  groupName: string;
  moduleCode: string;
  moduleName: string;
  programName: string;
  batchName: string;
} {
  const recModId = (record.formState?.moduleId || '').trim();
  const rawCode = (record.moduleCode || record.formState?.moduleCode || '').trim();
  const rawName = (record.moduleName || record.formState?.moduleName || '').trim();
  const rawGroup = (record.moduleGroupName || record.formState?.moduleGroupName || '').trim();
  const rawSem = record.moduleSemester ?? record.formState?.moduleSemester;

  const matched =
    (recModId ? modules.find((m) => m.id === recModId) : undefined) ||
    modules.find(
      (m) =>
        rawCode &&
        m.code.trim().toUpperCase() === rawCode.toUpperCase() &&
        (!rawName || m.name.trim().toUpperCase() === rawName.toUpperCase()) &&
        (!rawGroup || (m.groupName || '').trim().toUpperCase() === rawGroup.toUpperCase()) &&
        (!rawSem || m.semester === rawSem)
    );

  const moduleId = matched?.id || recModId || undefined;
  const semester = (rawSem || matched?.semester) as SemesterNumber | undefined;
  const groupName = rawGroup || matched?.groupName || '';
  const moduleCode = rawCode || matched?.code || 'MODUL';
  const moduleName = rawName || matched?.name || '';
  const programName = (record.programName || record.formState?.programName || '').trim();
  const batchName = (record.batchName || record.formState?.batchName || '').trim();

  const bucketKey = moduleId
    ? `ID::${moduleId}`
    : `SEM${semester || 0}::${groupName.toUpperCase()}::${moduleCode.toUpperCase()}::${moduleName.toUpperCase()}`;

  return {
    bucketKey,
    moduleId,
    semester,
    groupName,
    moduleCode,
    moduleName,
    programName,
    batchName,
  };
}

export function filterRecordsForModuleScope(
  records: SavedAssessmentSummary[],
  targetModule?: Pick<AssessmentModule, 'id' | 'code' | 'name' | 'semester' | 'groupName'> | null,
  batchFilter?: string
): SavedAssessmentSummary[] {
  const normBatch = (batchFilter || '').trim().toUpperCase();
  return records.filter((rec) => {
    if (!doesRecordMatchModule(rec, targetModule)) return false;
    if (normBatch) {
      const recBatch = (rec.batchName || rec.formState?.batchName || '').trim().toUpperCase();
      if (recBatch && recBatch !== normBatch) return false;
    }
    return true;
  });
}

export function groupRecordsByModuleAndSubModule(
  records: SavedAssessmentSummary[],
  modules: AssessmentModule[] = []
): ModuleRecordBucket[] {
  const map = new Map<string, ModuleRecordBucket>();

  records.forEach((rec) => {
    const info = resolveRecordModuleIdentity(rec, modules);
    const existing = map.get(info.bucketKey);
    if (existing) {
      existing.records.push(rec);
      if (!existing.programName && info.programName) existing.programName = info.programName;
      if (!existing.batchName && info.batchName) existing.batchName = info.batchName;
    } else {
      map.set(info.bucketKey, {
        ...info,
        records: [rec],
      });
    }
  });

  return Array.from(map.values()).sort((a, b) => {
    const semCmp = (a.semester || 99) - (b.semester || 99);
    if (semCmp !== 0) return semCmp;
    const grpCmp = (a.groupName || 'zzz').localeCompare(b.groupName || 'zzz');
    if (grpCmp !== 0) return grpCmp;
    const codeCmp = a.moduleCode.localeCompare(b.moduleCode);
    if (codeCmp !== 0) return codeCmp;
    return a.moduleName.localeCompare(b.moduleName);
  });
}
