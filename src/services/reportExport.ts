import * as XLSX from 'xlsx';
import {
  buildGradeId,
  computePredicate,
  SEMESTER_ROMAN,
  SEMESTERS,
  type AppSettings,
  type ClassRoom,
  type GradeRecord,
  type SemesterNumber,
  type Student,
  type Subject,
} from '../types';
import { isSafeLogoDataUrl } from './staffCrypto';

export function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function safeFilePart(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'Laporan';
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface StudentRecapRow {
  student: Student;
  semesterAverages: Record<SemesterNumber, number | null>;
  overallAverage: number | null;
  overallPredicate: string;
  totalGradesCount: number;
  rank: number | null;
}

export function buildClassRecapRows(
  students: Student[],
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
): StudentRecapRow[] {
  const rows: StudentRecapRow[] = students.map((student) => {
    const semesterAverages: Record<SemesterNumber, number | null> = {
      1: null,
      2: null,
      3: null,
      4: null,
      5: null,
      6: null,
    };
    const allScores: number[] = [];

    for (const sem of SEMESTERS) {
      const semScores: number[] = [];
      for (const sub of subjects) {
        const rec = gradeMap.get(buildGradeId(student.id, sem, sub.id));
        if (rec) {
          semScores.push(rec.finalScore);
          allScores.push(rec.finalScore);
        }
      }
      if (semScores.length > 0) {
        semesterAverages[sem] = round2(
          semScores.reduce((a, b) => a + b, 0) / semScores.length,
        );
      }
    }

    const overallAverage =
      allScores.length > 0
        ? round2(allScores.reduce((a, b) => a + b, 0) / allScores.length)
        : null;

    return {
      student,
      semesterAverages,
      overallAverage,
      overallPredicate:
        overallAverage !== null ? computePredicate(overallAverage, settings) : '—',
      totalGradesCount: allScores.length,
      rank: null,
    };
  });

  // Compute dense competition rank based on overallAverage
  const ranked = [...rows]
    .filter((r) => r.overallAverage !== null)
    .sort((a, b) => (b.overallAverage ?? 0) - (a.overallAverage ?? 0));

  let currentRank = 0;
  let lastScore: number | null = null;
  ranked.forEach((r, idx) => {
    if (lastScore === null || r.overallAverage !== lastScore) {
      currentRank = idx + 1;
      lastScore = r.overallAverage;
    }
    r.rank = currentRank;
  });

  return rows;
}

export interface SubjectRecapRow {
  subject: Subject;
  semesterAverages: Record<SemesterNumber, number | null>;
  overallAverage: number | null;
  overallPredicate: string;
  totalGradesCount: number;
  passedCount: number;
  belowKkmCount: number;
}

export function buildSubjectRecapRows(
  students: Student[],
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
): SubjectRecapRow[] {
  return subjects.map((subject) => {
    const semesterAverages: Record<SemesterNumber, number | null> = {
      1: null,
      2: null,
      3: null,
      4: null,
      5: null,
      6: null,
    };
    const allScores: number[] = [];
    let passedCount = 0;
    let belowKkmCount = 0;

    for (const sem of SEMESTERS) {
      const semScores: number[] = [];
      for (const stu of students) {
        const rec = gradeMap.get(buildGradeId(stu.id, sem, subject.id));
        if (rec) {
          semScores.push(rec.finalScore);
          allScores.push(rec.finalScore);
          if (rec.finalScore >= subject.kkm) passedCount += 1;
          else belowKkmCount += 1;
        }
      }
      if (semScores.length > 0) {
        semesterAverages[sem] = round2(
          semScores.reduce((a, b) => a + b, 0) / semScores.length,
        );
      }
    }

    const overallAverage =
      allScores.length > 0
        ? round2(allScores.reduce((a, b) => a + b, 0) / allScores.length)
        : null;

    return {
      subject,
      semesterAverages,
      overallAverage,
      overallPredicate:
        overallAverage !== null ? computePredicate(overallAverage, settings) : '—',
      totalGradesCount: allScores.length,
      passedCount,
      belowKkmCount,
    };
  });
}

function autoFitColumns(rows: Array<Array<string | number | null | undefined>>): XLSX.ColInfo[] {
  const maxLens: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      if (!maxLens[idx] || len > maxLens[idx]) maxLens[idx] = len;
    });
  }
  return maxLens.map((len) => ({ wch: Math.min(40, Math.max(10, len + 3)) }));
}

// ------------------------------------------------------------------
// EXCEL EXPORTS (.xlsx via SheetJS)
// ------------------------------------------------------------------
export function exportClassRecapExcel(
  classRoom: ClassRoom | null,
  students: Student[],
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
): number {
  const wb = XLSX.utils.book_new();
  const classLabel = classRoom?.name ?? 'Semua_Kelas';
  const recapRows = buildClassRecapRows(students, subjects, gradeMap, settings);

  // Sheet 1: Rekap Rata-Rata Semester I–VI per Siswa
  const summarySheetData: Array<Array<string | number>> = [
    [settings.schoolName.toUpperCase()],
    [`REKAP NILAI RATA-RATA SEMESTER I – VI | KELAS: ${classLabel} | TA: ${settings.academicYear}`],
    [],
    [
      'No',
      'NIS',
      'NISN',
      'Nama Siswa',
      'L/P',
      'Kelas',
      'Jml Nilai',
      'Sem I',
      'Sem II',
      'Sem III',
      'Sem IV',
      'Sem V',
      'Sem VI',
      'Rata-Rata I–VI',
      'Predikat',
      'Peringkat',
    ],
  ];

  recapRows.forEach((r, idx) => {
    summarySheetData.push([
      idx + 1,
      r.student.nis,
      r.student.nisn || '-',
      r.student.fullName,
      r.student.gender,
      r.student.className,
      r.totalGradesCount,
      r.semesterAverages[1] ?? '',
      r.semesterAverages[2] ?? '',
      r.semesterAverages[3] ?? '',
      r.semesterAverages[4] ?? '',
      r.semesterAverages[5] ?? '',
      r.semesterAverages[6] ?? '',
      r.overallAverage ?? '',
      r.overallPredicate,
      r.rank ?? '',
    ]);
  });

  const wsSummary = XLSX.utils.aoa_to_sheet(summarySheetData);
  wsSummary['!cols'] = autoFitColumns(summarySheetData);
  wsSummary['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 15 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 15 } },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap_I_VI');

  // Sheet 2: Rekap Rata-Rata per Mata Pelajaran (Semester I–VI)
  const subjectRecapRows = buildSubjectRecapRows(students, subjects, gradeMap, settings);
  const subjectSheetData: Array<Array<string | number>> = [
    [settings.schoolName.toUpperCase()],
    [`REKAP NILAI PER MATA PELAJARAN SEMESTER I – VI | KELAS: ${classLabel} | TA: ${settings.academicYear}`],
    [],
    [
      'No',
      'Kode',
      'Mata Pelajaran',
      'Kelompok',
      'KKM',
      'Sem I',
      'Sem II',
      'Sem III',
      'Sem IV',
      'Sem V',
      'Sem VI',
      'Rata-Rata I–VI',
      'Predikat',
      'Tuntas KKM',
      'Di Bawah KKM',
    ],
  ];
  subjectRecapRows.forEach((sr, idx) => {
    subjectSheetData.push([
      idx + 1,
      sr.subject.code,
      sr.subject.name,
      sr.subject.group,
      sr.subject.kkm,
      sr.semesterAverages[1] ?? '',
      sr.semesterAverages[2] ?? '',
      sr.semesterAverages[3] ?? '',
      sr.semesterAverages[4] ?? '',
      sr.semesterAverages[5] ?? '',
      sr.semesterAverages[6] ?? '',
      sr.overallAverage ?? '',
      sr.overallPredicate,
      sr.passedCount,
      sr.belowKkmCount,
    ]);
  });
  const wsSubjectSummary = XLSX.utils.aoa_to_sheet(subjectSheetData);
  wsSubjectSummary['!cols'] = autoFitColumns(subjectSheetData);
  wsSubjectSummary['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 14 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 14 } },
  ];
  XLSX.utils.book_append_sheet(wb, wsSubjectSummary, 'Rekap_Mapel_I_VI');

  // Sheet 2: Detail Lintas Semester (Siswa × Mapel × Sem I–VI)
  const detailData: Array<Array<string | number>> = [
    [
      'NIS',
      'Nama Siswa',
      'Kelas',
      'Kode Mapel',
      'Mata Pelajaran',
      'KKM',
      'Sem I',
      'Sem II',
      'Sem III',
      'Sem IV',
      'Sem V',
      'Sem VI',
      'Rata-Rata I–VI',
      'Predikat',
    ],
  ];

  let exportedCount = 0;
  for (const stu of students) {
    for (const sub of subjects) {
      const vals: Array<string | number> = [];
      const nums: number[] = [];
      for (const sem of SEMESTERS) {
        const rec = gradeMap.get(buildGradeId(stu.id, sem, sub.id));
        if (rec) {
          vals.push(rec.finalScore);
          nums.push(rec.finalScore);
          exportedCount += 1;
        } else {
          vals.push('');
        }
      }
      const avg = nums.length > 0 ? round2(nums.reduce((a, b) => a + b, 0) / nums.length) : null;
      detailData.push([
        stu.nis,
        stu.fullName,
        stu.className,
        sub.code,
        sub.name,
        sub.kkm,
        ...vals,
        avg ?? '',
        avg !== null ? computePredicate(avg, settings) : '—',
      ]);
    }
  }
  const wsDetail = XLSX.utils.aoa_to_sheet(detailData);
  wsDetail['!cols'] = autoFitColumns(detailData);
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail_Lintas_Sem');

  // Sheets 3–8: Leger per Semester (I–VI)
  for (const sem of SEMESTERS) {
    const semData: Array<Array<string | number>> = [
      [`LEGER NILAI SEMESTER ${SEMESTER_ROMAN[sem]} — ${classLabel} (${settings.academicYear})`],
      [],
      [
        'No',
        'NIS',
        'Nama Siswa',
        ...subjects.map((sub) => `${sub.code} (${sub.kkm})`),
        'Total',
        'Rata-Rata',
      ],
    ];
    students.forEach((stu, idx) => {
      const rowScores: Array<string | number> = [];
      let sum = 0;
      let count = 0;
      for (const sub of subjects) {
        const rec = gradeMap.get(buildGradeId(stu.id, sem, sub.id));
        if (rec) {
          rowScores.push(rec.finalScore);
          sum += rec.finalScore;
          count += 1;
        } else {
          rowScores.push('');
        }
      }
      semData.push([
        idx + 1,
        stu.nis,
        stu.fullName,
        ...rowScores,
        count > 0 ? round2(sum) : '',
        count > 0 ? round2(sum / count) : '',
      ]);
    });
    const wsSem = XLSX.utils.aoa_to_sheet(semData);
    wsSem['!cols'] = autoFitColumns(semData);
    XLSX.utils.book_append_sheet(wb, wsSem, `Sem_${SEMESTER_ROMAN[sem]}`);
  }

  // Sheet 9: Master Mapel
  const mapelData: Array<Array<string | number>> = [
    ['Urut', 'Kode', 'Nama Mata Pelajaran', 'Kelompok', 'KKM'],
    ...subjects.map((s) => [s.order, s.code, s.name, s.group, s.kkm]),
  ];
  const wsMapel = XLSX.utils.aoa_to_sheet(mapelData);
  wsMapel['!cols'] = autoFitColumns(mapelData);
  XLSX.utils.book_append_sheet(wb, wsMapel, 'Data_Mapel');

  XLSX.writeFile(wb, `Rekap_Nilai_Semester_I_VI_${safeFilePart(classLabel)}.xlsx`);
  return exportedCount;
}

export function exportStudentTranscriptExcel(
  student: Student,
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
): number {
  const wb = XLSX.utils.book_new();
  const rows: Array<Array<string | number>> = [
    [settings.schoolName.toUpperCase()],
    ['TRANSKRIP REKAP NILAI SEMESTER I – VI'],
    [],
    ['Nama Siswa', student.fullName, '', 'Kelas', student.className],
    ['NIS / NISN', `${student.nis} / ${student.nisn || '-'}`, '', 'Tahun Ajaran', settings.academicYear],
    [],
    ['No', 'Kode', 'Mata Pelajaran', 'KKM', 'Sem I', 'Sem II', 'Sem III', 'Sem IV', 'Sem V', 'Sem VI', 'Rata-Rata', 'Predikat'],
  ];

  let exported = 0;
  subjects.forEach((sub, idx) => {
    const semVals: Array<string | number> = [];
    const nums: number[] = [];
    for (const sem of SEMESTERS) {
      const rec = gradeMap.get(buildGradeId(student.id, sem, sub.id));
      if (rec) {
        semVals.push(rec.finalScore);
        nums.push(rec.finalScore);
        exported += 1;
      } else {
        semVals.push('');
      }
    }
    const avg = nums.length > 0 ? round2(nums.reduce((a, b) => a + b, 0) / nums.length) : null;
    rows.push([
      idx + 1,
      sub.code,
      sub.name,
      sub.kkm,
      ...semVals,
      avg ?? '',
      avg !== null ? computePredicate(avg, settings) : '—',
    ]);
  });

  // Bottom average row per semester
  const semAvgRow: Array<string | number> = ['', '', 'Rata-Rata Semester', ''];
  const allVals: number[] = [];
  for (const sem of SEMESTERS) {
    const vals = subjects
      .map((sub) => gradeMap.get(buildGradeId(student.id, sem, sub.id))?.finalScore)
      .filter((v): v is number => v !== undefined);
    vals.forEach((v) => allVals.push(v));
    semAvgRow.push(vals.length > 0 ? round2(vals.reduce((a, b) => a + b, 0) / vals.length) : '');
  }
  const grandAvg = allVals.length > 0 ? round2(allVals.reduce((a, b) => a + b, 0) / allVals.length) : null;
  semAvgRow.push(grandAvg ?? '', grandAvg !== null ? computePredicate(grandAvg, settings) : '—');
  rows.push(semAvgRow);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = autoFitColumns(rows);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 11 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 11 } },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Transkrip_I_VI');

  XLSX.writeFile(wb, `Transkrip_I_VI_${safeFilePart(student.nis)}_${safeFilePart(student.fullName)}.xlsx`);
  return exported;
}

export function exportSubjectRecapExcel(
  subject: Subject,
  classRoom: ClassRoom | null,
  students: Student[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
): number {
  const wb = XLSX.utils.book_new();
  const classLabel = classRoom?.name ?? 'Semua_Kelas';
  const rows: Array<Array<string | number>> = [
    [settings.schoolName.toUpperCase()],
    [`REKAP NILAI MATA PELAJARAN: ${subject.name.toUpperCase()} (${subject.code}) | KKM: ${subject.kkm}`],
    [`KELAS: ${classLabel} | KELOMPOK: ${subject.group} | TAHUN AJARAN: ${settings.academicYear}`],
    [],
    ['No', 'NIS', 'Nama Siswa', 'Kelas', 'Sem I', 'Sem II', 'Sem III', 'Sem IV', 'Sem V', 'Sem VI', 'Rata-Rata', 'Predikat', 'Status KKM'],
  ];

  let exported = 0;
  const semBuckets: Record<SemesterNumber, number[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  const allVals: number[] = [];

  students.forEach((stu, idx) => {
    const semCells: Array<string | number> = [];
    const stuVals: number[] = [];
    for (const sem of SEMESTERS) {
      const rec = gradeMap.get(buildGradeId(stu.id, sem, subject.id));
      if (rec) {
        semCells.push(rec.finalScore);
        stuVals.push(rec.finalScore);
        semBuckets[sem].push(rec.finalScore);
        allVals.push(rec.finalScore);
        exported += 1;
      } else {
        semCells.push('');
      }
    }
    const avg = stuVals.length > 0 ? round2(stuVals.reduce((a, b) => a + b, 0) / stuVals.length) : null;
    rows.push([
      idx + 1,
      stu.nis,
      stu.fullName,
      stu.className,
      ...semCells,
      avg ?? '',
      avg !== null ? computePredicate(avg, settings) : '—',
      avg === null ? '—' : avg >= subject.kkm ? 'Tuntas' : 'Belum Tuntas',
    ]);
  });

  const footerAvgs = SEMESTERS.map((s) =>
    semBuckets[s].length > 0
      ? round2(semBuckets[s].reduce((a, b) => a + b, 0) / semBuckets[s].length)
      : '',
  );
  const grandAvg = allVals.length > 0 ? round2(allVals.reduce((a, b) => a + b, 0) / allVals.length) : null;
  rows.push([
    '',
    '',
    'Rata-Rata Kelas',
    '',
    ...footerAvgs,
    grandAvg ?? '',
    grandAvg !== null ? computePredicate(grandAvg, settings) : '—',
    grandAvg === null ? '—' : grandAvg >= subject.kkm ? 'Tuntas' : 'Belum Tuntas',
  ]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = autoFitColumns(rows);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 12 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 12 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 12 } },
  ];
  XLSX.utils.book_append_sheet(wb, ws, `Mapel_${safeFilePart(subject.code).slice(0, 20)}`);
  XLSX.writeFile(
    wb,
    `Rekap_Mapel_${safeFilePart(subject.code)}_${safeFilePart(classLabel)}_I_VI.xlsx`,
  );
  return exported;
}

// ------------------------------------------------------------------
// WORD EXPORTS (.doc — Word-compatible formatted document)
// ------------------------------------------------------------------
function wrapWordHtml(title: string, orientation: 'portrait' | 'landscape', bodyHtml: string): string {
  const pageSize = orientation === 'landscape' ? '29.7cm 21cm' : '21cm 29.7cm';
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:w="urn:schemas-microsoft-com:office:word"
xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: ${pageSize}; margin: 1.5cm; }
  body { font-family: "Calibri", "Arial", sans-serif; color: #0f172a; font-size: 10pt; }
  .kop { text-align: center; border-bottom: 2px solid #0f3d5e; padding-bottom: 8px; margin-bottom: 14px; }
  .kop h1 { margin: 0; font-size: 14pt; color: #0f3d5e; letter-spacing: 0.4px; }
  .kop p { margin: 3px 0 0 0; font-size: 9.5pt; color: #334155; }
  .meta { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9.5pt; }
  .meta td { padding: 2px 4px; border: none; vertical-align: top; }
  table.data { width: 100%; border-collapse: collapse; font-size: 9pt; }
  table.data th { background-color: #0f3d5e; color: #ffffff; border: 1px solid #0f3d5e; padding: 6px 5px; font-weight: bold; }
  table.data td { border: 1px solid #94a3b8; padding: 5px; }
  table.data tr.alt td { background-color: #f8fafc; }
  table.data tr.total td { background-color: #e2e8f0; font-weight: bold; }
  .num { text-align: right; }
  .ctr { text-align: center; }
  .low { color: #b91c1c; font-weight: bold; }
  .sign { width: 100%; margin-top: 28px; border-collapse: collapse; font-size: 9.5pt; }
  .sign td { width: 50%; text-align: center; vertical-align: top; border: none; padding: 4px; }
  .note { margin-top: 10px; font-size: 8.5pt; color: #475569; }
  .sec-title { margin: 18px 0 6px 0; font-size: 10.5pt; font-weight: bold; color: #0f3d5e; }
  .page-break { page-break-before: always; }
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

function buildWordKopHtml(
  settings: AppSettings,
  subtitle: string,
  schoolLogoUrl?: string | null,
): string {
  const safeLogo = schoolLogoUrl && isSafeLogoDataUrl(schoolLogoUrl) ? schoolLogoUrl : '';
  const addrParts = [settings.schoolAddress, settings.schoolCity].filter(Boolean).join(', ');
  const contactParts = [
    settings.schoolPhone ? `Telp. ${settings.schoolPhone}` : '',
    settings.schoolEmail ? `Email: ${settings.schoolEmail}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const textBlock = `
    <h1 style="margin:0;font-size:14pt;color:#0f3d5e;letter-spacing:0.4px;">${escapeHtml(settings.schoolName.toUpperCase())}</h1>
    ${settings.schoolNpsn ? `<p style="margin:2px 0 0 0;font-size:8.5pt;color:#334155;">NPSN: ${escapeHtml(settings.schoolNpsn)}</p>` : ''}
    ${addrParts ? `<p style="margin:2px 0 0 0;font-size:8.5pt;color:#334155;">${escapeHtml(addrParts)}</p>` : ''}
    ${contactParts ? `<p style="margin:2px 0 0 0;font-size:8pt;color:#475569;">${escapeHtml(contactParts)}</p>` : ''}
    <p style="margin:5px 0 0 0;font-size:9.5pt;font-weight:bold;color:#0f172a;">${escapeHtml(subtitle)}</p>
  `;

  if (!safeLogo) {
    return `<div class="kop">${textBlock}</div>`;
  }

  return `<table style="width:100%;border-collapse:collapse;border-bottom:2px solid #0f3d5e;margin-bottom:14px;">
    <tr>
      <td style="width:74px;padding:0 10px 8px 0;vertical-align:middle;border:none;">
        <img src="${safeLogo}" alt="Logo Sekolah" width="64" height="64" style="width:64px;height:64px;object-fit:contain;" />
      </td>
      <td style="text-align:center;padding:0 74px 8px 0;vertical-align:middle;border:none;">
        ${textBlock}
      </td>
    </tr>
  </table>`;
}

export function exportClassRecapWord(
  classRoom: ClassRoom | null,
  students: Student[],
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
  schoolLogoUrl?: string | null,
): number {
  const classLabel = classRoom?.name ?? 'Semua Kelas';
  const rows = buildClassRecapRows(students, subjects, gradeMap, settings);
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const bodyRows = rows
    .map((r, idx) => {
      const cells = SEMESTERS.map((s) => {
        const v = r.semesterAverages[s];
        return `<td class="num">${v !== null ? v.toFixed(1) : '—'}</td>`;
      }).join('');
      return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
        <td class="ctr">${idx + 1}</td>
        <td class="ctr">${escapeHtml(r.student.nis)}</td>
        <td>${escapeHtml(r.student.fullName)}</td>
        <td class="ctr">${escapeHtml(r.student.gender)}</td>
        <td class="ctr">${escapeHtml(r.student.className)}</td>
        ${cells}
        <td class="num"><strong>${r.overallAverage !== null ? r.overallAverage.toFixed(2) : '—'}</strong></td>
        <td class="ctr"><strong>${escapeHtml(r.overallPredicate)}</strong></td>
        <td class="ctr">${r.rank ?? '—'}</td>
      </tr>`;
    })
    .join('');

  const avgCols = SEMESTERS.map((s) => {
    const vals = rows.map((r) => r.semesterAverages[s]).filter((v): v is number => v !== null);
    const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return `<td class="num">${avg !== null ? avg.toFixed(1) : '—'}</td>`;
  }).join('');

  const allAvgs = rows.map((r) => r.overallAverage).filter((v): v is number => v !== null);
  const grandAvg = allAvgs.length > 0 ? allAvgs.reduce((a, b) => a + b, 0) / allAvgs.length : null;

  const subjectRows = buildSubjectRecapRows(students, subjects, gradeMap, settings);
  const subjectBodyRows = subjectRows
    .map((sr, idx) => {
      const cells = SEMESTERS.map((s) => {
        const v = sr.semesterAverages[s];
        const low = v !== null && v < sr.subject.kkm;
        return `<td class="num${low ? ' low' : ''}">${v !== null ? v.toFixed(1) : '—'}</td>`;
      }).join('');
      return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
        <td class="ctr">${idx + 1}</td>
        <td class="ctr">${escapeHtml(sr.subject.code)}</td>
        <td>${escapeHtml(sr.subject.name)}</td>
        <td class="ctr">${escapeHtml(sr.subject.group)}</td>
        <td class="ctr">${sr.subject.kkm}</td>
        ${cells}
        <td class="num"><strong>${sr.overallAverage !== null ? sr.overallAverage.toFixed(2) : '—'}</strong></td>
        <td class="ctr"><strong>${escapeHtml(sr.overallPredicate)}</strong></td>
        <td class="ctr">${sr.passedCount} / ${sr.belowKkmCount}</td>
      </tr>`;
    })
    .join('');

  const detailBodyRows: string[] = [];
  let detailIdx = 0;
  for (const stu of students) {
    for (const sub of subjects) {
      const nums: number[] = [];
      const semCells = SEMESTERS.map((s) => {
        const rec = gradeMap.get(buildGradeId(stu.id, s, sub.id));
        if (rec) {
          nums.push(rec.finalScore);
          const low = rec.finalScore < sub.kkm;
          return `<td class="num${low ? ' low' : ''}">${rec.finalScore.toFixed(1)}</td>`;
        }
        return `<td class="num">—</td>`;
      }).join('');
      const avg = nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
      detailBodyRows.push(`<tr class="${detailIdx % 2 === 1 ? 'alt' : ''}">
        <td class="ctr">${escapeHtml(stu.nis)}</td>
        <td>${escapeHtml(stu.fullName)}</td>
        <td class="ctr">${escapeHtml(sub.code)}</td>
        <td>${escapeHtml(sub.name)}</td>
        <td class="ctr">${sub.kkm}</td>
        ${semCells}
        <td class="num"><strong>${avg !== null ? avg.toFixed(2) : '—'}</strong></td>
        <td class="ctr"><strong>${avg !== null ? computePredicate(avg, settings) : '—'}</strong></td>
      </tr>`);
      detailIdx += 1;
    }
  }

  const html = wrapWordHtml(
    `Rekap Nilai Semester I-VI - ${classLabel}`,
    'landscape',
    `
    ${buildWordKopHtml(settings, 'REKAPITULASI NILAI SEMESTER I – VI (BESERTA MATA PELAJARAN)', schoolLogoUrl)}
    <table class="meta">
      <tr>
        <td style="width:15%"><strong>Kelas</strong></td>
        <td style="width:35%">: ${escapeHtml(classLabel)}</td>
        <td style="width:18%"><strong>Tahun Ajaran</strong></td>
        <td style="width:32%">: ${escapeHtml(settings.academicYear)}</td>
      </tr>
      <tr>
        <td><strong>Wali Kelas</strong></td>
        <td>: ${escapeHtml(classRoom?.homeroomTeacherName || '—')}</td>
        <td><strong>Jumlah Siswa / Mapel</strong></td>
        <td>: ${students.length} siswa / ${subjects.length} mapel</td>
      </tr>
    </table>
    <p class="sec-title">A. Rekapitulasi Nilai Rata-Rata Siswa (Semester I–VI)</p>
    <table class="data">
      <thead>
        <tr>
          <th style="width:32px">No</th>
          <th style="width:68px">NIS</th>
          <th>Nama Lengkap Siswa</th>
          <th style="width:32px">L/P</th>
          <th style="width:76px">Kelas</th>
          <th style="width:52px">Sem I</th>
          <th style="width:52px">Sem II</th>
          <th style="width:52px">Sem III</th>
          <th style="width:52px">Sem IV</th>
          <th style="width:52px">Sem V</th>
          <th style="width:52px">Sem VI</th>
          <th style="width:72px">Rata-Rata</th>
          <th style="width:48px">Pred.</th>
          <th style="width:48px">Rank</th>
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
        <tr class="total">
          <td colspan="5">Rata-Rata Kelas</td>
          ${avgCols}
          <td class="num">${grandAvg !== null ? grandAvg.toFixed(2) : '—'}</td>
          <td class="ctr">${grandAvg !== null ? computePredicate(grandAvg, settings) : '—'}</td>
          <td class="ctr">—</td>
        </tr>
      </tbody>
    </table>

    <p class="sec-title">B. Rekapitulasi Rata-Rata per Mata Pelajaran (Semester I–VI)</p>
    <table class="data">
      <thead>
        <tr>
          <th style="width:30px">No</th>
          <th style="width:54px">Kode</th>
          <th>Mata Pelajaran</th>
          <th style="width:84px">Kelompok</th>
          <th style="width:40px">KKM</th>
          <th style="width:48px">Sem I</th>
          <th style="width:48px">Sem II</th>
          <th style="width:48px">Sem III</th>
          <th style="width:48px">Sem IV</th>
          <th style="width:48px">Sem V</th>
          <th style="width:48px">Sem VI</th>
          <th style="width:64px">Rata-Rata</th>
          <th style="width:44px">Pred.</th>
          <th style="width:74px">Tuntas / &lt;KKM</th>
        </tr>
      </thead>
      <tbody>
        ${subjectBodyRows || '<tr><td colspan="14" class="ctr">Belum ada mata pelajaran terdaftar.</td></tr>'}
      </tbody>
    </table>

    ${
      detailBodyRows.length > 0
        ? `<div class="page-break"></div>
    <p class="sec-title">C. Rincian Nilai Siswa per Mata Pelajaran (Semester I–VI)</p>
    <table class="data">
      <thead>
        <tr>
          <th style="width:60px">NIS</th>
          <th>Nama Siswa</th>
          <th style="width:48px">Kode</th>
          <th>Mata Pelajaran</th>
          <th style="width:36px">KKM</th>
          <th style="width:44px">Sem I</th>
          <th style="width:44px">Sem II</th>
          <th style="width:44px">Sem III</th>
          <th style="width:44px">Sem IV</th>
          <th style="width:44px">Sem V</th>
          <th style="width:44px">Sem VI</th>
          <th style="width:58px">Rata-Rata</th>
          <th style="width:40px">Pred.</th>
        </tr>
      </thead>
      <tbody>
        ${detailBodyRows.join('')}
      </tbody>
    </table>`
        : ''
    }

    <p class="note">
      Bobot penilaian: Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%.
      Kriteria predikat: A (&ge;${settings.predicateA}), B (&ge;${settings.predicateB}), C (&ge;${settings.predicateC}), D (&lt;${settings.predicateC}).
      Nilai berwarna merah menandakan capaian di bawah KKM mata pelajaran.
    </p>
    <table class="sign">
      <tr>
        <td>
          Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/>
          <strong>${escapeHtml(settings.headmasterName || '( ________________________ )')}</strong><br/>
          ${settings.headmasterNip ? `NIP. ${escapeHtml(settings.headmasterNip)}` : ''}
        </td>
        <td>
          ${escapeHtml(printDate)}<br/>Wali Kelas<br/><br/><br/><br/>
          <strong>${escapeHtml(classRoom?.homeroomTeacherName || '( ________________________ )')}</strong>
        </td>
      </tr>
    </table>
    `,
  );

  const blob = new Blob(['\uFEFF', html], { type: 'application/msword;charset=utf-8' });
  triggerBlobDownload(blob, `Rekap_Nilai_Semester_I_VI_${safeFilePart(classLabel)}.doc`);
  return rows.reduce((acc, r) => acc + r.totalGradesCount, 0);
}

export function exportStudentTranscriptWord(
  student: Student,
  classRoom: ClassRoom | null,
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
  schoolLogoUrl?: string | null,
): number {
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  let totalGrades = 0;
  const bodyRows = subjects
    .map((sub, idx) => {
      const nums: number[] = [];
      const semCells = SEMESTERS.map((sem) => {
        const rec = gradeMap.get(buildGradeId(student.id, sem, sub.id));
        if (rec) {
          nums.push(rec.finalScore);
          totalGrades += 1;
          const isLow = rec.finalScore < sub.kkm;
          return `<td class="num${isLow ? ' low' : ''}">${rec.finalScore.toFixed(1)}</td>`;
        }
        return `<td class="num">—</td>`;
      }).join('');
      const avg = nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
      return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
        <td class="ctr">${idx + 1}</td>
        <td class="ctr">${escapeHtml(sub.code)}</td>
        <td>${escapeHtml(sub.name)}</td>
        <td class="ctr">${sub.kkm}</td>
        ${semCells}
        <td class="num"><strong>${avg !== null ? avg.toFixed(2) : '—'}</strong></td>
        <td class="ctr"><strong>${avg !== null ? computePredicate(avg, settings) : '—'}</strong></td>
      </tr>`;
    })
    .join('');

  const allVals: number[] = [];
  const avgCells = SEMESTERS.map((sem) => {
    const vals = subjects
      .map((sub) => gradeMap.get(buildGradeId(student.id, sem, sub.id))?.finalScore)
      .filter((v): v is number => v !== undefined);
    vals.forEach((v) => allVals.push(v));
    const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return `<td class="num">${avg !== null ? avg.toFixed(1) : '—'}</td>`;
  }).join('');
  const grandAvg = allVals.length > 0 ? allVals.reduce((a, b) => a + b, 0) / allVals.length : null;

  const html = wrapWordHtml(
    `Transkrip Semester I-VI - ${student.fullName}`,
    'portrait',
    `
    ${buildWordKopHtml(settings, 'TRANSKRIP REKAP NILAI SEMESTER I – VI', schoolLogoUrl)}
    <table class="meta">
      <tr>
        <td style="width:18%"><strong>Nama Siswa</strong></td>
        <td style="width:36%">: ${escapeHtml(student.fullName)}</td>
        <td style="width:18%"><strong>Kelas</strong></td>
        <td style="width:28%">: ${escapeHtml(student.className)}</td>
      </tr>
      <tr>
        <td><strong>NIS / NISN</strong></td>
        <td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn || '—')}</td>
        <td><strong>Tahun Ajaran</strong></td>
        <td>: ${escapeHtml(settings.academicYear)}</td>
      </tr>
      <tr>
        <td><strong>Jenis Kelamin</strong></td>
        <td>: ${student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</td>
        <td><strong>Angkatan</strong></td>
        <td>: ${escapeHtml(student.entryYear || '—')}</td>
      </tr>
    </table>
    <table class="data">
      <thead>
        <tr>
          <th style="width:28px">No</th>
          <th style="width:48px">Kode</th>
          <th>Mata Pelajaran</th>
          <th style="width:38px">KKM</th>
          <th style="width:44px">Sem I</th>
          <th style="width:44px">Sem II</th>
          <th style="width:44px">Sem III</th>
          <th style="width:44px">Sem IV</th>
          <th style="width:44px">Sem V</th>
          <th style="width:44px">Sem VI</th>
          <th style="width:58px">Rata-Rata</th>
          <th style="width:42px">Pred.</th>
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
        <tr class="total">
          <td colspan="4">Rata-Rata Semester</td>
          ${avgCells}
          <td class="num">${grandAvg !== null ? grandAvg.toFixed(2) : '—'}</td>
          <td class="ctr">${grandAvg !== null ? computePredicate(grandAvg, settings) : '—'}</td>
        </tr>
      </tbody>
    </table>
    <p class="note">
      Bobot: Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%.
      Nilai merah menandakan capaian di bawah KKM mata pelajaran.
    </p>
    <table class="sign">
      <tr>
        <td>
          Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/>
          <strong>${escapeHtml(settings.headmasterName || '( ________________________ )')}</strong><br/>
          ${settings.headmasterNip ? `NIP. ${escapeHtml(settings.headmasterNip)}` : ''}
        </td>
        <td>
          ${escapeHtml(printDate)}<br/>Wali Kelas<br/><br/><br/><br/>
          <strong>${escapeHtml(classRoom?.homeroomTeacherName || '( ________________________ )')}</strong>
        </td>
      </tr>
    </table>
    `,
  );

  const blob = new Blob(['\uFEFF', html], { type: 'application/msword;charset=utf-8' });
  triggerBlobDownload(
    blob,
    `Transkrip_I_VI_${safeFilePart(student.nis)}_${safeFilePart(student.fullName)}.doc`,
  );
  return totalGrades;
}

export function exportSubjectRecapWord(
  subject: Subject,
  classRoom: ClassRoom | null,
  students: Student[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
  schoolLogoUrl?: string | null,
): number {
  const classLabel = classRoom?.name ?? 'Semua Kelas';
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  let totalGrades = 0;
  const semBuckets: Record<SemesterNumber, number[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  const allVals: number[] = [];

  const bodyRows = students
    .map((stu, idx) => {
      const stuVals: number[] = [];
      const semCells = SEMESTERS.map((sem) => {
        const rec = gradeMap.get(buildGradeId(stu.id, sem, subject.id));
        if (rec) {
          stuVals.push(rec.finalScore);
          semBuckets[sem].push(rec.finalScore);
          allVals.push(rec.finalScore);
          totalGrades += 1;
          const isLow = rec.finalScore < subject.kkm;
          return `<td class="num${isLow ? ' low' : ''}">${rec.finalScore.toFixed(1)}</td>`;
        }
        return `<td class="num">—</td>`;
      }).join('');
      const avg = stuVals.length > 0 ? stuVals.reduce((a, b) => a + b, 0) / stuVals.length : null;
      const status = avg === null ? '—' : avg >= subject.kkm ? 'Tuntas' : 'Belum Tuntas';
      return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
        <td class="ctr">${idx + 1}</td>
        <td class="ctr">${escapeHtml(stu.nis)}</td>
        <td>${escapeHtml(stu.fullName)}</td>
        <td class="ctr">${escapeHtml(stu.className)}</td>
        ${semCells}
        <td class="num"><strong>${avg !== null ? avg.toFixed(2) : '—'}</strong></td>
        <td class="ctr"><strong>${avg !== null ? computePredicate(avg, settings) : '—'}</strong></td>
        <td class="ctr">${status}</td>
      </tr>`;
    })
    .join('');

  const avgCells = SEMESTERS.map((sem) => {
    const vals = semBuckets[sem];
    const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return `<td class="num">${avg !== null ? avg.toFixed(1) : '—'}</td>`;
  }).join('');
  const grandAvg = allVals.length > 0 ? allVals.reduce((a, b) => a + b, 0) / allVals.length : null;

  const html = wrapWordHtml(
    `Rekap Mapel ${subject.name} - Semester I-VI`,
    'landscape',
    `
    ${buildWordKopHtml(settings, 'REKAPITULASI NILAI MATA PELAJARAN SEMESTER I – VI', schoolLogoUrl)}
    <table class="meta">
      <tr>
        <td style="width:16%"><strong>Mata Pelajaran</strong></td>
        <td style="width:36%">: ${escapeHtml(subject.name)} (${escapeHtml(subject.code)})</td>
        <td style="width:16%"><strong>Kelas</strong></td>
        <td style="width:32%">: ${escapeHtml(classLabel)}</td>
      </tr>
      <tr>
        <td><strong>Kelompok / KKM</strong></td>
        <td>: ${escapeHtml(subject.group)} / KKM ${subject.kkm}</td>
        <td><strong>Tahun Ajaran</strong></td>
        <td>: ${escapeHtml(settings.academicYear)}</td>
      </tr>
    </table>
    <table class="data">
      <thead>
        <tr>
          <th style="width:30px">No</th>
          <th style="width:66px">NIS</th>
          <th>Nama Lengkap Siswa</th>
          <th style="width:74px">Kelas</th>
          <th style="width:48px">Sem I</th>
          <th style="width:48px">Sem II</th>
          <th style="width:48px">Sem III</th>
          <th style="width:48px">Sem IV</th>
          <th style="width:48px">Sem V</th>
          <th style="width:48px">Sem VI</th>
          <th style="width:66px">Rata-Rata</th>
          <th style="width:44px">Pred.</th>
          <th style="width:78px">Ketuntasan</th>
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
        <tr class="total">
          <td colspan="4">Rata-Rata Kelas</td>
          ${avgCells}
          <td class="num">${grandAvg !== null ? grandAvg.toFixed(2) : '—'}</td>
          <td class="ctr">${grandAvg !== null ? computePredicate(grandAvg, settings) : '—'}</td>
          <td class="ctr">${grandAvg === null ? '—' : grandAvg >= subject.kkm ? 'Tuntas' : 'Belum'}</td>
        </tr>
      </tbody>
    </table>
    <p class="note">
      Bobot penilaian: Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%.
      Nilai merah menandakan capaian di bawah KKM (${subject.kkm}).
    </p>
    <table class="sign">
      <tr>
        <td>
          Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/>
          <strong>${escapeHtml(settings.headmasterName || '( ________________________ )')}</strong><br/>
          ${settings.headmasterNip ? `NIP. ${escapeHtml(settings.headmasterNip)}` : ''}
        </td>
        <td>
          ${escapeHtml(printDate)}<br/>Guru Mata Pelajaran / Wali Kelas<br/><br/><br/><br/>
          <strong>${escapeHtml(classRoom?.homeroomTeacherName || '( ________________________ )')}</strong>
        </td>
      </tr>
    </table>
    `,
  );

  const blob = new Blob(['\uFEFF', html], { type: 'application/msword;charset=utf-8' });
  triggerBlobDownload(
    blob,
    `Rekap_Mapel_${safeFilePart(subject.code)}_${safeFilePart(classLabel)}_I_VI.doc`,
  );
  return totalGrades;
}
