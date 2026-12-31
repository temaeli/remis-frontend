import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { HirePurchaseScheduleComponent } from '@shared/components/hire-purchase-schedule/hire-purchase-schedule.component';
import { NoContentComponent } from '@shared/components/no-content/no-content.component';
import { SALES_SCHEDULE, SaleSchedule, downloadCsv, saleLabel, stageClass } from './sales.shared';

/**
 * One customer's hire purchase: who, which unit, the plan, and its amortization schedule (no interest), with each
 * payment's date, bill and whether it is paid. The sale itself (its bills and installments) is worked on at the
 * application's page, which Open Application leads to.
 */
@Component({
  selector: 'app-sales-schedule',
  imports: [PageHeaderComponent, DatePipe, HirePurchaseScheduleComponent, NoContentComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-6">
      <page-header [title]="pageTitle()" [subtitle]="subtitle" [actionButtons]="actionButtons" />
      @if (loading()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600" role="status">Loading the schedule…</p>
      } @else if (data(); as d) {
        <section class="shrink-0 rounded-lg bg-white p-4" aria-label="The customer and the unit">
          <dl class="m-0 grid grid-cols-1 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Customer</dt>
              <dd class="m-0 font-medium">{{ d.application.customerName || '—' }}</dd>
              <dd class="m-0 text-xs text-gray-600">{{ contacts() }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Unit</dt>
              <dd class="m-0 font-medium">{{ d.application.unitName || '—' }}</dd>
              <dd class="m-0 text-xs text-gray-600">{{ place() }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Application</dt>
              <dd class="m-0 font-medium">{{ d.application.assignedNumber }}</dd>
              <dd class="m-0 text-xs text-gray-600">
                Submitted {{ (d.application.submittedAt | date: 'mediumDate') || '—' }} ·
                <span class="rounded px-1.5 py-0.5 {{ stageClass(d.application.stage) }}">{{ label(d.application.stage) }}</span>
              </dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase tracking-widest text-gray-500">Purchase</dt>
              <dd class="m-0 font-medium">{{ d.application.purchaseNumber || 'Not approved yet' }}</dd>
              @if (d.application.purchasedAt) {
                <dd class="m-0 text-xs text-gray-600">Recorded {{ d.application.purchasedAt | date: 'mediumDate' }}</dd>
              }
            </div>
          </dl>
        </section>
        <section class="shrink-0 rounded-lg bg-white p-4" aria-labelledby="schedule-title">
          <h2 id="schedule-title" class="m-0 mb-3 text-base font-semibold">Amortization schedule</h2>
          <app-hire-purchase-schedule [schedule]="d.schedule" />
        </section>
      } @else {
        <no-content label="This application is not a hire purchase, or it was not found." icon="info" />
      }
    </div>
  `,
})
export class SalesSchedulePage extends BaseComponent implements OnInit {
  override subtitle = 'The customer\'s payments, from the down payment to the last installment';

  readonly data = signal<SaleSchedule | null>(null);
  readonly loading = signal(true);
  readonly pageTitle = computed(() => {
    const a = this.data()?.application;
    return a ? `Hire Purchase · ${a.customerName ?? a.assignedNumber}` : 'Hire Purchase';
  });
  readonly contacts = computed(() => {
    const a = this.data()?.application;
    return [a?.customerPhone, a?.customerEmail].filter(Boolean).join(' · ');
  });
  readonly place = computed(() => {
    const a = this.data()?.application;
    return [a?.buildingName, a?.projectName].filter(Boolean).join(' · ');
  });

  readonly label = saleLabel;
  readonly stageClass = stageClass;

  readonly actionButtons: ActionButton[] = [
    { icon: 'arrow_back', label: 'Back to Hire Purchases', click: () => void this.router.navigate(['..'], { relativeTo: this.route }) },
    {
      icon: 'open_in_new',
      label: 'Open Application',
      toolTip: 'Its bills, installments and history, where the sale is worked on',
      click: () => void this.router.navigate(['../..', 'applications', this.id()], { relativeTo: this.route }),
    },
    { icon: 'download', label: 'Download CSV', click: () => this.exportCsv() },
    { icon: 'print', label: 'Print', click: () => window.print() },
  ];

  private id(): string {
    return this.route.snapshot.paramMap.get('id') ?? '';
  }

  async ngOnInit(): Promise<void> {
    try {
      const data = await this.fs.fetch({ query: SALES_SCHEDULE, variables: { processUid: this.id() }, fetchPolicy: 'network-only' });
      this.data.set(data?.schedule ? data : null);
    } finally {
      this.loading.set(false);
    }
  }

  exportCsv(): void {
    const d = this.data();
    if (!d) return;
    downloadCsv(`schedule-${d.application.assignedNumber ?? 'hire-purchase'}.csv`,
      ['#', 'Payment', 'Due', 'Amount', 'Paid to date', 'Balance after', 'Bill', 'Status'],
      d.schedule.rows.map((r) => [r.number, r.label, r.dueOn ?? 'Before approval', r.amount, r.paidToDate, r.balanceAfter,
        r.billNumber, saleLabel(r.status)]));
  }
}
