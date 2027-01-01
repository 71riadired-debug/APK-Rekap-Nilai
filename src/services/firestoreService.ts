import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  extractNisFromEmail,
  handleFirestoreError,
  normalizeStaffLoginId,
  OperationType,
} from '../firebase';
import {
  buildGradeId,
  clampScore,
  computeFinalScore,
  computePredicate,
  DEFAULT_APP_SETTINGS,
  isBootstrappedAdminEmail,
  sanitizeId,
  SCHEMA_LIMITS,
  type AppSettings,
  type ClassRoom,
  type GradeRecord,
  type GradeStatus,
  type PublicBranding,
  type SchoolLogo,
  type SemesterNumber,
  type StaffAccount,
  type StaffAccountType,
  type StaffCredential,
  type StaffRole,
  type StaffStatus,
  type Student,
  type StudentStatus,
  type Subject,
  type SubjectGroup,
  type SyncDirection,
  type SyncLog,
  type SyncStatus,
  type UserPrivateContact,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../types';
import { hashStaffPassword, isSafeLogoDataUrl, verifyStaffPassword } from './staffCrypto';

const trunc = (v: string | undefined | null, max: number): string =>
  (v ?? '').trim().slice(0, max);

// ------------------------------------------------------------------
// User Profile & PII Split Management
// ------------------------------------------------------------------
export async function ensureUserProfile(user: User): Promise<{
  profile: UserProfile;
  contact: UserPrivateContact;
}> {
  const uid = sanitizeId(user.uid, 'usr');
  const userPath = `users/${uid}`;
  const contactPath = `users/${uid}/private/contact`;

  let profile: UserProfile | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      profile = snap.data() as UserProfile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const isAdminEmail = isBootstrappedAdminEmail(user.email) && Boolean(user.emailVerified);

  const nisFromEmail = extractNisFromEmail(user.email);

  if (!profile) {
    const newProfile: Record<string, unknown> = {
      uid,
      displayName: trunc(
        user.displayName || nisFromEmail || user.email?.split('@')[0] || 'Pengguna Baru',
        SCHEMA_LIMITS.displayName,
      ),
      role: isAdminEmail ? 'admin' : 'siswa',
      assignedClassIds: [],
      assignedSubjectIds: [],
      studentNisn: trunc(nisFromEmail, SCHEMA_LIMITS.studentNisn),
      status: isAdminEmail ? 'active' : 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', uid), newProfile);
      const fresh = await getDoc(doc(db, 'users', uid));
      profile = fresh.data() as UserProfile;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  }

  let contact: UserPrivateContact | null = null;
  try {
    const cSnap = await getDoc(doc(db, 'users', uid, 'private', 'contact'));
    if (cSnap.exists()) {
      contact = cSnap.data() as UserPrivateContact;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, contactPath);
  }

  if (!contact) {
    const newContact: Record<string, unknown> = {
      uid,
      email: trunc(user.email || '', SCHEMA_LIMITS.email),
      phone: '',
      nip: trunc(nisFromEmail, SCHEMA_LIMITS.nip),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', uid, 'private', 'contact'), newContact);
      const freshC = await getDoc(doc(db, 'users', uid, 'private', 'contact'));
      contact = freshC.data() as UserPrivateContact;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, contactPath);
    }
  }

  return { profile: profile!, contact: contact! };
}

export async function updateMyContactInfo(
  uid: string,
  payload: { displayName: string; phone: string; nip: string; studentNisn: string; email: string },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: trunc(payload.displayName, SCHEMA_LIMITS.displayName) || 'Pengguna',
      studentNisn: trunc(payload.studentNisn, SCHEMA_LIMITS.studentNisn),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'contact'), {
      email: trunc(payload.email, SCHEMA_LIMITS.email),
      phone: trunc(payload.phone, SCHEMA_LIMITS.phone),
      nip: trunc(payload.nip, SCHEMA_LIMITS.nip),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/contact`);
  }
}

export async function listAllUsersAdmin(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function updateUserRoleAdmin(
  targetUid: string,
  update: {
    displayName: string;
    role: UserRole;
    status: UserStatus;
    assignedClassIds: string[];
    assignedSubjectIds: string[];
    studentNisn: string;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      displayName: trunc(update.displayName, SCHEMA_LIMITS.displayName) || 'Pengguna',
      role: update.role,
      status: update.status,
      assignedClassIds: update.assignedClassIds.slice(0, SCHEMA_LIMITS.maxAssignedClasses),
      assignedSubjectIds: update.assignedSubjectIds.slice(0, SCHEMA_LIMITS.maxAssignedSubjects),
      studentNisn: trunc(update.studentNisn, SCHEMA_LIMITS.studentNisn),
      updatedAt: serverTimestamp(),
    });

    if (update.role === 'admin' && update.status === 'active') {
      const adminRef = doc(db, 'admins', targetUid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: targetUid,
          note: trunc(`Ditetapkan sebagai admin: ${update.displayName}`, 120),
          createdAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function deleteUserAdmin(currentUid: string, targetUid: string): Promise<void> {
  if (!targetUid || targetUid === currentUid) {
    throw new Error('Anda tidak dapat menghapus akun Admin yang sedang digunakan.');
  }
  const uid = sanitizeId(targetUid, 'usr');
  try {
    const contactRef = doc(db, 'users', uid, 'private', 'contact');
    const contactSnap = await getDoc(contactRef);
    if (contactSnap.exists()) {
      await deleteDoc(contactRef);
    }

    const adminRef = doc(db, 'admins', uid);
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      await deleteDoc(adminRef);
    }

    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}

// ------------------------------------------------------------------
// App Settings & Google Sheets Config
// ------------------------------------------------------------------
export async function fetchAppSettings(currentUid: string, canBootstrap: boolean): Promise<AppSettings> {
  try {
    const ref = doc(db, 'settings', 'appConfig');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as AppSettings;
    }
    if (canBootstrap) {
      const initial = {
        ...DEFAULT_APP_SETTINGS,
        updatedBy: currentUid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, initial);
      const fresh = await getDoc(ref);
      return fresh.data() as AppSettings;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'settings/appConfig');
  }
  return {
    ...DEFAULT_APP_SETTINGS,
    updatedBy: currentUid,
  };
}

export async function saveAppSettings(
  currentUid: string,
  settings: Omit<AppSettings, 'updatedBy' | 'updatedAt'>,
): Promise<void> {
  const kw = Math.round(clampScore(settings.knowledgeWeight));
  const sw = 100 - kw;
  try {
    const ref = doc(db, 'settings', 'appConfig');
    const existing = await getDoc(ref);
    const payload = {
      schoolName: trunc(settings.schoolName, SCHEMA_LIMITS.schoolName) || 'Sekolah',
      headmasterName: trunc(settings.headmasterName, SCHEMA_LIMITS.schoolName),
      headmasterNip: trunc(settings.headmasterNip, SCHEMA_LIMITS.nip),
      academicYear: trunc(settings.academicYear, SCHEMA_LIMITS.academicYear) || '2026/2027',
      activeSemester: settings.activeSemester,
      knowledgeWeight: kw,
      skillWeight: sw,
      predicateA: clampScore(settings.predicateA),
      predicateB: clampScore(settings.predicateB),
      predicateC: clampScore(settings.predicateC),
      sheetUrl: trunc(settings.sheetUrl, SCHEMA_LIMITS.url),
      appsScriptUrl: trunc(settings.appsScriptUrl, SCHEMA_LIMITS.url),
      lastSyncedAt: trunc(settings.lastSyncedAt, SCHEMA_LIMITS.lastSyncedAt),
      schoolNpsn: trunc(settings.schoolNpsn, SCHEMA_LIMITS.schoolNpsn),
      schoolAddress: trunc(settings.schoolAddress, SCHEMA_LIMITS.schoolAddress),
      schoolCity: trunc(settings.schoolCity, SCHEMA_LIMITS.schoolCity),
      schoolPhone: trunc(settings.schoolPhone, SCHEMA_LIMITS.phone),
      schoolEmail: trunc(settings.schoolEmail, SCHEMA_LIMITS.schoolEmail),
      updatedBy: currentUid,
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
    await savePublicBranding(currentUid, {
      schoolName: payload.schoolName,
      schoolCity: payload.schoolCity,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/appConfig');
  }
}

export async function fetchPublicBranding(): Promise<PublicBranding | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'publicBranding'));
    if (snap.exists()) {
      const data = snap.data() as PublicBranding;
      return {
        schoolName: trunc(data.schoolName, SCHEMA_LIMITS.schoolName),
        schoolCity: trunc(data.schoolCity, SCHEMA_LIMITS.schoolCity),
        logoDataUrl:
          data.logoDataUrl && isSafeLogoDataUrl(data.logoDataUrl)
            ? data.logoDataUrl.slice(0, SCHEMA_LIMITS.logoDataUrl)
            : '',
        updatedBy: data.updatedBy,
        updatedAt: data.updatedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function savePublicBranding(
  currentUid: string,
  partial: { schoolName?: string; schoolCity?: string; logoDataUrl?: string },
): Promise<PublicBranding> {
  const ref = doc(db, 'settings', 'publicBranding');
  try {
    const existingSnap = await getDoc(ref);
    const existing = existingSnap.exists() ? (existingSnap.data() as Partial<PublicBranding>) : null;
    const rawLogo =
      partial.logoDataUrl !== undefined ? partial.logoDataUrl : (existing?.logoDataUrl ?? '');
    const safeLogo =
      rawLogo && isSafeLogoDataUrl(rawLogo) ? rawLogo.slice(0, SCHEMA_LIMITS.logoDataUrl) : '';
    const schoolName =
      trunc(
        partial.schoolName !== undefined ? partial.schoolName : existing?.schoolName,
        SCHEMA_LIMITS.schoolName,
      ) || DEFAULT_APP_SETTINGS.schoolName;
    const schoolCity = trunc(
      partial.schoolCity !== undefined ? partial.schoolCity : existing?.schoolCity,
      SCHEMA_LIMITS.schoolCity,
    );

    const payload = {
      schoolName,
      schoolCity,
      logoDataUrl: safeLogo,
      updatedBy: currentUid,
      updatedAt: serverTimestamp(),
    };
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
    return { schoolName, schoolCity, logoDataUrl: safeLogo, updatedBy: currentUid };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/publicBranding');
  }
}

export async function fetchSchoolLogo(): Promise<SchoolLogo | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'schoolLogo'));
    if (snap.exists()) {
      return snap.data() as SchoolLogo;
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'settings/schoolLogo');
  }
}

export async function saveSchoolLogo(
  currentUid: string,
  logoDataUrl: string,
  fileName: string,
): Promise<SchoolLogo> {
  const ref = doc(db, 'settings', 'schoolLogo');
  try {
    const existing = await getDoc(ref);
    const cleanLogo =
      logoDataUrl && isSafeLogoDataUrl(logoDataUrl)
        ? logoDataUrl.slice(0, SCHEMA_LIMITS.logoDataUrl)
        : '';
    const payload = {
      logoDataUrl: cleanLogo,
      fileName: trunc(fileName, SCHEMA_LIMITS.logoFileName) || 'logo.png',
      updatedBy: currentUid,
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
    await savePublicBranding(currentUid, { logoDataUrl: cleanLogo });
    const fresh = await getDoc(ref);
    return fresh.data() as SchoolLogo;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/schoolLogo');
  }
}

export async function deleteSchoolLogo(currentUid?: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'settings', 'schoolLogo'));
    if (currentUid) {
      await savePublicBranding(currentUid, { logoDataUrl: '' });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'settings/schoolLogo');
  }
}

// ------------------------------------------------------------------
// Staff Accounts (Admin & Guru NIP/NIY) with Hashed Password Subdoc
// ------------------------------------------------------------------
export async function listStaffAccountsAdmin(): Promise<StaffAccount[]> {
  try {
    const q = query(collection(db, 'staffAccounts'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StaffAccount)
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'id'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staffAccounts');
  }
}

export async function saveStaffAccountAdmin(
  currentUid: string,
  input: {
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
    allowWithoutPassword?: boolean;
    existingHasPassword?: boolean;
    existingPasswordUpdatedAt?: string;
  },
): Promise<string> {
  const cleanNip = input.nip
    .trim()
    .replace(/[^a-zA-Z0-9._\- ]/g, '')
    .slice(0, SCHEMA_LIMITS.nip);
  const normalizedNip = normalizeStaffLoginId(cleanNip);
  if (cleanNip.length < 3 || normalizedNip.length < 3 || normalizedNip.length > 30) {
    throw new Error('NIP / NIY harus terdiri dari 3–30 huruf atau angka.');
  }
  const cleanName = trunc(input.displayName, SCHEMA_LIMITS.displayName);
  if (cleanName.length < 2) {
    throw new Error('Nama lengkap minimal 2 karakter.');
  }

  const isNew = !input.id;
  if (isNew && !input.allowWithoutPassword && (!input.password || input.password.length < 6)) {
    throw new Error('Password awal wajib diisi minimal 6 karakter.');
  }
  if (input.password && input.password.length > 0 && input.password.length < 6) {
    throw new Error('Password baru minimal 6 karakter.');
  }

  const normalizedRole: StaffRole =
    input.accountType === 'admin'
      ? 'admin'
      : input.role === 'wali_kelas' || input.role === 'guru_mapel'
        ? input.role
        : 'guru_mapel';

  const accountId = input.id
    ? sanitizeId(input.id, 'stf')
    : sanitizeId(
        `${input.accountType}_${cleanNip.replace(/\s+/g, '')}_${Date.now().toString(36).slice(-4)}`,
        'stf',
      );
  const accRef = doc(db, 'staffAccounts', accountId);
  const hasNewPassword = Boolean(input.password && input.password.length >= 6);
  const nowIso = new Date().toISOString();

  try {
    if (isNew) {
      await setDoc(accRef, {
        id: accountId,
        accountType: input.accountType,
        role: normalizedRole,
        displayName: cleanName,
        nip: cleanNip,
        email: trunc(input.email, SCHEMA_LIMITS.email),
        linkedUserUid: input.linkedUserUid ? sanitizeId(input.linkedUserUid, 'usr') : '',
        assignedClassIds:
          input.accountType === 'admin'
            ? []
            : input.assignedClassIds.slice(0, SCHEMA_LIMITS.maxAssignedClasses),
        assignedSubjectIds:
          input.accountType === 'admin'
            ? []
            : input.assignedSubjectIds.slice(0, SCHEMA_LIMITS.maxAssignedSubjects),
        status: input.status,
        hasPassword: hasNewPassword,
        passwordUpdatedAt: hasNewPassword ? nowIso : '',
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(accRef, {
        accountType: input.accountType,
        role: normalizedRole,
        displayName: cleanName,
        nip: cleanNip,
        email: trunc(input.email, SCHEMA_LIMITS.email),
        linkedUserUid: input.linkedUserUid ? sanitizeId(input.linkedUserUid, 'usr') : '',
        assignedClassIds:
          input.accountType === 'admin'
            ? []
            : input.assignedClassIds.slice(0, SCHEMA_LIMITS.maxAssignedClasses),
        assignedSubjectIds:
          input.accountType === 'admin'
            ? []
            : input.assignedSubjectIds.slice(0, SCHEMA_LIMITS.maxAssignedSubjects),
        status: input.status,
        hasPassword: hasNewPassword ? true : Boolean(input.existingHasPassword),
        passwordUpdatedAt: hasNewPassword
          ? nowIso
          : trunc(input.existingPasswordUpdatedAt, 60),
        updatedAt: serverTimestamp(),
      });
    }

    if (hasNewPassword && input.password) {
      const hashed = await hashStaffPassword(input.password);
      const credRef = doc(db, 'staffAccounts', accountId, 'private', 'credential');
      const credSnap = await getDoc(credRef);
      if (credSnap.exists()) {
        await updateDoc(credRef, {
          nip: cleanNip,
          passwordHash: hashed.passwordHash,
          passwordSalt: hashed.passwordSalt,
          algorithm: hashed.algorithm,
          updatedBy: currentUid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(credRef, {
          accountId,
          nip: cleanNip,
          passwordHash: hashed.passwordHash,
          passwordSalt: hashed.passwordSalt,
          algorithm: hashed.algorithm,
          updatedBy: currentUid,
          updatedAt: serverTimestamp(),
        });
      }
    }

    return accountId;
  } catch (err) {
    handleFirestoreError(
      err,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `staffAccounts/${accountId}`,
    );
  }
}

export async function deleteStaffAccountAdmin(accountId: string): Promise<void> {
  try {
    const credRef = doc(db, 'staffAccounts', accountId, 'private', 'credential');
    const credSnap = await getDoc(credRef);
    if (credSnap.exists()) {
      await deleteDoc(credRef);
    }
    await deleteDoc(doc(db, 'staffAccounts', accountId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staffAccounts/${accountId}`);
  }
}

export async function syncStaffAuthProfileAdmin(
  adminUid: string,
  targetAuthUid: string,
  input: {
    accountType: StaffAccountType;
    role: StaffRole;
    displayName: string;
    nip: string;
    email: string;
    assignedClassIds: string[];
    assignedSubjectIds: string[];
    status: StaffStatus;
  },
): Promise<void> {
  const uid = sanitizeId(targetAuthUid, 'usr');
  const normalizedRole: UserRole =
    input.accountType === 'admin'
      ? 'admin'
      : input.role === 'wali_kelas' || input.role === 'guru_mapel'
        ? input.role
        : 'guru_mapel';
  const normalizedStatus: UserStatus = input.status === 'active' ? 'active' : 'inactive';
  const cleanNip = trunc(input.nip, SCHEMA_LIMITS.nip);
  const cleanName = trunc(input.displayName, SCHEMA_LIMITS.displayName) || cleanNip || 'Petugas';

  const userRef = doc(db, 'users', uid);
  try {
    const existing = await getDoc(userRef);
    const assignedClassIds =
      normalizedRole === 'admin' ? [] : input.assignedClassIds.slice(0, SCHEMA_LIMITS.maxAssignedClasses);
    const assignedSubjectIds =
      normalizedRole === 'admin' ? [] : input.assignedSubjectIds.slice(0, SCHEMA_LIMITS.maxAssignedSubjects);

    if (existing.exists()) {
      await updateDoc(userRef, {
        displayName: cleanName,
        role: normalizedRole,
        assignedClassIds,
        assignedSubjectIds,
        studentNisn: trunc(cleanNip, SCHEMA_LIMITS.studentNisn),
        status: normalizedStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, {
        uid,
        displayName: cleanName,
        role: normalizedRole,
        assignedClassIds,
        assignedSubjectIds,
        studentNisn: trunc(cleanNip, SCHEMA_LIMITS.studentNisn),
        status: normalizedStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  const contactRef = doc(db, 'users', uid, 'private', 'contact');
  try {
    const cSnap = await getDoc(contactRef);
    const contactEmail = trunc(input.email, SCHEMA_LIMITS.email);
    if (cSnap.exists()) {
      await updateDoc(contactRef, {
        email: contactEmail,
        nip: cleanNip,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(contactRef, {
        uid,
        email: contactEmail,
        phone: '',
        nip: cleanNip,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/contact`);
  }

  if (normalizedRole === 'admin' && normalizedStatus === 'active') {
    const adminRef = doc(db, 'admins', uid);
    try {
      const aSnap = await getDoc(adminRef);
      if (!aSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          note: trunc(`Admin NIP/NIY ${cleanNip}`, 120),
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      // Non-fatal if already exists or current admin is not self-modifying
      console.warn('Sinkronisasi koleksi admins dilewati:', err, 'oleh', adminUid);
    }
  }
}

export type VerifyStaffCredentialCode =
  | 'matched'
  | 'invalid_input'
  | 'not_found'
  | 'wrong_tab'
  | 'inactive'
  | 'no_credential'
  | 'wrong_password';

export async function verifyStaffCredentialAdmin(
  accounts: StaffAccount[],
  accountType: StaffAccountType,
  nipInput: string,
  passwordInput: string,
): Promise<{
  matched: StaffAccount | null;
  code: VerifyStaffCredentialCode;
  wrongTabAccountType?: StaffAccountType;
  reason?: string;
}> {
  const normalizedNip = normalizeStaffLoginId(nipInput);
  if (!normalizedNip || !passwordInput) {
    return {
      matched: null,
      code: 'invalid_input',
      reason: 'Masukkan NIP / NIY dan password.',
    };
  }
  const sameTabCandidate = accounts.find(
    (a) => a.accountType === accountType && normalizeStaffLoginId(a.nip) === normalizedNip,
  );
  const otherTabCandidate = !sameTabCandidate
    ? accounts.find(
        (a) => a.accountType !== accountType && normalizeStaffLoginId(a.nip) === normalizedNip,
      )
    : undefined;

  if (!sameTabCandidate) {
    if (otherTabCandidate) {
      const otherLabel = otherTabCandidate.accountType === 'admin' ? 'Admin' : 'Guru';
      const thisLabel = accountType === 'admin' ? 'Admin' : 'Guru';
      return {
        matched: null,
        code: 'wrong_tab',
        wrongTabAccountType: otherTabCandidate.accountType,
        reason: `NIP / NIY "${nipInput.trim()}" terdaftar di tab ${otherLabel} (${otherTabCandidate.displayName}), bukan tab ${thisLabel}. Pindah ke tab ${otherLabel} untuk menguji akun ini.`,
      };
    }
    return {
      matched: null,
      code: 'not_found',
      reason: `NIP / NIY "${nipInput.trim()}" belum terdaftar di daftar ${accountType === 'admin' ? 'Admin' : 'Guru'}.`,
    };
  }
  if (sameTabCandidate.status !== 'active') {
    return {
      matched: null,
      code: 'inactive',
      reason: `Akun ${sameTabCandidate.displayName} berstatus Nonaktif. Ubah status ke Aktif terlebih dahulu melalui tombol Edit.`,
    };
  }
  try {
    const credSnap = await getDoc(
      doc(db, 'staffAccounts', sameTabCandidate.id, 'private', 'credential'),
    );
    if (!credSnap.exists()) {
      return {
        matched: null,
        code: 'no_credential',
        reason: `Password belum diatur untuk ${sameTabCandidate.displayName}. Klik Edit pada baris akun lalu isi password.`,
      };
    }
    const cred = credSnap.data() as StaffCredential;
    const ok = await verifyStaffPassword(passwordInput, cred.passwordSalt, cred.passwordHash);
    if (!ok) {
      return {
        matched: null,
        code: 'wrong_password',
        reason: `Password yang dimasukkan salah untuk ${sameTabCandidate.displayName} (NIP/NIY ${sameTabCandidate.nip}).`,
      };
    }
    return { matched: sameTabCandidate, code: 'matched' };
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `staffAccounts/${sameTabCandidate.id}/private/credential`,
    );
  }
}

// ------------------------------------------------------------------
// Master Data: Classes
// ------------------------------------------------------------------
export async function listClasses(isStaffUser: boolean): Promise<ClassRoom[]> {
  try {
    const q = isStaffUser
      ? query(collection(db, 'classes'), limit(100))
      : query(collection(db, 'classes'), where('active', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ClassRoom)
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'classes');
  }
}

export async function saveClassRoom(
  currentUid: string,
  data: {
    id?: string;
    name: string;
    level: string;
    academicYear: string;
    homeroomTeacherUid: string;
    homeroomTeacherName: string;
    studentCount: number;
    active: boolean;
  },
): Promise<string> {
  const isNew = !data.id;
  const classId = data.id ? sanitizeId(data.id, 'kls') : sanitizeId(`kls_${data.name}_${Date.now().toString(36)}`, 'kls');
  const ref = doc(db, 'classes', classId);
  try {
    if (isNew) {
      await setDoc(ref, {
        id: classId,
        name: trunc(data.name, SCHEMA_LIMITS.className),
        level: trunc(data.level, SCHEMA_LIMITS.level),
        academicYear: trunc(data.academicYear, SCHEMA_LIMITS.academicYear),
        homeroomTeacherUid: data.homeroomTeacherUid ? sanitizeId(data.homeroomTeacherUid, 'usr') : '',
        homeroomTeacherName: trunc(data.homeroomTeacherName, SCHEMA_LIMITS.displayName),
        studentCount: Math.max(0, Math.min(500, Math.round(data.studentCount))),
        active: Boolean(data.active),
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: trunc(data.name, SCHEMA_LIMITS.className),
        level: trunc(data.level, SCHEMA_LIMITS.level),
        academicYear: trunc(data.academicYear, SCHEMA_LIMITS.academicYear),
        homeroomTeacherUid: data.homeroomTeacherUid ? sanitizeId(data.homeroomTeacherUid, 'usr') : '',
        homeroomTeacherName: trunc(data.homeroomTeacherName, SCHEMA_LIMITS.displayName),
        studentCount: Math.max(0, Math.min(500, Math.round(data.studentCount))),
        active: Boolean(data.active),
        updatedAt: serverTimestamp(),
      });
    }
    return classId;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `classes/${classId}`);
  }
}

export async function deleteClassRoom(classId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'classes', classId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `classes/${classId}`);
  }
}

// ------------------------------------------------------------------
// Master Data: Subjects (Mapel)
// ------------------------------------------------------------------
export async function listSubjects(isStaffUser: boolean): Promise<Subject[]> {
  try {
    const q = isStaffUser
      ? query(collection(db, 'subjects'), limit(100))
      : query(collection(db, 'subjects'), where('active', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Subject)
      .sort((a, b) => a.order - b.order || a.code.localeCompare(b.code));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subjects');
  }
}

export async function saveSubject(
  currentUid: string,
  data: {
    id?: string;
    code: string;
    name: string;
    group: SubjectGroup;
    kkm: number;
    order: number;
    active: boolean;
  },
): Promise<string> {
  const cleanCode = data.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, SCHEMA_LIMITS.subjectCode);
  const isNew = !data.id;
  const subjectId = data.id ? sanitizeId(data.id, 'mapel') : sanitizeId(`mp_${cleanCode}`, 'mapel');
  const ref = doc(db, 'subjects', subjectId);
  try {
    if (isNew) {
      await setDoc(ref, {
        id: subjectId,
        code: cleanCode || 'MAPEL',
        name: trunc(data.name, SCHEMA_LIMITS.subjectName),
        group: data.group,
        kkm: clampScore(data.kkm),
        order: Math.max(0, Math.min(100, Math.round(data.order))),
        active: Boolean(data.active),
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        code: cleanCode || 'MAPEL',
        name: trunc(data.name, SCHEMA_LIMITS.subjectName),
        group: data.group,
        kkm: clampScore(data.kkm),
        order: Math.max(0, Math.min(100, Math.round(data.order))),
        active: Boolean(data.active),
        updatedAt: serverTimestamp(),
      });
    }
    return subjectId;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `subjects/${subjectId}`);
  }
}

export async function deleteSubject(subjectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'subjects', subjectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `subjects/${subjectId}`);
  }
}

// ------------------------------------------------------------------
// Master Data: Students
// ------------------------------------------------------------------
export async function listStudents(isStaffUser: boolean, currentUid: string): Promise<Student[]> {
  try {
    const q = isStaffUser
      ? query(collection(db, 'students'), limit(400))
      : query(collection(db, 'students'), where('linkedUserUid', '==', currentUid), limit(20));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Student)
      .sort((a, b) => a.className.localeCompare(b.className, 'id') || a.fullName.localeCompare(b.fullName, 'id'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'students');
  }
}

export async function saveStudent(
  currentUid: string,
  role: UserRole,
  data: {
    id?: string;
    nis: string;
    nisn: string;
    fullName: string;
    gender: 'L' | 'P';
    classId: string;
    className: string;
    entryYear: string;
    status: StudentStatus;
    linkedUserUid: string;
  },
): Promise<string> {
  const cleanNis = sanitizeId(data.nis, 'nis').slice(0, SCHEMA_LIMITS.nis);
  if (!data.classId.trim()) {
    throw new Error('Kelas siswa wajib dipilih atau dibuat terlebih dahulu.');
  }
  const isNew = !data.id;
  const studentId = data.id
    ? sanitizeId(data.id, 'sw')
    : sanitizeId(`sw_${cleanNis}_${Date.now().toString(36).slice(-4)}`, 'sw');
  const ref = doc(db, 'students', studentId);

  try {
    if (isNew) {
      await setDoc(ref, {
        id: studentId,
        nis: cleanNis,
        nisn: trunc(data.nisn, SCHEMA_LIMITS.studentNisn),
        fullName: trunc(data.fullName, SCHEMA_LIMITS.fullName),
        gender: data.gender,
        classId: sanitizeId(data.classId, 'kls'),
        className: trunc(data.className, SCHEMA_LIMITS.className),
        entryYear: trunc(data.entryYear, SCHEMA_LIMITS.entryYear),
        status: data.status,
        linkedUserUid: data.linkedUserUid ? sanitizeId(data.linkedUserUid, 'usr') : '',
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (role === 'admin') {
      await updateDoc(ref, {
        nis: cleanNis,
        nisn: trunc(data.nisn, SCHEMA_LIMITS.studentNisn),
        fullName: trunc(data.fullName, SCHEMA_LIMITS.fullName),
        gender: data.gender,
        classId: sanitizeId(data.classId, 'kls'),
        className: trunc(data.className, SCHEMA_LIMITS.className),
        entryYear: trunc(data.entryYear, SCHEMA_LIMITS.entryYear),
        status: data.status,
        linkedUserUid: data.linkedUserUid ? sanitizeId(data.linkedUserUid, 'usr') : '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        nis: cleanNis,
        nisn: trunc(data.nisn, SCHEMA_LIMITS.studentNisn),
        fullName: trunc(data.fullName, SCHEMA_LIMITS.fullName),
        gender: data.gender,
        entryYear: trunc(data.entryYear, SCHEMA_LIMITS.entryYear),
        status: data.status,
        updatedAt: serverTimestamp(),
      });
    }
    return studentId;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `students/${studentId}`);
  }
}

export async function deleteStudent(studentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'students', studentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `students/${studentId}`);
  }
}

// ------------------------------------------------------------------
// Grades (Semester I–VI)
// ------------------------------------------------------------------
export async function listGrades(isStaffUser: boolean, currentUid: string): Promise<GradeRecord[]> {
  try {
    const q = isStaffUser
      ? query(collection(db, 'grades'), limit(1500))
      : query(collection(db, 'grades'), where('studentOwnerUid', '==', currentUid), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as GradeRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'grades');
  }
}

export interface GradeDraftInput {
  studentId: string;
  studentName: string;
  studentOwnerUid: string;
  classId: string;
  subjectId: string;
  semester: SemesterNumber;
  knowledgeScore: number;
  skillScore: number;
  note: string;
  status: GradeStatus;
}

export async function saveGradesBatch(
  entries: GradeDraftInput[],
  existingMap: Map<string, GradeRecord>,
  actor: { uid: string; displayName: string; role: UserRole },
  settings: AppSettings,
): Promise<number> {
  if (entries.length === 0) return 0;

  const chunks: GradeDraftInput[][] = [];
  for (let i = 0; i < entries.length; i += 400) {
    chunks.push(entries.slice(i, i + 400));
  }

  let savedCount = 0;
  try {
    for (const chunk of chunks) {
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const gradeId = buildGradeId(entry.studentId, entry.semester, entry.subjectId);
        const ref = doc(db, 'grades', gradeId);
        const k = clampScore(entry.knowledgeScore);
        const s = clampScore(entry.skillScore);
        const finalScore = computeFinalScore(k, s, settings);
        const predicate = computePredicate(finalScore, settings);
        const existing = existingMap.get(gradeId);

        if (!existing) {
          batch.set(ref, {
            id: gradeId,
            studentId: sanitizeId(entry.studentId, 'sw'),
            studentName: trunc(entry.studentName, SCHEMA_LIMITS.fullName),
            studentOwnerUid: entry.studentOwnerUid ? sanitizeId(entry.studentOwnerUid, 'usr') : '',
            classId: sanitizeId(entry.classId, 'kls'),
            subjectId: sanitizeId(entry.subjectId, 'mp'),
            semester: entry.semester,
            knowledgeScore: k,
            skillScore: s,
            finalScore,
            predicate,
            note: trunc(entry.note, SCHEMA_LIMITS.note),
            status: actor.role === 'guru_mapel' ? 'draft' : entry.status,
            updatedBy: actor.uid,
            updatedByName: trunc(actor.displayName, SCHEMA_LIMITS.displayName) || 'Guru',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (actor.role === 'admin') {
          batch.update(ref, {
            studentName: trunc(entry.studentName, SCHEMA_LIMITS.fullName),
            studentOwnerUid: entry.studentOwnerUid ? sanitizeId(entry.studentOwnerUid, 'usr') : '',
            knowledgeScore: k,
            skillScore: s,
            finalScore,
            predicate,
            note: trunc(entry.note, SCHEMA_LIMITS.note),
            status: entry.status,
            updatedBy: actor.uid,
            updatedByName: trunc(actor.displayName, SCHEMA_LIMITS.displayName) || 'Admin',
            updatedAt: serverTimestamp(),
          });
        } else if (actor.role === 'wali_kelas' && existing.status !== 'final') {
          batch.update(ref, {
            studentName: trunc(entry.studentName, SCHEMA_LIMITS.fullName),
            knowledgeScore: k,
            skillScore: s,
            finalScore,
            predicate,
            note: trunc(entry.note, SCHEMA_LIMITS.note),
            status: entry.status,
            updatedBy: actor.uid,
            updatedByName: trunc(actor.displayName, SCHEMA_LIMITS.displayName) || 'Wali Kelas',
            updatedAt: serverTimestamp(),
          });
        } else if (actor.role === 'guru_mapel' && existing.status !== 'final') {
          batch.update(ref, {
            knowledgeScore: k,
            skillScore: s,
            finalScore,
            predicate,
            note: trunc(entry.note, SCHEMA_LIMITS.note),
            updatedBy: actor.uid,
            updatedByName: trunc(actor.displayName, SCHEMA_LIMITS.displayName) || 'Guru Mapel',
            updatedAt: serverTimestamp(),
          });
        }
        savedCount += 1;
      }
      await batch.commit();
    }
    return savedCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'grades');
  }
}

export async function deleteGradeRecord(gradeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'grades', gradeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `grades/${gradeId}`);
  }
}

// ------------------------------------------------------------------
// Sync Logs
// ------------------------------------------------------------------
export async function listSyncLogs(): Promise<SyncLog[]> {
  try {
    const q = query(collection(db, 'syncLogs'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SyncLog)
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() ?? 0;
        const tb = b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'syncLogs');
  }
}

export async function addSyncLog(
  actor: { uid: string; displayName: string },
  entry: {
    direction: SyncDirection;
    semesterLabel: string;
    recordCount: number;
    status: SyncStatus;
    summary: string;
  },
): Promise<void> {
  const logId = `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'syncLogs', logId), {
      id: logId,
      direction: entry.direction,
      semesterLabel: trunc(entry.semesterLabel, 40),
      recordCount: Math.max(0, Math.min(50000, Math.round(entry.recordCount))),
      status: entry.status,
      summary: trunc(entry.summary, SCHEMA_LIMITS.summary),
      createdBy: actor.uid,
      createdByName: trunc(actor.displayName, SCHEMA_LIMITS.displayName) || 'Pengguna',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `syncLogs/${logId}`);
  }
}

// ------------------------------------------------------------------
// Explicit One-Time Starter Dataset Seeder (Admin Button Only)
// ------------------------------------------------------------------
export async function seedStarterDataset(
  actor: { uid: string; displayName: string },
  settings: AppSettings,
): Promise<void> {
  try {
    const batch = writeBatch(db);

    const starterClasses = [
      { id: 'kls_XII_IPA_1', name: 'XII IPA 1', level: 'XII', academicYear: '2026/2027', homeroomTeacherName: 'Budi Santoso, S.Pd.', studentCount: 4 },
      { id: 'kls_XII_IPS_1', name: 'XII IPS 1', level: 'XII', academicYear: '2026/2027', homeroomTeacherName: 'Siti Rahmawati, M.Pd.', studentCount: 2 },
    ];

    for (const c of starterClasses) {
      batch.set(doc(db, 'classes', c.id), {
        ...c,
        homeroomTeacherUid: '',
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const starterSubjects: Array<{ id: string; code: string; name: string; group: SubjectGroup; kkm: number; order: number }> = [
      { id: 'mp_PAI', code: 'PAI', name: 'Pendidikan Agama & Budi Pekerti', group: 'Wajib', kkm: 75, order: 1 },
      { id: 'mp_BIN', code: 'BIN', name: 'Bahasa Indonesia', group: 'Wajib', kkm: 75, order: 2 },
      { id: 'mp_MTK', code: 'MTK', name: 'Matematika', group: 'Wajib', kkm: 72, order: 3 },
      { id: 'mp_BIG', code: 'BIG', name: 'Bahasa Inggris', group: 'Wajib', kkm: 75, order: 4 },
      { id: 'mp_IPA', code: 'IPA', name: 'Ilmu Pengetahuan Alam', group: 'Peminatan', kkm: 75, order: 5 },
      { id: 'mp_INF', code: 'INF', name: 'Informatika', group: 'Praktik', kkm: 78, order: 6 },
    ];

    for (const s of starterSubjects) {
      batch.set(doc(db, 'subjects', s.id), {
        ...s,
        active: true,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const starterStudents = [
      { id: 'sw_24001', nis: '24001', nisn: '0081234501', fullName: 'Ahmad Fauzan Pratama', gender: 'L' as const, classId: 'kls_XII_IPA_1', className: 'XII IPA 1', entryYear: '2024' },
      { id: 'sw_24002', nis: '24002', nisn: '0081234502', fullName: 'Nabila Putri Maharani', gender: 'P' as const, classId: 'kls_XII_IPA_1', className: 'XII IPA 1', entryYear: '2024' },
      { id: 'sw_24003', nis: '24003', nisn: '0081234503', fullName: 'Raka Aditya Wijaya', gender: 'L' as const, classId: 'kls_XII_IPA_1', className: 'XII IPA 1', entryYear: '2024' },
      { id: 'sw_24004', nis: '24004', nisn: '0081234504', fullName: 'Salma Azzahra Kusuma', gender: 'P' as const, classId: 'kls_XII_IPA_1', className: 'XII IPA 1', entryYear: '2024' },
      { id: 'sw_24005', nis: '24005', nisn: '0081234505', fullName: 'Dimas Arya Saputra', gender: 'L' as const, classId: 'kls_XII_IPS_1', className: 'XII IPS 1', entryYear: '2024' },
      { id: 'sw_24006', nis: '24006', nisn: '0081234506', fullName: 'Tiara Sekar Wulandari', gender: 'P' as const, classId: 'kls_XII_IPS_1', className: 'XII IPS 1', entryYear: '2024' },
    ];

    for (const st of starterStudents) {
      batch.set(doc(db, 'students', st.id), {
        ...st,
        status: 'aktif',
        linkedUserUid: '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    // Populate grades across Semesters I–VI in a second batch (after master docs exist for security rules exists() check)
    const gradeBatch = writeBatch(db);
    starterStudents.forEach((st, stIdx) => {
      ([1, 2, 3, 4, 5, 6] as SemesterNumber[]).forEach((sem) => {
        starterSubjects.forEach((sub, subIdx) => {
          const base = 74 + ((stIdx * 3 + subIdx * 2) % 14) + sem * 1.4;
          const knowledgeScore = clampScore(Math.round(base));
          const skillScore = clampScore(Math.round(base + ((stIdx + sem) % 5) - 1));
          const finalScore = computeFinalScore(knowledgeScore, skillScore, settings);
          const predicate = computePredicate(finalScore, settings);
          const gradeId = buildGradeId(st.id, sem, sub.id);
          gradeBatch.set(doc(db, 'grades', gradeId), {
            id: gradeId,
            studentId: st.id,
            studentName: st.fullName,
            studentOwnerUid: '',
            classId: st.classId,
            subjectId: sub.id,
            semester: sem,
            knowledgeScore,
            skillScore,
            finalScore,
            predicate,
            note: finalScore >= 88 ? 'Capaian kompetensi sangat baik dan konsisten.' : finalScore >= 75 ? 'Menguasai kompetensi dasar dengan baik.' : 'Perlu penguatan latihan pada materi inti.',
            status: sem <= 4 ? 'final' : 'draft',
            updatedBy: actor.uid,
            updatedByName: trunc(actor.displayName, SCHEMA_LIMITS.displayName) || 'Admin',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      });
    });

    await gradeBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedStarterDataset');
  }
}
