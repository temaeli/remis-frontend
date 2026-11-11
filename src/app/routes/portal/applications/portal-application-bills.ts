import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { FetchService } from '@shared/fetch/fetch.service';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { DESK_APPLICATION_BILLS } from '@routes/applications/application-desk.shared';
import { ApplicationBill, MY_APPLICATION_BILLS, statusClass } from './portal-application.shared';

/**
 * The Billing tab of an application: the bills raised on it, each when staff
 * acted at a step that charges something (application fee, deposit, balance).
 * A bill shows its control number once GePG has issued one; its lines open
 * beneath it.
 *
 * Used by the portal (the applicant's own application) and, with `staff`, by
 * the staff Applications module (any application).
 */
@Component({
  selector: 'app-portal-application-bills',
  imports: [DatePipe, DecimalPipe, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading()) {
      <p class="p-6 text-sm text-gray-600">Loading the bills…</p>
    } @else if (!bills().length) {
      <p class="p-6 text-sm text-gray-600">
        No bills have been issued for this application yet. A bill appears here when
        {{ staff() ? 'the application passes' : 'your application reaches' }} a step that charges a fee.
      </p>
    } @else {
      <div class="overflow-x-auto p-4">
        <table class="w-full text-sm">
          <caption class="sr-only">Bills on this application</caption>
          <thead>
            <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
              <th scope="col" class="py-2 pr-3">Bill No.</th>
              <th scope="col" class="py-2 pr-3">Control No.</th>
              <th scope="col" class="py-2 pr-3">For</th>
              <th scope="col" class="py-2 pr-3 text-right">Amount</th>
              <th scope="col" class="py-2 pr-3">Expires</th>
              <th scope="col" class="py-2 pr-3">Status</th>
              <th scope="col" class="py-2"><span class="sr-only">Lines</span></th>
            </tr>
          </thead>
          <tbody>
            @for (bill of bills(); track bill.uid) {
              <tr class="border-b border-gray-100 align-top">
                <td class="py-3 pr-3 font-medium text-gray-900">{{ bill.billNumber || '—' }}</td>
                <td class="py-3 pr-3">
                  @if (bill.controlNumber) {
                    <span class="font-mono font-semibold text-gray-900">{{ bill.controlNumber }}</span>
                  } @else {
                    <span class="text-gray-500">Waiting for GePG</span>
                  }
                </td>
                <td class="py-3 pr-3 text-gray-900">{{ label(bill.stepName) || '—' }}</td>
                <td class="py-3 pr-3 text-right font-medium text-gray-900 whitespace-nowrap">
                  {{ bill.amount === null || bill.amount === undefined ? '—' : (bill.amount | number: '1.2-2') }}
                  {{ bill.currency || '' }}
                </td>
                <td class="py-3 pr-3 text-gray-900 whitespace-nowrap">{{ (bill.expiresAt | date: 'mediumDate') || '—' }}</td>
                <td class="py-3 pr-3 font-medium" [class]="statusClass(bill.status)">{{ label(bill.status) || '—' }}</td>
                <td class="py-2 text-right">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-50"
                    [attr.aria-expanded]="open() === bill.uid"
                    [attr.aria-controls]="'bill-lines-' + bill.uid"
                    (click)="toggle(bill.uid)"
                  >
                    <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">
                      {{ open() === bill.uid ? 'expand_less' : 'expand_more' }}
                    </mat-icon>
                    {{ open() === bill.uid ? 'Hide lines' : 'View lines' }}
                  </button>
                </td>
              </tr>
              @if (open() === bill.uid) {
                <tr [id]="'bill-lines-' + bill.uid" class="bg-gray-50">
                  <td colspan="7" class="px-3 py-3">
                    <table class="w-full text-xs">
                      <caption class="sr-only">Lines of bill {{ bill.billNumber }}</caption>
                      <thead>
                        <tr class="text-left font-semibold uppercase tracking-widest text-gray-500">
                          <th scope="col" class="py-1 pr-3">Item</th>
                          <th scope="col" class="py-1 pr-3 text-right">Quantity</th>
                          <th scope="col" class="py-1 pr-3 text-right">Unit amount</th>
                          <th scope="col" class="py-1 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (item of bill.items ?? []; track $index) {
                          <tr>
                            <td class="py-1 pr-3 text-gray-900">{{ item.name || '—' }}</td>
                            <td class="py-1 pr-3 text-right text-gray-900">{{ item.quantity | number: '1.0-2' }}</td>
                            <td class="py-1 pr-3 text-right text-gray-900">{{ item.unitAmount | number: '1.2-2' }}</td>
                            <td class="py-1 text-right font-medium text-gray-900">{{ item.amount | number: '1.2-2' }}</td>
                          </tr>
                        } @empty {
                          <tr><td colspan="4" class="py-1 text-gray-500">No lines on this bill.</td></tr>
                        }
                      </tbody>
                    </table>
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    }
  `,
})
export class PortalApplicationBills {
  private readonly fs = inject(FetchService);

  /** The application whose bills are shown. */
  readonly processUid = input.required<string>();
  /** True in the staff module: reads any application's bills, not only the signed-in person's. */
  readonly staff = input(false);

  readonly bills = signal<ApplicationBill[]>([]);
  readonly loading = signal(true);
  /** The bill whose lines are open, if any. */
  readonly open = signal<string | null>(null);

  readonly statusClass = statusClass;

  constructor() {
    effect(() => {
      void this.load(this.processUid());
    });
  }

  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  toggle(uid: string): void {
    this.open.update((current) => (current === uid ? null : uid));
  }

  private async load(processUid: string): Promise<void> {
    this.loading.set(true);
    try {
      const list = await this.fs.fetch({
        query: this.staff() ? DESK_APPLICATION_BILLS : MY_APPLICATION_BILLS,
        variables: { processUid },
        list: true,
        fetchPolicy: 'network-only',
      });
      this.bills.set(Array.isArray(list) ? list : []);
    } finally {
      this.loading.set(false);
    }
  }
}
