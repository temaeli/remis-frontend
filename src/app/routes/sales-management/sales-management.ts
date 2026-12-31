import { Component, inject } from '@angular/core';
import { MenuService } from '@core';
import { AdminLayout } from '@theme/admin-layout/admin-layout';
import SALES_MANAGEMENT_ROUTES from './sales-management.routes';

@Component({
  selector: 'app-sales-management',
  template: `<app-admin-layout />`,
  imports: [AdminLayout],
})
export class SalesManagement {
  private menuService = inject(MenuService);

  constructor() {
    this.menuService.setFromRoutes(SALES_MANAGEMENT_ROUTES, 'sales-management');
  }
}
