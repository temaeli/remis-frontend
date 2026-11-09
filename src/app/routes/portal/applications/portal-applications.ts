import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { gql } from '@apollo/client/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { DataGridComponent } from '@shared/components/data-grid/data-grid.component';
import { GridKeyColumn, GridParameter } from '@shared/components/data-grid/data-grid.interfaces';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { getDisplayName, navigateRelativeTo } from '@shared/components/view-component/view.helpers';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { Application, MY_APPLICATIONS, statusClass } from './portal-application.shared';

/** A service open for applications: an approved workflow. */
interface ApplicationService {
  id: string;
  name: string;
  description?: string;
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

const SUBMIT_APPLICATION = gql`
  mutation submitApplication($workflowDefinitionUid: String, $description: String) {
    submitApplication(workflowDefinitionUid: $workflowDefinitionUid, description: $description) {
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
 * opens a modal where they pick a service and describe what they want; the
 * backend opens the case and gives it its number (application type + timestamp).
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
        click: (row: Application) => navigateRelativeTo(this, 'applications', row?.id),
      },
    ],
    gridData: this.rows$,
    noContentLabel: 'You have no applications yet. Use Apply to make one.',
  };

  ngOnInit(): void {
    this.loadApplications();
    this.subs.add(application$.subscribe(() => this.loadApplications()));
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
        {
          key: 'description',
          label: 'Description',
          hint: 'Describe what you are asking for, e.g. your complaint, inquiry or the unit you want',
          type: FieldType.textarea,
          rows: 4,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
      ],
      onSubmit: async (value: { workflowDefinitionUid?: string; description?: string }) => {
        await this.fs.fetch({
          notify: true,
          mutation: SUBMIT_APPLICATION,
          variables: {
            workflowDefinitionUid: value?.workflowDefinitionUid,
            description: value?.description,
          },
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
