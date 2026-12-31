import { TypedRoutes } from '@core';
import { defineLookup, lookupRoutes } from '@shared/lookup';
import {
  COMMISSION,
  NOTICE_DAY,
  PENALTY,
  RENT,
  RENT_BILLING_CYCLE,
  RESERVATION_MINUTE,
  SECURITY_DEPOSIT,
  SOLUTION,
  UNIT,
  UNIT_SHARE,
} from '@routes/settings/unit-setting-lookups';
import {
  BOOLEAN_PARAMETER,
  BOOLEAN_PARAMETER_VALUE,
  CHECKLIST,
  GRADE,
  QUALITATIVE_PARAMETER,
  QUALITATIVE_PARAMETER_VALUE,
  QUANTITATIVE_PARAMETER,
  QUANTITATIVE_PARAMETER_VALUE,
  SERVICE_OFFERING,
} from '@routes/settings/project-setting-lookups';
import { unitTypeLabel } from '@routes/settings/unit-types';
import { unitOfferLabel, unitOfferPrice } from '@routes/settings/unit-offers';

import { UNIT_LOOKUPS } from './unit-lookups';

/**
 * Each record's own page — a booking, a lease, an inspection — with no list or
 * menu entry of its own.
 *
 * Records are made from a unit's page only, so each one belongs to a unit; a
 * list of them across units, with its own Create, made records that belonged
 * to none. What remains is the page a record opens on, which the unit's
 * History tab and panels lead to at units/<id>/<slug>/<id>.
 */
const recordDetailRoutes = () => lookupRoutes(UNIT_LOOKUPS).filter((route) => !!route.matcher);

/** The statuses a unit status record takes, as Unit Status Records labels them. */
const UNIT_STATUS_LABELS: Record<string, string> = {
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  SOLD: 'Sold',
  OCCUPIED: 'Occupied',
  UNDER_MAINTENANCE: 'Under Maintenance',
};

const unitStatusLabel = (status?: string | null): string =>
  !status
    ? 'No status yet'
    : (UNIT_STATUS_LABELS[status] ??
      status
        .split('_')
        .map((word) => word[0] + word.slice(1).toLowerCase())
        .join(' '));

/**
 * Every unit, in every building, and the page each one opens on.
 *
 * The same UNIT, with the building and the newest status as two more columns,
 * registered under the same slug so a unit's page is the one it always was.
 * Both columns are worked out per row and are not unit columns, so they are
 * named apart from the row's keys and the grid offers no sort on them.
 *
 * Create opens the unit form with every floor to choose from, so each floor is
 * named with its building: two buildings may each have a "Ground Floor". From
 * a project's Units tab the floor is fixed instead.
 */
const UNIT_REGISTER = defineLookup({
  ...UNIT,
  subtitle: 'Every unit, in every building',
  extraGqlFields: `${UNIT.extraGqlFields ?? ''}
  floor {
    asset { id name }
  }
  currentStatus { id status createdAt }
`,
  extraColumns: [
    { field: 'unitType', header: 'Type', valueFn: (row) => unitTypeLabel(row?.unitType) },
    { field: 'building', header: 'Building', valueFn: (row) => row?.floor?.asset?.name ?? '' },
    'floor.name as Floor',
    'area',
    'netArea as Net',
    'grossArea as Gross',
    { field: 'unitStatus', header: 'Status', valueFn: (row) => unitStatusLabel(row?.currentStatus?.status) },
    // The market setting (V100), set from the row menu's Sale / Lease Setting.
    { field: 'offerType', header: 'Offered As', valueFn: (row) => unitOfferLabel(row?.offerType) },
    { field: 'offerPrice', header: 'Price', valueFn: (row) => unitOfferPrice(row) },
  ],
  extraFields: (UNIT.extraFields ?? []).map((field) =>
    field.key === 'floorUid'
      ? {
          ...field,
          optionsVariables: {
            ...field.optionsVariables,
            mapFunction: (floor: { id: string; name?: string; asset?: { name?: string } }) => ({
              label: floor.asset?.name ? `${floor.asset.name} · ${floor.name ?? ''}` : floor.name,
              value: floor.id,
            }),
          },
        }
      : field,
  ),
});

/**
 * The lists a unit's "Link to…" picks from, kept here as well as under
 * Settings → Unit and Settings → Project: the same screens and the same rows.
 */
const UNIT_CHARGE_LOOKUPS = [
  RENT,
  COMMISSION,
  PENALTY,
  SECURITY_DEPOSIT,
  NOTICE_DAY,
  RENT_BILLING_CYCLE,
  RESERVATION_MINUTE,
];

const UNIT_ASSESSMENT_LOOKUPS = [
  BOOLEAN_PARAMETER,
  BOOLEAN_PARAMETER_VALUE,
  QUALITATIVE_PARAMETER,
  QUALITATIVE_PARAMETER_VALUE,
  QUANTITATIVE_PARAMETER,
  QUANTITATIVE_PARAMETER_VALUE,
  CHECKLIST,
  GRADE,
];

const UNIT_OTHER_LOOKUPS = [UNIT_SHARE, SOLUTION, SERVICE_OFFERING];

/** A menu group inside Configurations; componentless, so it renders in the module's outlet. */
const group = (path: string, name: string, icon: string, lookups: typeof UNIT_OTHER_LOOKUPS) => ({
  path,
  data: { isMenu: true, name, icon },
  children: [
    { path: '', redirectTo: lookups[0].slug, pathMatch: 'full' as const },
    ...lookupRoutes(lookups),
  ],
});

/**
 * The unit module — `modules.unit` on the backend.
 *
 * Every unit, each opening on its own page, and the settings used to manage
 * units. Units are added here or from a project's Units tab.
 */
export const UNIT_MANAGEMENT_ROUTES: TypedRoutes = [
  {
    path: '',
    redirectTo: 'units',
    pathMatch: 'full',
  },

  {
    path: 'dashboard',
    data: {
      isMenu: true,
      name: 'Dashboard',
      icon: 'dashboard',
      dashboard: 'units',
      dashboardTitle: 'Unit Management',
      dashboardSubtitle: 'Unit statuses, leases, bookings, inspections and problems',
    },
    loadComponent: () =>
      import('@shared/components/module-dashboard/module-dashboard-page').then((m) => m.ModuleDashboardPage),
  },

  // Every unit, with its page: summary, history, and what it is linked to.
  ...lookupRoutes([UNIT_REGISTER]),
  ...recordDetailRoutes(),

  /**
   * The configuration used by units: rates and terms, assessments, and other settings.
   */
  {
    path: 'configurations',
    data: { isMenu: true, name: 'Configurations', icon: 'settings' },
    children: [
      { path: '', redirectTo: 'charges', pathMatch: 'full' },
      // Named "Rates & Terms" (rent, commission, penalty, deposit, notice days) so
      // it is not taken for Billing → Charges, a different record (SRS gap
      // review 16.6). The path stays 'charges', so links keep working.
      group('charges', 'Rates & Terms', 'money', UNIT_CHARGE_LOOKUPS),
      group('assessment', 'Assessment', 'assignment', UNIT_ASSESSMENT_LOOKUPS),
      group('other', 'Other', 'settings', UNIT_OTHER_LOOKUPS),
    ],
  },
];

export default UNIT_MANAGEMENT_ROUTES;
