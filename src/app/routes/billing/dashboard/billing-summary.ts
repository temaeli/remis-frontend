import { BillingReportRow } from './billing-dashboard.graphql';

/* ------------------------------------------------------------------ *
 * Turning the Bill Items Report into something management can read.
 *
 * The report gives one row per bill item and payment, and a bill with four
 * lines and two payments arrives as several rows carrying the same bill
 * total. Summing the rows would multiply the money, so everything here first
 * folds the rows back into one record per bill (`rollUpBills`) and only then
 * counts.
 *
 * Pure functions, no Angular: the dashboard renders what these return, and
 * the spec beside this file checks the arithmetic without a browser.
 * ------------------------------------------------------------------ */

const DAY = 86_400_000;

/** Below this, a difference in money is rounding, not a shortfall. */
export const MONEY_TOLERANCE = 0.01;

/** A bill expiring within this many days is worth chasing now. */
export const EXPIRY_WARNING_DAYS = 7;

/** A bill raised this long ago and still not sent to GePG has been forgotten. */
export const STALE_HOURS = 24;

const num = (value: unknown): number => {
  if (value === null || value === undefined || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const time = (value?: string | null): number | undefined => {
  if (!value) return undefined;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : undefined;
};

const present = (value: unknown): boolean => value !== null && value !== undefined && value !== '';

/* ------------------------------------------------------------------ *
 * One bill
 * ------------------------------------------------------------------ */

/** Every row of the report that belongs to one bill, folded into one record. */
export interface BillRollup {
  /** The bill detail's uid, which is also the uid its page opens on. */
  uid: string;
  /** The human bill id GePG and the payer quote. */
  billId: string;
  name: string;
  /**
   * The latest status of the bill's header. A header can carry more than one
   * bill, so this is the status of the batch the bill went out in — the only
   * status the report exposes, and the one the bill is paid against.
   */
  status: string;
  currency: string;
  controlNumber?: string;
  generatedAt?: string;
  /** When the bill was created, which dates its age when it was never generated. */
  createdAt?: string;
  expiresAt?: string;
  payer?: string;
  lastPaidAt?: string;
  /** How many lines the bill has. */
  items: number;

  /** In the bill's own currency. */
  billAmount: number;
  paid: number;
  /** What is still owed; negative once more has come in than was billed. */
  outstanding: number;

  /** The same three in TZS. */
  billAmountTzs: number;
  paidTzs: number;
  outstandingTzs: number;

  /** Whole days since the bill was generated (else created); undefined when neither is known. */
  ageDays?: number;
  /** Whole days until it expires; negative once it has. */
  expiresInDays?: number;
}

/** Paid in full, however it got there. */
const PAID_STATUSES = ['FULL_PAID', 'EXACTLY_PAID', 'OVERPAID', 'FULL_SETTLED'];

/** Nothing more will be collected on this bill without raising a new one. */
const DEAD_STATUSES = ['CANCELLED', 'EXPIRED', 'FAILED', 'REJECTED', 'CONTROL_NUMBER_REJECTED'];

/** Asked GePG for a control number and still waiting on the answer. */
const PENDING_CONTROL_STATUSES = ['CONTROL_NUMBER_REQUESTED', 'WAITING_FOR_CONTROL_NUMBER'];

/** Written up in REMIS but not yet sent to GePG. */
const RAISED_STATUSES = ['DRAFT', 'CREATED', 'SUBMITTED', 'APPROVED', 'PENDING'];

export const isSettled = (bill: BillRollup): boolean =>
  PAID_STATUSES.includes(bill.status) ||
  (bill.billAmount > 0 && bill.outstanding <= MONEY_TOLERANCE);

export const isDead = (bill: BillRollup): boolean => DEAD_STATUSES.includes(bill.status);

/** Still owed and still collectable — the bills the money is actually waiting on. */
export const isOpen = (bill: BillRollup): boolean => !isSettled(bill) && !isDead(bill);

/**
 * The report's rows, folded into one record per bill.
 *
 * Three things are counted once each rather than once per row: a bill item's
 * amount (keyed by its uid), a payment (keyed by its transaction) and the
 * bill total itself, which every row of the bill repeats.
 *
 * TZS figures come from the report's own equivalents — the bill's
 * `billEqvAmount` and each payment's `paidAmountTzs` — and fall back to the
 * bill's own exchange rate when the report leaves them empty.
 */
export function rollUpBills(rows: BillingReportRow[], now = Date.now()): BillRollup[] {
  interface Draft extends BillRollup {
    seenItems: Set<string>;
    seenPayments: Set<string>;
    /** Summed from the lines, in case the bill has no stored total yet. */
    itemTotal: number;
    itemTotalTzs: number;
    billEqv: number;
    rate: number;
    /** TZS paid as the report states it, and whether every payment stated it. */
    statedPaidTzs: number;
    everyPaymentInTzs: boolean;
  }

  const drafts = new Map<string, Draft>();

  rows.forEach((row, index) => {
    const uid = row.billDetailUid ?? row.billId;
    if (!uid) return;

    let bill = drafts.get(uid);
    if (!bill) {
      bill = {
        uid,
        billId: row.billId ?? '',
        name: row.billName ?? '',
        status: row.status ?? 'CREATED',
        currency: row.currencyCode ?? 'TZS',
        controlNumber: row.controlNumber ?? undefined,
        generatedAt: row.generatedAt ?? undefined,
        createdAt: row.billCreatedAt ?? undefined,
        // The bill's own expiry, else the expiry date recorded against it.
        expiresAt: row.expiredAt ?? row.billExpiryDate ?? undefined,
        payer: undefined,
        lastPaidAt: undefined,
        items: 0,
        billAmount: num(row.billAmount),
        paid: 0,
        outstanding: 0,
        billAmountTzs: 0,
        paidTzs: 0,
        outstandingTzs: 0,
        seenItems: new Set<string>(),
        seenPayments: new Set<string>(),
        itemTotal: 0,
        itemTotalTzs: 0,
        billEqv: num(row.billEqvAmount),
        rate: num(row.exchangeRate),
        statedPaidTzs: 0,
        everyPaymentInTzs: true,
      };
      drafts.set(uid, bill);
    }

    // Each line counted once, however many payment rows repeat it.
    const itemKey = row.billItemUid ?? `row-${index}`;
    if (!bill.seenItems.has(itemKey)) {
      bill.seenItems.add(itemKey);
      bill.items += 1;
      bill.itemTotal += num(row.finalBillItemAmount ?? row.billItemAmount);
      bill.itemTotalTzs += num(row.finalBillItemEqvAmount);
    }

    // Each payment counted once, however many lines repeat it. A transaction
    // without an id still has a reference or a time and amount to key on.
    const paidAmount = row.paidAmount;
    if (present(paidAmount)) {
      const payKey =
        row.paymentTransactionUid ??
        row.trxId ??
        row.payRefId ??
        `${row.trxDate ?? ''}|${paidAmount}`;
      if (!bill.seenPayments.has(payKey)) {
        bill.seenPayments.add(payKey);
        bill.paid += num(paidAmount);
        if (present(row.paidAmountTzs)) bill.statedPaidTzs += num(row.paidAmountTzs);
        else bill.everyPaymentInTzs = false;
        const at = row.trxDate;
        if (at && (!bill.lastPaidAt || at > bill.lastPaidAt)) bill.lastPaidAt = at;
      }
    }

    bill.payer ??= row.payerName ?? undefined;
    bill.controlNumber ??= row.controlNumber ?? undefined;
    bill.billEqv ||= num(row.billEqvAmount);
    bill.rate ||= num(row.exchangeRate);
  });

  return [...drafts.values()].map((draft) => {
    const {
      seenItems,
      seenPayments,
      itemTotal,
      itemTotalTzs,
      billEqv,
      rate: statedRate,
      statedPaidTzs,
      everyPaymentInTzs,
      ...bill
    } = draft;

    // A bill has no stored total until it has a line; fall back to its lines.
    bill.billAmount = bill.billAmount || itemTotal;
    bill.billAmountTzs =
      billEqv || itemTotalTzs || bill.billAmount * (statedRate > 0 ? statedRate : 1);
    bill.outstanding = bill.billAmount - bill.paid;

    // When a payment's TZS figure is missing, both sides of one bill use that
    // bill's own exchange rate, so the ratio between its two totals converts
    // its payments exactly.
    const rate = bill.billAmount > 0 ? bill.billAmountTzs / bill.billAmount : 1;
    bill.paidTzs =
      seenPayments.size > 0 && everyPaymentInTzs ? statedPaidTzs : bill.paid * rate;
    bill.outstandingTzs = bill.billAmountTzs - bill.paidTzs;

    const born = time(bill.generatedAt) ?? time(bill.createdAt);
    if (born !== undefined) bill.ageDays = Math.floor((now - born) / DAY);

    const expires = time(bill.expiresAt);
    if (expires !== undefined) bill.expiresInDays = Math.floor((expires - now) / DAY);

    return bill;
  });
}

/* ------------------------------------------------------------------ *
 * Where every bill stands
 * ------------------------------------------------------------------ */

export type BillStageKey = 'raised' | 'control' | 'payable' | 'part' | 'paid' | 'stopped';

export interface BillStage {
  key: BillStageKey;
  label: string;
  hint: string;
  icon: string;
  color: string;
  statuses: string[];
}

/** The life of a bill, in the order it is lived. */
export const BILL_STAGES: BillStage[] = [
  {
    key: 'raised',
    label: 'Raised',
    hint: 'Created, not yet sent to GePG',
    icon: 'edit_note',
    color: '#475569',
    statuses: RAISED_STATUSES,
  },
  {
    key: 'control',
    label: 'Getting control number',
    hint: 'Sent to GePG, awaiting its answer',
    icon: 'hourglass_top',
    color: '#1d4ed8',
    statuses: PENDING_CONTROL_STATUSES,
  },
  {
    key: 'payable',
    label: 'Awaiting payment',
    hint: 'Payable, nothing received yet',
    icon: 'schedule',
    color: '#b45309',
    statuses: ['WAITING_FOR_PAYMENT'],
  },
  {
    key: 'part',
    label: 'Part paid',
    hint: 'Some money in, a balance still owed',
    icon: 'incomplete_circle',
    color: '#c2410c',
    statuses: ['PARTIALLY_PAID', 'PARTIALLY_SETTLED'],
  },
  {
    key: 'paid',
    label: 'Paid',
    hint: 'Settled in full',
    icon: 'payments',
    color: '#047857',
    statuses: PAID_STATUSES,
  },
  {
    key: 'stopped',
    label: 'Not collectable',
    hint: 'Rejected, cancelled, expired or failed',
    icon: 'block',
    color: '#b42318',
    statuses: DEAD_STATUSES,
  },
];

/** Anything unrecognised is treated as payable, which is where bills sit longest. */
export function billStage(status?: string | null): BillStageKey {
  if (!status) return 'raised';
  return BILL_STAGES.find((s) => s.statuses.includes(status))?.key ?? 'payable';
}

export interface StageCount extends BillStage {
  count: number;
  /** Its share of every bill, 0–100. */
  percent: number;
  amountTzs: number;
}

export function billStages(bills: BillRollup[]): StageCount[] {
  const counts = new Map<BillStageKey, { count: number; amountTzs: number }>();
  for (const bill of bills) {
    const key = billStage(bill.status);
    const at = counts.get(key) ?? { count: 0, amountTzs: 0 };
    at.count += 1;
    at.amountTzs += bill.billAmountTzs;
    counts.set(key, at);
  }
  const total = bills.length;
  return BILL_STAGES.map((stage) => {
    const at = counts.get(stage.key) ?? { count: 0, amountTzs: 0 };
    return {
      ...stage,
      count: at.count,
      amountTzs: at.amountTzs,
      percent: total ? (at.count / total) * 100 : 0,
    };
  });
}

/* ------------------------------------------------------------------ *
 * What is wrong
 *
 * The point of the dashboard: every bill that needs a decision, named and
 * counted, so nobody has to open the list and go looking. A bill can be in
 * more than one of these at once — part paid and expiring this week is two
 * problems, not one — so the counts deliberately do not sum to the total.
 * ------------------------------------------------------------------ */

export type BillIssueKey =
  | 'rejected'
  | 'expired'
  | 'unsent'
  | 'stalled'
  | 'expiring'
  | 'shortfall'
  | 'overpaid'
  | 'failed';

export type IssueTone = 'danger' | 'warn' | 'info';

export interface BillIssue {
  key: BillIssueKey;
  label: string;
  /** What has gone wrong and what clears it, in one line. */
  hint: string;
  icon: string;
  tone: IssueTone;
  match: (bill: BillRollup) => boolean;
}

/** Ordered by how much it costs to ignore: money already lost first. */
export const BILL_ISSUES: BillIssue[] = [
  {
    key: 'rejected',
    label: 'Control number rejected',
    hint: 'GePG refused the request. The bill cannot be paid until it is re-sent.',
    icon: 'gpp_bad',
    tone: 'danger',
    match: (b) => b.status === 'CONTROL_NUMBER_REJECTED',
  },
  {
    key: 'expired',
    label: 'Expired unpaid',
    hint: 'The control number has lapsed with money still owed. A new bill is needed.',
    icon: 'event_busy',
    tone: 'danger',
    match: (b) =>
      b.status === 'EXPIRED' || (isOpen(b) && b.expiresInDays !== undefined && b.expiresInDays < 0),
  },
  {
    key: 'shortfall',
    label: 'Part paid',
    hint: 'Money arrived but not all of it. The balance is still collectable.',
    icon: 'incomplete_circle',
    tone: 'warn',
    match: (b) => isOpen(b) && b.paid > MONEY_TOLERANCE && b.outstanding > MONEY_TOLERANCE,
  },
  {
    key: 'expiring',
    label: 'Expiring this week',
    hint: `Unpaid and due to expire within ${EXPIRY_WARNING_DAYS} days. Chase the payer now.`,
    icon: 'running_with_errors',
    tone: 'warn',
    match: (b) =>
      isOpen(b) &&
      b.expiresInDays !== undefined &&
      b.expiresInDays >= 0 &&
      b.expiresInDays <= EXPIRY_WARNING_DAYS,
  },
  {
    key: 'stalled',
    label: 'Waiting on GePG',
    hint: 'Sent over a day ago and GePG has not returned a control number.',
    icon: 'sync_problem',
    tone: 'warn',
    match: (b) =>
      PENDING_CONTROL_STATUSES.includes(b.status) && (b.ageDays ?? 0) >= STALE_HOURS / 24,
  },
  {
    key: 'unsent',
    label: 'Never sent to GePG',
    hint: 'Raised over a day ago with no control number requested. Nothing can be paid against it.',
    icon: 'unpublished',
    tone: 'warn',
    match: (b) =>
      RAISED_STATUSES.includes(b.status) && !b.controlNumber && (b.ageDays ?? 0) >= STALE_HOURS / 24,
  },
  {
    key: 'overpaid',
    label: 'Overpaid',
    hint: 'More came in than was billed. Needs a refund or a reconciliation entry.',
    icon: 'price_change',
    tone: 'info',
    match: (b) =>
      b.status === 'OVERPAID' || (b.billAmount > 0 && b.paid - b.billAmount > MONEY_TOLERANCE),
  },
  {
    key: 'failed',
    label: 'Failed, rejected or cancelled',
    hint: 'Stopped before it could be collected. Nothing is owed and nothing will arrive.',
    icon: 'cancel',
    tone: 'info',
    match: (b) => b.status === 'FAILED' || b.status === 'REJECTED' || b.status === 'CANCELLED',
  },
];

export interface IssueGroup extends BillIssue {
  bills: BillRollup[];
  count: number;
  /** What is at stake, in TZS: what is still owed, or what came in wrongly. */
  amountTzs: number;
}

/**
 * Every issue with the bills that have it, biggest problem first within each.
 *
 * Issues with nothing in them are kept, so the band's shape does not shift as
 * the day goes on and a clear count reads as "checked and clear".
 */
export function billIssues(bills: BillRollup[]): IssueGroup[] {
  return BILL_ISSUES.map((issue) => {
    const matched = bills
      .filter((bill) => issue.match(bill))
      .sort((a, b) => Math.abs(b.outstandingTzs) - Math.abs(a.outstandingTzs));
    return {
      ...issue,
      bills: matched,
      count: matched.length,
      amountTzs: matched.reduce(
        (sum, bill) =>
          // An overpayment's stake is the excess, not the bill.
          sum + (issue.key === 'overpaid' ? Math.abs(bill.outstandingTzs) : bill.outstandingTzs),
        0,
      ),
    };
  });
}

/* ------------------------------------------------------------------ *
 * How long the money has been waiting
 * ------------------------------------------------------------------ */

export interface AgeBucket {
  key: string;
  label: string;
  /** Days since the bill was generated, inclusive. `to` undefined means older. */
  from: number;
  to?: number;
  count: number;
  amountTzs: number;
}

const AGE_BUCKETS: Omit<AgeBucket, 'count' | 'amountTzs'>[] = [
  { key: '0-7', label: 'Up to 7 days', from: 0, to: 7 },
  { key: '8-30', label: '8 to 30 days', from: 8, to: 30 },
  { key: '31-60', label: '31 to 60 days', from: 31, to: 60 },
  { key: '60+', label: 'Over 60 days', from: 61 },
];

/**
 * Outstanding money by how long it has been outstanding.
 *
 * Only open bills: a cancelled bill owes nothing, and a paid one is done. A
 * bill with no known date has no age, so it is left out rather than counted
 * as new.
 */
export function outstandingAging(bills: BillRollup[]): AgeBucket[] {
  const open = bills.filter((b) => isOpen(b) && b.outstanding > MONEY_TOLERANCE);
  return AGE_BUCKETS.map((bucket) => {
    const inBucket = open.filter(
      (b) =>
        b.ageDays !== undefined &&
        b.ageDays >= bucket.from &&
        (bucket.to === undefined || b.ageDays <= bucket.to),
    );
    return {
      ...bucket,
      count: inBucket.length,
      amountTzs: inBucket.reduce((sum, b) => sum + b.outstandingTzs, 0),
    };
  });
}

/* ------------------------------------------------------------------ *
 * The headline
 * ------------------------------------------------------------------ */

export interface BillingTotals {
  bills: number;
  billedTzs: number;
  collectedTzs: number;
  outstandingTzs: number;
  /** Collected as a share of billed, 0–100. */
  collectionRate: number;
  /** Still owed and still collectable. */
  openBills: number;
  /** Bills carrying at least one issue — the number management acts on. */
  flagged: number;
  /** Written off by expiry, rejection, cancellation or failure. */
  lostTzs: number;
}

export function billingTotals(bills: BillRollup[]): BillingTotals {
  const billedTzs = bills.reduce((sum, b) => sum + b.billAmountTzs, 0);
  const collectedTzs = bills.reduce((sum, b) => sum + b.paidTzs, 0);
  const open = bills.filter(isOpen);
  const flagged = bills.filter((bill) => BILL_ISSUES.some((issue) => issue.match(bill)));

  return {
    bills: bills.length,
    billedTzs,
    collectedTzs,
    outstandingTzs: open.reduce((sum, b) => sum + Math.max(0, b.outstandingTzs), 0),
    collectionRate: billedTzs > 0 ? (collectedTzs / billedTzs) * 100 : 0,
    openBills: open.length,
    flagged: flagged.length,
    lostTzs: bills.filter(isDead).reduce((sum, b) => sum + Math.max(0, b.outstandingTzs), 0),
  };
}

/** The currencies in play, so a TZS headline can say when it is not the whole story. */
export function currenciesUsed(bills: BillRollup[]): string[] {
  return [...new Set(bills.map((b) => b.currency).filter(Boolean))].sort();
}

/** Thousands separated, no decimals — dashboard figures, not a receipt. */
export const roundMoney = (amount?: number | null): string =>
  Math.round(Number(amount ?? 0)).toLocaleString('en-US');
