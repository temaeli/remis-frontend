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
import { unitTypeLabel } from '@routes/settings/unit-types';
import {
  APPLICATION_UNIT_FEES,
  Application,
  ApplicationFee,
  CREATE_APPLICATION_DRAFT,
  MY_APPLICATIONS,
  money,
  statusClass,
} from './portal-application.shared';
import { MY_BUSINESS_NAMES } from '../profile/profile.graphql';

/** A service open for applications: an approved workflow. */
interface ApplicationService {
  id: string;
  name: string;
  description?: string;
  applicationType?: string;
  /** The applicant chooses a unit, which is linked to the application. */
  needsUnit?: boolean;
  /** Applying also books the unit, for the amount of one of its fees. */
  booksUnit?: boolean;
  /** Applying also reserves the unit. */
  reservesUnit?: boolean;
}

/** A unit open for applications (published, or its current status is AVAILABLE). */
interface ApplicationUnit {
  id: string;
  name: string;
  assignedNumber?: string;
  area?: number;
  unitType?: string;
}

/** A project with units open for applications: the first thing an applicant chooses. */
interface ApplicationProject {
  id: string;
  name: string;
  assignedNumber?: string;
  units: number;
}

/** A unit type with units open for applications in the chosen project. */
interface ApplicationUnitTypeOption {
  unitType: string;
  units: number;
}

const APPLICATION_PROJECTS = gql`
  query applicationProjects {
    applicationProjects {
      id
      name
      assignedNumber
      units
    }
  }
`;

const APPLICATION_UNIT_TYPES = gql`
  query applicationUnitTypes($projectUid: String) {
    applicationUnitTypes(projectUid: $projectUid) {
      unitType
      units
    }
  }
`;

const APPLICATION_SERVICES = gql`
  query applicationServices($feedback: Boolean) {
    applicationServices(feedback: $feedback) {
      id
      name
      description
      applicationType
      needsUnit
      booksUnit
      reservesUnit
    }
  }
`;

const APPLICATION_UNITS = gql`
  query applicationUnits($projectUid: String, $unitType: UnitType) {
    applicationUnits(projectUid: $projectUid, unitType: $unitType) {
      id
      name
      assignedNumber
      area
      unitType
    }
  }
`;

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

  override actionButtons: ActionButton[] = [
    {
      icon: 'add',
      label: 'Apply',
      toolTip: 'Start an application. It is saved as a draft, and you submit it from its page',
      class: 'btn-add-primary',
      click: () => this.openApplyModal(),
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
    noContentLabel: 'You have no applications yet. Use Apply to start one; you submit it from its page.',
  };

  ngOnInit(): void {
    this.loadApplications();
    this.subs.add(application$.subscribe(() => this.loadApplications()));
    this.applyForChosenUnit();
  }

  /**
   * A unit chosen with Apply on the home page — named in the link (?unit=), or
   * kept while its applicant signed in or finished their profile — opens the
   * Apply form with that unit filled in.
   */
  private applyForChosenUnit(): void {
    if (this.feedback) return;
    const fromLink = this.route.snapshot.queryParamMap.get('unit');
    const kept = takeUnitToApplyFor();
    const unitUid = fromLink || kept;
    if (!unitUid) return;
    if (fromLink) {
      void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
    // After the page has drawn, so the modal does not open mid-render.
    setTimeout(() => void this.openApplyModal(unitUid));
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
    const preset = place ? { ...place, unitUid } : {};

    // Each list re-runs its query when the choice it follows changes.
    const projectUid$ = new BehaviorSubject<string | null>(place?.projectUid ?? null);
    const unitType$ = new BehaviorSubject<string | null>(place?.unitType ?? null);
    const unitUid$ = new BehaviorSubject<string | null>(place ? unitUid! : null);

    const clear = (form: FormGroup | undefined, ...keys: string[]) =>
      keys.forEach((key) => form?.get(key)?.setValue(null));

    const unitFields: FieldConfig[] = this.feedback
      ? []
      : [
          {
            key: 'projectUid',
            label: 'Project',
            hint: 'Projects with units you can apply for',
            type: FieldType.select,
            optionsVariables: {
              valueKey: 'id',
              fetchParameter: { query: APPLICATION_PROJECTS },
              mapFunction: (project: ApplicationProject) => ({
                ...project,
                label: `${project.name} (${project.units} ${project.units === 1 ? 'unit' : 'units'})`,
                value: project.id,
              }),
            },
            validations: [VALIDATOR_REQUIRED],
            onChange: (value: unknown, form?: FormGroup) => {
              clear(form, 'unitType', 'unitUid', 'feeUid');
              projectUid$.next(value ? String(value) : null);
            },
            class: 'col-span-full',
          },
          {
            key: 'unitType',
            label: 'Unit Type',
            hint: 'The kinds of unit open in the project you chose',
            type: FieldType.select,
            optionsVariables: {
              valueKey: 'unitType',
              fetchParameter: {
                query: APPLICATION_UNIT_TYPES,
                variables: { projectUid: projectUid$ },
              },
              mapFunction: (option: ApplicationUnitTypeOption) => ({
                ...option,
                label: `${unitTypeLabel(option.unitType)} (${option.units})`,
                value: option.unitType,
              }),
            },
            validations: [VALIDATOR_REQUIRED],
            onChange: (value: unknown, form?: FormGroup) => {
              clear(form, 'unitUid', 'feeUid');
              unitType$.next(value ? String(value) : null);
            },
            class: 'col-span-full',
          },
          {
            key: 'unitUid',
            label: 'Unit',
            hint: 'Units of that type in the project, on the market or available',
            type: FieldType.select,
            optionsVariables: {
              valueKey: 'id',
              fetchParameter: {
                query: APPLICATION_UNITS,
                variables: { projectUid: projectUid$, unitType: unitType$ },
              },
              mapFunction: (unit: ApplicationUnit) => ({
                ...unit,
                label: unit.assignedNumber ? `${unit.name} (${unit.assignedNumber})` : unit.name,
                value: unit.id,
              }),
            },
            validations: [VALIDATOR_REQUIRED],
            onChange: (value: unknown, form?: FormGroup) => {
              // A fee chosen for another unit is not this unit's.
              clear(form, 'feeUid');
              unitUid$.next(value ? String(value) : null);
            },
            class: 'col-span-full',
          },
          {
            key: 'feeUid',
            label: 'Fee',
            hint: 'The fees set on the unit you chose',
            type: FieldType.select,
            optionsVariables: {
              valueKey: 'id',
              fetchParameter: { query: APPLICATION_UNIT_FEES, variables: { unitUid: unitUid$ } },
              mapFunction: (fee: ApplicationFee) => ({
                ...fee,
                label: fee.amount != null ? `${fee.name} — TZS ${money(fee.amount)}` : fee.name,
                value: fee.id,
              }),
            },
            validations: [VALIDATOR_REQUIRED],
            showWhen: [{ key: 'workflowDefinitionUid', checker: (id: unknown) => !!chosen(id)?.booksUnit }],
            class: 'col-span-full',
          },
        ];

    const serviceField: FieldConfig = {
      key: 'workflowDefinitionUid',
      label: this.serviceLabel,
      hint: this.feedback
        ? 'Choose what kind of feedback this is'
        : 'The service you are applying for on this unit',
      type: FieldType.select,
      optionsVariables: {
        valueKey: 'id',
        fetchParameter: { query: APPLICATION_SERVICES, variables: { feedback: this.feedback } },
        // A unit has been chosen, so only the services about a unit are offered.
        filterFunction: this.feedback
          ? undefined
          : (option: ApplicationService) => !!option?.needsUnit,
        mapFunction: (option: ApplicationService) => {
          this.services.set(option.id, option);
          return { ...option, label: option.name, value: option.id };
        },
      },
      validations: [VALIDATOR_REQUIRED],
      onChange: (value: unknown, form?: FormGroup) => {
        const service = chosen(value);
        if (!service?.booksUnit) form?.get('feeUid')?.setValue(null);
        if (service?.applicationType !== 'LEASE') {
          clear(form, 'tenantBusinessNameUid', 'intendedUse', 'leaseStart', 'leaseEnd',
            'monthlyRent', 'securityDeposit', 'escalationPercent', 'billingFrequency');
        }
      },
      class: 'col-span-full',
    };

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
      { key: 'monthlyRent', label: 'Monthly Rent (TZS)', type: FieldType.decimal, min: 0.01, validations: [VALIDATOR_REQUIRED], showWhen: leaseVisible },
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
      model: { ...preset, tenantType: 'INDIVIDUAL' },
      closeAction$: application$,
      fields: [
        ...unitFields,
        serviceField,
        ...leaseFields,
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
            feeUid: service?.booksUnit ? value?.feeUid : null,
            leaseDetails: service?.applicationType === 'LEASE' ? {
              unitUid: value?.unitUid,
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
  private async placeOf(unitUid: string): Promise<{ projectUid: string; unitType: string } | null> {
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
      if (unit?.unitType) return { projectUid: project.id, unitType: unit.unitType };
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
