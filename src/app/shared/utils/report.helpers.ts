/**
 * Helpers for the module report pages (local change), shared by Sales and Lease Management: amounts as staff read
 * them, exact totals, CSV downloads and today's date.
 */

/** An amount as staff read it: 5,000,000.00. */
export const tzs = (amount?: number | string | null): string =>
  Number(amount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Adds amounts in cents, so the totals are exact. */
export const sum = <T>(rows: T[], value: (row: T) => number | null | undefined): number =>
  rows.reduce((cents, row) => cents + Math.round(Number(value(row) ?? 0) * 100), 0) / 100;

/** Downloads rows as a CSV file that Excel opens. */
export function downloadCsv(fileName: string, header: string[], rows: (string | number | null | undefined)[][]): void {
  const cell = (v: string | number | null | undefined) => {
    const text = v == null ? '' : String(v);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/** Today as yyyy-mm-dd, in the browser's own time zone. */
export const todayIso = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
