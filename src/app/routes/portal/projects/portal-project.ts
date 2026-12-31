import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { BuildingViewComponent } from '@shared/components/building-view/building-view.component';
import { NoContentComponent } from '@shared/components/no-content/no-content.component';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { ToggleButton, ToggleButtonsComponent } from '@shared/components/toggle-buttons/toggle-buttons.component';
import { unitTypeLabel } from '@routes/settings/unit-types';
import {
  BUYING_TYPES,
  HIRE_PURCHASE_TYPES,
  buysAtUnitPrice,
  salePrice,
  unitCanBeBought,
  unitCanBeHirePurchased,
  unitCanBeLeased,
  unitLeaseRent,
  unitOfferSummary,
} from '@routes/settings/unit-offers';
import { PublicFloorUnit, PublicUnit, PublishedUnitsService } from '@routes/home/published-units';
import {
  APPLICATION_PROJECTS,
  APPLICATION_SERVICES,
  APPLICATION_UNIT_TYPES,
  APPLICATION_UNITS,
  ApplicationProject,
  ApplicationService,
  ApplicationUnit,
  ApplicationUnitTypeOption,
  feeLabel,
} from '../applications/apply-fields';
import { APPLICATION_UNIT_FEES, ApplicationFee, money } from '../applications/portal-application.shared';
import { MY_BUSINESS_NAMES } from '../profile/profile.graphql';
import {
  HIRE_PURCHASE_SCHEDULE_PREVIEW,
  HirePurchaseSchedule,
  HirePurchaseScheduleComponent,
} from '@shared/components/hire-purchase-schedule/hire-purchase-schedule.component';
import {
  APPLICATION_PROJECT_PICTURES,
  APPLICATION_UNIT_PICTURES,
  ApplicationPicture,
  SUBMIT_APPLICATION_FOR_UNIT,
  pictureSource,
} from './portal-projects.shared';

/** A building of the project with units open for applications. */
interface ProjectBuilding {
  name: string;
  units: ApplicationUnit[];
  /** A published unit of it: the building view is opened through one. */
  anchor?: string;
}

/**
 * One way to apply for the chosen unit: a service, at one of its fees (or none
 * needed), or, buying a unit offered for sale, at the unit's own sales amount and
 * deposit, shown as {@code price}.
 */
interface ApplyOffer {
  service: ApplicationService;
  fee: ApplicationFee | null;
  price?: string;
}

interface ApplicantBusinessName {
  uid: string;
  name: string;
}

const ALL = '__all__';

/**
 * One project, as an applicant previews it before applying, in the system's
 * own components: its pictures, its house types and buildings as toggle
 * buttons, and each building in the shared building view (the home page's
 * elevation, floor plan and unit record). Apply on an open unit lists one
 * Apply per service and fee; choosing one fills everything in, the applicant
 * adds a description and submits, and lands on their applications.
 */
@Component({
  selector: 'app-portal-project',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeaderComponent,
    ToggleButtonsComponent,
    BuildingViewComponent,
    NoContentComponent,
    HirePurchaseScheduleComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    FormsModule,
  ],
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-6">
      <page-header [title]="pageTitle()" [subtitle]="subtitle" [actionButtons]="actionButtons" />

      @if (loading()) {
        <no-content label="Loading the project…" icon="apartment" [slim]="true" />
      } @else if (!project()) {
        <no-content label="This project has no units open for applications now." icon="apartment" />
      } @else {
        <!-- Pictures of the project -->
        @if (pictures().length) {
          <section class="relative overflow-hidden rounded-lg bg-gray-900" aria-label="Pictures of the project">
            <img class="block h-64 sm:h-80 w-full object-cover" [src]="pictures()[picture()]" [alt]="'Picture ' + (picture() + 1) + ' of ' + project()!.name" />
            @if (pictures().length > 1) {
              <button mat-mini-fab class="!absolute left-3 top-1/2 -translate-y-1/2" aria-label="Previous picture" (click)="step(-1)">
                <mat-icon>chevron_left</mat-icon>
              </button>
              <button mat-mini-fab class="!absolute right-3 top-1/2 -translate-y-1/2" aria-label="Next picture" (click)="step(1)">
                <mat-icon>chevron_right</mat-icon>
              </button>
              <p class="absolute bottom-2 right-3 m-0 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{{ picture() + 1 }} / {{ pictures().length }}</p>
            }
          </section>
        }

        <!-- House types, then buildings -->
        <section class="rounded-lg bg-white p-3 flex flex-col gap-2" aria-label="Choose a house type and a building">
          <h2 class="m-0 text-xs font-semibold uppercase text-gray-600">House types</h2>
          <toggle-buttons
            class="inline-flex flex-wrap self-start max-w-full"
            [toggleButtons]="typeButtons()"
            [initialValue]="typeFilter()"
            (value)="chooseType($event)"
          />
          <h2 class="m-0 mt-2 text-xs font-semibold uppercase text-gray-600">Buildings</h2>
          @if (shownBuildings().length) {
            <toggle-buttons
              class="inline-flex flex-wrap self-start max-w-full"
              [toggleButtons]="buildingButtons()"
              [initialValue]="buildingName()"
              (value)="chooseBuilding($event)"
            />
          } @else {
            <p class="m-0 text-sm text-gray-600">No building has a unit of this type open.</p>
          }
        </section>

        <!-- The building, as on the home page -->
        @if (building(); as b) {
          @if (b.anchor) {
            <app-building-view
              [unitUid]="b.anchor"
              [buildingName]="b.name"
              [canApply]="canApply"
              applyLabel="Apply for this unit →"
              (apply)="chooseUnit($event.uid)"
            />
          } @else {
            <!-- Not drawable (none of its units is published): its open units. -->
            <section class="rounded-lg bg-white p-3 flex flex-col gap-2">
              <h2 class="m-0 text-sm font-semibold text-gray-900">{{ b.name }}</h2>
              <toggle-buttons
                class="inline-flex flex-wrap self-start max-w-full"
                [toggleButtons]="unitButtons(b)"
                (value)="chooseUnit($event)"
              />
            </section>
          }
        }

        <!-- Apply for the chosen unit -->
        @if (chosenUnit(); as unit) {
          <section class="rounded-lg bg-white p-4 flex flex-col gap-3" aria-live="polite" [attr.aria-label]="'Apply for unit ' + unit.name">
            <div>
              <h2 class="m-0 text-base font-semibold text-gray-900">Apply for unit {{ unit.name }}</h2>
              <p class="m-0 text-sm text-gray-600">{{ typeLabel(unit.unitType) }}{{ unit.assignedNumber ? ' · ' + unit.assignedNumber : '' }}</p>
              @if (offerSummary(unit); as offered) {
                <p class="m-0 text-sm font-medium text-gray-900">{{ offered }}</p>
              }
            </div>

            @if (unitPictures().length) {
              <div class="flex gap-2 overflow-x-auto">
                @for (src of unitPictures(); track $index) {
                  <img class="h-24 w-32 shrink-0 rounded object-cover" [src]="src" [alt]="'Picture ' + ($index + 1) + ' of unit ' + unit.name" />
                }
              </div>
            }

            @if (chosen(); as offer) {
              <form class="flex flex-col gap-3" (ngSubmit)="submit()">
                <dl class="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt class="text-gray-500">Project</dt><dd class="m-0">{{ project()!.name }}</dd>
                  <dt class="text-gray-500">Unit</dt><dd class="m-0">{{ unit.name }}</dd>
                  <dt class="text-gray-500">Service</dt><dd class="m-0">{{ offer.service.name }}</dd>
                  @if (offer.fee) {
                    <dt class="text-gray-500">Fee</dt><dd class="m-0">{{ offerFee(offer) }}</dd>
                  }
                  @if (offer.price) {
                    <dt class="text-gray-500">Price</dt><dd class="m-0">{{ offer.price }}</dd>
                  }
                </dl>
                @if (offer.service.applicationType === 'LEASE') {
                  <fieldset class="grid grid-cols-1 gap-3 rounded border border-gray-200 p-3 sm:grid-cols-2">
                    <legend class="px-1 text-sm font-semibold text-gray-700">Lease details</legend>
                    <label class="flex flex-col gap-1 text-sm text-gray-700">
                      Tenant type
                      <select class="rounded border border-gray-300 p-2" name="tenantType" required [(ngModel)]="tenantType">
                        <option value="INDIVIDUAL">Individual</option>
                        <option value="ORGANIZATION">Organization</option>
                      </select>
                    </label>
                    @if (tenantType === 'ORGANIZATION') {
                      <label class="flex flex-col gap-1 text-sm text-gray-700">
                        Organization
                        <select class="rounded border border-gray-300 p-2" name="tenantBusinessNameUid" required [(ngModel)]="tenantBusinessNameUid">
                          <option value="" disabled>Select an organization</option>
                          @for (business of businessNames; track business.uid) {
                            <option [value]="business.uid">{{ business.name }}</option>
                          }
                        </select>
                      </label>
                    }
                    <label class="flex flex-col gap-1 text-sm text-gray-700 sm:col-span-2">
                      Intended use
                      <textarea class="rounded border border-gray-300 p-2" rows="3" name="intendedUse" required maxlength="500" [(ngModel)]="intendedUse"></textarea>
                    </label>
                    <label class="flex flex-col gap-1 text-sm text-gray-700">
                      Lease start
                      <input class="rounded border border-gray-300 p-2" type="date" name="leaseStart" required [(ngModel)]="leaseStart" />
                    </label>
                    <label class="flex flex-col gap-1 text-sm text-gray-700">
                      Lease end
                      <input class="rounded border border-gray-300 p-2" type="date" name="leaseEnd" required [min]="leaseStart" [(ngModel)]="leaseEnd" />
                    </label>
                    <label class="flex flex-col gap-1 text-sm text-gray-700">
                      Monthly rent (TZS)
                      @if (unitRent(unit) !== null) {
                        <!-- Offered for a normal lease: the unit's own rent, not typed. -->
                        <input class="rounded border border-gray-300 bg-gray-100 p-2" type="number" name="monthlyRent" readonly [ngModel]="unitRent(unit)" />
                        <span class="text-xs text-gray-600">Set on the unit</span>
                      } @else {
                        <input class="rounded border border-gray-300 p-2" type="number" name="monthlyRent" required min="0.01" step="0.01" [(ngModel)]="monthlyRent" />
                      }
                    </label>
                    <label class="flex flex-col gap-1 text-sm text-gray-700">
                      Security deposit (TZS)
                      <input class="rounded border border-gray-300 p-2" type="number" name="securityDeposit" required min="0" step="0.01" [(ngModel)]="securityDeposit" />
                    </label>
                    <label class="flex flex-col gap-1 text-sm text-gray-700">
                      Annual rent escalation (%)
                      <input class="rounded border border-gray-300 p-2" type="number" name="escalationPercent" min="0" step="0.0001" [(ngModel)]="escalationPercent" />
                    </label>
                    <label class="flex flex-col gap-1 text-sm text-gray-700">
                      Rent billing frequency
                      <select class="rounded border border-gray-300 p-2" name="billingFrequency" required [(ngModel)]="billingFrequency">
                        <option value="MONTHLY">Monthly</option>
                        <option value="QUARTERLY">Quarterly</option>
                        <option value="SEMI_ANNUAL">Semi-annual</option>
                        <option value="ANNUAL">Annual</option>
                      </select>
                    </label>
                  </fieldset>
                }
                @if (isHirePurchase(offer)) {
                  <label class="flex flex-col gap-1 text-sm text-gray-700">
                    Monthly installments
                    <input class="rounded border border-gray-300 p-2" type="number" name="installmentMonths" required min="1" max="360" step="1" [(ngModel)]="installmentMonths" (ngModelChange)="monthsChanged($event)" />
                    <span class="text-xs text-gray-600">How many months to pay the rest of the price in, after the down payment (1 to 360)</span>
                  </label>
                  <!-- The amortization schedule (no interest), shown before the application is submitted. -->
                  <section class="flex flex-col gap-2 rounded border border-gray-200 p-3" aria-labelledby="schedule-heading" aria-live="polite">
                    <h3 id="schedule-heading" class="m-0 text-sm font-semibold text-gray-800">Payment schedule</h3>
                    @if (scheduleLoading()) {
                      <p class="m-0 text-sm text-gray-600" role="status">Working out the schedule…</p>
                    } @else if (scheduleProblem(); as problem) {
                      <p class="m-0 text-sm text-red-700" role="alert">{{ problem }}</p>
                    } @else if (schedule(); as s) {
                      <app-hire-purchase-schedule [schedule]="s" />
                    } @else {
                      <p class="m-0 text-sm text-gray-600">
                        Enter the months to see every payment, from the down payment to the last installment, before you submit.
                      </p>
                    }
                  </section>
                }
                <mat-form-field appearance="outline" class="w-full">
                  <mat-label>Description</mat-label>
                  <textarea matInput rows="3" name="description" required [(ngModel)]="description" placeholder="What you are applying for, in your own words"></textarea>
                </mat-form-field>
                <div class="flex flex-wrap gap-2 justify-end">
                  <button mat-stroked-button type="button" (click)="clearOffer()">Back</button>
                  <button mat-flat-button color="primary" type="submit" [disabled]="submitting() || !description.trim() || (isHirePurchase(offer) && !schedule())">
                    {{ submitting() ? 'Submitting…' : 'Submit application' }}
                  </button>
                </div>
              </form>
            } @else if (offersLoading()) {
              <p class="m-0 text-sm text-gray-600" role="status">Loading the services…</p>
            } @else if (!offers().length) {
              <no-content label="No service with a price is open for this unit yet. Please contact the office." icon="info" [slim]="true" />
            } @else {
              <ul class="m-0 p-0 list-none flex flex-col gap-2">
                @for (offer of offers(); track $index) {
                  <li class="flex flex-wrap items-center justify-between gap-2 rounded border border-gray-200 p-3">
                    <span class="text-sm">
                      <b>{{ offer.service.name }}</b>
                      @if (offer.fee) {
                        <span class="block text-gray-700">{{ offerFee(offer) }}</span>
                      }
                      @if (offer.price) {
                        <span class="block text-gray-700">{{ offer.price }}</span>
                      }
                    </span>
                    <button mat-flat-button color="primary" type="button" (click)="chooseOffer(offer)">Apply</button>
                  </li>
                }
              </ul>
            }
          </section>
        }
      }
    </div>
  `,
})
export class PortalProject extends BaseComponent implements OnInit {
  override subtitle = 'Preview the houses, then apply for a unit';

  private readonly published = inject(PublishedUnitsService);
  private readonly host = inject(ElementRef<HTMLElement>);

  override actionButtons: ActionButton[] = [
    {
      icon: 'arrow_back',
      label: 'All projects',
      click: () => void this.router.navigate(['/portal/projects']),
    },
  ];

  readonly loading = signal(true);
  readonly project = signal<ApplicationProject | null>(null);
  readonly pageTitle = computed(() => this.project()?.name ?? 'Project');

  readonly pictures = signal<string[]>([]);
  readonly picture = signal(0);

  private readonly unitTypes = signal<ApplicationUnitTypeOption[]>([]);
  readonly typeFilter = signal<string>(ALL);

  private readonly openUnits = signal<ApplicationUnit[]>([]);
  private readonly publicByUid = signal<Map<string, PublicUnit>>(new Map());
  private readonly buildings = signal<ProjectBuilding[]>([]);
  readonly buildingName = signal<string | null>(null);

  readonly chosenUid = signal<string | null>(null);
  readonly chosenUnit = computed(() => this.openUnits().find((u) => u.id === this.chosenUid()) ?? null);
  readonly unitPictures = signal<string[]>([]);

  private services: ApplicationService[] = [];
  readonly offers = signal<ApplyOffer[]>([]);
  readonly offersLoading = signal(false);
  readonly chosen = signal<ApplyOffer | null>(null);
  description = '';
  businessNames: ApplicantBusinessName[] = [];
  tenantType: 'INDIVIDUAL' | 'ORGANIZATION' = 'INDIVIDUAL';
  tenantBusinessNameUid = '';
  intendedUse = '';
  leaseStart = '';
  leaseEnd = '';
  monthlyRent: number | null = null;
  /** On hire purchase: the months the rest of the price is paid in. */
  installmentMonths: number | null = null;
  /** On hire purchase: the schedule the months typed give, worked out as they are typed; null until then. */
  readonly schedule = signal<HirePurchaseSchedule | null>(null);
  readonly scheduleProblem = signal<string | null>(null);
  readonly scheduleLoading = signal(false);
  private scheduleTimer: ReturnType<typeof setTimeout> | undefined;
  /** Counts the schedule requests, so an answer for months since changed is dropped. */
  private scheduleRequest = 0;
  securityDeposit: number | null = null;
  escalationPercent: number | null = null;
  billingFrequency = 'MONTHLY';
  readonly submitting = signal(false);

  /** Only this applicant's open units can be applied for from the view. */
  readonly canApply = (unit: PublicFloorUnit): boolean => this.isOpen(unit.uid);

  readonly typeButtons = computed<ToggleButton[]>(() => [
    { value: ALL, label: `All · ${this.openUnits().length}`, hideIcon: true },
    ...this.unitTypes().map((t) => ({
      value: t.unitType,
      label: `${unitTypeLabel(t.unitType)} · ${t.units} free`,
      hideIcon: true,
    })),
  ]);

  /** The buildings with an open unit of the chosen type. */
  readonly shownBuildings = computed<ProjectBuilding[]>(() => {
    const type = this.typeFilter();
    return this.buildings()
      .map((b) => {
        const units = type === ALL ? b.units : b.units.filter((u) => u.unitType === type);
        return { ...b, units, anchor: units.find((u) => this.publicByUid().has(u.id))?.id };
      })
      .filter((b) => b.units.length);
  });

  readonly buildingButtons = computed<ToggleButton[]>(() =>
    this.shownBuildings().map((b) => ({
      value: b.name,
      label: `${b.name} · ${b.units.length} open`,
      hideIcon: true,
    })),
  );

  readonly building = computed<ProjectBuilding | null>(
    () => this.shownBuildings().find((b) => b.name === this.buildingName()) ?? this.shownBuildings()[0] ?? null,
  );

  typeLabel(type?: string | null): string {
    return type ? unitTypeLabel(type) : '';
  }

  offerFee(offer: ApplyOffer): string {
    const fee = offer.fee;
    if (!fee) return '';
    return feeLabel(fee, this.isHirePurchase(offer));
  }

  /** Whether the offer buys the unit on hire purchase (V107): it then asks for the months. */
  isHirePurchase(offer: ApplyOffer): boolean {
    return HIRE_PURCHASE_TYPES.includes(offer.service.applicationType ?? '');
  }

  unitButtons(b: ProjectBuilding): ToggleButton[] {
    return b.units.map((u) => ({
      value: u.id,
      label: `${u.name}${u.assignedNumber ? ` (${u.assignedNumber})` : ''} · ${unitTypeLabel(u.unitType ?? '')}`,
      hideIcon: true,
    }));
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
      this.project.set(((Array.isArray(projects) ? projects : []) as ApplicationProject[]).find((p) => p.id === projectUid) ?? null);
      this.unitTypes.set(Array.isArray(types) ? types : []);
      this.openUnits.set(Array.isArray(units) ? units : []);
      this.services = ((Array.isArray(services) ? services : []) as ApplicationService[]).filter((s) => s.needsUnit);
      this.publicByUid.set(new Map(this.published.list().map((u) => [u.uid, u])));
      this.buildings.set(this.groupByBuilding());
    } finally {
      this.loading.set(false);
    }
    if (!this.project()) return;

    if (this.services.some((service) => service.applicationType === 'LEASE')) void this.loadBusinessNames();
    void this.loadPictures(projectUid);

    // A unit chosen on the home page (?unit=) opens on its building, chosen.
    const wanted = this.route.snapshot.queryParamMap.get('unit');
    if (wanted && this.isOpen(wanted)) {
      this.buildingName.set(this.publicByUid().get(wanted)?.building || 'Other units');
      this.chooseUnit(wanted);
    }
  }

  isOpen(uid?: string | null): boolean {
    return !!uid && this.openUnits().some((u) => u.id === uid);
  }

  chooseType(value: string): void {
    this.typeFilter.set(value ?? ALL);
    this.buildingName.set(null);
  }

  chooseBuilding(name: string): void {
    this.buildingName.set(name);
  }

  step(by: number): void {
    const n = this.pictures().length;
    this.picture.set((this.picture() + by + n) % n);
  }

  /** The unit to apply for: its pictures and the ways to apply for it, then into view. */
  chooseUnit(uid: string): void {
    if (!this.isOpen(uid)) return;
    if (this.chosenUid() !== uid) {
      this.chosenUid.set(uid);
      this.chosen.set(null);
      this.description = '';
      this.unitPictures.set([]);
      void this.loadUnitPictures(uid);
      void this.loadOffers(uid);
    }
    queueMicrotask(() =>
      this.host.nativeElement.querySelector('[aria-live="polite"][aria-label^="Apply for unit"]')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      }),
    );
  }

  chooseOffer(offer: ApplyOffer): void {
    this.resetLeaseDetails();
    this.description = '';
    this.chosen.set(offer);
  }

  /**
   * On hire purchase: works out the amortization schedule for the months typed, a moment after the typing stops,
   * so the applicant sees every payment before submitting. Nothing is saved.
   */
  monthsChanged(months: number | null): void {
    clearTimeout(this.scheduleTimer);
    const request = ++this.scheduleRequest;
    this.schedule.set(null);
    this.scheduleProblem.set(null);
    this.scheduleLoading.set(false);
    const offer = this.chosen();
    const unit = this.chosenUnit();
    if (!offer || !unit || !this.isHirePurchase(offer) || months == null || String(months) === '') return;
    const value = Number(months);
    if (!Number.isInteger(value) || value < 1 || value > 360) {
      this.scheduleProblem.set('Give the months as a whole number from 1 to 360');
      return;
    }
    this.scheduleLoading.set(true);
    this.scheduleTimer = setTimeout(() => void this.loadSchedule(request, unit.id, offer.fee?.id ?? null, value), 400);
  }

  private async loadSchedule(request: number, unitUid: string, feeUid: string | null, months: number): Promise<void> {
    try {
      const res = await this.fs.fetch({
        query: HIRE_PURCHASE_SCHEDULE_PREVIEW,
        variables: { unitUid, feeUid, installmentMonths: months },
        mapData: false,
        notifyError: false,
        showLoading: false,
        fetchPolicy: 'network-only',
      });
      if (request !== this.scheduleRequest) return;
      if (res?.data?.rows?.length) this.schedule.set(res.data);
      else this.scheduleProblem.set(res?.message || 'The schedule could not be worked out. Please try again.');
    } finally {
      if (request === this.scheduleRequest) this.scheduleLoading.set(false);
    }
  }

  /** "For Sale · TZS 85,000,000 · deposit TZS 8,500,000": the unit's market setting, empty while not set. */
  offerSummary(unit: ApplicationUnit): string {
    return unitOfferSummary(unit);
  }

  /** The rent a lease of the unit must use, when it is offered for a normal lease; otherwise null. */
  unitRent(unit: ApplicationUnit): number | null {
    return unitLeaseRent(unit);
  }

  clearOffer(): void {
    this.chosen.set(null);
    this.monthsChanged(null);
  }

  async submit(): Promise<void> {
    const offer = this.chosen();
    const unit = this.chosenUnit();
    if (!offer || !unit || !this.description.trim() || this.submitting()) return;
    // On hire purchase the applicant submits only once they have seen the schedule for the months they chose.
    if (this.isHirePurchase(offer) && this.schedule()?.installmentMonths !== Number(this.installmentMonths)) return;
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
          installmentMonths: this.isHirePurchase(offer) ? this.installmentMonths : null,
          leaseDetails: offer.service.applicationType === 'LEASE' ? {
            unitUid: unit.id,
            tenantBusinessNameUid: this.tenantType === 'ORGANIZATION' ? this.tenantBusinessNameUid : null,
            intendedUse: this.intendedUse.trim(),
            leaseStart: this.leaseStart,
            leaseEnd: this.leaseEnd,
            // A unit offered for a normal lease is let at its own rent.
            monthlyRent: unitLeaseRent(unit) ?? this.monthlyRent,
            securityDeposit: this.securityDeposit,
            escalationPercent: this.escalationPercent,
            billingFrequency: this.billingFrequency,
          } : null,
        },
        successFn: () => void this.router.navigate(['/portal/applications']),
      });
    } finally {
      this.submitting.set(false);
    }
  }

  private resetLeaseDetails(): void {
    this.tenantType = 'INDIVIDUAL';
    this.tenantBusinessNameUid = '';
    this.intendedUse = '';
    this.leaseStart = '';
    this.leaseEnd = '';
    this.monthlyRent = null;
    this.installmentMonths = null;
    this.monthsChanged(null);
    this.securityDeposit = null;
    this.escalationPercent = null;
    this.billingFrequency = 'MONTHLY';
  }

  private async loadBusinessNames(): Promise<void> {
    try {
      const list = await this.fs.fetch({
        query: MY_BUSINESS_NAMES,
        list: true,
        notifyError: false,
        showLoading: false,
      });
      this.businessNames = (Array.isArray(list) ? list : []) as ApplicantBusinessName[];
    } catch {
      this.businessNames = [];
    }
  }

  /** The project's open units grouped by building, named as the public listing names them. */
  private groupByBuilding(): ProjectBuilding[] {
    const byBuilding = new Map<string, ApplicationUnit[]>();
    for (const unit of this.openUnits()) {
      const name = this.publicByUid().get(unit.id)?.building || 'Other units';
      byBuilding.set(name, [...(byBuilding.get(name) ?? []), unit]);
    }
    return [...byBuilding.entries()].map(([name, units]) => ({ name, units }));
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
      if (src && this.chosenUid() === unitUid) this.unitPictures.update((all) => [...all, src]);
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
    // A unit for sale or on a hire purchase lease is not let on a normal lease,
    // so Lease is not offered for it; one on a lease is not bought outright, so
    // Buy is not offered for it. Hire purchase is offered only for a unit on a
    // hire purchase lease or with no setting. The backend refuses each too.
    const unit = this.openUnits().find((u) => u.id === unitUid);
    const services = this.services.filter(
      (service) => (service.applicationType !== 'LEASE' || unitCanBeLeased(unit))
        && (!BUYING_TYPES.includes(service.applicationType ?? '') || unitCanBeBought(unit))
        && (!HIRE_PURCHASE_TYPES.includes(service.applicationType ?? '') || unitCanBeHirePurchased(unit)),
    );
    try {
      const perService = await Promise.all(
        services.map(async (service): Promise<ApplyOffer[]> => {
          // Bought at the unit's own price: no fee is chosen.
          if (buysAtUnitPrice(service.applicationType, unit)) {
            return [{ service, fee: null, price: salePrice(unit?.saleAmount, unit?.securityDepositAmount) }];
          }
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
      if (this.chosenUid() === unitUid) this.offers.set(perService.flat());
    } finally {
      if (this.chosenUid() === unitUid) this.offersLoading.set(false);
    }
  }
}
