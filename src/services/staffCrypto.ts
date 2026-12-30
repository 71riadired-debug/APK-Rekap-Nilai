import { SCHEMA_LIMITS } from '../types';

export const PASSWORD_ALGORITHM = 'PBKDF2-SHA256-100000' as const;
const PBKDF2_ITERATIONS = 100000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    const val = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(val)) return new Uint8Array(0);
    out[i] = val;
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function deriveKeyHex(password: string, saltBytes: Uint8Array): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltBuffer = new Uint8Array(saltBytes).buffer;
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BITS,
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

export async function hashStaffPassword(password: string): Promise<{
  passwordHash: string;
  passwordSalt: string;
  algorithm: typeof PASSWORD_ALGORITHM;
}> {
  if (password.length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }
  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);
  const passwordSalt = bytesToHex(salt);
  const passwordHash = await deriveKeyHex(password, salt);
  return {
    passwordHash,
    passwordSalt,
    algorithm: PASSWORD_ALGORITHM,
  };
}

export async function verifyStaffPassword(
  password: string,
  saltHex: string,
  expectedHashHex: string,
): Promise<boolean> {
  const saltBytes = hexToBytes(saltHex);
  const expectedBytes = hexToBytes(expectedHashHex);
  if (saltBytes.length === 0 || expectedBytes.length === 0) return false;
  const candidateHex = await deriveKeyHex(password, saltBytes);
  return constantTimeEqual(hexToBytes(candidateHex), expectedBytes);
}

const ALLOWED_LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_RAW_FILE_BYTES = 3 * 1024 * 1024;
const SAFE_LOGO_DATA_URL_REGEX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function isSafeLogoDataUrl(url?: string | null): boolean {
  if (!url) return false;
  return url.length <= SCHEMA_LIMITS.logoDataUrl && SAFE_LOGO_DATA_URL_REGEX.test(url);
}

export async function compressLogoFile(file: File): Promise<string> {
  if (!ALLOWED_LOGO_TYPES.has(file.type)) {
    throw new Error('Format logo harus PNG, JPG, atau WebP.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Ukuran file logo maksimal 3 MB sebelum kompresi.');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File gambar tidak dapat dibaca.'));
      el.src = bitmapUrl;
    });

    const tryEncode = (maxDim: number, mime: string, quality?: number): string => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Browser tidak mendukung kompresi gambar.');
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL(mime, quality);
    };

    const attempts: Array<() => string> = [
      () => tryEncode(160, 'image/webp', 0.88),
      () => tryEncode(160, 'image/png'),
      () => tryEncode(128, 'image/webp', 0.8),
      () => tryEncode(128, 'image/jpeg', 0.82),
      () => tryEncode(96, 'image/jpeg', 0.72),
    ];

    for (const run of attempts) {
      const out = run();
      if (isSafeLogoDataUrl(out) && out.length <= SCHEMA_LIMITS.logoDataUrl) {
        return out;
      }
    }

    throw new Error('Logo terlalu besar setelah dikompresi. Gunakan gambar lebih sederhana.');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
