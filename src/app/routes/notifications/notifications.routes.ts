import { TypedRoutes } from '@core';

export const NOTIFICATIONS_ROUTES: TypedRoutes = [
  // Opens on the email log: the module had only a "dashboard works!" placeholder
  // in front of it (SRS gap review 16.7).
  {
    path: '',
    redirectTo: 'emails',
    pathMatch: 'full',
  },
  { path: 'dashboard', redirectTo: 'emails', pathMatch: 'full' },
  {
    path: 'emails',
    title: 'Emails',
    data: { isMenu: true, name: 'Emails', icon: 'email' },
    loadComponent: () => import('./emails/emails').then((m) => m.Emails),
  },
];

export default NOTIFICATIONS_ROUTES;
