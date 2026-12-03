# Security Specification — Shared PKK Assessment Modules

## 1. Data Invariants
1. **Default-Deny Safety Net**: Every unmatched Firestore path is denied for both read and write (`match /{document=**} { allow read, write: if false; }`).
2. **Verified Identity for Mutations**: All `create`, `update`, and `delete` operations require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Path & Identity Integrity**: Every `/shared_modules/{moduleId}` document ID must satisfy `isValidId(moduleId)` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), `incoming().id == moduleId`, `incoming().createdByUid == request.auth.uid` on create, and `incoming().updatedByUid == request.auth.uid` on create and update.
4. **Immutability**: `id`, `createdByUid`, `createdByName`, and `createdAt` can never be altered after creation.
5. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. **Strict Schema & Bounds**: Every string has explicit length bounds; `semester` must be in `[1, 2, 3, 4]`; `visibility` must be `'shared'` or `'private'`; `sections` is a bounded native list (`1..10` maps, never JSON-stringified); no unknown/shadow fields are allowed (`hasAll` + `hasOnly`).
7. **PII Isolation**: No email addresses, IC numbers, phone numbers, or student personal data are stored in Firestore. All student records remain strictly inside each instructor's private Google Drive / Google Sheets.
8. **Secure List Queries**: `allow list` explicitly checks `resource.data.visibility == 'shared' || resource.data.createdByUid == request.auth.uid` with zero `get()`/`exists()` calls.
9. **Tiered Update & Delete**:
   - Creator or Admin (Tier 1) may update allowed mutable fields including `visibility`, and may delete the module.
   - Other verified instructors (Tier 2) may update content fields (`groupName`, `code`, `name`, `description`, `semester`, `sections`, `updatedByUid`, `updatedAt`) only when `existing().visibility == 'shared'`, and cannot delete modules created by others or change `visibility`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read**: Read `/shared_modules/mod-pkk-01` with `request.auth == null`.
2. **Unverified Email Create**: Create `/shared_modules/mod-evil-1` with `email_verified: false`.
3. **Identity Spoofing on Create**: Create `/shared_modules/mod-spoof-1` with `createdByUid: "victim-uid"` while signed in as `"attacker-uid"`.
4. **Shadow / Ghost Field Injection**: Create `/shared_modules/mod-ghost-1` containing extra field `isAdmin: true`.
5. **Path ID Poisoning**: Create `/shared_modules/bad$id!with*chars` or `id != moduleId`.
6. **Resource Exhaustion (Oversized String)**: Create with `description` of length 5000 (> 1000).
7. **Invalid Semester Enum**: Create with `semester: 9`.
8. **Empty or Oversized Sections Array**: Create with `sections: []` or `sections.length === 11` or `sections: ["not-a-map"]`.
9. **Client-Forged Timestamp**: Create with `createdAt` != `request.time` or update without `updatedAt == request.time`.
10. **Immortal Field Tampering**: Update `/shared_modules/mod-pkk-01` attempting to mutate `createdByUid` or `createdAt`.
11. **Tier-2 Privilege Escalation**: Non-creator, non-admin instructor attempts to change `visibility` from `'shared'` to `'private'` or delete another creator's module.
12. **Admin Email Spoofing**: Non-admin user attempts to write `/admins/attacker-uid` or spoof admin email with `email_verified: false`.
