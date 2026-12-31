import { TypedRoutes } from '@core';
import { externalUserGuard, portalGuard } from './routes/auth/external-user.guard';
import { permissionGuard } from './routes/auth/permission.guard';
import { signedInGuard } from './routes/auth/signed-in.guard';

/**
 * Every module shell is loaded with `loadComponent`, never `component`. A shell
 * imports its own routes file to build the sidebar, and those routes import the
 * module's lookups, forms and maps — so one eager shell put a whole module, and
 * the libraries it uses, in the startup bundle of every user.
 */
export const APP_ROUTES: TypedRoutes = [
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full',
  },
  {
    path: 'auth',
    loadChildren: () => import('./routes/auth/auth.routes'),
  },

  {
    path: 'password-reset/:token',
    loadComponent: () => import('./routes/auth/auth-layout').then((m) => m.AuthLayoutComponent),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./routes/auth/register/reset/reset.component').then((m) => m.ResetComponent),
      },
    ],
  },
  // Where GePG sends a payer back after the card page (via the backend's
  // /api/gepg/online/success|error). Staff and payers both land here, so it
  // sits outside the staff shell and the portal. Its full address is the
  // opg.result.page.url system setting.
  {
    path: 'card-payment',
    title: 'Card Payment',
    canActivate: [signedInGuard],
    loadComponent: () =>
      import('./routes/billing/card-payment/card-payment-result').then((m) => m.CardPaymentResult),
  },
  {
    path: 'staff-landing',
    canActivate: [externalUserGuard],
    loadComponent: () => import('./routes/staff-landing/staff-landing').then((m) => m.StaffLanding),
    title: 'Modules',
  },
  {
    path: 'home',
    title: 'Home',
    canActivate: [externalUserGuard],
    loadComponent: () => import('./routes/home/home').then((m) => m.Home),
  },
  {
    path: 'user',
    title: 'User',
    loadComponent: () => import('./routes/user/user').then((m) => m.UserModuleComp),
    data: { isMenu: false, icon: 'user' },
    canActivate: [externalUserGuard],
    loadChildren: () => import('./routes/user/user.routes'),
  },

  /**
   * The external user's portal (`isStaff === false`). Not a module tile: it has
   * no isMenu, and staff are sent back to their modules by portalGuard.
   */
  {
    path: 'portal',
    title: 'Portal',
    canActivate: [portalGuard],
    data: { icon: 'user', visibleFor: ['external'] },
    loadComponent: () => import('./routes/portal/portal').then((m) => m.Portal),
    loadChildren: () => import('./routes/portal/portal.routes'),
  },

  /**
   * Staff working the applications external users submit. The tile needs
   * ROLE_VIEW_APPLICATION_MODULE; the list ROLE_VIEW_ALL_APPLICATION, acting
   * ROLE_UPDATE_APPLICATION plus a role on the step the application waits at.
   */
  {
    path: 'applications',
    title: 'Applications',
    loadComponent: () => import('./routes/applications/applications').then((m) => m.Applications),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      // From the SVG set: the staff landing tiles have no Material fallback.
      icon: 'inbox',
      visibleFor: ['internal'],
      permissions: ['ROLE_VIEW_APPLICATION_MODULE'],
    },
    loadChildren: () => import('./routes/applications/applications.routes'),
  },

  {
    path: 'asset-management',
    title: 'Asset Management',
    loadComponent: () =>
      import('./routes/asset-management/asset-management').then((m) => m.AssetManagement),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      icon: 'map',
      visibleFor: ['internal'],
      // ROLE_VIEW_LAND_MANAGEMENT_MODULE is kept alongside the new permission so
      // roles already granted the old module tile do not lose access on rename.
      permissions: ['ROLE_VIEW_ASSET_REGISTRY_MODULE', 'ROLE_VIEW_LAND_MANAGEMENT_MODULE'],
      //   description:
      //     'Classify assets by type, category and subcategory, register them, and record land registrations and verifications.',
    },
    loadChildren: () => import('./routes/asset-management/asset-management.routes'),
  },

  {
    path: 'project-management',
    title: 'Project Management',
    loadComponent: () =>
      import('./routes/project-management/project-management').then((m) => m.ProjectManagement),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      icon: 'suitcase',
      visibleFor: ['internal'],
      permissions: ['ROLE_VIEW_PROJECT_DEVELOPMENT_MODULE'],
      //   description:
      //     'Classify projects by category and subcategory, keep the register, link projects to one another, and record costs and master plans.',
    },
    loadChildren: () => import('./routes/project-management/project-management.routes'),
  },

  {
    path: 'unit-management',
    title: 'Unit Management',
    loadComponent: () =>
      import('./routes/unit-management/unit-management').then((m) => m.UnitManagement),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      icon: 'house_alt',
      visibleFor: ['internal'],
      permissions: ['ROLE_VIEW_UNIT_MODULE'],
    },
    loadChildren: () => import('./routes/unit-management/unit-management.routes'),
  },

  {
    path: 'agreement-management',
    title: 'Agreement Management',
    loadComponent: () =>
      import('./routes/agreement-management/agreement-management').then(
        (m) => m.AgreementManagement,
      ),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      icon: 'contract',
      visibleFor: ['internal'],
      permissions: ['ROLE_VIEW_AGREEMENT_MODULE'],
    },
    loadChildren: () => import('./routes/agreement-management/agreement-management.routes'),
  },

  {
    path: 'inspections',
    title: 'Inspections',
    loadComponent: () => import('./routes/inspections/inspections').then((m) => m.Inspections),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      icon: 'inspect',
      visibleFor: ['internal'],
      // Anyone who may read inspections, as on NEMC-MP; the panels inside carry their own.
      permissions: ['ROLE_VIEW_ALL_INSPECTION', 'ROLE_VIEW_INSPECTION'],
    },
    loadChildren: () => import('./routes/inspections/inspections.routes'),
  },

  /**
   * Sales Management (local change): applications to buy a unit, hire purchases and each customer's amortization
   * schedule, units for sale, the sales reports and the settings a sale is priced by. Uses the seeded
   * ROLE_VIEW_HOUSE_SALES_MODULE; the sale's own page also needs the Applications permissions.
   */
  {
    path: 'sales-management',
    title: 'Sales Management',
    loadComponent: () =>
      import('./routes/sales-management/sales-management').then((m) => m.SalesManagement),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      // From the SVG set: the staff landing tiles have no Material fallback.
      icon: 'house_sale',
      visibleFor: ['internal'],
      permissions: ['ROLE_VIEW_HOUSE_SALES_MODULE'],
    },
    loadChildren: () => import('./routes/sales-management/sales-management.routes'),
  },

  /**
   * Lease Management (local change): every lease application with its rent schedule and bills, units for lease, the
   * lease reports and the settings a lease is made by. Uses the seeded ROLE_VIEW_HOUSE_LEASE_MODULE; an application's
   * own page also needs the Applications permissions.
   */
  {
    path: 'lease-management',
    title: 'Lease Management',
    loadComponent: () =>
      import('./routes/lease-management/lease-management').then((m) => m.LeaseManagement),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      // From the SVG set: the staff landing tiles have no Material fallback.
      icon: 'contract',
      visibleFor: ['internal'],
      permissions: ['ROLE_VIEW_HOUSE_LEASE_MODULE'],
    },
    loadChildren: () => import('./routes/lease-management/lease-management.routes'),
  },

  {
    path: 'billing',
    title: 'Billing',
    loadComponent: () => import('./routes/billing/billing').then((m) => m.Billing),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      icon: 'billing',
      visibleFor: ['internal'],
      permissions: ['ROLE_VIEW_BILLING_MODULE'],
    },
    loadChildren: () => import('./routes/billing/billing.routes'),
  },

  {
    path: 'workflow-management',
    title: 'Workflow Management',
    loadComponent: () =>
      import('./routes/workflow-management/workflow-management').then(
        (m) => m.WorkflowManagement,
      ),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      // Must be a name from the SVG set: the module tiles on the staff landing
      // bind [svgIcon] with no Material fallback, so a material-only name
      // renders an empty tile.
      icon: 'workflow',
      visibleFor: ['internal'],
      permissions: ['ROLE_VIEW_WORKFLOW_MODULE'],
    },
    loadChildren: () => import('./routes/workflow-management/workflow-management.routes'),
  },

  {
    path: 'notifications',
    title: 'Notifications',
    loadComponent: () =>
      import('./routes/notifications/notifications').then((m) => m.Notifications),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      // Must be a name from the SVG set: the module tiles on the staff landing
      // bind [svgIcon] with no Material fallback, so a material-only name
      // renders an empty tile.
      icon: 'notifications',
      visibleFor: ['internal'],
      // ROLE_VIEW_NOTIFICATION_MODULE is the module tile's own permission. The
      // two record permissions are kept alongside it so the module is reachable
      // for roles already granted the mail log before that permission existed,
      // rather than being invisible until an admin goes and grants it.
      permissions: [
        'ROLE_VIEW_NOTIFICATION_MODULE',
        'ROLE_VIEW_ALL_NOTIFICATION',
        'ROLE_VIEW_NOTIFICATION',
      ],
    },
    loadChildren: () => import('./routes/notifications/notifications.routes'),
  },

  {
    path: 'settings',
    title: 'Settings',
    loadComponent: () => import('./routes/settings/settings').then((m) => m.Settings),
    canActivate: [externalUserGuard, permissionGuard],
    data: {
      isMenu: true,
      icon: 'settings',
      visibleFor: ['internal'],
      permissions: ['ROLE_VIEW_SETTINGS_MODULE'],
    },
    loadChildren: () => import('./routes/settings/settings.routes'),
  },

  { path: '**', redirectTo: 'home' },
];
