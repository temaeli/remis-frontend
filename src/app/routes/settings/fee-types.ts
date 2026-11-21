import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { EntityLinkField } from '@shared/lookup';
import {
  APPLICATION_TYPE_OPTIONS,
  applicationTypeLabel,
} from '@routes/workflow-management/application-types';

/**
 * The kind of a fee and how a fee is paid on a unit — the database enums
 * `fee_types` (on `fees`) and `payment_types` (on `units_fees`), from the DBA's
 * tables of 2026-11-17. Mirrors `FeeType` and `PaymentType` on the backend, in
 * the order the types declare their labels.
 */

/** "LATE_PAYMENT_FEE" → "Late Payment Fee"; VAT stays VAT. */
const labelOf = (value: string): string =>
  value === 'VAT'
    ? 'VAT'
    : value
        .toLowerCase()
        .split('_')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');

const FEE_TYPES = [
  'APPLICATION_FEE',
  'REGISTRATION_FEE',
  'PROCESSING_FEE',
  'ADMINISTRATION_FEE',
  'SERVICE_FEE',
  'INSPECTION_FEE',
  'ASSESSMENT_FEE',
  'VALUATION_FEE',
  'SURVEY_FEE',
  'CONSULTATION_FEE',
  'LICENCE_FEE',
  'PERMIT_FEE',
  'RENEWAL_FEE',
  'CERTIFICATION_FEE',
  'APPROVAL_FEE',
  'TRANSFER_FEE',
  'DEVELOPMENT_FEE',
  'MAINTENANCE_FEE',
  'MANAGEMENT_FEE',
  'RENTAL_FEE',
  'PARKING_FEE',
  'LATE_PAYMENT_FEE',
  'PENALTY_FEE',
  'CANCELLATION_FEE',
  'TERMINATION_FEE',
  'TRANSACTION_FEE',
  'BANK_CHARGES',
  'LEGAL_FEE',
  'DOCUMENTATION_FEE',
  'ADVERTISING_FEE',
  'UTILITY_FEE',
  'INSURANCE_FEE',
  'OTHER',
  'TAX',
  'VAT',
  'WITHHOLDING_TAX',
  'DISCOUNT',
  'INTEREST',
  'FULL_PAYMENT',
  'PARTIAL_PAYMENT',
  'DOWN_PAYMENT',
  'AFTER_DOWN_PAYMENT',
  'INSTALLMENT_PAYMENT',
  'FINAL_PAYMENT',
  'ADVANCE_PAYMENT',
  'MONTHLY_FEE',
  'QUARTERLY_FEE',
  'SEMI_ANNUAL_FEE',
  'BIENNIAL_FEE',
  'ANNUAL_FEE',
  'ONE_TIME_FEE',
  'RECURRING_FEE',
  'PRODUCT_FEE',
];

const PAYMENT_TYPES = [
  'FULL_PAYMENT',
  'PARTIAL_PAYMENT',
  'DOWN_PAYMENT',
  'INSTALLMENT_PAYMENT',
  'FINAL_PAYMENT',
  'ADVANCE_PAYMENT',
];

export const FEE_TYPE_OPTIONS = FEE_TYPES.map((value) => ({ value, label: labelOf(value) }));

export const PAYMENT_TYPE_OPTIONS = PAYMENT_TYPES.map((value) => ({ value, label: labelOf(value) }));

export const feeTypeLabel = (value?: string | null): string =>
  FEE_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value ?? '';

export const paymentTypeLabel = (value?: string | null): string =>
  PAYMENT_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value ?? '';

/**
 * How the fee is paid on the unit: an argument to `linkUnitFee`, a select and a
 * column. The column merges equal cells on `paymentGroup` (unit, application
 * type and payment type as one key), so it groups within an application type.
 */
export const paymentTypeField = (): EntityLinkField => ({
  arg: 'paymentType',
  rowField: 'paymentType',
  // An enum argument, so the variable cannot be declared as a String.
  gqlType: 'PaymentType',
  field: {
    label: 'Payment Type',
    hint: 'How this fee is paid on the unit',
    type: FieldType.select,
    options: PAYMENT_TYPE_OPTIONS,
    value: 'FINAL_PAYMENT',
    validations: [VALIDATOR_REQUIRED],
    class: 'col-span-full',
  },
  column: {
    field: 'paymentGroup',
    header: 'Payment Type',
    grouped: true,
    valueFn: (row: { paymentType?: string }) => paymentTypeLabel(row?.paymentType),
  },
});

/**
 * Which kind of application the fee is charged on (`units_fees.application_types`,
 * DBA 2026-11-21): an argument to `linkUnitFee`, a select and a column. An
 * applicant is offered only the unit's fees for the type of the service they
 * apply for. The column merges equal cells on `applicationGroup` (unit and
 * type as one key), so it groups within a unit.
 */
export const applicationTypeField = (): EntityLinkField => ({
  arg: 'applicationType',
  rowField: 'applicationType',
  gqlType: 'ApplicationType',
  field: {
    label: 'Application Type',
    hint: 'The kind of application this fee is charged on, e.g. Sales or Rent',
    type: FieldType.select,
    options: APPLICATION_TYPE_OPTIONS,
    validations: [VALIDATOR_REQUIRED],
    class: 'col-span-full',
  },
  column: {
    field: 'applicationGroup',
    header: 'Application Type',
    grouped: true,
    valueFn: (row: { applicationType?: string }) => applicationTypeLabel(row?.applicationType),
  },
});

/** The keys the grouped fee columns merge on, asked for alongside the link. */
export const UNIT_FEE_GROUP_KEYS = `
  applicationGroup
  paymentGroup
`;
