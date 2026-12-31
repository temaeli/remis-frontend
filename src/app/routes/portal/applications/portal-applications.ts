import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { gql } from '@apollo/client/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { DataGridComponent } from '@shared/components/data-grid/data-grid.component';
import { GridKeyColumn, GridParameter } from '@shared/components/data-grid/data-grid.interfaces';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldConfig, FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { getDisplayName, navigateRelativeTo } from '@shared/components/view-component/view.helpers';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { takeUnitToApplyFor } from '@routes/home/published-units';
import { HIRE_PURCHASE_TYPES, buysAtUnitPrice, unitLeaseRent } from '@routes/settings/unit-offers';
import { Application, CREATE_APPLICATION_DRAFT, MY_APPLICATIONS, statusClass } from './portal-application.shared';
import { MY_BUSINESS_NAMES } from '../profile/profile.graphql';
import {
  APPLICATION_PROJECTS,
  APPLICATION_UNITS,
  ApplicationProject,
  ApplicationService,
  ApplicationUnit,
  feeChoiceField,
  feeShownWhen,
  installmentMonthsField,
  serviceChoiceField,
  unitChoice,
  unitChoiceFields,
} from './apply-fields';

/** Complaints and feedback: made and submitted in one go, as there is nothing to prepare. */
const SUBMIT_APPLICATION = gql`
  mutation submitApplication(
    $workflowDefinitionUid: String
    $description: String
    $unitUid: String
    $feeUid: String
  ) {
    submitApplication(
      workflowDefinitionUid: $workflowDefinitionUid
      description: $description
      unitUid: $unitUid
      feeUid: $feeUid
    ) {
      ${responseGqlFields(`
        id
        assignedNumber
      `)}
    }
  }
`;

/** Fires after an application is made: closes the modal and reloads the table. */
const application$ = new Subject<Application | undefined>();

/**
 * The external user's applications, in the same table as the staff lists. Apply
 * opens a modal where they choose, in turn, the project, the unit type, the
 * unit, one of the fees set on it, and the service (rent, lease, hire, buy,
 * reserve), then describe what they want. That saves a <b>draft</b> and opens
 * it: a lease takes a time-bound unit hold, while purchase booking or reservation
 * starts on submission. The workflow itself starts when they press Submit Application
 * on its page
 * ({@link PortalApplication}), which asks for nothing more.
 *
 * {@link PortalComplaints} is the same page for complaints and other feedback,
 * which are sent in one go.
 */
@Component({
  selector: 'app-portal-applications',
  imports: [PageHeaderComponent, DataGridComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3">
      <page-header [title]="title" [subtitle]="subtitle" [actionButtons]="actionButtons" />
      <data-grid class="grow flex flex-col" theme="simple" [gridParameter]="gridParameter" />
    </div>
  `,
})
export class PortalApplications extends BaseComponent implements OnInit {
  override title = 'Applications';
  override subtitle = 'What you have applied for, and where each stands';

  /** False here: services only. The Complaints page sets it to true. */
  protected feedback = false;
  protected modalTitle = 'New Application';
  protected serviceLabel = 'Service';

  protected readonly rows$ = new BehaviorSubject<Application[]>([]);

  /** The services offered in the modal, by id, so the form can tell what each one asks for. */
  private readonly services = new Map<string, ApplicationService>();

  // No Apply here: an applicant applies for a unit from its project's page
  // (Projects), where the unit, service and fee are chosen by previewing them.
  override actionButtons: ActionButton[] = [
    {
      icon: 'apartment',
      label: 'Browse projects',
      toolTip: 'Choose a project and apply for one of its units',
      class: 'btn-add-primary',
      click: () => void this.router.navigate(['/portal/projects']),
      permissions: ['ROLE_CREATE_APPLICATION'],
    },
  ];

  keyColumns: GridKeyColumn[] = [
    'index',
    'assignedNumber as Application Number',
    'workflowDefinition.name as Service',
    {
      field: 'workflowDefinition.applicationType',
      header: 'Application Type',
      valueFn: (row) => getDisplayName(row?.workflowDefinition?.applicationType),
    },
    {
      field: 'linkedUnits',
      header: 'Unit',
      valueFn: (row) => (row?.linkedUnits ?? []).map((u: { name?: string }) => u?.name).join(', ') || '—',
    },
    { field: 'createdAt', header: 'Applied On', type: 'date' },
    {
      field: 'status',
      header: 'Status',
      valueFn: (row) => getDisplayName(row?.status),
      valueClassMapper: (row) => statusClass(row?.status),
    },
    'actions',
  ];

  gridParameter: GridParameter = {
    title: 'My Applications',
    icon: 'process',
    keyColumns: this.keyColumns,
    actionButtons: [
      {
        icon: 'view',
        label: 'View',
        toolTip: 'View the application',
        click: (row: Application) => navigateRelativeTo(this, 'applications', row?.id),
      },
    ],
    gridData: this.rows$,
    noContentLabel: 'You have no applications yet. Open Projects, choose a unit and apply for it.',
  };

  ngOnInit(): void {
    this.loadApplications();
    this.subs.add(application$.subscribe(() => this.loadApplications()));
    void this.applyForChosenUnit();
  }

  /**
   * A unit chosen with Apply on the home page — named in the link (?unit=), or
   * kept while its applicant signed in or finished their profile — opens its
   * project's page with that unit selected, where it is applied for.
   */
  private async applyForChosenUnit(): Promise<void> {
    if (this.feedback) return;
    const fromLink = this.route.snapshot.queryParamMap.get('unit');
    const kept = takeUnitToApplyFor();
    const unitUid = fromLink || kept;
    if (!unitUid) return;
    const place = await this.placeOf(unitUid);
    if (place) {
      void this.router.navigate(['/portal/projects', place.projectUid], {
        queryParams: { unit: unitUid },
        replaceUrl: true,
      });
    } else if (fromLink) {
      // No longer open: stay on the applications, without the stale link.
      void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  /**
   * Applying for a service, in the order the applicant thinks of it: the
   * project, the kind of unit, the unit, its fee, and then the service. Each
   * list follows the choice above it. Complaints and feedback ask only for
   * the type and the text.
   */
  protected async openApplyModal(unitUid?: string): Promise<void> {
    const chosen = (id: unknown) => this.services.get(String(id ?? ''));
    // A unit chosen on the home page: find its project and type, so the form
    // opens with all three filled in.
    const place = unitUid && !this.feedback ? await this.placeOf(unitUid) : null;
    const preset = place ? { projectUid: place.projectUid, unitType: place.unitType, unitUid } : {};

    // A unit offered for a normal lease is let at its own lease amount per month:
    // the rent is filled in from the unit and cannot be changed here (the backend
    // refuses any other). Other units leave the rent to the applicant.
    let unitRent: number | null = place?.leaseRent ?? null;
    const fillRent = (form?: FormGroup) => {
      const rent = form?.get('monthlyRent');
      if (!rent) return;
      if (unitRent !== null) {
        rent.setValue(unitRent);
        rent.disable();
      } else if (rent.disabled) {
        rent.setValue(null);
        rent.enable();
      }
    };

    // Each list re-runs its query when the choice it follows changes. The fee
    // follows the unit and the service's application type, so it comes last.
    const choice = this.feedback ? undefined : unitChoice(place ? preset : undefined);
    const unitFields: FieldConfig[] = choice ? unitChoiceFields(choice) : [];
    const unitField = unitFields.find((field) => field.key === 'unitUid');
    if (unitField) {
      const originalUnitChange = unitField.onChange;
      unitField.onChange = (value: unknown, form?: FormGroup, field?: FieldConfig, unit?: unknown) => {
        originalUnitChange?.(value, form, field, unit);
        unitRent = unitLeaseRent(unit as ApplicationUnit | undefined);
        fillRent(form);
      };
    }
    const serviceField = serviceChoiceField(this.services, this.feedback, this.serviceLabel, choice);
    const originalServiceChange = serviceField.onChange;
    serviceField.onChange = (value: unknown, form?: FormGroup) => {
      originalServiceChange?.(value, form);
      const service = chosen(value);
      if (!service?.booksUnit) form?.get('feeUid')?.setValue(null);
      if (service?.applicationType !== 'LEASE') {
        ['tenantBusinessNameUid', 'intendedUse', 'leaseStart', 'leaseEnd', 'monthlyRent',
          'securityDeposit', 'escalationPercent', 'billingFrequency']
          .forEach((key) => form?.get(key)?.setValue(null));
      } else {
        fillRent(form);
      }
    };
    // The fee: for a service that books the unit, unless it buys a unit offered
    // for sale, which is bought at the unit's own sales amount and deposit.
    const feeFields: FieldConfig[] = choice ? [{ ...feeChoiceField(choice), showWhen: feeShownWhen(chosen, choice) }] : [];

    const leaseVisible = [
      { key: 'workflowDefinitionUid', checker: (id: unknown) => chosen(id)?.applicationType === 'LEASE' },
    ];
    const leaseFields: FieldConfig[] = this.feedback ? [] : [
      {
        key: 'tenantType',
        label: 'Tenant Type',
        type: FieldType.select,
        options: [
          { label: 'Individual', value: 'INDIVIDUAL' },
          { label: 'Organization', value: 'ORGANIZATION' },
        ],
        value: 'INDIVIDUAL',
        showWhen: leaseVisible,
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full',
      },
      {
        key: 'tenantBusinessNameUid',
        label: 'Organization',
        hint: 'Choose the registered business that will hold the lease',
        type: FieldType.select,
        optionsVariables: {
          valueKey: 'uid',
          fetchParameter: { query: MY_BUSINESS_NAMES },
          mapFunction: (business: { uid: string; name: string }) => ({
            ...business, label: business.name, value: business.uid,
          }),
        },
        showWhen: [
          ...leaseVisible,
          { key: 'tenantType', value: 'ORGANIZATION', combination: 'and' },
        ],
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full',
      },
      {
        key: 'intendedUse',
        label: 'Intended Use',
        type: FieldType.textarea,
        rows: 3,
        validations: [VALIDATOR_REQUIRED],
        showWhen: leaseVisible,
        class: 'col-span-full',
      },
      { key: 'leaseStart', label: 'Lease Start', type: FieldType.date, validations: [VALIDATOR_REQUIRED], showWhen: leaseVisible },
      { key: 'leaseEnd', label: 'Lease End', type: FieldType.date, validations: [VALIDATOR_REQUIRED], showWhen: leaseVisible },
      {
        key: 'monthlyRent',
        label: 'Monthly Rent (TZS)',
        hint: 'Filled in from the unit when it is offered for a normal lease',
        type: FieldType.decimal,
        min: 0.01,
        validations: [VALIDATOR_REQUIRED],
        showWhen: leaseVisible,
        disabled: unitRent !== null,
      },
      { key: 'securityDeposit', label: 'Security Deposit (TZS)', type: FieldType.decimal, min: 0, validations: [VALIDATOR_REQUIRED], showWhen: leaseVisible },
      { key: 'escalationPercent', label: 'Annual Rent Escalation (%)', type: FieldType.decimal, min: 0, showWhen: leaseVisible },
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
        showWhen: leaseVisible,
      },
    ];

    const formParameter: FormParameters = {
      title: this.modalTitle,
      model: { ...preset, tenantType: 'INDIVIDUAL', monthlyRent: unitRent },
      closeAction$: application$,
      fields: [
        ...unitFields,
        serviceField,
        ...leaseFields,
        ...feeFields,
        // On hire purchase: the months the rest of the price is paid in.
        ...(choice ? [installmentMonthsField(chosen)] : []),
        {
          key: 'description',
          label: 'Description',
          hint: this.feedback
            ? 'Write your complaint, compliment, inquiry or suggestion'
            : 'Describe what you are applying for',
          type: FieldType.textarea,
          rows: 4,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
      ],
      onSubmit: async (value: {
        workflowDefinitionUid?: string;
        description?: string;
        unitUid?: string;
        feeUid?: string;
        installmentMonths?: number;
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
        const service = chosen(value?.workflowDefinitionUid);
        if (this.feedback) {
          await this.fs.fetch({
            notify: true,
            mutation: SUBMIT_APPLICATION,
            variables: {
              workflowDefinitionUid: value?.workflowDefinitionUid,
              description: value?.description,
              unitUid: null,
              feeUid: null,
            },
            successFn: (res: any) => application$.next(res?.data),
          });
          return;
        }
        // Saved as a draft, then opened so the applicant can check it and submit.
        await this.fs.fetch({
          notify: true,
          mutation: CREATE_APPLICATION_DRAFT,
          variables: {
            workflowDefinitionUid: value?.workflowDefinitionUid,
            description: value?.description,
            unitUid: service?.needsUnit ? value?.unitUid : null,
            feeUid: service?.booksUnit
              && !buysAtUnitPrice(service?.applicationType, choice?.units.get(String(value?.unitUid ?? '')))
              ? value?.feeUid : null,
            installmentMonths: HIRE_PURCHASE_TYPES.includes(service?.applicationType ?? '') ? value?.installmentMonths : null,
            leaseDetails: service?.applicationType === 'LEASE' ? {
              unitUid: value?.unitUid,
              tenantBusinessNameUid: value?.tenantType === 'ORGANIZATION' ? value?.tenantBusinessNameUid : null,
              intendedUse: value?.intendedUse,
              leaseStart: value?.leaseStart,
              leaseEnd: value?.leaseEnd,
              // A disabled field is left out of the form's value: the unit's rent is sent instead.
              monthlyRent: unitRent ?? value?.monthlyRent,
              securityDeposit: value?.securityDeposit,
              escalationPercent: value?.escalationPercent,
              billingFrequency: value?.billingFrequency,
            } : null,
          },
          successFn: (res: any) => {
            application$.next(res?.data);
            if (res?.data?.id) navigateRelativeTo(this, 'applications', res.data.id);
          },
        });
      },
    };

    this.vs?.openModal(FormComponent, formParameter, '40%');
  }

  /**
   * The project and unit type of a unit open for applications, found by asking
   * each project for its units. Null when the unit is in no project or is no
   * longer open; the form then opens empty.
   */
  private async placeOf(
    unitUid: string,
  ): Promise<{ projectUid: string; unitType: string; leaseRent: number | null } | null> {
    const projects = await this.fs.fetch({
      query: APPLICATION_PROJECTS,
      list: true,
      notifyError: false,
    });
    for (const project of (Array.isArray(projects) ? projects : []) as ApplicationProject[]) {
      const units = await this.fs.fetch({
        query: APPLICATION_UNITS,
        variables: { projectUid: project.id },
        list: true,
        notifyError: false,
      });
      const list = (Array.isArray(units) ? units : []) as ApplicationUnit[];
      const unit = list.find((u) => u.id === unitUid);
      if (unit?.unitType) return { projectUid: project.id, unitType: unit.unitType, leaseRent: unitLeaseRent(unit) };
    }
    return null;
  }

  protected async loadApplications(): Promise<void> {
    const list = await this.fs.fetch({
      query: MY_APPLICATIONS,
      variables: { feedback: this.feedback },
      list: true,
      fetchPolicy: 'network-only',
    });
    this.rows$.next(Array.isArray(list) ? list : []);
  }
}

/**
 * Complaints, compliments, inquiries, suggestions and other feedback: the same
 * table and modal as Applications, limited to the feedback services and with no
 * unit to choose.
 */
@Component({
  selector: 'app-portal-complaints',
  imports: [PageHeaderComponent, DataGridComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3">
      <page-header [title]="title" [subtitle]="subtitle" [actionButtons]="actionButtons" />
      <data-grid class="grow flex flex-col" theme="simple" [gridParameter]="gridParameter" />
    </div>
  `,
})
export class PortalComplaints extends PortalApplications {
  override title = 'Complaints & Feedback';
  override subtitle = 'Your complaints, compliments, inquiries and suggestions, and where each stands';
  protected override feedback = true;
  protected override modalTitle = 'Send Complaint or Feedback';
  protected override serviceLabel = 'Type';

  override actionButtons: ActionButton[] = [
    {
      icon: 'add',
      label: 'New',
      toolTip: 'Send a complaint, compliment, inquiry or suggestion',
      class: 'btn-add-primary',
      click: () => this.openApplyModal(),
      permissions: ['ROLE_CREATE_APPLICATION'],
    },
  ];

  override keyColumns: GridKeyColumn[] = [
    'index',
    'assignedNumber as Reference Number',
    {
      field: 'workflowDefinition.applicationType',
      header: 'Type',
      valueFn: (row) => getDisplayName(row?.workflowDefinition?.applicationType),
    },
    'description',
    { field: 'createdAt', header: 'Sent On', type: 'date' },
    {
      field: 'status',
      header: 'Status',
      valueFn: (row) => getDisplayName(row?.status),
      valueClassMapper: (row) => statusClass(row?.status),
    },
    'actions',
  ];

  override gridParameter: GridParameter = {
    title: 'My Complaints & Feedback',
    icon: 'process',
    keyColumns: this.keyColumns,
    actionButtons: [
      {
        icon: 'view',
        label: 'View',
        toolTip: 'View it',
        click: (row: Application) => navigateRelativeTo(this, 'applications', row?.id),
      },
    ],
    gridData: this.rows$,
    noContentLabel: 'You have sent nothing yet. Use New to send a complaint or feedback.',
  };
}
