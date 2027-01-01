import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  linkWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Konfigurasi Firebase gagal terhubung: klien sedang offline.');
      return false;
    }
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export const NIS_EMAIL_DOMAIN = 'id.rekapnilai.app';

export function isNisSyntheticEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return /^[a-z0-9]{3,30}@id\.rekapnilai\.app$/i.test(email.trim());
}

export function extractNisFromEmail(email: string | null | undefined): string {
  if (!isNisSyntheticEmail(email)) return '';
  return (email ?? '').trim().split('@')[0].toUpperCase();
}

export function isUserSessionVerified(user: User): boolean {
  return Boolean(user.emailVerified) || isNisSyntheticEmail(user.email);
}

export function normalizeStaffLoginId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff\s.\-_\u2013\u2014/]+/g, '');
}

export function resolveLoginIdentifierToEmail(raw: string): {
  email: string;
  isNis: boolean;
  nisNormalized: string;
  error?: string;
} {
  const trimmed = raw.replace(/[\u200b-\u200d\ufeff]/g, '').trim();
  if (!trimmed) {
    return {
      email: '',
      isNis: false,
      nisNormalized: '',
      error: 'Masukkan Username / NIS / NIY atau email Anda.',
    };
  }
  if (trimmed.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return {
        email: '',
        isNis: false,
        nisNormalized: '',
        error: 'Format email tidak valid.',
      };
    }
    return { email: trimmed.toLowerCase(), isNis: false, nisNormalized: '' };
  }
  const normalized = normalizeStaffLoginId(trimmed);
  if (!/^[a-z0-9]{3,30}$/.test(normalized)) {
    return {
      email: '',
      isNis: true,
      nisNormalized: '',
      error: 'Username / NIS / NIY harus terdiri dari 3–30 huruf atau angka (spasi, titik, atau tanda hubung diperbolehkan).',
    };
  }
  return {
    email: `${normalized}@${NIS_EMAIL_DOMAIN}`,
    isNis: true,
    nisNormalized: normalized,
  };
}

export async function signInWithEmail(identifier: string, password: string): Promise<User> {
  const resolved = resolveLoginIdentifierToEmail(identifier);
  if (resolved.error) {
    throw new Error(resolved.error);
  }
  const result = await signInWithEmailAndPassword(auth, resolved.email, password);
  return result.user;
}

export async function registerWithEmail(
  displayName: string,
  identifier: string,
  password: string,
): Promise<{ user: User; isNis: boolean }> {
  const resolved = resolveLoginIdentifierToEmail(identifier);
  if (resolved.error) {
    throw new Error(resolved.error);
  }
  const result = await createUserWithEmailAndPassword(auth, resolved.email, password);
  const trimmedName = displayName.trim();
  if (trimmedName) {
    await updateProfile(result.user, { displayName: trimmedName.slice(0, 100) });
  }
  if (!resolved.isNis) {
    await sendEmailVerification(result.user);
  }
  return { user: result.user, isNis: resolved.isNis };
}

export async function resendVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function resetUserPassword(identifier: string): Promise<void> {
  const resolved = resolveLoginIdentifierToEmail(identifier);
  if (resolved.error) {
    throw new Error(resolved.error);
  }
  if (resolved.isNis) {
    throw new Error(
      'Reset password otomatis hanya tersedia untuk akun email. Untuk akun NIS / NIY, silakan hubungi Admin Kurikulum sekolah.',
    );
  }
  await sendPasswordResetEmail(auth, resolved.email);
}

export function parseAuthErrorMessage(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Format NIS / NIY atau email tidak valid.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Username / NIS / NIY atau password tidak sesuai. Jika Anda Admin, masuk dengan tombol Sign in with Google terlebih dahulu lalu buka Pengaturan → Admin (NIP/NIY) untuk mengaktifkan atau mengatur ulang password login.';
    case 'auth/email-already-in-use':
      return 'Username / NIS / NIY atau email ini sudah terdaftar. Silakan masuk melalui tab Masuk.';
    case 'auth/weak-password':
      return 'Password terlalu lemah. Gunakan minimal 6 karakter.';
    case 'auth/requires-recent-login':
      return 'Untuk alasan keamanan, silakan keluar lalu masuk kembali dengan Google sebelum mengubah password.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Tunggu beberapa saat sebelum mencoba lagi.';
    case 'auth/user-disabled':
      return 'Akun ini telah dinonaktifkan oleh administrator.';
    case 'auth/network-request-failed':
      return 'Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi.';
    case 'auth/operation-not-allowed':
      return 'Login Username/Password belum diaktifkan di Firebase Console. Buka Authentication → Sign-in method → aktifkan Email/Password, atau gunakan tombol Sign in with Google.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Masuk dengan Google dibatalkan. Silakan coba lagi.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Gagal melakukan autentikasi. Silakan coba lagi.';
  }
}

let secondaryAuthInstance: ReturnType<typeof getAuth> | null = null;

function getSecondaryAuth() {
  if (!secondaryAuthInstance) {
    const secondaryApp = initializeApp(firebaseConfig, 'staffAuthProvisioner');
    secondaryAuthInstance = getAuth(secondaryApp);
  }
  return secondaryAuthInstance;
}

export type ProvisionStaffAuthCode =
  | 'created'
  | 'linked_existing'
  | 'already_in_use_mismatch'
  | 'operation_not_allowed'
  | 'invalid'
  | 'error';

export async function provisionStaffAuthAccount(
  nip: string,
  password: string,
  displayName: string,
): Promise<{ uid: string | null; email: string; code: ProvisionStaffAuthCode; warning?: string }> {
  const resolved = resolveLoginIdentifierToEmail(nip);
  if (resolved.error) {
    return { uid: null, email: '', code: 'invalid', warning: resolved.error };
  }
  const secAuth = getSecondaryAuth();
  try {
    await setPersistence(secAuth, inMemoryPersistence);
    try {
      const cred = await createUserWithEmailAndPassword(secAuth, resolved.email, password);
      if (displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 100) });
      }
      return { uid: cred.user.uid, email: resolved.email, code: 'created' };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (code === 'auth/email-already-in-use') {
        try {
          const existing = await signInWithEmailAndPassword(secAuth, resolved.email, password);
          if (displayName.trim() && existing.user.displayName !== displayName.trim().slice(0, 100)) {
            await updateProfile(existing.user, { displayName: displayName.trim().slice(0, 100) }).catch(() => {});
          }
          return { uid: existing.user.uid, email: resolved.email, code: 'linked_existing' };
        } catch {
          return {
            uid: null,
            email: resolved.email,
            code: 'already_in_use_mismatch',
            warning:
              'NIP/NIY ini sudah terdaftar di halaman login dengan password berbeda. Password lama tidak ditimpa agar tidak terjadi selisih. Isi "Password Lama" di bawah untuk mengganti password login, atau gunakan password lama tersebut.',
          };
        }
      }
      if (code === 'auth/operation-not-allowed') {
        return {
          uid: null,
          email: resolved.email,
          code: 'operation_not_allowed',
          warning:
            'Login Email/Password belum diaktifkan di Firebase Console (Authentication → Sign-in method → Email/Password).',
        };
      }
      return {
        uid: null,
        email: resolved.email,
        code: 'error',
        warning: parseAuthErrorMessage(err),
      };
    }
  } finally {
    await signOut(secAuth).catch(() => {});
  }
}

export async function updateStaffAuthPassword(
  nip: string,
  currentPassword: string,
  newPassword: string,
  displayName?: string,
): Promise<{ uid: string | null; email: string; ok: boolean; warning?: string }> {
  const resolved = resolveLoginIdentifierToEmail(nip);
  if (resolved.error) {
    return { uid: null, email: '', ok: false, warning: resolved.error };
  }
  if (!currentPassword) {
    return { uid: null, email: resolved.email, ok: false, warning: 'Masukkan password lama terlebih dahulu.' };
  }
  if (newPassword.length < 6) {
    return { uid: null, email: resolved.email, ok: false, warning: 'Password baru minimal 6 karakter.' };
  }
  const secAuth = getSecondaryAuth();
  try {
    await setPersistence(secAuth, inMemoryPersistence);
    const cred = await signInWithEmailAndPassword(secAuth, resolved.email, currentPassword);
    await updatePassword(cred.user, newPassword);
    if (displayName && displayName.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 100) }).catch(() => {});
    }
    return { uid: cred.user.uid, email: resolved.email, ok: true };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return {
        uid: null,
        email: resolved.email,
        ok: false,
        warning: 'Password lama tidak sesuai dengan password login saat ini. Perubahan password dibatalkan agar akun tetap sinkron.',
      };
    }
    return { uid: null, email: resolved.email, ok: false, warning: parseAuthErrorMessage(err) };
  } finally {
    await signOut(secAuth).catch(() => {});
  }
}

export async function testStaffAuthLogin(
  identifier: string,
  password: string,
): Promise<{ ok: boolean; uid: string | null; email: string; error?: string }> {
  const resolved = resolveLoginIdentifierToEmail(identifier);
  if (resolved.error) {
    return { ok: false, uid: null, email: '', error: resolved.error };
  }
  const secAuth = getSecondaryAuth();
  try {
    await setPersistence(secAuth, inMemoryPersistence);
    const cred = await signInWithEmailAndPassword(secAuth, resolved.email, password);
    return { ok: true, uid: cred.user.uid, email: resolved.email };
  } catch (err) {
    return { ok: false, uid: null, email: resolved.email, error: parseAuthErrorMessage(err) };
  } finally {
    await signOut(secAuth).catch(() => {});
  }
}

export async function linkOrUpdateCurrentUserPassword(newPassword: string): Promise<'linked' | 'updated'> {
  const current = auth.currentUser;
  if (!current || !current.email) {
    throw new Error('Tidak ada sesi akun aktif dengan email.');
  }
  if (newPassword.length < 6) {
    throw new Error('Password minimal terdiri dari 6 karakter.');
  }
  const hasPassword = current.providerData.some((p) => p.providerId === 'password');
  if (hasPassword) {
    await updatePassword(current, newPassword);
    return 'updated';
  }
  const credential = EmailAuthProvider.credential(current.email, newPassword);
  await linkWithCredential(current, credential);
  return 'linked';
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export function parseFirestoreErrorMessage(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw);
  try {
    const parsed = JSON.parse(text) as Partial<FirestoreErrorInfo>;
    if (parsed?.error) {
      if (parsed.error.includes('Quota exceeded')) {
        return 'Kuota harian Firestore tercapai. Kuota akan direset besok (tengah malam waktu Pasifik).';
      }
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return `Akses ditolak untuk operasi ${parsed.operationType ?? ''} pada ${parsed.path ?? 'database'}. Pastikan peran akun Anda memiliki izin.`;
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return text;
}
