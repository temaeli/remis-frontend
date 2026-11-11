import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatTabsModule } from '@angular/material/tabs';
import { firstValueFrom } from 'rxjs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { statusClass } from '@routes/portal/applications/portal-application.shared';
import { PortalApplicationBills } from '@routes/portal/applications/portal-application-bills';
import {
  ACT_ON_APPLICATION,
  DESK_APPLICATION,
  DESK_APPLICATION_HISTORY,
  DeskApplication,
  DeskHistoryEntry,
  actionLabel,
  isNegativeAction,
} from './application-desk.shared';

/**
 * One application, for staff to work on. The top card says where it stands; if
 * it is waiting at a step you hold a role on, the step's actions are buttons
 * there. Tabs: details, the history of what was done, and the bills raised.
 *
 * The backend decides the step: an action is always recorded at the step the
 * application is waiting at, never one picked here.
 */
@Component({
  selector: 'app-desk-application',
  imports: [PageHeaderComponent, MatTabsModule, DatePipe, PortalApplicationBills],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="pageTitle()" [subtitle]="subtitle" [actionButtons]="actionButtons" />

      @if (loading() && !desk()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">Loading the application…</p>
      } @else if (!desk()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">This application was not found.</p>
      } @else {
        @if (desk(); as d) {
          <section class="shrink-0 rounded-lg bg-white p-5" aria-labelledby="where-heading">
            <h2 id="where-heading" class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">
              Where it stands
            </h2>
            @if (d.finished) {
              <p class="text-base font-semibold text-success">
                Finished{{ d.lastAction?.status ? ' · ' + label(d.lastAction?.status) : '' }}
              </p>
              <p class="mt-1 text-sm text-gray-600">The route has ended; nothing more can be done on this application.</p>
            } @else {
              <p class="text-base font-semibold text-gray-900">
                Waiting at step {{ d.currentStep?.sequence ? d.currentStep?.sequence + '. ' : '' }}{{ d.currentStep?.name || '—' }}
              </p>
              @if (d.mine) {
                @if (d.actions.length) {
                  <p class="mt-1 text-sm text-gray-600">You hold a role on this step. Choose what to do:</p>
                  <div class="mt-3 flex flex-wrap gap-2">
                    @for (action of d.actions; track action) {
                      <button
                        type="button"
                        class="rounded-md px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        [class]="negative(action) ? 'bg-red-600 hover:bg-red-700' : 'bg-primary hover:opacity-90'"
                        [disabled]="acting()"
                        (click)="act(action)"
                      >
                        {{ actionLabel(action) }}
                      </button>
                    }
                  </div>
                } @else {
                  <p class="mt-1 text-sm text-amber-700">This step offers no action. Check the step's set-up in Workflow Management.</p>
                }
              } @else {
                <p class="mt-1 text-sm text-gray-600">
                  Only staff holding a role on this step can act on it. You can follow its progress here.
                </p>
              }
            }
          </section>

          <div class="shrink-0 rounded-lg bg-white">
            <mat-tab-group animationDuration="0ms" mat-stretch-tabs="false">
              <mat-tab label="Details">
                <div class="grid grid-cols-1 md:grid-cols-2">
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Application Number</div>
                    <div class="text-sm text-gray-900 font-medium">{{ d.application.assignedNumber || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Applicant</div>
                    <div class="text-sm text-gray-900 font-medium">{{ d.applicantName || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Service</div>
                    <div class="text-sm text-gray-900 font-medium">{{ d.application.workflowDefinition?.name || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Application Type</div>
                    <div class="text-sm text-gray-900 font-medium">
                      {{ label(d.application.workflowDefinition?.applicationType) || '—' }}
                    </div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Unit</div>
                    <div class="text-sm text-gray-900 font-medium">
                      @for (unit of d.application.linkedUnits ?? []; track unit.id) {
                        <div>{{ unit.name }}{{ unit.assignedNumber ? ' (' + unit.assignedNumber + ')' : '' }}</div>
                      } @empty {
                        —
                      }
                    </div>
                  </div>
                  <div class="px-6 py-4 border-b border-gray-200">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Applied On</div>
                    <div class="text-sm text-gray-900 font-medium">{{ (d.application.appliedAt | date: 'medium') || '—' }}</div>
                  </div>
                  <div class="px-6 py-4 md:col-span-2">
                    <div class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">Description</div>
                    <div class="text-sm text-gray-900">{{ d.application.description || '—' }}</div>
                  </div>
                </div>
              </mat-tab>

              <mat-tab label="History">
                @if (!history().length) {
                  <p class="p-6 text-sm text-gray-600">Nothing has been done on this application yet.</p>
                } @else {
                  <div class="overflow-x-auto p-4">
                    <table class="w-full text-sm">
                      <caption class="sr-only">What was done on this application, oldest first</caption>
                      <thead>
                        <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                          <th scope="col" class="py-2 pr-3">When</th>
                          <th scope="col" class="py-2 pr-3">Step</th>
                          <th scope="col" class="py-2 pr-3">Action</th>
                          <th scope="col" class="py-2 pr-3">Status</th>
                          <th scope="col" class="py-2 pr-3">By</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (entry of history(); track entry.id) {
                          <tr class="border-b border-gray-100">
                            <td class="py-2 pr-3 text-gray-900 whitespace-nowrap">{{ entry.actedAt | date: 'medium' }}</td>
                            <td class="py-2 pr-3 text-gray-900">
                              {{ entry.workflowStep?.sequence ? entry.workflowStep?.sequence + '. ' : '' }}{{ entry.workflowStep?.name }}
                            </td>
                            <td class="py-2 pr-3 text-gray-900">{{ actionLabel(entry.actionType) }}</td>
                            <td class="py-2 pr-3 font-medium" [class]="statusClass(entry.status)">{{ label(entry.status) }}</td>
                            <td class="py-2 pr-3 text-gray-900">{{ entry.actor?.name || '—' }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </mat-tab>

              <mat-tab label="Billing">
                <!-- Rendered when opened, and again after each action, so new bills show. -->
                <ng-template matTabContent>
                  @if (!acting()) {
                    <app-portal-application-bills [processUid]="d.application.id" [staff]="true" />
                  }
                </ng-template>
              </mat-tab>
            </mat-tab-group>
          </div>
        }
      }
    </div>
  `,
})
export class DeskApplicationPage extends BaseComponent implements OnInit {
  override subtitle = 'Work on the application at the step it is waiting at';

  readonly desk = signal<DeskApplication | null>(null);
  readonly history = signal<DeskHistoryEntry[]>([]);
  readonly loading = signal(true);
  readonly acting = signal(false);
  readonly pageTitle = computed(() =>
    this.desk()?.application.assignedNumber ? `Application ${this.desk()!.application.assignedNumber}` : 'Application',
  );

  readonly statusClass = statusClass;
  readonly actionLabel = actionLabel;
  readonly negative = isNegativeAction;

  override actionButtons: ActionButton[] = [
    {
      icon: 'arrow_back',
      label: 'Back to Applications',
      click: () => this.router.navigate(['..'], { relativeTo: this.route }),
    },
  ];

  private get id(): string | null {
    return this.route.snapshot.paramMap.get('id');
  }

  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async act(action: string): Promise<void> {
    const d = this.desk();
    if (!d) return;
    const confirmed = await firstValueFrom(
      this.notify
        .confirm({
          title: actionLabel(action),
          message: `${actionLabel(action)} application ${d.application.assignedNumber} at step ${d.currentStep?.name}?`,
          confirmText: actionLabel(action).toUpperCase(),
          confirmButtonColor: isNegativeAction(action) ? 'red' : undefined,
        })
        .afterClosed(),
    );
    if (!confirmed) return;

    this.acting.set(true);
    try {
      await this.fs.fetch({
        notify: true,
        mutation: ACT_ON_APPLICATION,
        variables: { processUid: d.application.id, actionType: action },
      });
    } finally {
      await this.load();
      this.acting.set(false);
    }
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [desk, history] = await Promise.all([
        this.fs.fetch({ query: DESK_APPLICATION, variables: { processUid: this.id }, fetchPolicy: 'network-only' }),
        this.fs.fetch({
          query: DESK_APPLICATION_HISTORY,
          variables: { processUid: this.id },
          list: true,
          fetchPolicy: 'network-only',
        }),
      ]);
      this.desk.set(desk ?? null);
      this.history.set(Array.isArray(history) ? history : []);
    } finally {
      this.loading.set(false);
    }
  }
}
