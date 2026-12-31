import { TypedRoutes } from '@core';
import { lookupRoutes } from '@shared/lookup';
import { FEE, MINIMUM_PAYMENT, PAYMENT_GRACE_PERIOD } from '@routes/settings/settings-lookups';

/**
 * The Sales Management module (local change): every application to buy a unit, outright or on hire purchase; each
 * customer's hire purchase and amortization schedule; the units that can be sold, with their Sale / Lease Setting;
 * the sales reports; and the settings a sale is priced by. The settings are the same screens and rows as under
 * Settings, kept there too.
 *
 * A sale is worked on (its bills, its approval, its installments) at the application's page, the same page the
 * Applications module opens, here at applications/:id.
 */
// Menu icons must be in the Material list (mat-icons.constants) or the SVG set, or the sidebar draws its default.
export const SALES_MANAGEMENT_ROUTES: TypedRoutes = [
  { path: '', redirectTo: 'applications', pathMatch: 'full' },
  {
    path: 'applications',
    title: 'Sales',
    data: { isMenu: true, name: 'Sales', icon: 'house_sale' },
    loadComponent: () => import('./sales-applications').then((m) => m.SalesApplications),
  },
  {
    path: 'applications/:id',
    title: 'Application',
    loadComponent: () => import('@routes/applications/desk-application').then((m) => m.DeskApplicationPage),
  },
  {
    path: 'hire-purchases',
    title: 'Hire Purchases',
    data: { isMenu: true, name: 'Hire Purchases', icon: 'money_hourglass' },
    loadComponent: () => import('./sales-hire-purchases').then((m) => m.SalesHirePurchases),
  },
  {
    path: 'hire-purchases/:id',
    title: 'Hire Purchase Schedule',
    loadComponent: () => import('./sales-schedule').then((m) => m.SalesSchedulePage),
  },
  {
    path: 'units',
    title: 'Units for Sale',
    data: { isMenu: true, name: 'Units for Sale', icon: 'domain' },
    loadComponent: () => import('./sales-units').then((m) => m.SalesUnits),
  },
  {
    path: 'reports',
    title: 'Sales Reports',
    data: { isMenu: true, name: 'Reports', icon: 'assessment' },
    loadComponent: () => import('./sales-reports').then((m) => m.SalesReports),
  },
  {
    // The fees a unit is priced and bought for, the minimum payment a fee takes as its down payment, and the grace
    // periods of a fee's bills.
    path: 'configurations',
    data: { isMenu: true, name: 'Settings', icon: 'settings' },
    children: [
      { path: '', redirectTo: FEE.slug, pathMatch: 'full' },
      ...lookupRoutes([FEE, MINIMUM_PAYMENT, PAYMENT_GRACE_PERIOD]),
    ],
  },
];

export default SALES_MANAGEMENT_ROUTES;
