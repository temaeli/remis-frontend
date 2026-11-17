import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatIcon } from '@angular/material/icon';
import { SettingsService } from '@core/settings/settings.service';
import { AuthService } from '@routes/auth/auth.service';
import { dateText } from '@routes/unit-management/inspection/date-text';

import {
  PublicBuildingView,
  PublicFloor,
  PublicFloorUnit,
  PublicUnit,
  PublicUnitFee,
  PublicUnitStatus,
  PublishedUnitsService,
  rememberUnitToApplyFor,
} from './published-units';
import { unitTypeLabel } from '@routes/settings/unit-types';

interface UnitLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How each status of the building view is drawn and named. */
const UNIT_STATUS_META: Record<PublicUnitStatus, { cls: string; pill: string; label: string }> = {
  AVAILABLE: { cls: 'u-avail', pill: 'st-avail', label: 'Available' },
  RESERVED: { cls: 'u-resv', pill: 'st-resv', label: 'Reserved' },
  SOLD: { cls: 'u-sold', pill: 'st-sold', label: 'Sold' },
  OCCUPIED: { cls: 'u-occ', pill: 'st-occ', label: 'Occupied' },
  NOT_OFFERED: { cls: 'u-off', pill: 'st-off', label: 'Not offered' },
};

/** One storey drawn on the 340x230 elevation, base floor at the bottom. */
interface StoreyShape {
  floor: PublicFloor;
  y: number;
  h: number;
  code: string;
  hasSubject: boolean;
  available: number;
}

/** One unit drawn on a floor plan. */
interface UnitCell extends UnitLayout {
  unit: PublicFloorUnit;
}

interface FloorPlan {
  height: number;
  cells: UnitCell[];
}

const ELEVATION_GROUND = 206;
const ELEVATION_HEIGHT = 150;
const PLAN_WIDTH = 320;
const PLAN_MARGIN = 8;
const PLAN_GAP = 10;
const CELL_HEIGHT = 82;

const STATUS_META = {
  avail: { cls: 'u-avail', pill: 'st-avail', label: 'Available' },
  resv: { cls: 'u-resv', pill: 'st-resv', label: 'Reserved' },
  sold: { cls: 'u-sold', pill: 'st-sold', label: 'Sold' },
} as const;

interface NeighborPlot {
  id: string;
  code: string;
  status: 'avail' | 'resv' | 'sold';
  use: string;
  distance: string;
  frontage: string;
}

// Layout on the 340x240 neighbourhood-map viewBox — road strip runs along the bottom.
const NEIGHBOR_LAYOUT: UnitLayout[] = [
  { x: 8, y: 8, w: 100, h: 90 },
  { x: 118, y: 8, w: 100, h: 90 },
  { x: 228, y: 8, w: 104, h: 90 },
  { x: 8, y: 108, w: 100, h: 87 },
  { x: 228, y: 108, w: 104, h: 87 },
];

const SUBJECT_LAYOUT: UnitLayout = { x: 118, y: 108, w: 100, h: 87 };

const NEIGHBOR_PLOTS: NeighborPlot[] = [
  {
    id: 'n1',
    code: '04814',
    status: 'avail',
    use: 'Residential Plot',
    distance: '42m NW',
    frontage: '15m',
  },
  {
    id: 'n2',
    code: '04818',
    status: 'sold',
    use: 'Residential Plot',
    distance: '18m N',
    frontage: '14m',
  },
  {
    id: 'n3',
    code: '04822',
    status: 'resv',
    use: 'Commercial Plot',
    distance: '46m NE',
    frontage: '18m',
  },
  {
    id: 'n4',
    code: '04826',
    status: 'avail',
    use: 'Residential Plot',
    distance: '15m W',
    frontage: '14m',
  },
  {
    id: 'n5',
    code: '04833',
    status: 'sold',
    use: 'Residential Plot',
    distance: '16m E',
    frontage: '15m',
  },
];

@Component({
  selector: 'app-home',
  imports: [RouterLink, AsyncPipe, MatIcon],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home implements AfterViewInit, OnDestroy {
  private el: ElementRef<HTMLElement> = inject(ElementRef);
  private observers: IntersectionObserver[] = [];

  st = inject(SettingsService);

  readonly statusMeta = STATUS_META;
  readonly neighborPlots = NEIGHBOR_PLOTS;
  readonly neighborLayout = NEIGHBOR_LAYOUT;
  readonly subjectLayout = SUBJECT_LAYOUT;

  showNeighborhood = signal(false);
  selectedNeighbor = signal<NeighborPlot | null>(null);

  /** The units on the market, live from REMIS: what the office has published. */
  readonly units = inject(PublishedUnitsService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  constructor() {
    void this.units.load();
  }

  /** Building, then floor: "Mwongozo Block C · Level 2". */
  placeOf(unit: PublicUnit): string {
    return [unit.building, unit.floor].filter(Boolean).join(' · ');
  }

  /** The cheapest fee set on the unit, or that the price is on request. */
  priceOf(unit: PublicUnit): string {
    const cheapest = unit.fees?.find((fee) => fee.amount != null);
    if (!cheapest) return 'On request';
    const amount = 'TZS ' + Number(cheapest.amount).toLocaleString('en-US');
    return (unit.fees?.length ?? 0) > 1 ? `From ${amount}` : amount;
  }

  listedOn(when: string): string {
    return dateText(when, 'mediumDate');
  }

  /**
   * Apply for the unit. An applicant who is signed in goes straight to the
   * application with the unit chosen; anyone else signs in (or registers) first,
   * and the unit is kept until they are in.
   */
  apply(unit: { uid: string }): void {
    rememberUnitToApplyFor(unit.uid);
    if (this.auth.userType() === 'external') {
      void this.router.navigate(['/portal/applications'], { queryParams: { unit: unit.uid } });
    } else {
      void this.router.navigateByUrl('/auth/login');
    }
  }

  // ---- Look inside: the building of a published unit, floor by floor ----

  readonly unitStatusMeta = UNIT_STATUS_META;
  readonly unitTypeLabel = unitTypeLabel;
  readonly unitStatuses = Object.keys(UNIT_STATUS_META) as PublicUnitStatus[];

  /** The listing the view was opened from. */
  readonly viewing = signal<PublicUnit | null>(null);
  readonly building = signal<PublicBuildingView | null>(null);
  readonly buildingLoading = signal(false);
  readonly buildingFailed = signal(false);
  readonly selectedFloorUid = signal<string | null>(null);
  readonly selectedUnitUid = signal<string | null>(null);

  /** The storeys, drawn bottom up on the elevation. */
  readonly storeys = computed<StoreyShape[]>(() => {
    const floors = this.building()?.floors ?? [];
    if (!floors.length) return [];
    const h = Math.min(30, ELEVATION_HEIGHT / floors.length);
    return floors.map((floor, i) => ({
      floor,
      y: ELEVATION_GROUND - (i + 1) * h,
      h,
      code: this.floorCode(floor, i),
      hasSubject: floor.units.some((u) => u.subject),
      available: floor.units.filter((u) => u.status === 'AVAILABLE').length,
    }));
  });

  /** The top of the building, where the roof sits. */
  readonly roofY = computed(() => {
    const top = this.storeys().at(-1);
    return top ? top.y : ELEVATION_GROUND - 30;
  });

  readonly selectedFloor = computed<PublicFloor | null>(() => {
    const uid = this.selectedFloorUid();
    return this.building()?.floors.find((f) => f.uid === uid) ?? null;
  });

  readonly selectedFloorUnit = computed<PublicFloorUnit | null>(() => {
    const uid = this.selectedUnitUid();
    return this.selectedFloor()?.units.find((u) => u.uid === uid) ?? null;
  });

  /** The selected floor's units laid out in a grid around the plan. */
  readonly floorPlan = computed<FloorPlan>(() => {
    const units = this.selectedFloor()?.units ?? [];
    const n = units.length;
    const cols = n <= 2 ? Math.max(n, 1) : n <= 4 ? 2 : n <= 9 ? 3 : 4;
    const rows = Math.max(1, Math.ceil(n / cols));
    const w = (PLAN_WIDTH - 2 * PLAN_MARGIN - 2 * 6 - (cols - 1) * PLAN_GAP) / cols;
    const cells = units.map((unit, i) => ({
      unit,
      x: PLAN_MARGIN + 6 + (i % cols) * (w + PLAN_GAP),
      y: PLAN_MARGIN + 6 + Math.floor(i / cols) * (CELL_HEIGHT + PLAN_GAP),
      w,
      h: CELL_HEIGHT,
    }));
    return { height: 2 * (PLAN_MARGIN + 6) + rows * CELL_HEIGHT + (rows - 1) * PLAN_GAP, cells };
  });

  /** Opens the building of the unit, at its floor, with the unit chosen. */
  async view(unit: PublicUnit): Promise<void> {
    this.viewing.set(unit);
    this.building.set(null);
    this.buildingFailed.set(false);
    this.buildingLoading.set(true);
    this.selectedFloorUid.set(null);
    this.selectedUnitUid.set(null);
    this.scrollTo('#unitView');
    try {
      const building = await this.units.building(unit.uid);
      if (this.viewing()?.uid !== unit.uid) return;
      this.building.set(building);
      const floor =
        building.floors.find((f) => f.units.some((u) => u.subject)) ?? building.floors[0];
      this.selectedFloorUid.set(floor?.uid ?? null);
      this.selectedUnitUid.set(floor?.units.find((u) => u.subject)?.uid ?? null);
    } catch {
      if (this.viewing()?.uid === unit.uid) this.buildingFailed.set(true);
    } finally {
      if (this.viewing()?.uid === unit.uid) this.buildingLoading.set(false);
    }
  }

  closeView(): void {
    const uid = this.viewing()?.uid;
    this.viewing.set(null);
    this.building.set(null);
    if (uid) this.scrollTo('#units');
  }

  openStorey(floor: PublicFloor): void {
    this.selectedFloorUid.set(floor.uid);
    this.selectedUnitUid.set(floor.units.find((u) => u.subject)?.uid ?? null);
  }

  onStoreyKey(event: KeyboardEvent, floor: PublicFloor): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openStorey(floor);
    }
  }

  selectFloorUnit(unit: PublicFloorUnit): void {
    this.selectedUnitUid.set(unit.uid);
  }

  onUnitKey(event: KeyboardEvent, unit: PublicFloorUnit): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectFloorUnit(unit);
    }
  }

  /** How many of the floor's units stand at each status, for its heading. */
  floorSummary(floor: PublicFloor): string {
    const available = floor.units.filter((u) => u.status === 'AVAILABLE').length;
    const units = `${floor.units.length} unit${floor.units.length === 1 ? '' : 's'}`;
    return available ? `${units} · ${available} available` : units;
  }

  /** A short label on the elevation: the floor's number, or GF / L1 / L2 … */
  floorCode(floor: PublicFloor, index: number): string {
    const number = floor.assignedNumber?.trim();
    if (number && number.length <= 4) return number;
    if (floor.baseFloor && index === 0) return 'GF';
    return 'L' + (this.building()?.floors[0]?.baseFloor ? index : index + 1);
  }

  /** The first letters of a unit's name, to fit on its cell. */
  cellLabel(unit: PublicFloorUnit, width: number): string {
    const label = unit.assignedNumber?.trim() || unit.name;
    const fits = Math.max(3, Math.floor((width - 16) / 8));
    return label.length > fits ? label.slice(0, fits - 1) + '…' : label;
  }

  feePrice(fees: PublicUnitFee[] | null | undefined): string {
    return this.priceOf({ uid: '', name: '', fees });
  }

  feeNames(fees: PublicUnitFee[] | null | undefined): string {
    return (fees ?? []).map((f) => f.name).filter(Boolean).join(', ') || '—';
  }

  area(value: number | null | undefined): string {
    return value == null ? '—' : `${Number(value).toLocaleString('en-US')} m²`;
  }

  private scrollTo(selector: string): void {
    queueMicrotask(() => {
      this.el.nativeElement.querySelector(selector)?.scrollIntoView({
        behavior: this.prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
    });
  }

  openNeighborhood(): void {
    this.showNeighborhood.set(true);
    queueMicrotask(() => {
      this.el.nativeElement
        .querySelector('#nbhdPanel')
        ?.scrollIntoView({
          behavior: this.prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'nearest',
        });
    });
  }

  closeNeighborhood(): void {
    this.showNeighborhood.set(false);
    this.selectedNeighbor.set(null);
  }

  onDeedKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openNeighborhood();
    }
  }

  selectNeighborPlot(plot: NeighborPlot): void {
    this.selectedNeighbor.set(plot);
  }

  onNeighborKey(event: KeyboardEvent, plot: NeighborPlot): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectNeighborPlot(plot);
    }
  }

  toggleTheme(): void {
    const theme = this.st.settings$.value.theme === 'dark' ? 'light' : 'dark';
    this.st.setSettings({ theme });
  }

  private prefersReducedMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  ngAfterViewInit(): void {
    const root = this.el.nativeElement;
    const rm = this.prefersReducedMotion();

    const revealIo = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            revealIo.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    root.querySelectorAll('.reveal').forEach((elx) => revealIo.observe(elx));
    this.observers.push(revealIo);

    const seal = root.querySelector('#seal');
    if (rm) {
      seal?.classList.add('stamped');
    } else {
      const parcel = root.querySelector<SVGSVGElement>('#parcel');
      if (parcel) {
        parcel.querySelectorAll('polygon').forEach((p) => {
          const len = this.geometryLength(p, 700);
          (p as unknown as SVGElement).style.setProperty('--len', String(len));
        });
        setTimeout(() => parcel.classList.add('go'), 350);
      }
      setTimeout(() => seal?.classList.add('stamped'), 1650);
    }

    const setLen = (elx: Element) => {
      elx.querySelectorAll('rect, path, line').forEach((s) => {
        const len = this.geometryLength(s, 500);
        (s as unknown as SVGElement).style.setProperty('--l', String(len));
      });
    };
    const drawIo = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            if (!rm) setLen(entry.target);
            entry.target.classList.add('go');
            drawIo.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.35 },
    );
    ['bldg', 'plan'].forEach((id) => {
      const elx = root.querySelector('#' + id);
      if (elx) drawIo.observe(elx);
    });
    this.observers.push(drawIo);

    const ledger = root.querySelector('#ledger');
    const ledgerIo = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.querySelectorAll('.ledger-row').forEach((r, i) => {
              (r as HTMLElement).style.animationDelay = i * 0.14 + 's';
              r.classList.add('in');
            });
            ledgerIo.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.3 },
    );
    if (ledger) ledgerIo.observe(ledger);
    this.observers.push(ledgerIo);

    const countIo = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const target = entry.target as HTMLElement;
          if (!entry.isIntersecting) return;
          const to = Number(target.dataset['to']);
          if (rm) {
            target.textContent = String(to);
            countIo.unobserve(target);
            return;
          }
          let cur = 0;
          const step = Math.max(1, Math.round(to / 40));
          const timer = setInterval(() => {
            cur += step;
            if (cur >= to) {
              cur = to;
              clearInterval(timer);
            }
            target.textContent = String(cur);
          }, 26);
          countIo.unobserve(target);
        });
      },
      { threshold: 0.6 },
    );
    root.querySelectorAll('.count').forEach((c) => countIo.observe(c));
    this.observers.push(countIo);
  }

  private geometryLength(node: Element, fallback: number): number {
    try {
      const geom = node as unknown as { getTotalLength?: () => number };
      return typeof geom.getTotalLength === 'function' ? geom.getTotalLength() : fallback;
    } catch {
      return fallback;
    }
  }

  ngOnDestroy(): void {
    this.observers.forEach((o) => o.disconnect());
  }
}
