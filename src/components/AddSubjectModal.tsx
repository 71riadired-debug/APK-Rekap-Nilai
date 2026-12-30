import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { SUBJECT_GROUPS, type Subject, type SubjectGroup } from '../types';

export interface SubjectFormValues {
  id?: string;
  code: string;
  name: string;
  group: SubjectGroup;
  kkm: number;
  order: number;
  active: boolean;
}

const QUICK_PRESETS: Array<{ code: string; name: string; group: SubjectGroup; kkm: number }> = [
  { code: 'PAI', name: 'Pendidikan Agama & Budi Pekerti', group: 'Wajib', kkm: 75 },
  { code: 'PPKN', name: 'Pendidikan Pancasila', group: 'Wajib', kkm: 75 },
  { code: 'BIN', name: 'Bahasa Indonesia', group: 'Wajib', kkm: 75 },
  { code: 'MTK', name: 'Matematika', group: 'Wajib', kkm: 72 },
  { code: 'BIG', name: 'Bahasa Inggris', group: 'Wajib', kkm: 75 },
  { code: 'IPA', name: 'Ilmu Pengetahuan Alam', group: 'Peminatan', kkm: 75 },
  { code: 'IPS', name: 'Ilmu Pengetahuan Sosial', group: 'Peminatan', kkm: 75 },
  { code: 'SBK', name: 'Seni Budaya & Prakarya', group: 'Muatan Lokal', kkm: 75 },
  { code: 'PJOK', name: 'Pendidikan Jasmani & Olahraga', group: 'Praktik', kkm: 76 },
  { code: 'INF', name: 'Informatika', group: 'Praktik', kkm: 78 },
  { code: 'BDR', name: 'Bahasa Daerah', group: 'Muatan Lokal', kkm: 75 },
  { code: 'SEJ', name: 'Sejarah', group: 'Wajib', kkm: 75 },
];

interface AddSubjectModalProps {
  open: boolean;
  initialValues?: SubjectFormValues | null;
  existingSubjects: Subject[];
  nextOrder: number;
  onSave: (values: SubjectFormValues) => Promise<void>;
  onClose: () => void;
}

export function AddSubjectModal({
  open,
  initialValues,
  existingSubjects,
  nextOrder,
  onSave,
  onClose,
}: AddSubjectModalProps) {
  const [form, setForm] = useState<SubjectFormValues>({
    code: '',
    name: '',
    group: 'Wajib',
    kkm: 75,
    order: nextOrder,
    active: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (initialValues) {
      setForm(initialValues);
    } else {
      setForm({
        code: '',
        name: '',
        group: 'Wajib',
        kkm: 75,
        order: nextOrder,
        active: true,
      });
    }
  }, [open, initialValues, nextOrder]);

  if (!open) return null;

  const existingCodes = new Set(
    existingSubjects
      .filter((s) => s.id !== form.id)
      .map((s) => s.code.toUpperCase()),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = form.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 2) {
      setErrorMsg('Kode mapel minimal 2 karakter (huruf/angka).');
      return;
    }
    if (!form.id && existingCodes.has(cleanCode)) {
      setErrorMsg(`Kode mapel "${cleanCode}" sudah terdaftar.`);
      return;
    }
    if (form.name.trim().length < 2) {
      setErrorMsg('Nama mata pelajaran minimal 2 karakter.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onSave({
        ...form,
        code: cleanCode,
        name: form.name.trim(),
      });
      onClose();
    } catch {
      // Error surfaced via toast
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-subject-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-5 shadow-lg max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="add-subject-modal-title" className="text-base font-semibold text-slate-900">
              {form.id ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih cepat mata pelajaran umum atau isi data mapel baru secara manual.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!form.id && (
          <div>
            <p className="text-xs font-medium text-slate-600 mb-2">Pilihan Cepat Mapel</p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PRESETS.map((preset) => {
                const alreadyAdded = existingCodes.has(preset.code);
                const selected = form.code === preset.code;
                return (
                  <button
                    key={preset.code}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => {
                      setErrorMsg(null);
                      setForm((prev) => ({
                        ...prev,
                        code: preset.code,
                        name: preset.name,
                        group: preset.group,
                        kkm: preset.kkm,
                      }));
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      alreadyAdded
                        ? 'border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed line-through'
                        : selected
                          ? 'border-[#0f3d5e] bg-[#0f3d5e] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {preset.code} — {preset.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Kode Mapel</span>
            <input
              required
              maxLength={20}
              value={form.code}
              onChange={(e) =>
                setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })
              }
              placeholder="MTK"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono uppercase"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Kelompok</span>
            <select
              value={form.group}
              onChange={(e) => setForm({ ...form, group: e.target.value as SubjectGroup })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
            >
              {SUBJECT_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
          <label className="block col-span-2">
            <span className="text-xs font-medium text-slate-600">Nama Mata Pelajaran</span>
            <input
              required
              maxLength={100}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Contoh: Matematika Wajib"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">KKM (0–100)</span>
            <input
              type="number"
              required
              min={0}
              max={100}
              value={form.kkm}
              onChange={(e) => setForm({ ...form, kkm: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Urutan Tampil</span>
            <input
              type="number"
              required
              min={0}
              max={100}
              value={form.order}
              onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
            />
          </label>
          <label className="col-span-2 flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />
            Mata pelajaran aktif digunakan
          </label>
        </div>

        {errorMsg && (
          <p className="text-xs font-medium text-red-700" role="alert">
            {errorMsg}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[#0f3d5e] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c314c] disabled:opacity-60"
          >
            {submitting ? 'Menyimpan...' : form.id ? 'Simpan Perubahan' : 'Tambah Mapel'}
          </button>
        </div>
      </form>
    </div>
  );
}
