import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  type ClassRoom,
  type Gender,
  type Student,
  type StudentStatus,
  type Subject,
  type SubjectGroup,
  type UserProfile,
} from '../types';
import { ConfirmModal } from './ConfirmModal';
import { AddSubjectModal, type SubjectFormValues } from './AddSubjectModal';

type MasterTab = 'students' | 'classes' | 'subjects';

interface MasterDataViewProps {
  profile: UserProfile;
  classes: ClassRoom[];
  subjects: Subject[];
  students: Student[];
  onSaveClass: (data: {
    id?: string;
    name: string;
    level: string;
    academicYear: string;
    homeroomTeacherUid: string;
    homeroomTeacherName: string;
    studentCount: number;
    active: boolean;
  }) => Promise<string | undefined>;
  onDeleteClass: (classId: string) => Promise<void>;
  onSaveSubject: (data: {
    id?: string;
    code: string;
    name: string;
    group: SubjectGroup;
    kkm: number;
    order: number;
    active: boolean;
  }) => Promise<string | undefined>;
  onDeleteSubject: (subjectId: string) => Promise<void>;
  onSaveStudent: (data: {
    id?: string;
    nis: string;
    nisn: string;
    fullName: string;
    gender: Gender;
    classId: string;
    className: string;
    entryYear: string;
    status: StudentStatus;
    linkedUserUid: string;
  }) => Promise<string | undefined>;
  onDeleteStudent: (studentId: string) => Promise<void>;
}

export function MasterDataView({
  profile,
  classes,
  subjects,
  students,
  onSaveClass,
  onDeleteClass,
  onSaveSubject,
  onDeleteSubject,
  onSaveStudent,
  onDeleteStudent,
}: MasterDataViewProps) {
  const [tab, setTab] = useState<MasterTab>('students');
  const [searchText, setSearchText] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modal states
  const [editingClass, setEditingClass] = useState<{
    id?: string;
    name: string;
    level: string;
    academicYear: string;
    homeroomTeacherUid: string;
    homeroomTeacherName: string;
    studentCount: number;
    active: boolean;
  } | null>(null);

  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectFormValues | null>(null);

  const [editingStudent, setEditingStudent] = useState<{
    id?: string;
    nis: string;
    nisn: string;
    fullName: string;
    gender: Gender;
    classId: string;
    className: string;
    entryYear: string;
    status: StudentStatus;
    linkedUserUid: string;
  } | null>(null);
  const [creatingNewClassInline, setCreatingNewClassInline] = useState(false);
  const [inlineClassName, setInlineClassName] = useState('');
  const [inlineClassLevel, setInlineClassLevel] = useState('XII');
  const [studentFormError, setStudentFormError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<{
    type: MasterTab;
    id: string;
    label: string;
  } | null>(null);

  const isAdmin = profile.role === 'admin';
  const isActiveStaff =
    isAdmin ||
    (profile.status === 'active' &&
      (profile.role === 'wali_kelas' || profile.role === 'guru_mapel'));
  const canEditSubject = (subject: Subject) =>
    isAdmin || (isActiveStaff && subject.createdBy === profile.uid);
  const canEditStudentInClass = (classId: string) =>
    isAdmin || (profile.role === 'wali_kelas' && profile.status === 'active' && profile.assignedClassIds.includes(classId));

  const filteredStudents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter && s.classId !== classFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
      );
    });
  }, [students, searchText, classFilter]);

  const filteredClasses = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return classes.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.homeroomTeacherName.toLowerCase().includes(q),
    );
  }, [classes, searchText]);

  const filteredSubjects = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return subjects.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.group.toLowerCase().includes(q),
    );
  }, [subjects, searchText]);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setSubmitting(true);
    try {
      if (pendingDelete.type === 'classes') await onDeleteClass(pendingDelete.id);
      if (pendingDelete.type === 'subjects') await onDeleteSubject(pendingDelete.id);
      if (pendingDelete.type === 'students') await onDeleteStudent(pendingDelete.id);
      setPendingDelete(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs text-slate-500">
            Struktur Master · {students.length} siswa · {classes.length} kelas · {subjects.length} mata pelajaran
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Data Master Akademik
          </h1>
        </div>
        {tab === 'students' && isActiveStaff && (
          <button
            type="button"
            onClick={() => {
              const allowedClasses =
                isAdmin || profile.assignedClassIds.length === 0
                  ? classes
                  : classes.filter((c) => profile.assignedClassIds.includes(c.id));
              const firstCls = allowedClasses[0] ?? classes[0];
              setStudentFormError(null);
              setInlineClassName('');
              setInlineClassLevel('XII');
              setCreatingNewClassInline(classes.length === 0 && isAdmin);
              setEditingStudent({
                nis: '',
                nisn: '',
                fullName: '',
                gender: 'L',
                classId: firstCls?.id ?? '',
                className: firstCls?.name ?? '',
                entryYear: '2026',
                status: 'aktif',
                linkedUserUid: '',
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Siswa
          </button>
        )}
        {tab === 'classes' && isAdmin && (
          <button
            type="button"
            onClick={() =>
              setEditingClass({
                name: '',
                level: 'XII',
                academicYear: '2026/2027',
                homeroomTeacherUid: '',
                homeroomTeacherName: '',
                studentCount: 0,
                active: true,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Kelas
          </button>
        )}
        {tab === 'subjects' && isActiveStaff && (
          <button
            type="button"
            onClick={() => {
              setEditingSubject(null);
              setSubjectModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Mapel
          </button>
        )}
      </div>

      {/* Tabs + Search Bar */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
          <button
            type="button"
            onClick={() => { setTab('students'); setSearchText(''); }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'students' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Data Siswa ({students.length})
          </button>
          <button
            type="button"
            onClick={() => { setTab('classes'); setSearchText(''); }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'classes' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Data Kelas ({classes.length})
          </button>
          <button
            type="button"
            onClick={() => { setTab('subjects'); setSearchText(''); }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'subjects' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mata Pelajaran ({subjects.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'students' && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
            >
              <option value="">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Cari data..."
              className="rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 w-52"
            />
          </div>
        </div>
      </div>

      {/* Table: Students */}
      {tab === 'students' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3 w-28">NIS</th>
                  <th className="px-3 py-3 w-32">NISN</th>
                  <th className="px-3 py-3 min-w-[200px]">Nama Lengkap</th>
                  <th className="px-3 py-3 w-16 text-center">L/P</th>
                  <th className="px-3 py-3 w-32">Kelas</th>
                  <th className="px-3 py-3 w-24">Angkatan</th>
                  <th className="px-3 py-3 w-24">Status</th>
                  <th className="px-5 py-3 w-24 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-10 text-center space-y-3">
                      <p className="text-sm text-slate-600">
                        Belum ada data siswa yang cocok.
                        {classes.length === 0 ? ' Anda bisa langsung menambahkan siswa beserta nama kelas barunya.' : ''}
                      </p>
                      {isActiveStaff && (
                        <button
                          type="button"
                          onClick={() => {
                            const allowedClasses =
                              isAdmin || profile.assignedClassIds.length === 0
                                ? classes
                                : classes.filter((c) => profile.assignedClassIds.includes(c.id));
                            const firstCls = allowedClasses[0] ?? classes[0];
                            setStudentFormError(null);
                            setInlineClassName('');
                            setInlineClassLevel('XII');
                            setCreatingNewClassInline(classes.length === 0 && isAdmin);
                            setEditingStudent({
                              nis: '',
                              nisn: '',
                              fullName: '',
                              gender: 'L',
                              classId: firstCls?.id ?? '',
                              className: firstCls?.name ?? '',
                              entryYear: '2026',
                              status: 'aktif',
                              linkedUserUid: '',
                            });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Tambah Siswa Sekarang
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-700">{s.nis}</td>
                      <td className="px-3 py-3 font-mono text-xs tabular-nums text-slate-500">{s.nisn || '—'}</td>
                      <td className="px-3 py-3 font-medium text-slate-900">{s.fullName}</td>
                      <td className="px-3 py-3 text-center text-xs text-slate-600">{s.gender}</td>
                      <td className="px-3 py-3 text-xs text-slate-700">{s.className}</td>
                      <td className="px-3 py-3 font-mono text-xs tabular-nums text-slate-600">{s.entryYear || '—'}</td>
                      <td className="px-3 py-3 text-xs capitalize text-slate-700">{s.status}</td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canEditStudentInClass(s.classId) && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingStudent({
                                  id: s.id,
                                  nis: s.nis,
                                  nisn: s.nisn,
                                  fullName: s.fullName,
                                  gender: s.gender,
                                  classId: s.classId,
                                  className: s.className,
                                  entryYear: s.entryYear,
                                  status: s.status,
                                  linkedUserUid: s.linkedUserUid,
                                })
                              }
                              aria-label={`Edit ${s.fullName}`}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setPendingDelete({ type: 'students', id: s.id, label: s.fullName })}
                              aria-label={`Hapus ${s.fullName}`}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Table: Classes */}
      {tab === 'classes' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Nama Kelas</th>
                  <th className="px-3 py-3 w-24">Tingkat</th>
                  <th className="px-3 py-3 w-32">Tahun Ajaran</th>
                  <th className="px-3 py-3 min-w-[180px]">Wali Kelas</th>
                  <th className="px-3 py-3 w-24 text-right">Siswa</th>
                  <th className="px-3 py-3 w-24">Status</th>
                  <th className="px-5 py-3 w-24 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredClasses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">
                      Belum ada data kelas terdaftar.
                    </td>
                  </tr>
                ) : (
                  filteredClasses.map((c) => {
                    const actualCount = students.filter((s) => s.classId === c.id).length;
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3 font-medium text-slate-900">{c.name}</td>
                        <td className="px-3 py-3 text-xs text-slate-600">{c.level}</td>
                        <td className="px-3 py-3 font-mono text-xs tabular-nums text-slate-600">{c.academicYear}</td>
                        <td className="px-3 py-3 text-xs text-slate-700">{c.homeroomTeacherName || '—'}</td>
                        <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700">{actualCount}</td>
                        <td className="px-3 py-3 text-xs text-slate-600">{c.active ? 'Aktif' : 'Arsip'}</td>
                        <td className="px-5 py-3 text-right">
                          {isAdmin && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingClass({
                                    id: c.id,
                                    name: c.name,
                                    level: c.level,
                                    academicYear: c.academicYear,
                                    homeroomTeacherUid: c.homeroomTeacherUid,
                                    homeroomTeacherName: c.homeroomTeacherName,
                                    studentCount: actualCount,
                                    active: c.active,
                                  })
                                }
                                aria-label={`Edit ${c.name}`}
                                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDelete({ type: 'classes', id: c.id, label: c.name })}
                                aria-label={`Hapus ${c.name}`}
                                className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Table: Subjects */}
      {tab === 'subjects' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3 w-16">Urut</th>
                  <th className="px-3 py-3 w-24">Kode</th>
                  <th className="px-3 py-3 min-w-[200px]">Nama Mata Pelajaran</th>
                  <th className="px-3 py-3 w-32">Kelompok</th>
                  <th className="px-3 py-3 w-20 text-right">KKM</th>
                  <th className="px-3 py-3 w-24">Status</th>
                  <th className="px-5 py-3 w-24 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubjects.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">
                      Belum ada mata pelajaran terdaftar.
                    </td>
                  </tr>
                ) : (
                  filteredSubjects.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-500">{s.order}</td>
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-slate-800">{s.code}</td>
                      <td className="px-3 py-3 font-medium text-slate-900">{s.name}</td>
                      <td className="px-3 py-3 text-xs text-slate-600">{s.group}</td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-800">{s.kkm}</td>
                      <td className="px-3 py-3 text-xs text-slate-600">{s.active ? 'Aktif' : 'Nonaktif'}</td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canEditSubject(s) && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSubject({
                                  id: s.id,
                                  code: s.code,
                                  name: s.name,
                                  group: s.group,
                                  kkm: s.kkm,
                                  order: s.order,
                                  active: s.active,
                                });
                                setSubjectModalOpen(true);
                              }}
                              aria-label={`Edit ${s.name}`}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setPendingDelete({ type: 'subjects', id: s.id, label: s.name })}
                              aria-label={`Hapus ${s.name}`}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Class Form Modal */}
      {editingClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSubmitting(true);
              try {
                const savedId = await onSaveClass(editingClass);
                if (savedId) setEditingClass(null);
              } finally {
                setSubmitting(false);
              }
            }}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingClass.id ? 'Edit Kelas' : 'Tambah Kelas Baru'}
              </h2>
              <button type="button" onClick={() => setEditingClass(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block col-span-2">
                <span className="text-xs font-medium text-slate-600">Nama Kelas</span>
                <input
                  required
                  maxLength={60}
                  value={editingClass.name}
                  onChange={(e) => setEditingClass({ ...editingClass, name: e.target.value })}
                  placeholder="Contoh: XII IPA 1"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Tingkat</span>
                <input
                  required
                  maxLength={30}
                  value={editingClass.level}
                  onChange={(e) => setEditingClass({ ...editingClass, level: e.target.value })}
                  placeholder="XII / IX"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Tahun Ajaran</span>
                <input
                  required
                  maxLength={20}
                  value={editingClass.academicYear}
                  onChange={(e) => setEditingClass({ ...editingClass, academicYear: e.target.value })}
                  placeholder="2026/2027"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="block col-span-2">
                <span className="text-xs font-medium text-slate-600">Nama Wali Kelas</span>
                <input
                  maxLength={100}
                  value={editingClass.homeroomTeacherName}
                  onChange={(e) => setEditingClass({ ...editingClass, homeroomTeacherName: e.target.value })}
                  placeholder="Opsional"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="col-span-2 flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={editingClass.active}
                  onChange={(e) => setEditingClass({ ...editingClass, active: e.target.checked })}
                />
                Kelas aktif digunakan
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Kelas'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Subject Form Modal (Shared with Quick Presets) */}
      <AddSubjectModal
        open={subjectModalOpen}
        initialValues={editingSubject}
        existingSubjects={subjects}
        nextOrder={subjects.length + 1}
        onSave={async (values) => {
          await onSaveSubject(values);
        }}
        onClose={() => {
          setSubjectModalOpen(false);
          setEditingSubject(null);
        }}
      />

      {/* Student Form Modal */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setStudentFormError(null);

              const trimmedNis = editingStudent.nis.trim();
              const trimmedName = editingStudent.fullName.trim();
              if (!trimmedNis) {
                setStudentFormError('NIS siswa wajib diisi.');
                return;
              }
              if (trimmedName.length < 2) {
                setStudentFormError('Nama lengkap siswa minimal 2 karakter.');
                return;
              }

              const duplicateNis = students.some(
                (s) =>
                  s.id !== editingStudent.id &&
                  s.nis.trim().toLowerCase() === trimmedNis.toLowerCase(),
              );
              if (duplicateNis) {
                setStudentFormError(`NIS "${trimmedNis}" sudah digunakan oleh siswa lain.`);
                return;
              }

              setSubmitting(true);
              try {
                let targetClassId = editingStudent.classId;
                let targetClassName = editingStudent.className;

                if (creatingNewClassInline && isAdmin && !editingStudent.id) {
                  const cleanClassName = inlineClassName.trim();
                  if (!cleanClassName) {
                    setStudentFormError('Masukkan nama kelas baru terlebih dahulu.');
                    setSubmitting(false);
                    return;
                  }
                  const createdId = await onSaveClass({
                    name: cleanClassName,
                    level: inlineClassLevel.trim() || 'XII',
                    academicYear: '2026/2027',
                    homeroomTeacherUid: '',
                    homeroomTeacherName: '',
                    studentCount: 1,
                    active: true,
                  });
                  if (!createdId) {
                    setStudentFormError('Gagal membuat kelas baru. Silakan coba lagi.');
                    setSubmitting(false);
                    return;
                  }
                  targetClassId = createdId;
                  targetClassName = cleanClassName;
                }

                if (!targetClassId) {
                  setStudentFormError(
                    isAdmin
                      ? 'Pilih kelas atau klik "+ Buat Kelas Baru" terlebih dahulu.'
                      : 'Belum ada kelas yang tersedia. Minta Admin Kurikulum membuat kelas dan menugaskannya ke akun Anda.',
                  );
                  setSubmitting(false);
                  return;
                }

                const savedId = await onSaveStudent({
                  ...editingStudent,
                  nis: trimmedNis,
                  fullName: trimmedName,
                  classId: targetClassId,
                  className: targetClassName,
                });

                if (savedId) {
                  setEditingStudent(null);
                  setCreatingNewClassInline(false);
                  setInlineClassName('');
                } else {
                  setStudentFormError('Gagal menyimpan data siswa ke Firebase. Periksa izin akun atau koneksi Anda.');
                }
              } finally {
                setSubmitting(false);
              }
            }}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingStudent.id ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingStudent(null);
                  setStudentFormError(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-600">NIS</span>
                <input
                  required
                  maxLength={30}
                  value={editingStudent.nis}
                  onChange={(e) => {
                    setStudentFormError(null);
                    setEditingStudent({ ...editingStudent, nis: e.target.value });
                  }}
                  placeholder="24001"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">NISN</span>
                <input
                  maxLength={20}
                  value={editingStudent.nisn}
                  onChange={(e) => setEditingStudent({ ...editingStudent, nisn: e.target.value })}
                  placeholder="0081234567"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="block col-span-2">
                <span className="text-xs font-medium text-slate-600">Nama Lengkap</span>
                <input
                  required
                  maxLength={120}
                  value={editingStudent.fullName}
                  onChange={(e) => {
                    setStudentFormError(null);
                    setEditingStudent({ ...editingStudent, fullName: e.target.value });
                  }}
                  placeholder="Nama lengkap siswa"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Jenis Kelamin</span>
                <select
                  value={editingStudent.gender}
                  onChange={(e) => setEditingStudent({ ...editingStudent, gender: e.target.value as Gender })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Tahun Masuk</span>
                <input
                  maxLength={10}
                  value={editingStudent.entryYear}
                  onChange={(e) => setEditingStudent({ ...editingStudent, entryYear: e.target.value })}
                  placeholder="2026"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </label>

              {/* Class Selection OR Inline Class Creation */}
              <div className="col-span-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600">Kelas</span>
                  {isAdmin && !editingStudent.id && classes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingNewClassInline((prev) => !prev);
                        setStudentFormError(null);
                      }}
                      className="text-xs font-medium text-[#0f3d5e] hover:underline"
                    >
                      {creatingNewClassInline ? 'Pilih dari kelas ada' : '+ Buat kelas baru'}
                    </button>
                  )}
                </div>
                {creatingNewClassInline && isAdmin && !editingStudent.id ? (
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      required
                      maxLength={60}
                      value={inlineClassName}
                      onChange={(e) => {
                        setStudentFormError(null);
                        setInlineClassName(e.target.value);
                      }}
                      placeholder="Nama kelas (mis: X-A)"
                      className="col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                    <input
                      maxLength={30}
                      value={inlineClassLevel}
                      onChange={(e) => setInlineClassLevel(e.target.value)}
                      placeholder="Tingkat"
                      className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                ) : (
                  <select
                    required
                    disabled={!isAdmin && Boolean(editingStudent.id)}
                    value={editingStudent.classId}
                    onChange={(e) => {
                      const cls = classes.find((c) => c.id === e.target.value);
                      setEditingStudent({
                        ...editingStudent,
                        classId: e.target.value,
                        className: cls?.name ?? '',
                      });
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white disabled:bg-slate-100"
                  >
                    {classes.length === 0 ? (
                      <option value="">Belum ada kelas</option>
                    ) : (
                      (isAdmin || profile.assignedClassIds.length === 0
                        ? classes
                        : classes.filter((c) => profile.assignedClassIds.includes(c.id))
                      ).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))
                    )}
                  </select>
                )}
              </div>

              <label className="block col-span-2">
                <span className="text-xs font-medium text-slate-600">Status</span>
                <select
                  value={editingStudent.status}
                  onChange={(e) =>
                    setEditingStudent({ ...editingStudent, status: e.target.value as StudentStatus })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="aktif">Aktif</option>
                  <option value="lulus">Lulus</option>
                  <option value="pindah">Pindah</option>
                  <option value="nonaktif">Nonaktif</option>
                </select>
              </label>

              {isAdmin && (
                <label className="block col-span-2">
                  <span className="text-xs font-medium text-slate-600">Tautkan UID Akun Siswa (opsional)</span>
                  <input
                    maxLength={128}
                    value={editingStudent.linkedUserUid}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, linkedUserUid: e.target.value })
                    }
                    placeholder="Kosongkan jika belum ada akun Google siswa"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </label>
              )}
            </div>

            {studentFormError && (
              <p className="text-xs font-medium text-red-700" role="alert">
                {studentFormError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingStudent(null);
                  setStudentFormError(null);
                }}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Siswa'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title={`Hapus data ${pendingDelete?.label ?? ''}?`}
        description="Tindakan ini akan menghapus dokumen dari Firebase Firestore secara permanen."
        confirmLabel="Hapus Permanen"
        tone="danger"
        loading={submitting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
