import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { AssessmentModule, CriteriaSection, RubricLevel, SemesterNumber } from '../types/assessment';
import { cloneSections, DEFAULT_SECTIONS } from '../data/defaultTemplate';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const firebaseAuth = getAuth(app);

export const SHARED_MODULES_COLLECTION = 'shared_modules';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth.currentUser?.uid,
      email: firebaseAuth.currentUser?.email,
      emailVerified: firebaseAuth.currentUser?.emailVerified,
      isAnonymous: firebaseAuth.currentUser?.isAnonymous,
      tenantId: firebaseAuth.currentUser?.tenantId,
      providerInfo:
        firebaseAuth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();

export function sanitizeModuleId(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 128);
  return cleaned || `mod-${Date.now().toString(36)}`;
}

function normalizeSemesterValue(val: unknown): SemesterNumber {
  const num = Number(val);
  if (num === 2 || num === 3 || num === 4) return num;
  return 1;
}

function sanitizeRubricLevels(levels: RubricLevel[] | undefined): [RubricLevel, RubricLevel, RubricLevel, RubricLevel] {
  const defaults: [RubricLevel, RubricLevel, RubricLevel, RubricLevel] = [
    { score: 3, roman: 'i', description: '' },
    { score: 2, roman: 'ii', description: '' },
    { score: 1, roman: 'iii', description: '' },
    { score: 0, roman: 'iv', description: '' },
  ];
  if (!Array.isArray(levels) || levels.length !== 4) return defaults;
  return [0, 1, 2, 3].map((idx) => {
    const lv = levels[idx] || defaults[idx];
    const score = lv.score === 3 || lv.score === 2 || lv.score === 1 || lv.score === 0 ? lv.score : defaults[idx].score;
    const roman = lv.roman === 'i' || lv.roman === 'ii' || lv.roman === 'iii' || lv.roman === 'iv' ? lv.roman : defaults[idx].roman;
    return {
      score,
      roman,
      description: String(lv.description || '').slice(0, 800),
    };
  }) as [RubricLevel, RubricLevel, RubricLevel, RubricLevel];
}

function sanitizeSectionsForFirestore(sections: CriteriaSection[] | undefined): CriteriaSection[] {
  const source: CriteriaSection[] =
    Array.isArray(sections) && sections.length > 0 ? sections : cloneSections(DEFAULT_SECTIONS);
  return source.slice(0, 10).map((sec, sIdx) => ({
    key:
      sec.key === 'proses_kerja' ||
      sec.key === 'hasil_kerja' ||
      sec.key === 'sikap' ||
      sec.key === 'lisan'
        ? sec.key
        : 'proses_kerja',
    bhgnNumber: Number.isFinite(Number(sec.bhgnNumber)) ? Number(sec.bhgnNumber) : sIdx + 2,
    title: String(sec.title || '').slice(0, 200),
    originalWeight: Number.isFinite(Number(sec.originalWeight)) ? Number(sec.originalWeight) : 0,
    subModules: Array.isArray(sec.subModules)
      ? sec.subModules.slice(0, 40).map((sub, subIdx) => ({
          id: sanitizeModuleId(sub.id || `sub-${sIdx}-${subIdx}`),
          code: String(sub.code || '').slice(0, 40),
          title: String(sub.title || '').slice(0, 400),
          relativeWeight: Number.isFinite(Number(sub.relativeWeight)) ? Number(sub.relativeWeight) : 0,
          selectedScore: null,
          levels: sanitizeRubricLevels(sub.levels),
        }))
      : [],
  }));
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return new Date().toISOString();
}

export interface SharedModuleRecord {
  module: AssessmentModule;
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
}

export function subscribeToSharedModules(
  onUpdate: (records: SharedModuleRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, SHARED_MODULES_COLLECTION),
    where('visibility', '==', 'shared')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const records: SharedModuleRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (!data || typeof data !== 'object') return;
        const mod: AssessmentModule = {
          id: sanitizeModuleId(String(data.id || docSnap.id)),
          groupName: typeof data.groupName === 'string' && data.groupName.trim() ? data.groupName.trim() : undefined,
          code: String(data.code || 'MOD').trim() || 'MOD',
          name: String(data.name || 'Modul Penilaian').trim() || 'Modul Penilaian',
          description: typeof data.description === 'string' ? data.description : '',
          semester: normalizeSemesterValue(data.semester),
          sections: sanitizeSectionsForFirestore(data.sections as CriteriaSection[]),
          updatedAt: toIsoString(data.updatedAt || data.createdAt),
        };
        records.push({
          module: mod,
          createdByUid: String(data.createdByUid || ''),
          createdByName: String(data.createdByName || ''),
          updatedByUid: String(data.updatedByUid || ''),
        });
      });

      records.sort((a, b) => {
        if (a.module.semester !== b.module.semester) {
          return a.module.semester - b.module.semester;
        }
        return a.module.code.localeCompare(b.module.code, undefined, { numeric: true, sensitivity: 'base' });
      });

      onUpdate(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, SHARED_MODULES_COLLECTION);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );
}

export async function upsertSharedModule(
  mod: AssessmentModule,
  creatorLabel?: string
): Promise<boolean> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) {
    return false;
  }

  const safeId = sanitizeModuleId(mod.id);
  const path = `${SHARED_MODULES_COLLECTION}/${safeId}`;
  const docRef = doc(db, SHARED_MODULES_COLLECTION, safeId);

  const sanitizedMutable = {
    groupName: String(mod.groupName || '').trim().slice(0, 160),
    code: String(mod.code || 'MOD').trim().slice(0, 80) || 'MOD',
    name: String(mod.name || 'Modul Penilaian').trim().slice(0, 240) || 'Modul Penilaian',
    description: String(mod.description || '').trim().slice(0, 1000),
    semester: normalizeSemesterValue(mod.semester),
    sections: sanitizeSectionsForFirestore(mod.sections),
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };

  let exists = false;
  try {
    const existingSnap = await getDoc(docRef);
    exists = existingSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (exists) {
    try {
      await updateDoc(docRef, sanitizedMutable);
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const safeCreatorName = String(creatorLabel || user.displayName || 'Pengajar')
      .trim()
      .slice(0, 160);
    try {
      await setDoc(docRef, {
        id: safeId,
        ...sanitizedMutable,
        visibility: 'shared',
        createdByUid: user.uid,
        createdByName: safeCreatorName,
        createdAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteSharedModule(
  moduleId: string
): Promise<{ deleted: boolean; permissionDenied?: boolean }> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) {
    return { deleted: false };
  }

  const safeId = sanitizeModuleId(moduleId);
  const path = `${SHARED_MODULES_COLLECTION}/${safeId}`;
  const docRef = doc(db, SHARED_MODULES_COLLECTION, safeId);

  let exists = false;
  try {
    const snap = await getDoc(docRef);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!exists) {
    return { deleted: true };
  }

  try {
    await deleteDoc(docRef);
    return { deleted: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      const info = buildFirestoreErrorInfo(error, OperationType.DELETE, path);
      console.error('Firestore Error: ', JSON.stringify(info));
      return { deleted: false, permissionDenied: true };
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedMissingSharedModules(
  localModules: AssessmentModule[],
  existingSharedIds: Set<string>,
  creatorLabel?: string
): Promise<number> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) return 0;

  let uploadedCount = 0;
  for (const mod of localModules) {
    const safeId = sanitizeModuleId(mod.id);
    if (existingSharedIds.has(safeId)) continue;
    try {
      const ok = await upsertSharedModule({ ...mod, id: safeId }, creatorLabel);
      if (ok) {
        existingSharedIds.add(safeId);
        uploadedCount += 1;
      }
    } catch (err) {
      console.warn(`Failed to seed shared module ${safeId}:`, err);
    }
  }
  return uploadedCount;
}
