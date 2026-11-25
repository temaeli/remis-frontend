import { TypedRoutes } from '@core';
import { profileCompleteGuard } from './profile/profile-complete.guard';

/**
 * The external user's menu. Placeholders for now: the dashboard and the list
 * of the user's applications, to be filled in as the external processes are
 * built.
 *
 * Every page but `profile` carries profileCompleteGuard: an external user is
 * kept on their profile until it is complete. Add it to any new portal page.
 */
export const PORTAL_ROUTES: TypedRoutes = [
  // An applicant lands on the projects: they choose a project, preview its
  // houses and units, and apply for a unit there.
  {
    path: '',
    redirectTo: 'projects',
    pathMatch: 'full',
  },
  {
    path: 'projects',
    canActivate: [profileCompleteGuard],
    data: { isMenu: true, name: 'Projects', icon: 'apartment', visibleFor: ['external'] },
    loadComponent: () => import('./projects/portal-projects').then((m) => m.PortalProjects),
  },
  {
    path: 'projects/:id',
    canActivate: [profileCompleteGuard],
    data: { isMenu: false, name: 'Project', visibleFor: ['external'] },
    loadComponent: () => import('./projects/portal-project').then((m) => m.PortalProject),
  },
  {
    path: 'dashboard',
    canActivate: [profileCompleteGuard],
    data: { isMenu: true, name: 'Dashboard', icon: 'dashboard', visibleFor: ['external'] },
    loadComponent: () =>
      import('./dashboard/portal-dashboard').then((m) => m.PortalDashboard),
  },
  {
    path: 'applications',
    canActivate: [profileCompleteGuard],
    data: { isMenu: true, name: 'Applications', icon: 'assignment', visibleFor: ['external'] },
    loadComponent: () =>
      import('./applications/portal-applications').then((m) => m.PortalApplications),
  },
  {
    path: 'complaints',
    canActivate: [profileCompleteGuard],
    data: { isMenu: true, name: 'Complaints', icon: 'feedback', visibleFor: ['external'] },
    loadComponent: () =>
      import('./applications/portal-applications').then((m) => m.PortalComplaints),
  },
  {
    path: 'applications/:id',
    canActivate: [profileCompleteGuard],
    data: { isMenu: false, name: 'Application Details', visibleFor: ['external'] },
    loadComponent: () =>
      import('./applications/portal-application').then((m) => m.PortalApplication),
  },
  {
    path: 'profile',
    data: { isMenu: true, name: 'Profile', icon: 'person', visibleFor: ['external'] },
    loadComponent: () => import('./profile/portal-profile').then((m) => m.PortalProfile),
  },
];

export default PORTAL_ROUTES;
