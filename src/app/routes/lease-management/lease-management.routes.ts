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
} from '@routes/settings/unit-setting-lookups';
import { AGREEMENT_CATEGORY, AGREEMENT_SUBCATEGORY } from '@routes/agreement-management/agreement-lookups';

/**
 * The Lease Management module (local change): every lease application, booked from a unit or applied for through
 * the portal or the desk; each lease's rent schedule and bills; the units that can be let, with their Sale / Lease
 * Setting; the lease reports; and the settings a lease is made by. The settings are the same screens and rows as
 * under Settings (Unit) and Agreement Management, kept there too.
 *
 * A lease applied for is worked on (its bills, approval, agreement, handover and closure) at the application's page,
 * the same page the Applications module opens, here at applications/:id.
 */
// Menu icons must be in the Material list (mat-icons.constants) or the SVG set, or the sidebar draws its default.
export const LEASE_MANAGEMENT_ROUTES: TypedRoutes = [
  { path: '', redirectTo: 'leases', pathMatch: 'full' },
  {
    path: 'leases',
    title: 'Leases',
    data: { isMenu: true, name: 'Leases', icon: 'contract' },
    loadComponent: () => import('./lease-list').then((m) => m.LeaseList),
  },
  {
    path: 'leases/:id',
    title: 'Lease',
    loadComponent: () => import('./lease-detail').then((m) => m.LeaseDetailPage),
  },
  {
    path: 'applications/:id',
    title: 'Application',
    loadComponent: () => import('@routes/applications/desk-application').then((m) => m.DeskApplicationPage),
  },
  {
    path: 'units',
    title: 'Units for Lease',
    data: { isMenu: true, name: 'Units for Lease', icon: 'domain' },
    loadComponent: () => import('./lease-units').then((m) => m.LeaseUnits),
  },
  {
    path: 'reports',
    title: 'Lease Reports',
    data: { isMenu: true, name: 'Reports', icon: 'assessment' },
    loadComponent: () => import('./lease-reports').then((m) => m.LeaseReports),
  },
  {
    // The rent, commission, penalty and security deposit settings, the notice days, the rent billing cycles, how
    // long a booking holds a unit, and the agreement kinds a lease's agreement is made under.
    path: 'configurations',
    data: { isMenu: true, name: 'Settings', icon: 'settings' },
    children: [
      { path: '', redirectTo: RENT.slug, pathMatch: 'full' },
      ...lookupRoutes([
        RENT,
        COMMISSION,
        PENALTY,
        SECURITY_DEPOSIT,
        NOTICE_DAY,
        RENT_BILLING_CYCLE,
        RESERVATION_MINUTE,
        AGREEMENT_CATEGORY,
        AGREEMENT_SUBCATEGORY,
      ]),
    ],
  },
];

export default LEASE_MANAGEMENT_ROUTES;
