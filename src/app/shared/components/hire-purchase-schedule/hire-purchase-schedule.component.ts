import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { gql } from '@apollo/client/core';
import { responseGqlFields } from '@shared/fetch/graphql.constants';

/** One payment of a hire purchase schedule: number 0 is the down payment, then installments 1 to the months. */
export interface HirePurchaseScheduleRow {
  number: number;
  label?: string;
  /** Null for the down payment, which is paid before the purchase is approved. */
  dueOn?: string | null;
  amount: number;
  /** All the payments up to and including this one. */
  paidToDate: number;
  /** What is left of the price after this payment. */
  balanceAfter: number;
  billNumber?: string | null;
  paid?: boolean | null;
  /** PAID, OVERDUE, BILLED or NOT_BILLED. */
  status?: string | null;
}

/**
 * The amortization schedule of a hire purchase, with no interest: the down payment, then each monthly installment
 * of the rest of the price. Until the purchase is approved the dates are estimates counted from today.
 */
export interface HirePurchaseSchedule {
  unitName?: string | null;
  feeName?: string | null;
  saleAmount: number;
  downPaymentPercent?: number | null;
  downPaymentAmount: number;
  financedAmount: number;
  installmentMonths: number;
  installmentAmount?: number | null;
  lastInstallmentAmount?: number | null;
  startsOn?: string | null;
  endsOn?: string | null;
  estimated?: boolean | null;
  paymentsPaid?: number | null;
  paidAmount?: number | null;
  outstandingAmount?: number | null;
  paymentsOverdue?: number | null;
  rows: HirePurchaseScheduleRow[];
}

/** The schedule's fields, for any query that returns one. */
export const HIRE_PURCHASE_SCHEDULE_FIELDS = `
  unitName feeName saleAmount downPaymentPercent downPaymentAmount financedAmount installmentMonths
  installmentAmount lastInstallmentAmount startsOn endsOn estimated paymentsPaid paidAmount outstandingAmount
  paymentsOverdue
  rows { number label dueOn amount paidToDate balanceAfter billNumber paid status }
`;

/** The schedule a hire purchase of a unit for a fee over some months would have, before applying. Saves nothing. */
export const HIRE_PURCHASE_SCHEDULE_PREVIEW = gql`
  query hirePurchaseSchedulePreview($unitUid: String, $feeUid: String, $installmentMonths: Int) {
    hirePurchaseSchedulePreview(unitUid: $unitUid, feeUid: $feeUid, installmentMonths: $installmentMonths) {
      ${responseGqlFields(HIRE_PURCHASE_SCHEDULE_FIELDS)}
    }
  }
`;

const STATUS_LABEL: Record<string, string> = {
  PAID: 'Paid',
  OVERDUE: 'Overdue',
  BILLED: 'Billed',
  NOT_BILLED: 'Not billed yet',
};

const STATUS_CLASS: Record<string, string> = {
  PAID: 'bg-green-100 text-green-800',
  OVERDUE: 'bg-red-100 text-red-800',
  BILLED: 'bg-amber-100 text-amber-800',
  NOT_BILLED: 'bg-gray-100 text-gray-700',
};

/**
 * Shows a hire purchase's amortization schedule (no interest): what is paid, when, and what is left after each
 * payment, from the down payment to the last installment. Used where the applicant chooses the months, on the
 * application, and by staff.
 */
@Component({
  selector: 'app-hire-purchase-schedule',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = schedule();
    <section class="flex flex-col gap-3" aria-label="Payment schedule">
      <dl class="m-0 grid grid-cols-2 gap-x-4 gap-y-2 text-sm md:grid-cols-4">
        <div>
          <dt class="text-xs text-gray-500">Price</dt>
          <dd class="m-0 font-medium">TZS {{ money(s.saleAmount) }}</dd>
        </div>
        <div>
          <dt class="text-xs text-gray-500">Down payment{{ s.downPaymentPercent != null ? ' (' + percent(s.downPaymentPercent) + '%)' : '' }}</dt>
          <dd class="m-0 font-medium">TZS {{ money(s.downPaymentAmount) }}</dd>
        </div>
        <div>
          <dt class="text-xs text-gray-500">Paid in installments</dt>
          <dd class="m-0 font-medium">TZS {{ money(s.financedAmount) }}</dd>
        </div>
        <div>
          <dt class="text-xs text-gray-500">Monthly installment</dt>
          <dd class="m-0 font-medium">
            {{ s.installmentMonths }} × TZS {{ money(s.installmentAmount ?? 0) }}
            @if (lastDiffers()) {
              <span class="block text-xs font-normal text-gray-600">the last one TZS {{ money(s.lastInstallmentAmount ?? 0) }}</span>
            }
          </dd>
        </div>
        <div>
          <dt class="text-xs text-gray-500">First installment due</dt>
          <dd class="m-0 font-medium">{{ s.rows[1]?.dueOn ? (s.rows[1].dueOn | date: 'mediumDate') : '—' }}</dd>
        </div>
        <div>
          <dt class="text-xs text-gray-500">Last installment due</dt>
          <dd class="m-0 font-medium">{{ s.endsOn ? (s.endsOn | date: 'mediumDate') : '—' }}</dd>
        </div>
        <div>
          <dt class="text-xs text-gray-500">Interest</dt>
          <dd class="m-0 font-medium">None</dd>
        </div>
        <div>
          <dt class="text-xs text-gray-500">Total to pay</dt>
          <dd class="m-0 font-medium">TZS {{ money(s.saleAmount) }}</dd>
        </div>
        @if (!s.estimated) {
          <div>
            <dt class="text-xs text-gray-500">Paid so far</dt>
            <dd class="m-0 font-medium">TZS {{ money(s.paidAmount ?? 0) }} · {{ s.paymentsPaid ?? 0 }} of {{ s.rows.length }} payments</dd>
          </div>
          <div>
            <dt class="text-xs text-gray-500">Outstanding</dt>
            <dd class="m-0 font-medium">TZS {{ money(s.outstandingAmount ?? 0) }}</dd>
          </div>
          <div>
            <dt class="text-xs text-gray-500">Overdue installments</dt>
            <dd class="m-0 font-medium" [class.text-red-700]="(s.paymentsOverdue ?? 0) > 0">{{ s.paymentsOverdue ?? 0 }}</dd>
          </div>
        }
      </dl>
      @if (s.estimated) {
        <p class="m-0 rounded bg-blue-50 p-2 text-xs text-blue-900">
          The dates are estimates counted from today. The down payment is paid before the purchase is approved;
          installment 1 falls due one month after the approval, and each of the others a month after the one before.
          The amounts do not change.
        </p>
      }
      <div class="max-h-96 overflow-auto rounded border border-gray-200">
        <table class="w-full border-collapse text-sm">
          <caption class="sr-only">Every payment, from the down payment to the last installment</caption>
          <thead class="sticky top-0 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
            <tr>
              <th scope="col" class="px-3 py-2">#</th>
              <th scope="col" class="px-3 py-2">Payment</th>
              <th scope="col" class="px-3 py-2">Due</th>
              <th scope="col" class="px-3 py-2 text-right">Amount (TZS)</th>
              <th scope="col" class="px-3 py-2 text-right">Paid to date (TZS)</th>
              <th scope="col" class="px-3 py-2 text-right">Balance after (TZS)</th>
              @if (!s.estimated) {
                <th scope="col" class="px-3 py-2">Bill</th>
                <th scope="col" class="px-3 py-2">Status</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (r of s.rows; track r.number) {
              <tr class="border-t border-gray-100" [class.bg-red-50]="r.status === 'OVERDUE'">
                <td class="px-3 py-1.5 text-gray-600">{{ r.number }}</td>
                <td class="px-3 py-1.5">{{ r.label }}</td>
                <td class="px-3 py-1.5 whitespace-nowrap">
                  {{ r.dueOn ? (r.dueOn | date: 'mediumDate') : 'Before approval' }}
                </td>
                <td class="px-3 py-1.5 text-right tabular-nums">{{ money(r.amount) }}</td>
                <td class="px-3 py-1.5 text-right tabular-nums">{{ money(r.paidToDate) }}</td>
                <td class="px-3 py-1.5 text-right tabular-nums">{{ money(r.balanceAfter) }}</td>
                @if (!s.estimated) {
                  <td class="px-3 py-1.5 whitespace-nowrap">{{ r.billNumber || '—' }}</td>
                  <td class="px-3 py-1.5">
                    <span class="rounded px-2 py-0.5 text-xs {{ statusClass(r.status) }}">{{ statusLabel(r.status) }}</span>
                  </td>
                }
              </tr>
            }
          </tbody>
          <tfoot class="border-t border-gray-300 font-semibold">
            <tr>
              <td class="px-3 py-2" colspan="3">Total</td>
              <td class="px-3 py-2 text-right tabular-nums">{{ money(total()) }}</td>
              <td [attr.colspan]="s.estimated ? 2 : 4"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  `,
})
export class HirePurchaseScheduleComponent {
  readonly schedule = input.required<HirePurchaseSchedule>();

  /** The sum of every payment, counted in cents, which equals the price: there is no interest. */
  readonly total = computed(
    () => this.schedule().rows.reduce((cents, r) => cents + Math.round(Number(r.amount ?? 0) * 100), 0) / 100,
  );

  readonly lastDiffers = computed(() => {
    const s = this.schedule();
    return s.lastInstallmentAmount != null && s.installmentAmount != null
      && Number(s.lastInstallmentAmount) !== Number(s.installmentAmount);
  });

  money(amount: number | null | undefined): string {
    return Number(amount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  percent(value: number): string {
    return Number(value).toLocaleString('en-US', { maximumFractionDigits: 4 });
  }

  statusLabel(status?: string | null): string {
    return STATUS_LABEL[status ?? ''] ?? '—';
  }

  statusClass(status?: string | null): string {
    return STATUS_CLASS[status ?? ''] ?? STATUS_CLASS['NOT_BILLED'];
  }
}
