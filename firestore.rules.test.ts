/**
 * Static Security Specification Test Harness for RekapNilai I–VI
 * Documents the 12 adversarial ("Dirty Dozen") payloads that MUST be rejected
 * by firestore.rules. Intended for execution against the Firebase Emulator
 * Suite with @firebase/rules-unit-testing.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  caller: {
    uid: string;
    email: string;
    email_verified: boolean;
    role?: string;
  };
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  guardRule: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Privilege escalation on signup',
    operation: 'create',
    path: 'users/user_b',
    caller: { uid: 'user_b', email: 'b@sekolah.sch.id', email_verified: true },
    payload: {
      uid: 'user_b',
      displayName: 'Attacker',
      role: 'admin',
      assignedClassIds: [],
      assignedSubjectIds: [],
      studentNisn: '',
      status: 'active',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: "incoming().role == 'siswa' && incoming().status == 'pending'",
  },
  {
    id: 'DD-02',
    name: 'Self-role upgrade by existing siswa',
    operation: 'update',
    path: 'users/user_b',
    caller: { uid: 'user_b', email: 'b@sekolah.sch.id', email_verified: true, role: 'siswa' },
    payload: { role: 'wali_kelas' },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: "incoming().role == existing().role && affectedKeys().hasOnly(['displayName', 'studentNisn', 'updatedAt'])",
  },
  {
    id: 'DD-03',
    name: 'Unverified admin email spoof',
    operation: 'create',
    path: 'classes/cls_spoof',
    caller: { uid: 'spoof', email: '71riadi.red@gmail.com', email_verified: false },
    payload: { id: 'cls_spoof', name: 'IX-Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: 'request.auth.token.email_verified == true',
  },
  {
    id: 'DD-04',
    name: 'Cross-user PII contact read',
    operation: 'get',
    path: 'users/other_uid/private/contact',
    caller: { uid: 'staff_a', email: 'guru@sekolah.sch.id', email_verified: true, role: 'guru_mapel' },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: 'isOwner(userId) || isAdmin()',
  },
  {
    id: 'DD-05',
    name: 'Shadow field injection on subject create',
    operation: 'create',
    path: 'subjects/MTK',
    caller: { uid: 'admin_1', email: '71riadi.red@gmail.com', email_verified: true, role: 'admin' },
    payload: { id: 'MTK', code: 'MTK', name: 'Matematika', isVerified: true },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: 'data.keys().hasOnly([...])',
  },
  {
    id: 'DD-06',
    name: 'Invalid semester number outside I–VI',
    operation: 'create',
    path: 'grades/s1_S7_MTK',
    caller: { uid: 'admin_1', email: '71riadi.red@gmail.com', email_verified: true, role: 'admin' },
    payload: { semester: 7 },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: 's is int && s in [1, 2, 3, 4, 5, 6]',
  },
  {
    id: 'DD-07',
    name: 'Score overflow (> 100)',
    operation: 'create',
    path: 'grades/s1_S1_MTK',
    caller: { uid: 'admin_1', email: '71riadi.red@gmail.com', email_verified: true, role: 'admin' },
    payload: { knowledgeScore: 150, skillScore: 95, finalScore: 122.5 },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: 'isValidScore(n) enforces 0 <= n <= 100',
  },
  {
    id: 'DD-08',
    name: 'Terminal state tamper on finalized grade',
    operation: 'update',
    path: 'grades/s1_S1_MTK',
    caller: { uid: 'guru_1', email: 'guru@sekolah.sch.id', email_verified: true, role: 'guru_mapel' },
    payload: { knowledgeScore: 99, status: 'draft' },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: "existing().status != 'final'",
  },
  {
    id: 'DD-09',
    name: 'Orphan student referencing missing class',
    operation: 'create',
    path: 'students/s99',
    caller: { uid: 'admin_1', email: '71riadi.red@gmail.com', email_verified: true, role: 'admin' },
    payload: { classId: 'ghost_class' },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: 'exists(/databases/$(database)/documents/classes/$(incoming().classId))',
  },
  {
    id: 'DD-10',
    name: 'ID poisoning with invalid characters',
    operation: 'create',
    path: 'classes/bad$id with spaces',
    caller: { uid: 'admin_1', email: '71riadi.red@gmail.com', email_verified: true, role: 'admin' },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: "id.matches('^[a-zA-Z0-9_\\-]+$')",
  },
  {
    id: 'DD-11',
    name: 'Client timestamp forgery on sync log',
    operation: 'create',
    path: 'syncLogs/log_1',
    caller: { uid: 'admin_1', email: '71riadi.red@gmail.com', email_verified: true, role: 'admin' },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: 'incoming().createdAt == request.time',
  },
  {
    id: 'DD-12',
    name: 'Blanket grade list scraping by siswa',
    operation: 'list',
    path: 'grades',
    caller: { uid: 'siswa_1', email: 'siswa@sekolah.sch.id', email_verified: true, role: 'siswa' },
    expectedOutcome: 'PERMISSION_DENIED',
    guardRule: 'isStaff() || (isVerified() && resource.data.studentOwnerUid == request.auth.uid)',
  },
];
