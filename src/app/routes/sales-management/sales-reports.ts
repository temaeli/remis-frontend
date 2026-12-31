import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import {
  SALES_REPORT_ARREARS,
  SALES_REPORT_BILLS,
  SALES_REPORT_BY_PROJECT,
  SALES_REPORT_BY_STATUS,
  SaleArrear,
  SaleBillRow,
  SaleProjectSummary,
  SaleStatusCount,
  downloadCsv,
  saleLabel,
  stageClass,
  sum,
  todayIso,
  tzs,
} from './sales.shared';

/**
 * The sales reports: sales by project, applications by status, the bills and their payments, and the installments
 * in arrears as of a day. Each has its totals and a CSV download. Amounts are those the application keeps, before
 * what a bill template adds; the bills report also shows each bill's own total.
 */
@Component({
  selector: 'app-sales-reports',
  imports: [PageHeaderComponent, DatePipe, MatIconModule, MatTabsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="'Sales Reports'" [subtitle]="subtitle" />

      <dl class="shrink-0 m-0 grid grid-cols-2 gap-3 md:grid-cols-6">
        @for (t of tiles(); track t.label) {
          <div class="rounded-lg bg-white p-4">
            <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">{{ t.label }}</dt>
            <dd class="m-0 mt-1 text-lg font-semibold" [class.text-red-700]="t.alert">{{ t.value }}</dd>
          </div>
        }
      </dl>

      <div class="shrink-0 rounded-lg bg-white">
        <mat-tab-group animationDuration="0ms" mat-stretch-tabs="false">
          <!-- Sales by project -->
          <mat-tab label="Sales by Project">
            <div class="flex justify-end gap-2 px-4 pt-3">
              <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="exportProjects()">
                <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">download</mat-icon> CSV
              </button>
            </div>
            <div class="overflow-x-auto p-4">
              <table class="w-full text-sm">
                <caption class="sr-only">Sales by project</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Project</th>
                    <th scope="col" class="py-2 pr-3 text-right">Units open to buy</th>
                    <th scope="col" class="py-2 pr-3 text-right">In progress</th>
                    <th scope="col" class="py-2 pr-3 text-right">Sold</th>
                    <th scope="col" class="py-2 pr-3 text-right">Outright</th>
                    <th scope="col" class="py-2 pr-3 text-right">Hire purchase</th>
                    <th scope="col" class="py-2 pr-3 text-right">Sales value (TZS)</th>
                    <th scope="col" class="py-2 pr-3 text-right">Collected (TZS)</th>
                    <th scope="col" class="py-2 pr-3 text-right">Outstanding (TZS)</th>
                    <th scope="col" class="py-2 pr-3 text-right">Overdue (TZS)</th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of projects(); track p.projectName) {
                    <tr class="border-b border-gray-100">
                      <td class="py-2 pr-3 font-medium">{{ p.projectName }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.unitsOnSale }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.applicationsInProgress }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.unitsSold }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.soldOutright }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.soldOnHirePurchase }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(p.salesValue) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(p.collectedAmount) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(p.outstandingAmount) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums" [class.text-red-700]="p.overdueAmount > 0">
                        {{ money(p.overdueAmount) }}{{ p.installmentsOverdue ? ' (' + p.installmentsOverdue + ')' : '' }}
                      </td>
                    </tr>
                  } @empty {
                    <tr><td class="py-4 text-gray-600" colspan="10">{{ loading() ? 'Loading…' : 'Nothing to show.' }}</td></tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3">Total</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(projects(), 'unitsOnSale') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(projects(), 'applicationsInProgress') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(projects(), 'unitsSold') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(projects(), 'soldOutright') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(projects(), 'soldOnHirePurchase') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(projects(), 'salesValue')) }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(projects(), 'collectedAmount')) }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(projects(), 'outstandingAmount')) }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(projects(), 'overdueAmount')) }}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </mat-tab>

          <!-- Applications by status -->
          <mat-tab label="Applications by Status">
            <div class="flex justify-end gap-2 px-4 pt-3">
              <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="exportStatuses()">
                <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">download</mat-icon> CSV
              </button>
            </div>
            <div class="overflow-x-auto p-4">
              <table class="w-full text-sm">
                <caption class="sr-only">Applications to buy a unit by status</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Kind</th>
                    <th scope="col" class="py-2 pr-3">Stage</th>
                    <th scope="col" class="py-2 pr-3">Workflow status</th>
                    <th scope="col" class="py-2 pr-3 text-right">Applications</th>
                    <th scope="col" class="py-2 pr-3 text-right">Price they keep (TZS)</th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of statuses(); track $index) {
                    <tr class="border-b border-gray-100">
                      <td class="py-2 pr-3">{{ label(s.saleKind) }}</td>
                      <td class="py-2 pr-3"><span class="rounded px-2 py-0.5 text-xs {{ stageClass(s.stage) }}">{{ label(s.stage) }}</span></td>
                      <td class="py-2 pr-3">{{ label(s.status) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ s.applications }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(s.saleAmount) }}</td>
                    </tr>
                  } @empty {
                    <tr><td class="py-4 text-gray-600" colspan="5">{{ loading() ? 'Loading…' : 'No applications to buy a unit yet.' }}</td></tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3" colspan="3">Total</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(statuses(), 'applications') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(statuses(), 'saleAmount')) }}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </mat-tab>

          <!-- Bills and payments -->
          <mat-tab label="Bills & Payments">
            <div class="flex flex-wrap items-center justify-end gap-3 px-4 pt-3">
              <label class="flex items-center gap-2 text-sm text-gray-700">
                Show
                <select class="rounded-md border border-gray-300 px-2 py-1.5 text-sm" [value]="billFilter()" (change)="billFilter.set($any($event.target).value)">
                  <option value="ALL">All bills</option>
                  <option value="PAID">Paid</option>
                  <option value="UNPAID">Not paid</option>
                </select>
              </label>
              <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="exportBills()">
                <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">download</mat-icon> CSV
              </button>
            </div>
            <div class="overflow-x-auto p-4">
              <table class="w-full text-sm">
                <caption class="sr-only">Bills raised for sales</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Application</th>
                    <th scope="col" class="py-2 pr-3">Customer</th>
                    <th scope="col" class="py-2 pr-3">Unit</th>
                    <th scope="col" class="py-2 pr-3">For</th>
                    <th scope="col" class="py-2 pr-3">Bill No.</th>
                    <th scope="col" class="py-2 pr-3">Raised</th>
                    <th scope="col" class="py-2 pr-3 text-right">Part of price (TZS)</th>
                    <th scope="col" class="py-2 pr-3 text-right">Bill total (TZS)</th>
                    <th scope="col" class="py-2 pr-3">Paid</th>
                  </tr>
                </thead>
                <tbody>
                  @for (b of bills(); track $index) {
                    <tr class="border-b border-gray-100">
                      <td class="py-2 pr-3">{{ b.applicationNumber }}</td>
                      <td class="py-2 pr-3">{{ b.customerName }}</td>
                      <td class="py-2 pr-3">{{ b.unitName }}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">
                        {{ b.label }}
                        @if (b.dueOn) { <span class="block text-xs text-gray-500">due {{ b.dueOn | date: 'mediumDate' }}</span> }
                      </td>
                      <td class="py-2 pr-3 whitespace-nowrap text-xs">{{ b.billNumber }}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">{{ b.raisedAt | date: 'mediumDate' }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(b.expectedAmount) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(b.billedAmount) }}</td>
                      <td class="py-2 pr-3">
                        <span class="rounded px-2 py-0.5 text-xs" [class]="b.paid ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'">{{ b.paid ? 'Paid' : 'Not paid' }}</span>
                      </td>
                    </tr>
                  } @empty {
                    <tr><td class="py-4 text-gray-600" colspan="9">{{ loading() ? 'Loading…' : 'No bills.' }}</td></tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3" colspan="6">{{ bills().length }} bills · {{ paidBills() }} paid</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(bills(), 'expectedAmount')) }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(bills(), 'billedAmount')) }}</td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </mat-tab>

          <!-- Arrears -->
          <mat-tab label="Arrears & Overdue">
            <div class="flex flex-wrap items-center justify-end gap-3 px-4 pt-3">
              <label class="flex items-center gap-2 text-sm text-gray-700">
                As of
                <input type="date" class="rounded-md border border-gray-300 px-2 py-1.5 text-sm" [value]="asOf()" (change)="setAsOf($any($event.target).value)" />
              </label>
              <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="exportArrears()">
                <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">download</mat-icon> CSV
              </button>
            </div>
            <p class="m-0 px-4 pt-2 text-xs text-gray-600">
              Hire purchase installments past their date and not paid as of the day chosen. A day ahead shows what will
              be overdue by then if nothing more is paid.
            </p>
            <div class="overflow-x-auto p-4">
              <table class="w-full text-sm">
                <caption class="sr-only">Installments in arrears</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Customer</th>
                    <th scope="col" class="py-2 pr-3">Application</th>
                    <th scope="col" class="py-2 pr-3">Unit</th>
                    <th scope="col" class="py-2 pr-3">Installment</th>
                    <th scope="col" class="py-2 pr-3">Due</th>
                    <th scope="col" class="py-2 pr-3 text-right">Days overdue</th>
                    <th scope="col" class="py-2 pr-3 text-right">Amount (TZS)</th>
                    <th scope="col" class="py-2 pr-3">Bill</th>
                  </tr>
                </thead>
                <tbody>
                  @for (a of arrears(); track $index) {
                    <tr class="border-b border-gray-100">
                      <td class="py-2 pr-3">
                        {{ a.customerName }}
                        <span class="block text-xs text-gray-500">{{ [a.customerPhone, a.customerEmail].filter(present).join(' · ') }}</span>
                      </td>
                      <td class="py-2 pr-3">
                        <a class="text-primary hover:underline" [href]="'#'" (click)="$event.preventDefault(); openSchedule(a.applicationId)">{{ a.applicationNumber }}</a>
                      </td>
                      <td class="py-2 pr-3">{{ a.unitName }}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">{{ a.label }}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">{{ a.dueOn | date: 'mediumDate' }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums text-red-700">{{ a.daysOverdue }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(a.amount) }}</td>
                      <td class="py-2 pr-3 text-xs">{{ a.billed ? a.billNumber : 'Not billed yet' }}</td>
                    </tr>
                  } @empty {
                    <tr><td class="py-4 text-gray-600" colspan="8">{{ arrearsLoading() ? 'Loading…' : 'No installment is overdue as of that day.' }}</td></tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3" colspan="6">{{ arrears().length }} installments · {{ customersInArrears() }} customers</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(arrears(), 'amount')) }}</td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </mat-tab>
        </mat-tab-group>
      </div>
    </div>
  `,
})
export class SalesReports extends BaseComponent implements OnInit {
  override subtitle = 'Sales by project, applications by status, bills and payments, and arrears';

  readonly loading = signal(true);
  readonly projects = signal<SaleProjectSummary[]>([]);
  readonly statuses = signal<SaleStatusCount[]>([]);
  readonly allBills = signal<SaleBillRow[]>([]);
  readonly billFilter = signal<'ALL' | 'PAID' | 'UNPAID'>('ALL');
  readonly arrears = signal<SaleArrear[]>([]);
  readonly arrearsLoading = signal(false);
  readonly asOf = signal(todayIso());

  readonly bills = computed(() => this.allBills().filter((b) =>
    this.billFilter() === 'ALL' || (this.billFilter() === 'PAID') === !!b.paid));
  readonly paidBills = computed(() => this.bills().filter((b) => b.paid).length);
  readonly customersInArrears = computed(() => new Set(this.arrears().map((a) => a.applicationId)).size);

  readonly tiles = computed(() => {
    const p = this.projects();
    const overdue = this.total(p, 'overdueAmount');
    return [
      { label: 'Units open to buy', value: String(this.count(p, 'unitsOnSale')), alert: false },
      { label: 'In progress', value: String(this.count(p, 'applicationsInProgress')), alert: false },
      { label: 'Units sold', value: String(this.count(p, 'unitsSold')), alert: false },
      { label: 'Sales value', value: 'TZS ' + tzs(this.total(p, 'salesValue')), alert: false },
      { label: 'Outstanding', value: 'TZS ' + tzs(this.total(p, 'outstandingAmount')), alert: false },
      { label: 'Overdue today', value: 'TZS ' + tzs(overdue), alert: overdue > 0 },
    ];
  });

  readonly label = saleLabel;
  readonly stageClass = stageClass;
  readonly money = tzs;
  readonly present = (v: unknown) => !!v;

  count<T>(rows: T[], key: keyof T): number {
    return rows.reduce((n, r) => n + Number(r[key] ?? 0), 0);
  }

  total<T>(rows: T[], key: keyof T): number {
    return sum(rows, (r) => r[key] as unknown as number);
  }

  async ngOnInit(): Promise<void> {
    try {
      const [projects, statuses, bills] = await Promise.all([
        this.fs.fetch({ query: SALES_REPORT_BY_PROJECT, list: true, fetchPolicy: 'network-only' }),
        this.fs.fetch({ query: SALES_REPORT_BY_STATUS, list: true, fetchPolicy: 'network-only' }),
        this.fs.fetch({ query: SALES_REPORT_BILLS, list: true, fetchPolicy: 'network-only' }),
      ]);
      this.projects.set(projects ?? []);
      this.statuses.set(statuses ?? []);
      this.allBills.set(bills ?? []);
    } finally {
      this.loading.set(false);
    }
    await this.loadArrears();
  }

  async setAsOf(day: string): Promise<void> {
    this.asOf.set(day || todayIso());
    await this.loadArrears();
  }

  private async loadArrears(): Promise<void> {
    this.arrearsLoading.set(true);
    try {
      const list = await this.fs.fetch({
        query: SALES_REPORT_ARREARS, variables: { asOf: this.asOf() }, list: true, fetchPolicy: 'network-only',
      });
      this.arrears.set(list ?? []);
    } finally {
      this.arrearsLoading.set(false);
    }
  }

  openSchedule(applicationId: string): void {
    void this.router.navigate(['..', 'hire-purchases', applicationId], { relativeTo: this.route });
  }

  exportProjects(): void {
    downloadCsv('sales-by-project.csv',
      ['Project', 'Units open to buy', 'In progress', 'Sold', 'Outright', 'Hire purchase', 'Sales value', 'Collected',
        'Outstanding', 'Overdue installments', 'Overdue amount'],
      this.projects().map((p) => [p.projectName, p.unitsOnSale, p.applicationsInProgress, p.unitsSold, p.soldOutright,
        p.soldOnHirePurchase, p.salesValue, p.collectedAmount, p.outstandingAmount, p.installmentsOverdue, p.overdueAmount]));
  }

  exportStatuses(): void {
    downloadCsv('sales-by-status.csv', ['Kind', 'Stage', 'Workflow status', 'Applications', 'Price they keep'],
      this.statuses().map((s) => [saleLabel(s.saleKind), saleLabel(s.stage), saleLabel(s.status), s.applications, s.saleAmount]));
  }

  exportBills(): void {
    downloadCsv('sales-bills.csv',
      ['Application', 'Customer', 'Unit', 'Project', 'Kind', 'For', 'Due', 'Bill No.', 'Raised', 'Part of price',
        'Bill total', 'Paid'],
      this.bills().map((b) => [b.applicationNumber, b.customerName, b.unitName, b.projectName, saleLabel(b.saleKind),
        b.label, b.dueOn, b.billNumber, b.raisedAt?.slice(0, 10), b.expectedAmount, b.billedAmount, b.paid ? 'Yes' : 'No']));
  }

  exportArrears(): void {
    downloadCsv(`sales-arrears-${this.asOf()}.csv`,
      ['Customer', 'Phone', 'Email', 'Application', 'Unit', 'Project', 'Installment', 'Due', 'Days overdue', 'Amount',
        'Bill'],
      this.arrears().map((a) => [a.customerName, a.customerPhone, a.customerEmail, a.applicationNumber, a.unitName,
        a.projectName, a.label, a.dueOn, a.daysOverdue, a.amount, a.billed ? a.billNumber : 'Not billed yet']));
  }
}
