import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { DocumentNode } from 'graphql';
import { FetchService } from '@shared/fetch/fetch.service';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { DashboardBreakdown, DashboardSeries, DashboardTile, ModuleDashboard } from './module-dashboard.types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * One module's dashboard: the counts its backend dashboard query returns, laid
 * out as headline tiles, a bar per breakdown (largest first, with its share)
 * and a column per month for each trend. Every chart is also a table for
 * screen readers.
 *
 * The page gives it the query; nothing here is module specific.
 */
@Component({
  selector: 'app-module-dashboard',
  imports: [DatePipe, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="m-0 text-xs text-gray-500" aria-live="polite">
          @if (loading()) {
            Loading the figures…
          } @else if (data()?.generatedAt) {
            Figures as of {{ data()!.generatedAt | date: 'medium' }}
          }
        </p>
        <button
          type="button"
          class="rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          [disabled]="loading()"
          (click)="load()"
        >
          Refresh
        </button>
      </div>

      @if (failed()) {
        <p class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
          The figures could not be loaded. You may not have permission to see this dashboard, or the server is
          unreachable.
        </p>
      }

      <!-- Headline tiles -->
      <section aria-label="Headline figures" class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        @if (loading() && !data()) {
          @for (i of placeholders; track i) {
            <div class="h-24 animate-pulse rounded-lg bg-gray-100"></div>
          }
        }
        @for (tile of data()?.tiles ?? []; track tile.key) {
          <div class="rounded-lg border border-gray-200 bg-white p-4" [class]="accent(tile)">
            <div class="text-xs font-semibold uppercase tracking-wider text-gray-500">{{ tile.label }}</div>
            <div class="mt-1 text-2xl font-bold text-gray-900">
              {{ tile.value === null || tile.value === undefined ? '—' : (tile.value | number: '1.0-2') }}
              @if (tile.unit) {
                <span class="text-sm font-semibold text-gray-500">{{ tile.unit }}</span>
              }
            </div>
            @if (tile.hint) {
              <div class="mt-0.5 text-xs text-gray-500">{{ tile.hint }}</div>
            }
          </div>
        }
      </section>

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <!-- Trends -->
        @for (series of data()?.trends ?? []; track series.key) {
          <section class="rounded-lg border border-gray-200 bg-white p-4" [attr.aria-labelledby]="'trend-' + series.key">
            <h2 [id]="'trend-' + series.key" class="m-0 mb-3 text-sm font-semibold text-gray-900">{{ series.title }}</h2>
            @if (!total(series)) {
              <p class="m-0 text-sm text-gray-500">Nothing in these months.</p>
            }
            <div class="flex h-40 items-end gap-2" aria-hidden="true">
              @for (point of series.points; track point.period) {
                <div class="flex h-full flex-1 flex-col items-center justify-end gap-1" [title]="month(point.period) + ': ' + point.count">
                  <span class="text-xs font-semibold text-gray-700">{{ point.count | number }}</span>
                  <div
                    class="w-full max-w-12 rounded-t bg-primary"
                    [style.height.%]="height(series, point.count)"
                    [style.min-height.px]="point.count ? 2 : 0"
                  ></div>
                  <span class="text-[11px] text-gray-500">{{ month(point.period) }}</span>
                </div>
              }
            </div>
            <table class="sr-only">
              <caption>{{ series.title }}, by month</caption>
              <thead><tr><th scope="col">Month</th><th scope="col">Count</th></tr></thead>
              <tbody>
                @for (point of series.points; track point.period) {
                  <tr><td>{{ month(point.period, true) }}</td><td>{{ point.count }}</td></tr>
                }
              </tbody>
            </table>
          </section>
        }

        <!-- Breakdowns -->
        @for (breakdown of data()?.breakdowns ?? []; track breakdown.key) {
          <section class="rounded-lg border border-gray-200 bg-white p-4" [attr.aria-labelledby]="'breakdown-' + breakdown.key">
            <h2 [id]="'breakdown-' + breakdown.key" class="m-0 text-sm font-semibold text-gray-900">{{ breakdown.title }}</h2>
            @if (breakdown.note) {
              <p class="m-0 mt-0.5 text-xs text-gray-500">{{ breakdown.note }}</p>
            }
            @if (!sorted(breakdown).length) {
              <p class="m-0 mt-3 text-sm text-gray-500">No records yet.</p>
            } @else {
              <table class="mt-3 w-full text-sm">
                <caption class="sr-only">{{ breakdown.title }}</caption>
                <thead class="sr-only"><tr><th scope="col">Item</th><th scope="col">Count</th><th scope="col">Share</th></tr></thead>
                <tbody>
                  @for (slice of sorted(breakdown); track slice.key) {
                    <tr>
                      <th scope="row" class="w-2/5 py-1 pr-3 text-left font-normal text-gray-700">{{ label(slice.label) }}</th>
                      <td class="py-1 pr-3">
                        <div class="h-2.5 w-full rounded-full bg-gray-100" aria-hidden="true">
                          <div class="h-2.5 rounded-full bg-primary" [style.width.%]="share(breakdown, slice.count, true)"></div>
                        </div>
                      </td>
                      <td class="w-24 py-1 text-right whitespace-nowrap text-gray-900">
                        <span class="font-semibold">{{ slice.count | number }}</span>
                        <span class="ml-1 text-xs text-gray-500">{{ share(breakdown, slice.count) | number: '1.0-0' }}%</span>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </section>
        }
      </div>
    </div>
  `,
})
export class ModuleDashboardView {
  private readonly fs = inject(FetchService);

  /** The module's dashboard query; it must select MODULE_DASHBOARD_FIELDS. */
  readonly query = input.required<DocumentNode>();

  readonly data = signal<ModuleDashboard | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly placeholders = [1, 2, 3, 4];

  private readonly maxByBreakdown = computed(() => {
    const max = new Map<string, number>();
    for (const b of this.data()?.breakdowns ?? []) {
      max.set(b.key, Math.max(0, ...b.slices.map((s) => s.count)));
    }
    return max;
  });

  constructor() {
    effect(() => {
      this.query();
      void this.load();
    });
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const result = await this.fs.fetch({
        query: this.query(),
        fetchPolicy: 'network-only',
        showLoading: false,
        notifyError: false,
      });
      if (result && Array.isArray(result.tiles)) {
        this.data.set(result as ModuleDashboard);
      } else {
        this.failed.set(true);
      }
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  label(value: string): string {
    return /^[A-Z0-9_]+$/.test(value) ? (getDisplayName(value) as string) : value;
  }

  /** Non-zero slices, largest first. */
  sorted(breakdown: DashboardBreakdown) {
    return breakdown.slices.filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
  }

  /** A slice's share of the breakdown's total, or (forBar) of its largest slice. */
  share(breakdown: DashboardBreakdown, count: number, forBar = false): number {
    if (forBar) {
      const max = this.maxByBreakdown().get(breakdown.key) ?? 0;
      return max ? (count / max) * 100 : 0;
    }
    const total = breakdown.slices.reduce((sum, s) => sum + s.count, 0);
    return total ? (count / total) * 100 : 0;
  }

  total(series: DashboardSeries): number {
    return series.points.reduce((sum, p) => sum + p.count, 0);
  }

  height(series: DashboardSeries, count: number): number {
    const max = Math.max(0, ...series.points.map((p) => p.count));
    return max ? (count / max) * 85 : 0;
  }

  month(period: string, long = false): string {
    const [year, m] = period.split('-').map(Number);
    const name = MONTHS[(m ?? 1) - 1] ?? period;
    return long ? `${name} ${year}` : name;
  }

  accent(tile: DashboardTile): string {
    switch (tile.tone) {
      case 'good':
        return 'border-l-4 !border-l-green-500';
      case 'warn':
        return 'border-l-4 !border-l-amber-500';
      case 'bad':
        return 'border-l-4 !border-l-red-500';
      default:
        return '';
    }
  }
}
