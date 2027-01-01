import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Save,
  Upload,
} from 'lucide-react';
import {
  SEMESTER_ROMAN,
  SEMESTERS,
  type AppSettings,
  type ClassRoom,
  type GradeRecord,
  type SemesterNumber,
  type StaffAccount,
  type Student,
  type Subject,
  type SyncLog,
  type UserProfile,
} from '../types';
import type { GradeDraftInput } from '../services/firestoreService';
import {
  buildStaffSheetPayload,
  exportAllSemestersLongitudinalCsv,
  exportImportTemplateCsv,
  generateAppsScriptCode,
  isSafeHttpsUrl,
  parseGradeCsvText,
  pushToAppsScript,
  type ParsedGradeImportRow,
} from '../services/sheetsAndScript';
import { ConfirmModal } from './ConfirmModal';

interface SheetsIntegrationViewProps {
  profile: UserProfile;
  settings: AppSettings;
  classes: ClassRoom[];
  subjects: Subject[];
  students: Student[];
  grades: GradeRecord[];
  staffAccounts: StaffAccount[];
  syncLogs: SyncLog[];
  onSaveSettings: (next: Omit<AppSettings, 'updatedBy' | 'updatedAt'>) => Promise<void>;
  onImportGrades: (entries: GradeDraftInput[]) => Promise<void>;
  onPushStaffToSheets: () => Promise<{ ok: boolean; message: string }>;
  onPullStaffFromSheets: () => Promise<{ ok: boolean; message: string }>;
  onAddSyncLog: (entry: {
    direction: 'push_to_sheet' | 'pull_from_sheet' | 'export_csv' | 'import_csv';
    semesterLabel: string;
    recordCount: number;
    status: 'success' | 'warning' | 'error';
    summary: string;
  }) => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function SheetsIntegrationView({
  profile,
  settings,
  classes,
  subjects,
  students,
  grades,
  staffAccounts,
  syncLogs,
  onSaveSettings,
  onImportGrades,
  onPushStaffToSheets,
  onPullStaffFromSheets,
  onAddSyncLog,
  onNotify,
}: SheetsIntegrationViewProps) {
  const isAdmin = profile.role === 'admin';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    schoolName: settings.schoolName,
    headmasterName: settings.headmasterName,
    headmasterNip: settings.headmasterNip,
    academicYear: settings.academicYear,
    activeSemester: settings.activeSemester,
    knowledgeWeight: settings.knowledgeWeight,
    skillWeight: settings.skillWeight,
    predicateA: settings.predicateA,
    predicateB: settings.predicateB,
    predicateC: settings.predicateC,
    sheetUrl: settings.sheetUrl,
    appsScriptUrl: settings.appsScriptUrl,
  });

  const [savingSettings, setSavingSettings] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncingStaff, setSyncingStaff] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmPushOpen, setConfirmPushOpen] = useState(false);
  const [confirmPullStaffOpen, setConfirmPullStaffOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<ParsedGradeImportRow[] | null>(null);

  useEffect(() => {
    setForm({
      schoolName: settings.schoolName,
      headmasterName: settings.headmasterName,
      headmasterNip: settings.headmasterNip,
      academicYear: settings.academicYear,
      activeSemester: settings.activeSemester,
      knowledgeWeight: settings.knowledgeWeight,
      skillWeight: settings.skillWeight,
      predicateA: settings.predicateA,
      predicateB: settings.predicateB,
      predicateC: settings.predicateC,
      sheetUrl: settings.sheetUrl,
      appsScriptUrl: settings.appsScriptUrl,
    });
  }, [settings]);

  const scriptCode = useMemo(
    () => generateAppsScriptCode(settings, classes, subjects),
    [settings, classes, subjects],
  );

  const gradeMap = useMemo(() => {
    const m = new Map<string, GradeRecord>();
    for (const g of grades) m.set(g.id, g);
    return m;
  }, [grades]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const kw = Math.max(0, Math.min(100, Math.round(form.knowledgeWeight)));
    setSavingSettings(true);
    try {
      await onSaveSettings({
        ...form,
        schoolNpsn: settings.schoolNpsn,
        schoolAddress: settings.schoolAddress,
        schoolCity: settings.schoolCity,
        schoolPhone: settings.schoolPhone,
        schoolEmail: settings.schoolEmail,
        knowledgeWeight: kw,
        skillWeight: 100 - kw,
        lastSyncedAt: settings.lastSyncedAt,
      });
      onNotify('success', 'Pengaturan sekolah dan integrasi Google Sheets berhasil disimpan.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptCode);
      setCopied(true);
      onNotify('success', 'Kode Google Apps Script (Code.gs) berhasil disalin.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('error', 'Gagal menyalin otomatis. Silakan unduh file Code.gs.');
    }
  };

  const handleDownloadScript = () => {
    const blob = new Blob([scriptCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleConfirmPushToSheet = async () => {
    setSyncing(true);
    try {
      const stuById = new Map(students.map((s) => [s.id, s]));
      const clsById = new Map(classes.map((c) => [c.id, c]));
      const subById = new Map(subjects.map((s) => [s.id, s]));
      const staffPayload = isAdmin
        ? buildStaffSheetPayload(staffAccounts, classes, subjects)
        : { admins: undefined, teachers: undefined };

      const result = await pushToAppsScript(settings.appsScriptUrl, {
        action: 'syncAll',
        schoolName: settings.schoolName,
        academicYear: settings.academicYear,
        weights: { knowledge: settings.knowledgeWeight, skill: settings.skillWeight },
        admins: staffPayload.admins,
        teachers: staffPayload.teachers,
        classes: classes.map((c) => ({
          id: c.id,
          name: c.name,
          level: c.level,
          academicYear: c.academicYear,
          homeroomTeacherName: c.homeroomTeacherName,
        })),
        subjects: subjects.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          group: s.group,
          kkm: s.kkm,
        })),
        students: students.map((st) => ({
          id: st.id,
          nis: st.nis,
          nisn: st.nisn,
          fullName: st.fullName,
          gender: st.gender,
          className: st.className,
          status: st.status,
        })),
        grades: grades.map((g) => {
          const st = stuById.get(g.studentId);
          const cl = clsById.get(g.classId);
          const sb = subById.get(g.subjectId);
          return {
            studentId: g.studentId,
            nis: st?.nis ?? '',
            studentName: g.studentName,
            className: cl?.name ?? '',
            subjectCode: sb?.code ?? '',
            subjectName: sb?.name ?? '',
            semester: g.semester,
            knowledgeScore: g.knowledgeScore,
            skillScore: g.skillScore,
            finalScore: g.finalScore,
            predicate: g.predicate,
            status: g.status,
            note: g.note,
          };
        }),
        exportedAt: new Date().toISOString(),
      });

      await onAddSyncLog({
        direction: 'push_to_sheet',
        semesterLabel: 'Semester I–VI',
        recordCount: grades.length,
        status: result.ok ? 'success' : 'error',
        summary: result.message,
      });

      if (result.ok && isAdmin) {
        await onSaveSettings({
          ...form,
          lastSyncedAt: new Date().toLocaleString('id-ID'),
        });
      }

      onNotify(result.ok ? 'success' : 'error', result.message);
    } finally {
      setSyncing(false);
      setConfirmPushOpen(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseGradeCsvText(text);
    e.target.value = '';
    if (parsed.length === 0) {
      onNotify('error', 'Format CSV tidak sesuai. Gunakan tombol "Unduh Template CSV" sebagai acuan kolom.');
      return;
    }
    setPendingImport(parsed);
  };

  const handleConfirmCsvImport = async () => {
    if (!pendingImport) return;
    const stuByNis = new Map(students.map((s) => [s.nis.trim(), s]));
    const subByCode = new Map(subjects.map((s) => [s.code.trim().toUpperCase(), s]));

    const entries: GradeDraftInput[] = [];
    for (const row of pendingImport) {
      const stu = stuByNis.get(row.nis.trim());
      const sub = subByCode.get(row.subjectCode.trim().toUpperCase());
      if (!stu || !sub) continue;
      entries.push({
        studentId: stu.id,
        studentName: stu.fullName,
        studentOwnerUid: stu.linkedUserUid,
        classId: stu.classId,
        subjectId: sub.id,
        semester: row.semester,
        knowledgeScore: row.knowledgeScore,
        skillScore: row.skillScore,
        note: row.note,
        status: 'draft',
      });
    }

    if (entries.length === 0) {
      setPendingImport(null);
      onNotify('error', 'Tidak ada baris CSV yang cocok dengan NIS siswa atau kode mapel di database.');
      return;
    }

    setSyncing(true);
    try {
      await onImportGrades(entries);
      await onAddSyncLog({
        direction: 'import_csv',
        semesterLabel: 'Campuran / CSV',
        recordCount: entries.length,
        status: 'success',
        summary: `Impor CSV berhasil memproses ${entries.length} dari ${pendingImport.length} baris.`,
      });
      onNotify('success', `${entries.length} entri nilai dari CSV berhasil diimpor ke Firestore.`);
    } finally {
      setSyncing(false);
      setPendingImport(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs text-slate-500">
            Integrasi Spreadsheet · Terakhir sinkron: {settings.lastSyncedAt || 'Belum pernah'}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Google Sheets & Google Apps Script
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {settings.sheetUrl && isSafeHttpsUrl(settings.sheetUrl) && (
            <a
              href={settings.sheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Buka Google Sheet
            </a>
          )}
          <button
            type="button"
            disabled={!settings.appsScriptUrl || syncing}
            onClick={() => setConfirmPushOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Kirim ke Google Sheets
          </button>
        </div>
      </div>

      {/* School Config & Sheets URL Form */}
      <form
        onSubmit={handleSaveConfig}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Konfigurasi Sekolah, Bobot Nilai & Endpoint Apps Script
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAdmin
                ? 'Pengaturan ini tersimpan di Firestore (/settings/appConfig) dan tersinkron lintas perangkat.'
                : 'Hanya Admin Kurikulum yang dapat mengubah konfigurasi ini.'}
            </p>
          </div>
          {isAdmin && (
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSettings ? 'Menyimpan...' : 'Simpan Konfigurasi'}
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-slate-600">Nama Sekolah</span>
            <input
              disabled={!isAdmin}
              maxLength={120}
              value={form.schoolName}
              onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Tahun Ajaran</span>
            <input
              disabled={!isAdmin}
              maxLength={20}
              value={form.academicYear}
              onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Semester Aktif</span>
            <select
              disabled={!isAdmin}
              value={form.activeSemester}
              onChange={(e) =>
                setForm({ ...form, activeSemester: Number(e.target.value) as SemesterNumber })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white disabled:bg-slate-50"
            >
              {SEMESTERS.map((s) => (
                <option key={s} value={s}>
                  Semester {SEMESTER_ROMAN[s]}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600">Bobot Pengetahuan (%)</span>
            <input
              type="number"
              min={0}
              max={100}
              disabled={!isAdmin}
              value={form.knowledgeWeight}
              onChange={(e) => {
                const kw = Math.max(0, Math.min(100, Number(e.target.value)));
                setForm({ ...form, knowledgeWeight: kw, skillWeight: 100 - kw });
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Bobot Keterampilan (%)</span>
            <input
              readOnly
              value={100 - form.knowledgeWeight}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono text-slate-600"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Batas Predikat A / B / C</span>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              <input
                type="number"
                disabled={!isAdmin}
                min={0}
                max={100}
                value={form.predicateA}
                onChange={(e) => setForm({ ...form, predicateA: Number(e.target.value) })}
                aria-label="Batas A"
                className="rounded-lg border border-slate-200 px-2 py-2 text-xs font-mono text-center disabled:bg-slate-50"
              />
              <input
                type="number"
                disabled={!isAdmin}
                min={0}
                max={100}
                value={form.predicateB}
                onChange={(e) => setForm({ ...form, predicateB: Number(e.target.value) })}
                aria-label="Batas B"
                className="rounded-lg border border-slate-200 px-2 py-2 text-xs font-mono text-center disabled:bg-slate-50"
              />
              <input
                type="number"
                disabled={!isAdmin}
                min={0}
                max={100}
                value={form.predicateC}
                onChange={(e) => setForm({ ...form, predicateC: Number(e.target.value) })}
                aria-label="Batas C"
                className="rounded-lg border border-slate-200 px-2 py-2 text-xs font-mono text-center disabled:bg-slate-50"
              />
            </div>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Kepala Sekolah</span>
            <input
              disabled={!isAdmin}
              maxLength={120}
              value={form.headmasterName}
              onChange={(e) => setForm({ ...form, headmasterName: e.target.value })}
              placeholder="Opsional"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-slate-600">URL Google Spreadsheet (Referensi)</span>
            <input
              disabled={!isAdmin}
              maxLength={300}
              value={form.sheetUrl}
              onChange={(e) => setForm({ ...form, sheetUrl: e.target.value })}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono disabled:bg-slate-50"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-slate-600">URL Web App Google Apps Script</span>
            <input
              disabled={!isAdmin}
              maxLength={300}
              value={form.appsScriptUrl}
              onChange={(e) => setForm({ ...form, appsScriptUrl: e.target.value })}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono disabled:bg-slate-50"
            />
          </label>
        </div>
      </form>

      {/* CSV Import / Export Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Ekspor & Impor CSV (Kompatibel Google Sheets)
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Gunakan file CSV berformat UTF-8 untuk membuka rekap di Google Sheets atau mengimpor nilai secara massal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportImportTemplateCsv(settings.activeSemester, students, subjects)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Template Impor
          </button>
          <button
            type="button"
            onClick={async () => {
              const count = exportAllSemestersLongitudinalCsv(students, subjects, gradeMap);
              await onAddSyncLog({
                direction: 'export_csv',
                semesterLabel: 'Semester I–VI',
                recordCount: count,
                status: 'success',
                summary: `Unduh CSV lintas Semester I–VI (${count} nilai).`,
              });
              onNotify('success', `CSV gabungan (${count} nilai) berhasil diunduh.`);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor I–VI (CSV)
          </button>
          {profile.role !== 'siswa' && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Impor CSV Nilai
              </button>
            </>
          )}
        </div>
      </div>

      {/* Admin & Guru Sheet Sync Bar */}
      {isAdmin && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Sinkronisasi Akun Admin &amp; Guru (Tab Data_Admin &amp; Data_Guru)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Terdaftar <span className="font-semibold text-slate-800">{staffAccounts.filter((a) => a.accountType === 'admin').length} Admin</span> dan{' '}
              <span className="font-semibold text-slate-800">{staffAccounts.filter((a) => a.accountType === 'guru').length} Guru</span>. Password tetap disimpan aman terenkripsi di Firebase dan tidak pernah dikirim ke Google Sheets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!settings.appsScriptUrl || syncingStaff}
              onClick={async () => {
                setSyncingStaff(true);
                try {
                  await onPushStaffToSheets();
                } finally {
                  setSyncingStaff(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {syncingStaff ? 'Memproses...' : 'Kirim Admin & Guru'}
            </button>
            <button
              type="button"
              disabled={!settings.appsScriptUrl || syncingStaff}
              onClick={() => setConfirmPullStaffOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Tarik dari Sheets
            </button>
          </div>
        </div>
      )}

      {/* Google Apps Script Generator */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Generator Kode Google Apps Script (Code.gs)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Otomatis membuat tab <span className="font-mono">Data_Admin</span>, <span className="font-mono">Data_Guru</span>, <span className="font-mono">Data_Kelas</span>, <span className="font-mono">Data_Mapel</span>, <span className="font-mono">Data_Siswa</span>, <span className="font-mono">Nilai_Sem_I</span> s.d. <span className="font-mono">Nilai_Sem_VI</span>, dan <span className="font-mono">Rekap_I_VI</span> lengkap dengan rumus <span className="font-mono">AVERAGE</span>.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadScript}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Code.gs
            </button>
            <button
              type="button"
              onClick={handleCopyScript}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0c314c] whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Tersalin' : 'Salin Kode'}
            </button>
          </div>
        </div>
        <div className="bg-slate-950 p-5 overflow-x-auto max-h-96">
          <pre className="font-mono text-xs leading-relaxed text-slate-100 whitespace-pre">
            {scriptCode}
          </pre>
        </div>
      </div>

      {/* Sync Logs */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Riwayat Sinkronisasi</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Catatan pengiriman Google Sheets, ekspor, dan impor CSV yang tersimpan di Firestore
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
              <tr>
                <th className="px-6 py-3 w-40">Waktu</th>
                <th className="px-3 py-3 w-36">Arah</th>
                <th className="px-3 py-3 w-32">Cakupan</th>
                <th className="px-3 py-3 w-20 text-right">Baris</th>
                <th className="px-3 py-3">Ringkasan</th>
                <th className="px-6 py-3 w-28">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {syncLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-sm text-slate-500">
                    Belum ada aktivitas sinkronisasi tercatat.
                  </td>
                </tr>
              ) : (
                syncLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {log.createdAt?.toDate ? log.createdAt.toDate().toLocaleString('id-ID') : 'Baru saja'}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {log.direction === 'push_to_sheet' && 'Kirim ke Sheets'}
                      {log.direction === 'pull_from_sheet' && 'Tarik dari Sheets'}
                      {log.direction === 'export_csv' && 'Ekspor CSV'}
                      {log.direction === 'import_csv' && 'Impor CSV'}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">{log.semesterLabel}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {log.recordCount}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700">{log.summary}</td>
                    <td className="px-6 py-3 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          log.status === 'success'
                            ? 'text-emerald-700'
                            : log.status === 'error'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }
                      >
                        {log.status === 'success' ? 'Berhasil' : log.status === 'error' ? 'Gagal' : 'Peringatan'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={confirmPushOpen}
        title="Kirim seluruh rekap ke Google Sheets?"
        description={`Tindakan ini akan memperbarui tab Data_Kelas (${classes.length}), Data_Mapel (${subjects.length}), Data_Siswa (${students.length}), dan ${grades.length} entri nilai Semester I–VI pada spreadsheet terhubung melalui Google Apps Script.`}
        confirmLabel="Kirim Sekarang"
        loading={syncing}
        onConfirm={handleConfirmPushToSheet}
        onCancel={() => setConfirmPushOpen(false)}
      />

      <ConfirmModal
        open={Boolean(pendingImport)}
        title={`Impor ${pendingImport?.length ?? 0} baris nilai dari CSV?`}
        description="Baris yang cocok dengan NIS siswa dan kode mapel terdaftar akan disimpan sebagai nilai Draft di Firestore."
        confirmLabel="Impor Data"
        loading={syncing}
        onConfirm={handleConfirmCsvImport}
        onCancel={() => setPendingImport(null)}
      />

      <ConfirmModal
        open={confirmPullStaffOpen}
        title="Tarik daftar Admin & Guru dari Google Sheets?"
        description="Membaca tab Data_Admin dan Data_Guru melalui Apps Script lalu memperbarui daftar akun di Pengaturan. Password login yang sudah ada tidak akan berubah; akun baru dari Sheet berstatus 'Belum diatur' sampai Anda menetapkan passwordnya."
        confirmLabel="Tarik Sekarang"
        loading={syncingStaff}
        onConfirm={async () => {
          setSyncingStaff(true);
          try {
            await onPullStaffFromSheets();
          } finally {
            setSyncingStaff(false);
            setConfirmPullStaffOpen(false);
          }
        }}
        onCancel={() => setConfirmPullStaffOpen(false)}
      />
    </div>
  );
}
