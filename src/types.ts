import type { Timestamp } from 'firebase/firestore';

export type SemesterNumber = 1 | 2 | 3 | 4 | 5 | 6;

export const SEMESTERS: SemesterNumber[] = [1, 2, 3, 4, 5, 6];

export const SEMESTER_ROMAN: Record<SemesterNumber, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
  6: 'VI',
};

export function semesterLabel(semester: SemesterNumber): string {
  return `Semester ${SEMESTER_ROMAN[semester]}`;
}

export type UserRole = 'admin' | 'wali_kelas' | 'guru_mapel' | 'siswa';
export type UserStatus = 'active' | 'pending' | 'inactive';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin Kurikulum',
  wali_kelas: 'Wali Kelas',
  guru_mapel: 'Guru Mapel',
  siswa: 'Siswa',
};

export const STATUS_LABELS: Record<UserStatus, string> = {
  active: 'Aktif',
  pending: 'Menunggu Verifikasi',
  inactive: 'Nonaktif',
};

export type SubjectGroup = 'Wajib' | 'Peminatan' | 'Muatan Lokal' | 'Praktik';
export const SUBJECT_GROUPS: SubjectGroup[] = ['Wajib', 'Peminatan', 'Muatan Lokal', 'Praktik'];

export type StudentStatus = 'aktif' | 'lulus' | 'pindah' | 'nonaktif';
export type Gender = 'L' | 'P';
export type GradePredicate = 'A' | 'B' | 'C' | 'D';
export type GradeStatus = 'draft' | 'final';
export type SyncDirection = 'push_to_sheet' | 'pull_from_sheet' | 'export_csv' | 'import_csv';
export type SyncStatus = 'success' | 'warning' | 'error';

/** Blueprint constraint limits (kept synchronized with firebase-blueprint.json & firestore.rules) */
export const SCHEMA_LIMITS = {
  id: 128,
  displayName: 100,
  studentNisn: 20,
  email: 160,
  phone: 30,
  nip: 40,
  className: 60,
  level: 30,
  academicYear: 20,
  subjectCode: 20,
  subjectName: 100,
  nis: 30,
  fullName: 120,
  entryYear: 10,
  note: 240,
  schoolName: 120,
  schoolNpsn: 30,
  schoolAddress: 200,
  schoolCity: 80,
  schoolEmail: 120,
  logoDataUrl: 120000,
  logoFileName: 100,
  url: 300,
  lastSyncedAt: 60,
  summary: 240,
  maxAssignedClasses: 12,
  maxAssignedSubjects: 15,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const CODE_PATTERN = /^[A-Z0-9_-]+$/;

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  assignedClassIds: string[];
  assignedSubjectIds: string[];
  studentNisn: string;
  status: UserStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivateContact {
  uid: string;
  email: string;
  phone: string;
  nip: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ClassRoom {
  id: string;
  name: string;
  level: string;
  academicYear: string;
  homeroomTeacherUid: string;
  homeroomTeacherName: string;
  studentCount: number;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  group: SubjectGroup;
  kkm: number;
  order: number;
  active: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Student {
  id: string;
  nis: string;
  nisn: string;
  fullName: string;
  gender: Gender;
  classId: string;
  className: string;
  entryYear: string;
  status: StudentStatus;
  linkedUserUid: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GradeRecord {
  id: string;
  studentId: string;
  studentName: string;
  studentOwnerUid: string;
  classId: string;
  subjectId: string;
  semester: SemesterNumber;
  knowledgeScore: number;
  skillScore: number;
  finalScore: number;
  predicate: GradePredicate;
  note: string;
  status: GradeStatus;
  updatedBy: string;
  updatedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppSettings {
  schoolName: string;
  headmasterName: string;
  headmasterNip: string;
  academicYear: string;
  activeSemester: SemesterNumber;
  knowledgeWeight: number;
  skillWeight: number;
  predicateA: number;
  predicateB: number;
  predicateC: number;
  sheetUrl: string;
  appsScriptUrl: string;
  lastSyncedAt: string;
  schoolNpsn?: string;
  schoolAddress?: string;
  schoolCity?: string;
  schoolPhone?: string;
  schoolEmail?: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface SchoolLogo {
  logoDataUrl: string;
  fileName: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface PublicBranding {
  schoolName: string;
  schoolCity: string;
  logoDataUrl: string;
  updatedBy?: string;
  updatedAt?: Timestamp;
}

export type StaffAccountType = 'admin' | 'guru';
export type StaffRole = 'admin' | 'wali_kelas' | 'guru_mapel';
export type StaffStatus = 'active' | 'inactive';

export interface StaffAccount {
  id: string;
  accountType: StaffAccountType;
  role: StaffRole;
  displayName: string;
  nip: string;
  email: string;
  linkedUserUid: string;
  assignedClassIds: string[];
  assignedSubjectIds: string[];
  status: StaffStatus;
  hasPassword: boolean;
  passwordUpdatedAt: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffCredential {
  accountId: string;
  nip: string;
  passwordHash: string;
  passwordSalt: string;
  algorithm: 'PBKDF2-SHA256-100000';
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface SyncLog {
  id: string;
  direction: SyncDirection;
  semesterLabel: string;
  recordCount: number;
  status: SyncStatus;
  summary: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
}

export const DEFAULT_APP_SETTINGS: Omit<AppSettings, 'updatedBy' | 'updatedAt'> = {
  schoolName: 'SMA Negeri 1 Nusantara',
  headmasterName: '',
  headmasterNip: '',
  academicYear: '2026/2027',
  activeSemester: 1,
  knowledgeWeight: 60,
  skillWeight: 40,
  predicateA: 90,
  predicateB: 80,
  predicateC: 70,
  sheetUrl: '',
  appsScriptUrl: '',
  lastSyncedAt: '',
  schoolNpsn: '',
  schoolAddress: '',
  schoolCity: '',
  schoolPhone: '',
  schoolEmail: '',
};

export function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, SCHEMA_LIMITS.id);
  return cleaned || `${fallbackPrefix}_${Date.now().toString(36)}`;
}

export function buildGradeId(studentId: string, semester: SemesterNumber, subjectId: string): string {
  return `${studentId}_S${semester}_${subjectId}`.slice(0, SCHEMA_LIMITS.id);
}

export function clampScore(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val * 100) / 100));
}

export function computeFinalScore(
  knowledgeScore: number,
  skillScore: number,
  settings: Pick<AppSettings, 'knowledgeWeight' | 'skillWeight'>,
): number {
  const k = clampScore(knowledgeScore);
  const s = clampScore(skillScore);
  const kw = settings.knowledgeWeight / 100;
  const sw = settings.skillWeight / 100;
  return Math.round((k * kw + s * sw) * 100) / 100;
}

export function computePredicate(
  finalScore: number,
  settings: Pick<AppSettings, 'predicateA' | 'predicateB' | 'predicateC'>,
): GradePredicate {
  if (finalScore >= settings.predicateA) return 'A';
  if (finalScore >= settings.predicateB) return 'B';
  if (finalScore >= settings.predicateC) return 'C';
  return 'D';
}

export function formatScore(val: number | undefined | null): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return '—';
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  return (email ?? '').trim().toLowerCase() === '71riadi.red@gmail.com';
}
