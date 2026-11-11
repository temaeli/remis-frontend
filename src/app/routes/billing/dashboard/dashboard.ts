import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';

import { FetchService } from '@shared/fetch/fetch.service';

import {
  BILLING_DASHBOARD_REPORT,
  BillingReportPage,
  BillingReportRow,
  REPORT_MAX_PAGE_SIZE,
} from './billing-dashboard.graphql';
import { BillingOverview } from './billing-overview';
import { ModuleDashboardView } from '@shared/components/module-dashboard/module-dashboard';
import { MODULE_DASHBOARD_QUERIES } from '@shared/components/module-dashboard/module-dashboard.queries';

/**
 * How many report pages one visit reads, at the backend's largest page size.
 *
 * The report is one row per bill item and payment, so this is bills times
 * their lines — a couple of thousand rows is a few hundred bills. The
 * backend's function cannot count, and there is no aggregate query behind
 * billing, so the summary is computed from the rows themselves. When the
 * backend says a further page follows, the page says so rather than
 * presenting a window as the whole.
 */
const MAX_PAGES = 4;

/**
 * The billing module's landing page, for management.
 *
 * Read through `billItemsReport` (ROLE_VIEW_BILL_ITEMS_REPORT) because it is
 * the only query that carries a bill's latest status, its control number, its
 * expiry and what has been paid against it in one row. Everything the page
 * shows is derived from those rows in `billing-summary.ts`.
 */
@Component({
  selector: 'app-billing-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BillingOverview, ModuleDashboardView],
  host: { class: 'block min-h-full rounded-xl bg-white p-4 md:p-6' },
  template: `
    <header class="mb-4">
      <h1 class="m-0 text-2xl font-bold text-gray-900">Billing</h1>
      <p class="m-0 mt-1 text-sm text-gray-600">
        What has been billed, what has come in, and everything that needs a decision.
      </p>
    </header>
    <!-- module counters: this month, trends and status records, from the backend's billingDashboard -->
    <section aria-labelledby="billing-counters-heading" class="mb-6">
      <h2 id="billing-counters-heading" class="sr-only">Billing activity</h2>
      <app-module-dashboard [query]="countersQuery" />
    </section>
    <app-billing-overview
      [rows]="rows()"
      [loading]="loading()"
      [failed]="failed()"
      [partial]="partial()"
    />
  `,
})
export class BillingDashboard implements OnInit {
  private readonly fs = inject(FetchService);

  /** The backend counters shown above the report-based overview. */
  readonly countersQuery = MODULE_DASHBOARD_QUERIES.billing;

  readonly rows = signal<BillingReportRow[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  /** True when the backend says more rows follow than this read took. */
  readonly partial = signal(false);

  async ngOnInit(): Promise<void> {
    const rows: BillingReportRow[] = [];
    let hasNext = false;

    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const result: BillingReportPage | undefined = await this.fs.fetch({
          query: BILLING_DASHBOARD_REPORT,
          variables: { filter: {}, page, size: REPORT_MAX_PAGE_SIZE },
          showLoading: false,
          notifyError: false,
        });

        if (!Array.isArray(result?.rows)) {
          // The first page failing means nothing to show; a later one only
          // means the window is shorter than it could have been.
          if (page === 0) this.failed.set(true);
          else hasNext = true;
          break;
        }

        rows.push(...result.rows);
        hasNext = !!result.hasNext;
        if (!hasNext) break;
      }
    } catch {
      if (!rows.length) this.failed.set(true);
      else hasNext = true;
    } finally {
      this.rows.set(rows);
      this.partial.set(hasNext);
      this.loading.set(false);
    }
  }
}
