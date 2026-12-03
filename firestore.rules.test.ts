/**
 * Phase 0 Payload-First Security Test Specification for /shared_modules/{moduleId} and /admins/{adminUid}.
 * Mirrors the exact validation predicates enforced in firestore.rules against all 12 Dirty Dozen payloads.
 */

export interface MockAuth {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface SharedModuleDoc {
  id: string;
  groupName: string;
  code: string;
  name: string;
  description: string;
  semester: number;
  sections: unknown[];
  visibility: string;
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
  [extra: string]: unknown;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const SERVER_TIME = 'SERVER_TIMESTAMP';
const ALLOWED_KEYS = [
  'id',
  'groupName',
  'code',
  'name',
  'description',
  'semester',
  'sections',
  'visibility',
  'createdByUid',
  'createdByName',
  'updatedByUid',
  'createdAt',
  'updatedAt',
];

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_REGEX.test(id);
}

function isValidSharedModule(data: Record<string, unknown>, moduleId: string): boolean {
  const keys = Object.keys(data);
  if (!ALLOWED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => ALLOWED_KEYS.includes(k))) return false;
  if (!isValidId(data.id) || data.id !== moduleId) return false;
  if (typeof data.groupName !== 'string' || data.groupName.length > 160) return false;
  if (typeof data.code !== 'string' || data.code.length < 1 || data.code.length > 80) return false;
  if (typeof data.name !== 'string' || data.name.length < 1 || data.name.length > 240) return false;
  if (typeof data.description !== 'string' || data.description.length > 1000) return false;
  if (typeof data.semester !== 'number' || ![1, 2, 3, 4].includes(data.semester)) return false;
  if (
    !Array.isArray(data.sections) ||
    data.sections.length < 1 ||
    data.sections.length > 10 ||
    typeof data.sections[0] !== 'object' ||
    data.sections[0] === null ||
    Array.isArray(data.sections[0])
  ) {
    return false;
  }
  if (data.visibility !== 'shared' && data.visibility !== 'private') return false;
  if (!isValidId(data.createdByUid)) return false;
  if (typeof data.createdByName !== 'string' || data.createdByName.length > 160) return false;
  if (!isValidId(data.updatedByUid)) return false;
  return typeof data.createdAt === 'string' && typeof data.updatedAt === 'string';
}

function isAdmin(auth: MockAuth | null): boolean {
  return Boolean(auth && auth.emailVerified && auth.email.toLowerCase() === 'zerobadcrew@gmail.com');
}

export function evaluateCreateSharedModule(
  auth: MockAuth | null,
  moduleId: string,
  incoming: Record<string, unknown>
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.emailVerified) return 'PERMISSION_DENIED';
  if (!isValidId(moduleId)) return 'PERMISSION_DENIED';
  if (!isValidSharedModule(incoming, moduleId)) return 'PERMISSION_DENIED';
  if (incoming.createdByUid !== auth.uid || incoming.updatedByUid !== auth.uid) {
    return 'PERMISSION_DENIED';
  }
  if (incoming.createdAt !== SERVER_TIME || incoming.updatedAt !== SERVER_TIME) {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

export function evaluateUpdateSharedModule(
  auth: MockAuth | null,
  moduleId: string,
  existing: SharedModuleDoc,
  incoming: Record<string, unknown>
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.emailVerified) return 'PERMISSION_DENIED';
  if (!isValidId(moduleId)) return 'PERMISSION_DENIED';
  if (!isValidSharedModule(incoming, moduleId)) return 'PERMISSION_DENIED';
  if (
    incoming.id !== existing.id ||
    incoming.createdByUid !== existing.createdByUid ||
    incoming.createdByName !== existing.createdByName ||
    incoming.createdAt !== existing.createdAt
  ) {
    return 'PERMISSION_DENIED';
  }
  if (incoming.updatedByUid !== auth.uid || incoming.updatedAt !== SERVER_TIME) {
    return 'PERMISSION_DENIED';
  }

  const changedKeys = Object.keys(incoming).filter((k) => incoming[k] !== existing[k]);
  const tier1Keys = [
    'groupName',
    'code',
    'name',
    'description',
    'semester',
    'sections',
    'visibility',
    'updatedByUid',
    'updatedAt',
  ];
  const tier2Keys = [
    'groupName',
    'code',
    'name',
    'description',
    'semester',
    'sections',
    'updatedByUid',
    'updatedAt',
  ];

  const isTier1 = existing.createdByUid === auth.uid || isAdmin(auth);
  if (isTier1 && changedKeys.every((k) => tier1Keys.includes(k))) return 'ALLOW';
  if (existing.visibility === 'shared' && changedKeys.every((k) => tier2Keys.includes(k))) {
    return 'ALLOW';
  }
  return 'PERMISSION_DENIED';
}

export function evaluateDeleteSharedModule(
  auth: MockAuth | null,
  moduleId: string,
  existing: SharedModuleDoc
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.emailVerified) return 'PERMISSION_DENIED';
  if (!isValidId(moduleId)) return 'PERMISSION_DENIED';
  if (existing.createdByUid === auth.uid || isAdmin(auth)) return 'ALLOW';
  return 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: Array<{ name: string; result: 'ALLOW' | 'PERMISSION_DENIED' }> = (() => {
  const creator: MockAuth = { uid: 'creator-1', email: 'teacher1@example.com', emailVerified: true };
  const otherUser: MockAuth = { uid: 'other-2', email: 'teacher2@example.com', emailVerified: true };
  const unverifiedAdmin: MockAuth = {
    uid: 'spoof-3',
    email: 'ZerobadCrew@gmail.com',
    emailVerified: false,
  };

  const validBase: SharedModuleDoc = {
    id: 'mod-pkk-01',
    groupName: 'AMALI 1',
    code: 'M01',
    name: 'Ujian Amali 1',
    description: 'Skema pemarkahan rasmi',
    semester: 1,
    sections: [{ key: 'proses_kerja', bhgnNumber: 2, title: 'PROSES KERJA', originalWeight: 51, subModules: [] }],
    visibility: 'shared',
    createdByUid: 'creator-1',
    createdByName: 'Pengajar 1',
    updatedByUid: 'creator-1',
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  };

  return [
    { name: '1. Unauthenticated create', result: evaluateCreateSharedModule(null, 'mod-pkk-01', validBase) },
    { name: '2. Unverified email create', result: evaluateCreateSharedModule(unverifiedAdmin, 'mod-pkk-01', { ...validBase, createdByUid: 'spoof-3', updatedByUid: 'spoof-3' }) },
    { name: '3. Identity spoofing on create', result: evaluateCreateSharedModule(otherUser, 'mod-pkk-01', validBase) },
    { name: '4. Shadow field injection', result: evaluateCreateSharedModule(creator, 'mod-pkk-01', { ...validBase, isAdmin: true }) },
    { name: '5. Invalid path ID poisoning', result: evaluateCreateSharedModule(creator, 'bad$id!', { ...validBase, id: 'bad$id!' }) },
    { name: '6. Oversized description (>1000)', result: evaluateCreateSharedModule(creator, 'mod-pkk-01', { ...validBase, description: 'x'.repeat(1001) }) },
    { name: '7. Invalid semester enum', result: evaluateCreateSharedModule(creator, 'mod-pkk-01', { ...validBase, semester: 9 }) },
    { name: '8. Non-map sections array', result: evaluateCreateSharedModule(creator, 'mod-pkk-01', { ...validBase, sections: ['invalid'] }) },
    { name: '9. Forged client timestamp', result: evaluateCreateSharedModule(creator, 'mod-pkk-01', { ...validBase, createdAt: '2026-01-01T00:00:00Z' }) },
    { name: '10. Immortal field mutation', result: evaluateUpdateSharedModule(creator, 'mod-pkk-01', validBase, { ...validBase, createdByUid: 'other-2' }) },
    { name: '11. Tier-2 visibility escalation', result: evaluateUpdateSharedModule(otherUser, 'mod-pkk-01', validBase, { ...validBase, visibility: 'private', updatedByUid: 'other-2' }) },
    { name: '12. Unauthorized delete by non-creator', result: evaluateDeleteSharedModule(otherUser, 'mod-pkk-01', validBase) },
  ];
})();
