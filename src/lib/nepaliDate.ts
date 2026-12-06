import { adToBs, bsToAd, toEnglishDigits } from 'nepali-date-convertor';

/**
 * Normalizes an AD date from a string, Date, or Excel serial number (e.g. 46359.23958)
 * into ISO YYYY-MM-DD format.
 */
export function normalizeAdDate(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }

  const str = String(val).trim();
  if (!str) return '';

  // Already YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // Excel serial date (e.g. 46359 or 46359.239583333336)
  const num = Number(str);
  if (Number.isFinite(num) && num >= 20000 && num <= 80000) {
    const excelEpochMs = Date.UTC(1899, 11, 30);
    const utcMs = excelEpochMs + Math.floor(num) * 86400000;
    return new Date(utcMs).toISOString().slice(0, 10);
  }

  // MM/DD/YYYY fallback
  const slashMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    return `${slashMatch[3]}-${slashMatch[1].padStart(2, '0')}-${slashMatch[2].padStart(2, '0')}`;
  }

  return str;
}

/**
 * Converts an AD date string (YYYY-MM-DD) to BS format (YYYY-MM-DD BS).
 * Returns '' if the input is incomplete or out of supported range.
 */
export function convertAdToBs(adDate: string): string {
  const clean = adDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return '';
  try {
    const res = adToBs(clean);
    return res?.formatted ? `${res.formatted} BS` : '';
  } catch {
    return '';
  }
}

/**
 * Converts a BS date string (e.g. "2083-08-20" or "2083-08-20 BS") to AD ISO (YYYY-MM-DD).
 * Returns '' if the input is incomplete or invalid.
 */
export function convertBsToAd(bsDate: string): string {
  const clean = toEnglishDigits(bsDate)
    .trim()
    .replace(/\s*(BS|गते)$/i, '')
    .replace(/\//g, '-')
    .trim();
  if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(clean)) return '';
  const [y, m, d] = clean.split('-');
  const normalized = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  try {
    const res = bsToAd(normalized);
    return res?.iso ?? '';
  } catch {
    return '';
  }
}
