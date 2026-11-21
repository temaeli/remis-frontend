import { getDisplayName } from '@shared/components/view-component/view.helpers';

/**
 * A bill's payment status in plain words for the person reading it: "Paid",
 * "Part paid", "Overpaid", "Outstanding" rather than EXACTLY_PAID or
 * FULL_SETTLED (SRS gap review 7, "plain-word status chips").
 *
 * For display only. Filters and selects keep the full list of statuses, where
 * FULL_PAID and EXACTLY_PAID must stay apart.
 */
const BILL_STATUS_WORDS: Record<string, string> = {
  FULL_PAID: 'Paid',
  EXACTLY_PAID: 'Paid',
  FULL_SETTLED: 'Paid',
  OVERPAID: 'Overpaid',
  PARTIALLY_PAID: 'Part paid',
  PARTIALLY_SETTLED: 'Part paid',
  WAITING_FOR_PAYMENT: 'Outstanding',
  WAITING_FOR_CONTROL_NUMBER: 'Waiting for control number',
  CONTROL_NUMBER_REQUESTED: 'Waiting for control number',
  CONTROL_NUMBER_REJECTED: 'Control number refused',
};

/** "Paid", "Part paid", "Overpaid", "Outstanding"…; any other status in words. */
export const billStatusLabel = (status?: string | null): string =>
  status ? (BILL_STATUS_WORDS[status] ?? (getDisplayName(status) as string) ?? status) : '';
