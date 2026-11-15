import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import {
  Application,
  ApplicationBill,
  MY_APPLICATIONS,
  MY_APPLICATION_BILLS,
  statusClass,
  statusGroup,
} from '../applications/portal-application.shared';

/** A bill still to pay, with the application it was raised on. */
interface OutstandingBill extends ApplicationBill {
  application: Application;
  /** What is left to pay. */
  due: number;
}

/** How many recent applications and complaints are listed. */
const RECENT_APPLICATIONS = 5;
const RECENT_FEEDBACK = 3;

const newestFirst = (a: Application, b: Application) =>
  (b.createdAt ?? '').localeCompare(a.createdAt ?? '');

/**
 * The external user's landing page: how many applications they have and where
 * they stand, what is waiting on them (applications sent back to them, bills to
 * pay), and their latest applications and complaints.
 *
 * Built from the portal's own queries (myApplications, myApplicationBills), so
 * it shows only the signed-in person's records.
 */
@Component({
  selector: 'app-portal-dashboard',
  imports: [PageHeaderComponent, RouterLink, DatePipe, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-4 overflow-y-auto pb-4">
      <page-header [title]="title" [subtitle]="greeting()" />

      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="m-0 text-xs text-gray-500" aria-live="polite">
          @if (loading()) {
            Loading your figures…
          } @else if (loadedAt()) {
            As of {{ loadedAt() | date: 'medium' }}
          }
        </p>
        <div class="flex flex-wrap gap-2">
          <a
            routerLink="/portal/applications"
            class="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
          >
            Apply for a service
          </a>
          <a
            routerLink="/portal/complaints"
            class="rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            Send a complaint or feedback
          </a>
          <button
            type="button"
            class="rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            [disabled]="loading()"
            (click)="load()"
          >
            Refresh
          </button>
        </div>
      </div>

      @if (failed()) {
        <p class="m-0 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
          Your figures could not be loaded. Check your connection and use Refresh to try again.
        </p>
      }

      <!-- Headline tiles -->
      <section aria-label="Your applications at a glance" class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        @if (loading() && !loadedAt()) {
          @for (i of placeholders; track i) {
            <div class="h-24 animate-pulse rounded-lg bg-gray-100"></div>
          }
        } @else {
          <div class="rounded-lg border border-gray-200 bg-white p-4">
            <div class="text-xs font-semibold uppercase tracking-wider text-gray-500">Applications</div>
            <div class="mt-1 text-2xl font-bold text-gray-900">{{ applications().length | number }}</div>
            <div class="mt-0.5 text-xs text-gray-500">All you have made</div>
          </div>
          <div class="rounded-lg border border-gray-200 border-l-4 !border-l-blue-500 bg-white p-4">
            <div class="text-xs font-semibold uppercase tracking-wider text-gray-500">In progress</div>
            <div class="mt-1 text-2xl font-bold text-gray-900">{{ counts().inProgress | number }}</div>
            <div class="mt-0.5 text-xs text-gray-500">With staff</div>
          </div>
          <div class="rounded-lg border border-gray-200 border-l-4 !border-l-amber-500 bg-white p-4">
            <div class="text-xs font-semibold uppercase tracking-wider text-gray-500">Needs your action</div>
            <div class="mt-1 text-2xl font-bold text-gray-900">{{ counts().waiting | number }}</div>
            <div class="mt-0.5 text-xs text-gray-500">Sent back or awaiting payment</div>
          </div>
          <div class="rounded-lg border border-gray-200 border-l-4 !border-l-green-500 bg-white p-4">
            <div class="text-xs font-semibold uppercase tracking-wider text-gray-500">Completed</div>
            <div class="mt-1 text-2xl font-bold text-gray-900">{{ counts().done | number }}</div>
            <div class="mt-0.5 text-xs text-gray-500">Approved or finished</div>
          </div>
          <div class="rounded-lg border border-gray-200 bg-white p-4" [class]="outstanding().length ? 'border-l-4 !border-l-red-500' : ''">
            <div class="text-xs font-semibold uppercase tracking-wider text-gray-500">To pay</div>
            @if (dueByCurrency().length) {
              @for (due of dueByCurrency(); track due.currency) {
                <div class="mt-1 text-2xl font-bold text-gray-900">
                  {{ due.amount | number: '1.0-2' }}
                  <span class="text-sm font-semibold text-gray-500">{{ due.currency }}</span>
                </div>
              }
              <div class="mt-0.5 text-xs text-gray-500">
                {{ outstanding().length }} unpaid {{ outstanding().length === 1 ? 'bill' : 'bills' }}
              </div>
            } @else {
              <div class="mt-1 text-2xl font-bold text-gray-900">0</div>
              <div class="mt-0.5 text-xs text-gray-500">No unpaid bills</div>
            }
          </div>
        }
      </section>

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <!-- Unpaid bills -->
        <section class="rounded-lg border border-gray-200 bg-white p-4" aria-labelledby="dash-bills">
          <h2 id="dash-bills" class="m-0 text-sm font-semibold text-gray-900">Bills to pay</h2>
          <p class="m-0 mt-0.5 text-xs text-gray-500">Pay with the control number through any GePG channel.</p>
          @if (!outstanding().length) {
            <p class="m-0 mt-3 text-sm text-gray-500">{{ loading() ? 'Loading…' : 'You have no unpaid bills.' }}</p>
          } @else {
            <div class="mt-3 overflow-x-auto">
              <table class="w-full text-sm">
                <caption class="sr-only">Unpaid bills</caption>
                <thead>
                  <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                    <th scope="col" class="py-2 pr-3">Control No.</th>
                    <th scope="col" class="py-2 pr-3">For</th>
                    <th scope="col" class="py-2 pr-3 text-right">Due</th>
                    <th scope="col" class="py-2">Expires</th>
                  </tr>
                </thead>
                <tbody>
                  @for (bill of outstanding(); track bill.uid) {
                    <tr class="border-b border-gray-100 align-top">
                      <td class="py-2 pr-3">
                        @if (bill.controlNumber) {
                          <span class="font-mono font-semibold text-gray-900">{{ bill.controlNumber }}</span>
                        } @else {
                          <span class="text-gray-500">Waiting for GePG</span>
                        }
                      </td>
                      <td class="py-2 pr-3">
                        <a
                          class="font-medium text-primary hover:underline"
                          [routerLink]="['/portal/applications', bill.application.id]"
                        >
                          {{ bill.application.assignedNumber }}
                        </a>
                        <div class="text-xs text-gray-500">{{ label(bill.stepName) }}</div>
                      </td>
                      <td class="py-2 pr-3 text-right font-medium text-gray-900 whitespace-nowrap">
                        {{ bill.due | number: '1.2-2' }} {{ bill.currency || '' }}
                      </td>
                      <td class="py-2 text-gray-700 whitespace-nowrap">
                        {{ bill.expiresAt ? (bill.expiresAt | date: 'mediumDate') : '—' }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        <!-- Sent back to the applicant -->
        <section class="rounded-lg border border-gray-200 bg-white p-4" aria-labelledby="dash-action">
          <h2 id="dash-action" class="m-0 text-sm font-semibold text-gray-900">Waiting on you</h2>
          <p class="m-0 mt-0.5 text-xs text-gray-500">Applications sent back for correction or waiting for your payment.</p>
          @if (!waiting().length) {
            <p class="m-0 mt-3 text-sm text-gray-500">{{ loading() ? 'Loading…' : 'Nothing needs your action.' }}</p>
          } @else {
            <ul class="m-0 mt-3 flex list-none flex-col gap-2 p-0">
              @for (app of waiting(); track app.id) {
                <li>
                  <a
                    class="flex items-center justify-between gap-3 rounded-md border border-gray-100 px-3 py-2 hover:bg-gray-50"
                    [routerLink]="['/portal/applications', app.id]"
                  >
                    <span class="min-w-0">
                      <span class="block font-medium text-gray-900">{{ app.assignedNumber }}</span>
                      <span class="block truncate text-xs text-gray-500">{{ app.workflowDefinition?.name }}</span>
                    </span>
                    <span class="shrink-0 text-xs font-semibold" [class]="statusClass(app.status)">
                      {{ label(app.status) }}
                    </span>
                  </a>
                </li>
              }
            </ul>
          }
        </section>

        <!-- Recent applications -->
        <section class="rounded-lg border border-gray-200 bg-white p-4" aria-labelledby="dash-recent">
          <div class="flex items-baseline justify-between gap-2">
            <h2 id="dash-recent" class="m-0 text-sm font-semibold text-gray-900">Recent applications</h2>
            <a routerLink="/portal/applications" class="text-xs font-semibold text-primary hover:underline">View all</a>
          </div>
          @if (!recentApplications().length) {
            <p class="m-0 mt-3 text-sm text-gray-500">
              {{ loading() ? 'Loading…' : 'You have no applications yet. Use Apply for a service to make one.' }}
            </p>
          } @else {
            <ul class="m-0 mt-3 flex list-none flex-col gap-2 p-0">
              @for (app of recentApplications(); track app.id) {
                <li>
                  <a
                    class="flex items-center justify-between gap-3 rounded-md border border-gray-100 px-3 py-2 hover:bg-gray-50"
                    [routerLink]="['/portal/applications', app.id]"
                  >
                    <span class="min-w-0">
                      <span class="block font-medium text-gray-900">
                        {{ app.assignedNumber }}
                        <span class="font-normal text-gray-500">· {{ app.workflowDefinition?.name }}</span>
                      </span>
                      <span class="block text-xs text-gray-500">
                        Applied {{ app.createdAt | date: 'mediumDate' }}
                        @if (unitNames(app); as units) {
                          · {{ units }}
                        }
                      </span>
                    </span>
                    <span class="shrink-0 text-xs font-semibold" [class]="statusClass(app.status)">
                      {{ label(app.status) }}
                    </span>
                  </a>
                </li>
              }
            </ul>
          }
        </section>

        <!-- Recent complaints and feedback -->
        <section class="rounded-lg border border-gray-200 bg-white p-4" aria-labelledby="dash-feedback">
          <div class="flex items-baseline justify-between gap-2">
            <h2 id="dash-feedback" class="m-0 text-sm font-semibold text-gray-900">Complaints &amp; feedback</h2>
            <a routerLink="/portal/complaints" class="text-xs font-semibold text-primary hover:underline">View all</a>
          </div>
          @if (!recentFeedback().length) {
            <p class="m-0 mt-3 text-sm text-gray-500">{{ loading() ? 'Loading…' : 'You have sent nothing yet.' }}</p>
          } @else {
            <ul class="m-0 mt-3 flex list-none flex-col gap-2 p-0">
              @for (item of recentFeedback(); track item.id) {
                <li>
                  <a
                    class="flex items-center justify-between gap-3 rounded-md border border-gray-100 px-3 py-2 hover:bg-gray-50"
                    [routerLink]="['/portal/applications', item.id]"
                  >
                    <span class="min-w-0">
                      <span class="block font-medium text-gray-900">
                        {{ item.assignedNumber }}
                        <span class="font-normal text-gray-500">· {{ label(item.workflowDefinition?.applicationType) }}</span>
                      </span>
                      <span class="block truncate text-xs text-gray-500">{{ item.description }}</span>
                    </span>
                    <span class="shrink-0 text-xs font-semibold" [class]="statusClass(item.status)">
                      {{ label(item.status) }}
                    </span>
                  </a>
                </li>
              }
            </ul>
          }
        </section>
      </div>
    </div>
  `,
})
export class PortalDashboard extends BaseComponent implements OnInit {
  override title = 'Dashboard';

  readonly applications = signal<Application[]>([]);
  readonly feedback = signal<Application[]>([]);
  readonly bills = signal<OutstandingBill[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly loadedAt = signal<Date | null>(null);
  readonly placeholders = [1, 2, 3, 4, 5];

  private readonly user = toSignal(this.auth.user$, { initialValue: this.auth.user$.value });

  readonly greeting = computed(() => {
    const name = (this.user()?.firstName || this.user()?.name || '').trim();
    return name ? `Welcome back, ${name}` : 'Welcome to your portal';
  });

  readonly counts = computed(() => {
    const counts = { done: 0, refused: 0, waiting: 0, inProgress: 0 };
    for (const app of this.applications()) counts[statusGroup(app.status)]++;
    return counts;
  });

  readonly waiting = computed(() =>
    this.applications().filter((app) => statusGroup(app.status) === 'waiting'),
  );

  readonly recentApplications = computed(() => this.applications().slice(0, RECENT_APPLICATIONS));
  readonly recentFeedback = computed(() => this.feedback().slice(0, RECENT_FEEDBACK));

  /** Unpaid bills, the soonest to expire first. */
  readonly outstanding = computed(() =>
    [...this.bills()].sort((a, b) => (a.expiresAt ?? '9').localeCompare(b.expiresAt ?? '9')),
  );

  /** What is left to pay, one total per currency. */
  readonly dueByCurrency = computed(() => {
    const totals = new Map<string, number>();
    for (const bill of this.bills()) {
      const currency = bill.currency || 'TZS';
      totals.set(currency, (totals.get(currency) ?? 0) + bill.due);
    }
    return [...totals].map(([currency, amount]) => ({ currency, amount }));
  });

  protected readonly statusClass = statusClass;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const [applications, feedback] = await Promise.all([
        this.fetchApplications(false),
        this.fetchApplications(true),
      ]);
      this.applications.set(applications);
      this.feedback.set(feedback);
      this.bills.set(await this.fetchOutstandingBills(applications));
      this.loadedAt.set(new Date());
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  label(value?: string): string {
    return value ? String(getDisplayName(value)) : '';
  }

  unitNames(app: Application): string {
    return (app.linkedUnits ?? [])
      .map((unit) => unit?.name)
      .filter(Boolean)
      .join(', ');
  }

  private async fetchApplications(feedback: boolean): Promise<Application[]> {
    const list = await this.fs.fetch({
      query: MY_APPLICATIONS,
      variables: { feedback },
      list: true,
      fetchPolicy: 'network-only',
      showLoading: false,
      notifyError: false,
    });
    return Array.isArray(list) ? [...list].sort(newestFirst) : [];
  }

  /** The bills on each application that are neither paid nor void. */
  private async fetchOutstandingBills(applications: Application[]): Promise<OutstandingBill[]> {
    const perApplication = await Promise.all(
      applications.map(async (application) => {
        const list = await this.fs.fetch({
          query: MY_APPLICATION_BILLS,
          variables: { processUid: application.id },
          list: true,
          fetchPolicy: 'network-only',
          showLoading: false,
          notifyError: false,
        });
        const bills: ApplicationBill[] = Array.isArray(list) ? list : [];
        return bills
          .filter((bill) => !bill.paid && statusGroup(bill.status) !== 'refused')
          .map((bill) => ({
            ...bill,
            application,
            due: Number(bill.balance ?? (bill.amount ?? 0) - (bill.totalPaid ?? 0)),
          }))
          .filter((bill) => bill.due > 0);
      }),
    );
    return perApplication.flat();
  }
}
