import { TypedRoutes } from '@core';

/**
 * The staff Applications module: every application, and working on one at the
 * step it waits at.
 */
export const APPLICATIONS_ROUTES: TypedRoutes = [
  {
    path: '',
    redirectTo: 'list',
    pathMatch: 'full',
  },
  {
    path: 'list',
    title: 'Applications',
    data: { isMenu: true, name: 'Applications', icon: 'inbox' },
    loadComponent: () => import('./desk-applications').then((m) => m.DeskApplications),
  },
  {
    path: 'dashboard',
    data: {
      isMenu: true,
      name: 'Dashboard',
      icon: 'dashboard',
      dashboard: 'applications',
      dashboardTitle: 'Applications',
      dashboardSubtitle: 'Received, open and finished, where open ones wait, and by service',
    },
    loadComponent: () =>
      import('@shared/components/module-dashboard/module-dashboard-page').then((m) => m.ModuleDashboardPage),
  },
  {
    path: 'list/:id',
    title: 'Application',
    loadComponent: () => import('./desk-application').then((m) => m.DeskApplicationPage),
  },
];

export default APPLICATIONS_ROUTES;
