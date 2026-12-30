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
import {
  buildClassRecapRows,
  buildSubjectRecapRows,
  escapeHtml,
  safeFilePart,
  triggerBlobDownload,
} from './reportExport';
import { isSafeLogoDataUrl } from './staffCrypto';

function formatPrintDate(city?: string): string {
  const dateStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return city?.trim() ? `${city.trim()}, ${dateStr}` : dateStr;
}

function formatNum(val: number | null | undefined, digits = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(digits);
}

function wrapPrintHtml(
  title: string,
  orientation: 'portrait' | 'landscape',
  bodyHtml: string,
): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  @page {
    size: A4 ${orientation};
    margin: 12mm 14mm;
  }
  * {
    box-sizing: border-box;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #0f172a;
    font-family: "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif;
    font-size: 9.5pt;
    line-height: 1.4;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet {
    width: 100%;
    padding: 16px 20px;
  }
  @media screen {
    body {
      background: #e2e8f0;
      padding: 20px 12px;
    }
    .sheet {
      max-width: ${orientation === 'landscape' ? '1080px' : '780px'};
      margin: 0 auto;
      background: #ffffff;
      box-shadow: 0 4px 20px rgba(15, 23, 42, 0.12);
      border-radius: 6px;
      padding: 28px 32px;
    }
  }
  @media print {
    .sheet {
      padding: 0;
      box-shadow: none;
      max-width: none;
    }
  }
  .kop {
    display: flex;
    align-items: center;
    gap: 14px;
    border-bottom: 2.5px solid #0f3d5e;
    padding-bottom: 10px;
    margin-bottom: 14px;
  }
  .kop-logo {
    width: 58px;
    height: 58px;
    object-fit: contain;
    flex-shrink: 0;
  }
  .kop-text {
    flex: 1;
    text-align: center;
  }
  .kop-spacer {
    width: 58px;
    flex-shrink: 0;
  }
  .kop h1 {
    margin: 0;
    font-size: 14pt;
    font-weight: 700;
    color: #0f3d5e;
    letter-spacing: 0.3px;
    text-transform: uppercase;
  }
  .kop .sub-info {
    margin: 2px 0 0 0;
    font-size: 8.5pt;
    color: #334155;
  }
  .kop .doc-title {
    margin: 6px 0 0 0;
    font-size: 9.5pt;
    font-weight: 700;
    color: #0f172a;
    text-transform: uppercase;
  }
  .meta {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 12px;
    font-size: 8.8pt;
  }
  .meta td {
    padding: 2px 4px;
    border: none;
    vertical-align: top;
  }
  .sec-title {
    margin: 14px 0 6px 0;
    font-size: 9.8pt;
    font-weight: 700;
    color: #0f3d5e;
  }
  table.data {
    width: 100%;
    border-collapse: collapse;
    font-size: 8.2pt;
  }
  table.data thead {
    display: table-header-group;
  }
  table.data tr {
    page-break-inside: avoid;
    break-inside: avoid;
  }
  table.data th {
    background-color: #0f3d5e;
    color: #ffffff;
    border: 1px solid #0f3d5e;
    padding: 5px 4px;
    font-weight: 600;
    text-align: center;
  }
  table.data th.left {
    text-align: left;
  }
  table.data td {
    border: 1px solid #94a3b8;
    padding: 4px 5px;
    vertical-align: middle;
  }
  table.data tr.alt td {
    background-color: #f8fafc;
  }
  table.data tr.total td {
    background-color: #e2e8f0;
    font-weight: 700;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-family: "IBM Plex Mono", ui-monospace, Menlo, monospace;
    font-size: 8pt;
  }
  .ctr {
    text-align: center;
  }
  .mono {
    font-family: "IBM Plex Mono", ui-monospace, Menlo, monospace;
    font-variant-numeric: tabular-nums;
    font-size: 8pt;
  }
  .low {
    color: #b91c1c;
    font-weight: 700;
  }
  .ok {
    color: #047857;
    font-weight: 600;
  }
  .note {
    margin: 10px 0 0 0;
    font-size: 8pt;
    color: #475569;
  }
  .sign {
    width: 100%;
    margin-top: 26px;
    border-collapse: collapse;
    font-size: 9pt;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .sign td {
    width: 50%;
    text-align: center;
    vertical-align: top;
    border: none;
    padding: 4px 16px;
  }
  .sign .space {
    height: 54px;
  }
  .sign .name {
    font-weight: 700;
    text-decoration: underline;
  }
  .page-break {
    page-break-before: always;
    break-before: page;
  }
</style>
</head>
<body>
  <div class="sheet">
    ${bodyHtml}
  </div>
</body>
</html>`;
}

function buildKopHtml(
  settings: AppSettings,
  subtitle: string,
  schoolLogoUrl?: string | null,
): string {
  const safeLogo = schoolLogoUrl && isSafeLogoDataUrl(schoolLogoUrl) ? schoolLogoUrl : '';
  const addrParts = [settings.schoolAddress, settings.schoolCity].filter(Boolean).join(', ');
  const contactParts = [
    settings.schoolNpsn ? `NPSN: ${settings.schoolNpsn}` : '',
    settings.schoolPhone ? `Telp. ${settings.schoolPhone}` : '',
    settings.schoolEmail ? `Email: ${settings.schoolEmail}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return `<div class="kop">
    ${safeLogo ? `<img src="${safeLogo}" alt="Logo Sekolah" class="kop-logo" />` : ''}
    <div class="kop-text">
      <h1>${escapeHtml(settings.schoolName)}</h1>
      ${addrParts ? `<p class="sub-info">${escapeHtml(addrParts)}</p>` : ''}
      ${contactParts ? `<p class="sub-info">${escapeHtml(contactParts)}</p>` : ''}
      <p class="doc-title">${escapeHtml(subtitle)}</p>
    </div>
    ${safeLogo ? `<div class="kop-spacer"></div>` : ''}
  </div>`;
}

function buildSignatureHtml(
  settings: AppSettings,
  rightRoleLabel: string,
  rightName?: string | null,
): string {
  return `<table class="sign">
    <tr>
      <td>
        Mengetahui,<br/>Kepala Sekolah
        <div class="space"></div>
        <div class="name">${escapeHtml(settings.headmasterName || '( ________________________ )')}</div>
        ${settings.headmasterNip ? `<div>NIP. ${escapeHtml(settings.headmasterNip)}</div>` : ''}
      </td>
      <td>
        ${escapeHtml(formatPrintDate(settings.schoolCity))}<br/>${escapeHtml(rightRoleLabel)}
        <div class="space"></div>
        <div class="name">${escapeHtml(rightName || '( ________________________ )')}</div>
      </td>
    </tr>
  </table>`;
}

export function buildRecapClassPrintHtml(
  classRoom: ClassRoom | null,
  students: Student[],
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
  schoolLogoUrl?: string | null,
): string {
  const classLabel = classRoom?.name ?? 'Semua Kelas';
  const rows = buildClassRecapRows(students, subjects, gradeMap, settings);
  const subjectRows = buildSubjectRecapRows(students, subjects, gradeMap, settings);

  const studentBody = rows.length
    ? rows
        .map((r, idx) => {
          const semCells = SEMESTERS.map(
            (s) => `<td class="num">${formatNum(r.semesterAverages[s], 1)}</td>`,
          ).join('');
          return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
            <td class="ctr mono">${idx + 1}</td>
            <td class="ctr mono">${escapeHtml(r.student.nis)}</td>
            <td>${escapeHtml(r.student.fullName)}</td>
            <td class="ctr">${escapeHtml(r.student.className)}</td>
            <td class="ctr mono">${r.totalGradesCount}</td>
            ${semCells}
            <td class="num"><strong>${formatNum(r.overallAverage, 2)}</strong></td>
            <td class="ctr mono"><strong>${escapeHtml(r.overallPredicate)}</strong></td>
            <td class="ctr mono">${r.rank ?? '—'}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="14" class="ctr">Belum ada data siswa atau nilai untuk direkap.</td></tr>`;

  const avgCols = SEMESTERS.map((s) => {
    const vals = rows.map((r) => r.semesterAverages[s]).filter((v): v is number => v !== null);
    const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return `<td class="num">${formatNum(avg, 1)}</td>`;
  }).join('');
  const allAvgs = rows.map((r) => r.overallAverage).filter((v): v is number => v !== null);
  const grandAvg = allAvgs.length > 0 ? allAvgs.reduce((a, b) => a + b, 0) / allAvgs.length : null;

  const subjectBody = subjectRows.length
    ? subjectRows
        .map((sr, idx) => {
          const semCells = SEMESTERS.map((s) => {
            const v = sr.semesterAverages[s];
            const low = v !== null && v < sr.subject.kkm;
            return `<td class="num${low ? ' low' : ''}">${formatNum(v, 1)}</td>`;
          }).join('');
          return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
            <td class="ctr mono">${idx + 1}</td>
            <td class="ctr mono">${escapeHtml(sr.subject.code)}</td>
            <td>${escapeHtml(sr.subject.name)}</td>
            <td class="ctr">${escapeHtml(sr.subject.group)}</td>
            <td class="ctr mono">${sr.subject.kkm}</td>
            ${semCells}
            <td class="num"><strong>${formatNum(sr.overallAverage, 2)}</strong></td>
            <td class="ctr mono"><strong>${escapeHtml(sr.overallPredicate)}</strong></td>
            <td class="ctr mono">${sr.passedCount} / ${sr.belowKkmCount}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="14" class="ctr">Belum ada mata pelajaran terdaftar.</td></tr>`;

  const body = `
    ${buildKopHtml(settings, 'Rekapitulasi Nilai Semester I – VI (Beserta Mata Pelajaran)', schoolLogoUrl)}
    <table class="meta">
      <tr>
        <td style="width:14%"><strong>Kelas</strong></td>
        <td style="width:36%">: ${escapeHtml(classLabel)}</td>
        <td style="width:18%"><strong>Tahun Ajaran</strong></td>
        <td style="width:32%">: ${escapeHtml(settings.academicYear)}</td>
      </tr>
      <tr>
        <td><strong>Wali Kelas</strong></td>
        <td>: ${escapeHtml(classRoom?.homeroomTeacherName || '—')}</td>
        <td><strong>Jumlah Data</strong></td>
        <td>: ${students.length} siswa · ${subjects.length} mata pelajaran</td>
      </tr>
    </table>

    <p class="sec-title">A. Rekapitulasi Nilai Rata-Rata Siswa (Semester I–VI)</p>
    <table class="data">
      <thead>
        <tr>
          <th style="width:28px">No</th>
          <th style="width:68px">NIS</th>
          <th class="left">Nama Siswa</th>
          <th style="width:70px">Kelas</th>
          <th style="width:42px">Nilai</th>
          <th style="width:46px">Sem I</th>
          <th style="width:46px">Sem II</th>
          <th style="width:46px">Sem III</th>
          <th style="width:46px">Sem IV</th>
          <th style="width:46px">Sem V</th>
          <th style="width:46px">Sem VI</th>
          <th style="width:60px">Rata-Rata</th>
          <th style="width:40px">Pred.</th>
          <th style="width:38px">Rank</th>
        </tr>
      </thead>
      <tbody>
        ${studentBody}
        ${
          rows.length > 0
            ? `<tr class="total">
                <td colspan="5">Rata-Rata Kelas</td>
                ${avgCols}
                <td class="num">${formatNum(grandAvg, 2)}</td>
                <td class="ctr mono">${grandAvg !== null ? computePredicate(grandAvg, settings) : '—'}</td>
                <td class="ctr">—</td>
              </tr>`
            : ''
        }
      </tbody>
    </table>

    <p class="sec-title">B. Rekapitulasi Rata-Rata per Mata Pelajaran (Semester I–VI)</p>
    <table class="data">
      <thead>
        <tr>
          <th style="width:28px">No</th>
          <th style="width:52px">Kode</th>
          <th class="left">Mata Pelajaran</th>
          <th style="width:82px">Kelompok</th>
          <th style="width:38px">KKM</th>
          <th style="width:46px">Sem I</th>
          <th style="width:46px">Sem II</th>
          <th style="width:46px">Sem III</th>
          <th style="width:46px">Sem IV</th>
          <th style="width:46px">Sem V</th>
          <th style="width:46px">Sem VI</th>
          <th style="width:60px">Rata-Rata</th>
          <th style="width:40px">Pred.</th>
          <th style="width:70px">Tuntas/&lt;KKM</th>
        </tr>
      </thead>
      <tbody>
        ${subjectBody}
      </tbody>
    </table>

    <p class="note">
      Bobot penilaian: Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%.
      Kriteria predikat: A (&ge;${settings.predicateA}), B (&ge;${settings.predicateB}), C (&ge;${settings.predicateC}), D (&lt;${settings.predicateC}).
      Nilai berwarna merah menandakan capaian di bawah KKM.
    </p>
    ${buildSignatureHtml(settings, 'Wali Kelas', classRoom?.homeroomTeacherName)}
  `;

  return wrapPrintHtml(`Rekap Nilai Semester I-VI - ${classLabel}`, 'landscape', body);
}

export function buildStudentTranscriptPrintHtml(
  student: Student,
  classRoom: ClassRoom | null,
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
  schoolLogoUrl?: string | null,
): string {
  const rowsHtml = subjects.length
    ? subjects
        .map((sub, idx) => {
          const vals: number[] = [];
          const semCells = SEMESTERS.map((s) => {
            const rec = gradeMap.get(buildGradeId(student.id, s, sub.id));
            if (rec) {
              vals.push(rec.finalScore);
              const low = rec.finalScore < sub.kkm;
              return `<td class="num${low ? ' low' : ''}">${formatNum(rec.finalScore, 1)}</td>`;
            }
            return `<td class="num">—</td>`;
          }).join('');
          const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
          return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
            <td class="ctr mono">${idx + 1}</td>
            <td class="ctr mono">${escapeHtml(sub.code)}</td>
            <td>${escapeHtml(sub.name)}</td>
            <td class="ctr mono">${sub.kkm}</td>
            ${semCells}
            <td class="num"><strong>${formatNum(avg, 2)}</strong></td>
            <td class="ctr mono"><strong>${avg !== null ? computePredicate(avg, settings) : '—'}</strong></td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="12" class="ctr">Belum ada mata pelajaran terdaftar.</td></tr>`;

  const allVals: number[] = [];
  const avgCells = SEMESTERS.map((s) => {
    const vals = subjects
      .map((sub) => gradeMap.get(buildGradeId(student.id, s, sub.id))?.finalScore)
      .filter((v): v is number => v !== undefined);
    vals.forEach((v) => allVals.push(v));
    const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return `<td class="num">${formatNum(avg, 1)}</td>`;
  }).join('');
  const grandAvg = allVals.length > 0 ? allVals.reduce((a, b) => a + b, 0) / allVals.length : null;

  const body = `
    ${buildKopHtml(settings, 'Transkrip Rekap Nilai Semester I – VI', schoolLogoUrl)}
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
          <th style="width:52px">Kode</th>
          <th class="left">Mata Pelajaran</th>
          <th style="width:38px">KKM</th>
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
        ${rowsHtml}
        ${
          subjects.length > 0
            ? `<tr class="total">
                <td colspan="4">Rata-Rata Semester</td>
                ${avgCells}
                <td class="num">${formatNum(grandAvg, 2)}</td>
                <td class="ctr mono">${grandAvg !== null ? computePredicate(grandAvg, settings) : '—'}</td>
              </tr>`
            : ''
        }
      </tbody>
    </table>
    <p class="note">
      Bobot penilaian: Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%.
      Nilai berwarna merah menandakan capaian di bawah KKM mata pelajaran.
    </p>
    ${buildSignatureHtml(settings, 'Wali Kelas', classRoom?.homeroomTeacherName)}
  `;

  return wrapPrintHtml(`Transkrip I-VI - ${student.fullName}`, 'portrait', body);
}

export function buildSubjectRecapPrintHtml(
  subject: Subject | null,
  classRoom: ClassRoom | null,
  students: Student[],
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
  schoolLogoUrl?: string | null,
): string {
  const classLabel = classRoom?.name ?? 'Semua Kelas';

  if (subject) {
    const semBuckets: Record<SemesterNumber, number[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    const allVals: number[] = [];

    const rowsHtml = students
      .map((stu, idx) => {
        const stuVals: number[] = [];
        const semCells = SEMESTERS.map((s) => {
          const rec = gradeMap.get(buildGradeId(stu.id, s, subject.id));
          if (rec) {
            stuVals.push(rec.finalScore);
            semBuckets[s].push(rec.finalScore);
            allVals.push(rec.finalScore);
            const low = rec.finalScore < subject.kkm;
            return `<td class="num${low ? ' low' : ''}">${formatNum(rec.finalScore, 1)}</td>`;
          }
          return `<td class="num">—</td>`;
        }).join('');
        const avg = stuVals.length > 0 ? stuVals.reduce((a, b) => a + b, 0) / stuVals.length : null;
        const passed = avg !== null && avg >= subject.kkm;
        return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
          <td class="ctr mono">${idx + 1}</td>
          <td class="ctr mono">${escapeHtml(stu.nis)}</td>
          <td>${escapeHtml(stu.fullName)}</td>
          <td class="ctr">${escapeHtml(stu.className)}</td>
          ${semCells}
          <td class="num"><strong>${formatNum(avg, 2)}</strong></td>
          <td class="ctr mono"><strong>${avg !== null ? computePredicate(avg, settings) : '—'}</strong></td>
          <td class="ctr ${avg === null ? '' : passed ? 'ok' : 'low'}">${avg === null ? '—' : passed ? 'Tuntas' : 'Belum Tuntas'}</td>
        </tr>`;
      })
      .join('');

    const avgCells = SEMESTERS.map((s) => {
      const vals = semBuckets[s];
      const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      return `<td class="num">${formatNum(avg, 1)}</td>`;
    }).join('');
    const grand = allVals.length > 0 ? allVals.reduce((a, b) => a + b, 0) / allVals.length : null;

    const body = `
      ${buildKopHtml(settings, `Rekap Nilai Mata Pelajaran Semester I – VI`, schoolLogoUrl)}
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
            <th style="width:28px">No</th>
            <th style="width:68px">NIS</th>
            <th class="left">Nama Siswa</th>
            <th style="width:74px">Kelas</th>
            <th style="width:48px">Sem I</th>
            <th style="width:48px">Sem II</th>
            <th style="width:48px">Sem III</th>
            <th style="width:48px">Sem IV</th>
            <th style="width:48px">Sem V</th>
            <th style="width:48px">Sem VI</th>
            <th style="width:62px">Rata-Rata</th>
            <th style="width:42px">Pred.</th>
            <th style="width:78px">Status KKM</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="13" class="ctr">Belum ada data siswa.</td></tr>'}
          ${
            students.length > 0
              ? `<tr class="total">
                  <td colspan="4">Rata-Rata Kelas</td>
                  ${avgCells}
                  <td class="num">${formatNum(grand, 2)}</td>
                  <td class="ctr mono">${grand !== null ? computePredicate(grand, settings) : '—'}</td>
                  <td class="ctr">${grand === null ? '—' : grand >= subject.kkm ? 'Tuntas' : 'Belum'}</td>
                </tr>`
              : ''
          }
        </tbody>
      </table>
      <p class="note">
        Bobot penilaian: Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%.
        Nilai berwarna merah menandakan capaian di bawah KKM (${subject.kkm}).
      </p>
      ${buildSignatureHtml(settings, 'Guru Mata Pelajaran / Wali Kelas', classRoom?.homeroomTeacherName)}
    `;
    return wrapPrintHtml(`Rekap Mapel ${subject.code} - ${classLabel}`, 'landscape', body);
  }

  // All subjects matrix
  const matrixRows: string[] = [];
  let rowIdx = 0;
  for (const stu of students) {
    subjects.forEach((sub, subIdx) => {
      const vals: number[] = [];
      const semCells = SEMESTERS.map((s) => {
        const rec = gradeMap.get(buildGradeId(stu.id, s, sub.id));
        if (rec) {
          vals.push(rec.finalScore);
          const low = rec.finalScore < sub.kkm;
          return `<td class="num${low ? ' low' : ''}">${formatNum(rec.finalScore, 1)}</td>`;
        }
        return `<td class="num">—</td>`;
      }).join('');
      const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      matrixRows.push(`<tr class="${rowIdx % 2 === 1 ? 'alt' : ''}">
        <td class="ctr mono">${subIdx === 0 ? escapeHtml(stu.nis) : ''}</td>
        <td>${subIdx === 0 ? `<strong>${escapeHtml(stu.fullName)}</strong>` : ''}</td>
        <td class="ctr">${subIdx === 0 ? escapeHtml(stu.className) : ''}</td>
        <td class="ctr mono">${escapeHtml(sub.code)}</td>
        <td>${escapeHtml(sub.name)}</td>
        <td class="ctr mono">${sub.kkm}</td>
        ${semCells}
        <td class="num"><strong>${formatNum(avg, 2)}</strong></td>
        <td class="ctr mono"><strong>${avg !== null ? computePredicate(avg, settings) : '—'}</strong></td>
      </tr>`);
      rowIdx += 1;
    });
  }

  const body = `
    ${buildKopHtml(settings, 'Rekap Lengkap Semua Mata Pelajaran (Semester I – VI)', schoolLogoUrl)}
    <table class="meta">
      <tr>
        <td style="width:14%"><strong>Kelas</strong></td>
        <td style="width:36%">: ${escapeHtml(classLabel)}</td>
        <td style="width:18%"><strong>Tahun Ajaran</strong></td>
        <td style="width:32%">: ${escapeHtml(settings.academicYear)}</td>
      </tr>
      <tr>
        <td><strong>Cakupan</strong></td>
        <td>: ${subjects.length} mata pelajaran &times; ${students.length} siswa</td>
        <td><strong>Bobot Nilai</strong></td>
        <td>: Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%</td>
      </tr>
    </table>
    <table class="data">
      <thead>
        <tr>
          <th style="width:62px">NIS</th>
          <th class="left">Nama Siswa</th>
          <th style="width:62px">Kelas</th>
          <th style="width:48px">Kode</th>
          <th class="left">Mata Pelajaran</th>
          <th style="width:36px">KKM</th>
          <th style="width:42px">Sem I</th>
          <th style="width:42px">Sem II</th>
          <th style="width:42px">Sem III</th>
          <th style="width:42px">Sem IV</th>
          <th style="width:42px">Sem V</th>
          <th style="width:42px">Sem VI</th>
          <th style="width:54px">Rata</th>
          <th style="width:38px">Pred.</th>
        </tr>
      </thead>
      <tbody>
        ${matrixRows.join('') || '<tr><td colspan="14" class="ctr">Belum ada data untuk ditampilkan.</td></tr>'}
      </tbody>
    </table>
    ${buildSignatureHtml(settings, 'Wali Kelas', classRoom?.homeroomTeacherName)}
  `;
  return wrapPrintHtml(`Rekap Semua Mapel I-VI - ${classLabel}`, 'landscape', body);
}

export function buildGradesInputPrintHtml(
  semester: SemesterNumber,
  classRoom: ClassRoom | null,
  subject: Subject | null,
  students: Student[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
  schoolLogoUrl?: string | null,
): string {
  const classLabel = classRoom?.name ?? 'Semua Kelas';
  const subjectLabel = subject ? `${subject.name} (${subject.code})` : '—';
  const kkm = subject?.kkm ?? 75;

  const rowsHtml = students
    .map((stu, idx) => {
      const rec = subject ? gradeMap.get(buildGradeId(stu.id, semester, subject.id)) : undefined;
      const below = rec && rec.finalScore < kkm;
      return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
        <td class="ctr mono">${idx + 1}</td>
        <td class="ctr mono">${escapeHtml(stu.nis)}</td>
        <td>${escapeHtml(stu.fullName)}</td>
        <td class="num">${rec ? formatNum(rec.knowledgeScore, 1) : '—'}</td>
        <td class="num">${rec ? formatNum(rec.skillScore, 1) : '—'}</td>
        <td class="num${below ? ' low' : ''}"><strong>${rec ? formatNum(rec.finalScore, 1) : '—'}</strong></td>
        <td class="ctr mono"><strong>${rec ? computePredicate(rec.finalScore, settings) : '—'}</strong></td>
        <td>${escapeHtml(rec?.note || '')}</td>
        <td class="ctr">${rec ? (rec.status === 'final' ? 'Final' : 'Draft') : 'Kosong'}</td>
      </tr>`;
    })
    .join('');

  const body = `
    ${buildKopHtml(settings, `Daftar Nilai Semester ${SEMESTER_ROMAN[semester]}`, schoolLogoUrl)}
    <table class="meta">
      <tr>
        <td style="width:16%"><strong>Mata Pelajaran</strong></td>
        <td style="width:36%">: ${escapeHtml(subjectLabel)}</td>
        <td style="width:16%"><strong>Kelas</strong></td>
        <td style="width:32%">: ${escapeHtml(classLabel)}</td>
      </tr>
      <tr>
        <td><strong>KKM / Semester</strong></td>
        <td>: ${kkm} / Semester ${SEMESTER_ROMAN[semester]}</td>
        <td><strong>Tahun Ajaran</strong></td>
        <td>: ${escapeHtml(settings.academicYear)}</td>
      </tr>
    </table>
    <table class="data">
      <thead>
        <tr>
          <th style="width:28px">No</th>
          <th style="width:72px">NIS</th>
          <th class="left" style="width:200px">Nama Siswa</th>
          <th style="width:82px">Pengetahuan (${settings.knowledgeWeight}%)</th>
          <th style="width:82px">Keterampilan (${settings.skillWeight}%)</th>
          <th style="width:62px">Akhir</th>
          <th style="width:54px">Predikat</th>
          <th class="left">Catatan Capaian</th>
          <th style="width:62px">Status</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml || '<tr><td colspan="9" class="ctr">Belum ada data siswa.</td></tr>'}
      </tbody>
    </table>
    <p class="note">
      Bobot nilai: Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%.
      Nilai merah menandakan capaian di bawah KKM (${kkm}).
    </p>
    ${buildSignatureHtml(settings, 'Guru Mata Pelajaran', classRoom?.homeroomTeacherName)}
  `;

  return wrapPrintHtml(
    `Daftar Nilai Sem ${SEMESTER_ROMAN[semester]} - ${subject?.code ?? 'Mapel'} - ${classLabel}`,
    'landscape',
    body,
  );
}

export function buildSemesterMatrixPrintHtml(
  semester: SemesterNumber,
  classRoom: ClassRoom | null,
  students: Student[],
  subjects: Subject[],
  gradeMap: Map<string, GradeRecord>,
  settings: AppSettings,
  schoolLogoUrl?: string | null,
): string {
  const classLabel = classRoom?.name ?? 'Semua Kelas';

  const bodyRows = students
    .map((stu, idx) => {
      let sum = 0;
      let count = 0;
      const cells = subjects
        .map((sub) => {
          const rec = gradeMap.get(buildGradeId(stu.id, semester, sub.id));
          if (rec) {
            sum += rec.finalScore;
            count += 1;
            const low = rec.finalScore < sub.kkm;
            return `<td class="num${low ? ' low' : ''}">${formatNum(rec.finalScore, 1)}</td>`;
          }
          return `<td class="num">—</td>`;
        })
        .join('');
      return `<tr class="${idx % 2 === 1 ? 'alt' : ''}">
        <td class="ctr mono">${idx + 1}</td>
        <td class="ctr mono">${escapeHtml(stu.nis)}</td>
        <td>${escapeHtml(stu.fullName)}</td>
        ${cells}
        <td class="num">${count > 0 ? formatNum(sum, 1) : '—'}</td>
        <td class="num"><strong>${count > 0 ? formatNum(sum / count, 2) : '—'}</strong></td>
      </tr>`;
    })
    .join('');

  const body = `
    ${buildKopHtml(settings, `Leger / Matriks Nilai Kelas Semester ${SEMESTER_ROMAN[semester]}`, schoolLogoUrl)}
    <table class="meta">
      <tr>
        <td style="width:14%"><strong>Kelas</strong></td>
        <td style="width:36%">: ${escapeHtml(classLabel)}</td>
        <td style="width:18%"><strong>Tahun Ajaran</strong></td>
        <td style="width:32%">: ${escapeHtml(settings.academicYear)}</td>
      </tr>
      <tr>
        <td><strong>Wali Kelas</strong></td>
        <td>: ${escapeHtml(classRoom?.homeroomTeacherName || '—')}</td>
        <td><strong>Jumlah Data</strong></td>
        <td>: ${students.length} siswa · ${subjects.length} mata pelajaran</td>
      </tr>
    </table>
    <table class="data">
      <thead>
        <tr>
          <th style="width:28px">No</th>
          <th style="width:68px">NIS</th>
          <th class="left">Nama Siswa</th>
          ${subjects.map((sub) => `<th title="${escapeHtml(sub.name)}">${escapeHtml(sub.code)}</th>`).join('')}
          <th style="width:54px">Total</th>
          <th style="width:58px">Rata-Rata</th>
        </tr>
      </thead>
      <tbody>
        ${bodyRows || `<tr><td colspan="${subjects.length + 5}" class="ctr">Belum ada data nilai.</td></tr>`}
      </tbody>
    </table>
    <p class="note">
      Bobot penilaian: Pengetahuan ${settings.knowledgeWeight}% / Keterampilan ${settings.skillWeight}%.
      Nilai merah menandakan capaian di bawah KKM masing-masing mata pelajaran.
    </p>
    ${buildSignatureHtml(settings, 'Wali Kelas', classRoom?.homeroomTeacherName)}
  `;

  return wrapPrintHtml(
    `Leger Nilai Sem ${SEMESTER_ROMAN[semester]} - ${classLabel}`,
    'landscape',
    body,
  );
}

export function downloadPrintableHtml(html: string, filenameBase: string): void {
  const safeName = `${safeFilePart(filenameBase)}.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, safeName);
}
