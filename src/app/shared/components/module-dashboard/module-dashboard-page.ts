import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { ModuleDashboardView } from './module-dashboard';
import { DashboardModule, MODULE_DASHBOARD_QUERIES } from './module-dashboard.queries';

/**
 * A module's Dashboard menu entry. The route names the module and the heading:
 *
 *   { path: 'dashboard', data: { isMenu: true, name: 'Dashboard', icon: 'dashboard',
 *     dashboard: 'units', dashboardTitle: 'Unit Management', dashboardSubtitle: '…' },
 *     loadComponent: () => import('…/module-dashboard-page').then((m) => m.ModuleDashboardPage) }
 */
@Component({
  selector: 'app-module-dashboard-page',
  imports: [PageHeaderComponent, ModuleDashboardView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-4 overflow-y-auto pb-4">
      <page-header [title]="heading" [subtitle]="subheading" />
      @if (query(); as q) {
        <app-module-dashboard [query]="q" />
      } @else {
        <p
          class="m-0 rounded-lg border border-[var(--color-line)] bg-[var(--color-white)] p-6 text-center text-sm text-[var(--color-ink-soft)]"
        >
          This module has no dashboard yet.
        </p>
      }
    </div>
  `,
})
export class ModuleDashboardPage extends BaseComponent {
  readonly heading: string = this.route.snapshot.data['dashboardTitle'] ?? 'Dashboard';
  readonly subheading: string = this.route.snapshot.data['dashboardSubtitle'] ?? '';

  readonly query = computed(() => {
    const module = this.route.snapshot.data['dashboard'] as DashboardModule | undefined;
    return module ? MODULE_DASHBOARD_QUERIES[module] : undefined;
  });
}
