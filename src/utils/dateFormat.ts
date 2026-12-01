/**
 * Date formatting utilities enforcing DD/MM/YYYY across forms, PDF, print, tables, and Google Sheets.
 */

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

export function formatDateDDMMYYYY(value?: string | Date | null): string {
  if (!value) return '';

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return `${pad2(value.getDate())}/${pad2(value.getMonth() + 1)}/${value.getFullYear()}`;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed === '-') return trimmed;

  // Pure YYYY-MM-DD (avoid timezone shift from Date constructor)
  const isoDateOnly = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoDateOnly) {
    const [, yyyy, m, d] = isoDateOnly;
    return `${pad2(Number(d))}/${pad2(Number(m))}/${yyyy}`;
  }

  // Already DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, yyyy] = dmyMatch;
    return `${pad2(Number(d))}/${pad2(Number(m))}/${yyyy}`;
  }

  // ISO datetime string (e.g. Drive modifiedTime)
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return `${pad2(parsed.getDate())}/${pad2(parsed.getMonth() + 1)}/${parsed.getFullYear()}`;
  }

  return trimmed;
}

export function formatDateTimeDDMMYYYY(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return formatDateDDMMYYYY(trimmed);
  return `${pad2(parsed.getDate())}/${pad2(parsed.getMonth() + 1)}/${parsed.getFullYear()} ${pad2(
    parsed.getHours()
  )}:${pad2(parsed.getMinutes())}`;
}

export function parseDDMMYYYYToISO(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const check = new Date(year, month - 1, day);
    if (
      check.getFullYear() === year &&
      check.getMonth() === month - 1 &&
      check.getDate() === day
    ) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
      return null;
    }
    const check = new Date(year, month - 1, day);
    if (
      check.getFullYear() === year &&
      check.getMonth() === month - 1 &&
      check.getDate() === day
    ) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  return null;
}

export function toISODateValue(value?: string | null): string {
  if (!value) return '';
  return parseDDMMYYYYToISO(value) || '';
}
