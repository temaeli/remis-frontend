import { formatDate } from '@angular/common';

/**
 * A date as text, in `format`, or the value as it came when it is not a date a
 * browser can show, so one odd value cannot break the page. Blank when there is
 * none.
 */
export const dateText = (value: string | null | undefined, format: string, empty = '—'): string => {
  if (!value) return empty;
  try {
    return formatDate(value, format, 'en-US');
  } catch {
    return value;
  }
};
