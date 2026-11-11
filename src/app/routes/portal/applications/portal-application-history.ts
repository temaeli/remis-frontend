import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FetchService } from '@shared/fetch/fetch.service';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import {
  ApplicationHistoryEntry,
  MY_APPLICATION_HISTORY,
  actionDone,
  statusClass,
} from './portal-application.shared';

/**
 * The History tab of an application: every step it has passed through, oldest
 * first, with what happened there and whether it was the applicant or staff.
 */
@Component({
  selector: 'app-portal-application-history',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading()) {
      <p class="p-6 text-sm text-gray-600">Loading the history…</p>
    } @else if (!history().length) {
      <p class="p-6 text-sm text-gray-600">Nothing has been done on this application yet.</p>
    } @else {
      <ol class="p-6 space-y-0" aria-label="What has been done on this application, oldest first">
        @for (entry of history(); track $index; let last = $last) {
          <li class="relative flex gap-4 pb-6">
            @if (!last) {
              <span class="absolute left-[11px] top-6 h-full w-px bg-gray-200" aria-hidden="true"></span>
            }
            <span
              class="relative mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
              [class]="entry.byYou ? 'bg-primary text-white' : 'bg-gray-100 text-gray-700'"
              aria-hidden="true"
              >{{ entry.sequence ?? '•' }}</span
            >
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-baseline gap-x-3">
                <span class="text-sm font-semibold text-gray-900">
                  <span class="sr-only">Step {{ entry.sequence }}: </span>{{ label(entry.stepName) }}
                </span>
                <time class="text-xs text-gray-500" [attr.datetime]="entry.actedAt">{{ entry.actedAt | date: 'medium' }}</time>
              </div>
              <p class="mt-0.5 text-sm text-gray-700">
                {{ actionDone(entry.actionType, entry.sequence) }} by {{ entry.byYou ? 'you' : 'staff' }}
                @if (entry.status) {
                  · <span class="font-medium" [class]="statusClass(entry.status)">{{ label(entry.status) }}</span>
                }
              </p>
            </div>
          </li>
        }
      </ol>
    }
  `,
})
export class PortalApplicationHistory {
  private readonly fs = inject(FetchService);

  /** The application whose history is shown. */
  readonly processUid = input.required<string>();

  readonly history = signal<ApplicationHistoryEntry[]>([]);
  readonly loading = signal(true);

  readonly statusClass = statusClass;
  readonly actionDone = actionDone;

  constructor() {
    effect(() => {
      void this.load(this.processUid());
    });
  }

  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  private async load(processUid: string): Promise<void> {
    this.loading.set(true);
    try {
      const list = await this.fs.fetch({
        query: MY_APPLICATION_HISTORY,
        variables: { processUid },
        list: true,
        fetchPolicy: 'network-only',
      });
      this.history.set(Array.isArray(list) ? list : []);
    } finally {
      this.loading.set(false);
    }
  }
}
