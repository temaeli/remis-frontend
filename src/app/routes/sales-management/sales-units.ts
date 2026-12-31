import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { HasPermissionDirective } from '@shared/directives/has-permission.directive';
import { Lookup } from '@shared/lookup';
import { unitTypeLabel } from '@routes/settings/unit-types';
import { OFFER_LOCKED_STATUSES, openUnitOfferForm } from '@routes/unit-management/unit-actions';
import { SALES_UNITS, SaleUnit, downloadCsv, saleLabel, stageClass, tzs } from './sales.shared';

/**
 * Every unit that can be sold (all but those offered for a normal lease): its Sale / Lease Setting and price, the
 * fees it can be bought for with their down payment, its status and who is buying it. Sale / Lease Setting is the
 * same form as on the unit's page in Unit Management, under the same rules.
 */
@Component({
  selector: 'app-sales-units',
  imports: [PageHeaderComponent, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-4">
      <page-header [title]="'Units for Sale'" [subtitle]="subtitle" />

      <div class="shrink-0 rounded-lg bg-white p-4 flex flex-wrap items-center gap-3">
        <label class="flex items-center gap-2 text-sm text-gray-700">
          Status
          <select class="rounded-md border border-gray-300 px-2 py-1.5 text-sm" [value]="status()" (change)="status.set($any($event.target).value)">
            <option value="">All</option>
            @for (s of statuses(); track s) {
              <option [value]="s">{{ label(s) || 'No status yet' }}</option>
            }
          </select>
        </label>
        <label class="flex-1 min-w-48">
          <span class="sr-only">Search units</span>
          <input type="search" class="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            placeholder="Search by unit, building, project or customer" [value]="search()" (input)="search.set($any($event.target).value)" />
        </label>
        <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="exportCsv()">
          <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">download</mat-icon> CSV
        </button>
        <button type="button" class="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-50" (click)="load()">
          <mat-icon class="!w-4 !h-4 !text-base" aria-hidden="true">refresh</mat-icon> Refresh
        </button>
      </div>

      <div class="shrink-0 rounded-lg bg-white">
        @if (loading()) {
          <p class="p-6 text-sm text-gray-600" role="status">Loading units…</p>
        } @else if (!rows().length) {
          <p class="p-6 text-sm text-gray-600">No units found.</p>
        } @else {
          <div class="overflow-x-auto p-4">
            <table class="w-full text-sm">
              <caption class="sr-only">Units that can be sold</caption>
              <thead>
                <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                  <th scope="col" class="py-2 pr-3">Unit</th>
                  <th scope="col" class="py-2 pr-3">Project</th>
                  <th scope="col" class="py-2 pr-3">Status</th>
                  <th scope="col" class="py-2 pr-3">Offered as</th>
                  <th scope="col" class="py-2 pr-3">Fees (down payment)</th>
                  <th scope="col" class="py-2 pr-3">Buyer</th>
                  <th scope="col" class="py-2 pr-3"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (u of rows(); track u.id) {
                  <tr class="border-b border-gray-100 align-top">
                    <td class="py-3 pr-3">
                      <span class="font-medium text-gray-900">{{ u.name }}</span>
                      <span class="block text-xs text-gray-500">{{ typeLabel(u.unitType) }}{{ u.assignedNumber ? ' · ' + u.assignedNumber : '' }}</span>
                    </td>
                    <td class="py-3 pr-3 text-gray-900">
                      {{ u.projectName || '—' }}
                      @if (u.buildingName) { <span class="block text-xs text-gray-500">{{ u.buildingName }}</span> }
                    </td>
                    <td class="py-3 pr-3 whitespace-nowrap">{{ label(u.status) || 'No status yet' }}</td>
                    <td class="py-3 pr-3">
                      {{ u.offerType ? label(u.offerType) : 'No setting (bought for a fee)' }}
                      @if (u.offerType === 'FOR_SALE') {
                        <span class="block text-xs text-gray-500">TZS {{ money(u.saleAmount) }} · deposit TZS {{ money(u.securityDepositAmount) }}</span>
                      }
                    </td>
                    <td class="py-3 pr-3">
                      @for (f of u.fees ?? []; track f.id) {
                        <span class="block whitespace-nowrap">{{ f.name }}: TZS {{ money(f.amount) }}{{ f.downPaymentPercent != null ? ' (' + f.downPaymentPercent + '% down)' : '' }}</span>
                      } @empty {
                        <span class="text-gray-500">—</span>
                      }
                    </td>
                    <td class="py-3 pr-3">
                      @if (u.applicationId) {
                        <a class="text-primary hover:underline" [href]="'#'" (click)="$event.preventDefault(); openApplication(u)">{{ u.applicationNumber }}</a>
                        <span class="block text-xs text-gray-500">{{ u.customerName }}</span>
                        <span class="rounded px-1.5 py-0.5 text-xs {{ stageClass(u.saleStage) }}">{{ label(u.saleStage) }}</span>
                      } @else {
                        <span class="text-gray-500">—</span>
                      }
                    </td>
                    <td class="py-3 pr-3 whitespace-nowrap text-right">
                      @if (canSet && !locked(u)) {
                        <button type="button" class="rounded-md px-2 py-1 text-sm font-medium text-primary hover:bg-primary-50" (click)="setOffer(u)">
                          Sale / Lease Setting
                        </button>
                      }
                      <a class="ml-1 rounded-md px-2 py-1 text-sm text-gray-700 hover:bg-gray-100" [href]="'#'" (click)="$event.preventDefault(); openUnit(u)">Open unit</a>
                    </td>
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
export class SalesUnits extends BaseComponent implements OnInit {
  override subtitle = 'Every unit that can be sold: its setting, price, fees and down payment, and who is buying it';

  readonly all = signal<SaleUnit[]>([]);
  readonly loading = signal(true);
  readonly status = signal('');
  readonly search = signal('');
  readonly canSet = HasPermissionDirective.hasPermission(['ROLE_UPDATE_UNIT']);

  readonly statuses = computed(() => [...new Set(this.all().map((u) => u.status ?? ''))].sort());
  readonly rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.all()
      .filter((u) => !this.status() || (u.status ?? '') === this.status())
      .filter((u) => !term || [u.name, u.assignedNumber, u.buildingName, u.projectName, u.customerName, u.applicationNumber]
        .some((text) => (text ?? '').toLowerCase().includes(term)));
  });

  readonly label = saleLabel;
  readonly stageClass = stageClass;
  readonly money = tzs;

  typeLabel(type?: string | null): string {
    return type ? unitTypeLabel(type) : '';
  }

  /** Reserved or sold: its setting is kept as it is (the backend refuses a change too). */
  locked(u: SaleUnit): boolean {
    return OFFER_LOCKED_STATUSES.includes(u.status ?? '');
  }

  setOffer(u: SaleUnit): void {
    openUnitOfferForm(this, u as unknown as Lookup, () => void this.load());
  }

  openUnit(u: SaleUnit): void {
    void this.router.navigate(['/unit-management/units', u.id]);
  }

  openApplication(u: SaleUnit): void {
    void this.router.navigate(['..', 'applications', u.applicationId], { relativeTo: this.route });
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const list = await this.fs.fetch({ query: SALES_UNITS, list: true, fetchPolicy: 'network-only' });
      this.all.set(Array.isArray(list) ? list : []);
    } finally {
      this.loading.set(false);
    }
  }

  exportCsv(): void {
    downloadCsv('units-for-sale.csv',
      ['Unit', 'Number', 'Type', 'Building', 'Project', 'Status', 'Offered as', 'Sale amount', 'Security deposit',
        'Fees', 'Application', 'Customer', 'Sale stage'],
      this.rows().map((u) => [u.name, u.assignedNumber, this.typeLabel(u.unitType), u.buildingName, u.projectName,
        saleLabel(u.status), u.offerType ? saleLabel(u.offerType) : 'No setting', u.saleAmount, u.securityDepositAmount,
        (u.fees ?? []).map((f) => `${f.name} ${f.amount}${f.downPaymentPercent != null ? ` (${f.downPaymentPercent}% down)` : ''}`).join('; '),
        u.applicationNumber, u.customerName, saleLabel(u.saleStage)]));
  }
}
