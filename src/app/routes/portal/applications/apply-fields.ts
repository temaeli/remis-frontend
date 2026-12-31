import { FormGroup } from '@angular/forms';
import { gql } from '@apollo/client/core';
import { BehaviorSubject } from 'rxjs';

import { FieldConfig, FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { unitTypeLabel } from '@routes/settings/unit-types';
import { BUYING_TYPES, HIRE_PURCHASE_TYPES, unitOfferSummary } from '@routes/settings/unit-offers';
import { ShowWhen } from '@shared/components/generic-form/form.interface';

import { APPLICATION_UNIT_FEES, ApplicationFee, money, unitSizeTag } from './portal-application.shared';

/**
 * The fields of an application form, shared by the applicant's portal and the
 * staff member applying on an applicant's behalf, so both offer exactly the same
 * projects, unit types, units, fees and services.
 */

/** A service open for applications: an approved workflow. */
export interface ApplicationService {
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

/** A unit open for applications: its latest status is PUBLISHED. */
export interface ApplicationUnit {
  id: string;
  name: string;
  assignedNumber?: string;
  area?: number;
  unitType?: string;
  /**
   * The unit's market setting (V100): FOR_SALE, NORMAL_LEASE or
   * HIRE_PURCHASE_LEASE, with its amounts; null while not set. A lease of a
   * NORMAL_LEASE unit must use its monthly lease amount, and a unit for sale or on
   * a hire purchase lease cannot be leased (see unit-offers.ts).
   */
  offerType?: string | null;
  saleAmount?: number | null;
  securityDepositAmount?: number | null;
  monthlyLeaseAmount?: number | null;
}

/** A project with units open for applications: the first thing an applicant chooses. */
export interface ApplicationProject {
  id: string;
  name: string;
  assignedNumber?: string;
  units: number;
}

/** A unit type with units open for applications in the chosen project. */
export interface ApplicationUnitTypeOption {
  unitType: string;
  units: number;
}

export const APPLICATION_PROJECTS = gql`
  query applicationProjects {
    applicationProjects {
      id
      name
      assignedNumber
      units
    }
  }
`;

export const APPLICATION_UNIT_TYPES = gql`
  query applicationUnitTypes($projectUid: String) {
    applicationUnitTypes(projectUid: $projectUid) {
      unitType
      units
    }
  }
`;

export const APPLICATION_SERVICES = gql`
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

export const APPLICATION_UNITS = gql`
  query applicationUnits($projectUid: String, $unitType: UnitType) {
    applicationUnits(projectUid: $projectUid, unitType: $unitType) {
      id
      name
      assignedNumber
      area
      unitType
      offerType
      saleAmount
      securityDepositAmount
      monthlyLeaseAmount
    }
  }
`;

/** The choices each list follows: changing one re-runs the lists below it. */
export interface UnitChoice {
  projectUid$: BehaviorSubject<string | null>;
  unitType$: BehaviorSubject<string | null>;
  unitUid$: BehaviorSubject<string | null>;
  /** The application type of the service chosen: the fee list shows only its fees. */
  applicationType$: BehaviorSubject<string | null>;
  /** Every unit the Unit list has offered, by id, with its market setting: the fee's visibility reads it. */
  units: Map<string, ApplicationUnit>;
}

/** A fresh chain, optionally opened on a project, type and unit already known. */
export function unitChoice(preset?: {
  projectUid?: string;
  unitType?: string;
  unitUid?: string;
}): UnitChoice {
  return {
    projectUid$: new BehaviorSubject<string | null>(preset?.projectUid ?? null),
    unitType$: new BehaviorSubject<string | null>(preset?.unitType ?? null),
    unitUid$: new BehaviorSubject<string | null>(preset?.unitUid ?? null),
    applicationType$: new BehaviorSubject<string | null>(null),
    units: new Map<string, ApplicationUnit>(),
  };
}

/**
 * When the fee is asked for: the service books the unit, unless it buys a unit
 * offered for sale, which is bought at its own sales amount and security deposit
 * with no fee (V101).
 *
 * The form folds the conditions in order, so this reads (books the unit AND the
 * unit is not for sale) OR (books the unit AND does not buy it). Each condition
 * reads only its own key's value, so it does not depend on which change the form
 * hears first.
 */
export function feeShownWhen(
  service: (id: unknown) => ApplicationService | undefined,
  choice: UnitChoice,
): ShowWhen[] {
  return [
    { key: 'workflowDefinitionUid', checker: (id: unknown) => !!service(id)?.booksUnit },
    {
      key: 'unitUid',
      combination: 'and',
      checker: (uid: unknown) => choice.units.get(String(uid ?? ''))?.offerType !== 'FOR_SALE',
    },
    {
      key: 'workflowDefinitionUid',
      combination: 'or',
      checker: (id: unknown) =>
        !!service(id)?.booksUnit && !BUYING_TYPES.includes(service(id)?.applicationType ?? ''),
    },
  ];
}

const clear = (form: FormGroup | undefined, ...keys: string[]) =>
  keys.forEach((key) => form?.get(key)?.setValue(null));

/**
 * Project, then unit type, then unit: each list follows the choice above it,
 * and changing a choice clears those below, the fee included. The fee is
 * {@link feeChoiceField}, placed after the service.
 */
export function unitChoiceFields(choice: UnitChoice): FieldConfig[] {
  return [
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
        choice.projectUid$.next(value ? String(value) : null);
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
          variables: { projectUid: choice.projectUid$ },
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
        choice.unitType$.next(value ? String(value) : null);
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
          variables: { projectUid: choice.projectUid$, unitType: choice.unitType$ },
        },
        // The size stands out as a bold blue tag after the unit's name; its
        // market setting and price follow the name.
        mapFunction: (unit: ApplicationUnit) => (choice.units.set(unit.id, unit), {
          ...unit,
          label: [
            unit.assignedNumber ? `${unit.name} (${unit.assignedNumber})` : unit.name,
            unitOfferSummary(unit),
          ]
            .filter(Boolean)
            .join(' — '),
          tag: unitSizeTag(unit),
          value: unit.id,
        }),
      },
      validations: [VALIDATOR_REQUIRED],
      onChange: (value: unknown, form?: FormGroup) => {
        // A fee chosen for another unit is not this unit's.
        clear(form, 'feeUid');
        choice.unitUid$.next(value ? String(value) : null);
      },
      class: 'col-span-full',
    },
  ];
}

/**
 * One of the unit's fees for the service chosen: it follows both the unit and
 * the service's application type, and lists nothing until both are chosen.
 * Placed after the service, since the fees depend on it.
 */
export function feeChoiceField(choice: UnitChoice): FieldConfig {
  return {
    key: 'feeUid',
    label: 'Fee',
    hint: 'The fees set on the unit you chose, for the service you chose',
    type: FieldType.select,
    optionsVariables: {
      valueKey: 'id',
      fetchParameter: {
        query: APPLICATION_UNIT_FEES,
        variables: { unitUid: choice.unitUid$, applicationType: choice.applicationType$ },
      },
      mapFunction: (fee: ApplicationFee) => ({
        ...fee,
        label: feeLabel(fee, HIRE_PURCHASE_TYPES.includes(choice.applicationType$.value ?? '')),
        value: fee.id,
      }),
    },
    validations: [VALIDATOR_REQUIRED],
    class: 'col-span-full',
  };
}

/** "Cash price — TZS 70,000,000", and on hire purchase "· 10% down", the fee's minimum payment (V107). */
export function feeLabel(fee: ApplicationFee, hirePurchase: boolean): string {
  const price = fee.amount != null ? `${fee.name} — TZS ${money(fee.amount)}` : fee.name;
  return hirePurchase && fee.downPaymentPercent != null ? `${price} · ${+fee.downPaymentPercent}% down` : price;
}

/** The field's settings for the months of a hire purchase, shown however the form decides when to show it. */
export const INSTALLMENT_MONTHS_FIELD: FieldConfig = {
  key: 'installmentMonths',
  label: 'Monthly Installments',
  hint: 'How many months to pay the rest of the price in, after the down payment (1 to 360)',
  type: FieldType.number,
  min: 1,
  max: 360,
  validations: [VALIDATOR_REQUIRED],
  class: 'col-span-full',
};

/**
 * On hire purchase (V107): how many monthly installments the rest of the price
 * is paid in. Shown only when the service chosen is a hire purchase.
 */
export function installmentMonthsField(service: (id: unknown) => ApplicationService | undefined): FieldConfig {
  return {
    ...INSTALLMENT_MONTHS_FIELD,
    showWhen: [
      { key: 'workflowDefinitionUid', checker: (id: unknown) => HIRE_PURCHASE_TYPES.includes(service(id)?.applicationType ?? '') },
    ],
  };
}

/**
 * The service applied for. {@code services} collects each offered service by
 * id, so the submit can tell whether the one chosen is about a unit. With
 * {@code choice}, choosing a service sends its application type on, so the fee
 * list shows only that type's fees, and clears a fee chosen for another type.
 */
export function serviceChoiceField(
  services: Map<string, ApplicationService>,
  feedback: boolean,
  label: string,
  choice?: UnitChoice,
): FieldConfig {
  return {
    ...(choice
      ? {
          onChange: (value: unknown, form?: FormGroup) => {
            clear(form, 'feeUid');
            choice.applicationType$.next(services.get(String(value ?? ''))?.applicationType ?? null);
          },
        }
      : {}),
    key: 'workflowDefinitionUid',
    label,
    hint: feedback ? 'Choose what kind of feedback this is' : 'The service you are applying for on this unit',
    type: FieldType.select,
    optionsVariables: {
      valueKey: 'id',
      fetchParameter: { query: APPLICATION_SERVICES, variables: { feedback } },
      // A unit has been chosen, so only the services about a unit are offered.
      filterFunction: feedback ? undefined : (option: ApplicationService) => !!option?.needsUnit,
      mapFunction: (option: ApplicationService) => {
        services.set(option.id, option);
        return { ...option, label: option.name, value: option.id };
      },
    },
    validations: [VALIDATOR_REQUIRED],
    class: 'col-span-full',
  };
}
