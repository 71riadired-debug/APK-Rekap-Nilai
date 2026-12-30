import React, { useEffect, useMemo, useState } from 'react';
import { Download, Lock, Pencil, Plus, Printer, Save, Trash2, Unlock, X } from 'lucide-react';
import {
  buildGradeId,
  clampScore,
  computeFinalScore,
  computePredicate,
  formatScore,
  SEMESTER_ROMAN,
  SEMESTERS,
  type AppSettings,
  type ClassRoom,
  type GradeRecord,
  type GradeStatus,
  type SemesterNumber,
  type Student,
  type Subject,
  type SubjectGroup,
  type UserProfile,
} from '../types';
import type { GradeDraftInput } from '../services/firestoreService';
import {
  exportAllSemestersLongitudinalCsv,
  exportSemesterMatrixCsv,
} from '../services/sheetsAndScript';
import {
  buildGradesInputPrintHtml,
  buildSemesterMatrixPrintHtml,
  buildStudentTranscriptPrintHtml,
} from '../services/printReport';
import { ConfirmModal } from './ConfirmModal';
import { AddSubjectModal } from './AddSubjectModal';
import { PrintPreviewModal } from './PrintPreviewModal';

type SubMode = 'input' | 'matrix' | 'longitudinal';

interface DraftCell {
  knowledge: string;
  skill: string;
  note: string;
  status: GradeStatus;
}

interface GradesMatrixViewProps {
  profile: UserProfile;
  settings: AppSettings;
  schoolLogoUrl?: string | null;
  classes: ClassRoom[];
  subjects: Subject[];
  students: Student[];
  grades: GradeRecord[];
  initialSemester: SemesterNumber;
  onSaveBatch: (entries: GradeDraftInput[]) => Promise<void>;
  onDeleteGrade: (gradeId: string, label: string) => Promise<void>;
  onSaveSubject: (data: {
    id?: string;
    code: string;
    name: string;
    group: SubjectGroup;
    kkm: number;
    order: number;
    active: boolean;
  }) => Promise<string | undefined>;
  onLogExport: (label: string, count: number) => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function GradesMatrixView({
  profile,
  settings,
  schoolLogoUrl,
  classes,
  subjects,
  students,
  grades,
  initialSemester,
  onSaveBatch,
  onDeleteGrade,
  onSaveSubject,
  onLogExport,
  onNotify,
}: GradesMatrixViewProps) {
  const [subMode, setSubMode] = useState<SubMode>(
    profile.role === 'siswa' ? 'longitudinal' : 'input',
  );
  const [semester, setSemester] = useState<SemesterNumber>(initialSemester);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [drafts, setDrafts] = useState<Record<string, DraftCell>>({});
  const [saving, setSaving] = useState(false);
  const [confirmFinalizeOpen, setConfirmFinalizeOpen] = useState(false);
  const [addSubjectOpen, setAddSubjectOpen] = useState(false);
  const [printPreview, setPrintPreview] = useState<{
    title: string;
    filenameBase: string;
    html: string;
  } | null>(null);
  const [bulkKnowledge, setBulkKnowledge] = useState('');
  const [bulkSkill, setBulkSkill] = useState('');
  const [bulkNote, setBulkNote] = useState('');
  const [editingRow, setEditingRow] = useState<{
    student: Student;
    subject: Subject;
    knowledge: string;
    skill: string;
    note: string;
    status: GradeStatus;
    hasExisting: boolean;
  } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [pendingDeleteGrade, setPendingDeleteGrade] = useState<{
    gradeId: string;
    studentName: string;
    subjectName: string;
    hasSavedRecord: boolean;
  } | null>(null);

  useEffect(() => {
    setSemester(initialSemester);
  }, [initialSemester]);

  const gradeMap = useMemo(() => {
    const map = new Map<string, GradeRecord>();
    for (const g of grades) {
      map.set(g.id, g);
    }
    return map;
  }, [grades]);

  const availableClasses = useMemo(() => {
    if (profile.role === 'admin' || profile.role === 'siswa') return classes;
    if (profile.assignedClassIds.length === 0) return classes;
    return classes.filter((c) => profile.assignedClassIds.includes(c.id));
  }, [classes, profile.role, profile.assignedClassIds]);

  const isActiveStaff =
    profile.role === 'admin' ||
    (profile.status === 'active' &&
      (profile.role === 'wali_kelas' || profile.role === 'guru_mapel'));

  const availableSubjects = useMemo(() => {
    if (profile.role === 'admin' || profile.role === 'wali_kelas' || profile.role === 'siswa') {
      return subjects;
    }
    if (profile.assignedSubjectIds.length === 0) return subjects;
    return subjects.filter(
      (s) => profile.assignedSubjectIds.includes(s.id) || s.createdBy === profile.uid,
    );
  }, [subjects, profile.role, profile.assignedSubjectIds, profile.uid]);

  useEffect(() => {
    if (!selectedClassId && availableClasses.length > 0) {
      setSelectedClassId(availableClasses[0].id);
    }
  }, [availableClasses, selectedClassId]);

  useEffect(() => {
    if (!selectedSubjectId && availableSubjects.length > 0) {
      setSelectedSubjectId(availableSubjects[0].id);
    }
  }, [availableSubjects, selectedSubjectId]);

  const filteredStudents = useMemo(() => {
    if (profile.role === 'siswa') return students;
    if (!selectedClassId) return students;
    return students.filter((s) => s.classId === selectedClassId);
  }, [students, selectedClassId, profile.role]);

  useEffect(() => {
    if (filteredStudents.length > 0) {
      if (!selectedStudentId || !filteredStudents.some((s) => s.id === selectedStudentId)) {
        setSelectedStudentId(filteredStudents[0].id);
      }
    } else {
      setSelectedStudentId('');
    }
  }, [filteredStudents, selectedStudentId]);

  // Reset local draft buffer when switching scope so unsaved values don't bleed across contexts
  useEffect(() => {
    setDrafts({});
  }, [semester, selectedClassId, selectedSubjectId]);

  const canEditSubject = (classId: string, subjectId: string): boolean => {
    if (profile.role === 'admin') return true;
    if (profile.status !== 'active') return false;
    if (profile.role === 'wali_kelas') {
      return profile.assignedClassIds.includes(classId);
    }
    if (profile.role === 'guru_mapel') {
      const targetSub = subjects.find((s) => s.id === subjectId);
      const ownsSubject = targetSub?.createdBy === profile.uid;
      return (
        profile.assignedClassIds.includes(classId) &&
        (profile.assignedSubjectIds.includes(subjectId) || ownsSubject)
      );
    }
    return false;
  };

  const canFinalize = (classId: string): boolean => {
    if (profile.role === 'admin') return true;
    return (
      profile.role === 'wali_kelas' &&
      profile.status === 'active' &&
      profile.assignedClassIds.includes(classId)
    );
  };

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId);
  const activeClass = classes.find((c) => c.id === selectedClassId);
  const draftKeys = Object.keys(drafts);

  const getCellValue = (stu: Student, subjectId: string): DraftCell => {
    const id = buildGradeId(stu.id, semester, subjectId);
    if (drafts[id]) return drafts[id];
    const existing = gradeMap.get(id);
    if (existing) {
      return {
        knowledge: String(existing.knowledgeScore),
        skill: String(existing.skillScore),
        note: existing.note || '',
        status: existing.status,
      };
    }
    return {
      knowledge: '',
      skill: '',
      note: '',
      status: 'draft',
    };
  };

  const updateDraftField = (
    stu: Student,
    subjectId: string,
    patch: Partial<DraftCell>,
  ) => {
    const id = buildGradeId(stu.id, semester, subjectId);
    const base = getCellValue(stu, subjectId);
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...base, ...patch },
    }));
  };

  const handleSaveDrafts = async () => {
    if (draftKeys.length === 0 || !activeSubject) return;
    const entries: GradeDraftInput[] = [];
    for (const id of draftKeys) {
      const stu = filteredStudents.find(
        (s) => buildGradeId(s.id, semester, activeSubject.id) === id,
      );
      if (!stu) continue;
      const cell = drafts[id];
      const kNum = cell.knowledge.trim() === '' ? 0 : Number(cell.knowledge);
      const sNum = cell.skill.trim() === '' ? 0 : Number(cell.skill);
      if (!Number.isFinite(kNum) || !Number.isFinite(sNum) || kNum < 0 || kNum > 100 || sNum < 0 || sNum > 100) {
        onNotify('error', `Nilai ${stu.fullName} harus berupa angka antara 0 sampai 100.`);
        return;
      }
      entries.push({
        studentId: stu.id,
        studentName: stu.fullName,
        studentOwnerUid: stu.linkedUserUid,
        classId: stu.classId,
        subjectId: activeSubject.id,
        semester,
        knowledgeScore: clampScore(kNum),
        skillScore: clampScore(sNum),
        note: cell.note.trim(),
        status: cell.status,
      });
    }

    setSaving(true);
    try {
      await onSaveBatch(entries);
      setDrafts({});
      onNotify('success', `${entries.length} entri nilai Semester ${SEMESTER_ROMAN[semester]} berhasil disimpan.`);
    } finally {
      setSaving(false);
    }
  };

  const handleFinalizeAllInClassSubject = async () => {
    if (!activeSubject || !activeClass) return;
    const entries: GradeDraftInput[] = [];
    for (const stu of filteredStudents) {
      const existing = gradeMap.get(buildGradeId(stu.id, semester, activeSubject.id));
      if (!existing || existing.status === 'final') continue;
      entries.push({
        studentId: stu.id,
        studentName: stu.fullName,
        studentOwnerUid: stu.linkedUserUid,
        classId: stu.classId,
        subjectId: activeSubject.id,
        semester,
        knowledgeScore: existing.knowledgeScore,
        skillScore: existing.skillScore,
        note: existing.note,
        status: 'final',
      });
    }
    if (entries.length === 0) {
      setConfirmFinalizeOpen(false);
      onNotify('error', 'Tidak ada nilai berstatus draft yang siap difinalisasi.');
      return;
    }
    setSaving(true);
    try {
      await onSaveBatch(entries);
      setConfirmFinalizeOpen(false);
      onNotify('success', `${entries.length} nilai berhasil dikunci ke status Final.`);
    } finally {
      setSaving(false);
    }
  };

  const handleExportCurrentSemester = async () => {
    const count = exportSemesterMatrixCsv(semester, filteredStudents, subjects, gradeMap);
    await onLogExport(`Semester ${SEMESTER_ROMAN[semester]}`, count);
    onNotify('success', `CSV Semester ${SEMESTER_ROMAN[semester]} (${count} nilai) berhasil diunduh.`);
  };

  const handleExportAllSemesters = async () => {
    const count = exportAllSemestersLongitudinalCsv(filteredStudents, subjects, gradeMap);
    await onLogExport('Semester I–VI', count);
    onNotify('success', `Rekap lintas Semester I–VI (${count} nilai) berhasil diunduh.`);
  };

  const activeStudent = filteredStudents.find((s) => s.id === selectedStudentId) ?? null;

  return (
    <div className="space-y-6 print-full">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between no-print">
        <div>
          <p className="text-xs text-slate-500">
            Pengolahan Nilai · Bobot Pengetahuan {settings.knowledgeWeight}% / Keterampilan {settings.skillWeight}% · Predikat A≥{settings.predicateA}, B≥{settings.predicateB}, C≥{settings.predicateC}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Rekap & Input Nilai Semester
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (subMode === 'longitudinal') {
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
              if (filteredStudents.length === 0) {
                onNotify('error', 'Tidak ada data siswa untuk dicetak.');
                return;
              }
              if (subMode === 'matrix') {
                setPrintPreview({
                  title: `Leger Nilai Sem ${SEMESTER_ROMAN[semester]} · ${activeClass?.name ?? 'Semua Kelas'}`,
                  filenameBase: `Leger_Sem_${SEMESTER_ROMAN[semester]}_${activeClass?.name ?? 'Semua_Kelas'}`,
                  html: buildSemesterMatrixPrintHtml(
                    semester,
                    activeClass ?? null,
                    filteredStudents,
                    subjects,
                    gradeMap,
                    settings,
                    schoolLogoUrl,
                  ),
                });
                return;
              }
              if (!activeSubject) {
                onNotify('error', 'Pilih mata pelajaran terlebih dahulu untuk mencetak daftar nilai.');
                return;
              }
              setPrintPreview({
                title: `Daftar Nilai ${activeSubject.code} Sem ${SEMESTER_ROMAN[semester]} · ${activeClass?.name ?? 'Semua Kelas'}`,
                filenameBase: `Daftar_Nilai_${activeSubject.code}_Sem_${SEMESTER_ROMAN[semester]}_${activeClass?.name ?? 'Semua_Kelas'}`,
                html: buildGradesInputPrintHtml(
                  semester,
                  activeClass ?? null,
                  activeSubject,
                  filteredStudents,
                  gradeMap,
                  settings,
                  schoolLogoUrl,
                ),
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak / PDF
          </button>
          <button
            type="button"
            onClick={subMode === 'longitudinal' ? handleExportAllSemesters : handleExportCurrentSemester}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {subMode === 'longitudinal' ? 'Ekspor I–VI (CSV)' : `Ekspor Sem ${SEMESTER_ROMAN[semester]} (CSV)`}
          </button>
        </div>
      </div>

      {/* Mode Switcher + Semester I–VI Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between no-print">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
          {profile.role !== 'siswa' && (
            <button
              type="button"
              onClick={() => setSubMode('input')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subMode === 'input'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Input Nilai Guru
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubMode('matrix')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'matrix'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Matriks Kelas
          </button>
          <button
            type="button"
            onClick={() => setSubMode('longitudinal')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'longitudinal'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rekap I–VI Siswa
          </button>
        </div>

        {subMode !== 'longitudinal' && (
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 overflow-x-auto max-w-full">
            {SEMESTERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSemester(s)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  semester === s
                    ? 'bg-[#0f3d5e] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sem {SEMESTER_ROMAN[s]}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 no-print">
        {profile.role !== 'siswa' && (
          <label className="block min-w-[180px] flex-1 max-w-xs">
            <span className="block text-xs font-medium text-slate-600 mb-1">Kelas</span>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {availableClasses.length === 0 ? (
                <option value="">Belum ada kelas</option>
              ) : (
                availableClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.academicYear})
                  </option>
                ))
              )}
            </select>
          </label>
        )}

        {subMode === 'input' && (
          <div className="flex items-end gap-2 min-w-[240px] flex-1 max-w-md">
            <label className="block flex-1 min-w-0">
              <span className="block text-xs font-medium text-slate-600 mb-1">Mata Pelajaran</span>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {availableSubjects.length === 0 ? (
                  <option value="">Belum ada mapel</option>
                ) : (
                  availableSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name} (KKM {s.kkm})
                    </option>
                  ))
                )}
              </select>
            </label>
            {isActiveStaff && (
              <button
                type="button"
                onClick={() => setAddSubjectOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0f3d5e] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Mapel
              </button>
            )}
          </div>
        )}

        {subMode === 'longitudinal' && (
          <label className="block min-w-[220px] flex-1 max-w-sm">
            <span className="block text-xs font-medium text-slate-600 mb-1">Pilih Siswa</span>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {filteredStudents.length === 0 ? (
                <option value="">Belum ada siswa</option>
              ) : (
                filteredStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nis} — {s.fullName}
                  </option>
                ))
              )}
            </select>
          </label>
        )}

        {subMode === 'input' && activeSubject && activeClass && (
          <div className="ml-auto flex items-center gap-2 shrink-0">
            {canFinalize(activeClass.id) && (
              <button
                type="button"
                onClick={() => setConfirmFinalizeOpen(true)}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
                Kunci Final
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveDrafts}
              disabled={saving || draftKeys.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Menyimpan...' : `Simpan Perubahan${draftKeys.length > 0 ? ` (${draftKeys.length})` : ''}`}
            </button>
          </div>
        )}
      </div>

      {/* Print Heading */}
      <div className="hidden print:block mb-4 border-b border-slate-400 pb-3">
        <h2 className="text-lg font-bold text-slate-900">{settings.schoolName}</h2>
        <p className="text-xs text-slate-700">
          {subMode === 'longitudinal' && activeStudent
            ? `Transkrip Rekap Nilai Lintas Semester I–VI · ${activeStudent.fullName} (NIS: ${activeStudent.nis}) · Kelas ${activeStudent.className}`
            : `Rekap Nilai Semester ${SEMESTER_ROMAN[semester]} · Kelas ${activeClass?.name ?? '-'} · Tahun Ajaran ${settings.academicYear}`}
        </p>
      </div>

      {/* Teacher Access Warning when un-assigned */}
      {subMode === 'input' &&
        activeClass &&
        activeSubject &&
        !canEditSubject(activeClass.id, activeSubject.id) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-900 no-print">
            Akun Anda belum memiliki izin edit untuk kelas <span className="font-semibold">{activeClass.name}</span> dan mapel <span className="font-semibold">{activeSubject.name}</span>.
            Hubungi Admin Kurikulum di menu <span className="font-semibold">Peran & Akses</span> untuk menugaskan kelas/mapel, atau tambahkan mapel baru Anda sendiri.
          </div>
        )}

      {/* Bulk Fill Toolbar for Teachers */}
      {subMode === 'input' &&
        activeClass &&
        activeSubject &&
        filteredStudents.length > 0 &&
        canEditSubject(activeClass.id, activeSubject.id) && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs no-print">
            <span className="font-medium text-slate-700 whitespace-nowrap">Isi Nilai Cepat:</span>
            <input
              type="number"
              min={0}
              max={100}
              value={bulkKnowledge}
              onChange={(e) => setBulkKnowledge(e.target.value)}
              placeholder="Pengetahuan"
              className="w-28 rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={bulkSkill}
              onChange={(e) => setBulkSkill(e.target.value)}
              placeholder="Keterampilan"
              className="w-28 rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums"
            />
            <input
              type="text"
              maxLength={240}
              value={bulkNote}
              onChange={(e) => setBulkNote(e.target.value)}
              placeholder="Catatan (opsional)"
              className="min-w-[160px] flex-1 max-w-xs rounded-md border border-slate-200 px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                const nextDrafts: Record<string, DraftCell> = { ...drafts };
                let applied = 0;
                for (const stu of filteredStudents) {
                  const id = buildGradeId(stu.id, semester, activeSubject.id);
                  const existing = gradeMap.get(id);
                  if (profile.role !== 'admin' && existing?.status === 'final') continue;
                  const current = getCellValue(stu, activeSubject.id);
                  const kNext = bulkKnowledge.trim() !== '' && current.knowledge.trim() === '' ? bulkKnowledge.trim() : current.knowledge;
                  const sNext = bulkSkill.trim() !== '' && current.skill.trim() === '' ? bulkSkill.trim() : current.skill;
                  const nNext = bulkNote.trim() !== '' && current.note.trim() === '' ? bulkNote.trim() : current.note;
                  if (kNext !== current.knowledge || sNext !== current.skill || nNext !== current.note) {
                    nextDrafts[id] = { ...current, knowledge: kNext, skill: sNext, note: nNext };
                    applied += 1;
                  }
                }
                if (applied > 0) {
                  setDrafts(nextDrafts);
                  onNotify('success', `${applied} baris kosong berhasil diisi. Klik Simpan Perubahan untuk menyimpan.`);
                } else {
                  onNotify('error', 'Tidak ada kolom kosong yang cocok untuk diisi otomatis.');
                }
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              Terapkan ke Baris Kosong
            </button>
          </div>
        )}

      {/* Mode 1: Input Nilai Guru per Mapel */}
      {subMode === 'input' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {!activeClass || !activeSubject || filteredStudents.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">
                {!activeSubject
                  ? 'Belum ada mata pelajaran. Tambahkan mata pelajaran terlebih dahulu untuk mulai menginput nilai.'
                  : !activeClass
                    ? 'Belum ada kelas terdaftar. Tambahkan kelas di menu Data Master.'
                    : `Belum ada data siswa di kelas ${activeClass.name} untuk Semester ${SEMESTER_ROMAN[semester]}.`}
              </p>
              {!activeSubject && isActiveStaff && (
                <button
                  type="button"
                  onClick={() => setAddSubjectOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Mapel Sekarang
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-4 py-3 w-12">No</th>
                    <th className="px-3 py-3 w-28">NIS</th>
                    <th className="px-3 py-3 min-w-[200px]">Nama Siswa</th>
                    <th className="px-3 py-3 w-32 text-right">Pengetahuan ({settings.knowledgeWeight}%)</th>
                    <th className="px-3 py-3 w-32 text-right">Keterampilan ({settings.skillWeight}%)</th>
                    <th className="px-3 py-3 w-24 text-right">Akhir</th>
                    <th className="px-3 py-3 w-20 text-center">Predikat</th>
                    <th className="px-3 py-3 min-w-[190px]">Catatan Capaian</th>
                    <th className="px-3 py-3 w-28 text-center">Status</th>
                    <th className="px-4 py-3 w-24 text-right no-print">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((stu, idx) => {
                    const gradeId = buildGradeId(stu.id, semester, activeSubject.id);
                    const existing = gradeMap.get(gradeId);
                    const cell = getCellValue(stu, activeSubject.id);
                    const hasDraft = Boolean(drafts[gradeId]);
                    const editable =
                      canEditSubject(stu.classId, activeSubject.id) &&
                      (profile.role === 'admin' || existing?.status !== 'final');

                    const kVal = cell.knowledge.trim() === '' ? null : Number(cell.knowledge);
                    const sVal = cell.skill.trim() === '' ? null : Number(cell.skill);
                    const previewFinal =
                      kVal !== null && sVal !== null && Number.isFinite(kVal) && Number.isFinite(sVal)
                        ? computeFinalScore(kVal, sVal, settings)
                        : existing?.finalScore ?? null;
                    const previewPred =
                      previewFinal !== null ? computePredicate(previewFinal, settings) : null;
                    const belowKkm = previewFinal !== null && previewFinal < activeSubject.kkm;

                    return (
                      <tr
                        key={stu.id}
                        className={`transition-colors ${hasDraft ? 'bg-amber-50/40' : 'hover:bg-slate-50/60'}`}
                      >
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-slate-600 tabular-nums">
                          {stu.nis}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">
                          {stu.fullName}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            disabled={!editable}
                            value={cell.knowledge}
                            onChange={(e) =>
                              updateDraftField(stu, activeSubject.id, { knowledge: e.target.value })
                            }
                            placeholder="0–100"
                            aria-label={`Nilai pengetahuan ${stu.fullName}`}
                            className="w-24 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            disabled={!editable}
                            value={cell.skill}
                            onChange={(e) =>
                              updateDraftField(stu, activeSubject.id, { skill: e.target.value })
                            }
                            placeholder="0–100"
                            aria-label={`Nilai keterampilan ${stu.fullName}`}
                            className="w-24 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                          />
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono text-sm font-semibold tabular-nums ${
                            belowKkm ? 'text-red-700' : 'text-slate-900'
                          }`}
                        >
                          {formatScore(previewFinal)}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono text-xs font-semibold text-slate-700">
                          {previewPred ?? '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="text"
                            maxLength={240}
                            disabled={!editable}
                            value={cell.note}
                            onChange={(e) =>
                              updateDraftField(stu, activeSubject.id, { note: e.target.value })
                            }
                            placeholder="Catatan capaian"
                            aria-label={`Catatan ${stu.fullName}`}
                            className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 disabled:bg-slate-100 disabled:text-slate-500"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {profile.role === 'admin' || (canFinalize(stu.classId) && existing?.status !== 'final') ? (
                            <button
                              type="button"
                              onClick={() =>
                                updateDraftField(stu, activeSubject.id, {
                                  status: cell.status === 'final' ? 'draft' : 'final',
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                                cell.status === 'final'
                                  ? 'text-emerald-800 hover:bg-emerald-50'
                                  : 'text-slate-600 hover:bg-slate-100'
                              }`}
                              title="Ubah status Draft / Final"
                            >
                              {cell.status === 'final' ? (
                                <>
                                  <Lock className="w-3 h-3" /> Final
                                </>
                              ) : (
                                <>
                                  <Unlock className="w-3 h-3" /> Draft
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-slate-600">
                              {cell.status === 'final' ? 'Final (Terkunci)' : 'Draft'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right no-print">
                          <div className="inline-flex items-center gap-1">
                            {editable && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditError(null);
                                  setEditingRow({
                                    student: stu,
                                    subject: activeSubject,
                                    knowledge: cell.knowledge,
                                    skill: cell.skill,
                                    note: cell.note,
                                    status: cell.status,
                                    hasExisting: Boolean(existing),
                                  });
                                }}
                                aria-label={`Edit nilai ${stu.fullName}`}
                                title="Edit nilai siswa"
                                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {editable && (existing || hasDraft) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingDeleteGrade({
                                    gradeId,
                                    studentName: stu.fullName,
                                    subjectName: activeSubject.name,
                                    hasSavedRecord: Boolean(existing),
                                  })
                                }
                                aria-label={`Hapus nilai ${stu.fullName}`}
                                title={existing ? 'Hapus nilai tersimpan' : 'Bersihkan draft baris'}
                                className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {draftKeys.length > 0 && (
                <div className="border-t border-slate-200 bg-amber-50/70 px-5 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
                  <span className="text-xs font-medium text-amber-900">
                    {draftKeys.length} perubahan nilai belum disimpan ke Firebase.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDrafts({})}
                      disabled={saving}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Batalkan Draft
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDrafts}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0c314c] disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Menyimpan...' : `Simpan ${draftKeys.length} Nilai`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Matriks Leger Kelas */}
      {subMode === 'matrix' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {filteredStudents.length === 0 || subjects.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Belum ada data nilai untuk ditampilkan pada matriks Semester {SEMESTER_ROMAN[semester]}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-4 py-3 sticky left-0 bg-slate-50 z-10 w-24">NIS</th>
                    <th className="px-3 py-3 sticky left-24 bg-slate-50 z-10 min-w-[200px] border-r border-slate-200">
                      Nama Siswa
                    </th>
                    {subjects.map((sub) => (
                      <th key={sub.id} className="px-3 py-3 text-right whitespace-nowrap" title={sub.name}>
                        {sub.code}
                      </th>
                    ))}
                    <th className="px-3 py-3 text-right border-l border-slate-200 whitespace-nowrap">
                      Total
                    </th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Rata-Rata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((stu) => {
                    let sum = 0;
                    let count = 0;
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums sticky left-0 bg-white">
                          {stu.nis}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900 sticky left-24 bg-white border-r border-slate-100 whitespace-nowrap">
                          {stu.fullName}
                        </td>
                        {subjects.map((sub) => {
                          const rec = gradeMap.get(buildGradeId(stu.id, semester, sub.id));
                          if (rec) {
                            sum += rec.finalScore;
                            count += 1;
                          }
                          const below = rec && rec.finalScore < sub.kkm;
                          return (
                            <td
                              key={sub.id}
                              className={`px-3 py-2.5 text-right font-mono text-xs tabular-nums ${
                                below ? 'text-red-700 font-semibold' : 'text-slate-700'
                              }`}
                            >
                              {rec ? formatScore(rec.finalScore) : '—'}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-800 border-l border-slate-100">
                          {count > 0 ? formatScore(Math.round(sum * 10) / 10) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                          {count > 0 ? formatScore(sum / count) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Mode 3: Rekap Lintas Semester I–VI per Siswa */}
      {subMode === 'longitudinal' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {!activeStudent ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {profile.role === 'siswa'
                ? 'Akun Anda belum ditautkan ke data siswa oleh Admin Kurikulum.'
                : 'Pilih siswa untuk melihat transkrip nilai lintas Semester I–VI.'}
            </div>
          ) : (
            <>
              <div className="border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {activeStudent.fullName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    NIS {activeStudent.nis} · NISN {activeStudent.nisn || '—'} · Kelas {activeStudent.className} · Angkatan {activeStudent.entryYear || '—'}
                  </p>
                </div>
                <span className="text-xs text-slate-500 font-mono">
                  Transkrip Semester I–VI
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-6 py-3 w-20">Kode</th>
                      <th className="px-3 py-3 min-w-[200px]">Mata Pelajaran</th>
                      <th className="px-3 py-3 text-right w-16">KKM</th>
                      {SEMESTERS.map((s) => (
                        <th key={s} className="px-3 py-3 text-right w-20 whitespace-nowrap">
                          Sem {SEMESTER_ROMAN[s]}
                        </th>
                      ))}
                      <th className="px-6 py-3 text-right w-28 whitespace-nowrap">Rata-Rata</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {subjects.map((sub) => {
                      let sum = 0;
                      let count = 0;
                      return (
                        <tr key={sub.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="px-6 py-3 font-mono text-xs text-slate-500">
                            {sub.code}
                          </td>
                          <td className="px-3 py-3 font-medium text-slate-900">
                            {sub.name}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                            {sub.kkm}
                          </td>
                          {SEMESTERS.map((s) => {
                            const rec = gradeMap.get(buildGradeId(activeStudent.id, s, sub.id));
                            if (rec) {
                              sum += rec.finalScore;
                              count += 1;
                            }
                            const below = rec && rec.finalScore < sub.kkm;
                            return (
                              <td
                                key={s}
                                className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                                  below ? 'text-red-700 font-semibold' : 'text-slate-700'
                                }`}
                              >
                                {rec ? formatScore(rec.finalScore) : '—'}
                              </td>
                            );
                          })}
                          <td className="px-6 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                            {count > 0 ? formatScore(sum / count) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-xs text-slate-900">
                    <tr>
                      <td colSpan={3} className="px-6 py-3">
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
                      <td className="px-6 py-3 text-right font-mono tabular-nums">
                        {(() => {
                          const allVals = grades
                            .filter((g) => g.studentId === activeStudent.id)
                            .map((g) => g.finalScore);
                          return formatScore(
                            allVals.length > 0 ? allVals.reduce((a, b) => a + b, 0) / allVals.length : null,
                          );
                        })()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmFinalizeOpen}
        title={`Kunci nilai Semester ${SEMESTER_ROMAN[semester]} sebagai Final?`}
        description={`Semua nilai berstatus Draft untuk kelas ${activeClass?.name ?? ''} mata pelajaran ${activeSubject?.name ?? ''} akan dikunci. Setelah berstatus Final, hanya Admin Kurikulum yang dapat mengubah nilai tersebut.`}
        confirmLabel="Kunci sebagai Final"
        loading={saving}
        onConfirm={handleFinalizeAllInClassSubject}
        onCancel={() => setConfirmFinalizeOpen(false)}
      />

      <AddSubjectModal
        open={addSubjectOpen}
        existingSubjects={subjects}
        nextOrder={subjects.length + 1}
        onSave={async (values) => {
          const newId = await onSaveSubject(values);
          if (newId) {
            setSelectedSubjectId(newId);
            setSubMode('input');
          }
        }}
        onClose={() => setAddSubjectOpen(false)}
      />

      {/* Edit Single Student Grade Modal */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px] no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-grade-modal-title"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setEditError(null);
              const kNum = editingRow.knowledge.trim() === '' ? 0 : Number(editingRow.knowledge);
              const sNum = editingRow.skill.trim() === '' ? 0 : Number(editingRow.skill);
              if (!Number.isFinite(kNum) || !Number.isFinite(sNum) || kNum < 0 || kNum > 100 || sNum < 0 || sNum > 100) {
                setEditError('Nilai pengetahuan dan keterampilan harus berupa angka antara 0 sampai 100.');
                return;
              }
              setSaving(true);
              try {
                await onSaveBatch([
                  {
                    studentId: editingRow.student.id,
                    studentName: editingRow.student.fullName,
                    studentOwnerUid: editingRow.student.linkedUserUid,
                    classId: editingRow.student.classId,
                    subjectId: editingRow.subject.id,
                    semester,
                    knowledgeScore: clampScore(kNum),
                    skillScore: clampScore(sNum),
                    note: editingRow.note.trim(),
                    status: editingRow.status,
                  },
                ]);
                const gId = buildGradeId(editingRow.student.id, semester, editingRow.subject.id);
                setDrafts((prev) => {
                  const next = { ...prev };
                  delete next[gId];
                  return next;
                });
                onNotify('success', `Nilai ${editingRow.student.fullName} berhasil diperbarui.`);
                setEditingRow(null);
              } finally {
                setSaving(false);
              }
            }}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-5 shadow-lg"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="edit-grade-modal-title" className="text-base font-semibold text-slate-900">
                  {editingRow.hasExisting ? 'Edit Nilai Siswa' : 'Input Nilai Siswa'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingRow.student.fullName} · {editingRow.subject.code} ({editingRow.subject.name}) · Sem {SEMESTER_ROMAN[semester]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingRow(null);
                  setEditError(null);
                }}
                aria-label="Tutup modal edit nilai"
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const k = editingRow.knowledge.trim() === '' ? 0 : Number(editingRow.knowledge);
              const s = editingRow.skill.trim() === '' ? 0 : Number(editingRow.skill);
              const valid = Number.isFinite(k) && Number.isFinite(s) && k >= 0 && k <= 100 && s >= 0 && s <= 100;
              const finalVal = valid ? computeFinalScore(k, s, settings) : null;
              const predVal = finalVal !== null ? computePredicate(finalVal, settings) : null;
              return (
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-center">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">Nilai Akhir</p>
                    <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
                      {formatScore(finalVal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">Predikat (KKM {editingRow.subject.kkm})</p>
                    <p className="mt-0.5 font-mono text-xl font-semibold text-slate-900">
                      {predVal ?? '—'}
                    </p>
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-600">
                  Pengetahuan ({settings.knowledgeWeight}%)
                </span>
                <input
                  type="number"
                  required
                  min={0}
                  max={100}
                  step="0.5"
                  value={editingRow.knowledge}
                  onChange={(e) => {
                    setEditError(null);
                    setEditingRow({ ...editingRow, knowledge: e.target.value });
                  }}
                  placeholder="0–100"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">
                  Keterampilan ({settings.skillWeight}%)
                </span>
                <input
                  type="number"
                  required
                  min={0}
                  max={100}
                  step="0.5"
                  value={editingRow.skill}
                  onChange={(e) => {
                    setEditError(null);
                    setEditingRow({ ...editingRow, skill: e.target.value });
                  }}
                  placeholder="0–100"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </label>
              <label className="block col-span-2">
                <span className="text-xs font-medium text-slate-600">Catatan Capaian</span>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={editingRow.note}
                  onChange={(e) => setEditingRow({ ...editingRow, note: e.target.value })}
                  placeholder="Deskripsi singkat capaian kompetensi siswa..."
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              {(profile.role === 'admin' || canFinalize(editingRow.student.classId)) && (
                <label className="block col-span-2">
                  <span className="text-xs font-medium text-slate-600">Status Nilai</span>
                  <select
                    value={editingRow.status}
                    onChange={(e) =>
                      setEditingRow({ ...editingRow, status: e.target.value as GradeStatus })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="draft">Draft (Masih bisa diedit guru)</option>
                    <option value="final">Final (Terkunci)</option>
                  </select>
                </label>
              )}
            </div>

            {editError && (
              <p className="text-xs font-medium text-red-700" role="alert">
                {editError}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              {editingRow.hasExisting ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const gId = buildGradeId(editingRow.student.id, semester, editingRow.subject.id);
                    const target = {
                      gradeId: gId,
                      studentName: editingRow.student.fullName,
                      subjectName: editingRow.subject.name,
                      hasSavedRecord: true,
                    };
                    setEditingRow(null);
                    setPendingDeleteGrade(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingRow(null);
                    setEditError(null);
                  }}
                  disabled={saving}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c314c] disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Nilai'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Single Grade */}
      <ConfirmModal
        open={Boolean(pendingDeleteGrade)}
        title={
          pendingDeleteGrade?.hasSavedRecord
            ? `Hapus nilai ${pendingDeleteGrade.studentName}?`
            : `Bersihkan draft nilai ${pendingDeleteGrade?.studentName ?? ''}?`
        }
        description={
          pendingDeleteGrade?.hasSavedRecord
            ? `Nilai mata pelajaran ${pendingDeleteGrade.subjectName} pada Semester ${SEMESTER_ROMAN[semester]} akan dihapus permanen dari Firebase Firestore.`
            : 'Perubahan draft yang belum disimpan pada baris ini akan dibatalkan.'
        }
        confirmLabel={pendingDeleteGrade?.hasSavedRecord ? 'Hapus Permanen' : 'Bersihkan Draft'}
        tone="danger"
        loading={saving}
        onConfirm={async () => {
          if (!pendingDeleteGrade) return;
          setSaving(true);
          try {
            if (pendingDeleteGrade.hasSavedRecord) {
              await onDeleteGrade(
                pendingDeleteGrade.gradeId,
                `${pendingDeleteGrade.studentName} (${pendingDeleteGrade.subjectName})`,
              );
            }
            setDrafts((prev) => {
              const next = { ...prev };
              delete next[pendingDeleteGrade.gradeId];
              return next;
            });
            setPendingDeleteGrade(null);
          } finally {
            setSaving(false);
          }
        }}
        onCancel={() => setPendingDeleteGrade(null)}
      />

      <PrintPreviewModal
        open={Boolean(printPreview)}
        title={printPreview?.title ?? ''}
        filenameBase={printPreview?.filenameBase ?? 'Daftar_Nilai'}
        html={printPreview?.html ?? ''}
        onClose={() => setPrintPreview(null)}
      />
    </div>
  );
}
