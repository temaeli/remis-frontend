import { FormGroup } from '@angular/forms';
import { gql } from '@apollo/client/core';
import { BehaviorSubject } from 'rxjs';

import { FieldConfig, FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { unitTypeLabel } from '@routes/settings/unit-types';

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
  };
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
        // The size stands out as a bold blue tag after the unit's name.
        mapFunction: (unit: ApplicationUnit) => ({
          ...unit,
          label: unit.assignedNumber ? `${unit.name} (${unit.assignedNumber})` : unit.name,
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
        label: fee.amount != null ? `${fee.name} — TZS ${money(fee.amount)}` : fee.name,
        value: fee.id,
      }),
    },
    validations: [VALIDATOR_REQUIRED],
    class: 'col-span-full',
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
