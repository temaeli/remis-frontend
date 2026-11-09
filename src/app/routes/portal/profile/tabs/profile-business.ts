import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, firstValueFrom } from 'rxjs';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { VALIDATOR_EMAIL, VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { FetchService } from '@shared/fetch/fetch.service';
import { NotificationService } from '@shared/services/notification.service';
import { ViewService } from '@shared/services/view.service';
import {
  MY_BUSINESS_NAMES,
  MyBusinessName,
  REMOVE_MY_BUSINESS_NAME,
  SAVE_MY_BUSINESS_NAME,
} from '../profile.graphql';

/** What a person can be to an organisation they register from the portal. */
const PARTY_OPTIONS = ['HEAD_OF_ENTITY', 'REPRESENTATIVE', 'EMPLOYEE', 'ACCOUNTING_OFFICER'].map(
  (value) => ({ value, label: getDisplayName(value) as string }),
);

const KIND_OPTIONS = [
  'COMPANY',
  'FOREIGN_COMPANY',
  'BUSINESS',
  'SOLE_PROPRIETORSHIP',
  'PARTNERSHIP',
  'NON_GOVERNMENTAL_ORGANIZATION',
  'COOPERATIVE',
  'INSTITUTION',
  'OTHER',
].map((value) => ({ value, label: getDisplayName(value) as string }));

/**
 * Business / Entity: the organisations the person acts for
 * (`bio_data_business_names` → `business_names`). Optional — not everyone acts
 * for one. Removing takes the person off the organisation; the organisation
 * stays on the register.
 */
@Component({
  selector: 'app-profile-business',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="m-0 text-sm text-gray-600">
          If you apply on behalf of a company or another organisation, add it here.
        </p>
        <button mat-flat-button color="primary" type="button" (click)="openForm()">
          <mat-icon>add</mat-icon> Add Organisation
        </button>
      </div>

      @if (loading()) {
        <p class="m-0 text-sm text-gray-500">Loading your organisations…</p>
      } @else if (!rows().length) {
        <p class="m-0 rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">
          You have not added any organisations.
        </p>
      } @else {
        <ul class="m-0 p-0 list-none divide-y divide-gray-100 rounded-lg border border-gray-200">
          @for (row of rows(); track row.uid) {
            <li class="flex flex-wrap items-center gap-3 px-4 py-3">
              <mat-icon class="text-primary">business</mat-icon>
              <div class="flex-1 min-w-0">
                <div class="text-sm font-medium text-gray-900 truncate">
                  {{ row.name }}
                  @if (row.assignedNumber) {
                    <span class="text-xs text-gray-500">· {{ row.assignedNumber }}</span>
                  }
                </div>
                <div class="text-xs text-gray-500">
                  {{ label(row.party) }} · {{ label(row.bioDataType) }} · {{ row.email }} · {{ row.mobileNumber }}
                  @if (!row.verified) {
                    · <span class="text-amber-600">not yet verified</span>
                  }
                </div>
              </div>
              <button mat-icon-button type="button" matTooltip="Edit" (click)="openForm(row)">
                <mat-icon>edit</mat-icon>
              </button>
              <button mat-icon-button type="button" matTooltip="Remove" class="text-danger" (click)="remove(row)">
                <mat-icon>delete</mat-icon>
              </button>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class ProfileBusiness implements OnInit {
  private readonly fs = inject(FetchService);
  private readonly vs = inject(ViewService);
  private readonly notify = inject(NotificationService);

  readonly rows = signal<MyBusinessName[]>([]);
  readonly loading = signal(true);

  private readonly saved$ = new Subject<unknown>();

  ngOnInit(): void {
    void this.load();
  }

  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  openForm(row?: MyBusinessName): void {
    const fp: FormParameters = {
      title: row ? 'Edit Organisation' : 'Add an Organisation',
      model: {
        name: row?.name ?? '',
        assignedNumber: row?.assignedNumber ?? '',
        description: row?.description ?? '',
        email: row?.email ?? '',
        mobileNumber: row?.mobileNumber ?? '',
        local: row?.local !== false,
        bioDataType: row?.bioDataType ?? 'COMPANY',
        party: row?.party ?? 'REPRESENTATIVE',
      },
      closeAction$: this.saved$,
      fields: [
        {
          key: 'name',
          label: 'Name',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'assignedNumber',
          label: 'Registration Number',
          hint: 'e.g. the BRELA number. Leave blank if it has none',
          type: FieldType.input,
        },
        {
          key: 'bioDataType',
          label: 'Kind of Organisation',
          type: FieldType.select,
          options: KIND_OPTIONS,
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'email',
          label: 'Email',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED, VALIDATOR_EMAIL],
        },
        {
          key: 'mobileNumber',
          label: 'Mobile Number',
          hint: 'With the country code, e.g. 255754000000',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'local',
          label: 'Registered In',
          type: FieldType.select,
          options: [
            { value: true, label: 'Tanzania' },
            { value: false, label: 'Another country' },
          ],
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'party',
          label: 'Your Role',
          type: FieldType.select,
          options: PARTY_OPTIONS,
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'description',
          label: 'What It Does',
          type: FieldType.textarea,
          rows: 2,
          class: 'col-span-full',
        },
      ],
      fieldsClass: 'grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1',
      onSubmit: async (value: Record<string, unknown>) => {
        const saved = await this.fs.fetch({
          mutation: SAVE_MY_BUSINESS_NAME,
          variables: { input: { ...value, businessNameUid: row?.businessNameUid ?? null } },
          notify: true,
        });
        if (saved) {
          this.saved$.next(saved);
          await this.load();
        }
      },
    };
    this.vs.openModal(FormComponent, fp, '50%');
  }

  async remove(row: MyBusinessName): Promise<void> {
    const confirmed = await firstValueFrom(
      this.notify
        .confirm({
          title: 'Remove Organisation',
          message: `Stop acting for ${row.name}? The organisation itself stays registered.`,
          confirmText: 'REMOVE',
          confirmButtonColor: 'red',
        })
        .afterClosed(),
    );
    if (!confirmed) return;
    const removed = await this.fs.fetch({
      mutation: REMOVE_MY_BUSINESS_NAME,
      variables: { uid: row.uid },
      notify: true,
    });
    if (removed) await this.load();
  }

  private async load(): Promise<void> {
    try {
      const list = await this.fs.fetch({ query: MY_BUSINESS_NAMES, list: true, fetchPolicy: 'network-only' });
      this.rows.set(Array.isArray(list) ? list : []);
    } finally {
      this.loading.set(false);
    }
  }
}
