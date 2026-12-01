import * as XLSX from 'xlsx';

export interface ParsedStudent {
  nama: string;
  noKp: string;
  ndp: string;
}

export function parseStudentRows(rows: string[][]): ParsedStudent[] {
  const cleanedRows = rows
    .map((cols) => cols.map((c) => String(c ?? '').replace(/^["']|["']$/g, '').trim()))
    .filter((cols) => cols.some((c) => c.length > 0));

  if (cleanedRows.length === 0) return [];

  let namaIdx = -1;
  let kpIdx = -1;
  let ndpIdx = -1;
  let startIndex = 0;

  const firstRowLower = cleanedRows[0].map((c) => c.toLowerCase());
  const hasHeader = firstRowLower.some(
    (c) =>
      c.includes('nama') ||
      c.includes('name') ||
      c.includes('ndp') ||
      c.includes('kad pengenalan') ||
      c.includes('no kp') ||
      c.includes('no. kp') ||
      c.includes('no. k/p') ||
      c === 'bil'
  );

  if (hasHeader) {
    startIndex = 1;
    firstRowLower.forEach((col, i) => {
      if (namaIdx === -1 && (col.includes('nama') || col.includes('name'))) {
        namaIdx = i;
      } else if (ndpIdx === -1 && col.includes('ndp')) {
        ndpIdx = i;
      } else if (
        kpIdx === -1 &&
        (col.includes('kp') ||
          col.includes('k/p') ||
          col.includes('kad') ||
          col.includes('ic'))
      ) {
        kpIdx = i;
      }
    });
  }

  const parsed: ParsedStudent[] = [];

  for (let i = startIndex; i < cleanedRows.length; i++) {
    const cleaned = cleanedRows[i];
    if (!cleaned || cleaned.length === 0) continue;

    let nama = '';
    let noKp = '';
    let ndp = '';

    if (namaIdx >= 0) {
      nama = cleaned[namaIdx] || '';
      noKp = kpIdx >= 0 ? cleaned[kpIdx] || '' : '';
      ndp = ndpIdx >= 0 ? cleaned[ndpIdx] || '' : '';
    } else if (/^\d+$/.test(cleaned[0]) && cleaned.length >= 3) {
      // Bil | Nama | No KP | NDP
      nama = cleaned[1] || '';
      noKp = cleaned[2] || '';
      ndp = cleaned[3] || '';
    } else {
      // Nama | No KP | NDP
      nama = cleaned[0] || '';
      noKp = cleaned[1] || '';
      ndp = cleaned[2] || '';
    }

    if (nama) {
      parsed.push({
        nama: nama.toUpperCase(),
        noKp: noKp.trim(),
        ndp: ndp.trim().toUpperCase(),
      });
    }
  }

  return parsed;
}

export function parseStudentLines(rawText: string): ParsedStudent[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rows = lines.map((line) => {
    if (line.includes('\t')) return line.split('\t');
    if (line.includes(';')) return line.split(';');
    return line.split(',');
  });

  return parseStudentRows(rows);
}

export function parseStudentFile(file: File): Promise<ParsedStudent[]> {
  return new Promise((resolve) => {
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = new Uint8Array(reader.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          if (!firstSheet) {
            resolve([]);
            return;
          }
          const sheetRows = XLSX.utils.sheet_to_json<string[]>(firstSheet, {
            header: 1,
            raw: false,
            defval: '',
          });
          resolve(parseStudentRows(sheetRows));
        } catch {
          resolve([]);
        }
      };
      reader.onerror = () => resolve([]);
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        resolve(parseStudentLines(text));
      };
      reader.onerror = () => resolve([]);
      reader.readAsText(file);
    }
  });
}
