import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatTabsModule } from '@angular/material/tabs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldConfig, FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { Subject, firstValueFrom } from 'rxjs';
import {
  APPLICATION_UNIT_FEES,
  Application,
  ApplicationFee,
  DELETE_APPLICATION_DRAFT,
  MY_APPLICATIONS,
  OPEN_APPLICATION_UNITS,
  SUBMIT_APPLICATION_DRAFT,
  UPDATE_APPLICATION_DRAFT,
  money,
  statusClass,
} from './portal-application.shared';
import { PortalApplicationBills } from './portal-application-bills';
import { PortalApplicationHistory } from './portal-application-history';

/**
 * One of the external user's applications, on its own page. Tabs: the
 * application's details, its history, its bills and its payments. More tabs
 * will follow as the external processes are built.
 *
 * History lists every step it has passed through ({@link PortalApplicationHistory}).
 * Billing lists the bills raised on the case ({@link PortalApplicationBills}).
 * Payment is still empty.
 *
 * The application is picked out of myApplications, so a user can only open
 * their own.
 *
 * A draft carries Submit Application, Edit and Delete at the top. Submitting
 * starts the work on it; a purchase first picks the fee its unit is booked for.
 */
@Component({
  selector: 'app-portal-application',
  imports: [PageHeaderComponent, MatTabsModule, DatePipe, PortalApplicationBills, PortalApplicationHistory],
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
              nothing is done on your application
              @if (application()?.linkedUnits?.length) {
                and the unit is not held for you: someone else may still apply for it.
              } @else {
                .
              }
              You can still edit or delete it.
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

            <mat-tab label="Billing">
              <!-- Rendered only when opened, so the bills load then. -->
              <ng-template matTabContent>
                <app-portal-application-bills [processUid]="application()!.id" />
              </ng-template>
            </mat-tab>

            <mat-tab label="Payment">
              <p class="p-6 text-sm text-gray-600">No payments have been made for this application yet.</p>
            </mat-tab>
          </mat-tab-group>
        </div>
      }
    </div>
  `,
})
export class PortalApplication extends BaseComponent implements OnInit {
  override subtitle = 'Application details, bills and payments';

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
      toolTip: 'Send the application in: the work on it starts, and the unit is held for you',
      class: 'btn-add-primary',
      click: () => void this.submit(),
      permissions: ['ROLE_CREATE_APPLICATION'],
    },
    {
      icon: 'edit',
      label: 'Edit',
      toolTip: 'Change the description or the unit',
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

  /** Closes the edit and fee modals once the change is saved. */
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

  /**
   * Submits the draft. A purchase first picks one of the unit's fees, which
   * the unit is booked for; anything else is confirmed and sent.
   */
  private async submit(): Promise<void> {
    const app = this.application();
    if (!app) return;
    if (app.workflowDefinition?.booksUnit) {
      this.openFeeModal(app);
      return;
    }
    const held = app.linkedUnits?.length ? ' The unit is then held for you.' : '';
    const confirmed = await firstValueFrom(
      this.notify
        .confirm({
          title: 'Submit Application',
          message:
            `Submit application ${app.assignedNumber}? Once submitted it goes to the office, and you can no ` +
            `longer change or delete it.${held}`,
          confirmText: 'SUBMIT',
          icon: 'send',
          confirmButtonColor: 'primary',
        })
        .afterClosed(),
    );
    if (confirmed) await this.send(app, null);
  }

  /** A purchase: the fee to book the unit for, chosen from the unit's own fees. */
  private openFeeModal(app: Application): void {
    const unitUid = app.linkedUnits?.[0]?.id ?? null;
    const formParameter: FormParameters = {
      title: 'Submit Application',
      model: {},
      closeAction$: this.saved$,
      fields: [
        {
          key: 'feeUid',
          label: 'Fee',
          hint:
            'The price set on the unit. Submitting books the unit for it; you can no longer change or ' +
            'delete the application',
          type: FieldType.select,
          optionsVariables: {
            valueKey: 'id',
            fetchParameter: { query: APPLICATION_UNIT_FEES, variables: { unitUid } },
            mapFunction: (fee: ApplicationFee) => ({
              ...fee,
              label: fee.amount != null ? `${fee.name} — TZS ${money(fee.amount)}` : fee.name,
              value: fee.id,
            }),
          },
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
      ],
      onSubmit: async (value: { feeUid?: string }) => {
        await this.send(app, value?.feeUid ?? null);
      },
    };
    this.vs?.openModal(FormComponent, formParameter, '40%');
  }

  private async send(app: Application, feeUid: string | null): Promise<void> {
    await this.fs.fetch({
      notify: true,
      mutation: SUBMIT_APPLICATION_DRAFT,
      variables: { applicationUid: app.id, feeUid },
      successFn: () => this.saved$.next(true),
    });
    await this.load();
  }

  /** Changes the description, and the unit for a service about one. */
  private edit(): void {
    const app = this.application();
    if (!app) return;
    const needsUnit = !!app.workflowDefinition?.needsUnit;
    const fields: FieldConfig[] = [
      ...(needsUnit
        ? [
            {
              key: 'unitUid',
              label: 'Unit',
              hint: 'Units open for applications',
              type: FieldType.select,
              optionsVariables: {
                valueKey: 'id',
                fetchParameter: { query: OPEN_APPLICATION_UNITS },
                mapFunction: (unit: { id: string; name: string; assignedNumber?: string }) => ({
                  ...unit,
                  label: unit.assignedNumber ? `${unit.name} (${unit.assignedNumber})` : unit.name,
                  value: unit.id,
                }),
              },
              validations: [VALIDATOR_REQUIRED],
              class: 'col-span-full',
            } as FieldConfig,
          ]
        : []),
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
      title: `Edit Application ${app.assignedNumber}`,
      model: { description: app.description, unitUid: app.linkedUnits?.[0]?.id },
      closeAction$: this.saved$,
      fields,
      onSubmit: async (value: { description?: string; unitUid?: string }) => {
        await this.fs.fetch({
          notify: true,
          mutation: UPDATE_APPLICATION_DRAFT,
          variables: {
            applicationUid: app.id,
            description: value?.description,
            unitUid: needsUnit ? value?.unitUid : null,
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
