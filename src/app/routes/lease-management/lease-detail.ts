import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { NoContentComponent } from '@shared/components/no-content/no-content.component';
import { LEASE_MANAGEMENT_SCHEDULE, LeaseSchedule, downloadCsv, leaseClass, leaseLabel, sum, tzs } from './lease.shared';

/**
 * One lease: the tenant, the unit, the term and rent, and its rent schedule — each billing period of the term, its
 * rent with the escalation, the day it is due, its bill and whether it is paid — then every bill raised for it.
 * A lease applied for through the portal or the desk is worked on at its application's page, which Open Application
 * leads to.
 */
@Component({
  selector: 'app-lease-detail',
  imports: [PageHeaderComponent, DatePipe, NoContentComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-6">
      <page-header [title]="pageTitle()" [subtitle]="subtitle" [actionButtons]="buttons()" />
      @if (loading()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600" role="status">Loading the lease…</p>
      } @else if (data(); as d) {
        <section class="shrink-0 rounded-lg bg-white p-4" aria-label="The tenant, the unit and the term">
          <dl class="m-0 grid grid-cols-1 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Tenant</dt>
              <dd class="m-0 font-medium">{{ d.lease.tenantName || '—' }}</dd>
              <dd class="m-0 text-xs text-gray-600">{{ label(d.lease.tenantType) }}{{ contacts() ? ' · ' + contacts() : '' }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Unit</dt>
              <dd class="m-0 font-medium">{{ d.lease.unitName || '—' }}</dd>
              <dd class="m-0 text-xs text-gray-600">{{ place() }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Status</dt>
              <dd class="m-0"><span class="rounded px-2 py-0.5 text-xs {{ cls(d.lease.stage) }}">{{ label(d.lease.status) }}</span></dd>
              <dd class="m-0 text-xs text-gray-600">
                {{ d.lease.applicationNumber ? 'Application ' + d.lease.applicationNumber : 'Booked from the unit' }}{{ d.lease.leaseNumber ? ' · Lease ' + d.lease.leaseNumber : '' }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Term</dt>
              <dd class="m-0 font-medium">{{ d.lease.leaseStart | date: 'mediumDate' }} to {{ d.lease.leaseEnd | date: 'mediumDate' }}</dd>
              <dd class="m-0 text-xs text-gray-600">{{ d.lease.intendedUse || '' }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Rent</dt>
              <dd class="m-0 font-medium">TZS {{ money(d.lease.monthlyRent) }} a month</dd>
              <dd class="m-0 text-xs text-gray-600">
                Billed {{ label(d.lease.billingFrequency).toLowerCase() }}{{ Number(d.lease.escalationPercent) ? ' · rises ' + d.lease.escalationPercent + '% each year' : ' · no escalation' }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Security deposit</dt>
              <dd class="m-0 font-medium">TZS {{ money(d.lease.securityDeposit) }}</dd>
              <dd class="m-0 text-xs text-gray-600">{{ upfront(d.lease.depositPaid) }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Rent paid</dt>
              <dd class="m-0 font-medium">TZS {{ money(d.lease.rentPaid) }} of {{ money(d.lease.termRent) }}</dd>
              <dd class="m-0 text-xs text-gray-600">{{ d.lease.rentPeriodsPaid }} of {{ d.lease.rentPeriods }} periods · balance TZS {{ money(d.lease.rentBalance) }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Dates</dt>
              <dd class="m-0 text-xs text-gray-700">Booked {{ (d.lease.bookedAt | date: 'mediumDate') || '—' }}</dd>
              @if (d.lease.approvedAt) { <dd class="m-0 text-xs text-gray-700">Approved {{ d.lease.approvedAt | date: 'mediumDate' }}</dd> }
              @if (d.lease.handedOverAt) { <dd class="m-0 text-xs text-gray-700">Handed over {{ d.lease.handedOverAt | date: 'mediumDate' }}</dd> }
              @if (d.lease.closedAt) {
                <dd class="m-0 text-xs text-gray-700">Closed {{ d.lease.closedAt | date: 'mediumDate' }}{{ d.lease.closeReason ? ': ' + d.lease.closeReason : '' }}</dd>
              }
            </div>
          </dl>
          @if (d.lease.paymentsOverdue) {
            <p class="m-0 mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
              {{ d.lease.paymentsOverdue }} {{ d.lease.paymentsOverdue === 1 ? 'payment is' : 'payments are' }} overdue: TZS {{ money(d.lease.overdueAmount) }}.
            </p>
          } @else if (!d.lease.handedOverAt && d.lease.stage === 'IN_PROGRESS') {
            <p class="m-0 mt-3 rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900">
              The schedule is planned: rent falls due once the unit is handed over.
            </p>
          }
        </section>

        <section class="shrink-0 rounded-lg bg-white p-4" aria-labelledby="rent-title">
          <h2 id="rent-title" class="m-0 mb-1 text-base font-semibold">Rent schedule</h2>
          <p class="m-0 mb-3 text-xs text-gray-600">
            Rent is paid in advance: it is due on a period's first day, or on its bill's due date once billed. The rent rises by the escalation once each full year of the lease.
          </p>
          @if (!d.periods.length) {
            <p class="m-0 text-sm text-gray-600">This lease has no term to schedule.</p>
          } @else {
            <div class="overflow-x-auto max-h-[28rem] overflow-y-auto">
              <table class="w-full text-sm">
                <caption class="sr-only">Rent periods of the lease</caption>
                <thead class="sticky top-0 bg-white">
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">#</th>
                    <th scope="col" class="py-2 pr-3">Period</th>
                    <th scope="col" class="py-2 pr-3 text-right">Months</th>
                    <th scope="col" class="py-2 pr-3">Due</th>
                    <th scope="col" class="py-2 pr-3 text-right">Rent (TZS)</th>
                    <th scope="col" class="py-2 pr-3">Bill</th>
                    <th scope="col" class="py-2 pr-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of d.periods; track p.number) {
                    <tr class="border-b border-gray-100" [class.bg-red-50]="p.status === 'OVERDUE'">
                      <td class="py-2 pr-3 tabular-nums">{{ p.number }}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">{{ p.periodStart | date: 'mediumDate' }} – {{ p.periodEnd | date: 'mediumDate' }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ p.months }}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">{{ p.dueOn | date: 'mediumDate' }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(p.amount) }}</td>
                      <td class="py-2 pr-3">
                        {{ p.billNumber || '—' }}
                        @if (p.billType === 'INITIAL_RENT') { <span class="block text-xs text-gray-500">Initial rent</span> }
                      </td>
                      <td class="py-2 pr-3"><span class="rounded px-2 py-0.5 text-xs {{ cls(p.status) }}">{{ label(p.status) }}</span></td>
                    </tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3" colspan="4">Rent of the term{{ cancelled() ? ' (without the ' + cancelled() + ' cancelled)' : '' }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(d.lease.termRent) }}</td>
                    <td colspan="2"></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          }
        </section>

        <section class="shrink-0 rounded-lg bg-white p-4" aria-labelledby="bills-title">
          <h2 id="bills-title" class="m-0 mb-3 text-base font-semibold">Bills</h2>
          @if (!d.bills.length) {
            <p class="m-0 text-sm text-gray-600">No bill has been raised for this lease.</p>
          } @else {
            <div class="overflow-x-auto">
              <table class="w-full text-sm">
                <caption class="sr-only">Bills raised for the lease</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Bill</th>
                    <th scope="col" class="py-2 pr-3">For</th>
                    <th scope="col" class="py-2 pr-3">Period</th>
                    <th scope="col" class="py-2 pr-3">Due</th>
                    <th scope="col" class="py-2 pr-3 text-right">Amount (TZS)</th>
                    <th scope="col" class="py-2 pr-3 text-right">Bill total (TZS)</th>
                    <th scope="col" class="py-2 pr-3">Paid</th>
                  </tr>
                </thead>
                <tbody>
                  @for (b of d.bills; track $index) {
                    <tr class="border-b border-gray-100">
                      <td class="py-2 pr-3">{{ b.billNumber || '—' }}
                        <span class="block text-xs text-gray-500">Raised {{ (b.raisedAt | date: 'mediumDate') || '—' }}</span>
                      </td>
                      <td class="py-2 pr-3">{{ b.label }}</td>
                      <td class="py-2 pr-3 whitespace-nowrap">
                        @if (b.periodStart) { {{ b.periodStart | date: 'mediumDate' }} – {{ b.periodEnd | date: 'mediumDate' }} } @else { — }
                      </td>
                      <td class="py-2 pr-3 whitespace-nowrap">{{ (b.dueAt | date: 'mediumDate') || '—' }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(b.expectedAmount) }}</td>
                      <td class="py-2 pr-3 text-right tabular-nums">{{ money(b.billedAmount) }}</td>
                      <td class="py-2 pr-3">
                        <span class="rounded px-2 py-0.5 text-xs {{ cls(b.paid ? 'PAID' : 'BILLED') }}">{{ b.paid ? 'Paid' : 'Not paid' }}</span>
                      </td>
                    </tr>
                  }
                </tbody>
                <tfoot>
                  <tr class="font-semibold border-t border-gray-300">
                    <td class="py-2 pr-3" colspan="4">{{ d.bills.length }} bills</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(billsTotal()) }}</td>
                    <td class="py-2 pr-3 text-right tabular-nums">{{ money(billedTotal()) }}</td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          }
        </section>
      } @else {
        <no-content label="This lease was not found." icon="info" />
      }
    </div>
  `,
})
export class LeaseDetailPage extends BaseComponent implements OnInit {
  override subtitle = 'The term, the rent schedule and the bills of the lease';

  readonly data = signal<LeaseSchedule | null>(null);
  readonly loading = signal(true);
  readonly pageTitle = computed(() => {
    const l = this.data()?.lease;
    return l ? `Lease · ${l.tenantName ?? l.unitName ?? ''}` : 'Lease';
  });
  readonly contacts = computed(() => {
    const l = this.data()?.lease;
    return [l?.tenantPhone, l?.tenantEmail].filter(Boolean).join(' · ');
  });
  readonly place = computed(() => {
    const l = this.data()?.lease;
    return [l?.buildingName, l?.projectName].filter(Boolean).join(' · ');
  });
  readonly cancelled = computed(() => (this.data()?.periods ?? []).filter((p) => p.status === 'CANCELLED').length);
  readonly billsTotal = computed(() => sum(this.data()?.bills ?? [], (b) => b.expectedAmount));
  readonly billedTotal = computed(() => sum(this.data()?.bills ?? [], (b) => b.billedAmount));

  readonly buttons = computed<ActionButton[]>(() => {
    const l = this.data()?.lease;
    const buttons: ActionButton[] = [
      { icon: 'arrow_back', label: 'Back to Leases', click: () => void this.router.navigate(['..'], { relativeTo: this.route }) },
    ];
    if (l?.applicationId) {
      buttons.push({
        icon: 'open_in_new',
        label: 'Open Application',
        toolTip: 'Its bills, approval, agreement and history, where the lease is worked on',
        click: () => void this.router.navigate(['../..', 'applications', l.applicationId], { relativeTo: this.route }),
      });
    }
    if (l?.unitId) {
      buttons.push({ icon: 'domain', label: 'Open Unit', click: () => void this.router.navigate(['/unit-management/units', l.unitId]) });
    }
    if (l) {
      buttons.push({ icon: 'download', label: 'Download CSV', click: () => this.exportCsv() });
      buttons.push({ icon: 'print', label: 'Print', click: () => window.print() });
    }
    return buttons;
  });

  readonly label = leaseLabel;
  readonly cls = leaseClass;
  readonly money = tzs;
  readonly Number = Number;

  upfront(paid?: boolean | null): string {
    return paid === true ? 'Paid' : paid === false ? 'Billed, not paid' : 'Not billed yet';
  }

  async ngOnInit(): Promise<void> {
    try {
      const id = this.route.snapshot.paramMap.get('id') ?? '';
      const data = await this.fs.fetch({ query: LEASE_MANAGEMENT_SCHEDULE, variables: { leaseUid: id }, fetchPolicy: 'network-only' });
      this.data.set(data?.lease ? data : null);
    } finally {
      this.loading.set(false);
    }
  }

  exportCsv(): void {
    const d = this.data();
    if (!d) return;
    downloadCsv(`lease-${(d.lease.tenantName ?? 'schedule').replace(/[^A-Za-z0-9]+/g, '-')}.csv`,
      ['#', 'Period start', 'Period end', 'Months', 'Due', 'Rent', 'Bill', 'Bill type', 'Status'],
      d.periods.map((p) => [p.number, p.periodStart, p.periodEnd, p.months, p.dueOn, p.amount, p.billNumber,
        leaseLabel(p.billType), leaseLabel(p.status)]));
  }
}
