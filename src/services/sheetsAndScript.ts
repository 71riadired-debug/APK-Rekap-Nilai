import {
  SEMESTER_ROMAN,
  SEMESTERS,
  type AppSettings,
  type ClassRoom,
  type GradeRecord,
  type SemesterNumber,
  type StaffAccount,
  type StaffRole,
  type StaffStatus,
  type Student,
  type Subject,
} from '../types';

export function isSafeHttpsUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidAppsScriptUrl(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  return isSafeHttpsUrl(trimmed) && trimmed.startsWith('https://script.google.com/');
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function triggerCsvDownload(filename: string, rows: Array<Array<string | number | boolean>>): void {
  const csvContent =
    '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportSemesterMatrixCsv(
  semester: SemesterNumber,
  students: Student[],
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
): number {
  const headers = [
    'NIS',
    'NISN',
    'Nama Siswa',
    'Kelas',
    'Semester',
    ...subjects.flatMap((sub) => [`${sub.code}_Pengetahuan`, `${sub.code}_Keterampilan`, `${sub.code}_Akhir`]),
    'Rata-Rata',
  ];

  const rows: Array<Array<string | number>> = [headers];
  let gradeCellsCount = 0;

  for (const stu of students) {
    const line: Array<string | number> = [
      stu.nis,
      stu.nisn,
      stu.fullName,
      stu.className,
      `Semester ${SEMESTER_ROMAN[semester]}`,
    ];
    let sum = 0;
    let count = 0;
    for (const sub of subjects) {
      const rec = gradeMap.get(`${stu.id}_S${semester}_${sub.id}`);
      if (rec) {
        line.push(rec.knowledgeScore, rec.skillScore, rec.finalScore);
        sum += rec.finalScore;
        count += 1;
        gradeCellsCount += 1;
      } else {
        line.push('', '', '');
      }
    }
    line.push(count > 0 ? Number((sum / count).toFixed(2)) : '');
    rows.push(line);
  }

  triggerCsvDownload(`Rekap_Nilai_Semester_${SEMESTER_ROMAN[semester]}.csv`, rows);
  return gradeCellsCount;
}

export function exportAllSemestersLongitudinalCsv(
  students: Student[],
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
): number {
  const headers = [
    'NIS',
    'NISN',
    'Nama Siswa',
    'Kelas',
    'Kode Mapel',
    'Nama Mapel',
    ...SEMESTERS.map((s) => `Sem ${SEMESTER_ROMAN[s]}`),
    'Rata-Rata I–VI',
  ];
  const rows: Array<Array<string | number>> = [headers];
  let recordsExported = 0;

  for (const stu of students) {
    for (const sub of subjects) {
      const semValues: Array<string | number> = [];
      let sum = 0;
      let count = 0;
      for (const sem of SEMESTERS) {
        const rec = gradeMap.get(`${stu.id}_S${sem}_${sub.id}`);
        if (rec) {
          semValues.push(rec.finalScore);
          sum += rec.finalScore;
          count += 1;
          recordsExported += 1;
        } else {
          semValues.push('');
        }
      }
      rows.push([
        stu.nis,
        stu.nisn,
        stu.fullName,
        stu.className,
        sub.code,
        sub.name,
        ...semValues,
        count > 0 ? Number((sum / count).toFixed(2)) : '',
      ]);
    }
  }

  triggerCsvDownload('Rekap_Nilai_Lintas_Semester_I_VI.csv', rows);
  return recordsExported;
}

export function exportImportTemplateCsv(
  semester: SemesterNumber,
  students: Student[],
  subjects: Subject[],
): void {
  const rows: Array<Array<string | number>> = [
    ['NIS', 'Kode_Mapel', 'Semester', 'Pengetahuan', 'Keterampilan', 'Catatan'],
  ];
  for (const stu of students.slice(0, 30)) {
    for (const sub of subjects.slice(0, 3)) {
      rows.push([stu.nis, sub.code, semester, '', '', '']);
    }
  }
  triggerCsvDownload(`Template_Import_Nilai_Sem_${SEMESTER_ROMAN[semester]}.csv`, rows);
}

export interface ParsedGradeImportRow {
  nis: string;
  subjectCode: string;
  semester: SemesterNumber;
  knowledgeScore: number;
  skillScore: number;
  note: string;
}

export function parseGradeCsvText(text: string): ParsedGradeImportRow[] {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          current += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',' || ch === ';') {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const results: ParsedGradeImportRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.length < 5) continue;
    const nis = cols[0];
    const subjectCode = cols[1].toUpperCase();
    const semNum = Number(cols[2]);
    const k = Number(cols[3]);
    const s = Number(cols[4]);
    const note = cols[5] ?? '';
    if (!nis || !subjectCode || ![1, 2, 3, 4, 5, 6].includes(semNum)) continue;
    if (!Number.isFinite(k) || !Number.isFinite(s)) continue;
    results.push({
      nis,
      subjectCode,
      semester: semNum as SemesterNumber,
      knowledgeScore: k,
      skillScore: s,
      note,
    });
  }
  return results;
}

export interface StaffSheetRecord {
  id: string;
  accountType: 'admin' | 'guru';
  role: StaffRole;
  displayName: string;
  nip: string;
  email: string;
  classNames: string;
  subjectCodes: string;
  status: StaffStatus;
  loginStatus: string;
  updatedAt: string;
}

export interface PulledStaffRow {
  accountType: 'admin' | 'guru';
  role: StaffRole;
  displayName: string;
  nip: string;
  email: string;
  classNames: string[];
  subjectCodes: string[];
  status: StaffStatus;
}

export function buildStaffSheetPayload(
  staffAccounts: StaffAccount[],
  classes: ClassRoom[],
  subjects: Subject[],
): { admins: StaffSheetRecord[]; teachers: StaffSheetRecord[] } {
  const clsNameById = new Map(classes.map((c) => [c.id, c.name]));
  const subCodeById = new Map(subjects.map((s) => [s.id, s.code]));

  const toRecord = (acc: StaffAccount): StaffSheetRecord => ({
    id: acc.id,
    accountType: acc.accountType,
    role: acc.role,
    displayName: acc.displayName,
    nip: acc.nip,
    email: acc.email,
    classNames: acc.assignedClassIds
      .map((id) => clsNameById.get(id))
      .filter(Boolean)
      .join(', '),
    subjectCodes: acc.assignedSubjectIds
      .map((id) => subCodeById.get(id))
      .filter(Boolean)
      .join(', '),
    status: acc.status,
    loginStatus:
      acc.hasPassword && acc.linkedUserUid
        ? 'Siap Login'
        : acc.hasPassword
          ? 'Belum Sinkron'
          : 'Belum diatur',
    updatedAt: acc.passwordUpdatedAt || '',
  });

  return {
    admins: staffAccounts.filter((a) => a.accountType === 'admin').map(toRecord),
    teachers: staffAccounts.filter((a) => a.accountType === 'guru').map(toRecord),
  };
}

export interface AppsScriptSyncPayload {
  action: 'syncAll' | 'syncSemester' | 'syncStaff';
  schoolName: string;
  academicYear: string;
  semester?: SemesterNumber;
  weights: { knowledge: number; skill: number };
  classes?: Array<{ id: string; name: string; level: string; academicYear: string; homeroomTeacherName: string }>;
  subjects?: Array<{ id: string; code: string; name: string; group: string; kkm: number }>;
  students?: Array<{ id: string; nis: string; nisn: string; fullName: string; gender: string; className: string; status: string }>;
  grades?: Array<{
    studentId: string;
    nis: string;
    studentName: string;
    className: string;
    subjectCode: string;
    subjectName: string;
    semester: SemesterNumber;
    knowledgeScore: number;
    skillScore: number;
    finalScore: number;
    predicate: string;
    status: string;
    note: string;
  }>;
  admins?: StaffSheetRecord[];
  teachers?: StaffSheetRecord[];
  exportedAt: string;
}

export async function pushToAppsScript(
  appsScriptUrl: string,
  payload: AppsScriptSyncPayload,
): Promise<{ ok: boolean; message: string }> {
  const url = appsScriptUrl.trim();
  if (!isValidAppsScriptUrl(url)) {
    return {
      ok: false,
      message: 'URL Web App Google Apps Script harus diawali dengan https://script.google.com/',
    };
  }

  try {
    // text/plain avoids CORS preflight OPTIONS requests on Google Apps Script Web Apps
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      return {
        ok: false,
        message: `Server Apps Script merespons kode ${res.status}. Pastikan akses Web App diatur ke "Anyone" / "Siapa saja".`,
      };
    }

    const text = await res.text();
    try {
      const json = JSON.parse(text) as { status?: string; message?: string };
      return {
        ok: json.status !== 'error',
        message: json.message || 'Data berhasil dikirim ke Google Sheets.',
      };
    } catch {
      return {
        ok: true,
        message: 'Permintaan sinkronisasi terkirim ke Google Apps Script.',
      };
    }
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi Web App Apps Script (kemungkinan pembatasan CORS atau URL belum dideploy ulang).',
    };
  }
}

export async function pushStaffToAppsScript(
  appsScriptUrl: string,
  staffAccounts: StaffAccount[],
  classes: ClassRoom[],
  subjects: Subject[],
  settings: AppSettings,
): Promise<{ ok: boolean; message: string }> {
  const { admins, teachers } = buildStaffSheetPayload(staffAccounts, classes, subjects);
  return pushToAppsScript(appsScriptUrl, {
    action: 'syncStaff',
    schoolName: settings.schoolName,
    academicYear: settings.academicYear,
    weights: { knowledge: settings.knowledgeWeight, skill: settings.skillWeight },
    admins,
    teachers,
    exportedAt: new Date().toISOString(),
  });
}

function parseStatusValue(raw: unknown): StaffStatus {
  const text = String(raw ?? '').trim().toLowerCase();
  if (text === 'inactive' || text === 'nonaktif' || text === 'tidak aktif') {
    return 'inactive';
  }
  return 'active';
}

function parseTeacherRoleValue(raw: unknown): StaffRole {
  const text = String(raw ?? '').trim().toLowerCase();
  if (text.includes('wali')) return 'wali_kelas';
  return 'guru_mapel';
}

function splitCommaList(raw: unknown): string[] {
  return String(raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function pullStaffFromAppsScript(appsScriptUrl: string): Promise<{
  ok: boolean;
  message: string;
  admins: PulledStaffRow[];
  teachers: PulledStaffRow[];
}> {
  const url = appsScriptUrl.trim();
  if (!isValidAppsScriptUrl(url)) {
    return {
      ok: false,
      message: 'URL Web App Google Apps Script harus diawali dengan https://script.google.com/',
      admins: [],
      teachers: [],
    };
  }

  try {
    const separator = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${separator}action=pullStaff`, {
      method: 'GET',
      redirect: 'follow',
    });

    if (!res.ok) {
      return {
        ok: false,
        message: `Server Apps Script merespons kode ${res.status}. Pastikan Code.gs terbaru sudah dipasang dan dideploy ulang sebagai "Anyone".`,
        admins: [],
        teachers: [],
      };
    }

    const text = await res.text();
    let parsed: {
      status?: string;
      message?: string;
      admins?: Array<Record<string, unknown>>;
      teachers?: Array<Record<string, unknown>>;
    };
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        ok: false,
        message:
          'Respons Apps Script bukan JSON valid. Pastikan Code.gs terbaru sudah ditempel lalu klik Deploy → New deployment (Who has access: Anyone).',
        admins: [],
        teachers: [],
      };
    }

    if (parsed.status === 'error') {
      return {
        ok: false,
        message: parsed.message || 'Gagal membaca tab Data_Admin / Data_Guru dari Google Sheets.',
        admins: [],
        teachers: [],
      };
    }

    if (!Array.isArray(parsed.admins) && !Array.isArray(parsed.teachers)) {
      return {
        ok: false,
        message:
          'Web App Apps Script Anda masih memakai versi lama (belum mendukung ?action=pullStaff). Salin Code.gs terbaru dari menu Sheets & Script lalu deploy ulang.',
        admins: [],
        teachers: [],
      };
    }

    const admins: PulledStaffRow[] = (Array.isArray(parsed.admins) ? parsed.admins : [])
      .map((row): PulledStaffRow | null => {
        const displayName = String(row.displayName ?? '').trim().slice(0, 100);
        const nip = String(row.nip ?? '')
          .trim()
          .replace(/[^a-zA-Z0-9._\- ]/g, '')
          .slice(0, 40);
        if (displayName.length < 2 || nip.length < 3) return null;
        return {
          accountType: 'admin',
          role: 'admin',
          displayName,
          nip,
          email: String(row.email ?? '').trim().slice(0, 160),
          classNames: [],
          subjectCodes: [],
          status: parseStatusValue(row.status),
        };
      })
      .filter((x): x is PulledStaffRow => Boolean(x));

    const teachers: PulledStaffRow[] = (Array.isArray(parsed.teachers) ? parsed.teachers : [])
      .map((row): PulledStaffRow | null => {
        const displayName = String(row.displayName ?? '').trim().slice(0, 100);
        const nip = String(row.nip ?? '')
          .trim()
          .replace(/[^a-zA-Z0-9._\- ]/g, '')
          .slice(0, 40);
        if (displayName.length < 2 || nip.length < 3) return null;
        return {
          accountType: 'guru',
          role: parseTeacherRoleValue(row.role),
          displayName,
          nip,
          email: String(row.email ?? '').trim().slice(0, 160),
          classNames: splitCommaList(row.classNames),
          subjectCodes: splitCommaList(row.subjectCodes),
          status: parseStatusValue(row.status),
        };
      })
      .filter((x): x is PulledStaffRow => Boolean(x));

    return {
      ok: true,
      message: `Berhasil membaca ${admins.length} akun Admin dan ${teachers.length} akun Guru dari Google Sheets.`,
      admins,
      teachers,
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi Web App Apps Script (periksa koneksi, izin "Anyone", atau URL deployment).',
      admins: [],
      teachers: [],
    };
  }
}

export function generateAppsScriptCode(
  settings: AppSettings,
  classes: ClassRoom[],
  subjects: Subject[],
): string {
  const subjectList = subjects.length > 0
    ? subjects.map((s) => `  { code: '${s.code}', name: '${s.name.replace(/'/g, "\\'")}', kkm: ${s.kkm} }`).join(',\n')
    : `  { code: 'PAI', name: 'Pendidikan Agama', kkm: 75 },\n  { code: 'BIN', name: 'Bahasa Indonesia', kkm: 75 },\n  { code: 'MTK', name: 'Matematika', kkm: 72 }`;

  const classList = classes.length > 0
    ? classes.map((c) => `  '${c.name.replace(/'/g, "\\'")}'`).join(', ')
    : `'XII IPA 1', 'XII IPS 1'`;

  return `/**
 * Google Apps Script — Sinkronisasi RekapNilai I–VI ke Google Sheets
 * Sekolah   : ${settings.schoolName || 'Sekolah'}
 * TA        : ${settings.academicYear || '2026/2027'}
 * Bobot     : Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%
 *
 * Cara Pasang:
 * 1. Buka Google Spreadsheet baru -> menu Ekstensi -> Apps Script.
 * 2. Hapus kode bawaan, tempel seluruh kode ini, lalu Simpan (Ctrl+S).
 * 3. Jalankan fungsi setupSpreadsheetStructure() sekali untuk membuat tab Semester I–VI.
 * 4. Klik Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone.
 * 5. Salin Web App URL dan tempel ke menu "Google Sheets & Script" di aplikasi RekapNilai I–VI.
 */

const SEMESTERS = [
  { num: 1, roman: 'I', sheet: 'Nilai_Sem_I' },
  { num: 2, roman: 'II', sheet: 'Nilai_Sem_II' },
  { num: 3, roman: 'III', sheet: 'Nilai_Sem_III' },
  { num: 4, roman: 'IV', sheet: 'Nilai_Sem_IV' },
  { num: 5, roman: 'V', sheet: 'Nilai_Sem_V' },
  { num: 6, roman: 'VI', sheet: 'Nilai_Sem_VI' },
];

const DEFAULT_SUBJECTS = [
${subjectList}
];

const DEFAULT_CLASSES = [${classList}];

function setupSpreadsheetStructure() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  ensureSheet_(ss, 'Data_Admin', [
    'ID Akun',
    'Nama Lengkap',
    'NIP / NIY',
    'Email',
    'Status',
    'Status Login',
    'Diperbarui',
  ]);
  ensureSheet_(ss, 'Data_Guru', [
    'ID Akun',
    'Nama Lengkap',
    'NIP / NIY',
    'Peran',
    'Email',
    'Kelas Binaan',
    'Mapel Binaan',
    'Status',
    'Status Login',
    'Diperbarui',
  ]);

  ensureSheet_(ss, 'Data_Kelas', ['ID Kelas', 'Nama Kelas', 'Tingkat', 'Tahun Ajaran', 'Wali Kelas']);
  ensureSheet_(ss, 'Data_Mapel', ['ID Mapel', 'Kode', 'Nama Mapel', 'Kelompok', 'KKM']);
  ensureSheet_(ss, 'Data_Siswa', ['ID Siswa', 'NIS', 'NISN', 'Nama Lengkap', 'L/P', 'Kelas', 'Status']);

  SEMESTERS.forEach((s) => {
    ensureSheet_(ss, s.sheet, [
      'NIS',
      'Nama Siswa',
      'Kelas',
      'Kode Mapel',
      'Nama Mapel',
      'Pengetahuan (${settings.knowledgeWeight}%)',
      'Keterampilan (${settings.skillWeight}%)',
      'Nilai Akhir',
      'Predikat',
      'Status',
      'Catatan',
    ]);
  });

  ensureSheet_(ss, 'Rekap_I_VI', [
    'NIS',
    'Nama Siswa',
    'Kelas',
    'Kode Mapel',
    'Nama Mapel',
    'Sem I',
    'Sem II',
    'Sem III',
    'Sem IV',
    'Sem V',
    'Sem VI',
    'Rata-Rata I–VI',
  ]);

  const infoSheet = ensureSheet_(ss, 'Info_Konfigurasi', ['Parameter', 'Nilai']);
  if (infoSheet.getLastRow() === 1) {
    infoSheet.appendRow(['Sekolah', '${(settings.schoolName || 'Sekolah').replace(/'/g, "\\'")}']);
    infoSheet.appendRow(['Tahun Ajaran', '${settings.academicYear || '2026/2027'}']);
    infoSheet.appendRow(['Jumlah Kelas Awal', DEFAULT_CLASSES.join(', ')]);
    infoSheet.appendRow(['Jumlah Mapel Awal', DEFAULT_SUBJECTS.map((m) => m.code).join(', ')]);
    infoSheet.appendRow(['Catatan Keamanan', 'Password TIDAK disimpan di Google Sheets; kelola password di aplikasi RekapNilai I-VI.']);
  }
}

function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const action = (e && e.parameter && e.parameter.action) || '';

  if (action === 'pullStaff') {
    setupSpreadsheetStructure();
    return ContentService.createTextOutput(JSON.stringify(readStaffSheets_(ss)))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const payload = {
    status: 'ok',
    spreadsheetName: ss.getName(),
    sheets: ss.getSheets().map((sh) => sh.getName()),
    timestamp: new Date().toISOString(),
  };
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    setupSpreadsheetStructure();

    if (data.action === 'pullStaff') {
      return ContentService.createTextOutput(JSON.stringify(readStaffSheets_(ss)))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 0. Sinkronisasi Akun Admin & Guru (TANPA password teks biasa)
    let staffSyncedCount = 0;
    if (Array.isArray(data.admins)) {
      overwriteSheetRows_(
        ss.getSheetByName('Data_Admin'),
        data.admins.map((a) => [
          safeCell_(a.id),
          safeCell_(a.displayName),
          safeCell_(String(a.nip || '')),
          safeCell_(a.email || ''),
          a.status === 'inactive' ? 'Nonaktif' : 'Aktif',
          safeCell_(a.loginStatus || 'Belum diatur'),
          safeCell_(a.updatedAt || ''),
        ])
      );
      staffSyncedCount += data.admins.length;
    }

    if (Array.isArray(data.teachers)) {
      overwriteSheetRows_(
        ss.getSheetByName('Data_Guru'),
        data.teachers.map((t) => [
          safeCell_(t.id),
          safeCell_(t.displayName),
          safeCell_(String(t.nip || '')),
          t.role === 'wali_kelas' ? 'Wali Kelas' : 'Guru Mapel',
          safeCell_(t.email || ''),
          safeCell_(t.classNames || ''),
          safeCell_(t.subjectCodes || ''),
          t.status === 'inactive' ? 'Nonaktif' : 'Aktif',
          safeCell_(t.loginStatus || 'Belum diatur'),
          safeCell_(t.updatedAt || ''),
        ])
      );
      staffSyncedCount += data.teachers.length;
    }

    if (data.action === 'syncStaff') {
      return ContentService.createTextOutput(JSON.stringify({
        status: 'ok',
        message: 'Sinkronisasi tab Data_Admin & Data_Guru berhasil (' + staffSyncedCount + ' akun, tanpa password).',
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 1. Sinkronisasi Master Kelas
    if (Array.isArray(data.classes) && data.classes.length > 0) {
      overwriteSheetRows_(
        ss.getSheetByName('Data_Kelas'),
        data.classes.map((c) => [safeCell_(c.id), safeCell_(c.name), safeCell_(c.level), safeCell_(c.academicYear), safeCell_(c.homeroomTeacherName || '')])
      );
    }

    // 2. Sinkronisasi Master Mapel
    if (Array.isArray(data.subjects) && data.subjects.length > 0) {
      overwriteSheetRows_(
        ss.getSheetByName('Data_Mapel'),
        data.subjects.map((m) => [safeCell_(m.id), safeCell_(m.code), safeCell_(m.name), safeCell_(m.group), m.kkm])
      );
    }

    // 3. Sinkronisasi Master Siswa
    if (Array.isArray(data.students) && data.students.length > 0) {
      overwriteSheetRows_(
        ss.getSheetByName('Data_Siswa'),
        data.students.map((st) => [safeCell_(st.id), safeCell_(st.nis), safeCell_(st.nisn), safeCell_(st.fullName), safeCell_(st.gender), safeCell_(st.className), safeCell_(st.status)])
      );
    }

    // 4. Sinkronisasi Nilai Per Semester (I–VI)
    const grades = Array.isArray(data.grades) ? data.grades : [];
    const targetSemesters = data.action === 'syncSemester' && data.semester
      ? SEMESTERS.filter((s) => s.num === Number(data.semester))
      : SEMESTERS;

    targetSemesters.forEach((s) => {
      const semGrades = grades.filter((g) => Number(g.semester) === s.num);
      overwriteSheetRows_(
        ss.getSheetByName(s.sheet),
        semGrades.map((g) => [
          safeCell_(g.nis),
          safeCell_(g.studentName),
          safeCell_(g.className),
          safeCell_(g.subjectCode),
          safeCell_(g.subjectName),
          g.knowledgeScore,
          g.skillScore,
          g.finalScore,
          safeCell_(g.predicate),
          safeCell_(g.status),
          safeCell_(g.note || ''),
        ])
      );
    });

    // 5. Bangun Rekap Lintas Semester I–VI lengkap dengan rumus AVERAGE otomatis
    if (grades.length > 0 && data.action === 'syncAll') {
      const pivot = {};
      grades.forEach((g) => {
        const key = g.nis + '__' + g.subjectCode;
        if (!pivot[key]) {
          pivot[key] = {
            nis: g.nis,
            studentName: g.studentName,
            className: g.className,
            subjectCode: g.subjectCode,
            subjectName: g.subjectName,
            scores: ['', '', '', '', '', ''],
          };
        }
        pivot[key].scores[Number(g.semester) - 1] = g.finalScore;
      });

      const rekapRows = Object.keys(pivot).sort().map((key, idx) => {
        const item = pivot[key];
        const rowNum = idx + 2;
        return [
          safeCell_(item.nis),
          safeCell_(item.studentName),
          safeCell_(item.className),
          safeCell_(item.subjectCode),
          safeCell_(item.subjectName),
          item.scores[0],
          item.scores[1],
          item.scores[2],
          item.scores[3],
          item.scores[4],
          item.scores[5],
          '=IFERROR(AVERAGE(F' + rowNum + ':K' + rowNum + '), "")',
        ];
      });
      overwriteSheetRows_(ss.getSheetByName('Rekap_I_VI'), rekapRows);
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      message: 'Sinkronisasi berhasil: ' + staffSyncedCount + ' akun Admin/Guru & ' + grades.length + ' data nilai diperbarui di Google Sheets.',
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: String(err),
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function readStaffSheets_(ss) {
  const adminSheet = ss.getSheetByName('Data_Admin');
  const guruSheet = ss.getSheetByName('Data_Guru');

  const admins = [];
  if (adminSheet && adminSheet.getLastRow() > 1) {
    const vals = adminSheet.getRange(2, 1, adminSheet.getLastRow() - 1, 7).getValues();
    vals.forEach((r) => {
      const displayName = String(r[1] || '').trim();
      const nip = String(r[2] || '').trim();
      if (!displayName || !nip) return;
      admins.push({
        id: String(r[0] || '').trim(),
        displayName,
        nip,
        email: String(r[3] || '').trim(),
        status: String(r[4] || '').trim().toLowerCase() === 'nonaktif' ? 'inactive' : 'active',
      });
    });
  }

  const teachers = [];
  if (guruSheet && guruSheet.getLastRow() > 1) {
    const vals = guruSheet.getRange(2, 1, guruSheet.getLastRow() - 1, 10).getValues();
    vals.forEach((r) => {
      const displayName = String(r[1] || '').trim();
      const nip = String(r[2] || '').trim();
      if (!displayName || !nip) return;
      teachers.push({
        id: String(r[0] || '').trim(),
        displayName,
        nip,
        role: String(r[3] || '').trim().toLowerCase().indexOf('wali') >= 0 ? 'wali_kelas' : 'guru_mapel',
        email: String(r[4] || '').trim(),
        classNames: String(r[5] || '').trim(),
        subjectCodes: String(r[6] || '').trim(),
        status: String(r[7] || '').trim().toLowerCase() === 'nonaktif' ? 'inactive' : 'active',
      });
    });
  }

  return {
    status: 'ok',
    admins,
    teachers,
    timestamp: new Date().toISOString(),
  };
}

function safeCell_(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\\-@\\t\\r]/.test(s)) {
    return "'" + s;
  }
  return s;
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#0F3D5E')
      .setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  }
  return sh;
}

function overwriteSheetRows_(sheet, rows) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, sheet.getMaxColumns()).clearContent();
  }
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
}
`;
}
