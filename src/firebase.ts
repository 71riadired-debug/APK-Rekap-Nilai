import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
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

export function resolveLoginIdentifierToEmail(raw: string): {
  email: string;
  isNis: boolean;
  nisNormalized: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      email: '',
      isNis: false,
      nisNormalized: '',
      error: 'Masukkan NIS / NIY Anda.',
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
  const normalized = trimmed.toLowerCase().replace(/[\s.\-_/]+/g, '');
  if (!/^[a-z0-9]{3,30}$/.test(normalized)) {
    return {
      email: '',
      isNis: true,
      nisNormalized: '',
      error: 'NIS / NIY harus terdiri dari 3–30 huruf atau angka (spasi, titik, atau tanda hubung diperbolehkan).',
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
      return 'NIS / NIY atau password tidak sesuai. Jika akun dibuat di menu Pengaturan sebelum pembaruan ini, minta Admin mengedit akun tersebut dan menyimpan ulang password-nya — atau daftar melalui tab Daftar Akun.';
    case 'auth/email-already-in-use':
      return 'NIS / NIY atau email ini sudah terdaftar. Silakan masuk melalui tab Masuk.';
    case 'auth/weak-password':
      return 'Password terlalu lemah. Gunakan minimal 6 karakter.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Tunggu beberapa saat sebelum mencoba lagi.';
    case 'auth/user-disabled':
      return 'Akun ini telah dinonaktifkan oleh administrator.';
    case 'auth/network-request-failed':
      return 'Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi.';
    case 'auth/operation-not-allowed':
      return 'Login NIS / NIY & Password belum diaktifkan di Firebase Console. Buka Authentication → Sign-in method → aktifkan Email/Password, atau gunakan tombol Sign in with Google.';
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

export async function provisionStaffAuthAccount(
  nip: string,
  password: string,
  displayName: string,
): Promise<{ uid: string | null; email: string; warning?: string }> {
  const resolved = resolveLoginIdentifierToEmail(nip);
  if (resolved.error) {
    return { uid: null, email: '', warning: resolved.error };
  }
  const secAuth = getSecondaryAuth();
  try {
    await setPersistence(secAuth, inMemoryPersistence);
    try {
      const cred = await createUserWithEmailAndPassword(secAuth, resolved.email, password);
      if (displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 100) });
      }
      return { uid: cred.user.uid, email: resolved.email };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (code === 'auth/email-already-in-use') {
        try {
          const existing = await signInWithEmailAndPassword(secAuth, resolved.email, password);
          return { uid: existing.user.uid, email: resolved.email };
        } catch {
          return {
            uid: null,
            email: resolved.email,
            warning:
              'NIP/NIY ini sudah memiliki akun login dengan password berbeda. Password login lama tetap berlaku; untuk meresetnya hapus pengguna terkait di Firebase Console Authentication.',
          };
        }
      }
      if (code === 'auth/operation-not-allowed') {
        return {
          uid: null,
          email: resolved.email,
          warning:
            'Login Email/Password belum diaktifkan di Firebase Console (Authentication → Sign-in method → Email/Password). Data tersimpan, namun akun belum bisa login.',
        };
      }
      return {
        uid: null,
        email: resolved.email,
        warning: parseAuthErrorMessage(err),
      };
    }
  } finally {
    await signOut(secAuth).catch(() => {});
  }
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
