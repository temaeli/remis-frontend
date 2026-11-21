import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { FetchService } from '@shared/fetch/fetch.service';
import { ViewService } from '@shared/services/view.service';
import { NotificationService } from '@shared/services/notification.service';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { openPdfPopup } from '@shared/components/view-attachment/open-pdf-popup';
import { AuthService } from '@routes/auth/auth.service';
import { DESK_APPLICATION_BILLS } from '@routes/applications/application-desk.shared';
import { payByCard } from '@routes/billing/card-payment/card-payment';
import { openPushToPay } from '@routes/billing/push-to-pay/push-to-pay';
import {
  BillPaper,
  PrintedBy,
  ReceiptPaper,
  printGovernmentBill,
  printReceipt,
} from '@routes/billing/bill-documents';
import { billStatusLabel } from '@routes/billing/bill-status';
import {
  ApplicationBill,
  ApplicationBillReceipt,
  MY_APPLICATION_BILLS,
  statusClass,
} from './portal-application.shared';

/**
 * The Billing tab of an application: the bills raised on it, each when staff
 * acted at a step that charges something (application fee, deposit, balance).
 *
 * Each bill opens as the printed Government Bill once GePG has issued its
 * control number, and, once paid, as its Exchequer Receipt — one per payment.
 * Both open in the system's document popup, where they can be read, printed
 * and downloaded.
 *
 * Used by the portal (the applicant's own application) and, with `staff`, by
 * the staff Applications module (any application).
 */
@Component({
  selector: 'app-portal-application-bills',
  imports: [DatePipe, DecimalPipe, MatIconModule, MatTooltipModule],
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
              <th scope="col" class="py-2"><span class="sr-only">Documents</span></th>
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
                <td class="py-3 pr-3 font-medium">
                  @if (bill.paid) {
                    <span class="text-success">Paid</span>
                  } @else {
                    <span [class]="statusClass(bill.status)">{{ billStatus(bill.status) || '—' }}</span>
                  }
                </td>
                <td class="py-2 text-right whitespace-nowrap">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-50 disabled:opacity-40"
                    [disabled]="!bill.controlNumber || busy()"
                    [matTooltip]="bill.controlNumber ? 'View or download the bill' : 'Available once GePG issues the control number'"
                    (click)="viewBill(bill)"
                  >
                    <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">description</mat-icon>
                    Bill
                  </button>
                  <!-- Card payment: GePG's card page opens, then the result page brings the payer back. -->
                  @if (!staff() && bill.controlNumber && !bill.paid && bill.billDetailUid) {
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-50 disabled:opacity-40"
                      [disabled]="payingByCard()"
                      matTooltip="Pay by Visa or Mastercard through GePG"
                      (click)="payByCard(bill)"
                    >
                      <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">credit_card</mat-icon>
                      {{ payingByCard() ? 'Opening the card page...' : 'Pay by card' }}
                    </button>
                    <!-- Push to pay: GePG sends a payment prompt to the payer's phone. -->
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-50"
                      matTooltip="Get a payment prompt on your phone"
                      (click)="payByMobile(bill)"
                    >
                      <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">phone_iphone</mat-icon>
                      Pay by mobile
                    </button>
                  }
                  @if (bill.paid && bill.receipts?.length) {
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-success hover:bg-green-50 disabled:opacity-40"
                      [disabled]="busy()"
                      matTooltip="View or download the receipt"
                      (click)="viewReceipt(bill, bill.receipts![0])"
                    >
                      <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">receipt_long</mat-icon>
                      Receipt
                    </button>
                  }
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
                    {{ open() === bill.uid ? 'Hide details' : 'Details' }}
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

                    <div class="mt-3 text-xs text-gray-700">
                      Paid {{ (bill.totalPaid ?? 0) | number: '1.2-2' }} {{ bill.currency || '' }}
                      @if (bill.balance !== null && bill.balance !== undefined && bill.balance > 0) {
                        · still owed {{ bill.balance | number: '1.2-2' }} {{ bill.currency || '' }}
                      }
                    </div>

                    @if (bill.receipts?.length) {
                      <table class="mt-2 w-full text-xs">
                        <caption class="sr-only">Payments on bill {{ bill.billNumber }}</caption>
                        <thead>
                          <tr class="text-left font-semibold uppercase tracking-widest text-gray-500">
                            <th scope="col" class="py-1 pr-3">Receipt No.</th>
                            <th scope="col" class="py-1 pr-3">Paid on</th>
                            <th scope="col" class="py-1 pr-3">Paid by</th>
                            <th scope="col" class="py-1 pr-3 text-right">Amount</th>
                            <th scope="col" class="py-1"><span class="sr-only">Receipt</span></th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (receipt of bill.receipts ?? []; track $index) {
                            <tr>
                              <td class="py-1 pr-3 font-medium text-gray-900">{{ receipt.receiptNumber || '—' }}</td>
                              <td class="py-1 pr-3 text-gray-900">{{ (receipt.paymentDate | date: 'medium') || '—' }}</td>
                              <td class="py-1 pr-3 text-gray-900">{{ receipt.receivedFrom || '—' }}</td>
                              <td class="py-1 pr-3 text-right font-medium text-gray-900">
                                {{ receipt.amount | number: '1.2-2' }} {{ bill.currency || '' }}
                              </td>
                              <td class="py-1 text-right">
                                <button
                                  type="button"
                                  class="inline-flex items-center gap-1 rounded px-2 py-1 font-semibold text-success hover:bg-green-50 disabled:opacity-40"
                                  [disabled]="busy()"
                                  (click)="viewReceipt(bill, receipt)"
                                >
                                  <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">receipt_long</mat-icon>
                                  View receipt
                                </button>
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    }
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
  private readonly vs = inject(ViewService);
  private readonly notify = inject(NotificationService);
  private readonly auth = inject(AuthService);

  /** The application whose bills are shown. */
  readonly processUid = input.required<string>();
  /** True in the staff module: reads any application's bills, not only the signed-in person's. */
  readonly staff = input(false);

  readonly bills = signal<ApplicationBill[]>([]);
  readonly loading = signal(true);
  /** While a paper is being drawn. */
  readonly busy = signal(false);
  /** The bill whose details are open, if any. */
  readonly open = signal<string | null>(null);

  readonly statusClass = statusClass;

  /** "Paid", "Part paid", "Outstanding"… rather than the status code. */
  readonly billStatus = billStatusLabel;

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

  /** While the card page is being opened: the button waits rather than opening it twice. */
  readonly payingByCard = signal(false);

  /**
   * Pays the bill by card through GePG: opens GePG's card page, which sends the
   * payer back to /card-payment. The applicant may pay their own bill; the
   * backend explains a refusal (no card bank, expired, already paid).
   */
  async payByCard(bill: ApplicationBill): Promise<void> {
    if (!bill.billDetailUid || this.payingByCard()) return;
    this.payingByCard.set(true);
    const started = await payByCard(this.fs, bill.billDetailUid);
    if (!started) this.payingByCard.set(false);
  }

  /**
   * Asks GePG to send a payment prompt to the payer's phone, offering the
   * number on the bill. The bill shows as paid once they approve it.
   */
  payByMobile(bill: ApplicationBill): void {
    if (!bill.billDetailUid) return;
    openPushToPay(this.vs, this.fs, this.notify, bill.billDetailUid, bill.payerPhone);
  }

  /** The Government Bill, in the document popup. */
  async viewBill(bill: ApplicationBill): Promise<void> {
    if (!bill.controlNumber) {
      this.notify.warn('This bill has no control number yet, so there is nothing to pay against.');
      return;
    }
    await this.draw(() =>
      printGovernmentBill(this.billPaper(bill), this.printedBy(), (pdf, fileName) =>
        openPdfPopup(this.vs, pdf, fileName, `Bill ${bill.billNumber ?? bill.controlNumber}`),
      ),
    );
  }

  /** One payment's Exchequer Receipt, in the document popup. */
  async viewReceipt(bill: ApplicationBill, receipt: ApplicationBillReceipt): Promise<void> {
    await this.draw(() =>
      printReceipt(this.receiptPaper(bill, receipt), this.printedBy(), (pdf, fileName) =>
        openPdfPopup(this.vs, pdf, fileName, `Receipt ${receipt.receiptNumber ?? ''}`.trim()),
      ),
    );
  }

  private async draw(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await work();
    } catch {
      this.notify.error('The document could not be prepared');
    } finally {
      this.busy.set(false);
    }
  }

  private printedBy(): PrintedBy {
    return { user: this.auth.user$.value?.name ?? '', at: new Date() };
  }

  private lines(bill: ApplicationBill): { description: string; amount: number }[] {
    return (bill.items ?? []).map((item) => ({
      description: item.description || item.name || '',
      amount: Number(item.amount ?? 0),
    }));
  }

  private total(bill: ApplicationBill): number {
    return bill.amount ?? this.lines(bill).reduce((sum, line) => sum + line.amount, 0);
  }

  private billPaper(bill: ApplicationBill): BillPaper {
    return {
      institution: bill.institution ?? '',
      controlNumber: bill.controlNumber ?? '',
      paymentReference: bill.paymentReference ?? bill.billNumber ?? '',
      serviceProviderCode: bill.serviceProviderCode ?? '',
      payerName: bill.payerName ?? '',
      payerPhone: bill.payerPhone ?? '',
      description: bill.description || this.label(bill.stepName),
      items: this.lines(bill),
      total: this.total(bill),
      currencyCode: bill.currencyCode ?? bill.currency ?? '',
      currencyName: bill.currencyName ?? '',
      expiresOn: bill.expiresAt,
      collectionCentre: bill.collectionCentre ?? '',
      accounts: (bill.accounts ?? []).map((account) => ({
        bank: account.bank ?? '',
        accountName: account.accountName ?? '',
        accountNumber: account.accountNumber ?? '',
        swiftCode: account.swiftCode ?? '',
      })),
    };
  }

  private receiptPaper(bill: ApplicationBill, receipt: ApplicationBillReceipt): ReceiptPaper {
    return {
      institution: bill.institution ?? '',
      receiptNumber: receipt.receiptNumber ?? '',
      receivedFrom: receipt.receivedFrom ?? bill.payerName ?? '',
      amount: Number(receipt.amount ?? 0),
      outstandingBalance: Math.max(0, Number(receipt.balance ?? bill.balance ?? 0)),
      items: this.lines(bill),
      totalBilled: Number(receipt.totalBilled ?? this.total(bill)),
      currencyCode: bill.currencyCode ?? bill.currency ?? '',
      currencyName: bill.currencyName ?? '',
      billReference: receipt.billReference ?? bill.paymentReference ?? '',
      paymentControlNumber: receipt.paymentControlNumber ?? bill.controlNumber ?? '',
      paymentDate: receipt.paymentDate,
    };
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
