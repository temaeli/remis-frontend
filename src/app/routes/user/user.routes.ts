import { TypedRoutes } from '@core';

export const USER_ROUTES: TypedRoutes = [
  // Opens on My Profile: the dashboard here was an empty placeholder.
  {
    path: '',
    redirectTo: 'profile',
    pathMatch: 'full',
  },
  { path: 'dashboard', redirectTo: 'profile', pathMatch: 'full' },
  {
    path: 'profile',
    data: { isMenu: true, name: 'My Profile', icon: 'user' },
    loadComponent: () => import('./profile/profile').then((m) => m.ProfileComp),
  },
];

export default USER_ROUTES;
