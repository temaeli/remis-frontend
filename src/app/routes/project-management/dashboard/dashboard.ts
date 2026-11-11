import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { ModuleDashboardView } from '@shared/components/module-dashboard/module-dashboard';
import { MODULE_DASHBOARD_QUERIES } from '@shared/components/module-dashboard/module-dashboard.queries';

/**
 * The project module's landing page: projects registered, starting and due to
 * end, their statuses and priorities, tasks, expenses and team, from the
 * backend's projectDashboard counters.
 */
@Component({
  selector: 'app-project-management-dashboard',
  imports: [PageHeaderComponent, ModuleDashboardView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-4 overflow-y-auto pb-4">
      <page-header [title]="title" [subtitle]="subtitle" />
      <app-module-dashboard [query]="query" />
    </div>
  `,
})
export class Dashboard extends BaseComponent {
  override title = 'Project Management';
  override subtitle = 'Projects, their progress, team and expenses';

  readonly query = MODULE_DASHBOARD_QUERIES.projects;
}
