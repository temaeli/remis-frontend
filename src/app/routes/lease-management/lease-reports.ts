import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import {
  LEASE_REPORT_ARREARS,
  LEASE_REPORT_BILLS,
  LEASE_REPORT_BY_PROJECT,
  LEASE_REPORT_BY_STATUS,
  LeaseArrear,
  LeaseBillRow,
  LeaseProjectSummary,
  LeaseStatusCount,
  downloadCsv,
  leaseClass,
  leaseLabel,
  sum,
  todayIso,
  tzs,
} from './lease.shared';

/**
 * The lease reports: leases by project, leases by status, the bills and their payments, and the rent and bills in
 * arrears as of a day. Each has its totals and a CSV download. Amounts are those the lease keeps, before what a bill
 * template adds; the bills report also shows each bill's own total.
 */
@Component({
  selector: 'app-lease-reports',
  imports: [PageHeaderComponent, DatePipe, MatIconModule, MatTabsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="'Lease Reports'" [subtitle]="subtitle" />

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
          <!-- Leases by project -->
          <mat-tab label="Leases by Project">
            <div class="flex justify-end gap-2 px-4 pt-3">
              <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="exportProjects()">
                <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">download</mat-icon> CSV
              </button>
            </div>
            <div class="overflow-x-auto p-4">
              <table class="w-full text-sm">
                <caption class="sr-only">Leases by project</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Project</th>
                    <th scope="col" class="py-2 pr-3 text-right">Units to let</th>
                    <th scope="col" class="py-2 pr-3 text-right">In progress</th>
                    <th scope="col" class="py-2 pr-3 text-right">Active</th>
                    <th scope="col" class="py-2 pr-3 text-right">Ended</th>
                    <th scope="col" class="py-2 pr-3 text-right">Monthly rent roll (TZS)</th>
                    <th scope="col" class="py-2 pr-3 text-right">Rent collected (TZS)</th>
                    <th scope="col" class="py-2 pr-3 text-right">Rent balance (TZS)</th>
                    <th scope="col" class="py-2 pr-3 text-right">Overdue (TZS)</th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of projects(); track p.projectName) {
                    <tr class="border-b border-gray-100">
                      <td class="py-2 pr-3 font-medium">{{ p.projectName }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.unitsForLease }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.leasesInProgress }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.activeLeases }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.endedLeases }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(p.monthlyRentRoll) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(p.rentCollected) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(p.rentBalance) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums" [class.text-red-700]="p.paymentsOverdue > 0">
                        {{ money(p.overdueAmount) }}
                        @if (p.paymentsOverdue) { <span class="block text-xs">{{ p.paymentsOverdue }} payments</span> }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td class="py-4 text-gray-600" colspan="9">{{ loading() ? 'Loading…' : 'No projects.' }}</td></tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3">Total</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(projects(), 'unitsForLease') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(projects(), 'leasesInProgress') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(projects(), 'activeLeases') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(projects(), 'endedLeases') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(projects(), 'monthlyRentRoll')) }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(projects(), 'rentCollected')) }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(projects(), 'rentBalance')) }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(projects(), 'overdueAmount')) }}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </mat-tab>

          <!-- Leases by status -->
          <mat-tab label="Leases by Status">
            <div class="flex justify-end gap-2 px-4 pt-3">
              <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="exportStatuses()">
                <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">download</mat-icon> CSV
              </button>
            </div>
            <div class="overflow-x-auto p-4">
              <table class="w-full text-sm">
                <caption class="sr-only">Lease applications by status</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Stage</th>
                    <th scope="col" class="py-2 pr-3">Status</th>
                    <th scope="col" class="py-2 pr-3 text-right">Leases</th>
                    <th scope="col" class="py-2 pr-3 text-right">Monthly rent they keep (TZS)</th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of statuses(); track s.stage + s.status) {
                    <tr class="border-b border-gray-100">
                      <td class="py-2 pr-3"><span class="rounded px-2 py-0.5 text-xs {{ cls(s.stage) }}">{{ label(s.stage) }}</span></td>
                      <td class="py-2 pr-3">{{ label(s.status) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ s.leases }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(s.monthlyRent) }}</td>
                    </tr>
                  } @empty {
                    <tr><td class="py-4 text-gray-600" colspan="4">{{ loading() ? 'Loading…' : 'No leases.' }}</td></tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3" colspan="2">Total</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ count(statuses(), 'leases') }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(total(statuses(), 'monthlyRent')) }}</td>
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
                <caption class="sr-only">Bills raised for leases</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Tenant</th>
                    <th scope="col" class="py-2 pr-3">Unit</th>
                    <th scope="col" class="py-2 pr-3">For</th>
                    <th scope="col" class="py-2 pr-3">Bill No.</th>
                    <th scope="col" class="py-2 pr-3">Raised</th>
                    <th scope="col" class="py-2 pr-3 text-right">Amount (TZS)</th>
                    <th scope="col" class="py-2 pr-3 text-right">Bill total (TZS)</th>
                    <th scope="col" class="py-2 pr-3">Paid</th>
                  </tr>
                </thead>
                <tbody>
                  @for (b of bills(); track $index) {
                    <tr class="border-b border-gray-100 hover:bg-gray-50 cursor-pointer" (click)="openLease(b.leaseId)">
                      <td class="py-2 pr-3">
                        {{ b.tenantName || '—' }}
                        @if (b.applicationNumber) { <span class="block text-xs text-gray-500">{{ b.applicationNumber }}</span> }
                      </td>
                      <td class="py-2 pr-3">{{ b.unitName }}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">
                        {{ b.label }}
                        @if (b.periodStart) { <span class="block text-xs text-gray-500">{{ b.periodStart | date: 'mediumDate' }} – {{ b.periodEnd | date: 'mediumDate' }}</span> }
                        @if (b.dueAt) { <span class="block text-xs text-gray-500">due {{ b.dueAt | date: 'mediumDate' }}</span> }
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
                    <tr><td class="py-4 text-gray-600" colspan="8">{{ loading() ? 'Loading…' : 'No bills.' }}</td></tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3" colspan="5">{{ bills().length }} bills · {{ paidBills() }} paid</td>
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
              Rent periods and bills of handed-over leases past their date and not paid as of the day chosen, billed or
              not. A day ahead shows what will be overdue by then.
            </p>
            <div class="overflow-x-auto p-4">
              <table class="w-full text-sm">
                <caption class="sr-only">Lease rent and bills in arrears</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Tenant</th>
                    <th scope="col" class="py-2 pr-3">Unit</th>
                    <th scope="col" class="py-2 pr-3">For</th>
                    <th scope="col" class="py-2 pr-3">Due</th>
                    <th scope="col" class="py-2 pr-3 text-right">Days overdue</th>
                    <th scope="col" class="py-2 pr-3 text-right">Amount (TZS)</th>
                    <th scope="col" class="py-2 pr-3">Bill</th>
                  </tr>
                </thead>
                <tbody>
                  @for (a of arrears(); track $index) {
                    <tr class="border-b border-gray-100 hover:bg-gray-50 cursor-pointer" (click)="openLease(a.leaseId)">
                      <td class="py-2 pr-3">
                        {{ a.tenantName || '—' }}
                        <span class="block text-xs text-gray-500">{{ contacts(a) }}</span>
                      </td>
                      <td class="py-2 pr-3">{{ a.unitName }}@if (a.projectName) { <span class="block text-xs text-gray-500">{{ a.projectName }}</span> }</td>
                      <td class="py-2 pr-3 whitespace-nowrap">{{ a.kind === 'RENT' ? a.label : label(a.kind) }}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">{{ a.dueOn | date: 'mediumDate' }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums text-red-700">{{ a.daysOverdue }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(a.amount) }}</td>
                      <td class="py-2 pr-3 text-xs">{{ a.billed ? a.billNumber : 'Not billed yet' }}</td>
                    </tr>
                  } @empty {
                    <tr><td class="py-4 text-gray-600" colspan="7">{{ arrearsLoading() ? 'Loading…' : 'Nothing is overdue as of this day.' }}</td></tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3" colspan="5">{{ arrears().length }} payments · {{ tenantsInArrears() }} leases</td>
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
export class LeaseReports extends BaseComponent implements OnInit {
  override subtitle = 'Leases by project and by status, bills and payments, and rent in arrears';

  readonly loading = signal(true);
  readonly projects = signal<LeaseProjectSummary[]>([]);
  readonly statuses = signal<LeaseStatusCount[]>([]);
  readonly allBills = signal<LeaseBillRow[]>([]);
  readonly billFilter = signal<'ALL' | 'PAID' | 'UNPAID'>('ALL');
  readonly arrears = signal<LeaseArrear[]>([]);
  readonly arrearsLoading = signal(false);
  readonly asOf = signal(todayIso());

  readonly bills = computed(() => this.allBills().filter((b) =>
    this.billFilter() === 'ALL' || (this.billFilter() === 'PAID') === !!b.paid));
  readonly paidBills = computed(() => this.bills().filter((b) => b.paid).length);
  readonly tenantsInArrears = computed(() => new Set(this.arrears().map((a) => a.leaseId)).size);

  readonly tiles = computed(() => {
    const p = this.projects();
    const overdue = this.total(p, 'overdueAmount');
    return [
      { label: 'Units to let', value: String(this.count(p, 'unitsForLease')), alert: false },
      { label: 'In progress', value: String(this.count(p, 'leasesInProgress')), alert: false },
      { label: 'Active leases', value: String(this.count(p, 'activeLeases')), alert: false },
      { label: 'Monthly rent roll', value: 'TZS ' + tzs(this.total(p, 'monthlyRentRoll')), alert: false },
      { label: 'Rent collected', value: 'TZS ' + tzs(this.total(p, 'rentCollected')), alert: false },
      { label: 'Overdue today', value: 'TZS ' + tzs(overdue), alert: overdue > 0 },
    ];
  });

  readonly label = leaseLabel;
  readonly cls = leaseClass;
  readonly money = tzs;

  count<T>(rows: T[], key: keyof T): number {
    return rows.reduce((n, r) => n + Number(r[key] ?? 0), 0);
  }

  total<T>(rows: T[], key: keyof T): number {
    return sum(rows, (r) => r[key] as unknown as number);
  }

  contacts(a: LeaseArrear): string {
    return [a.tenantPhone, a.tenantEmail].filter(Boolean).join(' · ');
  }

  async ngOnInit(): Promise<void> {
    try {
      const [projects, statuses, bills] = await Promise.all([
        this.fs.fetch({ query: LEASE_REPORT_BY_PROJECT, list: true, fetchPolicy: 'network-only' }),
        this.fs.fetch({ query: LEASE_REPORT_BY_STATUS, list: true, fetchPolicy: 'network-only' }),
        this.fs.fetch({ query: LEASE_REPORT_BILLS, list: true, fetchPolicy: 'network-only' }),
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
        query: LEASE_REPORT_ARREARS, variables: { asOf: this.asOf() }, list: true, fetchPolicy: 'network-only',
      });
      this.arrears.set(list ?? []);
    } finally {
      this.arrearsLoading.set(false);
    }
  }

  openLease(leaseId: string): void {
    void this.router.navigate(['..', 'leases', leaseId], { relativeTo: this.route });
  }

  exportProjects(): void {
    downloadCsv('leases-by-project.csv',
      ['Project', 'Units to let', 'In progress', 'Active', 'Ended', 'Monthly rent roll', 'Rent collected',
        'Rent balance', 'Overdue payments', 'Overdue amount'],
      this.projects().map((p) => [p.projectName, p.unitsForLease, p.leasesInProgress, p.activeLeases, p.endedLeases,
        p.monthlyRentRoll, p.rentCollected, p.rentBalance, p.paymentsOverdue, p.overdueAmount]));
  }

  exportStatuses(): void {
    downloadCsv('leases-by-status.csv', ['Stage', 'Status', 'Leases', 'Monthly rent they keep'],
      this.statuses().map((s) => [leaseLabel(s.stage), leaseLabel(s.status), s.leases, s.monthlyRent]));
  }

  exportBills(): void {
    downloadCsv('lease-bills.csv',
      ['Tenant', 'Application', 'Unit', 'Project', 'For', 'Period start', 'Period end', 'Due', 'Bill No.', 'Raised',
        'Amount', 'Bill total', 'Paid'],
      this.bills().map((b) => [b.tenantName, b.applicationNumber, b.unitName, b.projectName, b.label, b.periodStart,
        b.periodEnd, b.dueAt?.slice(0, 10), b.billNumber, b.raisedAt?.slice(0, 10), b.expectedAmount, b.billedAmount,
        b.paid ? 'Yes' : 'No']));
  }

  exportArrears(): void {
    downloadCsv(`lease-arrears-${this.asOf()}.csv`,
      ['Tenant', 'Phone', 'Email', 'Unit', 'Project', 'Lease status', 'For', 'Period start', 'Period end', 'Due',
        'Days overdue', 'Amount', 'Bill'],
      this.arrears().map((a) => [a.tenantName, a.tenantPhone, a.tenantEmail, a.unitName, a.projectName,
        leaseLabel(a.leaseStatus), a.kind === 'RENT' ? a.label : leaseLabel(a.kind), a.periodStart, a.periodEnd,
        a.dueOn, a.daysOverdue, a.amount, a.billed ? a.billNumber : 'Not billed yet']));
  }
}
