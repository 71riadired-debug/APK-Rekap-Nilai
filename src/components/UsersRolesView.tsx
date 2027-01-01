import React, { useState } from 'react';
import { Check, Pencil, Save, Shield, Trash2, X } from 'lucide-react';
import {
  ROLE_LABELS,
  STATUS_LABELS,
  type ClassRoom,
  type Subject,
  type UserPrivateContact,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../types';
import { ConfirmModal } from './ConfirmModal';

interface UsersRolesViewProps {
  profile: UserProfile;
  contact: UserPrivateContact;
  allUsers: UserProfile[];
  classes: ClassRoom[];
  subjects: Subject[];
  onUpdateMyContact: (payload: {
    displayName: string;
    phone: string;
    nip: string;
    studentNisn: string;
    email: string;
  }) => Promise<void>;
  onUpdateUserRole: (
    targetUid: string,
    update: {
      displayName: string;
      role: UserRole;
      status: UserStatus;
      assignedClassIds: string[];
      assignedSubjectIds: string[];
      studentNisn: string;
    },
  ) => Promise<void>;
  onDeleteUser: (targetUid: string, displayName: string) => Promise<void>;
}

export function UsersRolesView({
  profile,
  contact,
  allUsers,
  classes,
  subjects,
  onUpdateMyContact,
  onUpdateUserRole,
  onDeleteUser,
}: UsersRolesViewProps) {
  const isAdmin = profile.role === 'admin';

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [phone, setPhone] = useState(contact.phone);
  const [nip, setNip] = useState(contact.nip);
  const [studentNisn, setStudentNisn] = useState(profile.studentNisn);
  const [savingSelf, setSavingSelf] = useState(false);

  const [editingUser, setEditingUser] = useState<{
    uid: string;
    displayName: string;
    role: UserRole;
    status: UserStatus;
    assignedClassIds: string[];
    assignedSubjectIds: string[];
    studentNisn: string;
  } | null>(null);
  const [savingRole, setSavingRole] = useState(false);
  const [deletingUser, setDeletingUser] = useState<UserProfile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const toggleItem = (list: string[], id: string, max: number): string[] => {
    if (list.includes(id)) return list.filter((x) => x !== id);
    if (list.length >= max) return list;
    return [...list, id];
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-slate-500">
          Keamanan & Kontrol Akses · Data kontak pribadi tersimpan terisolasi di <span className="font-mono">/users/{'{uid}'}/private/contact</span>
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Peran & Akses Pengguna
        </h1>
      </div>

      {/* Role Matrix Summary */}
      <div className="grid gap-4 md:grid-cols-4 rounded-xl border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-semibold text-slate-900">Admin Kurikulum</p>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            Akses penuh master data, peran pengguna, pengaturan bobot/Google Sheets, dan pembukaan kunci nilai final.
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-semibold text-slate-900">Wali Kelas</p>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            Mengelola data siswa dan mengunci nilai Semester I–VI menjadi Final khusus untuk kelas binaan.
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-semibold text-slate-900">Guru Mapel</p>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            Menginput dan memperbarui nilai berstatus Draft hanya pada kelas dan mata pelajaran yang ditugaskan.
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-semibold text-slate-900">Siswa</p>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            Hanya dapat melihat transkrip nilai miliknya sendiri setelah akun ditautkan oleh Admin.
          </p>
        </div>
      </div>

      {/* Current User Profile & Isolated Contact */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSavingSelf(true);
          try {
            await onUpdateMyContact({
              displayName,
              phone,
              nip,
              studentNisn,
              email: contact.email,
            });
          } finally {
            setSavingSelf(false);
          }
        }}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Profil & Kontak Pribadi Saya</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Peran saat ini: <span className="font-medium text-slate-800">{ROLE_LABELS[profile.role]}</span> · Status: {STATUS_LABELS[profile.status]} · UID: <span className="font-mono">{profile.uid}</span>
            </p>
          </div>
          <button
            type="submit"
            disabled={savingSelf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {savingSelf ? 'Menyimpan...' : 'Simpan Profil'}
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Nama Tampilan</span>
            <input
              required
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Email (Privat)</span>
            <input
              readOnly
              value={contact.email}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Nomor Telepon (Privat)</span>
            <input
              maxLength={30}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="08xxxxxxxxxx"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">
              {profile.role === 'siswa' ? 'NISN Siswa' : 'NIP / NUPTK (Privat)'}
            </span>
            {profile.role === 'siswa' ? (
              <input
                maxLength={20}
                value={studentNisn}
                onChange={(e) => setStudentNisn(e.target.value)}
                placeholder="008xxxxxxx"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            ) : (
              <input
                maxLength={40}
                value={nip}
                onChange={(e) => setNip(e.target.value)}
                placeholder="1985xxxxxxxx"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            )}
          </label>
        </div>
      </form>

      {/* Admin User Directory */}
      {isAdmin ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Daftar Pengguna Terdaftar</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {allUsers.length} akun · Tetapkan peran, kelas binaan, dan mata pelajaran yang diampu
              </p>
            </div>
            <Shield className="w-4 h-4 text-[#0f3d5e] shrink-0" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-6 py-3">Nama Pengguna</th>
                  <th className="px-3 py-3 w-40">UID</th>
                  <th className="px-3 py-3 w-36">Peran</th>
                  <th className="px-3 py-3 w-36">Status</th>
                  <th className="px-3 py-3">Kelas & Mapel Ditugaskan</th>
                  <th className="px-6 py-3 w-28 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-sm text-slate-500">
                      Belum ada pengguna lain yang masuk.
                    </td>
                  </tr>
                ) : (
                  allUsers.map((u) => {
                    const clsNames = u.assignedClassIds
                      .map((id) => classes.find((c) => c.id === id)?.name)
                      .filter(Boolean);
                    const subCodes = u.assignedSubjectIds
                      .map((id) => subjects.find((s) => s.id === id)?.code)
                      .filter(Boolean);
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-3 font-medium text-slate-900">
                          {u.displayName}
                          {u.uid === profile.uid && (
                            <span className="ml-2 text-xs font-normal text-slate-500">(Anda)</span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-500 truncate max-w-[160px]" title={u.uid}>
                          {u.uid}
                        </td>
                        <td className="px-3 py-3 text-xs font-medium text-slate-800">
                          {ROLE_LABELS[u.role]}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600">
                          {STATUS_LABELS[u.status]}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600">
                          {u.role === 'admin'
                            ? 'Seluruh kelas & mapel'
                            : [
                                clsNames.length > 0 ? `Kelas: ${clsNames.join(', ')}` : '',
                                subCodes.length > 0 ? `Mapel: ${subCodes.join(', ')}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingUser({
                                uid: u.uid,
                                displayName: u.displayName,
                                role: u.role,
                                status: u.status,
                                assignedClassIds: [...u.assignedClassIds],
                                assignedSubjectIds: [...u.assignedSubjectIds],
                                studentNisn: u.studentNisn,
                              })
                            }
                            aria-label={`Edit ${u.displayName}`}
                            title="Edit pengguna & peran"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={u.uid === profile.uid}
                            onClick={() => setDeletingUser(u)}
                            aria-label={`Hapus ${u.displayName}`}
                            title={
                              u.uid === profile.uid
                                ? 'Tidak dapat menghapus akun sendiri'
                                : 'Hapus pengguna terdaftar'
                            }
                            className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 ml-1 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-500 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Daftar pengguna lain dan pengaturan hak akses hanya dapat dikelola oleh <span className="font-medium text-slate-900">Admin Kurikulum</span>.
        </div>
      )}

      {/* Edit User Role Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingRole(true);
              try {
                await onUpdateUserRole(editingUser.uid, {
                  displayName: editingUser.displayName,
                  role: editingUser.role,
                  status: editingUser.status,
                  assignedClassIds: editingUser.assignedClassIds,
                  assignedSubjectIds: editingUser.assignedSubjectIds,
                  studentNisn: editingUser.studentNisn,
                });
                setEditingUser(null);
              } finally {
                setSavingRole(false);
              }
            }}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-5 shadow-lg max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Atur Peran Pengguna
                </h2>
                <p className="text-xs font-mono text-slate-500">{editingUser.uid}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block col-span-2">
                <span className="text-xs font-medium text-slate-600">Nama Tampilan</span>
                <input
                  required
                  maxLength={100}
                  value={editingUser.displayName}
                  onChange={(e) => setEditingUser({ ...editingUser, displayName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Peran</span>
                <select
                  value={editingUser.role}
                  onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as UserRole })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="admin">Admin Kurikulum</option>
                  <option value="wali_kelas">Wali Kelas</option>
                  <option value="guru_mapel">Guru Mapel</option>
                  <option value="siswa">Siswa</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Status Akun</span>
                <select
                  value={editingUser.status}
                  onChange={(e) => setEditingUser({ ...editingUser, status: e.target.value as UserStatus })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="active">Aktif</option>
                  <option value="pending">Menunggu Verifikasi</option>
                  <option value="inactive">Nonaktif</option>
                </select>
              </label>
              <label className="block col-span-2">
                <span className="text-xs font-medium text-slate-600">
                  {editingUser.role === 'siswa' ? 'NIS / NISN Siswa' : 'NIP / NIY / NISN (Opsional)'}
                </span>
                <input
                  maxLength={20}
                  value={editingUser.studentNisn}
                  onChange={(e) => setEditingUser({ ...editingUser, studentNisn: e.target.value })}
                  placeholder="Contoh: 198501012010011001 atau 008xxxxxxx"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </label>
            </div>

            {(editingUser.role === 'wali_kelas' || editingUser.role === 'guru_mapel') && (
              <div>
                <p className="text-xs font-medium text-slate-600 mb-2">
                  Penugasan Kelas (maks. 12)
                </p>
                {classes.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada kelas tersedia.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {classes.map((c) => {
                      const active = editingUser.assignedClassIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setEditingUser({
                              ...editingUser,
                              assignedClassIds: toggleItem(editingUser.assignedClassIds, c.id, 12),
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#0f3d5e] bg-[#0f3d5e] text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {active && <Check className="w-3 h-3" />}
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {editingUser.role === 'guru_mapel' && (
              <div>
                <p className="text-xs font-medium text-slate-600 mb-2">
                  Penugasan Mata Pelajaran (maks. 15)
                </p>
                {subjects.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada mapel tersedia.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {subjects.map((s) => {
                      const active = editingUser.assignedSubjectIds.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() =>
                            setEditingUser({
                              ...editingUser,
                              assignedSubjectIds: toggleItem(editingUser.assignedSubjectIds, s.id, 15),
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#0f3d5e] bg-[#0f3d5e] text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {active && <Check className="w-3 h-3" />}
                          {s.code} — {s.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingRole}
                className="rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {savingRole ? 'Menyimpan...' : 'Simpan Akses'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deletingUser)}
        title="Hapus Pengguna Terdaftar?"
        description={`Data profil, kontak pribadi, dan hak akses "${deletingUser?.displayName ?? ''}" akan dihapus dari Firestore. Jika akun ini tertaut ke daftar Admin/Guru, tautannya otomatis dilepas.`}
        confirmLabel="Hapus Pengguna"
        tone="danger"
        loading={isDeleting}
        onConfirm={async () => {
          const target = deletingUser;
          if (!target) return;
          setIsDeleting(true);
          try {
            await onDeleteUser(target.uid, target.displayName);
          } finally {
            setIsDeleting(false);
            setDeletingUser(null);
          }
        }}
        onCancel={() => {
          if (!isDeleting) setDeletingUser(null);
        }}
      />
    </div>
  );
}
