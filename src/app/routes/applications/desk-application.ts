import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MatTabsModule } from '@angular/material/tabs';
import { Validators } from '@angular/forms';
import { Subject } from 'rxjs';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { ApplicationBill, actionDone, statusClass } from '@routes/portal/applications/portal-application.shared';
import { PortalApplicationBills } from '@routes/portal/applications/portal-application-bills';
import { DeskApplicationDocuments } from './desk-application-documents';
import { DeskApplicationLease } from './desk-application-lease';
import { DeskApplicationPurchase } from './desk-application-purchase';
import { hirePurchaseTerms } from '@routes/settings/unit-offers';
import {
  ACT_ON_APPLICATION,
  DESK_APPLICATION,
  DESK_APPLICATION_BILLS,
  DESK_APPLICATION_HISTORY,
  DeskApplication,
  DeskHistoryEntry,
  actionLabel,
  isNegativeAction,
} from './application-desk.shared';

/**
 * One application, for staff to work on. The top card says where it stands; if
 * it is waiting at a step you hold a role on, the step's actions are buttons
 * there. A LEASE application then shows its lease: what it needs before approval,
 * recorded there, and the handover. Tabs: details, the history of what was done,
 * and the bills raised.
 *
 * The backend decides the step: an action is always recorded at the step the
 * application is waiting at, never one picked here.
 */
@Component({
  selector: 'app-desk-application',
  imports: [
    PageHeaderComponent,
    MatTabsModule,
    DatePipe,
    DecimalPipe,
    PortalApplicationBills,
    DeskApplicationDocuments,
    DeskApplicationLease,
    DeskApplicationPurchase,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="pageTitle()" [subtitle]="subtitle" [actionButtons]="actionButtons" />

      @if (loading() && !desk()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">Loading the application…</p>
      } @else if (!desk()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">This application was not found.</p>
      } @else {
        @if (desk(); as d) {
          <section class="shrink-0 rounded-lg bg-white p-5" aria-labelledby="where-heading">
            <h2 id="where-heading" class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">
              Where it stands
            </h2>
            @if (d.finished && d.lastAction?.actionType === 'REJECT') {
              <p class="text-base font-semibold text-red-700">Rejected</p>
              <p class="mt-1 text-sm text-gray-600">
                The application was rejected, so its route has ended; nothing more can be done on it. The reason is in
                the minutes under History.
                @if (d.application.leaseDetails?.status === 'REJECTED') {
                  Its lease hold was closed, so the unit is no longer held for the applicant.
                }
              </p>
            } @else if (d.finished) {
              <p class="text-base font-semibold text-success">
                Finished{{ d.lastAction?.status ? ' · ' + label(d.lastAction?.status) : '' }}
              </p>
              @if (d.application.leaseDetails?.status === 'APPROVED') {
                <p class="mt-1 text-sm text-gray-600">
                  The route has ended. Its lease is approved and waits for the handover, recorded under The lease below.
                </p>
              } @else if (d.application.leaseDetails?.status === 'ACTIVE') {
                <p class="mt-1 text-sm text-gray-600">
                  The route has ended. Its lease is active; when the tenancy ends, close it under The lease below.
                </p>
              } @else {
                <p class="mt-1 text-sm text-gray-600">The route has ended; nothing more can be done on this application.</p>
              }
            } @else {
              <p class="text-base font-semibold text-gray-900">
                Waiting at step {{ d.currentStep?.sequence ? d.currentStep?.sequence + '. ' : '' }}{{ d.currentStep?.name || '—' }}
              </p>
              @if (d.stepCharges.length) {
                <div class="mt-4 rounded-md border border-gray-200">
                  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-2">
                    <h3 class="text-sm font-semibold text-gray-900">Bill for this step</h3>
                    @if (d.stepPaid) {
                      <span class="text-sm font-medium text-success">
                        Paid{{ stepBill()?.billNumber ? ': ' + stepBill()?.billNumber : '' }}
                        {{ stepBill()?.controlNumber ? '· Control No. ' + stepBill()?.controlNumber : '' }}
                      </span>
                    } @else if (d.stepBilled) {
                      <span class="text-sm font-medium text-amber-700">
                        Generated{{ stepBill()?.billNumber ? ': ' + stepBill()?.billNumber : '' }}
                        · {{ stepBill()?.controlNumber ? 'Control No. ' + stepBill()?.controlNumber + ' · waiting for payment' : 'waiting for GePG control number' }}
                      </span>
                    } @else if (submitCharges()) {
                      <span class="text-sm font-medium text-amber-700">Not generated yet</span>
                    } @else {
                      <span class="text-sm font-medium text-gray-700">Raised when you {{ raisingActions() }}</span>
                    }
                  </div>
                  @if (d.stepBilled && !d.stepPaid) {
                    <p class="m-0 border-b border-gray-200 px-4 py-2 text-sm text-gray-700" role="status">
                      The application stays at this step until the bill is paid. Forward appears once it is.
                    </p>
                  }
                  <div class="overflow-x-auto px-4 py-2">
                    <table class="w-full text-sm">
                      <caption class="sr-only">What this step bills the applicant</caption>
                      <thead>
                        <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500">
                          <th scope="col" class="py-1 pr-3">Item</th>
                          <th scope="col" class="py-1 pr-3">Bill template</th>
                          <th scope="col" class="py-1 pr-3">Raised on</th>
                          <th scope="col" class="py-1 pr-3 text-right">Qty</th>
                          <th scope="col" class="py-1 pr-3 text-right">Unit amount</th>
                          <th scope="col" class="py-1 pr-3 text-right">Subtotal</th>
                          <th scope="col" class="py-1 pr-3 text-right">VAT / discount / withholding</th>
                          <th scope="col" class="py-1 pr-3 text-right">Total</th>
                          <th scope="col" class="py-1 text-right">Valid for</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (c of d.stepCharges; track $index) {
                          <tr class="border-t border-gray-100">
                            <td class="py-2 pr-3 text-gray-900">{{ c.feeName || '—' }}</td>
                            <td class="py-2 pr-3 text-gray-900">{{ c.templateName || '—' }}</td>
                            <td class="py-2 pr-3 text-gray-900">{{ c.actionType ? actionLabel(c.actionType) : '—' }}</td>
                            <td class="py-2 pr-3 text-right text-gray-900">{{ c.quantity | number: '1.0-2' }}</td>
                            <td class="py-2 pr-3 text-right text-gray-900">{{ c.unitAmount | number: '1.2-2' }}</td>
                            <td class="py-2 pr-3 text-right text-gray-900">{{ c.baseAmount | number: '1.2-2' }}</td>
                            <td class="py-2 pr-3 text-right text-gray-900 whitespace-nowrap">
                              {{ percent(c.vatRate) }} / {{ percent(c.discountRate) }} / {{ percent(c.withholdingRate) }}
                            </td>
                            <td class="py-2 pr-3 text-right font-semibold text-gray-900 whitespace-nowrap">
                              {{ c.finalAmount | number: '1.2-2' }} {{ c.currency || '' }}
                            </td>
                            <td class="py-2 text-right text-gray-900 whitespace-nowrap">{{ c.validDays | number: '1.0-0' }} days</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              }

              <!-- A bill raised by the action that brought the application here: this step waits for it. -->
              @if (d.waitingForPayment && owedFromBefore().length) {
                <div class="mt-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-3" role="status">
                  <h3 class="m-0 text-sm font-semibold text-amber-900">Waiting for payment</h3>
                  <p class="m-0 mt-1 text-sm text-gray-800">
                    The application cannot move on from this step until
                    {{ owedFromBefore().length === 1 ? 'this bill is' : 'these bills are' }} fully paid. It can still be
                    sent back.
                  </p>
                  <ul class="m-0 mt-2 list-none p-0 text-sm text-gray-900">
                    @for (b of owedFromBefore(); track b.uid) {
                      <li class="py-1">
                        <span class="font-medium">{{ b.billNumber || 'Bill' }}</span>
                        @if (b.stepName) {
                          · raised at {{ b.stepName }}
                        }
                        · {{ b.controlNumber ? 'Control No. ' + b.controlNumber : 'waiting for GePG control number' }}
                        @if (b.balance !== null && b.balance !== undefined) {
                          · {{ b.balance | number: '1.2-2' }} {{ b.currency || '' }} owed
                        }
                      </li>
                    }
                  </ul>
                </div>
              }

              <!-- The lease the application holds its unit with: approved by this route's final step (see The lease below). -->
              @if (d.application.leaseDetails && d.approvesLease) {
                <p
                  class="mt-3 rounded-md border px-4 py-2 text-sm text-gray-800"
                  [class]="d.leaseBlockers?.length ? 'border-amber-300 bg-amber-50' : 'border-green-300 bg-green-50'"
                  role="status"
                >
                  Forwarding at this step completes the application and approves its lease{{
                    d.leaseBlockers?.length ? ', once everything listed under The lease below is done' : ', which is ready'
                  }}.
                </p>
              }

              @if (d.mine) {
                @if (submitCharges() && !d.stepBilled && d.actions.includes('SUBMIT')) {
                  <p class="mt-3 text-sm text-gray-600">
                    Check the house and the bill above and generate the bill. Once it is paid, forward the application.
                  </p>
                }
                @if (raisingActions() && !d.stepBilled) {
                  <p class="mt-3 text-sm text-gray-600">
                    {{ raisingActions() }} raises the bill above. The next step waits until it is paid.
                  </p>
                }
                @if (submitCharges() && !d.stepBilled && !d.actions.includes('SUBMIT')) {
                  <p class="mt-3 text-sm text-amber-700">
                    This step bills the applicant but offers no Submit to generate the bill, so the application
                    cannot move on. Add Submit to the step in Workflow Management.
                  </p>
                }
                @if (d.actions.length) {
                  <p class="mt-1 text-sm text-gray-600">You hold a role on this step. Choose what to do:</p>
                  <div class="mt-3 flex flex-wrap gap-2">
                    @for (action of d.actions; track action) {
                      <button
                        type="button"
                        class="rounded-md px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        [class]="negative(action) ? 'bg-red-600 hover:bg-red-700' : 'bg-primary hover:opacity-90'"
                        [disabled]="acting()"
                        (click)="act(action)"
                      >
                        {{ buttonLabel(action) }}
                      </button>
                    }
                  </div>
                } @else if (d.missingDocuments.length) {
                  <p class="mt-1 text-sm text-amber-700">
                    Upload the documents this step requires (see Documents below), then you can forward the application.
                  </p>
                } @else {
                  <p class="mt-1 text-sm text-amber-700">This step offers no action. Check the step's set-up in Workflow Management.</p>
                }
              } @else {
                <p class="mt-1 text-sm text-gray-600">
                  Only staff holding a role on this step can act on it. You can follow its progress here.
                </p>
              }
            }
          </section>

          @if (d.application.leaseDetails) {
            <app-desk-application-lease class="shrink-0" [desk]="d" (changed)="load()" />
          }

          @if (d.application.saleAmount != null) {
            <app-desk-application-purchase class="shrink-0" [desk]="d" (changed)="load()" />
          }

          <app-desk-application-documents class="shrink-0" [desk]="d" (changed)="load()" />

          @for (unit of d.application.linkedUnits ?? []; track unit.id) {
            <section class="shrink-0 rounded-lg bg-white p-5" [attr.aria-labelledby]="'house-' + unit.id">
              <h2 [id]="'house-' + unit.id" class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-3">
                The house applied for
              </h2>
              <dl class="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4 text-sm">
                <div>
                  <dt class="text-xs text-gray-500">Unit</dt>
                  <dd class="font-medium text-gray-900">{{ unit.name || '—' }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-gray-500">Unit code</dt>
                  <dd class="font-medium text-gray-900">{{ unit.assignedNumber || '—' }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-gray-500">Building</dt>
                  <dd class="font-medium text-gray-900">{{ unit.floor?.asset?.name || '—' }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-gray-500">Floor</dt>
                  <dd class="font-medium text-gray-900">{{ unit.floor?.name || '—' }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-gray-500">Area</dt>
                  <dd class="font-medium text-gray-900">{{ area(unit.area) }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-gray-500">Net area</dt>
                  <dd class="font-medium text-gray-900">{{ area(unit.netArea) }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-gray-500">Gross area</dt>
                  <dd class="font-medium text-gray-900">{{ area(unit.grossArea) }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-gray-500">Description</dt>
                  <dd class="font-medium text-gray-900">{{ unit.description || '—' }}</dd>
                </div>
              </dl>
            </section>
          }

          <div class="shrink-0 rounded-lg bg-white">
            <mat-tab-group animationDuration="0ms" mat-stretch-tabs="false">
              <mat-tab label="Details">
                <div class="grid grid-cols-1 md:grid-cols-2">
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Application Number</div>
                    <div class="text-sm text-gray-900 font-medium">{{ d.application.assignedNumber || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Applicant</div>
                    <div class="text-sm text-gray-900 font-medium">{{ d.applicantName || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Service</div>
                    <div class="text-sm text-gray-900 font-medium">{{ d.application.workflowDefinition?.name || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Application Type</div>
                    <div class="text-sm text-gray-900 font-medium">
                      {{ label(d.application.workflowDefinition?.applicationType) || '—' }}
                    </div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Unit</div>
                    <div class="text-sm text-gray-900 font-medium">
                      @for (unit of d.application.linkedUnits ?? []; track unit.id) {
                        <div>{{ unit.name }}{{ unit.assignedNumber ? ' (' + unit.assignedNumber + ')' : '' }}</div>
                      } @empty {
                        —
                      }
                    </div>
                  </div>
                  @if (d.application.saleAmount != null) {
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Purchase Price</div>
                      <div class="text-sm text-gray-900 font-medium">
                        @if (d.application.downPaymentAmount != null) {
                          TZS {{ d.application.saleAmount | number: '1.2-2' }} on hire purchase · {{ terms(d) }}
                        } @else {
                          TZS {{ d.application.saleAmount | number: '1.2-2' }} · security deposit TZS {{ (d.application.securityDepositAmount ?? 0) | number: '1.2-2' }}
                        }
                      </div>
                      <div class="text-xs text-gray-500 mt-1">
                        @if (d.application.downPaymentAmount != null) {
                          The chosen fee's amount when the application was made, with its minimum payment as the down
                          payment. The down payment is paid before the purchase is approved; the installments are billed after.
                        } @else if (d.application.selectedFee) {
                          The chosen fee's amount when the application was made; no security deposit
                        } @else {
                          The unit's sales amount and deposit when the application was made
                        }
                      </div>
                    </div>
                  }
                  @if (d.application.selectedFee) {
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Selected Purchase Fee</div>
                      <div class="text-sm text-gray-900 font-medium">
                        {{ d.application.selectedFee.name || '—' }}{{ d.application.selectedFee.amount != null ? ' · TZS ' + (d.application.selectedFee.amount | number: '1.2-2') : '' }}
                      </div>
                    </div>
                  }
                  @if (d.application.leaseDetails; as lease) {
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Tenant</div>
                      <div class="text-sm text-gray-900 font-medium">
                        {{ lease.tenantType === 'ORGANIZATION' ? lease.tenantBusinessName?.name : d.applicantName }}
                      </div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Lease Term</div>
                      <div class="text-sm text-gray-900 font-medium">{{ lease.leaseStart || '—' }} to {{ lease.leaseEnd || '—' }}</div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Monthly Rent / Deposit</div>
                      <div class="text-sm text-gray-900 font-medium">
                        TZS {{ lease.monthlyRent | number: '1.2-2' }} / TZS {{ lease.securityDeposit | number: '1.2-2' }}
                      </div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Billing Frequency</div>
                      <div class="text-sm text-gray-900 font-medium">{{ label(lease.billingFrequency) || '—' }}</div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Annual Rent Escalation</div>
                      <div class="text-sm text-gray-900 font-medium">
                        {{ lease.escalationPercent != null ? (lease.escalationPercent | number: '1.0-4') + '%' : '—' }}
                      </div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Lease Status</div>
                      <div class="text-sm text-gray-900 font-medium">{{ label(lease.status) || '—' }}</div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200 md:col-span-2">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Intended Use</div>
                      <div class="text-sm text-gray-900">{{ lease.intendedUse || '—' }}</div>
                    </div>
                  }
                  @if (d.application.completedPurchase; as purchase) {
                    <div class="px-6 py-4 border-b border-gray-200 md:col-span-2">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Purchase Register</div>
                      <div class="text-sm text-gray-900 font-medium">
                        {{ purchase.assignedNumber || purchase.name || '—' }} · {{ purchase.purchasedAmount | number: '1.2-2' }}
                        {{ purchase.purchasedAt ? '· ' + (purchase.purchasedAt | date: 'medium') : '' }}
                        @if (purchase.buyerName) { · bought by {{ purchase.buyerName }} }
                      </div>
                    </div>
                  }
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Applied On</div>
                    <div class="text-sm text-gray-900 font-medium">{{ (d.application.appliedAt | date: 'medium') || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 md:col-span-2">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Description</div>
                    <div class="text-sm text-gray-900">{{ d.application.description || '—' }}</div>
                  </div>
                </div>
              </mat-tab>

              <mat-tab label="History">
                @if (!history().length) {
                  <p class="p-6 text-sm text-gray-600">Nothing has been done on this application yet.</p>
                } @else {
                  <div class="overflow-x-auto p-4">
                    <table class="w-full text-sm">
                      <caption class="sr-only">What was done on this application, oldest first</caption>
                      <thead>
                        <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                          <th scope="col" class="py-2 pr-3">When</th>
                          <th scope="col" class="py-2 pr-3">Step</th>
                          <th scope="col" class="py-2 pr-3">Action</th>
                          <th scope="col" class="py-2 pr-3">Status</th>
                          <th scope="col" class="py-2 pr-3">By</th>
                          <th scope="col" class="py-2 pr-3">Minutes</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (entry of history(); track entry.id) {
                          <tr class="border-b border-gray-100">
                            <td class="py-2 pr-3 text-gray-900 whitespace-nowrap">{{ entry.actedAt | date: 'medium' }}</td>
                            <td class="py-2 pr-3 text-gray-900">
                              {{ entry.workflowStep?.sequence ? entry.workflowStep?.sequence + '. ' : '' }}{{ entry.workflowStep?.name }}
                            </td>
                            <td class="py-2 pr-3 text-gray-900">{{ actionDone(entry.actionType, entry.workflowStep?.sequence) }}</td>
                            <td class="py-2 pr-3 font-medium" [class]="statusClass(entry.status)">{{ label(entry.status) }}</td>
                            <td class="py-2 pr-3 text-gray-900">{{ entry.actor?.name || '—' }}</td>
                            <td class="py-2 pr-3 text-gray-700 whitespace-pre-line">{{ entry.description || '—' }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </mat-tab>

              <mat-tab label="Billing">
                <!-- Rendered when opened, and again after each action, so new bills show. -->
                <ng-template matTabContent>
                  @if (!acting()) {
                    <app-portal-application-bills [processUid]="d.application.id" [staff]="true" />
                  }
                </ng-template>
              </mat-tab>
            </mat-tab-group>
          </div>
        }
      }
    </div>
  `,
})
export class DeskApplicationPage extends BaseComponent implements OnInit {
  override subtitle = 'Work on the application at the step it is waiting at';

  readonly desk = signal<DeskApplication | null>(null);
  readonly history = signal<DeskHistoryEntry[]>([]);
  readonly loading = signal(true);
  readonly acting = signal(false);
  readonly pageTitle = computed(() =>
    this.desk()?.application.assignedNumber ? `Application ${this.desk()!.application.assignedNumber}` : 'Application',
  );

  readonly bills = signal<ApplicationBill[]>([]);
  /** The bill generated at the current step, once there is one. */
  readonly stepBill = computed(() => {
    const step = this.desk()?.currentStep?.name;
    return step ? (this.bills().find((bill) => bill.stepName === step) ?? null) : null;
  });

  /** Whether a charge at this step is raised by SUBMIT, the "Generate bill" button. */
  readonly submitCharges = computed(() =>
    (this.desk()?.stepCharges ?? []).some((charge) => charge.actionType === 'SUBMIT'),
  );

  /**
   * The other actions that raise this step's bill, in words ("Forward"): taken
   * here, they raise it and take the application on, and the next step waits.
   */
  readonly raisingActions = computed(() => {
    const actions = (this.desk()?.stepCharges ?? [])
      .map((charge) => charge.actionType)
      .filter((action): action is string => !!action && action !== 'SUBMIT');
    return [...new Set(actions)].map((action) => actionLabel(action)).join(' or ');
  });

  /** Unpaid bills raised at another step: what the action that brought the application here charged. */
  readonly owedFromBefore = computed(() => {
    const step = this.desk()?.currentStep?.name;
    return this.bills().filter((bill) => !bill.paid && bill.stepName !== step);
  });

  readonly statusClass = statusClass;
  readonly actionLabel = actionLabel;
  readonly actionDone = actionDone;
  readonly negative = isNegativeAction;

  /** Where SUBMIT raises the step's bill it is how the bill is generated, so it says so. */
  buttonLabel(action: string): string {
    return action === 'SUBMIT' && this.submitCharges() ? 'Generate bill' : actionLabel(action);
  }

  /** The confirm dialog's icon for an action. */
  private confirmIcon(action: string, label: string): string {
    if (label === 'Generate bill') return 'receipt_long';
    if (action === 'BACK') return 'undo';
    if (action === 'REJECT' || action === 'CANCEL') return 'close';
    return 'check';
  }

  /** A rate held as a fraction (0.18), shown as a percentage. */
  /** "TZS 7,000,000 down, then 12 monthly installments of TZS 5,250,000": a hire purchase's terms (V107). */
  terms(d: DeskApplication): string {
    const a = d.application;
    return hirePurchaseTerms(a.downPaymentAmount, a.installmentMonths, a.installmentAmount, a.lastInstallmentAmount);
  }

  percent(rate?: number | null): string {
    return rate === null || rate === undefined ? '—' : `${+(rate * 100).toFixed(2)}%`;
  }

  area(value?: number | null): string {
    return value === null || value === undefined ? '—' : `${value} m²`;
  }

  override actionButtons: ActionButton[] = [
    {
      icon: 'arrow_back',
      label: 'Back to Applications',
      click: () => this.router.navigate(['..'], { relativeTo: this.route }),
    },
  ];

  private get id(): string | null {
    return this.route.snapshot.paramMap.get('id');
  }

  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async act(action: string): Promise<void> {
    const d = this.desk();
    if (!d) return;
    const label = this.buttonLabel(action);
    // This action raises the step's bill as it takes the application on.
    const raisesBill =
      action !== 'SUBMIT' && !d.stepBilled && d.stepCharges.some((charge) => charge.actionType === action);
    // A rejection ends the route for good, and gives back a unit the lease still holds.
    const holdsUnit = ['BOOKED', 'DOCUMENTS_PENDING', 'PENDING_APPROVAL', 'APPROVED'].includes(
      d.application.leaseDetails?.status ?? '',
    );
    const message =
      label === 'Generate bill'
        ? `Generate the ${d.currentStep?.name} bill for application ${d.application.assignedNumber}? ` +
          'It is sent for a GePG control number.'
        : action === 'REJECT'
          ? `Reject application ${d.application.assignedNumber} at step ${d.currentStep?.name}? Its route ends here: ` +
            'it cannot be forwarded or sent back afterwards. Write why it is rejected.' +
            (holdsUnit ? ' Its lease hold is closed, so the unit is no longer held for the applicant.' : '')
          : `${label} application ${d.application.assignedNumber} at step ${d.currentStep?.name}?` +
            (raisesBill ? ' This raises its bill, and the next step waits until it is paid.' : '');
    // The minutes are what the action records as its description: the staff
    // member's own words, required, as the backend checks too.
    const close$ = new Subject<void>();
    const formParameter: FormParameters = {
      title: label,
      icon: this.confirmIcon(action, label),
      model: {},
      closeAction$: close$,
      fields: [
        {
          key: 'minutes',
          label: 'Minutes',
          hint: message,
          placeholder:
            action === 'REJECT'
              ? 'Why the application is rejected'
              : 'What you found, decided or agreed at this step',
          type: FieldType.textarea,
          rows: 5,
          validations: [
            VALIDATOR_REQUIRED,
            {
              name: 'pattern',
              validator: Validators.pattern(/^[^'"&<>]*$/),
              message: 'The minutes cannot contain \' " & < or > — write "and" for &',
            },
          ],
          class: 'col-span-full',
        },
      ],
      onSubmit: async (value: { minutes?: string }) => {
        this.acting.set(true);
        try {
          await this.fs.fetch({
            notify: true,
            mutation: ACT_ON_APPLICATION,
            variables: {
              processUid: d.application.id,
              actionType: action,
              minutes: value?.minutes?.trim(),
            },
            successFn: () => close$.next(),
          });
        } finally {
          await this.load();
          this.acting.set(false);
        }
      },
    };
    this.vs.openModal(FormComponent, formParameter, '40%');
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [desk, history, bills] = await Promise.all([
        this.fs.fetch({ query: DESK_APPLICATION, variables: { processUid: this.id }, fetchPolicy: 'network-only' }),
        this.fs.fetch({
          query: DESK_APPLICATION_HISTORY,
          variables: { processUid: this.id },
          list: true,
          fetchPolicy: 'network-only',
        }),
        this.fs.fetch({
          query: DESK_APPLICATION_BILLS,
          variables: { processUid: this.id },
          list: true,
          fetchPolicy: 'network-only',
        }),
      ]);
      this.desk.set(desk ?? null);
      this.history.set(Array.isArray(history) ? history : []);
      this.bills.set(Array.isArray(bills) ? bills : []);
    } finally {
      this.loading.set(false);
    }
  }
}
