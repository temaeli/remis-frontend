import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { LEASE_MANAGEMENT_LEASES, LeaseRow, downloadCsv, leaseClass, leaseLabel, sum, tzs } from './lease.shared';

type Stage = 'ACTIVE' | 'IN_PROGRESS' | 'ENDED' | 'NOT_PROCEEDED' | 'ALL';

/**
 * Every lease application, booked from a unit or applied for through the portal or the desk: the tenant, the unit,
 * the term and rent, where it stands, and the rent paid, owed and overdue. A row opens the lease: its rent schedule
 * and bills.
 */
@Component({
  selector: 'app-lease-list',
  imports: [PageHeaderComponent, DatePipe, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="'Leases'" [subtitle]="subtitle" />

      <dl class="shrink-0 m-0 grid grid-cols-2 gap-3 md:grid-cols-5">
        @for (t of tiles(); track t.label) {
          <div class="rounded-lg bg-white p-4">
            <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">{{ t.label }}</dt>
            <dd class="m-0 mt-1 text-lg font-semibold" [class.text-red-700]="t.alert">{{ t.value }}</dd>
          </div>
        }
      </dl>

      <div class="shrink-0 rounded-lg bg-white p-4 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Which leases" class="inline-flex flex-wrap rounded-md border border-gray-200 p-0.5">
          @for (s of stages; track s.key) {
            <button type="button" role="tab" class="rounded px-3 py-1.5 text-sm font-medium"
              [class]="stage() === s.key ? 'bg-primary text-white' : 'text-gray-700 hover:bg-gray-100'"
              [attr.aria-selected]="stage() === s.key" (click)="stage.set(s.key)">
              {{ s.label }} ({{ count(s.key) }})
            </button>
          }
        </div>
        <label class="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" [checked]="overdueOnly()" (change)="overdueOnly.set($any($event.target).checked)" />
          Only overdue
        </label>
        <label class="flex-1 min-w-48">
          <span class="sr-only">Search leases</span>
          <input type="search" class="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            placeholder="Search by tenant, unit, project or number" [value]="search()" (input)="search.set($any($event.target).value)" />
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
          <p class="p-6 text-sm text-gray-600" role="status">Loading leases…</p>
        } @else if (!rows().length) {
          <p class="p-6 text-sm text-gray-600">No leases found.</p>
        } @else {
          <div class="overflow-x-auto p-4">
            <table class="w-full text-sm">
              <caption class="sr-only">Lease applications</caption>
              <thead>
                <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                  <th scope="col" class="py-2 pr-3">Tenant</th>
                  <th scope="col" class="py-2 pr-3">Unit</th>
                  <th scope="col" class="py-2 pr-3">Term</th>
                  <th scope="col" class="py-2 pr-3 text-right">Rent (TZS)</th>
                  <th scope="col" class="py-2 pr-3">Status</th>
                  <th scope="col" class="py-2 pr-3 text-right">Rent paid (TZS)</th>
                  <th scope="col" class="py-2 pr-3 text-right">Balance (TZS)</th>
                  <th scope="col" class="py-2 pr-3">Next rent</th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.id) {
                  <tr class="border-b border-gray-100 hover:bg-gray-50 cursor-pointer" [class.bg-red-50]="row.paymentsOverdue > 0" (click)="open(row)">
                    <td class="py-3 pr-3">
                      <a class="font-medium text-primary hover:underline" [href]="'#'"
                        (click)="$event.preventDefault(); $event.stopPropagation(); open(row)">{{ row.tenantName || '—' }}</a>
                      <span class="block text-xs text-gray-500">{{ label(row.tenantType) }}{{ row.applicationNumber ? ' · ' + row.applicationNumber : '' }}</span>
                    </td>
                    <td class="py-3 pr-3 text-gray-900">
                      {{ row.unitName || '—' }}
                      @if (row.projectName) { <span class="block text-xs text-gray-500">{{ row.projectName }}</span> }
                    </td>
                    <td class="py-3 pr-3 whitespace-nowrap">
                      {{ row.leaseStart | date: 'mediumDate' }}
                      <span class="block text-xs text-gray-500">to {{ row.leaseEnd | date: 'mediumDate' }}</span>
                    </td>
                    <td class="py-3 pr-3 text-right tabular-nums">
                      {{ money(row.monthlyRent) }}
                      <span class="block text-xs text-gray-500">a month · billed {{ label(row.billingFrequency).toLowerCase() }}</span>
                    </td>
                    <td class="py-3 pr-3 whitespace-nowrap">
                      <span class="rounded px-2 py-0.5 text-xs {{ cls(row.stage) }}">{{ label(row.status) }}</span>
                    </td>
                    <td class="py-3 pr-3 text-right tabular-nums">
                      {{ money(row.rentPaid) }}
                      <span class="block text-xs text-gray-500">{{ row.rentPeriodsPaid }} of {{ row.rentPeriods }} periods</span>
                    </td>
                    <td class="py-3 pr-3 text-right tabular-nums">
                      {{ money(row.rentBalance) }}
                      @if (row.paymentsOverdue) {
                        <span class="block text-xs font-semibold text-red-700">{{ row.paymentsOverdue }} overdue · {{ money(row.overdueAmount) }}</span>
                      }
                    </td>
                    <td class="py-3 pr-3 whitespace-nowrap">
                      @if (row.nextRentDueOn) {
                        {{ row.nextRentDueOn | date: 'mediumDate' }}
                        <span class="block text-xs text-gray-500">TZS {{ money(row.nextRentAmount) }}</span>
                      } @else {
                        <span class="text-gray-500">—</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
              <tfoot>
                <tr class="font-semibold border-t border-gray-300">
                  <td class="py-2 pr-3" colspan="3">{{ rows().length }} leases</td>
                  <td class="py-2 pr-3 text-right tabular-nums">{{ money(total('monthlyRent')) }}</td>
                  <td></td>
                  <td class="py-2 pr-3 text-right tabular-nums">{{ money(total('rentPaid')) }}</td>
                  <td class="py-2 pr-3 text-right tabular-nums">{{ money(total('rentBalance')) }}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        }
      </div>
    </div>
  `,
})
export class LeaseList extends BaseComponent implements OnInit {
  override subtitle = 'Every lease, booked from a unit or applied for, and its rent paid, owed and overdue';

  readonly stages: { key: Stage; label: string }[] = [
    { key: 'ACTIVE', label: 'Active' },
    { key: 'IN_PROGRESS', label: 'In progress' },
    { key: 'ENDED', label: 'Ended' },
    { key: 'NOT_PROCEEDED', label: 'Not proceeded' },
    { key: 'ALL', label: 'All' },
  ];

  readonly all = signal<LeaseRow[]>([]);
  readonly loading = signal(true);
  readonly stage = signal<Stage>('ACTIVE');
  readonly overdueOnly = signal(false);
  readonly search = signal('');

  readonly rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.all()
      .filter((r) => this.stage() === 'ALL' || r.stage === this.stage())
      .filter((r) => !this.overdueOnly() || r.paymentsOverdue > 0)
      .filter((r) => !term || [r.tenantName, r.unitName, r.projectName, r.applicationNumber, r.leaseNumber]
        .some((text) => (text ?? '').toLowerCase().includes(term)));
  });

  readonly tiles = computed(() => {
    const active = this.all().filter((r) => r.stage === 'ACTIVE');
    const owing = this.all().filter((r) => r.paymentsOverdue > 0);
    return [
      { label: 'Active leases', value: String(active.length), alert: false },
      { label: 'In progress', value: String(this.count('IN_PROGRESS')), alert: false },
      { label: 'Monthly rent roll', value: 'TZS ' + tzs(sum(active, (r) => r.monthlyRent)), alert: false },
      { label: 'Rent collected', value: 'TZS ' + tzs(sum(this.all(), (r) => r.rentPaid)), alert: false },
      { label: 'Overdue', value: `${owing.length} · TZS ${tzs(sum(owing, (r) => r.overdueAmount))}`, alert: owing.length > 0 },
    ];
  });

  readonly label = leaseLabel;
  readonly cls = leaseClass;
  readonly money = tzs;

  count(stage: Stage): number {
    return this.all().filter((r) => stage === 'ALL' || r.stage === stage).length;
  }

  total(key: 'monthlyRent' | 'rentPaid' | 'rentBalance'): number {
    return sum(this.rows(), (r) => r[key]);
  }

  open(row: LeaseRow): void {
    void this.router.navigate([row.id], { relativeTo: this.route });
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const list = await this.fs.fetch({ query: LEASE_MANAGEMENT_LEASES, list: true, fetchPolicy: 'network-only' });
      this.all.set(Array.isArray(list) ? list : []);
      // No active lease: show them all rather than an empty page.
      if (this.stage() === 'ACTIVE' && !this.count('ACTIVE')) this.stage.set('ALL');
    } finally {
      this.loading.set(false);
    }
  }

  exportCsv(): void {
    downloadCsv('leases.csv',
      ['Tenant', 'Tenant type', 'Phone', 'Email', 'Unit', 'Building', 'Project', 'Application', 'Lease No.', 'Status',
        'Stage', 'Start', 'End', 'Monthly rent', 'Billed', 'Escalation %', 'Security deposit', 'Rent periods',
        'Periods paid', 'Term rent', 'Rent paid', 'Balance', 'Overdue', 'Overdue amount', 'Next rent due', 'Next rent'],
      this.rows().map((r) => [r.tenantName, leaseLabel(r.tenantType), r.tenantPhone, r.tenantEmail, r.unitName,
        r.buildingName, r.projectName, r.applicationNumber, r.leaseNumber, leaseLabel(r.status), leaseLabel(r.stage),
        r.leaseStart, r.leaseEnd, r.monthlyRent, leaseLabel(r.billingFrequency), r.escalationPercent, r.securityDeposit,
        r.rentPeriods, r.rentPeriodsPaid, r.termRent, r.rentPaid, r.rentBalance, r.paymentsOverdue, r.overdueAmount,
        r.nextRentDueOn, r.nextRentAmount]));
  }
}
