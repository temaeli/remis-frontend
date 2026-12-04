import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MatTabsModule } from '@angular/material/tabs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldConfig, FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { FormGroup } from '@angular/forms';
import { BehaviorSubject, Subject, firstValueFrom } from 'rxjs';
import {
  APPLICATION_UNIT_FEES,
  Application,
  ApplicationFee,
  DELETE_APPLICATION_DRAFT,
  MY_APPLICATIONS,
  OPEN_APPLICATION_UNITS,
  SUBMIT_APPLICATION_DRAFT,
  UPDATE_APPLICATION_DRAFT,
  money as formatMoney,
  statusClass,
  unitSizeTag,
} from './portal-application.shared';

/** A unit open for applications, as the Edit form lists it. */
interface OpenUnit {
  id: string;
  name: string;
  assignedNumber?: string;
  area?: number;
}
import { PortalApplicationBills } from './portal-application-bills';
import { PortalApplicationHistory } from './portal-application-history';
import { MY_BUSINESS_NAMES } from '../profile/profile.graphql';

/**
 * One of the external user's applications, on its own page. Tabs: the
 * application's details, its history, and its bills with their payments.
 *
 * History lists every step it has passed through ({@link PortalApplicationHistory}).
 * Bills & Payments lists the bills raised on the case, with their control
 * numbers, pay buttons and receipts ({@link PortalApplicationBills}).
 *
 * The application is picked out of myApplications, so a user can only open
 * their own.
 *
 * A draft carries Submit Application, Edit and Delete at the top. Submitting
 * asks for nothing: everything, the fee included, was chosen when it was saved.
 */
@Component({
  selector: 'app-portal-application',
  imports: [PageHeaderComponent, MatTabsModule, DatePipe, DecimalPipe, PortalApplicationBills, PortalApplicationHistory],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="pageTitle()" [subtitle]="subtitle" [actionButtons]="actionButtons" />

      @if (loading()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">Loading the application…</p>
      } @else if (!application()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">
          This application was not found among your applications.
        </p>
      } @else {
        @if (application()?.draft) {
          <section
            class="shrink-0 rounded-lg border border-amber-300 bg-amber-50 px-5 py-4"
            role="status"
            aria-labelledby="draft-heading"
          >
            <h2 id="draft-heading" class="m-0 text-base font-semibold text-amber-900">Draft: not submitted yet</h2>
            <p class="m-0 mt-1 text-sm text-gray-800">
              Check the details below, then press <b>Submit Application</b> at the top. Until you submit it,
              the office does not start work on your application. You can still edit or delete it.
            </p>
          </section>
        }
        <div class="shrink-0 rounded-lg bg-white">
          <mat-tab-group animationDuration="0ms" mat-stretch-tabs="false">
            <mat-tab label="Application Details">
              @if (application(); as app) {
                <div class="grid grid-cols-1 md:grid-cols-2">
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Application Number</div>
                    <div class="text-sm text-gray-900 font-medium">{{ app.assignedNumber || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Status</div>
                    <div class="text-sm font-medium" [class]="statusClass(app.status)">{{ label(app.status) || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Service</div>
                    <div class="text-sm text-gray-900 font-medium">{{ app.workflowDefinition?.name || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Application Type</div>
                    <div class="text-sm text-gray-900 font-medium">
                      {{ label(app.workflowDefinition?.applicationType) || '—' }}
                    </div>
                  </div>
                  @if (app.linkedUnits?.length) {
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Unit</div>
                      <div class="text-sm text-gray-900 font-medium">
                        @for (unit of app.linkedUnits; track unit.id) {
                          <div>
                            {{ unit.name }}{{ unit.assignedNumber ? ' (' + unit.assignedNumber + ')' : '' }}
                          </div>
                        }
                      </div>
                    </div>
                  }
                  @if (app.selectedFee) {
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Selected Purchase Fee</div>
                      <div class="text-sm text-gray-900 font-medium">
                        {{ app.selectedFee.name || '—' }}{{ app.selectedFee.amount != null ? ' · TZS ' + money(app.selectedFee.amount) : '' }}
                      </div>
                    </div>
                  }
                  @if (app.leaseDetails; as lease) {
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Tenant</div>
                      <div class="text-sm text-gray-900 font-medium">
                        {{ lease.tenantType === 'ORGANIZATION' ? lease.tenantBusinessName?.name : 'Individual applicant' }}
                      </div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Lease Term</div>
                      <div class="text-sm text-gray-900 font-medium">{{ lease.leaseStart || '—' }} to {{ lease.leaseEnd || '—' }}</div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Monthly Rent</div>
                      <div class="text-sm text-gray-900 font-medium">{{ lease.monthlyRent != null ? 'TZS ' + money(lease.monthlyRent) : '—' }}</div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Security Deposit</div>
                      <div class="text-sm text-gray-900 font-medium">{{ lease.securityDeposit != null ? 'TZS ' + money(lease.securityDeposit) : '—' }}</div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Annual Rent Escalation</div>
                      <div class="text-sm text-gray-900 font-medium">
                        {{ lease.escalationPercent != null ? (lease.escalationPercent | number: '1.0-4') + '%' : '—' }}
                      </div>
                    </div>
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Billing Frequency</div>
                      <div class="text-sm text-gray-900 font-medium">{{ label(lease.billingFrequency) || '—' }}</div>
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
                  @if (app.completedPurchase; as purchase) {
                    <div class="px-6 py-4 border-b border-gray-200 md:col-span-2">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Purchase Recorded</div>
                      <div class="text-sm text-gray-900 font-medium">
                        {{ purchase.assignedNumber || purchase.name || '—' }} · TZS {{ money(purchase.purchasedAmount || 0) }}
                      </div>
                    </div>
                  }
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">
                      {{ app.draft ? 'Saved On' : 'Applied On' }}
                    </div>
                    <div class="text-sm text-gray-900 font-medium">{{ (app.createdAt | date: 'medium') || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200 md:col-span-2">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Description</div>
                    <div class="text-sm text-gray-900">{{ app.description || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 md:col-span-2">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">About the Service</div>
                    <div class="text-sm text-gray-900">{{ app.workflowDefinition?.description || '—' }}</div>
                  </div>
                </div>
              }
            </mat-tab>

            <mat-tab label="History">
              <!-- Rendered only when opened, so the history loads then. -->
              <ng-template matTabContent>
                <app-portal-application-history [processUid]="application()!.id" />
              </ng-template>
            </mat-tab>

            <!-- One tab for paying: the bills, their control numbers, the pay
                 buttons and the receipts. The old separate Payment tab only ever
                 said "No payments have been made" (SRS gap review 16.7). -->
            <mat-tab label="Bills & Payments">
              <!-- Rendered only when opened, so the bills load then. -->
              <ng-template matTabContent>
                <app-portal-application-bills [processUid]="application()!.id" />
              </ng-template>
            </mat-tab>
          </mat-tab-group>
        </div>
      }
    </div>
  `,
})
export class PortalApplication extends BaseComponent implements OnInit {
  override subtitle = 'Application details, bills and payments';

  /** Formats currency values shown in the application detail template. */
  money(amount: number): string {
    return formatMoney(amount);
  }

  readonly application = signal<Application | null>(null);
  readonly loading = signal(true);
  readonly pageTitle = computed(() =>
    this.application()?.assignedNumber ? `Application ${this.application()!.assignedNumber}` : 'Application',
  );

  readonly statusClass = statusClass;

  private readonly backButton: ActionButton = {
    icon: 'arrow_back',
    label: 'Back to Applications',
    // The route is 'applications/:id', so '..' alone would land on the portal root.
    click: () => this.backToList(),
  };

  /** While it is a draft: submit it, change it, or delete it. */
  private readonly draftButtons: ActionButton[] = [
    {
      icon: 'send',
      label: 'Submit Application',
      toolTip: 'Send the application in: the office starts work on it',
      class: 'btn-add-primary',
      click: () => void this.submit(),
      permissions: ['ROLE_CREATE_APPLICATION'],
    },
    {
      icon: 'edit',
      label: 'Edit',
      toolTip: 'Change the description, the unit or the fee',
      click: () => void this.edit(),
      permissions: ['ROLE_CREATE_APPLICATION'],
    },
    {
      icon: 'delete',
      label: 'Delete',
      toolTip: 'Delete this draft',
      click: () => void this.remove(),
      permissions: ['ROLE_CREATE_APPLICATION'],
    },
  ];

  override actionButtons: ActionButton[] = [this.backButton];

  /** Closes the edit modal once the change is saved. */
  private readonly saved$ = new Subject<unknown>();

  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    try {
      const list = await this.fs.fetch({ query: MY_APPLICATIONS, list: true, fetchPolicy: 'network-only' });
      const mine: Application[] = Array.isArray(list) ? list : [];
      const application = mine.find((a) => a.id === id) ?? null;
      this.application.set(application);
      this.actionButtons = application?.draft
        ? [...this.draftButtons, this.backButton]
        : [this.backButton];
      this.cdr.markForCheck();
    } finally {
      this.loading.set(false);
    }
  }

  private backToList(): void {
    void this.router.navigate(['../applications'], { relativeTo: this.route });
  }

  /** Submits the draft, with nothing to choose: everything was chosen when it was saved. */
  private async submit(): Promise<void> {
    const app = this.application();
    if (!app) return;
    const confirmed = await firstValueFrom(
      this.notify
        .confirm({
          title: 'Submit Application',
          message:
            `Submit application ${app.assignedNumber}? Once submitted it goes to the office, and you can no ` +
            'longer change or delete it.',
          confirmText: 'SUBMIT',
          icon: 'send',
          confirmButtonColor: 'primary',
        })
        .afterClosed(),
    );
    if (!confirmed) return;
    await this.fs.fetch({
      notify: true,
      mutation: SUBMIT_APPLICATION_DRAFT,
      variables: { applicationUid: app.id },
    });
    await this.load();
  }

  /** Changes draft details; lease unit is fixed while its booking holds the unit. */
  private edit(): void {
    const app = this.application();
    if (!app) return;
    const needsUnit = !!app.workflowDefinition?.needsUnit;
    const isLease = app.workflowDefinition?.applicationType === 'LEASE';
    const booksUnit = !!app.workflowDefinition?.booksUnit;
    const unitUid$ = new BehaviorSubject<string | null>(app.linkedUnits?.[0]?.id ?? null);
    const fields: FieldConfig[] = [
      ...(!isLease && needsUnit
        ? ([
            {
              key: 'unitUid',
              label: 'Unit',
              hint: 'Units open for applications',
              type: FieldType.select,
              optionsVariables: {
                valueKey: 'id',
                fetchParameter: { query: OPEN_APPLICATION_UNITS },
                // The size stands out as a bold blue tag, as on the Apply form.
                mapFunction: (unit: OpenUnit) => ({
                  ...unit,
                  label: unit.assignedNumber ? unit.name + ' (' + unit.assignedNumber + ')' : unit.name,
                  tag: unitSizeTag(unit),
                  value: unit.id,
                }),
              },
              validations: [VALIDATOR_REQUIRED],
              onChange: (value: unknown, form?: FormGroup) => {
                form?.get('feeUid')?.setValue(null);
                unitUid$.next(value ? String(value) : null);
              },
              class: 'col-span-full',
            },
            ...(booksUnit ? [{
              key: 'feeUid',
              label: 'Fee',
              hint: 'The fees set on the unit you chose, for this service',
              type: FieldType.select,
              optionsVariables: {
                valueKey: 'id',
                // Only the unit's fees for the draft's application type.
                fetchParameter: {
                  query: APPLICATION_UNIT_FEES,
                  variables: {
                    unitUid: unitUid$,
                    applicationType: app.workflowDefinition?.applicationType ?? null,
                  },
                },
                mapFunction: (fee: ApplicationFee) => ({
                  ...fee,
                  label: fee.amount != null ? fee.name + ' — TZS ' + formatMoney(fee.amount) : fee.name,
                  value: fee.id,
                }),
              },
              validations: [VALIDATOR_REQUIRED],
              class: 'col-span-full',
            }] as FieldConfig[] : []),
          ] as FieldConfig[])
        : []),
      ...(isLease ? ([
        {
          key: 'tenantType',
          label: 'Tenant Type',
          type: FieldType.select,
          options: [
            { label: 'Individual', value: 'INDIVIDUAL' },
            { label: 'Organization', value: 'ORGANIZATION' },
          ],
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'tenantBusinessNameUid',
          label: 'Organization',
          type: FieldType.select,
          optionsVariables: {
            valueKey: 'uid',
            fetchParameter: { query: MY_BUSINESS_NAMES },
            mapFunction: (business: { uid: string; name: string }) => ({
              ...business, label: business.name, value: business.uid,
            }),
          },
          showWhen: [{ key: 'tenantType', value: 'ORGANIZATION' }],
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        { key: 'intendedUse', label: 'Intended Use', type: FieldType.textarea, rows: 3, validations: [VALIDATOR_REQUIRED], class: 'col-span-full' },
        { key: 'leaseStart', label: 'Lease Start', type: FieldType.date, validations: [VALIDATOR_REQUIRED] },
        { key: 'leaseEnd', label: 'Lease End', type: FieldType.date, validations: [VALIDATOR_REQUIRED] },
        { key: 'monthlyRent', label: 'Monthly Rent (TZS)', type: FieldType.decimal, min: 0.01, validations: [VALIDATOR_REQUIRED] },
        { key: 'securityDeposit', label: 'Security Deposit (TZS)', type: FieldType.decimal, min: 0, validations: [VALIDATOR_REQUIRED] },
        { key: 'escalationPercent', label: 'Annual Rent Escalation (%)', type: FieldType.decimal, min: 0 },
        {
          key: 'billingFrequency',
          label: 'Rent Billing Frequency',
          type: FieldType.select,
          options: [
            { label: 'Monthly', value: 'MONTHLY' },
            { label: 'Quarterly', value: 'QUARTERLY' },
            { label: 'Semi-annual', value: 'SEMI_ANNUAL' },
            { label: 'Annual', value: 'ANNUAL' },
          ],
          validations: [VALIDATOR_REQUIRED],
        },
      ] as FieldConfig[]) : []),
      {
        key: 'description',
        label: 'Description',
        hint: 'Describe what you are applying for',
        type: FieldType.textarea,
        rows: 4,
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full',
      },
    ];
    const formParameter: FormParameters = {
      title: 'Edit Application ' + app.assignedNumber,
      model: {
        description: app.description,
        unitUid: app.linkedUnits?.[0]?.id,
        feeUid: app.selectedFee?.id,
        tenantType: app.leaseDetails?.tenantType || 'INDIVIDUAL',
        tenantBusinessNameUid: app.leaseDetails?.tenantBusinessName?.uid,
        intendedUse: app.leaseDetails?.intendedUse,
        leaseStart: app.leaseDetails?.leaseStart,
        leaseEnd: app.leaseDetails?.leaseEnd,
        monthlyRent: app.leaseDetails?.monthlyRent,
        securityDeposit: app.leaseDetails?.securityDeposit,
        escalationPercent: app.leaseDetails?.escalationPercent,
        billingFrequency: app.leaseDetails?.billingFrequency,
      },
      closeAction$: this.saved$,
      fields,
      onSubmit: async (value: {
        description?: string;
        unitUid?: string;
        feeUid?: string;
        tenantType?: string;
        tenantBusinessNameUid?: string;
        intendedUse?: string;
        leaseStart?: string;
        leaseEnd?: string;
        monthlyRent?: number;
        securityDeposit?: number;
        escalationPercent?: number;
        billingFrequency?: string;
      }) => {
        await this.fs.fetch({
          notify: true,
          mutation: UPDATE_APPLICATION_DRAFT,
          variables: {
            applicationUid: app.id,
            description: value?.description,
            unitUid: needsUnit ? (isLease ? app.linkedUnits?.[0]?.id : value?.unitUid) : null,
            feeUid: booksUnit ? value?.feeUid : null,
            leaseDetails: isLease ? {
              unitUid: app.linkedUnits?.[0]?.id,
              tenantBusinessNameUid: value?.tenantType === 'ORGANIZATION' ? value?.tenantBusinessNameUid : null,
              intendedUse: value?.intendedUse,
              leaseStart: value?.leaseStart,
              leaseEnd: value?.leaseEnd,
              monthlyRent: value?.monthlyRent,
              securityDeposit: value?.securityDeposit,
              escalationPercent: value?.escalationPercent,
              billingFrequency: value?.billingFrequency,
            } : null,
          },
          successFn: () => this.saved$.next(true),
        });
        await this.load();
      },
    };
    this.vs?.openModal(FormComponent, formParameter, '40%');
  }
  private async remove(): Promise<void> {
    const app = this.application();
    if (!app) return;
    const confirmed = await firstValueFrom(
      this.notify
        .confirm({
          title: 'Delete Draft',
          message: `Delete draft application ${app.assignedNumber}? This cannot be undone.`,
          confirmText: 'DELETE',
          icon: 'delete',
          confirmButtonColor: 'red',
        })
        .afterClosed(),
    );
    if (!confirmed) return;
    await this.fs.fetch({
      notify: true,
      mutation: DELETE_APPLICATION_DRAFT,
      variables: { applicationUid: app.id },
      successFn: () => this.backToList(),
    });
  }
}
