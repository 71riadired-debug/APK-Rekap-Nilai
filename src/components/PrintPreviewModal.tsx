import React, { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer, X } from 'lucide-react';
import { downloadPrintableHtml } from '../services/printReport';

interface PrintPreviewModalProps {
  open: boolean;
  title: string;
  filenameBase: string;
  html: string;
  onClose: () => void;
  onDownloadWord?: () => void;
  onDownloadExcel?: () => void;
}

export function PrintPreviewModal({
  open,
  title,
  filenameBase,
  html,
  onClose,
  onDownloadWord,
  onDownloadExcel,
}: PrintPreviewModalProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [printHint, setPrintHint] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPrintHint(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handlePrint = () => {
    setPrintHint(null);
    const frame = iframeRef.current;
    if (!frame?.contentWindow) {
      setPrintHint(
        'Pratinjau belum siap dicetak. Silakan klik "Unduh HTML Siap Cetak" lalu buka di browser dan tekan Ctrl+P.',
      );
      return;
    }
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
      setPrintHint(
        'Jika dialog cetak tidak muncul (dibatasi jendela pratinjau), klik "Unduh HTML Siap Cetak" atau tekan Ctrl+P di dalam area dokumen.',
      );
    } catch {
      setPrintHint(
        'Browser memblokir dialog cetak langsung di jendela ini. Klik "Unduh HTML Siap Cetak" lalu buka file tersebut untuk mencetak atau menyimpan sebagai PDF.',
      );
    }
  };

  const handleDownloadHtml = () => {
    downloadPrintableHtml(html, filenameBase);
    setPrintHint(
      'File HTML siap cetak berhasil diunduh. Buka file tersebut di tab browser lalu tekan Ctrl+P (atau Cmd+P) dan pilih "Simpan sebagai PDF".',
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/60 backdrop-blur-[2px] p-3 sm:p-5 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-preview-title"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl min-h-0">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-5 shrink-0">
          <div className="min-w-0">
            <h2
              id="print-preview-title"
              className="text-sm sm:text-base font-semibold text-slate-900 truncate"
            >
              Pratinjau Cetak — {title}
            </h2>
            <p className="text-[11px] text-slate-500">
              Format A4 siap cetak &amp; simpan PDF dengan kop sekolah
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onDownloadWord && (
              <button
                type="button"
                onClick={onDownloadWord}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                Word
              </button>
            )}
            {onDownloadExcel && (
              <button
                type="button"
                onClick={onDownloadExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0f3d5e] hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh HTML Siap Cetak
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3d5e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0c314c] transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak / Simpan PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau cetak"
              className="inline-flex items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {printHint && (
          <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900 shrink-0">
            {printHint}
          </div>
        )}

        {/* Sandboxed isolated preview document */}
        <div className="flex-1 min-h-0 bg-slate-200">
          <iframe
            ref={iframeRef}
            title={`Pratinjau cetak ${title}`}
            srcDoc={html}
            className="h-full w-full border-0 bg-slate-200"
          />
        </div>
      </div>
    </div>
  );
}
