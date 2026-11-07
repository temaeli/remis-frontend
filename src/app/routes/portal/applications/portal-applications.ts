import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { gql } from '@apollo/client/core';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { getDisplayName } from '@shared/components/view-component/view.helpers';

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
  createdAt?: string;
  /** From the latest action on the case; SUBMITTED until someone acts on it. */
  status?: string;
  workflowDefinition?: { id: string; name?: string; applicationType?: string };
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
      createdAt
      status
      workflowDefinition {
        id
        name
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

/**
 * The external user's applications. They pick a service and apply; the backend
 * opens the case and answers with its application number, e.g. RENT-2026-000123.
 */
@Component({
  selector: 'app-portal-applications',
  imports: [PageHeaderComponent, FormsModule, MatButtonModule, MatFormFieldModule, MatSelectModule, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-4">
      <page-header [title]="title" [subtitle]="subtitle" />

      <section class="w-full rounded-lg bg-white p-6 flex flex-col gap-4" aria-labelledby="apply-heading">
        <h2 id="apply-heading" class="text-base font-semibold">Apply for a Service</h2>

        @if (services().length) {
          <div class="flex flex-wrap items-start gap-4">
            <mat-form-field appearance="outline" class="w-full max-w-md">
              <mat-label>Service</mat-label>
              <mat-select
                [ngModel]="selectedService()"
                (ngModelChange)="selectedService.set($event)"
                [disabled]="submitting()"
              >
                @for (service of services(); track service.id) {
                  <mat-option [value]="service.id">{{ service.name }}</mat-option>
                }
              </mat-select>
              <mat-hint>Choose what you are applying for</mat-hint>
            </mat-form-field>

            <button
              mat-flat-button
              color="primary"
              type="button"
              class="mt-2"
              [disabled]="!selectedService() || submitting()"
              (click)="apply()"
            >
              {{ submitting() ? 'Applying…' : 'Apply' }}
            </button>
          </div>
        } @else {
          <p class="text-sm text-gray-600">No services are open for applications right now.</p>
        }

        @if (lastNumber(); as number) {
          <p class="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-900" role="status">
            Your application has been received. Your application number is
            <strong>{{ number }}</strong>. Keep it for your records.
          </p>
        }
      </section>

      <section class="w-full rounded-lg bg-white p-6 flex flex-col gap-3" aria-labelledby="mine-heading">
        <h2 id="mine-heading" class="text-base font-semibold">My Applications</h2>

        @if (applications().length) {
          <table class="w-full text-left text-sm">
            <thead>
              <tr class="border-b">
                <th scope="col" class="py-2 pr-4">Application Number</th>
                <th scope="col" class="py-2 pr-4">Service</th>
                <th scope="col" class="py-2 pr-4">Application Type</th>
                <th scope="col" class="py-2 pr-4">Applied On</th>
                <th scope="col" class="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              @for (application of applications(); track application.id) {
                <tr class="border-b last:border-0">
                  <td class="py-2 pr-4 font-medium">{{ application.assignedNumber }}</td>
                  <td class="py-2 pr-4">{{ application.workflowDefinition?.name }}</td>
                  <td class="py-2 pr-4">{{ label(application.workflowDefinition?.applicationType) }}</td>
                  <td class="py-2 pr-4">{{ application.createdAt | date: 'mediumDate' }}</td>
                  <td class="py-2">
                    <span class="rounded-full px-2 py-0.5 text-xs font-medium" [class]="statusClass(application.status)">
                      {{ label(application.status) }}
                    </span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        } @else {
          <p class="text-sm text-gray-600">
            You have no applications yet. Applications you make will be listed here.
          </p>
        }
      </section>
    </div>
  `,
})
export class PortalApplications extends BaseComponent implements OnInit {
  override title = 'Applications';
  override subtitle = 'What you have applied for, and where each stands';

  readonly services = signal<ApplicationService[]>([]);
  readonly applications = signal<Application[]>([]);
  readonly selectedService = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly lastNumber = signal<string | null>(null);

  /** RENT_PURCHASES → "Rent Purchases". */
  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  /** Green when done, red when refused, amber while waiting on the applicant, blue otherwise. */
  statusClass(status?: string): string {
    switch (status) {
      case 'APPROVED':
      case 'COMPLETED':
      case 'CERTIFICATE_ISSUED':
        return 'bg-green-100 text-green-800';
      case 'REJECTED':
      case 'CANCELLED':
      case 'FAILED':
      case 'EXPIRED':
        return 'bg-red-100 text-red-800';
      case 'RETURNED':
      case 'NEEDS_CORRECTION':
      case 'WAITING_FOR_PAYMENT':
        return 'bg-amber-100 text-amber-800';
      default:
        return 'bg-blue-100 text-blue-800';
    }
  }

  ngOnInit(): void {
    this.loadServices();
    this.loadApplications();
  }

  async apply(): Promise<void> {
    const workflowDefinitionUid = this.selectedService();
    if (!workflowDefinitionUid) return;

    this.submitting.set(true);
    this.lastNumber.set(null);
    try {
      await this.fs.fetch({
        notify: true,
        mutation: SUBMIT_APPLICATION,
        variables: { workflowDefinitionUid },
        successFn: (res: any) => {
          this.lastNumber.set(res?.data?.assignedNumber ?? null);
          this.selectedService.set(null);
          this.loadApplications();
        },
      });
    } finally {
      this.submitting.set(false);
    }
  }

  private async loadServices(): Promise<void> {
    const list = await this.fs.fetch({ query: APPLICATION_SERVICES, list: true, fetchPolicy: 'network-only' });
    this.services.set(Array.isArray(list) ? list : []);
  }

  private async loadApplications(): Promise<void> {
    const list = await this.fs.fetch({ query: MY_APPLICATIONS, list: true, fetchPolicy: 'network-only' });
    this.applications.set(Array.isArray(list) ? list : []);
  }
}
