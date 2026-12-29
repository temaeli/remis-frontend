import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { DocumentNode } from 'graphql';
import { FetchService } from '@shared/fetch/fetch.service';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { DashboardBreakdown, DashboardSeries, DashboardTile, ModuleDashboard } from './module-dashboard.types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Tone = 'good' | 'warn' | 'bad';

const TONE_LABELS: Record<Tone, string> = {
  good: 'on track',
  warn: 'needs attention',
  bad: 'problem',
};

/** Tile tone glyphs, so the tone reads by shape and not by colour alone. */
const TONE_ICONS: Record<Tone, string> = {
  good: 'M5 12.5l4.5 4.5L19 7.5',
  warn: 'M12 6v7M12 18h.01',
  bad: 'M7 7l10 10M17 7L7 17',
};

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
  styleUrl: './module-dashboard.scss',
  template: `
    <div class="dash">
      <div class="dash-toolbar">
        <p class="dash-stamp" aria-live="polite">
          @if (loading()) {
            Loading the figures…
          } @else if (data()?.generatedAt) {
            <span class="dash-stamp-dot" aria-hidden="true"></span>
            Figures as of {{ data()!.generatedAt | date: 'medium' }}
          }
        </p>
        <button
          type="button"
          class="dash-refresh"
          [disabled]="loading()"
          (click)="load()"
        >
          <svg
            class="dash-refresh-icon"
            [class.is-spinning]="loading()"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
          </svg>
          Refresh
        </button>
      </div>

      @if (failed()) {
        <p class="dash-alert" role="alert">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7.5v5" />
            <path d="M12 16.5h.01" />
          </svg>
          <span>
            The figures could not be loaded. You may not have permission to see this dashboard, or
            the server is unreachable.
          </span>
        </p>
      }

      <!-- Headline tiles -->
      <section aria-label="Headline figures" class="dash-tiles">
        @if (loading() && !data()) {
          @for (i of placeholders; track i) {
            <div class="dash-skeleton" aria-hidden="true"></div>
          }
        }
        @for (tile of data()?.tiles ?? []; track tile.key) {
          <div class="dash-tile" [attr.data-tone]="tone(tile)">
            <div class="dash-tile-head">
              <span class="dash-tile-label">{{ tile.label }}</span>
              @if (tone(tile); as t) {
                <span class="dash-tone-badge" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="3"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    focusable="false"
                  >
                    <path [attr.d]="toneIcon(t)" />
                  </svg>
                </span>
                <span class="sr-only">({{ toneLabel(t) }})</span>
              }
            </div>
            <div class="dash-tile-value">
              {{ tile.value === null || tile.value === undefined ? '—' : (tile.value | number: '1.0-2') }}
              @if (tile.unit) {
                <span class="dash-tile-unit">{{ tile.unit }}</span>
              }
            </div>
            @if (tile.hint) {
              <div class="dash-tile-hint">{{ tile.hint }}</div>
            }
          </div>
        }
      </section>

      <div class="dash-panels">
        <!-- Trends -->
        @for (series of data()?.trends ?? []; track series.key) {
          <section class="dash-panel" [attr.aria-labelledby]="'trend-' + series.key">
            <header class="dash-panel-head">
              <h2 [id]="'trend-' + series.key" class="dash-panel-title">{{ series.title }}</h2>
            </header>
            @if (!total(series)) {
              <p class="dash-empty">Nothing in these months.</p>
            } @else {
              <div class="dash-chart" aria-hidden="true">
                <div class="dash-plot">
                  @for (point of series.points; track point.period) {
                    <div class="dash-col" [title]="month(point.period, true) + ': ' + point.count">
                      <div
                        class="dash-bar"
                        [class.is-zero]="!point.count"
                        [style.height.%]="height(series, point.count)"
                      >
                        <span class="dash-bar-value">{{ point.count | number }}</span>
                      </div>
                    </div>
                  }
                </div>
                <div class="dash-axis">
                  @for (point of series.points; track point.period) {
                    <span class="dash-axis-label">{{ month(point.period) }}</span>
                  }
                </div>
              </div>
            }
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
          <section class="dash-panel" [attr.aria-labelledby]="'breakdown-' + breakdown.key">
            <header class="dash-panel-head">
              <h2 [id]="'breakdown-' + breakdown.key" class="dash-panel-title">{{ breakdown.title }}</h2>
              @if (breakdown.note) {
                <p class="dash-panel-note">{{ breakdown.note }}</p>
              }
            </header>
            @if (!sorted(breakdown).length) {
              <p class="dash-empty">No records yet.</p>
            } @else {
              <table class="dash-breakdown">
                <caption class="sr-only">{{ breakdown.title }}</caption>
                <thead class="sr-only"><tr><th scope="col">Item</th><th scope="col">Count</th><th scope="col">Share</th></tr></thead>
                <tbody>
                  @for (slice of sorted(breakdown); track slice.key) {
                    <tr>
                      <th scope="row" class="dash-bd-label">{{ label(slice.label) }}</th>
                      <td class="dash-bd-meter">
                        <div class="dash-meter" aria-hidden="true">
                          <div class="dash-meter-fill" [style.width.%]="share(breakdown, slice.count, true)"></div>
                        </div>
                      </td>
                      <td class="dash-bd-figures">
                        <span class="dash-bd-count">{{ slice.count | number }}</span>
                        <span class="dash-bd-share">{{ share(breakdown, slice.count) | number: '1.0-0' }}%</span>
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

  /** A column's height as a share of the series' largest month. */
  height(series: DashboardSeries, count: number): number {
    const max = Math.max(0, ...series.points.map((p) => p.count));
    return max ? (count / max) * 100 : 0;
  }

  month(period: string, long = false): string {
    const [year, m] = period.split('-').map(Number);
    const name = MONTHS[(m ?? 1) - 1] ?? period;
    return long ? `${name} ${year}` : name;
  }

  /** The tile's accent, or null for a neutral tile. */
  tone(tile: DashboardTile): Tone | null {
    return tile.tone === 'good' || tile.tone === 'warn' || tile.tone === 'bad' ? tile.tone : null;
  }

  toneLabel(tone: Tone): string {
    return TONE_LABELS[tone];
  }

  toneIcon(tone: Tone): string {
    return TONE_ICONS[tone];
  }
}
