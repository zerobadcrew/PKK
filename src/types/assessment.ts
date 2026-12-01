export type LanguageCode = 'ms' | 'en';

export type SemesterNumber = 1 | 2 | 3 | 4;

export type PdfFolderMode = 'auto' | 'manual';

export type RubricScore = 3 | 2 | 1 | 0;

export interface RubricLevel {
  score: RubricScore;
  roman: 'i' | 'ii' | 'iii' | 'iv';
  description: string;
}

export interface SubModule {
  id: string;
  code: string;
  title: string;
  relativeWeight: number;
  selectedScore: RubricScore | null;
  levels: [RubricLevel, RubricLevel, RubricLevel, RubricLevel];
}

export type CriteriaKey = 'proses_kerja' | 'hasil_kerja' | 'sikap' | 'lisan';

export interface CriteriaSection {
  key: CriteriaKey;
  bhgnNumber: number;
  title: string;
  originalWeight: number; // Pemberat boleh ubah mengikut modul (lalai: 51, 34, 10, 5)
  subModules: SubModule[];
}

export type CoverAssessmentType =
  | 'UJIAN AMALI'
  | 'LAPORAN'
  | 'PERSEMBAHAN'
  | 'MINI PROJEK';

export interface CoverPageTemplate {
  id: string;
  name: string;
  sourceFileName?: string;
  isBuiltIn?: boolean;
  lampiranCode: string;
  institutionLines: string[];
  mainTitle: string;
  assessmentTypes: CoverAssessmentType[];
  activeAssessmentType: CoverAssessmentType;
  bilangan: string;
  programCodeName: string;
  courseCodeName: string;
  moduleCodeName: string;
  semester: string;
  tahap: string;
  workActivities: string[];
  tempohMasa: string;
  ppHeading: string;
  ppDate: string;
  ppdHeading: string;
  ppdDate: string;
  instructionsTitle: string;
  candidateInstructions: string[];
  logoUrl: string;
  ppSignatureUrl: string;
  ppdSignatureUrl: string;
  createdAt: string;
}

export type FolderPlacementMode = 'create_inside' | 'use_selected';

export interface ProgramConfig {
  name: string;
  driveFolderId?: string;
  driveFolderName?: string;
  driveFolderPath?: string;
  folderPlacement?: FolderPlacementMode;
}

export interface BatchConfig {
  name: string;
  programName?: string;
  driveFolderId?: string;
  driveFolderName?: string;
  driveFolderPath?: string;
  folderPlacement?: FolderPlacementMode;
}

export interface InstructorSettings {
  namaPengajar: string;
  program: string;
  programsList: string[];
  programConfigs?: ProgramConfig[];
  tandatangan: string;
  passingThreshold: number;
  tarikhPenilaian?: string;
  batchName: string;
  batchesList: string[];
  batchConfigs?: BatchConfig[];
  pdfFolderMode: PdfFolderMode;
  manualDriveFolderId: string;
  manualDriveFolderName: string;
  selectedCoverPageId?: string;
}

export interface AssessmentModule {
  id: string;
  groupName?: string;
  code: string;
  name: string;
  description: string;
  semester: SemesterNumber;
  sections: CriteriaSection[];
  updatedAt: string;
}

export interface CandidateInfo {
  studentId?: string;
  namaCalon: string;
  noKp: string;
  ndp?: string;
  masaMula: string;
  masaTamat: string;
  tarikh: string;
}

export interface StudentRosterItem {
  id: string;
  sheetRowNumber?: number;
  nama: string;
  noKp: string;
  ndp?: string;
  batchName?: string;
  createdAt: string;
}

export type UlasanMode = 'default' | 'auto' | 'manual';

export interface EvaluatorInfo {
  namaPegawai: string;
  tandatangan: string;
  tarikh: string;
  ulasan: string;
  ulasanMode?: UlasanMode;
}

export type DecisionStatus = 'Terampil' | 'Tidak Terampil';

export interface AssessmentFormState {
  id: string;
  sheetRowNumber?: number;
  moduleId?: string;
  moduleGroupName?: string;
  moduleCode?: string;
  moduleName?: string;
  moduleSemester?: SemesterNumber;
  programName?: string;
  batchName?: string;
  coverPageId?: string;
  coverPage?: CoverPageTemplate;
  candidate: CandidateInfo;
  sections: CriteriaSection[];
  evaluator: EvaluatorInfo;
  passingThreshold: number;
  manualDecision: DecisionStatus | null;
  createdAt: string;
  updatedAt: string;
  createdByEmail: string;
  createdByName: string;
}

export interface CalculatedSubModule extends SubModule {
  effectiveWeight: number;
  earnedMark: number;
}

export interface CalculatedSection extends Omit<CriteriaSection, 'subModules'> {
  subModules: CalculatedSubModule[];
  earnedMark: number;
  scoredCount: number;
  totalCount: number;
}

export interface AssessmentCalculation {
  sections: CalculatedSection[];
  totalMark: number;
  autoDecision: DecisionStatus;
  finalDecision: DecisionStatus;
  isComplete: boolean;
  scoredSubModules: number;
  totalSubModules: number;
}

export interface SavedAssessmentSummary {
  id: string;
  sheetRowNumber: number;
  tarikhSimpan: string;
  penggunaEmail: string;
  namaCalon: string;
  noKp: string;
  tarikhPenilaian: string;
  masaMula: string;
  masaTamat: string;
  markahProsesKerja: number;
  markahHasilKerja: number;
  markahSikap: number;
  markahLisan: number;
  jumlahMarkah: number;
  keputusan: DecisionStatus;
  pegawaiPenilai: string;
  ulasan: string;
  moduleGroupName?: string;
  moduleCode?: string;
  moduleName?: string;
  moduleSemester?: SemesterNumber;
  programName?: string;
  batchName?: string;
  formState: AssessmentFormState | null;
}
