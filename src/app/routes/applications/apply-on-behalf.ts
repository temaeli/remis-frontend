import { FormGroup } from '@angular/forms';
import { gql } from '@apollo/client/core';
import { BehaviorSubject, Subject } from 'rxjs';

import { FetchService } from '@shared/fetch/fetch.service';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { ViewService } from '@shared/services/view.service';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import {
  ApplicationService,
  feeChoiceField,
  feeShownWhen,
  installmentMonthsField,
  serviceChoiceField,
  unitChoice,
  unitChoiceFields,
} from '@routes/portal/applications/apply-fields';
import { HIRE_PURCHASE_TYPES, buysAtUnitPrice } from '@routes/settings/unit-offers';

/**
 * A staff member applying for an external applicant: the application, the
 * unit's booking and its bills are the applicant's, and it shows in their
 * portal. The staff member is the one who acts at the workflow's first step,
 * so must hold a role there as well as the permission below.
 */

/** Who may open the form. The backend checks it again. */
export const APPLY_ON_BEHALF_PERMISSIONS = ['ROLE_SUBMIT_APPLICATION_ON_BEHALF'];

/** An external applicant a staff member may apply for. */
interface ApplicationApplicant {
  uid: string;
  name?: string;
  email?: string;
  mobileNumber?: string;
  /** What the applicant's profile still lacks; an application cannot be made until it is complete. */
  missing?: string[];
}

const APPLICATION_APPLICANTS = gql`
  query applicationApplicants($search: String) {
    applicationApplicants(search: $search) {
      uid
      name
      email
      mobileNumber
      missing
    }
  }
`;

const SUBMIT_ON_BEHALF = gql`
  mutation submitApplication(
    $workflowDefinitionUid: String
    $description: String
    $unitUid: String
    $feeUid: String
    $applicantUid: String
    $installmentMonths: Int
  ) {
    submitApplication(
      workflowDefinitionUid: $workflowDefinitionUid
      description: $description
      unitUid: $unitUid
      feeUid: $feeUid
      applicantUid: $applicantUid
      installmentMonths: $installmentMonths
    ) {
      ${responseGqlFields(`
        id
        assignedNumber
      `)}
    }
  }
`;

const DRAFT_ON_BEHALF = gql`
  mutation createApplicationDraft(
    $workflowDefinitionUid: String
    $description: String
    $unitUid: String
    $feeUid: String
    $applicantUid: String
    $installmentMonths: Int
  ) {
    createApplicationDraft(
      workflowDefinitionUid: $workflowDefinitionUid
      description: $description
      unitUid: $unitUid
      feeUid: $feeUid
      applicantUid: $applicantUid
      installmentMonths: $installmentMonths
    ) {
      ${responseGqlFields(`
        id
        assignedNumber
      `)}
    }
  }
`;

const applicantLabel = (a: ApplicationApplicant): string => {
  const contact = [a.email, a.mobileNumber].filter(Boolean).join(', ');
  const incomplete = a.missing?.length ? ` — profile incomplete: ${a.missing.join(', ')}` : '';
  return `${a.name ?? 'Unnamed'}${contact ? ` (${contact})` : ''}${incomplete}`;
};

/**
 * Opens the form: find the applicant, then the same choices the applicant
 * would make in the portal, then submit now or save a draft for the applicant
 * to submit themselves.
 *
 * @param done called with the new application once it is made
 */
export function openApplyOnBehalf(
  vs: ViewService,
  fs: FetchService,
  done: (application: { id?: string; assignedNumber?: string } | undefined) => void,
): void {
  const services = new Map<string, ApplicationService>();
  const search$ = new BehaviorSubject<string | null>(null);
  const close$ = new Subject<void>();
  const choice = unitChoice();

  const formParameter: FormParameters = {
    title: 'New Application for an Applicant',
    model: { submitNow: 'SUBMIT' },
    closeAction$: close$,
    fields: [
      {
        key: 'applicantSearch',
        label: 'Find the applicant',
        hint: 'At least two letters of their name, email or mobile number',
        type: FieldType.input,
        onChange: (value: unknown, form?: FormGroup) => {
          const text = String(value ?? '').trim();
          form?.get('applicantUid')?.setValue(null);
          search$.next(text.length >= 2 ? text : null);
        },
        class: 'col-span-full',
      },
      {
        key: 'applicantUid',
        label: 'Applicant',
        hint: 'An application can be made only for an applicant whose profile is complete',
        type: FieldType.select,
        optionsVariables: {
          valueKey: 'uid',
          fetchParameter: { query: APPLICATION_APPLICANTS, variables: { search: search$ } },
          mapFunction: (a: ApplicationApplicant) => ({
            ...a,
            label: applicantLabel(a),
            value: a.uid,
          }),
        },
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full',
      },
      ...unitChoiceFields(choice),
      serviceChoiceField(services, false, 'Service', choice),
      // After the service: the fees listed are the unit's for its application type.
      // Only for a service that books the unit; buying a unit offered for sale takes no fee.
      { ...feeChoiceField(choice), showWhen: feeShownWhen((id: unknown) => services.get(String(id ?? '')), choice) },
      // On hire purchase: the months the rest of the price is paid in.
      installmentMonthsField((id: unknown) => services.get(String(id ?? ''))),
      {
        key: 'description',
        label: 'Description',
        hint: 'What the applicant is applying for',
        type: FieldType.textarea,
        rows: 4,
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full',
      },
      {
        key: 'submitNow',
        label: 'Then',
        hint: 'Submitting starts the work on it now; you act at its first step, so you need a role there',
        type: FieldType.select,
        options: [
          { value: 'SUBMIT', label: 'Submit it now' },
          { value: 'DRAFT', label: 'Save it as a draft for the applicant to submit' },
        ],
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full',
      },
    ],
    onSubmit: async (value: {
      applicantUid?: string;
      workflowDefinitionUid?: string;
      description?: string;
      unitUid?: string;
      feeUid?: string;
      installmentMonths?: number;
      submitNow?: string;
    }) => {
      const service = services.get(String(value?.workflowDefinitionUid ?? ''));
      await fs.fetch({
        notify: true,
        mutation: value?.submitNow === 'DRAFT' ? DRAFT_ON_BEHALF : SUBMIT_ON_BEHALF,
        variables: {
          applicantUid: value?.applicantUid,
          workflowDefinitionUid: value?.workflowDefinitionUid,
          description: value?.description,
          unitUid: service?.needsUnit ? value?.unitUid : null,
          feeUid: service?.booksUnit
            && !buysAtUnitPrice(service?.applicationType, choice.units.get(String(value?.unitUid ?? '')))
            ? value?.feeUid : null,
          installmentMonths: HIRE_PURCHASE_TYPES.includes(service?.applicationType ?? '') ? value?.installmentMonths : null,
        },
        successFn: (res: any) => {
          close$.next();
          done(res?.data);
        },
      });
    },
  };

  vs.openModal(FormComponent, formParameter, '40%');
}
