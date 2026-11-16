import { Component, inject } from '@angular/core';
import { MenuService } from '@core';
import { AdminLayout } from '@theme/admin-layout/admin-layout';
import INSPECTIONS_ROUTES from './inspections.routes';

/** The Inspections module's shell: the admin layout, with this module's side menu. */
@Component({
  selector: 'app-inspections',
  template: `<app-admin-layout />`,
  imports: [AdminLayout],
})
export class Inspections {
  private menuService = inject(MenuService);

  constructor() {
    this.menuService.setFromRoutes(INSPECTIONS_ROUTES, 'inspections');
  }
}
