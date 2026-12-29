import { TypedRoutes } from '@core';
import { lookupRoutes } from '@shared/lookup';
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
const unitDetailRoutes = () => lookupRoutes([UNIT]).filter((route) => !!route.matcher);
const recordDetailRoutes = () => lookupRoutes(UNIT_LOOKUPS).filter((route) => !!route.matcher);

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
 * Operational unit details remain available from each project's Units tab.
 * This module holds the settings used to manage units.
 */
export const UNIT_MANAGEMENT_ROUTES: TypedRoutes = [
  {
    path: '',
    redirectTo: 'configurations',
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

  // Unit records are managed from each project's Units tab; preserve detail routes for operations.
  ...unitDetailRoutes(),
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
