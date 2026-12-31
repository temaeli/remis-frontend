import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Subject } from 'rxjs';
import { FieldConfig, FieldType, Option } from '@shared/components/generic-form/field.interface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { FetchService } from '@shared/fetch/fetch.service';
import { NotificationService } from '@shared/services/notification.service';
import { ViewService } from '@shared/services/view.service';
import {
  CLOSE_DESK_LEASE,
  DESK_LEASE,
  DESK_LEASE_BILL_TEMPLATES,
  DeskApplication,
  DeskLease,
  DeskLeaseBill,
  DeskLeaseBillTemplate,
  DeskLeaseVerification,
  LEASE_AGREEMENT_KINDS,
  RAISE_DESK_LEASE_BILL,
  RECORD_DESK_LEASE_AGREEMENT,
  RECORD_DESK_LEASE_HANDOVER,
  RECORD_DESK_LEASE_VERIFICATION,
  SIGNING_METHODS,
  billTemplateChoices,
  billTemplateNote,
} from './application-desk.shared';

/** What each registry is called in the forms. */
const PROVIDERS: Record<string, string> = {
  BRELA: 'BRELA (business registration)',
  TRA: 'TRA (tax compliance)',
};

const OUTCOMES: Option[] = [
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'NEEDS_REVIEW', label: 'Needs review' },
];

/** The lease statuses before approval, when its checks and agreement are still being gathered. */
const BEFORE_APPROVAL = ['BOOKED', 'DOCUMENTS_PENDING', 'PENDING_APPROVAL'];

/**
 * The lease a LEASE application holds its unit with, on the application desk: what
 * it still needs before the route's final step can approve it, and recording it
 * here — the tenant's registry checks, the signed agreement, the deposit and
 * first-rent bills — then the handover once it is approved, and closing the
 * lease when the tenancy ends.
 *
 * These are the lease module's records, so they follow its permissions rather
 * than the step's roles: whoever may update lease applications records checks,
 * the agreement and the handover; whoever may raise bills raises the lease's
 * bills; whoever may terminate leases closes it. Raising a bill requests no
 * control number: that is done in Billing.
 */
@Component({
  selector: 'app-desk-application-lease',
  imports: [DatePipe, DecimalPipe, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-lg bg-white p-5 flex flex-col gap-4" aria-labelledby="lease-heading">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="lease-heading" class="m-0 text-xs font-semibold text-gray-500 uppercase tracking-widest">The lease</h2>
          @if (lease(); as l) {
            <p class="m-0 mt-1 text-sm text-gray-700">
              {{ l.unitName }} to {{ l.tenantName || '—' }}
              ({{ l.tenantType === 'ORGANIZATION' ? 'organisation' : 'individual' }}) · {{ l.leaseStart }} to {{ l.leaseEnd }}
              · rent TZS {{ l.monthlyRent | number: '1.0-2' }} a month · deposit TZS {{ l.securityDeposit | number: '1.0-2' }}
            </p>
          }
        </div>
        @if (lease(); as l) {
          <span class="rounded-full px-3 py-1 text-xs font-semibold" [class]="statusChip(l.status)">{{ label(l.status) }}</span>
        }
      </div>

      @if (loading() && !lease()) {
        <p class="m-0 text-sm text-gray-600">Loading the lease…</p>
      } @else if (!lease()) {
        <p class="m-0 text-sm text-gray-600">The lease of this application could not be read.</p>
      } @else if (lease(); as l) {
        @if (l.closedReason) {
          <p class="m-0 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="status">
            {{ l.closedReason }}.
          </p>
        } @else if (beforeApproval()) {
          <div
            class="rounded-md border px-4 py-3"
            [class]="l.blockers.length ? 'border-amber-300 bg-amber-50' : 'border-green-300 bg-green-50'"
            role="status"
          >
            <p class="m-0 text-sm text-gray-800">
              @if (desk().approvesLease) {
                Forwarding at step {{ desk().currentStep?.name }} completes the application and approves this lease.
              } @else {
                The final step of the route approves this lease.
              }
              @if (l.bookingExpiresAt) {
                {{ l.unitName }} is held for the tenant until {{ l.bookingExpiresAt | date: 'medium' }}.
              }
            </p>
            @if (l.blockers.length) {
              <p class="m-0 mt-1 text-sm font-medium text-amber-900">It cannot be approved until the items below are done.</p>
            } @else {
              <p class="m-0 mt-1 text-sm font-medium text-success">Everything the lease needs is in: it is ready to be approved.</p>
            }
          </div>
        }

        <ol class="m-0 p-0 list-none flex flex-col divide-y divide-gray-100 rounded-lg border border-gray-200" aria-label="What the lease needs">
          <!-- 1. The tenant's identity -->
          <li class="flex flex-wrap items-start gap-3 px-4 py-3">
            <mat-icon [class]="iconClass(identityDone())" aria-hidden="true">{{ identityDone() ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>
            <div class="flex-1 min-w-0 text-sm">
              <div class="font-semibold text-gray-900">The tenant is verified</div>
              @if (l.tenantType === 'ORGANIZATION') {
                <div class="text-gray-700">
                  BRELA: {{ describe(latest('BRELA')) }}
                </div>
              } @else {
                <div [class]="l.nidaVerified ? 'text-gray-700' : 'text-amber-800'">
                  NIDA: {{ l.nidaVerified ? "verified on the tenant's account" : "the tenant's account is not NIDA-verified yet. The tenant verifies it from their profile; it cannot be recorded here." }}
                </div>
              }
              <div class="text-gray-700">TRA: {{ latest('TRA') ? describe(latest('TRA')) : 'no check recorded (optional; a failed one blocks approval)' }}</div>
              @if (l.verifications.length > 1) {
                <div class="mt-1 text-xs text-gray-500">{{ l.verifications.length }} checks recorded; the latest of each registry counts.</div>
              }
            </div>
            @if (l.canVerify) {
              <button mat-stroked-button type="button" [disabled]="busy()" (click)="recordCheck()">
                <mat-icon>fact_check</mat-icon> Record a check
              </button>
            }
          </li>

          <!-- 2. The signed agreement -->
          <li class="flex flex-wrap items-start gap-3 px-4 py-3">
            <mat-icon [class]="iconClass(!!l.agreement)" aria-hidden="true">{{ l.agreement ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>
            <div class="flex-1 min-w-0 text-sm">
              <div class="font-semibold text-gray-900">The agreement is signed</div>
              @if (l.agreement; as a) {
                <div class="text-gray-700">
                  {{ a.name }}{{ a.subcategory ? ' (' + a.subcategory + ')' : '' }} · signed {{ a.signedAt | date: 'medium' }} ·
                  {{ a.signingMethod }}
                </div>
                <div class="text-xs text-gray-500 break-words">Signed copy: {{ a.signedDocumentReference }}</div>
              } @else {
                <div class="text-gray-700">
                  Not recorded. Add the signed copy under Documents, then record the signing; the agreement is made for the
                  lease term with the tenant as its holder.
                </div>
              }
            </div>
            @if (l.canSign) {
              <button mat-stroked-button type="button" [disabled]="busy()" (click)="recordAgreement()">
                <mat-icon>draw</mat-icon> {{ l.agreement ? 'Record the signing again' : 'Record the signed agreement' }}
              </button>
            }
          </li>

          <!-- 3, 4. The deposit and the first month's rent -->
          @for (kind of billKinds(); track kind) {
            <li class="flex flex-wrap items-start gap-3 px-4 py-3">
              <mat-icon [class]="iconClass(!!billOf(kind)?.bill?.paid)" aria-hidden="true">
                {{ billOf(kind)?.bill?.paid ? 'check_circle' : 'radio_button_unchecked' }}
              </mat-icon>
              <div class="flex-1 min-w-0 text-sm">
                <div class="font-semibold text-gray-900">
                  The {{ billLabel(kind).toLowerCase() }} is paid · TZS {{ amountOf(kind) | number: '1.0-2' }}
                </div>
                @if (billOf(kind); as b) {
                  <div class="text-gray-700">
                    Bill {{ b.bill?.billNumber || '—' }}
                    @if (b.bill?.amount != null) {
                      · {{ b.bill?.amount | number: '1.2-2' }} {{ b.bill?.currency || '' }} with taxes
                    }
                    ·
                    @if (b.bill?.paid) {
                      <span class="font-medium text-success">paid</span>
                    } @else if (b.bill?.controlNumber) {
                      control No. {{ b.bill?.controlNumber }} · <span class="text-amber-800">waiting for payment</span>
                    } @else {
                      <span class="text-amber-800">no control number yet: request it in Billing so the tenant can pay</span>
                    }
                  </div>
                  @if (b.dueAt && !b.bill?.paid) {
                    <div class="text-xs text-gray-500">Due {{ b.dueAt | date: 'mediumDate' }}</div>
                  }
                } @else {
                  <div class="text-gray-700">Not billed yet. The bill goes to {{ l.payerName || 'the tenant' }}.</div>
                }
              </div>
              @if (l.canBill && l.billsToRaise.includes(kind)) {
                <button mat-stroked-button type="button" [disabled]="busy()" (click)="raiseBill(kind)">
                  <mat-icon>receipt_long</mat-icon> Raise the bill
                </button>
              }
            </li>
          }

          <!-- 5. Approval -->
          <li class="flex flex-wrap items-start gap-3 px-4 py-3">
            <mat-icon [class]="iconClass(approved())" aria-hidden="true">{{ approved() ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>
            <div class="flex-1 min-w-0 text-sm">
              <div class="font-semibold text-gray-900">The lease is approved</div>
              @if (approved()) {
                <div class="text-gray-700">
                  {{ l.approvedAt | date: 'medium' }}{{ l.approvedBy ? ' by ' + l.approvedBy : '' }}{{ l.approvalReference ? ' · reference ' + l.approvalReference : '' }}
                </div>
              } @else {
                <div class="text-gray-700">By forwarding the application at the route's final step, once everything above is done.</div>
              }
            </div>
          </li>

          <!-- 6. Handover -->
          <li class="flex flex-wrap items-start gap-3 px-4 py-3">
            <mat-icon [class]="iconClass(!!l.handover)" aria-hidden="true">{{ l.handover ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>
            <div class="flex-1 min-w-0 text-sm">
              <div class="font-semibold text-gray-900">The unit is handed over</div>
              @if (l.handover; as h) {
                <div class="text-gray-700">
                  {{ h.handedOverAt | date: 'medium' }} · reference {{ h.handoverReference }} · acknowledged by the tenant
                  {{ h.tenantAcknowledgedAt | date: 'medium' }}{{ l.activeLeaseNumber ? ' · lease ' + l.activeLeaseNumber : '' }}
                </div>
                <div class="text-xs text-gray-500 whitespace-pre-line">
                  Condition: {{ h.inspectionCondition }} · Meters: {{ h.meterReadings }} · Keys and access: {{ h.keysAndAccess }} ·
                  Inventory: {{ h.inventoryReference }}
                </div>
              } @else if (l.status === 'APPROVED') {
                <div class="text-gray-700">
                  {{ l.unitName }} stays reserved for the tenant until the handover, which makes the lease active and the unit occupied.
                  @if (l.handoverOpensOn) {
                    It can be recorded from {{ l.handoverOpensOn | date: 'mediumDate' }}, when the lease starts.
                  }
                </div>
              } @else {
                <div class="text-gray-700">After approval.</div>
              }
            </div>
            @if (l.canHandover) {
              <button mat-stroked-button type="button" [disabled]="busy() || !!l.handoverOpensOn" (click)="recordHandover()">
                <mat-icon>key</mat-icon> Record the handover
              </button>
            }
          </li>

          <!-- 7. The end of the tenancy -->
          <li class="flex flex-wrap items-start gap-3 px-4 py-3">
            <mat-icon [class]="iconClass(!!l.closure)" aria-hidden="true">{{ l.closure ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>
            <div class="flex-1 min-w-0 text-sm">
              <div class="font-semibold text-gray-900">The lease is closed</div>
              @if (l.closure; as c) {
                <div class="text-gray-700">
                  {{ c.status === 'EXPIRED' ? 'Ran its term (expired)' : 'Terminated before its end date' }} ·
                  {{ c.closedAt | date: 'medium' }}{{ c.closedBy ? ' · by ' + c.closedBy : '' }} · {{ l.unitName }} released
                </div>
                <div class="text-xs text-gray-500 whitespace-pre-line">Reason: {{ c.reason }} · Exit inspection: {{ c.exitCondition }}</div>
              } @else if (l.status === 'ACTIVE') {
                <div class="text-gray-700">
                  The tenant holds {{ l.unitName }} until {{ l.leaseEnd }}. Close the lease when the tenancy ends, early or at
                  its term, with the exit inspection; the unit is then released.
                </div>
              } @else {
                <div class="text-gray-700">After the handover, when the tenancy ends.</div>
              }
            </div>
            @if (l.canClose) {
              <button mat-stroked-button type="button" class="!text-red-700 !border-red-300" [disabled]="busy()" (click)="closeLease()">
                <mat-icon>logout</mat-icon> Close the lease
              </button>
            }
          </li>
        </ol>

        @if (l.events.length) {
          <details class="text-sm">
            <summary class="cursor-pointer select-none font-medium text-gray-700">Lease history ({{ l.events.length }})</summary>
            <div class="mt-2 overflow-x-auto">
              <table class="w-full text-sm">
                <caption class="sr-only">What happened to the lease, oldest first</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">When</th>
                    <th scope="col" class="py-2 pr-3">What</th>
                    <th scope="col" class="py-2 pr-3">Status</th>
                    <th scope="col" class="py-2 pr-3">By</th>
                    <th scope="col" class="py-2 pr-3">Details</th>
                  </tr>
                </thead>
                <tbody>
                  @for (e of l.events; track $index) {
                    <tr class="border-b border-gray-100 align-top">
                      <td class="py-2 pr-3 whitespace-nowrap text-gray-900">{{ e.occurredAt | date: 'medium' }}</td>
                      <td class="py-2 pr-3 text-gray-900">{{ label(e.eventName) }}</td>
                      <td class="py-2 pr-3 text-gray-700 whitespace-nowrap">
                        {{ e.fromStatus && e.fromStatus !== e.toStatus ? label(e.fromStatus) + ' → ' : '' }}{{ label(e.toStatus) }}
                      </td>
                      <td class="py-2 pr-3 text-gray-700">{{ e.by || '—' }}</td>
                      <td class="py-2 pr-3 text-gray-700 break-words">{{ e.details || '—' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </details>
        }
      }
    </section>
  `,
})
export class DeskApplicationLease {
  private readonly fs = inject(FetchService);
  private readonly vs = inject(ViewService);
  private readonly notify = inject(NotificationService);

  readonly desk = input.required<DeskApplication>();
  /** Fired after something is recorded, so the page reloads the application (its blockers and bills change). */
  readonly changed = output<void>();

  readonly lease = signal<DeskLease | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  private readonly close$ = new Subject<unknown>();

  readonly beforeApproval = computed(() => BEFORE_APPROVAL.includes(this.lease()?.status ?? ''));
  readonly approved = computed(() => ['APPROVED', 'ACTIVE'].includes(this.lease()?.status ?? '') || !!this.lease()?.approvedAt);

  /** The deposit only when the lease terms set one, then the first month's rent. */
  readonly billKinds = computed(() =>
    (this.lease()?.securityDeposit ?? 0) > 0 ? ['SECURITY_DEPOSIT', 'INITIAL_RENT'] : ['INITIAL_RENT'],
  );

  /** Individual: the account's NIDA check; organisation: the latest BRELA check. A failed latest TRA check undoes either. */
  readonly identityDone = computed(() => {
    const l = this.lease();
    if (!l) return false;
    const base = l.tenantType === 'ORGANIZATION' ? this.latest('BRELA')?.outcome === 'VERIFIED' : !!l.nidaVerified;
    const tra = this.latest('TRA');
    return base && (!tra || tra.outcome === 'VERIFIED');
  });

  constructor() {
    // Read again whenever the page reloads the application.
    effect(() => {
      const processUid = this.desk().application.id;
      untracked(() => this.load(processUid));
    });
  }

  label(value?: string | null): string {
    return value ? (getDisplayName(value) as string) : '—';
  }

  billLabel(kind: string): string {
    return kind === 'SECURITY_DEPOSIT' ? 'Security deposit' : 'Initial rent (first month)';
  }

  iconClass(done: boolean): string {
    return done ? 'text-success' : 'text-gray-400';
  }

  statusChip(status?: string): string {
    if (status === 'ACTIVE' || status === 'APPROVED') return 'bg-green-100 text-green-800';
    if (['CANCELLED', 'REJECTED', 'EXPIRED', 'TERMINATED'].includes(status ?? '')) return 'bg-red-100 text-red-800';
    return 'bg-amber-100 text-amber-800';
  }

  /** The latest check of a registry; the list comes newest first. */
  latest(provider: string): DeskLeaseVerification | undefined {
    return this.lease()?.verifications.find((v) => v.provider === provider);
  }

  describe(check?: DeskLeaseVerification): string {
    if (!check) return 'no check recorded yet';
    const parts = [this.label(check.outcome)];
    if (check.externalReference) parts.push(`reference ${check.externalReference}`);
    if (check.verifiedAt) parts.push(new Date(check.verifiedAt).toLocaleDateString());
    if (check.recordedBy) parts.push(`by ${check.recordedBy}`);
    return parts.join(' · ');
  }

  billOf(kind: string): DeskLeaseBill | undefined {
    return this.lease()?.bills.find((b) => b.billType === kind);
  }

  amountOf(kind: string): number | undefined {
    const l = this.lease();
    return kind === 'SECURITY_DEPOSIT' ? l?.securityDeposit : l?.monthlyRent;
  }

  async load(processUid = this.desk().application.id): Promise<void> {
    this.loading.set(true);
    try {
      const lease = await this.fs.fetch({ query: DESK_LEASE, variables: { processUid }, fetchPolicy: 'network-only' });
      this.lease.set(lease ?? null);
    } finally {
      this.loading.set(false);
    }
  }

  // --------------------------------------------------------------- forms --

  recordCheck(): void {
    const l = this.lease();
    if (!l) return;
    const providers = l.verificationProviders.map((value) => ({ value, label: PROVIDERS[value] ?? value }));
    this.open(
      'Record a registry check',
      'fact_check',
      { provider: providers[0]?.value, outcome: 'VERIFIED' },
      [
        this.select('provider', 'Registry', providers, 'NIDA is not recorded here: an individual verifies it on their account'),
        this.select('outcome', 'Outcome', OUTCOMES),
        this.text('externalReference', 'Registry reference', 'The reference the registry gave for this check; required when verified', false),
        this.text('evidenceReference', 'Evidence', 'Optional: e.g. the certificate number, or the document it is in', false),
        this.area('responseSummary', 'Summary', 'Optional: what the registry returned', false),
      ],
      (value) => ({
        mutation: RECORD_DESK_LEASE_VERIFICATION,
        variables: {
          processUid: this.desk().application.id,
          input: {
            provider: value['provider'],
            outcome: value['outcome'],
            externalReference: this.trim(value['externalReference']),
            evidenceReference: this.trim(value['evidenceReference']),
            responseSummary: this.trim(value['responseSummary']),
          },
        },
      }),
    );
  }

  async recordAgreement(): Promise<void> {
    const l = this.lease();
    if (!l) return;
    const documents = this.desk().documents.map((d) => ({
      value: d.uid,
      label: `${d.name || this.label(d.attachmentType)} · ${this.label(d.attachmentType)}`,
    }));
    if (!documents.length) {
      this.notify.error('Add the signed copy under Documents first, then record the signing.');
      return;
    }
    const fields: FieldConfig[] = [];
    if (!l.agreement) {
      const kinds = await this.options(LEASE_AGREEMENT_KINDS, (k: { id: string; name: string }) => ({ value: k.id, label: k.name }));
      if (!kinds.length) {
        this.notify.error('No kinds of agreement are set up. Add one in Agreement Management first.');
        return;
      }
      fields.push(this.select('agreementSubcategoryUid', 'Kind of agreement', kinds,
        `Made for ${l.leaseStart} to ${l.leaseEnd} with ${l.tenantName} as holder`));
    }
    const contract = this.desk().documents.find((d) => d.attachmentType === 'CONTRACT');
    fields.push(
      { ...this.base('signedAt', 'Signed on'), type: FieldType.dateTime, maxDate: new Date() } as FieldConfig,
      this.select('signingMethod', 'How it was signed', SIGNING_METHODS.map((m) => ({ value: m, label: m }))),
      this.select('documentUid', 'Signed copy', documents, 'A document on this application'),
    );
    this.open(
      'Record the signed agreement',
      'draw',
      { signingMethod: SIGNING_METHODS[0], documentUid: contract?.uid ?? documents[0].value },
      fields,
      (value) => ({
        mutation: RECORD_DESK_LEASE_AGREEMENT,
        variables: {
          processUid: this.desk().application.id,
          input: {
            agreementSubcategoryUid: value['agreementSubcategoryUid'],
            signedAt: value['signedAt'],
            signingMethod: value['signingMethod'],
            documentUid: value['documentUid'],
          },
        },
      }),
    );
  }

  async raiseBill(kind: string): Promise<void> {
    const l = this.lease();
    if (!l) return;
    const templates: DeskLeaseBillTemplate[] = (await this.fs.fetch({ query: DESK_LEASE_BILL_TEMPLATES, list: true, fetchPolicy: 'network-only' })) ?? [];
    if (!templates.length) {
      this.notify.error('No bill templates are set up. Add one in Billing first.');
      return;
    }
    const amount = this.amountOf(kind) ?? 0;
    const { options, leftOut } = billTemplateChoices(templates, amount);
    if (!options.length) {
      this.notify.error(`No bill template can bill TZS ${amount.toLocaleString()} exactly: a bill is its template's fee times a ` +
        `number of units to the cent. Add a template in Billing whose fee divides it, such as a fee of 1.`);
      return;
    }
    this.open(
      `Raise the ${this.billLabel(kind).toLowerCase()} bill`,
      'receipt_long',
      { billTemplateUid: options[0].value },
      [
        this.select('billTemplateUid', 'Bill template', options,
          `Bills TZS ${amount.toLocaleString()} (the ${this.billLabel(kind).toLowerCase()} in the lease terms) to ` +
          `${l.payerName ?? 'the tenant'}, plus the template's VAT less its discount and withholding. ` +
          'No control number is requested: do that in Billing.' + billTemplateNote(amount, leftOut)),
      ],
      (value) => ({
        mutation: RAISE_DESK_LEASE_BILL,
        variables: { processUid: this.desk().application.id, billType: kind, billTemplateUid: value['billTemplateUid'] },
      }),
    );
  }

  recordHandover(): void {
    this.open(
      'Record the handover',
      'key',
      {},
      [
        { ...this.base('handedOverAt', 'Handed over on'), type: FieldType.dateTime, maxDate: new Date() } as FieldConfig,
        { ...this.base('tenantAcknowledgedAt', 'Tenant acknowledged on'), type: FieldType.dateTime, maxDate: new Date() } as FieldConfig,
        this.text('handoverReference', 'Handover reference', 'The handover form number, at most 100 characters'),
        this.text('inventoryReference', 'Inventory reference', 'The inventory list handed over with the unit'),
        this.area('inspectionCondition', 'Condition of the unit', 'What the move-in inspection found'),
        this.area('meterReadings', 'Meter readings', 'e.g. electricity 01234, water 0567'),
        this.area('keysAndAccess', 'Keys and access', 'The keys, cards and codes given to the tenant'),
      ],
      (value) => ({
        mutation: RECORD_DESK_LEASE_HANDOVER,
        variables: {
          processUid: this.desk().application.id,
          input: {
            handedOverAt: value['handedOverAt'],
            tenantAcknowledgedAt: value['tenantAcknowledgedAt'],
            handoverReference: this.trim(value['handoverReference']),
            inventoryReference: this.trim(value['inventoryReference']),
            inspectionCondition: this.trim(value['inspectionCondition']),
            meterReadings: this.trim(value['meterReadings']),
            keysAndAccess: this.trim(value['keysAndAccess']),
          },
        },
      }),
    );
  }

  closeLease(): void {
    const l = this.lease();
    if (!l) return;
    this.open(
      'Close the lease',
      'logout',
      {},
      [
        {
          ...this.base('effectiveAt', 'Lease ends on'),
          type: FieldType.dateTime,
          maxDate: new Date(),
          hint: `Before ${l.leaseEnd} the lease is terminated early; on or after it, it has run its term (expired).`,
        } as FieldConfig,
        this.area('reason', 'Why it ends', 'e.g. the tenant gave notice, or the term ended'),
        this.area('exitCondition', 'Exit inspection', `The condition ${l.unitName} was found in when the tenant left`),
      ],
      (value) => ({
        mutation: CLOSE_DESK_LEASE,
        variables: {
          processUid: this.desk().application.id,
          input: {
            effectiveAt: value['effectiveAt'],
            reason: this.trim(value['reason']),
            exitCondition: this.trim(value['exitCondition']),
          },
        },
      }),
    );
  }

  // ------------------------------------------------------------- helpers --

  /** Opens a form; on a successful save it closes, and the page and the lease are read again. */
  private open(
    title: string,
    icon: string,
    model: Record<string, unknown>,
    fields: FieldConfig[],
    request: (value: Record<string, any>) => { mutation: unknown; variables: Record<string, unknown> },
  ): void {
    const fp: FormParameters = {
      title,
      icon,
      model,
      closeAction$: this.close$,
      fields,
      onSubmit: async (value: Record<string, any>) => {
        this.busy.set(true);
        try {
          const { mutation, variables } = request(value ?? {});
          const saved = await this.fs.fetch({ mutation: mutation as any, variables, notify: true });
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

  private async options<T>(query: unknown, map: (row: T) => Option): Promise<Option[]> {
    const rows = await this.fs.fetch({ query: query as any, list: true, fetchPolicy: 'network-only' });
    return Array.isArray(rows) ? rows.map(map) : [];
  }

  private base(key: string, label: string): Partial<FieldConfig> {
    return { key, label, validations: [VALIDATOR_REQUIRED], class: 'col-span-full md:col-span-1' };
  }

  private select(key: string, label: string, options: Option[], hint?: string): FieldConfig {
    return { key, label, hint, type: FieldType.select, options, validations: [VALIDATOR_REQUIRED], class: 'col-span-full' } as FieldConfig;
  }

  private text(key: string, label: string, hint: string, required = true): FieldConfig {
    return {
      key,
      label,
      hint,
      type: FieldType.input,
      validations: required ? [VALIDATOR_REQUIRED] : [],
      class: 'col-span-full',
    } as FieldConfig;
  }

  private area(key: string, label: string, hint: string, required = true): FieldConfig {
    return {
      key,
      label,
      hint,
      type: FieldType.textarea,
      rows: 3,
      validations: required ? [VALIDATOR_REQUIRED] : [],
      class: 'col-span-full',
    } as FieldConfig;
  }

  private trim(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }
}
