import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Validators } from '@angular/forms';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { FetchService } from '@shared/fetch/fetch.service';
import {
  Gender,
  IdentificationType,
  MyProfileDetails,
  SAVE_MY_PERSONAL_DETAILS,
} from '../profile.graphql';

interface PersonalForm {
  firstName: string;
  secondName: string;
  thirdName: string;
  gender: Gender | null;
  local: boolean;
  identificationType: IdentificationType;
  identificationNumber: string;
}

const maxLength = (label: string) => ({
  name: 'maxlength',
  validator: Validators.maxLength(100),
  message: `${label} must not exceed 100 characters`,
});

/**
 * Personal Details: the three names, gender, local or foreign, and the document
 * the person is identified by (an `any_other_id` row: national ID, ZANID,
 * driving licence or other).
 */
@Component({
  selector: 'app-profile-personal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormComponent],
  template: `
    <!-- The form reads its config once, when created, so new details build a new
         form: the one-item loop is keyed on the config. -->
    @for (fp of [formConfig()]; track fp) {
      <app-form [fp]="fp" />
    }
  `,
})
export class ProfilePersonal {
  private readonly fs = inject(FetchService);

  readonly profile = input<MyProfileDetails | null>(null);
  readonly saved = output<MyProfileDetails>();

  readonly formConfig = computed<FormParameters>(() => {
    const p = this.profile();
    return {
      model: {
        firstName: p?.firstName ?? '',
        secondName: p?.secondName ?? '',
        thirdName: p?.thirdName ?? '',
        gender: p?.gender ?? null,
        local: p?.local !== false,
        identificationType: p?.identificationType ?? 'NIN',
        identificationNumber: p?.identificationNumber ?? '',
      },
      fields: [
        {
          key: 'firstName',
          label: 'First Name',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED, maxLength('First name')],
        },
        {
          key: 'secondName',
          label: 'Middle Name',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED, maxLength('Middle name')],
        },
        {
          key: 'thirdName',
          label: 'Last Name',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED, maxLength('Last name')],
        },
        {
          key: 'gender',
          label: 'Gender',
          type: FieldType.select,
          options: [
            { value: 'MALE', label: 'Male' },
            { value: 'FEMALE', label: 'Female' },
          ],
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'local',
          label: 'Nationality',
          hint: 'A Tanzanian needs a Tanzanian mobile number (255…)',
          type: FieldType.select,
          options: [
            { value: true, label: 'Tanzanian' },
            { value: false, label: 'Foreign' },
          ],
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'identificationType',
          label: 'Identification Type',
          type: FieldType.select,
          options: [
            { value: 'NIN', label: 'National ID (NIN)' },
            { value: 'ZANID', label: 'Zanzibar ID (ZANID)' },
            { value: 'DRIVING_LICENSE', label: 'Driving Licence' },
            { value: 'CUSTOM', label: 'Other (e.g. Passport)' },
          ],
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'identificationNumber',
          label: 'Identification Number',
          hint: 'As written on the document, e.g. your 20-digit NIN',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED, maxLength('Identification number')],
          class: 'md:col-span-2',
        },
        {
          key: 'submit',
          type: FieldType.submit,
          label: 'Save Personal Details',
          class: 'md:col-span-3',
        },
      ],
      fieldsClass: 'grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-1',
      showFooter: false,
      onSubmit: (value: PersonalForm) => this.save(value),
    };
  });

  async save(value: PersonalForm): Promise<void> {
    const result: MyProfileDetails | undefined = await this.fs.fetch({
      mutation: SAVE_MY_PERSONAL_DETAILS,
      variables: {
        input: {
          firstName: value.firstName,
          secondName: value.secondName,
          thirdName: value.thirdName,
          gender: value.gender,
          local: value.local !== false,
          identificationType: value.identificationType,
          identificationNumber: value.identificationNumber,
        },
      },
      notify: true,
    });
    if (result) this.saved.emit(result);
  }
}
