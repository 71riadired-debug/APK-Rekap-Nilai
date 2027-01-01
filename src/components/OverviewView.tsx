import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Database, FileSpreadsheet, FileText, Layers, Users } from 'lucide-react';
import {
  formatScore,
  SEMESTER_ROMAN,
  SEMESTERS,
  type AppSettings,
  type ClassRoom,
  type GradeRecord,
  type SemesterNumber,
  type Student,
  type Subject,
  type UserRole,
} from '../types';

interface OverviewViewProps {
  role: UserRole;
  settings: AppSettings;
  classes: ClassRoom[];
  subjects: Subject[];
  students: Student[];
  grades: GradeRecord[];
  seeding: boolean;
  onSeedData: () => void;
  onNavigate: (tab: 'grades' | 'recap' | 'master' | 'users' | 'sheets', semester?: SemesterNumber) => void;
}

export function OverviewView({
  role,
  settings,
  classes,
  subjects,
  students,
  grades,
  seeding,
  onSeedData,
  onNavigate,
}: OverviewViewProps) {
  const activeSemester = settings.activeSemester;

  const semesterStats = useMemo(() => {
    return SEMESTERS.map((sem) => {
      const items = grades.filter((g) => g.semester === sem);
      const avg =
        items.length > 0
          ? Number((items.reduce((acc, cur) => acc + cur.finalScore, 0) / items.length).toFixed(1))
          : 0;
      const finalCount = items.filter((g) => g.status === 'final').length;
      return {
        semester: sem,
        label: `Sem ${SEMESTER_ROMAN[sem]}`,
        rataRata: avg,
        terisi: items.length,
        finalCount,
      };
    });
  }, [grades]);

  const activeGrades = useMemo(
    () => grades.filter((g) => g.semester === activeSemester),
    [grades, activeSemester],
  );

  const activeAvg =
    activeGrades.length > 0
      ? activeGrades.reduce((acc, cur) => acc + cur.finalScore, 0) / activeGrades.length
      : null;

  const expectedCells = students.length * subjects.length;
  const completionPct =
    expectedCells > 0 ? Math.min(100, Math.round((activeGrades.length / expectedCells) * 100)) : 0;

  const finalPct =
    activeGrades.length > 0
      ? Math.round((activeGrades.filter((g) => g.status === 'final').length / activeGrades.length) * 100)
      : 0;

  const isDatabaseEmpty = classes.length === 0 && subjects.length === 0 && students.length === 0;

  const classSummary = useMemo(() => {
    return classes.map((cls) => {
      const classStudents = students.filter((s) => s.classId === cls.id);
      const classGrades = grades.filter(
        (g) => g.classId === cls.id && g.semester === activeSemester,
      );
      const avg =
        classGrades.length > 0
          ? classGrades.reduce((acc, g) => acc + g.finalScore, 0) / classGrades.length
          : null;
      const totalNeeded = classStudents.length * subjects.length;
      const pct = totalNeeded > 0 ? Math.min(100, Math.round((classGrades.length / totalNeeded) * 100)) : 0;
      return {
        ...cls,
        actualStudents: classStudents.length,
        gradeCount: classGrades.length,
        avg,
        pct,
      };
    });
  }, [classes, students, grades, subjects.length, activeSemester]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs text-slate-500">
            {settings.schoolName} · Tahun Ajaran {settings.academicYear} · Semester Aktif {SEMESTER_ROMAN[activeSemester]}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Ringkasan Rekap Nilai Semester I–VI
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {role === 'admin' && isDatabaseEmpty && (
            <button
              type="button"
              onClick={onSeedData}
              disabled={seeding}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Database className="w-4 h-4" />
              {seeding ? 'Memuat data contoh...' : 'Muat Data Contoh'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('grades', activeSemester)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap shrink-0"
          >
            Input Nilai Guru
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI Row — Single elevation flat surface with subtle dividers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-slate-200 bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Siswa Terdata</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {students.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {classes.length} kelas aktif
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Mata Pelajaran</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {subjects.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Bobot {settings.knowledgeWeight}% / {settings.skillWeight}%
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">
            Rata-Rata Semester {SEMESTER_ROMAN[activeSemester]}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatScore(activeAvg)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Dari {activeGrades.length} entri nilai
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Kelengkapan & Finalisasi</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {completionPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {finalPct}% nilai terkunci final
          </p>
        </div>
      </div>

      {isDatabaseEmpty ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <Layers className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            Struktur Firebase siap digunakan
          </h2>
          <p className="mt-2 mx-auto max-w-lg text-sm text-slate-600 leading-relaxed">
            Belum ada data kelas, mata pelajaran, atau siswa di Firestore. Anda dapat menambahkan
            data satu per satu melalui menu Data Master, atau memuat contoh dataset Semester I–VI untuk mulai mencoba aplikasi.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {role === 'admin' && (
              <button
                type="button"
                onClick={onSeedData}
                disabled={seeding}
                className="rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap"
              >
                {seeding ? 'Memuat...' : 'Muat Data Contoh (I–VI)'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('master')}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Kelola Data Master
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12 items-stretch">
          {/* Semester I–VI Average Progression Chart */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 flex flex-col">
            <div className="flex items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Perkembangan Rata-Rata Semester I–VI
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Perbandingan nilai akhir seluruh mata pelajaran pada tiap semester
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                {grades.length} total entri
              </span>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={semesterStats} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`${formatScore(Number(val))}`, 'Rata-Rata']}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="rataRata"
                    fill="#0f3d5e"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={48}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Class Summary Table */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white flex flex-col">
            <div className="p-6 pb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Status Pengisian per Kelas
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Semester {SEMESTER_ROMAN[activeSemester]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('master')}
                className="text-xs font-medium text-[#0f3d5e] hover:underline whitespace-nowrap shrink-0"
              >
                Lihat Kelas
              </button>
            </div>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-sm">
                <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-6 py-2.5">Kelas</th>
                    <th className="px-3 py-2.5 text-right">Siswa</th>
                    <th className="px-3 py-2.5 text-right">Progres</th>
                    <th className="px-6 py-2.5 text-right">Rata-Rata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classSummary.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 text-center text-xs text-slate-500">
                        Belum ada kelas terdaftar.
                      </td>
                    </tr>
                  ) : (
                    classSummary.map((cls) => (
                      <tr key={cls.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-3 font-medium text-slate-900">
                          <div>{cls.name}</div>
                          <div className="text-xs font-normal text-slate-500">
                            {cls.homeroomTeacherName || 'Wali kelas belum diatur'}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                          {cls.actualStudents}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                          {cls.pct}%
                        </td>
                        <td className="px-6 py-3 text-right font-mono font-medium tabular-nums text-slate-900">
                          {formatScore(cls.avg)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Quick Workflows Row */}
      {role === 'wali_kelas' || role === 'guru_mapel' ? (
        <div className="grid gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('master')}
            className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-300 hover:bg-slate-50/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Database className="w-4 h-4 text-[#0f3d5e]" />
                Data Master
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Lihat dan kelola data kelas, mata pelajaran, serta daftar siswa.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('grades', activeSemester)}
            className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-300 hover:bg-slate-50/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">Input Nilai &amp; Lintas Semester</span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Kelola matriks nilai pengetahuan, keterampilan, dan catatan capaian siswa.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('recap', activeSemester)}
            className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-300 hover:bg-slate-50/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileText className="w-4 h-4 text-[#0f3d5e]" />
                Rekap Nilai I–VI
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Lihat rekap nilai seluruh semester, cetak PDF, atau unduh laporan Word &amp; Excel.
            </p>
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('grades', activeSemester)}
            className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-300 hover:bg-slate-50/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">Input Nilai & Lintas Semester</span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Kelola matriks nilai pengetahuan, keterampilan, dan cetak rekap rapor Semester I–VI.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('users')}
            className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-300 hover:bg-slate-50/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Users className="w-4 h-4 text-[#0f3d5e]" />
                Peran & Akses Pengguna
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Atur penugasan Admin, Wali Kelas, Guru Mapel, dan tautan akun Siswa secara aman.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('sheets')}
            className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-300 hover:bg-slate-50/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileSpreadsheet className="w-4 h-4 text-[#0f3d5e]" />
                Google Sheets & Apps Script
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Salin kode <span className="font-mono">Code.gs</span>, kirim data ke Spreadsheet, atau ekspor/impor CSV.
            </p>
          </button>
        </div>
      )}
    </div>
  );
}
