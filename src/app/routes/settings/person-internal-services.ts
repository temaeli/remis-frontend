import { gql } from '@apollo/client/core';

import { BaseComponent } from '@shared/components/base-componet/base-component';
import { MORE_BTN } from '@shared/components/data-grid/data-grid.constants';
import { FieldType, Option } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { ContentParameter } from '@shared/components/view-component/view-interface';
import {
  defineLookup,
  LookupModule,
  lookupDeleteBtn,
  lookupUpsertBtn,
  openLookupForm,
} from '@shared/lookup';

/* ------------------------------------------------------------------ *
 * The internal services a person is attached to, and since when —
 * `bio_data_internal_servce_types` with the enum `internal_servce_types`
 * (DBA, 2026-11-22; "servce" is the DBA's spelling of the database names).
 *
 * Built like the status histories in status-history.ts: a person, a service
 * type and a time. Declared as a lookup for the form, save and delete, with no
 * list or page of its own — shown as a panel on the person.
 * ------------------------------------------------------------------ */

/** `remis_core_schema.internal_servce_types`, in the order the type declares them. */
export const INTERNAL_SERVICE_TYPES = [
  'ADMINISTRATIVE_SERVICE',
  'FINANCIAL_SERVICE',
  'ACCOUNTING_SERVICE',
  'HUMAN_RESOURCE_SERVICE',
  'PROCUREMENT_SERVICE',
  'LEGAL_SERVICE',
  'ICT_SERVICE',
  'TECHNICAL_SERVICE',
  'MAINTENANCE_SERVICE',
  'SECURITY_SERVICE',
  'CLEANING_SERVICE',
  'TRANSPORT_SERVICE',
  'LOGISTICS_SERVICE',
  'CUSTOMER_SUPPORT_SERVICE',
  'CONSULTANCY_SERVICE',
  'MANAGEMENT_SERVICE',
  'RECORDS_MANAGEMENT_SERVICE',
  'COMMUNICATION_SERVICE',
  'FACILITY_MANAGEMENT_SERVICE',
  'INSPECTION_SERVICE',
  'AUDIT_SERVICE',
  'RESEARCH_SERVICE',
  'TRAINING_SERVICE',
  'OPERATIONAL_SERVICE',
  'OTHER_INTERNAL_SERVICE',
  'ECO_LEVY',
  'FEE_AND_CHARGES',
] as const;

/** "ICT_SERVICE" → "ICT Service"; "ECO_LEVY" → "Eco Levy". */
const labelOf = (value: string): string =>
  value
    .split('_')
    .map((word) => (word === 'ICT' ? word : (getDisplayName(word) as string)))
    .join(' ')
    .replace('And Charges', 'and Charges');

export const INTERNAL_SERVICE_TYPE_OPTIONS: Option[] = INTERNAL_SERVICE_TYPES.map((value) => ({
  value,
  label: labelOf(value),
}));

export const internalServiceTypeLabel = (value?: string | null): string =>
  INTERNAL_SERVICE_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value ?? '';

const pad = (n: number) => `${n}`.padStart(2, '0');

/** Now, in the local form the date-time control and the backend both read. */
const nowLocal = (): string => {
  const d = new Date();
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:00`
  );
};

export const BIO_DATA_INTERNAL_SERVICE_TYPE = defineLookup({
  slug: 'bio-data-internal-service-types',
  entity: 'BioDataInternalServiceType',
  entityPlural: 'BioDataInternalServiceTypes',
  permission: 'BIO_DATA_INTERNAL_SERVICE_TYPE',
  label: 'Internal Service',
  pluralLabel: 'Internal Services',
  subtitle: 'The internal services a person is attached to, and since when',
  icon: 'work',
  auditGqlFields: `
  id
  uid: id
`,
  descriptiveGqlFields: `
  internalServiceType
  since
`,
  // The delete prompt names the row by this; there is no name column to use.
  nameKey: 'internalServiceType',
  baseFields: [
    { key: 'id', type: FieldType.input, visible: false },
    // Always the person the panel sits on, so it is carried, not chosen.
    { key: 'bioDataUid', type: FieldType.input, visible: false },
    {
      key: 'internalServiceType',
      label: 'Internal Service',
      type: FieldType.select,
      options: INTERNAL_SERVICE_TYPE_OPTIONS,
      validations: [VALIDATOR_REQUIRED],
      class: 'col-span-full',
    },
    {
      // Filled with now when the form opens; cleared, the backend records now.
      key: 'since',
      label: 'Since',
      hint: 'Defaults to now',
      type: FieldType.dateTime,
    },
  ],
});

const INTERNAL_SERVICES_BY_PERSON = gql`
  query bioDataInternalServiceTypesByBioData($bioDataUid: String) {
    bioDataInternalServiceTypesByBioData(bioDataUid: $bioDataUid) {
      id
      uid: id
      internalServiceType
      since
    }
  }
`;

/** The Internal Services panel on a person: newest first, as the backend returns them. */
export const personInternalServicesPanel = (comp: BaseComponent, bioDataUid?: string): ContentParameter => {
  // The by-person read does not repeat the person on each row, so an edit is
  // told which one it is under here.
  const lookup: LookupModule = {
    ...BIO_DATA_INTERNAL_SERVICE_TYPE,
    toModel: () => ({ bioDataUid }),
  };

  return {
    type: 'table',
    name: lookup.pluralLabel,
    label: lookup.pluralLabel,
    icon: lookup.icon,
    permissions: lookup.viewPermissions,
    keyColumns: [
      'index',
      {
        field: 'internalServiceType',
        header: 'Internal Service',
        valueFn: (row) => internalServiceTypeLabel(row?.internalServiceType),
      },
      { field: 'since', header: 'Since', type: 'dateTime' },
      'actions',
    ],
    headerButtons: [
      {
        icon: 'add',
        label: 'Add Internal Service',
        class: 'btn-add-primary',
        click: () => openLookupForm(comp, lookup, { bioDataUid, since: nowLocal() }),
        permissions: [`ROLE_CREATE_${lookup.permission}`],
      },
    ],
    actionButtons: [
      { ...MORE_BTN, buttons: [lookupUpsertBtn(comp, lookup), lookupDeleteBtn(comp, lookup)] },
    ],
    reloadActions$: [lookup.changed$],
    fetchParameter: { query: INTERNAL_SERVICES_BY_PERSON, variables: { bioDataUid } },
  };
};
