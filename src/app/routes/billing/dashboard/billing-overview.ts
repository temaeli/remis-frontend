import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';

import { getDisplayName } from '@core/helpers/view.helpers';
import { DataGridComponent } from '@shared/components/data-grid/data-grid.component';
import { GridKeyColumn, GridParameter } from '@shared/components/data-grid/data-grid.interfaces';
import { NoContentComponent } from '@shared/components/no-content/no-content.component';

import { BillingReportRow } from './billing-dashboard.graphql';
import {
  BillIssueKey,
  BillRollup,
  IssueTone,
  billIssues,
  billStages,
  billingTotals,
  currenciesUsed,
  isOpen,
  outstandingAging,
  rollUpBills,
  roundMoney,
} from './billing-summary';

/** How many bills the "largest outstanding" and "latest in" tables show. */
const TOP = 6;

/**
 * The colours a problem card wears, by tone. Each text colour clears 4.5:1 on
 * white, so the same tone serves the icon, the edge and any text that wears it.
 */
const TONE_CLASSES: Record<IssueTone, { edge: string; icon: string; text: string; open: string }> =
  {
    danger: {
      edge: 'border-l-red-700',
      icon: 'bg-red-50 text-red-700',
      text: 'text-red-700',
      open: 'bg-red-50 border-red-700',
    },
    warn: {
      edge: 'border-l-amber-700',
      icon: 'bg-amber-50 text-amber-700',
      text: 'text-amber-700',
      open: 'bg-amber-50 border-amber-700',
    },
    info: {
      edge: 'border-l-blue-700',
      icon: 'bg-blue-50 text-blue-700',
      text: 'text-blue-700',
      open: 'bg-blue-50 border-blue-700',
    },
  };

/**
 * Billing at a glance, for management.
 *
 * The whole point is that nobody has to open a bill to find out whether
 * anything is wrong. The page answers, in order: how much was billed and how
 * much came in, what is broken right now and what it is worth, where every
 * bill stands, how long the money has been waiting, who owes the most, and
 * what was paid last.
 *
 * Each problem card opens the bills behind it in place — so a question that
 * used to mean searching the list is a click, and the answer is on the same
 * screen.
 *
 * It only reads the rows it is given, so the caller decides the window.
 */
@Component({
  selector: 'app-billing-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, MatIconModule, DataGridComponent, NoContentComponent],
  host: { class: 'flex flex-col gap-4 text-gray-900' },
  templateUrl: './billing-overview.html',
})
export class BillingOverview {
  /** The Bill Items Report's rows, one per bill item and payment. */
  readonly rows = input<BillingReportRow[]>([]);
  readonly loading = input(false);
  readonly failed = input(false);
  /** True when more rows exist than were read, so the figures cover a window. */
  readonly partial = input(false);
  /** Where the bills list is; each bill opens at `<billsLink>/<uid>`. */
  readonly billsLink = input('/billing/bills');
  /** Where the payments list is. */
  readonly paymentsLink = input('/billing/payments');
  /** Where the full report is, for narrowing what one read cannot cover. */
  readonly reportLink = input('/billing/bill-items-report');

  private readonly router = inject(Router);

  readonly money = roundMoney;
  readonly tones = TONE_CLASSES;

  /** The rows folded into one record per bill — everything below counts these. */
  readonly bills = computed<BillRollup[]>(() => rollUpBills(this.rows()));

  readonly totals = computed(() => billingTotals(this.bills()));
  readonly stages = computed(() => billStages(this.bills()));
  readonly issues = computed(() => billIssues(this.bills()));
  readonly aging = computed(() => outstandingAging(this.bills()));

  /** Shown only when a TZS figure would otherwise look like the whole story. */
  readonly otherCurrencies = computed(() =>
    currenciesUsed(this.bills()).filter((code) => code.toUpperCase() !== 'TZS'),
  );

  readonly collectionRate = computed(() => Math.round(this.totals().collectionRate));

  /** Bills carrying at least one problem — the number management acts on. */
  readonly flaggedCount = computed(() => this.totals().flagged);

  /** The widest bar, so the aging bars are drawn against a sensible maximum. */
  private readonly agingPeak = computed(() =>
    Math.max(1, ...this.aging().map((bucket) => bucket.amountTzs)),
  );

  /** Each aging bucket with its bar width, 0–100. */
  readonly agingBars = computed(() =>
    this.aging().map((bucket) => ({
      ...bucket,
      percent: Math.max(0, (bucket.amountTzs / this.agingPeak()) * 100),
    })),
  );

  /** Which problem is open below the band; none to begin with. */
  readonly openIssue = signal<BillIssueKey | null>(null);

  readonly openIssueGroup = computed(() => {
    const key = this.openIssue();
    return key ? (this.issues().find((issue) => issue.key === key) ?? null) : null;
  });

  /** Opens a problem's bills, or closes them if they are already open. */
  toggleIssue(key: BillIssueKey): void {
    this.openIssue.update((current) => (current === key ? null : key));
  }

  /** Who owes the most, among bills that can still be collected. */
  readonly topOutstanding = computed(() =>
    this.bills()
      .filter((bill) => isOpen(bill) && bill.outstandingTzs > 0)
      .sort((a, b) => b.outstandingTzs - a.outstandingTzs)
      .slice(0, TOP),
  );

  /** What came in last, newest first. */
  readonly latestPaid = computed(() =>
    this.bills()
      .filter((bill) => !!bill.lastPaidAt)
      .sort((a, b) => (b.lastPaidAt ?? '').localeCompare(a.lastPaidAt ?? ''))
      .slice(0, TOP),
  );

  /**
   * Each table's rows as the grid takes them.
   *
   * Observables rather than arrays: the grid subscribes once and keeps that
   * subscription until it is destroyed, so rows that arrive — or change when
   * another problem card is opened — reach it through the stream. A plain
   * array would only be read when the whole parameter object changed.
   */
  private readonly issueBills$ = toObservable(computed(() => this.openIssueGroup()?.bills ?? []));
  private readonly topOutstanding$ = toObservable(this.topOutstanding);
  private readonly latestPaid$ = toObservable(this.latestPaid);

  readonly issueGrid = computed<GridParameter>(() => ({
    ...this.billGrid('No bills have this problem'),
    gridData: this.issueBills$,
  }));

  readonly outstandingGrid = computed<GridParameter>(() => ({
    ...this.billGrid('Nothing outstanding'),
    gridData: this.topOutstanding$,
  }));

  readonly paidGrid = computed<GridParameter>(() => ({
    ...this.billGrid('No payments received yet'),
    gridData: this.latestPaid$,
    keyColumns: [
      'billId as Bill ID',
      { field: 'payer', header: 'Payer' },
      {
        field: 'paidTzs',
        header: 'Paid (TZS)',
        valueFn: (bill: BillRollup) => roundMoney(bill.paidTzs),
        valueClass: 'font-semibold',
      },
      {
        field: 'lastPaidAt',
        header: 'Received',
        valueFn: (bill: BillRollup) =>
          bill.lastPaidAt ? new Date(bill.lastPaidAt).toLocaleString() : '—',
      },
      this.statusColumn(),
      'actions',
    ],
  }));

  /**
   * One shape of table for every list of bills on this page: what it is, who
   * owes, how much is left and a way in. The caller supplies the rows.
   */
  private billGrid(emptyLabel: string): GridParameter {
    const billsLink = this.billsLink();
    return {
      noContentLabel: emptyLabel,
      showToolbar: false,
      showPaginator: false,
      keyColumns: [
        'billId as Bill ID',
        { field: 'name', header: 'Bill' },
        { field: 'controlNumber', header: 'Control Number' },
        this.statusColumn(),
        {
          field: 'billAmountTzs',
          header: 'Billed (TZS)',
          valueFn: (bill: BillRollup) => roundMoney(bill.billAmountTzs),
        },
        {
          field: 'outstandingTzs',
          header: 'Outstanding (TZS)',
          valueFn: (bill: BillRollup) => roundMoney(bill.outstandingTzs),
          valueClass: 'font-semibold',
        },
        {
          field: 'expiresAt',
          header: 'Expires',
          valueFn: (bill: BillRollup) => this.expiry(bill),
          valueClassMapper: (bill: BillRollup) =>
            (bill.expiresInDays ?? 99) < 0 ? 'text-red-700' : '',
        },
        'actions',
      ],
      actionButtons: [
        {
          icon: 'view',
          class: 'border-none',
          toolTip: 'Open this bill',
          click: (bill: BillRollup) => this.router.navigate([billsLink, bill.uid]),
        },
      ],
    };
  }

  private statusColumn(): GridKeyColumn {
    return {
      field: 'status',
      header: 'Status',
      valueFn: (bill: BillRollup) => getDisplayName(bill.status),
      valueClassMapper: (bill: BillRollup) => this.statusClass(bill),
    };
  }

  /**
   * Green once settled, red once it cannot be collected, amber while it waits.
   * Tailwind's 700 shades, which all clear 4.5:1 on white.
   */
  private statusClass(bill: BillRollup): string {
    switch (bill.status) {
      case 'FULL_PAID':
      case 'EXACTLY_PAID':
      case 'FULL_SETTLED':
        return 'text-emerald-700';
      case 'CONTROL_NUMBER_REJECTED':
      case 'REJECTED':
      case 'CANCELLED':
      case 'EXPIRED':
      case 'FAILED':
        return 'text-red-700';
      default:
        return 'text-amber-700';
    }
  }

  /** "In 4 days", "Today", "12 days ago" — the thing management reads for. */
  private expiry(bill: BillRollup): string {
    const days = bill.expiresInDays;
    if (days === undefined) return '—';
    if (days === 0) return 'Today';
    return days > 0 ? `In ${days} ${days === 1 ? 'day' : 'days'}` : `${-days} days ago`;
  }
}
