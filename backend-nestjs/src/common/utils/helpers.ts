import { ValidationError } from '../errors/business-errors';

/**
 * Coerce a value (number | string | bigint | null | undefined) to BigInt,
 * for passing IDs into Prisma queries whose fields are BigInt. Route params
 * arrive as strings and JWT ids as numbers, so we normalize here.
 */
export function bi(v: any): bigint | null {
  if (v === null || v === undefined || v === '') return null;
  return BigInt(v);
}

/** Coerce a Prisma.Decimal / string / number to a JS number for arithmetic. */
export function toNum(v: any): number {
  if (v === null || v === undefined) return 0;
  return typeof v === 'number' ? v : parseFloat(v.toString());
}

/** Current month in YYYY-MM (local server time — matches the Express code). */
export function currentMonthString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/** Validate a YYYY-MM-DD birth date and return it as a UTC Date (for a DATE column). */
export function parseBirthDate(v: any): Date | null {
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    throw new ValidationError('Ngày sinh không hợp lệ');
  }
  const d = new Date(`${v}T00:00:00.000Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    throw new ValidationError('Ngày sinh không hợp lệ');
  }
  if (d > new Date() || d.getUTCFullYear() < 1900) {
    throw new ValidationError('Ngày sinh không hợp lệ');
  }
  return d;
}

/** Format a Date from a DATE column as YYYY-MM-DD (or null). */
export function formatBirthDate(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}
