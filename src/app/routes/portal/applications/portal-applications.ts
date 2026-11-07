import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { gql } from '@apollo/client/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { DataGridComponent } from '@shared/components/data-grid/data-grid.component';
import { GridKeyColumn, GridParameter } from '@shared/components/data-grid/data-grid.interfaces';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { DetailsComponent } from '@shared/components/details/details.component';
import { DetailsParameter } from '@shared/components/details/details.interface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { responseGqlFields } from '@shared/fetch/graphql.constants';

/** A service open for applications: an approved workflow. */
interface ApplicationService {
  id: string;
  name: string;
  description?: string;
}

/** One of the user's applications: a case on a workflow. */
interface Application {
  id: string;
  assignedNumber: string;
  description?: string;
  createdAt?: string;
  /** From the latest action on the case; SUBMITTED until someone acts on it. */
  status?: string;
  workflowDefinition?: { id: string; name?: string; description?: string; applicationType?: string };
}

const APPLICATION_SERVICES = gql`
  query applicationServices {
    applicationServices {
      id
      name
      description
    }
  }
`;

const MY_APPLICATIONS = gql`
  query myApplications {
    myApplications {
      id
      assignedNumber
      description
      createdAt
      status
      workflowDefinition {
        id
        name
        description
        applicationType
      }
    }
  }
`;

const SUBMIT_APPLICATION = gql`
  mutation submitApplication($workflowDefinitionUid: String) {
    submitApplication(workflowDefinitionUid: $workflowDefinitionUid) {
      ${responseGqlFields(`
        id
        assignedNumber
      `)}
    }
  }
`;

/** Fires after an application is made: closes the modal and reloads the table. */
const application$ = new Subject<Application | undefined>();

const DONE = ['APPROVED', 'COMPLETED', 'CERTIFICATE_ISSUED'];
const REFUSED = ['REJECTED', 'CANCELLED', 'FAILED', 'EXPIRED'];
const WAITING_ON_APPLICANT = ['RETURNED', 'NEEDS_CORRECTION', 'WAITING_FOR_PAYMENT'];

/** Green when done, red when refused, amber while waiting on the applicant, blue otherwise. */
const statusClass = (status?: string): string =>
  DONE.includes(status ?? '')
    ? 'text-success'
    : REFUSED.includes(status ?? '')
      ? 'text-danger'
      : WAITING_ON_APPLICANT.includes(status ?? '')
        ? 'text-amber-600'
        : 'text-blue-600';

/**
 * The external user's applications, in the same table as the staff lists. Apply
 * opens a modal where they pick a service; the backend opens the case and gives
 * it an application number, e.g. RNT-2026-000123.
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

  private readonly rows$ = new BehaviorSubject<Application[]>([]);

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
        click: (row: Application) => this.openDetails(row),
      },
    ],
    gridData: this.rows$,
    noContentLabel: 'You have no applications yet. Use Apply to make one.',
  };

  ngOnInit(): void {
    this.loadApplications();
    this.subs.add(application$.subscribe(() => this.loadApplications()));
  }

  /** One application's details in a modal. */
  private openDetails(application: Application): void {
    const when = application?.createdAt;
    const details: DetailsParameter = {
      title: `Application ${application?.assignedNumber ?? ''}`,
      showHeader: true,
      showFirstGroupHeader: false,
      entity: {
        applicationNumber: application?.assignedNumber,
        service: application?.workflowDefinition?.name,
        applicationType: getDisplayName(application?.workflowDefinition?.applicationType ?? ''),
        status: getDisplayName(application?.status ?? ''),
        appliedOn: when ? new Date(when).toLocaleString() : undefined,
        description: application?.description,
        aboutTheService: application?.workflowDefinition?.description,
      },
    };

    this.vs?.openModal(DetailsComponent, details, '96%', 'auto', { maxWidth: '720px' });
  }

  private openApplyModal(): void {
    const formParameter: FormParameters = {
      title: 'Apply for a Service',
      model: {},
      closeAction$: application$,
      fields: [
        {
          key: 'workflowDefinitionUid',
          label: 'Service',
          hint: 'Choose what you are applying for',
          type: FieldType.select,
          optionsVariables: {
            valueKey: 'id',
            fetchParameter: { query: APPLICATION_SERVICES },
            mapFunction: (option: ApplicationService) => ({
              ...option,
              label: option.name,
              value: option.id,
            }),
          },
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
      ],
      onSubmit: async (value: { workflowDefinitionUid?: string }) => {
        await this.fs.fetch({
          notify: true,
          mutation: SUBMIT_APPLICATION,
          variables: { workflowDefinitionUid: value?.workflowDefinitionUid },
          successFn: (res: any) => application$.next(res?.data),
        });
      },
    };

    this.vs?.openModal(FormComponent, formParameter, '40%');
  }

  private async loadApplications(): Promise<void> {
    const list = await this.fs.fetch({ query: MY_APPLICATIONS, list: true, fetchPolicy: 'network-only' });
    this.rows$.next(Array.isArray(list) ? list : []);
  }
}
