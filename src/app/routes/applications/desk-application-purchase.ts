import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Subject } from 'rxjs';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { FetchService } from '@shared/fetch/fetch.service';
import { NotificationService } from '@shared/services/notification.service';
import { ViewService } from '@shared/services/view.service';
import {
  DESK_LEASE_BILL_TEMPLATES,
  DESK_PURCHASE,
  DeskApplication,
  DeskLeaseBillTemplate,
  DeskPurchase,
  RAISE_DESK_PURCHASE_BILL,
  billTemplateChoices,
  billTemplateNote,
} from './application-desk.shared';

/** What each purchase bill is called. */
const BILL_LABELS: Record<string, string> = {
  SECURITY_DEPOSIT: 'Security deposit',
  SALE_BALANCE: 'Balance of the sale price',
  DOWN_PAYMENT: 'Down payment',
};

/**
 * An application that buys a unit at its sale price, on the application desk:
 * the price it keeps, split into the security deposit and the rest of the price,
 * and raising each as a bill to the applicant from a bill template.
 *
 * Bills follow the billing permission rather than the step's roles: whoever may
 * raise bills raises them. Raising requests no control number: that is done in
 * Billing. The route's final step approves the purchase only once both bills are
 * raised and paid and the unit is still held for the application (reserved since it
 * was submitted) or available; approving records the purchase and marks the unit
 * sold, and a rejection gives the unit back.
 *
 * On hire purchase (V107) the approval waits for the down payment alone. Once it
 * has recorded the purchase, the monthly installments are billed here, the next
 * one at a time, each for the amount the application's schedule gives it.
 */
@Component({
  selector: 'app-desk-application-purchase',
  imports: [DatePipe, DecimalPipe, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-lg bg-white p-5 flex flex-col gap-4" aria-labelledby="purchase-heading">
      <div>
        <h2 id="purchase-heading" class="m-0 text-xs font-semibold text-gray-500 uppercase tracking-widest">The purchase</h2>
        @if (purchase(); as p) {
          <p class="m-0 mt-1 text-sm text-gray-700">
            @if (p.installmentMonths) {
              {{ p.unitName || 'The unit' }} to {{ p.payerName || '—' }} on hire purchase · price TZS {{ p.saleAmount | number: '1.0-2' }}
              · down payment TZS {{ p.downPaymentAmount ?? 0 | number: '1.0-2' }}
              · balance TZS {{ p.balanceAmount ?? 0 | number: '1.0-2' }} in {{ p.installmentMonths }} monthly installments
            } @else {
              {{ p.unitName || 'The unit' }} to {{ p.payerName || '—' }} · sale price TZS {{ p.saleAmount | number: '1.0-2' }}
              · deposit TZS {{ p.securityDepositAmount ?? 0 | number: '1.0-2' }}
              · balance TZS {{ p.balanceAmount ?? 0 | number: '1.0-2' }}
            }
          </p>
          @if (p.unitHeld && !p.completedPurchase) {
            <p class="m-0 mt-1 text-sm text-gray-700">
              {{ p.unitName || 'The unit' }} is reserved for this application: no one else can apply for it, lease it
              or buy it until the purchase is approved or the application ends.
            </p>
          }
        }
      </div>

      @if (loading() && !purchase()) {
        <p class="m-0 text-sm text-gray-500">Loading the purchase…</p>
      } @else if (purchase(); as p) {
        <ol class="m-0 p-0 list-none rounded-lg border border-gray-200 divide-y divide-gray-200">
          @for (row of p.bills; track row.billType) {
            <li class="flex flex-wrap items-start gap-3 px-4 py-3">
              <mat-icon [class]="row.bill?.paid ? 'text-success' : 'text-gray-400'" aria-hidden="true">
                {{ row.bill?.paid ? 'check_circle' : 'radio_button_unchecked' }}
              </mat-icon>
              <div class="flex-1 min-w-0 text-sm">
                <div class="font-semibold text-gray-900">
                  The {{ billLabel(row.billType).toLowerCase() }} is paid · TZS {{ row.expectedAmount | number: '1.0-2' }}
                </div>
                @if (row.bill; as b) {
                  <div class="text-gray-700">
                    Bill {{ b.billNumber || '—' }}
                    @if (b.amount != null) {
                      · {{ b.amount | number: '1.2-2' }} {{ b.currency || '' }} with taxes
                    }
                    ·
                    @if (b.paid) {
                      <span class="font-medium text-success">paid</span>
                    } @else if (b.controlNumber) {
                      control No. {{ b.controlNumber }} · <span class="text-amber-800">waiting for payment</span>
                    } @else {
                      <span class="text-amber-800">no control number yet: request it in Billing so the buyer can pay</span>
                    }
                  </div>
                } @else {
                  <div class="text-gray-700">Not billed yet. The bill goes to {{ p.payerName || 'the applicant' }}.</div>
                }
              </div>
              @if (p.canBill && p.billsToRaise.includes(row.billType)) {
                <button mat-stroked-button type="button" [disabled]="busy()"
                        (click)="raiseBill(row.billType, row.expectedAmount ?? 0, billLabel(row.billType).toLowerCase())">
                  <mat-icon>receipt_long</mat-icon> Raise the bill
                </button>
              }
            </li>
          }
        </ol>
        @if (p.installmentMonths) {
          <div class="flex flex-col gap-2">
            <h3 class="m-0 text-xs font-semibold text-gray-500 uppercase tracking-widest">Installments</h3>
            @if (!p.completedPurchase) {
              <p class="m-0 text-sm text-gray-700">
                The {{ p.installmentMonths }} monthly installments are billed here once the purchase is approved,
                one at a time.
              </p>
            }
            <ol class="m-0 p-0 list-none rounded-lg border border-gray-200 divide-y divide-gray-200">
              @for (row of p.installments ?? []; track row.number) {
                <li class="flex flex-wrap items-start gap-3 px-4 py-2">
                  <mat-icon [class]="row.bill?.paid ? 'text-success' : 'text-gray-400'" aria-hidden="true">
                    {{ row.bill?.paid ? 'check_circle' : 'radio_button_unchecked' }}
                  </mat-icon>
                  <div class="flex-1 min-w-0 text-sm">
                    <div class="font-semibold text-gray-900">
                      Installment {{ row.number }} of {{ p.installmentMonths }} · TZS {{ row.amount | number: '1.0-2' }}
                      @if (row.dueOn) {
                        · due {{ row.dueOn | date: 'mediumDate' }}
                      }
                    </div>
                    @if (row.bill; as b) {
                      <div class="text-gray-700">
                        Bill {{ b.billNumber || '—' }} ·
                    @if (b.paid) {
                      <span class="font-medium text-success">paid</span>
                    } @else if (b.controlNumber) {
                      control No. {{ b.controlNumber }} · <span class="text-amber-800">waiting for payment</span>
                    } @else {
                      <span class="text-amber-800">no control number yet: request it in Billing so the buyer can pay</span>
                    }
                      </div>
                    } @else {
                      <div class="text-gray-700">Not billed yet.</div>
                    }
                  </div>
                  @if (p.canBillInstallment && row.number === p.nextInstallment) {
                    <button mat-stroked-button type="button" [disabled]="busy()"
                            (click)="raiseBill('INSTALLMENT', row.amount, 'installment ' + row.number + ' of ' + p.installmentMonths)">
                      <mat-icon>receipt_long</mat-icon> Raise the bill
                    </button>
                  }
                </li>
              }
            </ol>
          </div>
        }
        @if (p.completedPurchase; as bought) {
          <p class="m-0 text-sm text-success">
            Approved: purchase {{ bought.assignedNumber }} is recorded
            @if (bought.buyerName) { for {{ bought.buyerName }} }
            @if (bought.purchasedAt) { on {{ bought.purchasedAt | date: 'mediumDate' }} }
            at TZS {{ bought.purchasedAmount | number: '1.0-2' }}, and {{ p.unitName || 'the unit' }} is {{ label(p.unitStatus) }}.
            @if (p.installmentMonths) {
              @if (p.nextInstallment) {
                Installment {{ p.nextInstallment }} of {{ p.installmentMonths }} is the next to bill.
              } @else {
                Every installment has been billed.
              }
            }
          </p>
        } @else if (p.blockers.length) {
          <p class="m-0 text-sm text-amber-800">
            The final step cannot approve the purchase yet: {{ p.blockers.join('; ') }}.
          </p>
        } @else if (desk().finished) {
          <p class="m-0 text-sm text-gray-700">
            The application has finished its route; {{ p.unitName || 'the unit' }} is {{ label(p.unitStatus) }}.
          </p>
        } @else {
          <p class="m-0 text-sm text-success">
            {{ p.installmentMonths ? 'The down payment is paid' : 'Both bills are paid' }}
            and {{ p.unitName || 'the unit' }} is {{ p.unitHeld ? 'held for this application' : 'available' }}:
            approving at the final step records the purchase and marks it sold.
          </p>
        }
      }
    </section>
  `,
})
export class DeskApplicationPurchase {
  private readonly fs = inject(FetchService);
  private readonly vs = inject(ViewService);
  private readonly notify = inject(NotificationService);

  readonly desk = input.required<DeskApplication>();
  /** Fired after a bill is raised, so the page reloads the application (its bills change). */
  readonly changed = output<void>();

  readonly purchase = signal<DeskPurchase | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  private readonly close$ = new Subject<unknown>();

  constructor() {
    // Read again whenever the page reloads the application.
    effect(() => {
      const processUid = this.desk().application.id;
      untracked(() => this.load(processUid));
    });
  }

  billLabel(kind: string): string {
    return BILL_LABELS[kind] ?? kind;
  }

  /** A status in words: SOLD as "sold". */
  label(status?: string | null): string {
    return status ? status.replace(/_/g, ' ').toLowerCase() : 'without a status';
  }

  async load(processUid = this.desk().application.id): Promise<void> {
    this.loading.set(true);
    try {
      const purchase = await this.fs.fetch({ query: DESK_PURCHASE, variables: { processUid }, fetchPolicy: 'network-only' });
      this.purchase.set(purchase ?? null);
    } finally {
      this.loading.set(false);
    }
  }

  /** Raises one purchase bill: the deposit, the balance or the down payment, or the next installment. */
  async raiseBill(billType: string, amount: number, what: string): Promise<void> {
    const p = this.purchase();
    if (!p) return;
    const templates: DeskLeaseBillTemplate[] =
      (await this.fs.fetch({ query: DESK_LEASE_BILL_TEMPLATES, list: true, fetchPolicy: 'network-only' })) ?? [];
    if (!templates.length) {
      this.notify.error('No bill templates are set up. Add one in Billing first.');
      return;
    }
    const { options, leftOut } = billTemplateChoices(templates, amount);
    if (!options.length) {
      this.notify.error(`No bill template can bill TZS ${amount.toLocaleString()} exactly: a bill is its template's fee times a ` +
        `number of units to the cent. Add a template in Billing whose fee divides it, such as a fee of 1.`);
      return;
    }
    const fp: FormParameters = {
      title: `Raise the ${what} bill`,
      icon: 'receipt_long',
      model: { billTemplateUid: options[0].value },
      closeAction$: this.close$,
      fields: [
        {
          key: 'billTemplateUid',
          label: 'Bill template',
          hint: `Bills TZS ${amount.toLocaleString()} (the ${what} of the sale price) to ${p.payerName ?? 'the applicant'}, ` +
            "plus the template's VAT less its discount and withholding. No control number is requested: do that in Billing." +
            billTemplateNote(amount, leftOut),
          type: FieldType.select,
          options,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
      ],
      onSubmit: async (value: { billTemplateUid?: string }) => {
        this.busy.set(true);
        try {
          const saved = await this.fs.fetch({
            mutation: RAISE_DESK_PURCHASE_BILL,
            variables: { processUid: this.desk().application.id, billType, billTemplateUid: value?.billTemplateUid },
            notify: true,
          });
          if (saved) {
            this.close$.next(saved);
            this.changed.emit();
          }
        } finally {
          this.busy.set(false);
        }
      },
    };
    this.vs.openModal(FormComponent, fp, '45%');
  }
}
