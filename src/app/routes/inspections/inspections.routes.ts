import { gql } from '@apollo/client/core';

import { TypedRoutes } from '@core';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { defineLookup, lookupRoutes } from '@shared/lookup';

import {
  BOOLEAN_PARAMETER,
  CHECKLIST,
  QUALITATIVE_PARAMETER,
  QUANTITATIVE_PARAMETER,
} from '@routes/settings/project-setting-lookups';
import { RECOMMENDATION, REPORT } from '@routes/settings/settings-lookups';
import { INSPECTION } from '@routes/unit-management/unit-lookups';

const ALL_UNITS = gql`
  query allUnits {
    allUnits {
      id
      name
    }
  }
`;

/**
 * Inspections as this module lists them: every inspection, with Create. A
 * unit's page makes its inspection with the unit already set; here the unit is
 * chosen, optional because an inspection need not be of a unit, and more can
 * be linked afterwards from the inspection's Units panel. The backend reads it
 * on create only.
 */
const MODULE_INSPECTION = defineLookup({
  ...INSPECTION,
  extraFields: [
    {
      key: 'unitUid',
      label: 'Unit',
      hint: 'The unit inspected (optional); set when the inspection is created',
      type: FieldType.select,
      optionsVariables: { labelKey: 'name', valueKey: 'id', fetchParameter: { query: ALL_UNITS } },
      validations: [],
      class: 'col-span-full',
    },
    ...(INSPECTION.extraFields ?? []),
  ],
});

/**
 * The Inspections menu: the inspections. Their reports and recommendations are
 * written by the inspection's own Report step, so the two registers are out of
 * the menu, where typing one in by hand only made duplicates (SRS gap review
 * 16.3). Their pages still open by link.
 */
const INSPECTION_MODULE_LOOKUPS = [
  MODULE_INSPECTION,
  defineLookup({ ...REPORT, hideFromMenu: true }),
  defineLookup({ ...RECOMMENDATION, hideFromMenu: true }),
];

/**
 * The Inspections menu's Settings: what inspections are checked against — the
 * checklists and their questions, set up once and used on many inspections.
 * Each question type is the project parameter table under a question's name,
 * so a question set up here can be put on a checklist and answered on an
 * inspection. The same rows as under Project Settings.
 *
 * Not findings or judgments: each belongs to one inspection and is written on
 * it (Findings panel, Report step), not set up here beforehand.
 */
const INSPECTION_SETTINGS_LOOKUPS = () => [
  CHECKLIST,
  defineLookup({
    ...BOOLEAN_PARAMETER,
    slug: 'yes-no-questions',
    label: 'Yes/No Question',
    pluralLabel: 'Yes/No Questions',
    subtitle: 'Questions answered Yes or No on a checklist',
    icon: 'check_box',
  }),
  defineLookup({
    ...QUALITATIVE_PARAMETER,
    slug: 'text-questions',
    label: 'Text Question',
    pluralLabel: 'Text Questions',
    subtitle: 'Questions answered in words on a checklist',
    icon: 'notes',
  }),
  defineLookup({
    ...QUANTITATIVE_PARAMETER,
    slug: 'number-questions',
    label: 'Number Question',
    pluralLabel: 'Number Questions',
    subtitle: 'Questions answered with a number on a checklist',
    icon: 'pin',
  }),
];

/**
 * The Inspections module, as on NEMC-MP: every inspection, the reports and
 * recommendations they draw on, and a Settings group for what they are checked
 * against.
 *
 * An inspection's page opens on its Steps (Plan, Inspect, Report, Decision);
 * beside them are its Items, Findings and the rest of what it links to, and its
 * History. An inspection made from a unit's page is the same record, found here
 * too.
 */
export const INSPECTIONS_ROUTES: TypedRoutes = [
  { path: '', redirectTo: 'inspections', pathMatch: 'full' },
  ...lookupRoutes(INSPECTION_MODULE_LOOKUPS),
  {
    path: 'settings',
    data: {
      isMenu: true,
      name: 'Settings',
      icon: 'settings',
    },
    children: [
      { path: '', redirectTo: 'checklists', pathMatch: 'full' },
      ...lookupRoutes(INSPECTION_SETTINGS_LOOKUPS()),
    ],
  },
];

export default INSPECTIONS_ROUTES;
