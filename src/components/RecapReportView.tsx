import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  Search,
} from 'lucide-react';
import {
  buildGradeId,
  computePredicate,
  formatScore,
  SEMESTER_ROMAN,
  SEMESTERS,
  type AppSettings,
  type ClassRoom,
  type GradeRecord,
  type SemesterNumber,
  type Student,
  type Subject,
  type SubjectGroup,
  type UserProfile,
} from '../types';
import {
  buildClassRecapRows,
  buildSubjectRecapRows,
  exportClassRecapExcel,
  exportClassRecapWord,
  exportStudentTranscriptExcel,
  exportStudentTranscriptWord,
  exportSubjectRecapExcel,
  exportSubjectRecapWord,
} from '../services/reportExport';
import {
  buildRecapClassPrintHtml,
  buildStudentTranscriptPrintHtml,
  buildSubjectRecapPrintHtml,
} from '../services/printReport';
import { AddSubjectModal, type SubjectFormValues } from './AddSubjectModal';
import { PrintPreviewModal } from './PrintPreviewModal';
import { isSafeLogoDataUrl } from '../services/staffCrypto';

type ReportMode = 'class' | 'student' | 'subject';

interface RecapReportViewProps {
  profile: UserProfile;
  settings: AppSettings;
  schoolLogoUrl?: string | null;
  classes: ClassRoom[];
  subjects: Subject[];
  students: Student[];
  grades: GradeRecord[];
  onSaveSubject?: (data: {
    id?: string;
    code: string;
    name: string;
    group: SubjectGroup;
    kkm: number;
    order: number;
    active: boolean;
  }) => Promise<string | undefined>;
  onLogExport: (label: string, count: number, summary: string) => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function RecapReportView({
  profile,
  settings,
  schoolLogoUrl,
  classes,
  subjects,
  students,
  grades,
  onSaveSubject,
  onLogExport,
  onNotify,
}: RecapReportViewProps) {
  const [mode, setMode] = useState<ReportMode>(profile.role === 'siswa' ? 'student' : 'class');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [searchText, setSearchText] = useState('');
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [printPreview, setPrintPreview] = useState<{
    title: string;
    filenameBase: string;
    html: string;
  } | null>(null);

  const isStaff =
    profile.role === 'admin' ||
    (profile.status === 'active' &&
      (profile.role === 'wali_kelas' || profile.role === 'guru_mapel'));

  const gradeMap = useMemo(() => {
    const map = new Map<string, GradeRecord>();
    for (const g of grades) map.set(g.id, g);
    return map;
  }, [grades]);

  const classStudents = useMemo(() => {
    if (profile.role === 'siswa') return students;
    const base = selectedClassId
      ? students.filter((s) => s.classId === selectedClassId)
      : students;
    const q = searchText.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q),
    );
  }, [students, selectedClassId, searchText, profile.role]);

  useEffect(() => {
    if (classStudents.length > 0) {
      if (!selectedStudentId || !classStudents.some((s) => s.id === selectedStudentId)) {
        setSelectedStudentId(classStudents[0].id);
      }
    } else {
      setSelectedStudentId('');
    }
  }, [classStudents, selectedStudentId]);

  const activeClass = classes.find((c) => c.id === selectedClassId) ?? null;
  const activeStudent = classStudents.find((s) => s.id === selectedStudentId) ?? null;
  const activeSubject = subjects.find((s) => s.id === selectedSubjectId) ?? null;

  const classRecapRows = useMemo(
    () => buildClassRecapRows(classStudents, subjects, gradeMap, settings),
    [classStudents, subjects, gradeMap, settings],
  );

  const subjectRecapRows = useMemo(
    () => buildSubjectRecapRows(classStudents, subjects, gradeMap, settings),
    [classStudents, subjects, gradeMap, settings],
  );

  const semesterClassAverages = useMemo(() => {
    return SEMESTERS.map((sem) => {
      const vals = classRecapRows
        .map((r) => r.semesterAverages[sem])
        .filter((v): v is number => v !== null);
      const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      return { sem, avg };
    });
  }, [classRecapRows]);

  const grandAverage = useMemo(() => {
    const vals = classRecapRows
      .map((r) => r.overallAverage)
      .filter((v): v is number => v !== null);
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  }, [classRecapRows]);

  const nextSubjectOrder = useMemo(() => {
    const max = subjects.reduce((m, s) => Math.max(m, s.order ?? 0), 0);
    return max + 1;
  }, [subjects]);

  const handleSaveSubjectFromModal = async (values: SubjectFormValues) => {
    if (!onSaveSubject) return;
    const savedId = await onSaveSubject(values);
    if (!savedId) {
      throw new Error('Gagal menyimpan mata pelajaran.');
    }
  };

  const handleDownloadExcel = async () => {
    if (mode === 'student' && activeStudent) {
      const count = exportStudentTranscriptExcel(activeStudent, subjects, gradeMap, settings);
      await onLogExport('Transkrip I–VI', count, `Unduh Excel transkrip ${activeStudent.fullName}.`);
      onNotify('success', `Laporan Excel transkrip ${activeStudent.fullName} berhasil diunduh.`);
      return;
    }
    if (classStudents.length === 0) {
      onNotify('error', 'Tidak ada data siswa untuk diekspor ke Excel.');
      return;
    }
    if (mode === 'subject' && activeSubject) {
      const count = exportSubjectRecapExcel(activeSubject, activeClass, classStudents, gradeMap, settings);
      await onLogExport(
        `Mapel ${activeSubject.code}`,
        count,
        `Unduh Excel rekap mapel ${activeSubject.name} Semester I–VI (${activeClass?.name ?? 'Semua Kelas'}).`,
      );
      onNotify('success', `Laporan Excel mapel ${activeSubject.name} (Sem I–VI) berhasil diunduh.`);
      return;
    }
    const count = exportClassRecapExcel(activeClass, classStudents, subjects, gradeMap, settings);
    await onLogExport(
      'Rekap I–VI (.xlsx)',
      count,
      `Unduh Excel rekap Semester I–VI beserta semua mapel (${activeClass?.name ?? 'Semua Kelas'}).`,
    );
    onNotify('success', 'Workbook Excel Rekap Semester I–VI & Mapel (10 sheet) berhasil diunduh.');
  };

  const handleDownloadWord = async () => {
    if (mode === 'student' && activeStudent) {
      const cls = classes.find((c) => c.id === activeStudent.classId) ?? null;
      const count = exportStudentTranscriptWord(activeStudent, cls, subjects, gradeMap, settings, schoolLogoUrl);
      await onLogExport('Transkrip I–VI (.doc)', count, `Unduh Word transkrip ${activeStudent.fullName}.`);
      onNotify('success', `Laporan Word transkrip ${activeStudent.fullName} berhasil diunduh.`);
      return;
    }
    if (classStudents.length === 0) {
      onNotify('error', 'Tidak ada data siswa untuk diekspor ke Word.');
      return;
    }
    if (mode === 'subject' && activeSubject) {
      const count = exportSubjectRecapWord(activeSubject, activeClass, classStudents, gradeMap, settings, schoolLogoUrl);
      await onLogExport(
        `Mapel ${activeSubject.code}`,
        count,
        `Unduh Word rekap mapel ${activeSubject.name} Semester I–VI (${activeClass?.name ?? 'Semua Kelas'}).`,
      );
      onNotify('success', `Dokumen Word mapel ${activeSubject.name} (Sem I–VI) berhasil diunduh.`);
      return;
    }
    const count = exportClassRecapWord(activeClass, classStudents, subjects, gradeMap, settings, schoolLogoUrl);
    await onLogExport(
      'Rekap I–VI (.doc)',
      count,
      `Unduh Word rekap Semester I–VI beserta semua mapel (${activeClass?.name ?? 'Semua Kelas'}).`,
    );
    onNotify('success', 'Dokumen Word Rekap Semester I–VI lengkap dengan mapel berhasil diunduh.');
  };

  const handleOpenPrintPreview = () => {
    if (mode === 'student') {
      if (!activeStudent) {
        onNotify('error', 'Pilih siswa terlebih dahulu untuk mencetak transkrip.');
        return;
      }
      const cls = classes.find((c) => c.id === activeStudent.classId) ?? null;
      setPrintPreview({
        title: `Transkrip I–VI · ${activeStudent.fullName}`,
        filenameBase: `Transkrip_I_VI_${activeStudent.nis}_${activeStudent.fullName}`,
        html: buildStudentTranscriptPrintHtml(
          activeStudent,
          cls,
          subjects,
          gradeMap,
          settings,
          schoolLogoUrl,
        ),
      });
      return;
    }

    if (classStudents.length === 0) {
      onNotify('error', 'Tidak ada data siswa untuk dicetak.');
      return;
    }

    if (mode === 'subject') {
      const label = activeSubject
        ? `Rekap Mapel ${activeSubject.name} (${activeClass?.name ?? 'Semua Kelas'})`
        : `Rekap Semua Mapel I–VI (${activeClass?.name ?? 'Semua Kelas'})`;
      setPrintPreview({
        title: label,
        filenameBase: activeSubject
          ? `Rekap_Mapel_${activeSubject.code}_${activeClass?.name ?? 'Semua_Kelas'}_I_VI`
          : `Rekap_Semua_Mapel_${activeClass?.name ?? 'Semua_Kelas'}_I_VI`,
        html: buildSubjectRecapPrintHtml(
          activeSubject,
          activeClass,
          classStudents,
          subjects,
          gradeMap,
          settings,
          schoolLogoUrl,
        ),
      });
      return;
    }

    setPrintPreview({
      title: `Rekap Semester I–VI · ${activeClass?.name ?? 'Semua Kelas'}`,
      filenameBase: `Rekap_Nilai_I_VI_${activeClass?.name ?? 'Semua_Kelas'}`,
      html: buildRecapClassPrintHtml(
        activeClass,
        classStudents,
        subjects,
        gradeMap,
        settings,
        schoolLogoUrl,
      ),
    });
  };

  return (
    <div className="space-y-6 print-full">
      {/* Header & Download Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between no-print">
        <div>
          <p className="text-xs text-slate-500">
            {settings.schoolName} · Tahun Ajaran {settings.academicYear} · {classStudents.length} siswa · {subjects.length} mapel
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Rekap Nilai Semester I–VI & Laporan
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isStaff && onSaveSubject && (
            <button
              type="button"
              onClick={() => setSubjectModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Mapel
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenPrintPreview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak / PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadWord}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-[#0f3d5e] hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Unduh Word (.doc)
          </button>
          <button
            type="button"
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Unduh Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Semester I–VI Summary KPI Strip */}
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 rounded-xl border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200 no-print">
        {semesterClassAverages.map((item) => (
          <div key={item.sem} className="p-4">
            <p className="text-[11px] font-medium text-slate-500">Sem {SEMESTER_ROMAN[item.sem]}</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
              {formatScore(item.avg)}
            </p>
          </div>
        ))}
        <div className="p-4 bg-slate-50/70">
          <p className="text-[11px] font-medium text-slate-600">Rata-Rata I–VI</p>
          <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#0f3d5e]">
            {formatScore(grandAverage)}
          </p>
        </div>
      </div>

      {/* Mode Switcher + Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between no-print">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
          {profile.role !== 'siswa' && (
            <button
              type="button"
              onClick={() => setMode('class')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'class' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rekap Kelas I–VI
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode('student')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'student' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Transkrip Siswa I–VI
          </button>
          {profile.role !== 'siswa' && (
            <button
              type="button"
              onClick={() => setMode('subject')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'subject' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rekap per Mapel I–VI
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {profile.role !== 'siswa' && (
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              aria-label="Filter kelas"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          {mode === 'student' && (
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              aria-label="Pilih siswa"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 min-w-[200px]"
            >
              {classStudents.length === 0 ? (
                <option value="">Belum ada siswa</option>
              ) : (
                classStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nis} — {s.fullName}
                  </option>
                ))
              )}
            </select>
          )}

          {mode === 'subject' && (
            <select
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              aria-label="Pilih mata pelajaran"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 min-w-[210px]"
            >
              <option value="">Semua Mapel ({subjects.length})</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {sub.name}
                </option>
              ))}
            </select>
          )}

          {profile.role !== 'siswa' && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Cari nama/NIS..."
                className="rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 w-44"
              />
            </div>
          )}
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print:flex items-center gap-4 border-b-2 border-[#0f3d5e] pb-3 mb-4">
        {schoolLogoUrl && isSafeLogoDataUrl(schoolLogoUrl) && (
          <img
            src={schoolLogoUrl}
            alt="Logo Sekolah"
            className="w-14 h-14 object-contain shrink-0"
          />
        )}
        <div className="flex-1 text-center">
          <h2 className="text-lg font-bold text-[#0f3d5e] uppercase">{settings.schoolName}</h2>
          {(settings.schoolNpsn || settings.schoolAddress || settings.schoolCity) && (
            <p className="text-[11px] text-slate-600">
              {[
                settings.schoolNpsn ? `NPSN: ${settings.schoolNpsn}` : '',
                settings.schoolAddress,
                settings.schoolCity,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <p className="text-xs text-slate-800 font-medium mt-0.5">
            {mode === 'student' && activeStudent
              ? `Transkrip Rekap Nilai Semester I–VI · ${activeStudent.fullName} (NIS: ${activeStudent.nis}) · Kelas ${activeStudent.className}`
              : mode === 'subject' && activeSubject
                ? `Rekap Nilai Mata Pelajaran ${activeSubject.name} Semester I–VI · ${activeClass?.name ?? 'Semua Kelas'}`
                : `Rekapitulasi Nilai Semester I–VI · ${activeClass?.name ?? 'Semua Kelas'} · Tahun Ajaran ${settings.academicYear}`}
          </p>
        </div>
      </div>

      {/* Mode 1: Rekap Kelas Semester I–VI + Rincian Mapel */}
      {mode === 'class' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                A. Rekapitulasi Nilai Rata-Rata Siswa (Semester I–VI)
              </h2>
              <span className="text-xs text-slate-500 no-print">
                Klik tanda panah pada baris siswa untuk melihat nilai per mapel
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-4 py-3 w-12">No</th>
                    <th className="px-3 py-3 w-24">NIS</th>
                    <th className="px-3 py-3 min-w-[200px]">Nama Siswa</th>
                    <th className="px-3 py-3 w-28">Kelas</th>
                    <th className="px-3 py-3 w-20 text-center whitespace-nowrap">Nilai</th>
                    {SEMESTERS.map((s) => (
                      <th key={s} className="px-3 py-3 w-20 text-right whitespace-nowrap">
                        Sem {SEMESTER_ROMAN[s]}
                      </th>
                    ))}
                    <th className="px-3 py-3 w-24 text-right whitespace-nowrap border-l border-slate-200">
                      Rata-Rata
                    </th>
                    <th className="px-3 py-3 w-16 text-center">Pred.</th>
                    <th className="px-4 py-3 w-16 text-center">Rank</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classRecapRows.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="px-6 py-10 text-center text-sm text-slate-500">
                        Belum ada data siswa atau nilai untuk direkap.
                      </td>
                    </tr>
                  ) : (
                    classRecapRows.map((row, idx) => {
                      const isExpanded = expandedStudentId === row.student.id;
                      return (
                        <React.Fragment key={row.student.id}>
                          <tr
                            onClick={() =>
                              setExpandedStudentId(isExpanded ? null : row.student.id)
                            }
                            className={`transition-colors cursor-pointer ${
                              isExpanded ? 'bg-slate-50' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-[#0f3d5e] no-print" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 no-print" />
                                )}
                                {idx + 1}
                              </span>
                            </td>
                            <td className="px-3 py-3 font-mono text-xs text-slate-600 tabular-nums">
                              {row.student.nis}
                            </td>
                            <td className="px-3 py-3 font-medium text-slate-900">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedStudentId(row.student.id);
                                  setMode('student');
                                }}
                                className="text-left hover:text-[#0f3d5e] hover:underline"
                                title="Buka transkrip lengkap siswa"
                              >
                                {row.student.fullName}
                              </button>
                            </td>
                            <td className="px-3 py-3 text-xs text-slate-600">{row.student.className}</td>
                            <td className="px-3 py-3 text-center font-mono text-xs tabular-nums text-slate-500">
                              {row.totalGradesCount}
                            </td>
                            {SEMESTERS.map((s) => (
                              <td
                                key={s}
                                className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700"
                              >
                                {formatScore(row.semesterAverages[s])}
                              </td>
                            ))}
                            <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 border-l border-slate-100">
                              {formatScore(row.overallAverage)}
                            </td>
                            <td className="px-3 py-3 text-center font-mono text-xs font-semibold text-slate-800">
                              {row.overallPredicate}
                            </td>
                            <td className="px-4 py-3 text-center font-mono text-xs tabular-nums text-slate-600">
                              {row.rank ?? '—'}
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="bg-slate-50/70">
                              <td colSpan={14} className="px-6 py-4">
                                <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                                  <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                                    <p className="text-xs font-semibold text-slate-800">
                                      Rincian Nilai per Mapel — {row.student.fullName} ({row.student.nis})
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedStudentId(row.student.id);
                                        setMode('student');
                                      }}
                                      className="text-xs font-medium text-[#0f3d5e] hover:underline no-print"
                                    >
                                      Buka Transkrip Penuh &rarr;
                                    </button>
                                  </div>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-xs">
                                      <thead className="border-b border-slate-200 bg-white text-left text-[11px] font-medium text-slate-500">
                                        <tr>
                                          <th className="px-3 py-2 w-16">Kode</th>
                                          <th className="px-3 py-2 min-w-[180px]">Mata Pelajaran</th>
                                          <th className="px-2 py-2 w-14 text-right">KKM</th>
                                          {SEMESTERS.map((s) => (
                                            <th key={s} className="px-2 py-2 w-16 text-right">
                                              Sem {SEMESTER_ROMAN[s]}
                                            </th>
                                          ))}
                                          <th className="px-3 py-2 w-20 text-right border-l border-slate-100">
                                            Rata-Rata
                                          </th>
                                          <th className="px-3 py-2 w-14 text-center">Pred.</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {subjects.length === 0 ? (
                                          <tr>
                                            <td colSpan={11} className="px-3 py-4 text-center text-slate-500">
                                              Belum ada mata pelajaran terdaftar.
                                            </td>
                                          </tr>
                                        ) : (
                                          subjects.map((sub) => {
                                            const vals: number[] = [];
                                            return (
                                              <tr key={sub.id}>
                                                <td className="px-3 py-2 font-mono text-slate-600">{sub.code}</td>
                                                <td className="px-3 py-2 font-medium text-slate-800">{sub.name}</td>
                                                <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-500">
                                                  {sub.kkm}
                                                </td>
                                                {SEMESTERS.map((s) => {
                                                  const rec = gradeMap.get(buildGradeId(row.student.id, s, sub.id));
                                                  if (rec) vals.push(rec.finalScore);
                                                  const low = rec && rec.finalScore < sub.kkm;
                                                  return (
                                                    <td
                                                      key={s}
                                                      className={`px-2 py-2 text-right font-mono tabular-nums ${
                                                        low ? 'text-red-700 font-semibold' : 'text-slate-700'
                                                      }`}
                                                    >
                                                      {rec ? formatScore(rec.finalScore) : '—'}
                                                    </td>
                                                  );
                                                })}
                                                {(() => {
                                                  const avg =
                                                    vals.length > 0
                                                      ? vals.reduce((a, b) => a + b, 0) / vals.length
                                                      : null;
                                                  return (
                                                    <>
                                                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 border-l border-slate-100">
                                                        {formatScore(avg)}
                                                      </td>
                                                      <td className="px-3 py-2 text-center font-mono font-semibold text-slate-800">
                                                        {avg !== null ? computePredicate(avg, settings) : '—'}
                                                      </td>
                                                    </>
                                                  );
                                                })()}
                                              </tr>
                                            );
                                          })
                                        )}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
                {classRecapRows.length > 0 && (
                  <tfoot className="border-t border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900">
                    <tr>
                      <td colSpan={5} className="px-4 py-3">
                        Rata-Rata Kelas
                      </td>
                      {semesterClassAverages.map((item) => (
                        <td key={item.sem} className="px-3 py-3 text-right font-mono tabular-nums">
                          {formatScore(item.avg)}
                        </td>
                      ))}
                      <td className="px-3 py-3 text-right font-mono tabular-nums border-l border-slate-200">
                        {formatScore(grandAverage)}
                      </td>
                      <td className="px-3 py-3 text-center font-mono">
                        {grandAverage !== null ? computePredicate(grandAverage, settings) : '—'}
                      </td>
                      <td className="px-4 py-3 text-center">—</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Section B: Rekapitulasi per Mata Pelajaran Semester I–VI */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                B. Rekapitulasi Rata-Rata per Mata Pelajaran (Semester I–VI)
              </h2>
              <span className="text-xs text-slate-500">
                {subjects.length} mata pelajaran · klik baris mapel untuk melihat detail per siswa
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-4 py-3 w-12">No</th>
                    <th className="px-3 py-3 w-20">Kode</th>
                    <th className="px-3 py-3 min-w-[200px]">Mata Pelajaran</th>
                    <th className="px-3 py-3 w-28">Kelompok</th>
                    <th className="px-3 py-3 w-16 text-right">KKM</th>
                    {SEMESTERS.map((s) => (
                      <th key={s} className="px-3 py-3 w-20 text-right whitespace-nowrap">
                        Sem {SEMESTER_ROMAN[s]}
                      </th>
                    ))}
                    <th className="px-3 py-3 w-24 text-right whitespace-nowrap border-l border-slate-200">
                      Rata-Rata
                    </th>
                    <th className="px-3 py-3 w-16 text-center">Pred.</th>
                    <th className="px-4 py-3 w-28 text-center whitespace-nowrap">Tuntas / &lt;KKM</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subjectRecapRows.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="px-6 py-10 text-center text-sm text-slate-500">
                        Belum ada mata pelajaran terdaftar.
                        {isStaff && onSaveSubject ? ' Klik "Tambah Mapel" di atas untuk menambahkan.' : ''}
                      </td>
                    </tr>
                  ) : (
                    subjectRecapRows.map((sr, idx) => (
                      <tr
                        key={sr.subject.id}
                        onClick={() => {
                          setSelectedSubjectId(sr.subject.id);
                          setMode('subject');
                        }}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                        title={`Lihat rekap siswa untuk mata pelajaran ${sr.subject.name}`}
                      >
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-600">{sr.subject.code}</td>
                        <td className="px-3 py-3 font-medium text-slate-900">{sr.subject.name}</td>
                        <td className="px-3 py-3 text-xs text-slate-600">{sr.subject.group}</td>
                        <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                          {sr.subject.kkm}
                        </td>
                        {SEMESTERS.map((s) => {
                          const v = sr.semesterAverages[s];
                          const low = v !== null && v < sr.subject.kkm;
                          return (
                            <td
                              key={s}
                              className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                                low ? 'text-red-700 font-semibold' : 'text-slate-700'
                              }`}
                            >
                              {formatScore(v)}
                            </td>
                          );
                        })}
                        <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 border-l border-slate-100">
                          {formatScore(sr.overallAverage)}
                        </td>
                        <td className="px-3 py-3 text-center font-mono text-xs font-semibold text-slate-800">
                          {sr.overallPredicate}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-xs tabular-nums">
                          <span className="text-emerald-700">{sr.passedCount}</span>
                          <span className="text-slate-300 mx-1">/</span>
                          <span className={sr.belowKkmCount > 0 ? 'text-red-700 font-semibold' : 'text-slate-400'}>
                            {sr.belowKkmCount}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Signature preview for print */}
          <div className="hidden print:grid grid-cols-2 gap-8 px-10 py-8 text-center text-xs text-slate-800">
            <div>
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-16" />
              <p className="font-semibold underline">
                {settings.headmasterName || '( ________________________ )'}
              </p>
              {settings.headmasterNip && <p>NIP. {settings.headmasterNip}</p>}
            </div>
            <div>
              <p>{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              <p>Wali Kelas</p>
              <div className="h-16" />
              <p className="font-semibold underline">
                {activeClass?.homeroomTeacherName || '( ________________________ )'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Mode 2: Transkrip Siswa I–VI */}
      {mode === 'student' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {!activeStudent ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Pilih siswa untuk melihat dan mengunduh transkrip nilai Semester I–VI.
            </div>
          ) : (
            <>
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {activeStudent.fullName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    NIS {activeStudent.nis} · NISN {activeStudent.nisn || '—'} · Kelas {activeStudent.className} · Angkatan {activeStudent.entryYear || '—'}
                  </p>
                </div>
                <span className="text-xs text-slate-500">
                  Transkrip Semester I–VI
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-6 py-3 w-12">No</th>
                      <th className="px-3 py-3 w-20">Kode</th>
                      <th className="px-3 py-3 min-w-[200px]">Mata Pelajaran</th>
                      <th className="px-3 py-3 w-16 text-right">KKM</th>
                      {SEMESTERS.map((s) => (
                        <th key={s} className="px-3 py-3 w-20 text-right whitespace-nowrap">
                          Sem {SEMESTER_ROMAN[s]}
                        </th>
                      ))}
                      <th className="px-3 py-3 w-24 text-right whitespace-nowrap border-l border-slate-200">
                        Rata-Rata
                      </th>
                      <th className="px-6 py-3 w-20 text-center">Pred.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {subjects.map((sub, idx) => {
                      const vals: number[] = [];
                      return (
                        <tr key={sub.id} className="hover:bg-slate-50/70">
                          <td className="px-6 py-3 font-mono text-xs text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-slate-600">{sub.code}</td>
                          <td className="px-3 py-3 font-medium text-slate-900">{sub.name}</td>
                          <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                            {sub.kkm}
                          </td>
                          {SEMESTERS.map((s) => {
                            const rec = gradeMap.get(buildGradeId(activeStudent.id, s, sub.id));
                            if (rec) vals.push(rec.finalScore);
                            const low = rec && rec.finalScore < sub.kkm;
                            return (
                              <td
                                key={s}
                                className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                                  low ? 'text-red-700 font-semibold' : 'text-slate-700'
                                }`}
                              >
                                {rec ? formatScore(rec.finalScore) : '—'}
                              </td>
                            );
                          })}
                          {(() => {
                            const avg =
                              vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
                            return (
                              <>
                                <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 border-l border-slate-100">
                                  {formatScore(avg)}
                                </td>
                                <td className="px-6 py-3 text-center font-mono text-xs font-semibold text-slate-800">
                                  {avg !== null ? computePredicate(avg, settings) : '—'}
                                </td>
                              </>
                            );
                          })()}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900">
                    <tr>
                      <td colSpan={4} className="px-6 py-3">
                        Rata-Rata Semester
                      </td>
                      {SEMESTERS.map((s) => {
                        const vals = subjects
                          .map((sub) => gradeMap.get(buildGradeId(activeStudent.id, s, sub.id))?.finalScore)
                          .filter((v): v is number => v !== undefined);
                        const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
                        return (
                          <td key={s} className="px-3 py-3 text-right font-mono tabular-nums">
                            {formatScore(avg)}
                          </td>
                        );
                      })}
                      {(() => {
                        const allVals: number[] = [];
                        for (const s of SEMESTERS) {
                          for (const sub of subjects) {
                            const rec = gradeMap.get(buildGradeId(activeStudent.id, s, sub.id));
                            if (rec) allVals.push(rec.finalScore);
                          }
                        }
                        const avg =
                          allVals.length > 0 ? allVals.reduce((a, b) => a + b, 0) / allVals.length : null;
                        return (
                          <>
                            <td className="px-3 py-3 text-right font-mono tabular-nums border-l border-slate-200">
                              {formatScore(avg)}
                            </td>
                            <td className="px-6 py-3 text-center font-mono">
                              {avg !== null ? computePredicate(avg, settings) : '—'}
                            </td>
                          </>
                        );
                      })()}
                    </tr>
                  </tfoot>
                </table>
              </div>
              {/* Signature preview for print */}
              <div className="hidden print:grid grid-cols-2 gap-8 px-10 py-10 text-center text-xs text-slate-800">
                <div>
                  <p>Mengetahui,</p>
                  <p>Kepala Sekolah</p>
                  <div className="h-16" />
                  <p className="font-semibold underline">
                    {settings.headmasterName || '( ________________________ )'}
                  </p>
                  {settings.headmasterNip && <p>NIP. {settings.headmasterNip}</p>}
                </div>
                <div>
                  <p>{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                  <p>Wali Kelas</p>
                  <div className="h-16" />
                  <p className="font-semibold underline">
                    {classes.find((c) => c.id === activeStudent.classId)?.homeroomTeacherName || '( ________________________ )'}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Mode 3: Rekap per Mapel Semester I–VI (Satu Mapel atau Semua Mapel) */}
      {mode === 'subject' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {classStudents.length === 0 || subjects.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {subjects.length === 0
                ? 'Belum ada mata pelajaran terdaftar.'
                : 'Belum ada data siswa pada filter ini untuk menampilkan perbandingan Semester I–VI.'}
            </div>
          ) : !activeSubject ? (
            /* Semua Mapel: Matriks lengkap Siswa × Mapel Semester I–VI */
            <>
              <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Rekap Lengkap Semua Mata Pelajaran ({subjects.length} mapel &times; {classStudents.length} siswa)
                </h2>
                <span className="text-xs text-slate-500">
                  Pilih satu mapel di filter untuk melihat ringkasan ketuntasan KKM
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-4 py-3 w-24">NIS</th>
                      <th className="px-3 py-3 min-w-[180px]">Nama Siswa</th>
                      <th className="px-3 py-3 w-24">Kelas</th>
                      <th className="px-3 py-3 w-16">Kode</th>
                      <th className="px-3 py-3 min-w-[180px]">Mata Pelajaran</th>
                      <th className="px-2 py-3 w-14 text-right">KKM</th>
                      {SEMESTERS.map((s) => (
                        <th key={s} className="px-2 py-3 w-16 text-right whitespace-nowrap">
                          Sem {SEMESTER_ROMAN[s]}
                        </th>
                      ))}
                      <th className="px-3 py-3 w-20 text-right whitespace-nowrap border-l border-slate-200">
                        Rata-Rata
                      </th>
                      <th className="px-4 py-3 w-16 text-center">Pred.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classStudents.flatMap((stu) =>
                      subjects.map((sub, subIdx) => {
                        const vals: number[] = [];
                        return (
                          <tr key={`${stu.id}_${sub.id}`} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums">
                              {subIdx === 0 ? stu.nis : ''}
                            </td>
                            <td className="px-3 py-2.5 text-xs font-medium text-slate-900">
                              {subIdx === 0 ? stu.fullName : ''}
                            </td>
                            <td className="px-3 py-2.5 text-xs text-slate-500">
                              {subIdx === 0 ? stu.className : ''}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-xs text-slate-600">{sub.code}</td>
                            <td className="px-3 py-2.5 text-xs text-slate-800">{sub.name}</td>
                            <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                              {sub.kkm}
                            </td>
                            {SEMESTERS.map((s) => {
                              const rec = gradeMap.get(buildGradeId(stu.id, s, sub.id));
                              if (rec) vals.push(rec.finalScore);
                              const low = rec && rec.finalScore < sub.kkm;
                              return (
                                <td
                                  key={s}
                                  className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${
                                    low ? 'text-red-700 font-semibold' : 'text-slate-700'
                                  }`}
                                >
                                  {rec ? formatScore(rec.finalScore) : '—'}
                                </td>
                              );
                            })}
                            {(() => {
                              const avg =
                                vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
                              return (
                                <>
                                  <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 border-l border-slate-100">
                                    {formatScore(avg)}
                                  </td>
                                  <td className="px-4 py-2.5 text-center font-mono text-xs font-semibold text-slate-800">
                                    {avg !== null ? computePredicate(avg, settings) : '—'}
                                  </td>
                                </>
                              );
                            })()}
                          </tr>
                        );
                      }),
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            /* Single Mapel View with Class Average & KKM Status Footer */
            <>
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {activeSubject.name}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Kode {activeSubject.code} · Kelompok {activeSubject.group} · KKM {activeSubject.kkm} · {activeClass?.name ?? 'Semua Kelas'}
                  </p>
                </div>
                <span className="text-xs text-slate-500">
                  Nilai merah &lt; KKM {activeSubject.kkm}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-4 py-3 w-12">No</th>
                      <th className="px-3 py-3 w-24">NIS</th>
                      <th className="px-3 py-3 min-w-[200px]">Nama Siswa</th>
                      <th className="px-3 py-3 w-28">Kelas</th>
                      {SEMESTERS.map((s) => (
                        <th key={s} className="px-3 py-3 w-20 text-right whitespace-nowrap">
                          Sem {SEMESTER_ROMAN[s]}
                        </th>
                      ))}
                      <th className="px-3 py-3 w-24 text-right whitespace-nowrap border-l border-slate-200">
                        Rata-Rata
                      </th>
                      <th className="px-3 py-3 w-16 text-center">Pred.</th>
                      <th className="px-4 py-3 w-28 text-center whitespace-nowrap">Status KKM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classStudents.map((stu, idx) => {
                      const vals: number[] = [];
                      return (
                        <tr key={stu.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-slate-600 tabular-nums">
                            {stu.nis}
                          </td>
                          <td className="px-3 py-3 font-medium text-slate-900">{stu.fullName}</td>
                          <td className="px-3 py-3 text-xs text-slate-600">{stu.className}</td>
                          {SEMESTERS.map((s) => {
                            const rec = gradeMap.get(buildGradeId(stu.id, s, activeSubject.id));
                            if (rec) vals.push(rec.finalScore);
                            const low = rec && rec.finalScore < activeSubject.kkm;
                            return (
                              <td
                                key={s}
                                className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                                  low ? 'text-red-700 font-semibold' : 'text-slate-700'
                                }`}
                              >
                                {rec ? formatScore(rec.finalScore) : '—'}
                              </td>
                            );
                          })}
                          {(() => {
                            const avg =
                              vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
                            const passed = avg !== null && avg >= activeSubject.kkm;
                            return (
                              <>
                                <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 border-l border-slate-100">
                                  {formatScore(avg)}
                                </td>
                                <td className="px-3 py-3 text-center font-mono text-xs font-semibold text-slate-800">
                                  {avg !== null ? computePredicate(avg, settings) : '—'}
                                </td>
                                <td
                                  className={`px-4 py-3 text-center text-xs font-medium ${
                                    avg === null
                                      ? 'text-slate-400'
                                      : passed
                                        ? 'text-emerald-700'
                                        : 'text-red-700'
                                  }`}
                                >
                                  {avg === null ? '—' : passed ? 'Tuntas' : 'Belum Tuntas'}
                                </td>
                              </>
                            );
                          })()}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900">
                    <tr>
                      <td colSpan={4} className="px-4 py-3">
                        Rata-Rata Kelas
                      </td>
                      {(() => {
                        const allVals: number[] = [];
                        const semTds = SEMESTERS.map((s) => {
                          const vals = classStudents
                            .map((stu) => gradeMap.get(buildGradeId(stu.id, s, activeSubject.id))?.finalScore)
                            .filter((v): v is number => v !== undefined);
                          vals.forEach((v) => allVals.push(v));
                          const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
                          return (
                            <td key={s} className="px-3 py-3 text-right font-mono tabular-nums">
                              {formatScore(avg)}
                            </td>
                          );
                        });
                        const grand =
                          allVals.length > 0 ? allVals.reduce((a, b) => a + b, 0) / allVals.length : null;
                        return (
                          <>
                            {semTds}
                            <td className="px-3 py-3 text-right font-mono tabular-nums border-l border-slate-200">
                              {formatScore(grand)}
                            </td>
                            <td className="px-3 py-3 text-center font-mono">
                              {grand !== null ? computePredicate(grand, settings) : '—'}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {grand === null ? '—' : grand >= activeSubject.kkm ? 'Tuntas' : 'Belum'}
                            </td>
                          </>
                        );
                      })()}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
          {/* Signature preview for print */}
          <div className="hidden print:grid grid-cols-2 gap-8 px-10 py-8 text-center text-xs text-slate-800">
            <div>
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-16" />
              <p className="font-semibold underline">
                {settings.headmasterName || '( ________________________ )'}
              </p>
              {settings.headmasterNip && <p>NIP. {settings.headmasterNip}</p>}
            </div>
            <div>
              <p>{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              <p>Guru Mata Pelajaran / Wali Kelas</p>
              <div className="h-16" />
              <p className="font-semibold underline">
                {activeClass?.homeroomTeacherName || '( ________________________ )'}
              </p>
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500 no-print">
        File Excel (<span className="font-mono">.xlsx</span>) memuat 10 sheet lengkap termasuk <span className="font-mono">Rekap_I_VI</span>, <span className="font-mono">Rekap_Mapel_I_VI</span>, <span className="font-mono">Detail_Lintas_Sem</span>, leger <span className="font-mono">Sem_I</span> s.d. <span className="font-mono">Sem_VI</span>, dan <span className="font-mono">Data_Mapel</span>. File Word (<span className="font-mono">.doc</span>) dilengkapi kop sekolah, rekap siswa, rekap per mata pelajaran, rincian nilai siswa &times; mapel, serta tanda tangan Kepala Sekolah dan Wali Kelas.
      </p>

      {onSaveSubject && (
        <AddSubjectModal
          open={subjectModalOpen}
          existingSubjects={subjects}
          nextOrder={nextSubjectOrder}
          onSave={handleSaveSubjectFromModal}
          onClose={() => setSubjectModalOpen(false)}
        />
      )}

      <PrintPreviewModal
        open={Boolean(printPreview)}
        title={printPreview?.title ?? ''}
        filenameBase={printPreview?.filenameBase ?? 'Laporan_Rekap_Nilai'}
        html={printPreview?.html ?? ''}
        onClose={() => setPrintPreview(null)}
        onDownloadWord={handleDownloadWord}
        onDownloadExcel={handleDownloadExcel}
      />
    </div>
  );
}
