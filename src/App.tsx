import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BookOpenCheck,
  Database,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  auth,
  isUserSessionVerified,
  logoutUser,
  parseAuthErrorMessage,
  parseFirestoreErrorMessage,
  provisionStaffAuthAccount,
  registerWithEmail,
  resendVerificationEmail,
  resetUserPassword,
  signInWithEmail,
  signInWithGoogle,
  testConnection,
} from './firebase';
import {
  addSyncLog,
  deleteClassRoom,
  deleteGradeRecord,
  deleteSchoolLogo,
  deleteStaffAccountAdmin,
  deleteStudent,
  deleteSubject,
  ensureUserProfile,
  fetchAppSettings,
  fetchSchoolLogo,
  listAllUsersAdmin,
  listClasses,
  listGrades,
  listStaffAccountsAdmin,
  listStudents,
  listSubjects,
  listSyncLogs,
  saveAppSettings,
  saveClassRoom,
  saveGradesBatch,
  saveSchoolLogo,
  saveStaffAccountAdmin,
  saveStudent,
  saveSubject,
  seedStarterDataset,
  syncStaffAuthProfileAdmin,
  updateMyContactInfo,
  updateUserRoleAdmin,
  verifyStaffCredentialAdmin,
  type GradeDraftInput,
} from './services/firestoreService';
import { isSafeLogoDataUrl } from './services/staffCrypto';
import {
  DEFAULT_APP_SETTINGS,
  ROLE_LABELS,
  type AppSettings,
  type ClassRoom,
  type Gender,
  type GradeRecord,
  type SchoolLogo,
  type SemesterNumber,
  type StaffAccount,
  type StaffAccountType,
  type StaffRole,
  type StaffStatus,
  type Student,
  type StudentStatus,
  type Subject,
  type SubjectGroup,
  type SyncLog,
  type UserPrivateContact,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from './types';
import { SignInView } from './components/SignInView';
import { OverviewView } from './components/OverviewView';
import { GradesMatrixView } from './components/GradesMatrixView';
import { RecapReportView } from './components/RecapReportView';
import { MasterDataView } from './components/MasterDataView';
import { UsersRolesView } from './components/UsersRolesView';
import { SheetsIntegrationView } from './components/SheetsIntegrationView';
import { SettingsView } from './components/SettingsView';

type AppTab = 'overview' | 'grades' | 'recap' | 'master' | 'users' | 'sheets' | 'settings';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'master', label: 'Data Master', icon: Database },
  { id: 'grades', label: 'Input Nilai', icon: BookOpenCheck },
  { id: 'recap', label: 'Rekap I–VI', icon: FileText },
  { id: 'users', label: 'Peran & Akses', icon: ShieldCheck },
  { id: 'sheets', label: 'Sheets & Script', icon: FileSpreadsheet },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [contact, setContact] = useState<UserPrivateContact | null>(null);
  const [settings, setSettings] = useState<AppSettings>({
    ...DEFAULT_APP_SETTINGS,
    updatedBy: '',
  });
  const [schoolLogo, setSchoolLogo] = useState<SchoolLogo | null>(null);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  const [activeTab, setActiveTab] = useState<AppTab>('overview');
  const [focusedSemester, setFocusedSemester] = useState<SemesterNumber>(1);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const loadWorkspaceData = useCallback(async (currentUser: User) => {
    setLoadingData(true);
    try {
      const { profile: userProfile, contact: userContact } = await ensureUserProfile(currentUser);
      setProfile(userProfile);
      setContact(userContact);

      const isAdmin = userProfile.role === 'admin';
      const isStaff =
        isAdmin ||
        (userProfile.status === 'active' &&
          (userProfile.role === 'wali_kelas' || userProfile.role === 'guru_mapel'));

      const [cfg, logoDoc, clsList, subList, stuList, grdList] = await Promise.all([
        fetchAppSettings(userProfile.uid, isAdmin),
        fetchSchoolLogo().catch(() => null),
        listClasses(isStaff),
        listSubjects(isStaff),
        listStudents(isStaff, userProfile.uid),
        listGrades(isStaff, userProfile.uid),
      ]);

      setSettings(cfg);
      setSchoolLogo(logoDoc);
      setFocusedSemester(cfg.activeSemester);
      setClasses(clsList);
      setSubjects(subList);
      setStudents(stuList);
      setGrades(grdList);

      if (isStaff) {
        const logs = await listSyncLogs();
        setSyncLogs(logs);
      } else {
        setSyncLogs([]);
      }

      if (isAdmin) {
        const [users, staff] = await Promise.all([
          listAllUsersAdmin(),
          listStaffAccountsAdmin(),
        ]);
        setAllUsers(users);
        setStaffAccounts(staff);
      } else {
        setAllUsers([]);
        setStaffAccounts([]);
      }
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        if (isUserSessionVerified(fbUser)) {
          loadWorkspaceData(fbUser);
        } else {
          setProfile(null);
          setContact(null);
        }
      } else {
        setProfile(null);
        setContact(null);
        setSchoolLogo(null);
        setStaffAccounts([]);
        setClasses([]);
        setSubjects([]);
        setStudents([]);
        setGrades([]);
        setSyncLogs([]);
        setAllUsers([]);
        setVerificationNotice(null);
      }
    });
    return unsub;
  }, [loadWorkspaceData]);

  const gradeMap = useMemo(() => {
    const map = new Map<string, GradeRecord>();
    for (const g of grades) map.set(g.id, g);
    return map;
  }, [grades]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthNotice({ type: 'error', text: parseAuthErrorMessage(err) });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setAuthNotice({ type: 'error', text: parseAuthErrorMessage(err) });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleEmailRegister = async (displayName: string, identifier: string, password: string) => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const { isNis } = await registerWithEmail(displayName, identifier, password);
      if (!isNis) {
        setVerificationNotice({
          type: 'success',
          text: 'Akun berhasil dibuat. Tautan verifikasi telah dikirim ke email Anda.',
        });
      }
    } catch (err) {
      setAuthNotice({ type: 'error', text: parseAuthErrorMessage(err) });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleResetPassword = async (email: string) => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await resetUserPassword(email);
      setAuthNotice({
        type: 'success',
        text: 'Tautan reset password telah dikirim jika email terdaftar. Periksa kotak masuk atau folder spam.',
      });
    } catch (err) {
      setAuthNotice({ type: 'error', text: parseAuthErrorMessage(err) });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setIsSigningIn(true);
    setVerificationNotice(null);
    try {
      await resendVerificationEmail(auth.currentUser);
      setVerificationNotice({
        type: 'success',
        text: 'Email verifikasi baru telah dikirim. Periksa kotak masuk atau folder spam Anda.',
      });
    } catch (err) {
      setVerificationNotice({ type: 'error', text: parseAuthErrorMessage(err) });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    setIsSigningIn(true);
    setVerificationNotice(null);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const refreshed = auth.currentUser;
      if (refreshed.emailVerified) {
        setUser(refreshed);
        await loadWorkspaceData(refreshed);
      } else {
        setVerificationNotice({
          type: 'error',
          text: 'Email Anda belum terverifikasi. Klik tautan verifikasi di email Anda lalu coba lagi.',
        });
      }
    } catch (err) {
      setVerificationNotice({ type: 'error', text: parseAuthErrorMessage(err) });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logoutUser();
    setActiveTab('overview');
  };

  const handleRefresh = async () => {
    if (!user) return;
    await loadWorkspaceData(user);
    showToast('success', 'Data terbaru berhasil dimuat dari Firebase.');
  };

  const handleSeedStarterData = async () => {
    if (!profile) return;
    setSeeding(true);
    try {
      await seedStarterDataset({ uid: profile.uid, displayName: profile.displayName }, settings);
      if (user) await loadWorkspaceData(user);
      showToast('success', 'Dataset contoh Semester I–VI berhasil dimuat ke Firestore.');
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveGradesBatch = async (entries: GradeDraftInput[]) => {
    if (!profile) return;
    try {
      await saveGradesBatch(
        entries,
        gradeMap,
        { uid: profile.uid, displayName: profile.displayName, role: profile.role },
        settings,
      );
      const isStaff = profile.role !== 'siswa' && (profile.role === 'admin' || profile.status === 'active');
      const fresh = await listGrades(isStaff, profile.uid);
      setGrades(fresh);
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
      throw err;
    }
  };

  const handleDeleteGrade = async (gradeId: string, label: string) => {
    if (!profile) return;
    try {
      await deleteGradeRecord(gradeId);
      const isStaff = profile.role !== 'siswa' && (profile.role === 'admin' || profile.status === 'active');
      const fresh = await listGrades(isStaff, profile.uid);
      setGrades(fresh);
      showToast('success', `Nilai ${label} berhasil dihapus.`);
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
      throw err;
    }
  };

  const handleSaveClass = async (data: {
    id?: string;
    name: string;
    level: string;
    academicYear: string;
    homeroomTeacherUid: string;
    homeroomTeacherName: string;
    studentCount: number;
    active: boolean;
  }): Promise<string | undefined> => {
    if (!profile) return undefined;
    try {
      const classId = await saveClassRoom(profile.uid, data);
      setClasses(await listClasses(true));
      showToast('success', `Kelas ${data.name} berhasil disimpan.`);
      return classId;
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
      return undefined;
    }
  };

  const handleDeleteClass = async (classId: string) => {
    try {
      await deleteClassRoom(classId);
      setClasses(await listClasses(true));
      showToast('success', 'Kelas berhasil dihapus.');
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
    }
  };

  const handleSaveSubject = async (data: {
    id?: string;
    code: string;
    name: string;
    group: SubjectGroup;
    kkm: number;
    order: number;
    active: boolean;
  }): Promise<string | undefined> => {
    if (!profile) return undefined;
    try {
      const subjectId = await saveSubject(profile.uid, data);
      const isStaff =
        profile.role === 'admin' ||
        (profile.status === 'active' &&
          (profile.role === 'wali_kelas' || profile.role === 'guru_mapel'));
      setSubjects(await listSubjects(isStaff));
      showToast('success', `Mata pelajaran ${data.name} berhasil disimpan.`);
      return subjectId;
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
      return undefined;
    }
  };

  const handleDeleteSubject = async (subjectId: string) => {
    try {
      await deleteSubject(subjectId);
      setSubjects(await listSubjects(true));
      showToast('success', 'Mata pelajaran berhasil dihapus.');
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
    }
  };

  const handleSaveStudent = async (data: {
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
  }): Promise<string | undefined> => {
    if (!profile) return undefined;
    try {
      const studentId = await saveStudent(profile.uid, profile.role, data);
      const isStaff =
        profile.role === 'admin' ||
        (profile.status === 'active' &&
          (profile.role === 'wali_kelas' || profile.role === 'guru_mapel'));
      setStudents(await listStudents(isStaff, profile.uid));
      showToast('success', `Data siswa ${data.fullName} berhasil disimpan.`);
      return studentId;
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
      return undefined;
    }
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (!profile) return;
    try {
      await deleteStudent(studentId);
      setStudents(await listStudents(true, profile.uid));
      showToast('success', 'Data siswa berhasil dihapus.');
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
    }
  };

  const handleUpdateMyContact = async (payload: {
    displayName: string;
    phone: string;
    nip: string;
    studentNisn: string;
    email: string;
  }) => {
    if (!profile || !user) return;
    try {
      await updateMyContactInfo(profile.uid, payload);
      const { profile: freshP, contact: freshC } = await ensureUserProfile(user);
      setProfile(freshP);
      setContact(freshC);
      if (freshP.role === 'admin') setAllUsers(await listAllUsersAdmin());
      showToast('success', 'Profil dan kontak pribadi berhasil diperbarui.');
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
    }
  };

  const handleUpdateUserRole = async (
    targetUid: string,
    update: {
      displayName: string;
      role: UserRole;
      status: UserStatus;
      assignedClassIds: string[];
      assignedSubjectIds: string[];
      studentNisn: string;
    },
  ) => {
    try {
      await updateUserRoleAdmin(targetUid, update);
      setAllUsers(await listAllUsersAdmin());
      if (profile && targetUid === profile.uid && user) {
        await loadWorkspaceData(user);
      }
      showToast('success', `Hak akses untuk ${update.displayName} berhasil diperbarui.`);
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
    }
  };

  const handleSaveSettings = async (next: Omit<AppSettings, 'updatedBy' | 'updatedAt'>) => {
    if (!profile) return;
    try {
      await saveAppSettings(profile.uid, next);
      setSettings(await fetchAppSettings(profile.uid, profile.role === 'admin'));
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
      throw err;
    }
  };

  const handleSaveLogo = async (logoDataUrl: string, fileName: string) => {
    if (!profile) return;
    try {
      const saved = await saveSchoolLogo(profile.uid, logoDataUrl, fileName);
      setSchoolLogo(saved);
      showToast('success', 'Logo sekolah berhasil disimpan.');
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
      throw err;
    }
  };

  const handleDeleteLogo = async () => {
    try {
      await deleteSchoolLogo();
      setSchoolLogo(null);
      showToast('success', 'Logo sekolah berhasil dihapus.');
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
    }
  };

  const handleSaveStaffAccount = async (input: {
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
    existingHasPassword?: boolean;
    existingPasswordUpdatedAt?: string;
  }): Promise<string | undefined> => {
    if (!profile) return undefined;
    try {
      let finalLinkedUid = input.linkedUserUid;
      let provisionEmail = input.email;
      let provisionWarning: string | undefined;

      if (input.password && input.password.length >= 6) {
        const provisioned = await provisionStaffAuthAccount(
          input.nip,
          input.password,
          input.displayName,
        );
        if (provisioned.uid) {
          finalLinkedUid = provisioned.uid;
          if (!provisionEmail.trim()) {
            provisionEmail = provisioned.email;
          }
        } else if (provisioned.warning) {
          provisionWarning = provisioned.warning;
        }
      }

      const savedId = await saveStaffAccountAdmin(profile.uid, {
        ...input,
        linkedUserUid: finalLinkedUid,
      });

      if (finalLinkedUid) {
        await syncStaffAuthProfileAdmin(profile.uid, finalLinkedUid, {
          accountType: input.accountType,
          role: input.role,
          displayName: input.displayName,
          nip: input.nip,
          email: provisionEmail,
          assignedClassIds: input.assignedClassIds,
          assignedSubjectIds: input.assignedSubjectIds,
          status: input.status,
        });
      }

      const [freshStaff, freshUsers] = await Promise.all([
        listStaffAccountsAdmin(),
        listAllUsersAdmin(),
      ]);
      setStaffAccounts(freshStaff);
      setAllUsers(freshUsers);

      if (provisionWarning) {
        showToast('error', `Data tersimpan, namun login belum aktif: ${provisionWarning}`);
      } else if (finalLinkedUid) {
        showToast(
          'success',
          `Akun ${input.accountType === 'admin' ? 'Admin' : 'Guru'} ${input.displayName} siap digunakan untuk login dengan NIP/NIY & password.`,
        );
      } else {
        showToast(
          'success',
          `Akun ${input.accountType === 'admin' ? 'Admin' : 'Guru'} ${input.displayName} berhasil diperbarui.`,
        );
      }
      return savedId;
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
      return undefined;
    }
  };

  const handleDeleteStaffAccount = async (accountId: string) => {
    try {
      await deleteStaffAccountAdmin(accountId);
      setStaffAccounts(await listStaffAccountsAdmin());
      showToast('success', 'Akun petugas berhasil dihapus.');
    } catch (err) {
      showToast('error', parseFirestoreErrorMessage(err));
    }
  };

  const handleVerifyStaffCredential = async (
    accountType: StaffAccountType,
    nip: string,
    password: string,
  ): Promise<{ matched: StaffAccount | null; reason?: string }> => {
    try {
      return await verifyStaffCredentialAdmin(staffAccounts, accountType, nip, password);
    } catch (err) {
      return { matched: null, reason: parseFirestoreErrorMessage(err) };
    }
  };

  const handleAddSyncLog = async (entry: {
    direction: 'push_to_sheet' | 'pull_from_sheet' | 'export_csv' | 'import_csv';
    semesterLabel: string;
    recordCount: number;
    status: 'success' | 'warning' | 'error';
    summary: string;
  }) => {
    if (!profile || profile.role === 'siswa') return;
    try {
      await addSyncLog({ uid: profile.uid, displayName: profile.displayName }, entry);
      setSyncLogs(await listSyncLogs());
    } catch {
      // Non-fatal log failure
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-600">Memeriksa sesi Firebase...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInView
        onGoogleSignIn={handleGoogleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onResetPassword={handleResetPassword}
        isBusy={isSigningIn}
        notice={authNotice}
        onClearNotice={() => setAuthNotice(null)}
      />
    );
  }

  if (!isUserSessionVerified(user)) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 space-y-5 shadow-sm">
            <div>
              <p className="text-xs font-medium text-[#0f3d5e]">RekapNilai I–VI</p>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900">
                Verifikasi Email Anda
              </h1>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Untuk menjaga keamanan data sekolah, kami memerlukan verifikasi email sebelum Anda
                dapat mengakses ruang kerja. Kami telah mengirim tautan verifikasi ke{' '}
                <span className="font-semibold text-slate-900">{user.email}</span>.
              </p>
            </div>

            {verificationNotice && (
              <div
                role={verificationNotice.type === 'error' ? 'alert' : 'status'}
                className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                  verificationNotice.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {verificationNotice.text}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleCheckVerification}
                disabled={isSigningIn}
                className="w-full rounded-lg bg-[#0f3d5e] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0c314c] transition-colors disabled:opacity-60"
              >
                {isSigningIn ? 'Memeriksa...' : 'Saya Sudah Verifikasi, Lanjutkan'}
              </button>
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={isSigningIn}
                className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-60"
              >
                Kirim Ulang Email Verifikasi
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={isSigningIn}
                className="w-full rounded-lg px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
              >
                Keluar &amp; Gunakan Akun Lain
              </button>
            </div>
          </div>
        </div>
        <footer className="border-t border-slate-200 bg-white px-4 sm:px-8 py-3.5 text-center text-xs text-slate-500">
          @SIstim Aplikasi Rekap Nilai@Riadi, S.Pd,. CH,CT, CP
        </footer>
      </div>
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white no-print">
        <div className="h-16 px-5 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0f3d5e] whitespace-nowrap min-w-0"
          >
            {schoolLogo?.logoDataUrl && isSafeLogoDataUrl(schoolLogo.logoDataUrl) && (
              <img
                src={schoolLogo.logoDataUrl}
                alt="Logo sekolah"
                className="w-8 h-8 object-contain shrink-0"
              />
            )}
            <span className="truncate">RekapNilai I–VI</span>
          </button>
        </div>
        <nav className="flex-1 p-4 space-y-1">
          {NAV_ITEMS.filter((item) =>
            profile?.role === 'siswa' ? item.id !== 'master' && item.id !== 'settings' : true,
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 text-[#0f3d5e]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
        {profile && (
          <div className="border-t border-slate-200 p-4 space-y-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {profile.displayName}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {ROLE_LABELS[profile.role]}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar Akun
            </button>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white flex flex-col border-r border-slate-200 shadow-xl">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2 min-w-0">
                {schoolLogo?.logoDataUrl && isSafeLogoDataUrl(schoolLogo.logoDataUrl) && (
                  <img
                    src={schoolLogo.logoDataUrl}
                    alt="Logo sekolah"
                    className="w-7 h-7 object-contain shrink-0"
                  />
                )}
                <span className="text-lg font-bold tracking-tight text-[#0f3d5e] truncate">
                  RekapNilai I–VI
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {NAV_ITEMS.filter((item) =>
                profile?.role === 'siswa' ? item.id !== 'master' && item.id !== 'settings' : true,
              ).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-slate-100 text-[#0f3d5e]'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-4">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar Akun
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate whitespace-nowrap">
              <span className="hidden sm:inline">{settings.schoolName}</span>
              <span className="hidden sm:inline mx-2 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{activeNav?.label}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              Segarkan Data
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {profile?.status === 'pending' && profile.role === 'siswa' && (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900 no-print">
              Akun Anda saat ini terdaftar sebagai <span className="font-semibold">Siswa (Menunggu Verifikasi)</span>.
              Hubungi Admin Kurikulum untuk mengaktifkan peran Wali Kelas / Guru Mapel atau menautkan data siswa Anda.
            </div>
          )}

          {loadingData && !profile ? (
            <div className="space-y-4">
              <div className="h-8 w-64 rounded bg-slate-200 animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-28 rounded-xl bg-white border border-slate-200 animate-pulse" />
                ))}
              </div>
              <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
            </div>
          ) : profile && contact ? (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  role={profile.role}
                  settings={settings}
                  classes={classes}
                  subjects={subjects}
                  students={students}
                  grades={grades}
                  seeding={seeding}
                  onSeedData={handleSeedStarterData}
                  onNavigate={(tab, sem) => {
                    if (sem) setFocusedSemester(sem);
                    setActiveTab(tab);
                  }}
                />
              )}

              {activeTab === 'grades' && (
                <GradesMatrixView
                  profile={profile}
                  settings={settings}
                  schoolLogoUrl={schoolLogo?.logoDataUrl ?? null}
                  classes={classes}
                  subjects={subjects}
                  students={students}
                  grades={grades}
                  initialSemester={focusedSemester}
                  onSaveBatch={handleSaveGradesBatch}
                  onDeleteGrade={handleDeleteGrade}
                  onSaveSubject={handleSaveSubject}
                  onLogExport={(label, count) =>
                    handleAddSyncLog({
                      direction: 'export_csv',
                      semesterLabel: label,
                      recordCount: count,
                      status: 'success',
                      summary: `Unduh CSV rekap nilai ${label}.`,
                    })
                  }
                  onNotify={showToast}
                />
              )}

              {activeTab === 'recap' && (
                <RecapReportView
                  profile={profile}
                  settings={settings}
                  schoolLogoUrl={schoolLogo?.logoDataUrl ?? null}
                  classes={classes}
                  subjects={subjects}
                  students={students}
                  grades={grades}
                  onSaveSubject={handleSaveSubject}
                  onLogExport={(label, count, summary) =>
                    handleAddSyncLog({
                      direction: 'export_csv',
                      semesterLabel: label,
                      recordCount: count,
                      status: 'success',
                      summary,
                    })
                  }
                  onNotify={showToast}
                />
              )}

              {activeTab === 'master' && profile.role !== 'siswa' && (
                <MasterDataView
                  profile={profile}
                  classes={classes}
                  subjects={subjects}
                  students={students}
                  onSaveClass={handleSaveClass}
                  onDeleteClass={handleDeleteClass}
                  onSaveSubject={handleSaveSubject}
                  onDeleteSubject={handleDeleteSubject}
                  onSaveStudent={handleSaveStudent}
                  onDeleteStudent={handleDeleteStudent}
                />
              )}

              {activeTab === 'users' && (
                <UsersRolesView
                  profile={profile}
                  contact={contact}
                  allUsers={allUsers}
                  classes={classes}
                  subjects={subjects}
                  onUpdateMyContact={handleUpdateMyContact}
                  onUpdateUserRole={handleUpdateUserRole}
                />
              )}

              {activeTab === 'sheets' && (
                <SheetsIntegrationView
                  profile={profile}
                  settings={settings}
                  classes={classes}
                  subjects={subjects}
                  students={students}
                  grades={grades}
                  syncLogs={syncLogs}
                  onSaveSettings={handleSaveSettings}
                  onImportGrades={handleSaveGradesBatch}
                  onAddSyncLog={handleAddSyncLog}
                  onNotify={showToast}
                />
              )}

              {activeTab === 'settings' && profile.role !== 'siswa' && (
                <SettingsView
                  profile={profile}
                  settings={settings}
                  schoolLogo={schoolLogo}
                  staffAccounts={staffAccounts}
                  allUsers={allUsers}
                  classes={classes}
                  subjects={subjects}
                  onSaveSettings={handleSaveSettings}
                  onSaveLogo={handleSaveLogo}
                  onDeleteLogo={handleDeleteLogo}
                  onSaveStaffAccount={handleSaveStaffAccount}
                  onDeleteStaffAccount={handleDeleteStaffAccount}
                  onVerifyStaffCredential={handleVerifyStaffCredential}
                  onNotify={showToast}
                />
              )}
            </>
          ) : null}
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 sm:px-8 py-3.5 text-center text-xs text-slate-500 no-print">
          @SIstim Aplikasi Rekap Nilai@Riadi, S.Pd,. CH,CT, CP
        </footer>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border px-4 py-3 text-sm shadow-lg no-print ${
            toast.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
