import React, { useState } from 'react';
import {
  BookOpenCheck,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  LogIn,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { resolveLoginIdentifierToEmail } from '../firebase';
import { isSafeLogoDataUrl } from '../services/staffCrypto';

type AuthMode = 'login' | 'register' | 'reset';

interface SignInViewProps {
  schoolName?: string;
  schoolCity?: string;
  schoolLogoUrl?: string | null;
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (identifier: string, password: string) => Promise<void>;
  onEmailRegister: (displayName: string, identifier: string, password: string) => Promise<void>;
  onResetPassword: (identifier: string) => Promise<void>;
  isBusy: boolean;
  notice: { type: 'error' | 'success'; text: string } | null;
  onClearNotice: () => void;
}

export function SignInView({
  schoolName,
  schoolCity,
  schoolLogoUrl,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailRegister,
  onResetPassword,
  isBusy,
  notice,
  onClearNotice,
}: SignInViewProps) {
  const displaySchoolName = schoolName?.trim() || '';
  const displaySchoolCity = schoolCity?.trim() || '';
  const validLogoUrl =
    schoolLogoUrl && isSafeLogoDataUrl(schoolLogoUrl) ? schoolLogoUrl : '';
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setLocalError(null);
    onClearNotice();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearNotice();

    const resolved = resolveLoginIdentifierToEmail(identifier);
    if (resolved.error) {
      setLocalError(resolved.error);
      return;
    }

    if (mode === 'reset') {
      if (resolved.isNis) {
        setLocalError(
          'Untuk reset password akun NIS / NIY, silakan hubungi Admin Kurikulum sekolah. Reset otomatis hanya tersedia untuk akun email.',
        );
        return;
      }
      await onResetPassword(identifier);
      return;
    }

    if (password.length < 6) {
      setLocalError('Password minimal terdiri dari 6 karakter.');
      return;
    }

    if (mode === 'login') {
      await onEmailSignIn(identifier, password);
      return;
    }

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      setLocalError('Nama lengkap minimal 2 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Konfirmasi password tidak sama dengan password.');
      return;
    }
    await onEmailRegister(trimmedName, identifier, password);
  };

  const activeMessage = localError
    ? { type: 'error' as const, text: localError }
    : notice;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
          <span className="text-lg font-bold tracking-tight text-[#0f3d5e] whitespace-nowrap shrink-0">
            RekapNilai I–VI
          </span>
          <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap shrink-0">
            Firebase Firestore · Google Sheets · Apps Script
          </span>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-6 py-10 lg:py-16 flex items-center">
        <div className="w-full grid gap-10 lg:grid-cols-12 items-center">
          {/* Left editorial intro */}
          <div className="lg:col-span-7 order-2 lg:order-1">
            <p className="text-sm font-medium text-[#0f3d5e] mb-2.5">
              Sistem Administrasi Nilai Sekolah
            </p>
            <h1 className="text-3xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
              Pengolahan rekap nilai semester I hingga VI dalam satu ruang kerja.
            </h1>
            <p className="mt-4 max-w-2xl text-sm sm:text-base leading-relaxed text-slate-600">
              Kelola data siswa, kelas, mata pelajaran, penilaian pengetahuan dan keterampilan,
              hingga ekspor laporan Word, Excel, dan cetak PDF dengan penyimpanan aman Firebase Firestore.
            </p>

            <div className="mt-8 grid gap-4 sm:grid-cols-3 border-t border-slate-200 pt-6">
              <div className="flex items-start gap-2.5">
                <BookOpenCheck className="w-4 h-4 text-[#0f3d5e] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-xs font-semibold text-slate-900">Matriks I–VI</h2>
                  <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                    Bobot otomatis, predikat A–D, dan rekap per mapel.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#0f3d5e] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-xs font-semibold text-slate-900">Akses Berjenjang</h2>
                  <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                    Pemisahan peran Admin, Wali Kelas, Guru, dan Siswa.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <FileSpreadsheet className="w-4 h-4 text-[#0f3d5e] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-xs font-semibold text-slate-900">Laporan Lengkap</h2>
                  <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                    Cetak PDF, unduh Word, Excel, dan sinkron Google Sheets.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right login form card */}
          <div className="lg:col-span-5 order-1 lg:order-2">
            <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 shadow-sm">
              {(displaySchoolName || validLogoUrl) && (
                <div className="mb-5 flex flex-col items-center text-center pb-4 border-b border-slate-100">
                  {validLogoUrl && (
                    <img
                      src={validLogoUrl}
                      alt={`Logo ${displaySchoolName || 'sekolah'}`}
                      className="h-20 w-20 object-contain mb-3"
                    />
                  )}
                  <p className="text-base font-bold tracking-tight text-[#0f3d5e] leading-snug">
                    {displaySchoolName || 'RekapNilai I–VI'}
                  </p>
                  {displaySchoolCity && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      {displaySchoolCity}
                    </p>
                  )}
                </div>
              )}
              <div className="mb-5">
                <h2 className="text-xl font-bold tracking-tight text-slate-900">
                  {mode === 'login'
                    ? 'Masuk ke Akun'
                    : mode === 'register'
                      ? 'Daftar Akun Baru'
                      : 'Reset Password'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {mode === 'login'
                    ? 'Masukkan username Admin, NIS (siswa), NIY/NIP (guru), atau email beserta password.'
                    : mode === 'register'
                      ? 'Daftarkan username, NIS, atau NIY/NIP baru untuk mengakses RekapNilai I–VI.'
                      : 'Reset otomatis tersedia untuk akun email. Untuk akun Admin/NIP/NIY, masuk dengan Google lalu atur di Pengaturan.'}
                </p>
              </div>

              {mode !== 'reset' && (
                <div className="mb-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      mode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Daftar Akun
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <label className="block">
                    <span className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Lengkap
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => {
                        setLocalError(null);
                        setDisplayName(e.target.value);
                      }}
                      placeholder="Contoh: Budi Santoso, S.Pd."
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400"
                    />
                  </label>
                )}

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    {mode === 'reset' ? 'Email Terdaftar' : 'Username / NIS / NIY / Email'}
                  </span>
                  <input
                    type="text"
                    required
                    inputMode={mode === 'reset' ? 'email' : 'text'}
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => {
                      setLocalError(null);
                      setIdentifier(e.target.value);
                    }}
                    placeholder={
                      mode === 'reset'
                        ? 'nama@sekolah.sch.id'
                        : 'Contoh: admin, 198501012010011001, atau email'
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400"
                  />
                  {mode !== 'reset' && (
                    <span className="mt-1 block text-[11px] text-slate-500">
                      Huruf besar/kecil, spasi, titik, atau tanda hubung pada username/NIP otomatis disesuaikan.
                    </span>
                  )}
                </label>

                {mode !== 'reset' && (
                  <label className="block">
                    <span className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
                      <span>Password</span>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          className="text-xs font-medium text-[#0f3d5e] hover:underline"
                        >
                          Lupa password?
                        </button>
                      )}
                    </span>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => {
                          setLocalError(null);
                          setPassword(e.target.value);
                        }}
                        placeholder="Minimal 6 karakter"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </label>
                )}

                {mode === 'register' && (
                  <label className="block">
                    <span className="block text-xs font-medium text-slate-700 mb-1">
                      Konfirmasi Password
                    </span>
                    <div className="relative">
                      <input
                        type={showConfirm ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setLocalError(null);
                          setConfirmPassword(e.target.value);
                        }}
                        placeholder="Ulangi password"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((prev) => !prev)}
                        aria-label={showConfirm ? 'Sembunyikan konfirmasi password' : 'Lihat konfirmasi password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      >
                        {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </label>
                )}

                {activeMessage && (
                  <div
                    role={activeMessage.type === 'error' ? 'alert' : 'status'}
                    className={`rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${
                      activeMessage.type === 'error'
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {activeMessage.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0f3d5e] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0c314c] transition-colors disabled:opacity-60"
                >
                  {mode === 'login' && <LogIn className="w-4 h-4" />}
                  {mode === 'register' && <UserPlus className="w-4 h-4" />}
                  {mode === 'reset' && <KeyRound className="w-4 h-4" />}
                  {isBusy
                    ? 'Memproses...'
                    : mode === 'login'
                      ? 'Masuk'
                      : mode === 'register'
                        ? 'Daftar Akun'
                        : 'Kirim Tautan Reset'}
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    &larr; Kembali ke halaman Masuk
                  </button>
                )}
              </form>

              {mode !== 'reset' && (
                <>
                  <div className="my-5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-slate-200" />
                    <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                      atau
                    </span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setLocalError(null);
                      onGoogleSignIn();
                    }}
                    disabled={isBusy}
                    className="gsi-material-button w-full"
                  >
                    <div className="gsi-material-button-content-wrapper">
                      <div className="gsi-material-button-icon">
                        <svg
                          version="1.1"
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 48 48"
                          className="block w-full h-full"
                        >
                          <path
                            fill="#EA4335"
                            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                          />
                          <path
                            fill="#4285F4"
                            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                          />
                          <path
                            fill="#34A853"
                            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                          />
                          <path fill="none" d="M0 0h48v48H0z" />
                        </svg>
                      </div>
                      <span className="gsi-material-button-contents">
                        {isBusy ? 'Menghubungkan...' : 'Sign in with Google'}
                      </span>
                    </div>
                  </button>
                </>
              )}

              <p className="mt-4 text-[11px] leading-relaxed text-slate-500 text-center">
                Akun baru otomatis terdaftar sebagai Siswa (Menunggu Verifikasi) hingga diaktifkan
                oleh Admin Kurikulum melalui menu Peran &amp; Akses.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex flex-col sm:flex-row max-w-6xl items-center justify-between gap-2 px-6 py-4 text-xs text-slate-500">
          <span>@SIstim Aplikasi Rekap Nilai@Riadi, S.Pd,. CH,CT, CP</span>
          <span>Data tersinkron aman melalui Firebase Firestore</span>
        </div>
      </footer>
    </div>
  );
}
