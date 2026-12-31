import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { SALES_APPLICATIONS, SaleApplication, downloadCsv, saleLabel, stageClass, sum, tzs } from './sales.shared';

type Kind = 'ALL' | 'OUTRIGHT' | 'HIRE_PURCHASE';
type Stage = 'ALL' | 'IN_PROGRESS' | 'SOLD' | 'REJECTED';

/**
 * Every application to buy a unit, outright or on hire purchase: the customer, the unit, the price, what is paid and
 * still owed, and where the sale stands. A row opens the application's page, where the sale is worked on (the bills,
 * the approval, the installments); a hire purchase also opens its schedule.
 */
@Component({
  selector: 'app-sales-applications',
  imports: [PageHeaderComponent, DatePipe, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="'Sales'" [subtitle]="subtitle" />

      <div class="shrink-0 rounded-lg bg-white p-4 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Kind of sale" class="inline-flex rounded-md border border-gray-200 p-0.5">
          @for (k of kinds; track k.key) {
            <button type="button" role="tab" class="rounded px-3 py-1.5 text-sm font-medium"
              [class]="kind() === k.key ? 'bg-primary text-white' : 'text-gray-700 hover:bg-gray-100'"
              [attr.aria-selected]="kind() === k.key" (click)="kind.set(k.key)">
              {{ k.label }} ({{ countKind(k.key) }})
            </button>
          }
        </div>
        <label class="flex items-center gap-2 text-sm text-gray-700">
          Stage
          <select class="rounded-md border border-gray-300 px-2 py-1.5 text-sm" [value]="stage()"
            (change)="stage.set($any($event.target).value)">
            @for (s of stages; track s.key) {
              <option [value]="s.key">{{ s.label }}</option>
            }
          </select>
        </label>
        <label class="flex-1 min-w-48">
          <span class="sr-only">Search sales</span>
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
          <p class="p-6 text-sm text-gray-600" role="status">Loading sales…</p>
        } @else if (!rows().length) {
          <p class="p-6 text-sm text-gray-600">No sales found.</p>
        } @else {
          <div class="overflow-x-auto p-4">
            <table class="w-full text-sm">
              <caption class="sr-only">Applications to buy a unit</caption>
              <thead>
                <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                  <th scope="col" class="py-2 pr-3">Application No.</th>
                  <th scope="col" class="py-2 pr-3">Customer</th>
                  <th scope="col" class="py-2 pr-3">Unit</th>
                  <th scope="col" class="py-2 pr-3">Kind</th>
                  <th scope="col" class="py-2 pr-3 text-right">Price (TZS)</th>
                  <th scope="col" class="py-2 pr-3 text-right">Paid (TZS)</th>
                  <th scope="col" class="py-2 pr-3 text-right">Outstanding (TZS)</th>
                  <th scope="col" class="py-2 pr-3">Stage</th>
                  <th scope="col" class="py-2 pr-3">Submitted</th>
                  <th scope="col" class="py-2 pr-3"><span class="sr-only">Schedule</span></th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.id) {
                  <tr class="border-b border-gray-100 hover:bg-gray-50 cursor-pointer" (click)="open(row)">
                    <td class="py-3 pr-3">
                      <a class="font-medium text-primary hover:underline" [href]="'#'"
                        (click)="$event.preventDefault(); $event.stopPropagation(); open(row)">{{ row.assignedNumber || '—' }}</a>
                      @if (row.purchaseNumber) {
                        <span class="block text-xs text-gray-500">{{ row.purchaseNumber }}</span>
                      }
                    </td>
                    <td class="py-3 pr-3 text-gray-900">
                      {{ row.customerName || '—' }}
                      @if (row.customerPhone) { <span class="block text-xs text-gray-500">{{ row.customerPhone }}</span> }
                    </td>
                    <td class="py-3 pr-3 text-gray-900">
                      {{ row.unitName || '—' }}
                      @if (row.projectName) { <span class="block text-xs text-gray-500">{{ row.projectName }}</span> }
                    </td>
                    <td class="py-3 pr-3 text-gray-900 whitespace-nowrap">
                      {{ label(row.saleKind) }}
                      @if (row.installmentMonths) { <span class="block text-xs text-gray-500">{{ row.installmentMonths }} months</span> }
                    </td>
                    <td class="py-3 pr-3 text-right tabular-nums">{{ row.saleAmount != null ? money(row.saleAmount) : '—' }}</td>
                    <td class="py-3 pr-3 text-right tabular-nums">{{ money(row.paidAmount) }}</td>
                    <td class="py-3 pr-3 text-right tabular-nums">
                      {{ money(row.outstandingAmount) }}
                      @if (row.paymentsOverdue) {
                        <span class="block text-xs font-semibold text-red-700">{{ row.paymentsOverdue }} overdue</span>
                      }
                    </td>
                    <td class="py-3 pr-3 whitespace-nowrap">
                      <span class="rounded px-2 py-0.5 text-xs {{ stageClass(row.stage) }}">{{ label(row.stage) }}</span>
                    </td>
                    <td class="py-3 pr-3 text-gray-900 whitespace-nowrap">{{ (row.submittedAt | date: 'mediumDate') || '—' }}</td>
                    <td class="py-3 pr-3 whitespace-nowrap">
                      @if (row.saleKind === 'HIRE_PURCHASE' && row.installmentMonths) {
                        <a class="text-primary hover:underline" [href]="'#'"
                          (click)="$event.preventDefault(); $event.stopPropagation(); openSchedule(row)">Schedule</a>
                      }
                    </td>
                  </tr>
                }
              </tbody>
              <tfoot>
                <tr class="font-semibold border-t border-gray-300">
                  <td class="py-2 pr-3" colspan="4">{{ rows().length }} sales</td>
                  <td class="py-2 pr-3 text-right tabular-nums">{{ money(total('saleAmount')) }}</td>
                  <td class="py-2 pr-3 text-right tabular-nums">{{ money(total('paidAmount')) }}</td>
                  <td class="py-2 pr-3 text-right tabular-nums">{{ money(total('outstandingAmount')) }}</td>
                  <td colspan="3"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        }
      </div>
    </div>
  `,
})
export class SalesApplications extends BaseComponent implements OnInit {
  override subtitle = 'Every application to buy a unit, outright or on hire purchase, and what it has paid and owes';

  readonly kinds: { key: Kind; label: string }[] = [
    { key: 'ALL', label: 'All' },
    { key: 'OUTRIGHT', label: 'Outright' },
    { key: 'HIRE_PURCHASE', label: 'Hire purchase' },
  ];
  readonly stages: { key: Stage; label: string }[] = [
    { key: 'ALL', label: 'All stages' },
    { key: 'IN_PROGRESS', label: 'In progress' },
    { key: 'SOLD', label: 'Sold' },
    { key: 'REJECTED', label: 'Rejected' },
  ];

  readonly all = signal<SaleApplication[]>([]);
  readonly loading = signal(true);
  readonly kind = signal<Kind>('ALL');
  readonly stage = signal<Stage>('ALL');
  readonly search = signal('');

  readonly rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.all()
      .filter((r) => this.kind() === 'ALL' || r.saleKind === this.kind())
      .filter((r) => this.stage() === 'ALL' || r.stage === this.stage())
      .filter((r) => !term || [r.assignedNumber, r.purchaseNumber, r.customerName, r.unitName, r.projectName]
        .some((text) => (text ?? '').toLowerCase().includes(term)));
  });

  readonly label = saleLabel;
  readonly stageClass = stageClass;
  readonly money = tzs;

  countKind(kind: Kind): number {
    return this.all().filter((r) => kind === 'ALL' || r.saleKind === kind).length;
  }

  total(key: 'saleAmount' | 'paidAmount' | 'outstandingAmount'): number {
    return sum(this.rows(), (r) => r[key]);
  }

  open(row: SaleApplication): void {
    void this.router.navigate([row.id], { relativeTo: this.route });
  }

  openSchedule(row: SaleApplication): void {
    void this.router.navigate(['..', 'hire-purchases', row.id], { relativeTo: this.route });
  }

  async ngOnInit(): Promise<void> {
    const kind = this.route.snapshot.queryParamMap.get('kind');
    if (kind === 'OUTRIGHT' || kind === 'HIRE_PURCHASE') this.kind.set(kind);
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
    downloadCsv('sales.csv',
      ['Application No.', 'Purchase No.', 'Customer', 'Phone', 'Email', 'Unit', 'Building', 'Project', 'Kind', 'Months',
        'Price', 'Down payment', 'Installment', 'Paid', 'Outstanding', 'Overdue payments', 'Overdue amount', 'Stage',
        'Status', 'Submitted', 'Next payment', 'Next amount', 'Next due'],
      this.rows().map((r) => [r.assignedNumber, r.purchaseNumber, r.customerName, r.customerPhone, r.customerEmail,
        r.unitName, r.buildingName, r.projectName, saleLabel(r.saleKind), r.installmentMonths, r.saleAmount,
        r.downPaymentAmount, r.installmentAmount, r.paidAmount, r.outstandingAmount, r.paymentsOverdue, r.overdueAmount,
        saleLabel(r.stage), saleLabel(r.status), r.submittedAt?.slice(0, 10), r.nextPaymentLabel, r.nextPaymentAmount,
        r.nextPaymentDueOn]));
  }
}
