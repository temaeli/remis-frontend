import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { BaseComponent } from '@shared/components/base-componet/base-component';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { unitTypeLabel } from '@routes/settings/unit-types';
import {
  PublicBuildingView,
  PublicUnit,
  PublicUnitStatus,
  PublishedUnitsService,
} from '@routes/home/published-units';
import {
  APPLICATION_PROJECTS,
  APPLICATION_SERVICES,
  APPLICATION_UNIT_TYPES,
  APPLICATION_UNITS,
  ApplicationProject,
  ApplicationService,
  ApplicationUnit,
  ApplicationUnitTypeOption,
} from '../applications/apply-fields';
import { APPLICATION_UNIT_FEES, ApplicationFee, money } from '../applications/portal-application.shared';
import {
  APPLICATION_PROJECT_PICTURES,
  APPLICATION_UNIT_PICTURES,
  ApplicationPicture,
  SUBMIT_APPLICATION_FOR_UNIT,
  pictureSource,
} from './portal-projects.shared';

/** A building of the project: its open units, and its floors once read. */
interface ProjectBuilding {
  name: string;
  units: ApplicationUnit[];
  view?: PublicBuildingView | null;
}

/** One way to apply for the selected unit: a service, at one of its fees (or none needed). */
interface ApplyOffer {
  service: ApplicationService;
  fee: ApplicationFee | null;
}

const STATUS_META: Record<PublicUnitStatus, { label: string; cls: string }> = {
  AVAILABLE: { label: 'Available', cls: 'bg-green-100 text-green-900 border-green-400' },
  RESERVED: { label: 'Reserved', cls: 'bg-amber-100 text-amber-900 border-amber-400' },
  SOLD: { label: 'Sold', cls: 'bg-red-100 text-red-900 border-red-300' },
  OCCUPIED: { label: 'Occupied', cls: 'bg-blue-100 text-blue-900 border-blue-300' },
  NOT_OFFERED: { label: 'Not offered', cls: 'bg-gray-100 text-gray-600 border-gray-300' },
};

/**
 * One project, as an applicant previews it before applying: its pictures, its
 * house types, its buildings drawn floor by floor with each unit coloured by
 * where it stands, and a unit's details and pictures. A unit open for
 * applications offers one Apply per service and fee; Apply fills everything in,
 * the applicant adds a description and submits, and lands on their
 * applications.
 */
@Component({
  selector: 'app-portal-project',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent, MatIconModule, RouterLink, FormsModule],
  template: `
    <div class="size-full flex-1 flex flex-col gap-4 overflow-y-auto pb-6">
      <page-header [title]="pageTitle()" [subtitle]="subtitle" />

      <a class="self-start inline-flex items-center gap-1 text-sm font-semibold text-primary no-underline hover:underline" routerLink="..">
        <mat-icon class="!size-5 !text-[20px]" aria-hidden="true">arrow_back</mat-icon>
        All projects
      </a>

      @if (loading()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600" role="status">Loading the project…</p>
      } @else if (!project()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600" role="status">
          This project has no units open for applications now.
        </p>
      } @else {
        <!-- Pictures -->
        @if (pictures().length) {
          <section class="relative overflow-hidden rounded-2xl bg-gray-900" aria-label="Pictures of the project">
            <img class="block h-64 sm:h-80 w-full object-cover" [src]="pictures()[picture()]" [alt]="'Picture ' + (picture() + 1) + ' of ' + project()!.name" />
            @if (pictures().length > 1) {
              <button type="button" class="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/80 p-2" aria-label="Previous picture" (click)="step(-1)">
                <mat-icon aria-hidden="true">chevron_left</mat-icon>
              </button>
              <button type="button" class="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/80 p-2" aria-label="Next picture" (click)="step(1)">
                <mat-icon aria-hidden="true">chevron_right</mat-icon>
              </button>
              <p class="absolute bottom-2 right-3 m-0 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{{ picture() + 1 }} / {{ pictures().length }}</p>
            }
          </section>
        }

        <!-- House types -->
        <section class="rounded-2xl bg-white p-5 shadow-sm" aria-labelledby="types-heading">
          <h2 id="types-heading" class="m-0 mb-3 text-base font-semibold text-gray-900">House types</h2>
          <div class="flex flex-wrap gap-2" role="group" aria-label="Filter units by house type">
            <button type="button" class="rounded-full border px-3 py-1.5 text-sm" [class]="typeFilter() === null ? 'bg-primary text-white border-primary' : 'border-gray-300 text-gray-800'" [attr.aria-pressed]="typeFilter() === null" (click)="typeFilter.set(null)">
              All · {{ openUnits().length }}
            </button>
            @for (type of unitTypes(); track type.unitType) {
              <button type="button" class="rounded-full border px-3 py-1.5 text-sm" [class]="typeFilter() === type.unitType ? 'bg-primary text-white border-primary' : 'border-gray-300 text-gray-800'" [attr.aria-pressed]="typeFilter() === type.unitType" (click)="typeFilter.set(type.unitType)">
                {{ typeLabel(type.unitType) }} · {{ type.units }} free
              </button>
            }
          </div>
        </section>

        <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <!-- Buildings and units -->
          <section class="flex flex-col gap-4" aria-label="Buildings and units">
            <div class="flex flex-wrap gap-3 text-xs text-gray-700" aria-label="Legend">
              @for (s of statuses; track s) {
                <span class="inline-flex items-center gap-1"><span class="inline-block size-3 rounded border" [class]="meta[s].cls"></span>{{ meta[s].label }}</span>
              }
            </div>

            @for (building of buildings(); track building.name) {
              <article class="rounded-2xl bg-white p-5 shadow-sm">
                <h3 class="m-0 mb-3 text-base font-semibold text-gray-900">{{ building.name }}</h3>
                @if (building.view?.floors?.length) {
                  <div class="flex flex-col gap-2">
                    @for (floor of floorsTopDown(building.view!); track floor.uid) {
                      <div class="flex items-stretch gap-2">
                        <span class="w-20 shrink-0 self-center text-xs font-medium text-gray-600">{{ floor.name }}</span>
                        <div class="flex flex-wrap gap-2">
                          @for (cell of floor.units; track cell.uid) {
                            <button
                              type="button"
                              class="min-w-24 rounded-lg border-2 px-2 py-1.5 text-left text-xs"
                              [class]="meta[cell.status].cls + (selectedUid() === cell.uid ? ' ring-2 ring-primary ring-offset-1' : '') + (dimmed(cell.unitType) ? ' opacity-40' : '')"
                              [disabled]="!isOpen(cell.uid)"
                              [attr.aria-label]="cell.name + ', ' + meta[cell.status].label + (isOpen(cell.uid) ? ', open for applications' : '')"
                              (click)="select(cell.uid)"
                            >
                              <span class="block font-semibold">{{ cell.name }}</span>
                              <span class="block">{{ typeLabel(cell.unitType) }}</span>
                            </button>
                          }
                        </div>
                      </div>
                    }
                  </div>
                } @else {
                  <!-- No drawing for this building: its open units as a list. -->
                  <div class="flex flex-wrap gap-2">
                    @for (unit of building.units; track unit.id) {
                      <button type="button" class="min-w-24 rounded-lg border-2 px-2 py-1.5 text-left text-xs" [class]="meta.AVAILABLE.cls + (selectedUid() === unit.id ? ' ring-2 ring-primary ring-offset-1' : '') + (dimmed(unit.unitType) ? ' opacity-40' : '')" (click)="select(unit.id)">
                        <span class="block font-semibold">{{ unit.name }}</span>
                        <span class="block">{{ typeLabel(unit.unitType) }}</span>
                      </button>
                    }
                  </div>
                }
              </article>
            }
          </section>

          <!-- Unit preview and apply -->
          <aside class="rounded-2xl bg-white p-5 shadow-sm lg:sticky lg:top-0 self-start" aria-live="polite" aria-label="Selected unit">
            @if (selectedUnit(); as unit) {
              <h3 class="m-0 text-lg font-semibold text-gray-900">{{ unit.name }}</h3>
              <p class="m-0 mt-1 text-sm text-gray-600">{{ typeLabel(unit.unitType) }}{{ unit.assignedNumber ? ' · ' + unit.assignedNumber : '' }}</p>

              @if (unitPictures().length) {
                <div class="mt-3 flex gap-2 overflow-x-auto">
                  @for (src of unitPictures(); track $index) {
                    <img class="h-24 w-32 shrink-0 rounded-lg object-cover" [src]="src" [alt]="'Picture ' + ($index + 1) + ' of unit ' + unit.name" />
                  }
                </div>
              }

              <dl class="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                @if (detail()?.building) { <dt class="text-gray-500">Building</dt><dd class="m-0 text-gray-900">{{ detail()!.building }}</dd> }
                @if (detail()?.floor) { <dt class="text-gray-500">Floor</dt><dd class="m-0 text-gray-900">{{ detail()!.floor }}</dd> }
                @if (unit.area) { <dt class="text-gray-500">Area</dt><dd class="m-0 text-gray-900">{{ amount(unit.area) }} m²</dd> }
                @if (detail()?.netArea) { <dt class="text-gray-500">Net area</dt><dd class="m-0 text-gray-900">{{ amount(detail()!.netArea!) }} m²</dd> }
                @if (detail()?.grossArea) { <dt class="text-gray-500">Gross area</dt><dd class="m-0 text-gray-900">{{ amount(detail()!.grossArea!) }} m²</dd> }
              </dl>
              @if (detail()?.description) {
                <p class="mt-2 mb-0 text-sm text-gray-700">{{ detail()!.description }}</p>
              }

              @if (chosen(); as offer) {
                <!-- Apply: everything filled in; only the description to add. -->
                <form class="mt-4 flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary-50 p-4" (ngSubmit)="submit()">
                  <h4 class="m-0 text-sm font-semibold text-gray-900">Apply for {{ unit.name }}</h4>
                  <dl class="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    <dt class="text-gray-500">Project</dt><dd class="m-0">{{ project()!.name }}</dd>
                    <dt class="text-gray-500">Unit</dt><dd class="m-0">{{ unit.name }}</dd>
                    <dt class="text-gray-500">Service</dt><dd class="m-0">{{ offer.service.name }}</dd>
                    @if (offer.fee) {
                      <dt class="text-gray-500">Fee</dt><dd class="m-0">{{ offer.fee.name }}{{ offer.fee.amount != null ? ' — TZS ' + amount(offer.fee.amount) : '' }}</dd>
                    }
                  </dl>
                  <label class="flex flex-col gap-1 text-sm font-medium text-gray-800">
                    Description
                    <textarea class="rounded-lg border border-gray-300 bg-white p-2 text-sm" rows="3" name="description" required [(ngModel)]="description" placeholder="What you are applying for, in your own words"></textarea>
                  </label>
                  <div class="flex gap-2">
                    <button type="button" class="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm" (click)="chosen.set(null)">Cancel</button>
                    <button type="submit" class="flex-1 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" [disabled]="submitting() || !description.trim()">
                      {{ submitting() ? 'Submitting…' : 'Submit application' }}
                    </button>
                  </div>
                </form>
              } @else {
                <h4 class="mt-4 mb-2 text-sm font-semibold text-gray-900">Apply</h4>
                @if (offersLoading()) {
                  <p class="m-0 text-sm text-gray-600">Loading the services…</p>
                } @else if (!offers().length) {
                  <p class="m-0 text-sm text-gray-600">No service with a price is open for this unit yet. Please contact the office.</p>
                } @else {
                  <ul class="m-0 flex list-none flex-col gap-2 p-0">
                    @for (offer of offers(); track $index) {
                      <li class="flex items-center justify-between gap-2 rounded-lg border border-gray-200 p-2">
                        <span class="text-sm">
                          <b>{{ offer.service.name }}</b>
                          @if (offer.fee) {
                            <span class="block text-gray-700">{{ offer.fee.name }}{{ offer.fee.amount != null ? ' — TZS ' + amount(offer.fee.amount) : '' }}</span>
                          }
                        </span>
                        <button type="button" class="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white" (click)="chosen.set(offer)">Apply</button>
                      </li>
                    }
                  </ul>
                }
              }
            } @else {
              <p class="m-0 text-sm text-gray-600">Choose a green unit to see its details, pictures and price, and to apply.</p>
            }
          </aside>
        </div>
      }
    </div>
  `,
})
export class PortalProject extends BaseComponent implements OnInit {
  override subtitle = 'Preview the houses, then apply for a unit';

  private readonly published = inject(PublishedUnitsService);

  readonly meta = STATUS_META;
  readonly statuses = Object.keys(STATUS_META) as PublicUnitStatus[];

  readonly loading = signal(true);
  readonly project = signal<ApplicationProject | null>(null);
  readonly pageTitle = computed(() => this.project()?.name ?? 'Project');

  readonly pictures = signal<string[]>([]);
  readonly picture = signal(0);

  readonly unitTypes = signal<ApplicationUnitTypeOption[]>([]);
  readonly typeFilter = signal<string | null>(null);

  readonly openUnits = signal<ApplicationUnit[]>([]);
  readonly buildings = signal<ProjectBuilding[]>([]);
  private readonly publicByUid = signal<Map<string, PublicUnit>>(new Map());

  readonly selectedUid = signal<string | null>(null);
  readonly selectedUnit = computed(() => this.openUnits().find((u) => u.id === this.selectedUid()) ?? null);
  readonly detail = computed(() => (this.selectedUid() ? this.publicByUid().get(this.selectedUid()!) : undefined));
  readonly unitPictures = signal<string[]>([]);

  private services: ApplicationService[] = [];
  readonly offers = signal<ApplyOffer[]>([]);
  readonly offersLoading = signal(false);
  readonly chosen = signal<ApplyOffer | null>(null);
  description = '';
  readonly submitting = signal(false);

  readonly amount = money;

  typeLabel(type?: string | null): string {
    return type ? unitTypeLabel(type) : '';
  }

  async ngOnInit(): Promise<void> {
    const projectUid = this.route.snapshot.paramMap.get('id') ?? '';
    try {
      const [projects, types, units, services] = await Promise.all([
        this.fs.fetch({ query: APPLICATION_PROJECTS, list: true, fetchPolicy: 'network-only' }),
        this.fs.fetch({ query: APPLICATION_UNIT_TYPES, variables: { projectUid }, list: true, fetchPolicy: 'network-only' }),
        this.fs.fetch({ query: APPLICATION_UNITS, variables: { projectUid }, list: true, fetchPolicy: 'network-only' }),
        this.fs.fetch({ query: APPLICATION_SERVICES, variables: { feedback: false }, list: true }),
        this.published.load(),
      ]);
      const project = ((Array.isArray(projects) ? projects : []) as ApplicationProject[]).find((p) => p.id === projectUid);
      this.project.set(project ?? null);
      this.unitTypes.set(Array.isArray(types) ? types : []);
      this.openUnits.set(Array.isArray(units) ? units : []);
      this.services = ((Array.isArray(services) ? services : []) as ApplicationService[]).filter((s) => s.needsUnit);
      this.publicByUid.set(new Map(this.published.list().map((u) => [u.uid, u])));
    } finally {
      this.loading.set(false);
    }
    if (!this.project()) return;

    void this.loadPictures(projectUid);
    await this.loadBuildings();

    // A unit chosen on the home page (?unit=) opens selected.
    const wanted = this.route.snapshot.queryParamMap.get('unit');
    if (wanted && this.isOpen(wanted)) this.select(wanted);
  }

  isOpen(uid?: string | null): boolean {
    return !!uid && this.openUnits().some((u) => u.id === uid);
  }

  dimmed(unitType?: string | null): boolean {
    return this.typeFilter() !== null && unitType !== this.typeFilter();
  }

  floorsTopDown(view: PublicBuildingView) {
    return [...(view.floors ?? [])].reverse();
  }

  step(by: number): void {
    const n = this.pictures().length;
    this.picture.set((this.picture() + by + n) % n);
  }

  /** Shows the unit's details, pictures and the ways to apply for it. */
  select(uid: string): void {
    if (!this.isOpen(uid) || this.selectedUid() === uid) return;
    this.selectedUid.set(uid);
    this.chosen.set(null);
    this.description = '';
    this.unitPictures.set([]);
    void this.loadUnitPictures(uid);
    void this.loadOffers(uid);
  }

  async submit(): Promise<void> {
    const offer = this.chosen();
    const unit = this.selectedUnit();
    if (!offer || !unit || !this.description.trim() || this.submitting()) return;
    this.submitting.set(true);
    try {
      await this.fs.fetch({
        notify: true,
        mutation: SUBMIT_APPLICATION_FOR_UNIT,
        variables: {
          workflowDefinitionUid: offer.service.id,
          description: this.description.trim(),
          unitUid: unit.id,
          feeUid: offer.fee?.id ?? null,
        },
        successFn: () => void this.router.navigate(['/portal/applications']),
      });
    } finally {
      this.submitting.set(false);
    }
  }

  /** The project's open units grouped by building, each with its floors when they can be read. */
  private async loadBuildings(): Promise<void> {
    const byBuilding = new Map<string, ApplicationUnit[]>();
    for (const unit of this.openUnits()) {
      const name = this.publicByUid().get(unit.id)?.building || 'Other units';
      byBuilding.set(name, [...(byBuilding.get(name) ?? []), unit]);
    }
    const buildings: ProjectBuilding[] = [...byBuilding.entries()].map(([name, units]) => ({ name, units }));
    this.buildings.set(buildings);

    await Promise.all(
      buildings.map(async (building, i) => {
        // The drawing is read through a published unit of the building.
        const anchor = building.units.find((u) => this.publicByUid().has(u.id));
        if (!anchor) return;
        try {
          const view = await this.published.building(anchor.id);
          this.buildings.update((all) => all.map((b, j) => (j === i ? { ...b, view } : b)));
        } catch {
          // Shown as a list of its open units instead.
        }
      }),
    );
  }

  private async loadPictures(projectUid: string): Promise<void> {
    const list = await this.fs.fetch({
      query: APPLICATION_PROJECT_PICTURES,
      variables: { projectUid },
      list: true,
      notifyError: false,
      showLoading: false,
    });
    for (const p of (Array.isArray(list) ? list : []) as ApplicationPicture[]) {
      const src = await pictureSource(this.fs, p.filePath);
      if (src) this.pictures.update((all) => [...all, src]);
    }
  }

  private async loadUnitPictures(unitUid: string): Promise<void> {
    const list = await this.fs.fetch({
      query: APPLICATION_UNIT_PICTURES,
      variables: { unitUid },
      list: true,
      notifyError: false,
      showLoading: false,
    });
    for (const p of (Array.isArray(list) ? list : []) as ApplicationPicture[]) {
      const src = await pictureSource(this.fs, p.filePath);
      if (src && this.selectedUid() === unitUid) this.unitPictures.update((all) => [...all, src]);
    }
  }

  /**
   * One Apply per service and fee: the fees are the unit's for that service's
   * application type. A service that books the unit needs a fee; one that does
   * not is offered without.
   */
  private async loadOffers(unitUid: string): Promise<void> {
    this.offersLoading.set(true);
    this.offers.set([]);
    try {
      const perService = await Promise.all(
        this.services.map(async (service) => {
          const fees = (await this.fs.fetch({
            query: APPLICATION_UNIT_FEES,
            variables: { unitUid, applicationType: service.applicationType ?? null },
            list: true,
            notifyError: false,
            showLoading: false,
          })) as ApplicationFee[] | null;
          const list = Array.isArray(fees) ? fees : [];
          if (list.length) return list.map((fee) => ({ service, fee }));
          return service.booksUnit ? [] : [{ service, fee: null }];
        }),
      );
      if (this.selectedUid() === unitUid) this.offers.set(perService.flat());
    } finally {
      if (this.selectedUid() === unitUid) this.offersLoading.set(false);
    }
  }
}
