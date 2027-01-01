import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  ImagePlus,
  KeyRound,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ROLE_LABELS,
  SEMESTER_ROMAN,
  SEMESTERS,
  type AppSettings,
  type ClassRoom,
  type SchoolLogo,
  type SemesterNumber,
  type StaffAccount,
  type StaffAccountType,
  type StaffRole,
  type StaffStatus,
  type Subject,
  type UserProfile,
} from '../types';
import { normalizeStaffLoginId } from '../firebase';
import { compressLogoFile, isSafeLogoDataUrl } from '../services/staffCrypto';
import { ConfirmModal } from './ConfirmModal';

type SettingsTab = 'school' | 'logo' | 'admin' | 'guru';

interface SettingsViewProps {
  profile: UserProfile;
  authEmail?: string;
  hasPasswordProvider?: boolean;
  settings: AppSettings;
  schoolLogo: SchoolLogo | null;
  staffAccounts: StaffAccount[];
  allUsers: UserProfile[];
  classes: ClassRoom[];
  subjects: Subject[];
  onSaveSettings: (next: Omit<AppSettings, 'updatedBy' | 'updatedAt'>) => Promise<void>;
  onSaveLogo: (logoDataUrl: string, fileName: string) => Promise<void>;
  onDeleteLogo: () => Promise<void>;
  onSaveStaffAccount: (input: {
    id?: string;
    accountType: StaffAccountType;
    role: StaffRole;
    displayName: string;
    nip: string;
    email: string;
    linkedUserUid: string;
    assignedClassIds: string[];
    assignedSubjectIds: string[];
    status: StaffStatus;
    password?: string;
    currentPassword?: string;
    existingHasPassword?: boolean;
    existingPasswordUpdatedAt?: string;
  }) => Promise<{ id?: string; warning?: string }>;
  onDeleteStaffAccount: (accountId: string) => Promise<void>;
  onVerifyStaffCredential: (
    accountType: StaffAccountType,
    nip: string,
    password: string,
  ) => Promise<{ matched: StaffAccount | null; liveLoginOk?: boolean; autoSynced?: boolean; reason?: string }>;
  onSetMyLoginPassword?: (newPassword: string) => Promise<{ ok: boolean; message: string }>;
  onPushStaffToSheets?: () => Promise<{ ok: boolean; message: string }>;
  onPullStaffFromSheets?: () => Promise<{ ok: boolean; message: string }>;
  onOpenSheetsTab?: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface StaffFormState {
  id?: string;
  accountType: StaffAccountType;
  role: StaffRole;
  displayName: string;
  nip: string;
  email: string;
  linkedUserUid: string;
  assignedClassIds: string[];
  assignedSubjectIds: string[];
  status: StaffStatus;
  currentPassword: string;
  password: string;
  confirmPassword: string;
  existingHasPassword: boolean;
  existingPasswordUpdatedAt: string;
}

export function SettingsView({
  profile,
  authEmail = '',
  hasPasswordProvider = false,
  settings,
  schoolLogo,
  staffAccounts,
  allUsers,
  classes,
  subjects,
  onSaveSettings,
  onSaveLogo,
  onDeleteLogo,
  onSaveStaffAccount,
  onDeleteStaffAccount,
  onVerifyStaffCredential,
  onSetMyLoginPassword,
  onPushStaffToSheets,
  onPullStaffFromSheets,
  onOpenSheetsTab,
  onNotify,
}: SettingsViewProps) {
  const isAdmin = profile.role === 'admin';
  const [activeTab, setActiveTab] = useState<SettingsTab>('school');

  // --- Tab 1: Pengaturan Sekolah ---
  const [schoolForm, setSchoolForm] = useState({
    schoolName: settings.schoolName,
    schoolNpsn: settings.schoolNpsn ?? '',
    schoolAddress: settings.schoolAddress ?? '',
    schoolCity: settings.schoolCity ?? '',
    schoolPhone: settings.schoolPhone ?? '',
    schoolEmail: settings.schoolEmail ?? '',
    headmasterName: settings.headmasterName,
    headmasterNip: settings.headmasterNip,
    academicYear: settings.academicYear,
    activeSemester: settings.activeSemester as SemesterNumber,
    knowledgeWeight: settings.knowledgeWeight,
    predicateA: settings.predicateA,
    predicateB: settings.predicateB,
    predicateC: settings.predicateC,
  });
  const [savingSchool, setSavingSchool] = useState(false);

  useEffect(() => {
    setSchoolForm({
      schoolName: settings.schoolName,
      schoolNpsn: settings.schoolNpsn ?? '',
      schoolAddress: settings.schoolAddress ?? '',
      schoolCity: settings.schoolCity ?? '',
      schoolPhone: settings.schoolPhone ?? '',
      schoolEmail: settings.schoolEmail ?? '',
      headmasterName: settings.headmasterName,
      headmasterNip: settings.headmasterNip,
      academicYear: settings.academicYear,
      activeSemester: settings.activeSemester,
      knowledgeWeight: settings.knowledgeWeight,
      predicateA: settings.predicateA,
      predicateB: settings.predicateB,
      predicateC: settings.predicateC,
    });
  }, [settings]);

  // --- Tab 2: Logo Sekolah ---
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingLogoUrl, setPendingLogoUrl] = useState<string | null>(null);
  const [pendingLogoName, setPendingLogoName] = useState<string>('');
  const [processingLogo, setProcessingLogo] = useState(false);
  const [savingLogo, setSavingLogo] = useState(false);
  const [confirmDeleteLogo, setConfirmDeleteLogo] = useState(false);

  const displayedLogoUrl =
    pendingLogoUrl && isSafeLogoDataUrl(pendingLogoUrl)
      ? pendingLogoUrl
      : schoolLogo?.logoDataUrl && isSafeLogoDataUrl(schoolLogo.logoDataUrl)
        ? schoolLogo.logoDataUrl
        : null;

  // --- Tab 3 & 4: Admin / Guru Accounts ---
  const [staffModal, setStaffModal] = useState<StaffFormState | null>(null);
  const [showModalPwd, setShowModalPwd] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffFormError, setStaffFormError] = useState<string | null>(null);
  const [deletingStaff, setDeletingStaff] = useState<StaffAccount | null>(null);
  const [syncingStaffSheets, setSyncingStaffSheets] = useState(false);
  const [confirmPullStaff, setConfirmPullStaff] = useState(false);

  // Verification tester per tab (admin / guru)
  const verifyPwdInputRef = useRef<HTMLInputElement | null>(null);
  const [verifyNip, setVerifyNip] = useState('');
  const [verifyPassword, setVerifyPassword] = useState('');
  const [showVerifyPwd, setShowVerifyPwd] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [myNewPassword, setMyNewPassword] = useState('');
  const [myConfirmPassword, setMyConfirmPassword] = useState('');
  const [showMyPwd, setShowMyPwd] = useState(false);
  const [savingMyPwd, setSavingMyPwd] = useState(false);
  const [myPwdResult, setMyPwdResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    setVerifyNip('');
    setVerifyPassword('');
    setVerifyResult(null);
    setMyPwdResult(null);
  }, [activeTab]);

  const adminAccounts = staffAccounts.filter((a) => a.accountType === 'admin');
  const guruAccounts = staffAccounts.filter((a) => a.accountType === 'guru');

  const toggleListItem = (list: string[], id: string, max: number): string[] => {
    if (list.includes(id)) return list.filter((x) => x !== id);
    if (list.length >= max) return list;
    return [...list, id];
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (schoolForm.predicateA <= schoolForm.predicateB || schoolForm.predicateB <= schoolForm.predicateC) {
      onNotify('error', 'Batas predikat harus berurutan: A > B > C.');
      return;
    }
    setSavingSchool(true);
    try {
      await onSaveSettings({
        schoolName: schoolForm.schoolName.trim(),
        schoolNpsn: schoolForm.schoolNpsn.trim(),
        schoolAddress: schoolForm.schoolAddress.trim(),
        schoolCity: schoolForm.schoolCity.trim(),
        schoolPhone: schoolForm.schoolPhone.trim(),
        schoolEmail: schoolForm.schoolEmail.trim(),
        headmasterName: schoolForm.headmasterName.trim(),
        headmasterNip: schoolForm.headmasterNip.trim(),
        academicYear: schoolForm.academicYear.trim(),
        activeSemester: schoolForm.activeSemester,
        knowledgeWeight: Math.max(0, Math.min(100, Math.round(schoolForm.knowledgeWeight))),
        skillWeight: 100 - Math.max(0, Math.min(100, Math.round(schoolForm.knowledgeWeight))),
        predicateA: schoolForm.predicateA,
        predicateB: schoolForm.predicateB,
        predicateC: schoolForm.predicateC,
        sheetUrl: settings.sheetUrl,
        appsScriptUrl: settings.appsScriptUrl,
        lastSyncedAt: settings.lastSyncedAt,
      });
      onNotify('success', 'Pengaturan sekolah berhasil disimpan.');
    } finally {
      setSavingSchool(false);
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingLogo(true);
    try {
      const compressed = await compressLogoFile(file);
      setPendingLogoUrl(compressed);
      setPendingLogoName(file.name.slice(0, 100));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memproses logo.');
    } finally {
      setProcessingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmSaveLogo = async () => {
    if (!pendingLogoUrl || !isAdmin) return;
    setSavingLogo(true);
    try {
      await onSaveLogo(pendingLogoUrl, pendingLogoName || 'logo_sekolah.png');
      setPendingLogoUrl(null);
      setPendingLogoName('');
    } finally {
      setSavingLogo(false);
    }
  };

  const openAddStaffModal = (accountType: StaffAccountType) => {
    setStaffFormError(null);
    setShowModalPwd(false);
    setStaffModal({
      accountType,
      role: accountType === 'admin' ? 'admin' : 'guru_mapel',
      displayName: '',
      nip: '',
      email: '',
      linkedUserUid: '',
      assignedClassIds: [],
      assignedSubjectIds: [],
      status: 'active',
      currentPassword: '',
      password: '',
      confirmPassword: '',
      existingHasPassword: false,
      existingPasswordUpdatedAt: '',
    });
  };

  const openEditStaffModal = (acc: StaffAccount) => {
    setStaffFormError(null);
    setShowModalPwd(false);
    setStaffModal({
      id: acc.id,
      accountType: acc.accountType,
      role: acc.role,
      displayName: acc.displayName,
      nip: acc.nip,
      email: acc.email,
      linkedUserUid: acc.linkedUserUid,
      assignedClassIds: [...acc.assignedClassIds],
      assignedSubjectIds: [...acc.assignedSubjectIds],
      status: acc.status,
      currentPassword: '',
      password: '',
      confirmPassword: '',
      existingHasPassword: acc.hasPassword,
      existingPasswordUpdatedAt: acc.passwordUpdatedAt,
    });
  };

  const handleSubmitStaffModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffModal) return;

    const cleanNip = staffModal.nip.trim();
    const normalizedNip = normalizeStaffLoginId(cleanNip);
    if (cleanNip.length < 3 || normalizedNip.length < 3 || normalizedNip.length > 30) {
      setStaffFormError('NIP / NIY harus terdiri dari 3–30 huruf atau angka.');
      return;
    }

    const dup = staffAccounts.find(
      (a) =>
        a.id !== staffModal.id &&
        normalizeStaffLoginId(a.nip) === normalizedNip,
    );
    if (dup) {
      const dupTab = dup.accountType === 'admin' ? 'Admin' : 'Guru';
      setStaffFormError(
        `NIP / NIY "${cleanNip}" (ID: ${normalizedNip}) sudah terdaftar pada ${dup.displayName} di tab ${dupTab}.`,
      );
      return;
    }

    const isNew = !staffModal.id;
    if (isNew && staffModal.password.length < 6) {
      setStaffFormError('Password awal wajib diisi minimal 6 karakter.');
      return;
    }
    if (staffModal.password.length > 0) {
      if (staffModal.password.length < 6) {
        setStaffFormError('Password baru minimal 6 karakter.');
        return;
      }
      if (staffModal.password !== staffModal.confirmPassword) {
        setStaffFormError('Konfirmasi password tidak cocok.');
        return;
      }
    }

    setStaffFormError(null);
    setSavingStaff(true);
    try {
      const result = await onSaveStaffAccount({
        id: staffModal.id,
        accountType: staffModal.accountType,
        role: staffModal.role,
        displayName: staffModal.displayName.trim(),
        nip: cleanNip,
        email: staffModal.email.trim(),
        linkedUserUid: staffModal.linkedUserUid,
        assignedClassIds: staffModal.assignedClassIds,
        assignedSubjectIds: staffModal.assignedSubjectIds,
        status: staffModal.status,
        password: staffModal.password || undefined,
        currentPassword: staffModal.currentPassword || undefined,
        existingHasPassword: staffModal.existingHasPassword,
        existingPasswordUpdatedAt: staffModal.existingPasswordUpdatedAt,
      });
      if (result.warning) {
        setStaffFormError(result.warning);
        return;
      }
      if (result.id) {
        setStaffModal(null);
      }
    } finally {
      setSavingStaff(false);
    }
  };

  const handleSetMyPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSetMyLoginPassword) return;
    setMyPwdResult(null);
    if (myNewPassword.length < 6) {
      setMyPwdResult({ ok: false, message: 'Password minimal 6 karakter.' });
      return;
    }
    if (myNewPassword !== myConfirmPassword) {
      setMyPwdResult({ ok: false, message: 'Konfirmasi password tidak cocok.' });
      return;
    }
    setSavingMyPwd(true);
    try {
      const res = await onSetMyLoginPassword(myNewPassword);
      setMyPwdResult(res);
      if (res.ok) {
        setMyNewPassword('');
        setMyConfirmPassword('');
      }
    } finally {
      setSavingMyPwd(false);
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent, accountType: StaffAccountType) => {
    e.preventDefault();
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await onVerifyStaffCredential(accountType, verifyNip, verifyPassword);
      if (res.liveLoginOk) {
        const nameLabel = res.matched ? `${res.matched.displayName} (${ROLE_LABELS[res.matched.role]})` : verifyNip.trim();
        setVerifyResult({
          ok: true,
          message: res.autoSynced
            ? `Login berhasil diaktifkan & terverifikasi: ${nameLabel}. Sekarang bisa langsung login di halaman utama!`
            : res.reason
              ? `Login aktif, catatan: ${res.reason}`
              : `Login aktif & terverifikasi: ${nameLabel}. Siap digunakan di halaman login.`,
        });
        setVerifyPassword('');
      } else {
        setVerifyResult({
          ok: false,
          message: res.reason || 'Username / NIP / NIY atau password tidak sesuai.',
        });
      }
    } finally {
      setVerifying(false);
    }
  };

  const renderStaffTab = (accountType: StaffAccountType) => {
    const isGuru = accountType === 'guru';
    const list = isGuru ? guruAccounts : adminAccounts;
    const label = isGuru ? 'Guru' : 'Admin';

    if (!isAdmin) {
      return (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
          Pengelolaan akun <span className="font-semibold text-slate-900">{label}</span> (NIP/NIY dan password) hanya dapat diakses oleh <span className="font-semibold text-slate-900">Admin Kurikulum</span>.
        </div>
      );
    }

    return (
      <div className="space-y-6">
        {!isGuru && authEmail && onSetMyLoginPassword && (
          <form
            onSubmit={handleSetMyPasswordSubmit}
            className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#0f3d5e] mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {hasPasswordProvider
                    ? 'Ubah Password Login Email Admin Ini'
                    : 'Aktifkan Password Login untuk Akun Admin Ini'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Email Admin aktif: <span className="font-mono font-medium text-slate-700">{authEmail}</span>.{' '}
                  {hasPasswordProvider
                    ? 'Anda sudah dapat login menggunakan email ini dan password.'
                    : 'Atur password agar Anda juga bisa login menggunakan email & password (selain tombol Google).'}
                </p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 items-end">
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Password Baru (min. 6)</span>
                <div className="relative mt-1">
                  <input
                    required
                    minLength={6}
                    type={showMyPwd ? 'text' : 'password'}
                    value={myNewPassword}
                    onChange={(e) => setMyNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-9 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMyPwd((v) => !v)}
                    aria-label="Tampilkan atau sembunyikan password"
                    className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
                  >
                    {showMyPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Konfirmasi Password</span>
                <input
                  required
                  minLength={6}
                  type={showMyPwd ? 'text' : 'password'}
                  value={myConfirmPassword}
                  onChange={(e) => setMyConfirmPassword(e.target.value)}
                  placeholder="Ulangi password"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={savingMyPwd}
                className="rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {savingMyPwd
                  ? 'Menyimpan...'
                  : hasPasswordProvider
                    ? 'Perbarui Password'
                    : 'Aktifkan Login Password'}
              </button>
            </div>
            {myPwdResult && (
              <p
                role="status"
                className={`text-xs font-medium ${
                  myPwdResult.ok ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {myPwdResult.message}
              </p>
            )}
          </form>
        )}

        {onPushStaffToSheets && onPullStaffFromSheets && (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="w-4 h-4 text-[#0f3d5e] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Sinkronisasi Google Sheets &amp; Apps Script (Tab {isGuru ? 'Data_Guru' : 'Data_Admin'})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {settings.appsScriptUrl
                    ? 'Kirim atau tarik daftar Admin & Guru melalui Web App Apps Script. Password tidak pernah disimpan di Google Sheets.'
                    : 'URL Web App Google Apps Script belum diatur. Pasang Code.gs terbaru di menu Sheets & Script terlebih dahulu.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!settings.appsScriptUrl && onOpenSheetsTab ? (
                <button
                  type="button"
                  onClick={onOpenSheetsTab}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Buka Sheets &amp; Script
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!settings.appsScriptUrl || syncingStaffSheets}
                    onClick={async () => {
                      setSyncingStaffSheets(true);
                      try {
                        await onPushStaffToSheets();
                      } finally {
                        setSyncingStaffSheets(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {syncingStaffSheets ? 'Memproses...' : 'Kirim ke Sheets'}
                  </button>
                  <button
                    type="button"
                    disabled={!settings.appsScriptUrl || syncingStaffSheets}
                    onClick={() => setConfirmPullStaff(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0c314c] whitespace-nowrap disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tarik dari Sheets
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Daftar Akun {label} (NIP / NIY & Password)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {list.length} akun terdaftar · Password dienkripsi otomatis (PBKDF2-SHA256) sebelum disimpan ke Firebase
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAddStaffModal(accountType)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah {label}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-6 py-3 min-w-[200px]">Nama Lengkap</th>
                  <th className="px-3 py-3 w-44">NIP / NIY</th>
                  <th className="px-3 py-3 w-36">{isGuru ? 'Peran Guru' : 'Email Google'}</th>
                  {isGuru && <th className="px-3 py-3 min-w-[180px]">Kelas & Mapel Binaan</th>}
                  <th className="px-3 py-3 w-36">Password</th>
                  <th className="px-3 py-3 w-24">Status</th>
                  <th className="px-6 py-3 w-28 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isGuru ? 7 : 6}
                      className="px-6 py-10 text-center text-sm text-slate-500"
                    >
                      Belum ada akun {label.toLowerCase()} berbasis NIP/NIY. Klik{' '}
                      <span className="font-medium text-slate-700">Tambah {label}</span> untuk menambahkan.
                    </td>
                  </tr>
                ) : (
                  list.map((acc) => {
                    const clsNames = acc.assignedClassIds
                      .map((id) => classes.find((c) => c.id === id)?.name)
                      .filter(Boolean);
                    const subCodes = acc.assignedSubjectIds
                      .map((id) => subjects.find((s) => s.id === id)?.code)
                      .filter(Boolean);
                    return (
                      <tr key={acc.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-3 font-medium text-slate-900">
                          <div>{acc.displayName}</div>
                          {isGuru && acc.email && (
                            <div className="text-xs font-normal text-slate-500">{acc.email}</div>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-700 tabular-nums">
                          <div>{acc.nip}</div>
                          {normalizeStaffLoginId(acc.nip) !== acc.nip.trim().toLowerCase() && (
                            <div className="text-[11px] text-slate-400">
                              ID: {normalizeStaffLoginId(acc.nip)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-700">
                          {isGuru ? ROLE_LABELS[acc.role] : acc.email || '—'}
                        </td>
                        {isGuru && (
                          <td className="px-3 py-3 text-xs text-slate-600">
                            {[
                              clsNames.length > 0 ? `Kelas: ${clsNames.join(', ')}` : '',
                              subCodes.length > 0 ? `Mapel: ${subCodes.join(', ')}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </td>
                        )}
                        <td className="px-3 py-3 text-xs text-slate-600">
                          {acc.hasPassword && acc.linkedUserUid ? (
                            <span className="font-medium text-emerald-700">Siap Login</span>
                          ) : acc.hasPassword && !acc.linkedUserUid ? (
                            <div className="flex flex-col items-start gap-0.5">
                              <span
                                className="font-medium text-amber-700"
                                title="Masukkan password pada kartu Tes Login di bawah untuk mengaktifkan login NIP/NIY"
                              >
                                Belum Sinkron
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setVerifyNip(acc.nip);
                                  setVerifyPassword('');
                                  setVerifyResult(null);
                                  setTimeout(() => {
                                    verifyPwdInputRef.current?.scrollIntoView({
                                      behavior: 'smooth',
                                      block: 'center',
                                    });
                                    verifyPwdInputRef.current?.focus();
                                  }, 40);
                                }}
                                className="text-[11px] font-medium text-[#0f3d5e] hover:underline"
                              >
                                Sinkronkan
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col items-start gap-0.5">
                              <span className="text-amber-700 font-medium">Belum diatur</span>
                              <button
                                type="button"
                                onClick={() => openEditStaffModal(acc)}
                                className="text-[11px] font-medium text-[#0f3d5e] hover:underline"
                              >
                                Atur Password
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <span
                            className={
                              acc.status === 'active'
                                ? 'font-medium text-emerald-700'
                                : 'font-medium text-slate-500'
                            }
                          >
                            {acc.status === 'active' ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditStaffModal(acc)}
                            aria-label={`Edit ${acc.displayName}`}
                            title="Edit & Ubah Password"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingStaff(acc)}
                            aria-label={`Hapus ${acc.displayName}`}
                            title="Hapus akun"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 ml-1"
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

        {/* Credential Verification Tester */}
        <form
          onSubmit={(e) => handleVerifySubmit(e, accountType)}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <KeyRound className="w-4 h-4 text-[#0f3d5e] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Tes Login &amp; Sinkronkan Akun {label} (NIP / NIY)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Menguji login langsung ke Firebase Authentication. Jika akun lama berstatus <span className="font-semibold text-amber-700">Belum Sinkron</span> dan password cocok, sistem otomatis mengaktifkannya agar siap login.
              </p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 items-end">
            <label className="block">
              <span className="text-xs font-medium text-slate-600">NIP / NIY</span>
              <input
                required
                value={verifyNip}
                onChange={(e) => setVerifyNip(e.target.value)}
                placeholder="Masukkan NIP / NIY"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Password</span>
              <div className="relative mt-1">
                <input
                  ref={verifyPwdInputRef}
                  required
                  type={showVerifyPwd ? 'text' : 'password'}
                  value={verifyPassword}
                  onChange={(e) => setVerifyPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowVerifyPwd((v) => !v)}
                  aria-label="Tampilkan atau sembunyikan password"
                  className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
                >
                  {showVerifyPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
            <button
              type="submit"
              disabled={verifying}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {verifying ? 'Menguji Login...' : 'Tes & Aktifkan Login'}
            </button>
          </div>
          {verifyResult && (
            <p
              role="status"
              className={`text-xs font-medium ${
                verifyResult.ok ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {verifyResult.message}
            </p>
          )}
        </form>
      </div>
    );
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'school', label: 'Pengaturan Sekolah', icon: Building2 },
    { id: 'logo', label: 'Logo Sekolah', icon: ImagePlus },
    { id: 'admin', label: 'Admin (NIP/NIY)', icon: ShieldCheck },
    { id: 'guru', label: 'Guru (NIP/NIY)', icon: GraduationCap },
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-slate-500">
          Konfigurasi Identitas Sekolah, Logo, dan Kredensial Petugas · Tersinkron via Firebase Firestore
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Pengaturan
        </h1>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit max-w-full">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white text-[#0f3d5e] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PENGATURAN SEKOLAH */}
      {activeTab === 'school' && (
        <form
          onSubmit={handleSaveSchool}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Identitas Sekolah & Aturan Penilaian
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Digunakan pada kop sekolah cetak PDF, laporan Word (.doc), workbook Excel (.xlsx), dan perhitungan nilai akhir.
              </p>
            </div>
            {isAdmin && (
              <button
                type="submit"
                disabled={savingSchool}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSchool ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-600">Nama Sekolah</span>
              <input
                required
                disabled={!isAdmin}
                maxLength={120}
                value={schoolForm.schoolName}
                onChange={(e) => setSchoolForm({ ...schoolForm, schoolName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600">NPSN</span>
              <input
                disabled={!isAdmin}
                maxLength={30}
                value={schoolForm.schoolNpsn}
                onChange={(e) => setSchoolForm({ ...schoolForm, schoolNpsn: e.target.value })}
                placeholder="Contoh: 2010xxxx"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-600">Alamat Sekolah</span>
              <input
                disabled={!isAdmin}
                maxLength={200}
                value={schoolForm.schoolAddress}
                onChange={(e) => setSchoolForm({ ...schoolForm, schoolAddress: e.target.value })}
                placeholder="Jl. Pendidikan No. 1, Kelurahan / Kecamatan"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Kota / Kabupaten</span>
              <input
                disabled={!isAdmin}
                maxLength={80}
                value={schoolForm.schoolCity}
                onChange={(e) => setSchoolForm({ ...schoolForm, schoolCity: e.target.value })}
                placeholder="Contoh: Bandung"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Telepon Sekolah</span>
              <input
                disabled={!isAdmin}
                maxLength={30}
                value={schoolForm.schoolPhone}
                onChange={(e) => setSchoolForm({ ...schoolForm, schoolPhone: e.target.value })}
                placeholder="(022) xxxxxx"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-600">Email Sekolah</span>
              <input
                disabled={!isAdmin}
                type="email"
                maxLength={120}
                value={schoolForm.schoolEmail}
                onChange={(e) => setSchoolForm({ ...schoolForm, schoolEmail: e.target.value })}
                placeholder="admin@sekolah.sch.id"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
          </div>

          <div className="border-t border-slate-200 pt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-600">Nama Kepala Sekolah</span>
              <input
                disabled={!isAdmin}
                maxLength={120}
                value={schoolForm.headmasterName}
                onChange={(e) => setSchoolForm({ ...schoolForm, headmasterName: e.target.value })}
                placeholder="Dr. Nama Kepala Sekolah, M.Pd."
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-600">NIP / NIY Kepala Sekolah</span>
              <input
                disabled={!isAdmin}
                maxLength={40}
                value={schoolForm.headmasterNip}
                onChange={(e) => setSchoolForm({ ...schoolForm, headmasterNip: e.target.value })}
                placeholder="1970xxxxxxxxxxxxxx"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
          </div>

          <div className="border-t border-slate-200 pt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <label className="block lg:col-span-2">
              <span className="text-xs font-medium text-slate-600">Tahun Ajaran</span>
              <input
                required
                disabled={!isAdmin}
                maxLength={20}
                value={schoolForm.academicYear}
                onChange={(e) => setSchoolForm({ ...schoolForm, academicYear: e.target.value })}
                placeholder="2026/2027"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Semester Aktif</span>
              <select
                disabled={!isAdmin}
                value={schoolForm.activeSemester}
                onChange={(e) =>
                  setSchoolForm({
                    ...schoolForm,
                    activeSemester: Number(e.target.value) as SemesterNumber,
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-600"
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
                disabled={!isAdmin}
                min={0}
                max={100}
                value={schoolForm.knowledgeWeight}
                onChange={(e) =>
                  setSchoolForm({ ...schoolForm, knowledgeWeight: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50 disabled:text-slate-600"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Bobot Keterampilan (%)</span>
              <input
                readOnly
                value={100 - Math.max(0, Math.min(100, Math.round(schoolForm.knowledgeWeight)))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono text-slate-600"
              />
            </label>
            <div className="block">
              <span className="text-xs font-medium text-slate-600">Batas Predikat A / B / C</span>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                <input
                  type="number"
                  disabled={!isAdmin}
                  min={0}
                  max={100}
                  aria-label="Batas Predikat A"
                  value={schoolForm.predicateA}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, predicateA: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-200 px-2 py-2 text-xs font-mono text-center disabled:bg-slate-50"
                />
                <input
                  type="number"
                  disabled={!isAdmin}
                  min={0}
                  max={100}
                  aria-label="Batas Predikat B"
                  value={schoolForm.predicateB}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, predicateB: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-200 px-2 py-2 text-xs font-mono text-center disabled:bg-slate-50"
                />
                <input
                  type="number"
                  disabled={!isAdmin}
                  min={0}
                  max={100}
                  aria-label="Batas Predikat C"
                  value={schoolForm.predicateC}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, predicateC: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-200 px-2 py-2 text-xs font-mono text-center disabled:bg-slate-50"
                />
              </div>
            </div>
          </div>

          {!isAdmin && (
            <p className="text-xs text-slate-500">
              Mode baca saja. Hanya Admin Kurikulum yang dapat mengubah pengaturan sekolah.
            </p>
          )}
        </form>
      )}

      {/* TAB 2: LOGO SEKOLAH */}
      {activeTab === 'logo' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Unggah Logo Sekolah</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Format PNG, JPG, atau WebP (maks. 3 MB). Otomatis dikompresi agar cepat dimuat lintas perangkat dan aman tersimpan di Firebase.
              </p>
            </div>

            <div className="flex items-center gap-5">
              <div className="w-28 h-28 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                {displayedLogoUrl ? (
                  <img
                    src={displayedLogoUrl}
                    alt="Pratinjau logo sekolah"
                    className="w-full h-full object-contain p-2"
                  />
                ) : (
                  <Building2 className="w-10 h-10 text-slate-300" />
                )}
              </div>
              <div className="space-y-2 min-w-0">
                <p className="text-xs font-medium text-slate-800 truncate">
                  {pendingLogoName || schoolLogo?.fileName || 'Belum ada logo diunggah'}
                </p>
                {pendingLogoUrl && (
                  <p className="text-xs text-amber-700">
                    Perubahan belum disimpan. Klik &ldquo;Simpan Logo&rdquo;.
                  </p>
                )}
                {isAdmin && (
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={processingLogo}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {processingLogo ? 'Memproses...' : 'Pilih File Logo'}
                    </button>
                    {schoolLogo?.logoDataUrl && !pendingLogoUrl && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteLogo(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Hapus
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {isAdmin && pendingLogoUrl && (
              <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={savingLogo}
                  onClick={handleConfirmSaveLogo}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingLogo ? 'Menyimpan...' : 'Simpan Logo'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingLogoUrl(null);
                    setPendingLogoName('');
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
              </div>
            )}
          </div>

          {/* Live Kop Sekolah Preview */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Pratinjau Kop Surat & Laporan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tampilan ini otomatis diterapkan pada Sidebar, Cetak / PDF, dan dokumen Word (.doc).
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-6">
              <div className="border-b-2 border-[#0f3d5e] pb-4 flex items-center gap-4">
                <div className="w-16 h-16 flex items-center justify-center shrink-0">
                  {displayedLogoUrl ? (
                    <img
                      src={displayedLogoUrl}
                      alt="Logo kop sekolah"
                      className="w-16 h-16 object-contain"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400">
                      LOGO
                    </div>
                  )}
                </div>
                <div className="flex-1 text-center pr-0 sm:pr-12">
                  <p className="text-lg font-bold text-[#0f3d5e] uppercase tracking-wide">
                    {schoolForm.schoolName || 'NAMA SEKOLAH'}
                  </p>
                  {schoolForm.schoolNpsn && (
                    <p className="text-xs text-slate-600">NPSN: {schoolForm.schoolNpsn}</p>
                  )}
                  <p className="text-xs text-slate-600 mt-0.5">
                    {[schoolForm.schoolAddress, schoolForm.schoolCity].filter(Boolean).join(', ') ||
                      'Alamat sekolah belum diisi'}
                  </p>
                  {(schoolForm.schoolPhone || schoolForm.schoolEmail) && (
                    <p className="text-[11px] text-slate-500">
                      {[
                        schoolForm.schoolPhone ? `Telp. ${schoolForm.schoolPhone}` : '',
                        schoolForm.schoolEmail ? `Email: ${schoolForm.schoolEmail}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
              <p className="text-center text-xs font-semibold text-slate-700 mt-3 uppercase">
                Rekapitulasi Nilai Semester I – VI · Tahun Ajaran {schoolForm.academicYear}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ADMIN (NIP/NIY & PASSWORD) */}
      {activeTab === 'admin' && renderStaffTab('admin')}

      {/* TAB 4: GURU (NIP/NIY & PASSWORD) */}
      {activeTab === 'guru' && renderStaffTab('guru')}

      {/* Add / Edit Staff Account Modal */}
      {staffModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitStaffModal}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-5 shadow-lg max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {staffModal.id ? 'Edit Akun' : 'Tambah Akun'}{' '}
                  {staffModal.accountType === 'admin' ? 'Admin' : 'Guru'} (NIP / NIY)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Password disimpan aman dalam bentuk hash PBKDF2-SHA256 dengan salt acak.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStaffModal(null)}
                aria-label="Tutup dialog"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {staffModal.id && !staffModal.linkedUserUid && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                Akun ini belum terhubung ke halaman login NIP/NIY. Masukkan ulang password di bawah lalu klik <span className="font-semibold">Simpan</span> agar akun ini langsung bisa login.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-600">Nama Lengkap</span>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={staffModal.displayName}
                  onChange={(e) => setStaffModal({ ...staffModal, displayName: e.target.value })}
                  placeholder={
                    staffModal.accountType === 'admin'
                      ? 'Contoh: Drs. Ahmad Riadi'
                      : 'Contoh: Siti Rahmawati, M.Pd.'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">NIP / NIY</span>
                <input
                  required
                  minLength={3}
                  maxLength={40}
                  value={staffModal.nip}
                  onChange={(e) =>
                    setStaffModal({
                      ...staffModal,
                      nip: e.target.value.replace(/[^a-zA-Z0-9._\- ]/g, ''),
                    })
                  }
                  placeholder="198501012010011001"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Status</span>
                <select
                  value={staffModal.status}
                  onChange={(e) =>
                    setStaffModal({ ...staffModal, status: e.target.value as StaffStatus })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="active">Aktif</option>
                  <option value="inactive">Nonaktif</option>
                </select>
              </label>

              {staffModal.accountType === 'guru' && (
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Peran Guru</span>
                  <select
                    value={staffModal.role}
                    onChange={(e) =>
                      setStaffModal({ ...staffModal, role: e.target.value as StaffRole })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="guru_mapel">Guru Mapel</option>
                    <option value="wali_kelas">Wali Kelas</option>
                  </select>
                </label>
              )}

              <label className={`block ${staffModal.accountType === 'admin' ? 'sm:col-span-2' : ''}`}>
                <span className="text-xs font-medium text-slate-600">Email Google (Opsional)</span>
                <input
                  type="email"
                  maxLength={160}
                  value={staffModal.email}
                  onChange={(e) => setStaffModal({ ...staffModal, email: e.target.value })}
                  placeholder="nama@gmail.com"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>

              {allUsers.length > 0 && (
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-slate-600">
                    Tautkan ke Akun Google Terdaftar (Opsional)
                  </span>
                  <select
                    value={staffModal.linkedUserUid}
                    onChange={(e) =>
                      setStaffModal({ ...staffModal, linkedUserUid: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Tidak ditautkan</option>
                    {allUsers.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({ROLE_LABELS[u.role]})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {staffModal.id && staffModal.password.length > 0 && (
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-slate-600">
                    Password Lama (opsional — isi jika ingin mengganti password login yang sudah ada)
                  </span>
                  <input
                    type={showModalPwd ? 'text' : 'password'}
                    value={staffModal.currentPassword}
                    onChange={(e) =>
                      setStaffModal({ ...staffModal, currentPassword: e.target.value })
                    }
                    placeholder="Masukkan password login yang berlaku saat ini"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
              )}

              <label className="block">
                <span className="text-xs font-medium text-slate-600">
                  {staffModal.id ? 'Password Baru (Kosongkan jika tetap)' : 'Password (min. 6 karakter)'}
                </span>
                <div className="relative mt-1">
                  <input
                    required={!staffModal.id}
                    minLength={staffModal.id ? undefined : 6}
                    type={showModalPwd ? 'text' : 'password'}
                    value={staffModal.password}
                    onChange={(e) => setStaffModal({ ...staffModal, password: e.target.value })}
                    placeholder="••••••"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-9 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowModalPwd((v) => !v)}
                    aria-label="Tampilkan atau sembunyikan password"
                    className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
                  >
                    {showModalPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Konfirmasi Password</span>
                <input
                  required={!staffModal.id || staffModal.password.length > 0}
                  type={showModalPwd ? 'text' : 'password'}
                  value={staffModal.confirmPassword}
                  onChange={(e) =>
                    setStaffModal({ ...staffModal, confirmPassword: e.target.value })
                  }
                  placeholder="Ulangi password"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
            </div>

            {staffModal.accountType === 'guru' && (
              <>
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-2">
                    Penugasan Kelas (maks. 12)
                  </p>
                  {classes.length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada kelas tersedia.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {classes.map((c) => {
                        const active = staffModal.assignedClassIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setStaffModal({
                                ...staffModal,
                                assignedClassIds: toggleListItem(staffModal.assignedClassIds, c.id, 12),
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

                {staffModal.role === 'guru_mapel' && (
                  <div>
                    <p className="text-xs font-medium text-slate-600 mb-2">
                      Penugasan Mata Pelajaran (maks. 15)
                    </p>
                    {subjects.length === 0 ? (
                      <p className="text-xs text-slate-500">Belum ada mapel tersedia.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {subjects.map((s) => {
                          const active = staffModal.assignedSubjectIds.includes(s.id);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() =>
                                setStaffModal({
                                  ...staffModal,
                                  assignedSubjectIds: toggleListItem(
                                    staffModal.assignedSubjectIds,
                                    s.id,
                                    15,
                                  ),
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
              </>
            )}

            {staffFormError && (
              <p className="text-xs font-medium text-red-700" role="alert">
                {staffFormError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStaffModal(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingStaff}
                className="rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c314c] disabled:opacity-60"
              >
                {savingStaff ? 'Menyimpan...' : staffModal.id ? 'Simpan Perubahan' : 'Simpan Akun'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={confirmDeleteLogo}
        title="Hapus Logo Sekolah?"
        description="Logo sekolah akan dihapus dari header aplikasi, tampilan cetak PDF, dan laporan Word."
        confirmLabel="Hapus Logo"
        tone="danger"
        onConfirm={async () => {
          setConfirmDeleteLogo(false);
          await onDeleteLogo();
        }}
        onCancel={() => setConfirmDeleteLogo(false)}
      />

      <ConfirmModal
        open={Boolean(deletingStaff)}
        title={`Hapus Akun ${deletingStaff?.accountType === 'admin' ? 'Admin' : 'Guru'}?`}
        description={`Akun ${deletingStaff?.displayName ?? ''} (NIP/NIY ${deletingStaff?.nip ?? ''}) beserta kredensial passwordnya akan dihapus permanen.`}
        confirmLabel="Hapus Akun"
        tone="danger"
        onConfirm={async () => {
          const target = deletingStaff;
          setDeletingStaff(null);
          if (target) await onDeleteStaffAccount(target.id);
        }}
        onCancel={() => setDeletingStaff(null)}
      />

      <ConfirmModal
        open={confirmPullStaff}
        title="Tarik Daftar Admin & Guru dari Google Sheets?"
        description="Membaca tab Data_Admin dan Data_Guru melalui Google Apps Script. Password akun yang sudah aktif tidak akan ditimpa; akun baru dari Sheet akan berstatus 'Belum diatur' sampai Anda menambahkan password login."
        confirmLabel="Tarik Sekarang"
        loading={syncingStaffSheets}
        onConfirm={async () => {
          if (!onPullStaffFromSheets) return;
          setSyncingStaffSheets(true);
          try {
            await onPullStaffFromSheets();
          } finally {
            setSyncingStaffSheets(false);
            setConfirmPullStaff(false);
          }
        }}
        onCancel={() => {
          if (!syncingStaffSheets) setConfirmPullStaff(false);
        }}
      />
    </div>
  );
}
