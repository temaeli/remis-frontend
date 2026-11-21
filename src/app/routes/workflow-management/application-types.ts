import { Option } from '@shared/components/generic-form/field.interface';
import { getDisplayName } from '@shared/components/view-component/view.helpers';

/**
 * `remis_core_schema.application_types` — which kind of application travels a
 * route, and what makes the route reachable at all. Also on `units_fees`: the
 * kind of application a unit's fee is charged on.
 *
 * Kept in a file of its own, importing nothing of the routes, so the fee and
 * unit lookups can use it without pulling in the workflow lookups.
 */
export enum ApplicationType {
  SALES = 'SALES',
  PURCHASES = 'PURCHASES',
  RENT = 'RENT',
  RENT_PURCHASES = 'RENT_PURCHASES',
  REGISTRATION = 'REGISTRATION',
  RENEWAL = 'RENEWAL',
  AMENDMENT = 'AMENDMENT',
  REPLACEMENT = 'REPLACEMENT',
  CANCELLATION = 'CANCELLATION',
  EXTENSION = 'EXTENSION',
  TRANSFER = 'TRANSFER',
  REINSTATEMENT = 'REINSTATEMENT',
  OTHER = 'OTHER',
  BUY = 'BUY',
  SELL = 'SELL',
  HIRE = 'HIRE',
  LEASE = 'LEASE',
  HIRE_PURCHASE = 'HIRE_PURCHASE',
  COMPLAINT = 'COMPLAINT',
  COMPLIMENT = 'COMPLIMENT',
  INQUIRY = 'INQUIRY',
  SUGGESTION = 'SUGGESTION',
  REQUEST = 'REQUEST',
  GENERAL_FEEDBACK = 'GENERAL_FEEDBACK',
  RESERVE_UNIT = 'RESERVE_UNIT',
  LOCK_UNIT = 'LOCK_UNIT',
}

export const APPLICATION_TYPE_OPTIONS: Option[] = Object.values(ApplicationType).map((value) => ({
  value,
  label: getDisplayName(value) as string,
}));

export const applicationTypeLabel = (value?: string | null): string =>
  APPLICATION_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value ?? '';
