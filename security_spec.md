# Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Default-Deny & Verified Email**: Every write and sensitive read requires `request.auth != null && request.auth.token.email_verified == true`.
2. **No Self-Assigned Roles**: A non-admin creating `/users/{uid}` MUST set `role == 'siswa'`, `status == 'pending'`, `assignedClassIds == []`, and `assignedSubjectIds == []`.
3. **PII Isolation**: `email`, `phone`, and `nip` live exclusively under `/users/{uid}/private/contact` and are readable/writable only by `isOwner(uid)` or `isAdmin()`.
4. **Master Data Integrity**: Creating a `/students/{id}` record requires `exists(/databases/$(database)/documents/classes/$(classId))`. Creating a `/grades/{id}` record requires existing `/students/{studentId}`, `/classes/{classId}`, and `/subjects/{subjectId}`.
5. **Strict Semester Bounds**: `semester` on grades and settings MUST be an integer in `[1, 2, 3, 4, 5, 6]` (representing Semester I–VI).
6. **Terminal State Locking**: Once a grade record reaches `status == 'final'`, non-admin staff (`wali_kelas`, `guru_mapel`) cannot modify or delete it. Only `isAdmin()` may amend or unlock a finalized grade.
7. **Strict Timestamps & Immutability**: `createdAt` and `updatedAt` MUST match `request.time`. Immutable identifiers (`id`, `uid`, `createdAt`, `createdBy`, `studentId`, `subjectId`, `semester`) cannot change on update.
8. **Query-Level Enforcement**: Every `allow list` validates `resource.data` or enforces role-based access (`isStaff()`, `isAdmin()`, or owner UID match). Zero blanket `isSignedIn()` reads.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation on Signup**: Non-admin POST `/users/u2` with `{ role: "admin", status: "active", ... }` -> **DENY**
2. **Self-Role Upgrade**: Existing `siswa` PATCH `/users/u2` changing `{ role: "wali_kelas" }` -> **DENY**
3. **Unverified Admin Email Spoof**: Caller with `email: "71riadi.red@gmail.com"` and `email_verified: false` -> **DENY**
4. **Cross-User PII Read**: Staff or student calling GET `/users/otherUid/private/contact` -> **DENY**
5. **Shadow Field Injection**: POST `/subjects/MTK` with extra field `isVerified: true` -> **DENY**
6. **Invalid Semester Range**: POST `/grades/s1_S7_mtk` with `{ semester: 7 }` -> **DENY**
7. **Score Overflow**: POST `/grades/s1_S1_mtk` with `{ knowledgeScore: 150, finalScore: 150 }` -> **DENY**
8. **Terminal State Tamper**: `guru_mapel` PATCH `/grades/s1_S1_mtk` where existing `status == "final"` -> **DENY**
9. **Orphan Student Record**: POST `/students/s99` referencing non-existent `classId: "ghost_class"` -> **DENY**
10. **ID Poisoning**: POST `/classes/bad$id%20with%20spaces` or ID > 128 chars -> **DENY**
11. **Client Timestamp Forgery**: POST `/syncLogs/log1` with hardcoded `createdAt: "2020-01-01T00:00:00Z"` -> **DENY**
12. **Blanket Grade Scraping**: `siswa` calling LIST `/grades` without `where('studentOwnerUid', '==', uid)` -> **DENY**
