import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { DESK_APPLICATIONS, DeskApplication } from './application-desk.shared';
import { APPLY_ON_BEHALF_PERMISSIONS, openApplyOnBehalf } from './apply-on-behalf';

/**
 * Every application, for staff. "Waiting for me" shows those standing at a step
 * you hold a role on; "All" shows everything, finished ones included. A row opens
 * the application, where it is worked on.
 */
@Component({
  selector: 'app-desk-applications',
  imports: [PageHeaderComponent, DatePipe, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="'Applications'" [subtitle]="subtitle" [actionButtons]="actionButtons" />

      <div class="shrink-0 rounded-lg bg-white p-4 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Which applications" class="inline-flex rounded-md border border-gray-200 p-0.5">
          @for (tab of tabs; track tab.key) {
            <button
              type="button"
              role="tab"
              class="rounded px-3 py-1.5 text-sm font-medium"
              [class]="view() === tab.key ? 'bg-primary text-white' : 'text-gray-700 hover:bg-gray-100'"
              [attr.aria-selected]="view() === tab.key"
              (click)="view.set(tab.key)"
            >
              {{ tab.label }} ({{ count(tab.key) }})
            </button>
          }
        </div>
        <label class="flex-1 min-w-48">
          <span class="sr-only">Search applications</span>
          <input
            type="search"
            class="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            placeholder="Search by number, applicant, service or unit"
            [value]="search()"
            (input)="search.set($any($event.target).value)"
          />
        </label>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50"
          (click)="load()"
        >
          <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">refresh</mat-icon> Refresh
        </button>
      </div>

      <div class="shrink-0 rounded-lg bg-white">
        @if (loading()) {
          <p class="p-6 text-sm text-gray-600">Loading applications…</p>
        } @else if (!rows().length) {
          <p class="p-6 text-sm text-gray-600">
            {{ view() === 'mine' ? 'No application is waiting at a step you work on.' : 'No applications found.' }}
          </p>
        } @else {
          <div class="overflow-x-auto p-4">
            <table class="w-full text-sm">
              <caption class="sr-only">Applications</caption>
              <thead>
                <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                  <th scope="col" class="py-2 pr-3">Application No.</th>
                  <th scope="col" class="py-2 pr-3">Service</th>
                  <th scope="col" class="py-2 pr-3">Applicant</th>
                  <th scope="col" class="py-2 pr-3">Unit</th>
                  <th scope="col" class="py-2 pr-3">Status</th>
                  <th scope="col" class="py-2 pr-3">Waiting at</th>
                  <th scope="col" class="py-2 pr-3">Applied</th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.application.id) {
                  <tr class="border-b border-gray-100 hover:bg-gray-50 cursor-pointer" (click)="open(row)">
                    <td class="py-3 pr-3">
                      <a
                        class="font-medium text-primary hover:underline"
                        [href]="'#'"
                        (click)="$event.preventDefault(); $event.stopPropagation(); open(row)"
                        >{{ row.application.assignedNumber || '—' }}</a
                      >
                    </td>
                    <td class="py-3 pr-3 text-gray-900">{{ row.application.workflowDefinition?.name || '—' }}</td>
                    <td class="py-3 pr-3 text-gray-900">{{ row.applicantName || '—' }}</td>
                    <td class="py-3 pr-3 text-gray-900">{{ units(row) || '—' }}</td>
                    <td class="py-3 pr-3 text-gray-900 whitespace-nowrap">{{ label(row.lastAction?.status) || '—' }}</td>
                    <td class="py-3 pr-3">
                      @if (row.finished && row.lastAction?.actionType === 'REJECT') {
                        <span class="font-medium text-red-700">Rejected</span>
                      } @else if (row.finished) {
                        <span class="text-success font-medium">Finished{{ row.lastAction?.status ? ' · ' + label(row.lastAction?.status) : '' }}</span>
                      } @else {
                        <span class="text-gray-900">{{ stepLabel(row) }}</span>
                        @if (row.mine) {
                          <span class="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Waiting for you</span>
                        }
                      }
                    </td>
                    <td class="py-3 pr-3 text-gray-900 whitespace-nowrap">{{ (row.application.appliedAt | date: 'medium') || '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </div>
  `,
})
export class DeskApplications extends BaseComponent implements OnInit {
  override subtitle = 'Every application, where it stands, and those waiting for you';

  /** Applying for an applicant who cannot, or would rather not, do it themselves. */
  readonly actionButtons: ActionButton[] = [
    {
      icon: 'add',
      label: 'New Application for an Applicant',
      toolTip: 'Apply on behalf of an external applicant',
      permissions: APPLY_ON_BEHALF_PERMISSIONS,
      click: () =>
        openApplyOnBehalf(this.vs, this.fs, (application) => {
          void this.load();
          if (application?.id) this.router.navigate([application.id], { relativeTo: this.route });
        }),
    },
  ];

  readonly tabs = [
    { key: 'mine' as const, label: 'Waiting for me' },
    { key: 'all' as const, label: 'All applications' },
  ];

  readonly all = signal<DeskApplication[]>([]);
  readonly loading = signal(true);
  readonly view = signal<'mine' | 'all'>('mine');
  readonly search = signal('');

  readonly rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.all()
      .filter((row) => this.view() === 'all' || (row.mine && !row.finished))
      .filter(
        (row) =>
          !term ||
          [
            row.application.assignedNumber,
            row.applicantName,
            row.application.workflowDefinition?.name,
            this.units(row),
            row.currentStep?.name,
          ].some((text) => (text ?? '').toLowerCase().includes(term)),
      );
  });

  count(key: 'mine' | 'all'): number {
    return key === 'all' ? this.all().length : this.all().filter((row) => row.mine && !row.finished).length;
  }

  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  units(row: DeskApplication): string {
    return (row.application.linkedUnits ?? []).map((unit) => unit.name).join(', ');
  }

  stepLabel(row: DeskApplication): string {
    const step = row.currentStep;
    if (!step) return '—';
    return step.sequence ? `${step.sequence}. ${step.name}` : (step.name ?? '—');
  }

  open(row: DeskApplication): void {
    this.router.navigate([row.application.id], { relativeTo: this.route });
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const list = await this.fs.fetch({ query: DESK_APPLICATIONS, list: true, fetchPolicy: 'network-only' });
      this.all.set(Array.isArray(list) ? list : []);
      // Nothing waiting for you: show everything rather than an empty page.
      if (!this.count('mine') && this.view() === 'mine') this.view.set('all');
    } finally {
      this.loading.set(false);
    }
  }
}
