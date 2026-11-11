import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatTabsModule } from '@angular/material/tabs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { Application, MY_APPLICATIONS, statusClass } from './portal-application.shared';
import { PortalApplicationBills } from './portal-application-bills';
import { PortalApplicationHistory } from './portal-application-history';

/**
 * One of the external user's applications, on its own page. Tabs: the
 * application's details, its history, its bills and its payments. More tabs
 * will follow as the external processes are built.
 *
 * History lists every step it has passed through ({@link PortalApplicationHistory}).
 * Billing lists the bills raised on the case ({@link PortalApplicationBills}).
 * Payment is still empty.
 *
 * The application is picked out of myApplications, so a user can only open
 * their own.
 */
@Component({
  selector: 'app-portal-application',
  imports: [PageHeaderComponent, MatTabsModule, DatePipe, PortalApplicationBills, PortalApplicationHistory],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="pageTitle()" [subtitle]="subtitle" [actionButtons]="actionButtons" />

      @if (loading()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">Loading the application…</p>
      } @else if (!application()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">
          This application was not found among your applications.
        </p>
      } @else {
        <div class="shrink-0 rounded-lg bg-white">
          <mat-tab-group animationDuration="0ms" mat-stretch-tabs="false">
            <mat-tab label="Application Details">
              @if (application(); as app) {
                <div class="grid grid-cols-1 md:grid-cols-2">
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Application Number</div>
                    <div class="text-sm text-gray-900 font-medium">{{ app.assignedNumber || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Status</div>
                    <div class="text-sm font-medium" [class]="statusClass(app.status)">{{ label(app.status) || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Service</div>
                    <div class="text-sm text-gray-900 font-medium">{{ app.workflowDefinition?.name || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Application Type</div>
                    <div class="text-sm text-gray-900 font-medium">
                      {{ label(app.workflowDefinition?.applicationType) || '—' }}
                    </div>
                  </div>
                  @if (app.linkedUnits?.length) {
                    <div class="px-6 py-4 border-b border-gray-200">
                      <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Unit</div>
                      <div class="text-sm text-gray-900 font-medium">
                        @for (unit of app.linkedUnits; track unit.id) {
                          <div>
                            {{ unit.name }}{{ unit.assignedNumber ? ' (' + unit.assignedNumber + ')' : '' }}
                          </div>
                        }
                      </div>
                    </div>
                  }
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Applied On</div>
                    <div class="text-sm text-gray-900 font-medium">{{ (app.createdAt | date: 'medium') || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200 md:col-span-2">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Description</div>
                    <div class="text-sm text-gray-900">{{ app.description || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 md:col-span-2">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">About the Service</div>
                    <div class="text-sm text-gray-900">{{ app.workflowDefinition?.description || '—' }}</div>
                  </div>
                </div>
              }
            </mat-tab>

            <mat-tab label="History">
              <!-- Rendered only when opened, so the history loads then. -->
              <ng-template matTabContent>
                <app-portal-application-history [processUid]="application()!.id" />
              </ng-template>
            </mat-tab>

            <mat-tab label="Billing">
              <!-- Rendered only when opened, so the bills load then. -->
              <ng-template matTabContent>
                <app-portal-application-bills [processUid]="application()!.id" />
              </ng-template>
            </mat-tab>

            <mat-tab label="Payment">
              <p class="p-6 text-sm text-gray-600">No payments have been made for this application yet.</p>
            </mat-tab>
          </mat-tab-group>
        </div>
      }
    </div>
  `,
})
export class PortalApplication extends BaseComponent implements OnInit {
  override subtitle = 'Application details, bills and payments';

  readonly application = signal<Application | null>(null);
  readonly loading = signal(true);
  readonly pageTitle = computed(() =>
    this.application()?.assignedNumber ? `Application ${this.application()!.assignedNumber}` : 'Application',
  );

  readonly statusClass = statusClass;

  override actionButtons: ActionButton[] = [
    {
      icon: 'arrow_back',
      label: 'Back to Applications',
      // The route is 'applications/:id', so '..' alone would land on the portal root.
      click: () => this.router.navigate(['../applications'], { relativeTo: this.route }),
    },
  ];

  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    try {
      const list = await this.fs.fetch({ query: MY_APPLICATIONS, list: true, fetchPolicy: 'network-only' });
      const mine: Application[] = Array.isArray(list) ? list : [];
      this.application.set(mine.find((a) => a.id === id) ?? null);
    } finally {
      this.loading.set(false);
    }
  }
}
