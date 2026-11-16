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
import { Application, MY_APPLICATIONS, statusClass } from './portal-application.shared';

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

/** A unit open for applications (its current status is AVAILABLE). */
interface ApplicationUnit {
  id: string;
  name: string;
  assignedNumber?: string;
  area?: number;
}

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
  query applicationUnits {
    applicationUnits {
      id
      name
      assignedNumber
      area
    }
  }
`;

/** A fee set on a unit (`units_fees`): what buying it costs. */
interface ApplicationFee {
  id: string;
  name: string;
  amount?: number;
}

/** The fees set on the chosen unit, cheapest first; none for a unit not open for applications. */
const APPLICATION_UNIT_FEES = gql`
  query applicationUnitFees($unitUid: String) {
    applicationUnitFees(unitUid: $unitUid) {
      id
      name
      amount
    }
  }
`;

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

/** An amount as the applicant reads it: 5,000,000. */
const money = (amount: number): string =>
  Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** Fires after an application is made: closes the modal and reloads the table. */
const application$ = new Subject<Application | undefined>();

/**
 * The external user's applications, in the same table as the staff lists. Apply
 * opens a modal where they pick a service and describe what they want. For a
 * service about a unit (rent, lease, hire, buy, reserve) they also choose an
 * available unit, and for buying one of the fees set on that unit — chosen from
 * a list, not typed; the backend links the unit and reserves or books it.
 *
 * {@link PortalComplaints} is the same page for complaints and other feedback.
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
  protected modalTitle = 'Apply for a Service';
  protected serviceLabel = 'Service';

  protected readonly rows$ = new BehaviorSubject<Application[]>([]);

  /** The services offered in the modal, by id, so the form can tell what each one asks for. */
  private readonly services = new Map<string, ApplicationService>();

  override actionButtons: ActionButton[] = [
    {
      icon: 'add',
      label: 'Apply',
      toolTip: 'Apply for a service',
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
    noContentLabel: 'You have no applications yet. Use Apply to make one.',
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
    setTimeout(() => this.openApplyModal(unitUid));
  }

  protected openApplyModal(unitUid?: string): void {
    const chosen = (id: unknown) => this.services.get(String(id ?? ''));
    // The fee list follows the unit chosen: its query reads this, and re-runs
    // whenever it changes.
    const unitUid$ = new BehaviorSubject<string | null>(unitUid ?? null);
    const unitFields: FieldConfig[] = this.feedback
      ? []
      : [
          {
            key: 'unitUid',
            label: 'Unit',
            hint: 'Only units on the market (published) or available are listed',
            type: FieldType.select,
            optionsVariables: {
              valueKey: 'id',
              fetchParameter: { query: APPLICATION_UNITS },
              mapFunction: (unit: ApplicationUnit) => ({
                ...unit,
                label: unit.assignedNumber ? `${unit.name} (${unit.assignedNumber})` : unit.name,
                value: unit.id,
              }),
            },
            validations: [VALIDATOR_REQUIRED],
            showWhen: [{ key: 'workflowDefinitionUid', checker: (id: unknown) => !!chosen(id)?.needsUnit }],
            onChange: (value: unknown, form?: FormGroup) => {
              // A fee chosen for another unit is not this unit's.
              form?.get('feeUid')?.setValue(null);
              unitUid$.next(value ? String(value) : null);
            },
            class: 'col-span-full',
          },
          {
            key: 'feeUid',
            label: 'Fee',
            hint: 'The fees set on the unit you chose; the unit is booked for the one you pick',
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

    const formParameter: FormParameters = {
      title: this.modalTitle,
      // A unit chosen on the home page comes filled in; the service is still chosen here.
      model: unitUid ? { unitUid } : {},
      closeAction$: application$,
      fields: [
        {
          key: 'workflowDefinitionUid',
          label: this.serviceLabel,
          hint: this.feedback ? 'Choose what kind of feedback this is' : 'Choose what you are applying for',
          type: FieldType.select,
          optionsVariables: {
            valueKey: 'id',
            fetchParameter: { query: APPLICATION_SERVICES, variables: { feedback: this.feedback } },
            mapFunction: (option: ApplicationService) => {
              this.services.set(option.id, option);
              return { ...option, label: option.name, value: option.id };
            },
          },
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        ...unitFields,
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
      }) => {
        const service = chosen(value?.workflowDefinitionUid);
        await this.fs.fetch({
          notify: true,
          mutation: SUBMIT_APPLICATION,
          variables: {
            workflowDefinitionUid: value?.workflowDefinitionUid,
            description: value?.description,
            unitUid: service?.needsUnit ? value?.unitUid : null,
            feeUid: service?.booksUnit ? value?.feeUid : null,
          },
          successFn: (res: any) => application$.next(res?.data),
        });
      },
    };

    this.vs?.openModal(FormComponent, formParameter, '40%');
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
