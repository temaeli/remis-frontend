import { Component, inject } from '@angular/core';
import { MenuService } from '@core';
import { AdminLayout } from '@theme/admin-layout/admin-layout';
import LEASE_MANAGEMENT_ROUTES from './lease-management.routes';

@Component({
  selector: 'app-lease-management',
  template: `<app-admin-layout />`,
  imports: [AdminLayout],
})
export class LeaseManagement {
  private menuService = inject(MenuService);

  constructor() {
    this.menuService.setFromRoutes(LEASE_MANAGEMENT_ROUTES, 'lease-management');
  }
}
