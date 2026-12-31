import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { SALES_APPLICATIONS, SaleApplication, downloadCsv, saleLabel, stageClass, sum, tzs } from './sales.shared';

/**
 * Every customer buying on hire purchase, as an account: the price, the down payment, the months, what is paid and
 * still owed, the next payment and any overdue. A row opens the customer's amortization schedule.
 */
@Component({
  selector: 'app-sales-hire-purchases',
  imports: [PageHeaderComponent, DatePipe, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="'Hire Purchases'" [subtitle]="subtitle" />

      <dl class="shrink-0 m-0 grid grid-cols-2 gap-3 md:grid-cols-5">
        @for (t of tiles(); track t.label) {
          <div class="rounded-lg bg-white p-4">
            <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">{{ t.label }}</dt>
            <dd class="m-0 mt-1 text-lg font-semibold" [class.text-red-700]="t.alert">{{ t.value }}</dd>
          </div>
        }
      </dl>

      <div class="shrink-0 rounded-lg bg-white p-4 flex flex-wrap items-center gap-3">
        <label class="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" [checked]="overdueOnly()" (change)="overdueOnly.set($any($event.target).checked)" />
          Only those with overdue installments
        </label>
        <label class="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" [checked]="showInProgress()" (change)="showInProgress.set($any($event.target).checked)" />
          Include those not approved yet
        </label>
        <label class="flex-1 min-w-48">
          <span class="sr-only">Search hire purchases</span>
          <input type="search" class="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            placeholder="Search by number, customer, unit or project" [value]="search()"
            (input)="search.set($any($event.target).value)" />
        </label>
        <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="exportCsv()">
          <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">download</mat-icon> CSV
        </button>
        <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="load()">
          <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">refresh</mat-icon> Refresh
        </button>
      </div>

      <div class="shrink-0 rounded-lg bg-white">
        @if (loading()) {
          <p class="p-6 text-sm text-gray-600" role="status">Loading hire purchases…</p>
        } @else if (!rows().length) {
          <p class="p-6 text-sm text-gray-600">No hire purchase found.</p>
        } @else {
          <div class="overflow-x-auto p-4">
            <table class="w-full text-sm">
              <caption class="sr-only">Hire purchase accounts</caption>
              <thead>
                <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                  <th scope="col" class="py-2 pr-3">Customer</th>
                  <th scope="col" class="py-2 pr-3">Unit</th>
                  <th scope="col" class="py-2 pr-3 text-right">Price (TZS)</th>
                  <th scope="col" class="py-2 pr-3">Plan</th>
                  <th scope="col" class="py-2 pr-3">Paid</th>
                  <th scope="col" class="py-2 pr-3 text-right">Outstanding (TZS)</th>
                  <th scope="col" class="py-2 pr-3">Next payment</th>
                  <th scope="col" class="py-2 pr-3">Stage</th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.id) {
                  <tr class="border-b border-gray-100 hover:bg-gray-50 cursor-pointer" [class.bg-red-50]="row.paymentsOverdue > 0" (click)="open(row)">
                    <td class="py-3 pr-3">
                      <a class="font-medium text-primary hover:underline" [href]="'#'"
                        (click)="$event.preventDefault(); $event.stopPropagation(); open(row)">{{ row.customerName || '—' }}</a>
                      <span class="block text-xs text-gray-500">{{ row.assignedNumber }}</span>
                    </td>
                    <td class="py-3 pr-3 text-gray-900">
                      {{ row.unitName || '—' }}
                      @if (row.projectName) { <span class="block text-xs text-gray-500">{{ row.projectName }}</span> }
                    </td>
                    <td class="py-3 pr-3 text-right tabular-nums">{{ money(row.saleAmount) }}</td>
                    <td class="py-3 pr-3 text-gray-900 whitespace-nowrap">
                      {{ money(row.downPaymentAmount) }} down
                      <span class="block text-xs text-gray-500">{{ row.installmentMonths }} × {{ money(row.installmentAmount) }}</span>
                    </td>
                    <td class="py-3 pr-3 whitespace-nowrap">
                      {{ row.paymentsPaid }} of {{ row.payments }}
                      <span class="block text-xs text-gray-500">TZS {{ money(row.paidAmount) }}</span>
                    </td>
                    <td class="py-3 pr-3 text-right tabular-nums">
                      {{ money(row.outstandingAmount) }}
                      @if (row.paymentsOverdue) {
                        <span class="block text-xs font-semibold text-red-700">{{ row.paymentsOverdue }} overdue · {{ money(row.overdueAmount) }}</span>
                      }
                    </td>
                    <td class="py-3 pr-3 whitespace-nowrap">
                      @if (row.nextPaymentLabel) {
                        {{ row.nextPaymentLabel }}
                        <span class="block text-xs text-gray-500">
                          TZS {{ money(row.nextPaymentAmount) }}{{ row.nextPaymentDueOn ? ' · ' + (row.nextPaymentDueOn | date: 'mediumDate') : ' · before approval' }}
                        </span>
                      } @else {
                        <span class="text-green-700 font-medium">Fully paid</span>
                      }
                    </td>
                    <td class="py-3 pr-3 whitespace-nowrap">
                      <span class="rounded px-2 py-0.5 text-xs {{ stageClass(row.stage) }}">{{ label(row.stage) }}</span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </div>
  `,
})
export class SalesHirePurchases extends BaseComponent implements OnInit {
  override subtitle = 'Each customer buying on hire purchase: what is paid, what is owed, and what is overdue';

  readonly all = signal<SaleApplication[]>([]);
  readonly loading = signal(true);
  readonly overdueOnly = signal(false);
  readonly showInProgress = signal(true);
  readonly search = signal('');

  /** Hire purchases that are not rejected and have their plan. */
  readonly accounts = computed(() =>
    this.all().filter((r) => r.saleKind === 'HIRE_PURCHASE' && r.stage !== 'REJECTED' && !!r.installmentMonths));

  readonly rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.accounts()
      .filter((r) => this.showInProgress() || r.stage === 'SOLD')
      .filter((r) => !this.overdueOnly() || r.paymentsOverdue > 0)
      .filter((r) => !term || [r.assignedNumber, r.purchaseNumber, r.customerName, r.unitName, r.projectName]
        .some((text) => (text ?? '').toLowerCase().includes(term)));
  });

  readonly tiles = computed(() => {
    const sold = this.accounts().filter((r) => r.stage === 'SOLD');
    const overdue = sold.filter((r) => r.paymentsOverdue > 0);
    return [
      { label: 'Active accounts', value: String(sold.length), alert: false },
      { label: 'Price of units', value: 'TZS ' + tzs(sum(sold, (r) => r.saleAmount)), alert: false },
      { label: 'Collected', value: 'TZS ' + tzs(sum(sold, (r) => r.paidAmount)), alert: false },
      { label: 'Outstanding', value: 'TZS ' + tzs(sum(sold, (r) => r.outstandingAmount)), alert: false },
      {
        label: 'Overdue',
        value: `${overdue.length} · TZS ${tzs(sum(sold, (r) => r.overdueAmount))}`,
        alert: overdue.length > 0,
      },
    ];
  });

  readonly label = saleLabel;
  readonly stageClass = stageClass;
  readonly money = tzs;

  open(row: SaleApplication): void {
    void this.router.navigate([row.id], { relativeTo: this.route });
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const list = await this.fs.fetch({ query: SALES_APPLICATIONS, list: true, fetchPolicy: 'network-only' });
      this.all.set(Array.isArray(list) ? list : []);
    } finally {
      this.loading.set(false);
    }
  }

  exportCsv(): void {
    downloadCsv('hire-purchases.csv',
      ['Customer', 'Phone', 'Email', 'Application No.', 'Purchase No.', 'Unit', 'Project', 'Price', 'Down payment',
        'Months', 'Installment', 'Payments paid', 'Payments', 'Paid', 'Outstanding', 'Overdue payments',
        'Overdue amount', 'Next payment', 'Next amount', 'Next due', 'Stage'],
      this.rows().map((r) => [r.customerName, r.customerPhone, r.customerEmail, r.assignedNumber, r.purchaseNumber,
        r.unitName, r.projectName, r.saleAmount, r.downPaymentAmount, r.installmentMonths, r.installmentAmount,
        r.paymentsPaid, r.payments, r.paidAmount, r.outstandingAmount, r.paymentsOverdue, r.overdueAmount,
        r.nextPaymentLabel, r.nextPaymentAmount, r.nextPaymentDueOn, saleLabel(r.stage)]));
  }
}
