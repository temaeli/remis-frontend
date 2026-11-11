import { Component, inject } from '@angular/core';
import { MenuService } from '@core';
import { AdminLayout } from '@theme/admin-layout/admin-layout';
import APPLICATIONS_ROUTES from './applications.routes';

@Component({
  selector: 'app-applications',
  template: `<app-admin-layout />`,
  imports: [AdminLayout],
})
export class Applications {
  private menuService = inject(MenuService);

  constructor() {
    this.menuService.setFromRoutes(APPLICATIONS_ROUTES, 'applications');
  }
}
