import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import {
  PublicBuildingView,
  PublicFloor,
  PublicFloorUnit,
  PublicUnitFee,
  PublicUnitStatus,
  PublishedUnitsService,
} from '@routes/home/published-units';
import { unitTypeLabel } from '@routes/settings/unit-types';
import { unitOfferLabel, unitOfferPrice } from '@routes/settings/unit-offers';

interface UnitLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How each status of the building view is drawn and named. */
export const UNIT_STATUS_META: Record<PublicUnitStatus, { cls: string; pill: string; label: string }> = {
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

/**
 * A building drawn floor by floor, as the public home page shows it: the
 * elevation (click a floor), the floor's plan with each unit coloured by where
 * it stands, and the chosen unit's record with its price and an Apply button.
 *
 * The one view of a unit in its building, used on the home page and on the
 * portal's project page alike. It opens at the floor of `unitUid` with that
 * unit chosen, and reloads when `unitUid` changes. Apply is emitted, not acted
 * on: each page decides what applying means.
 */
@Component({
  selector: 'app-building-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './building-view.component.html',
  styleUrl: './building-view.component.scss',
})
export class BuildingViewComponent {
  private readonly units = inject(PublishedUnitsService);

  /** A published unit of the building: the view opens at its floor, with it chosen. */
  readonly unitUid = input.required<string>();
  /** The unit's name, for the heading while the building loads. */
  readonly unitName = input<string | null | undefined>(undefined);
  /** The building's name, for the heading while it loads. */
  readonly buildingName = input<string | null | undefined>(undefined);
  /** Whether to offer Close (the home page's panel); the portal shows it in place. */
  readonly closable = input(false);
  /** Which units may be applied for here. Left out: every available one. */
  readonly canApply = input<((unit: PublicFloorUnit) => boolean) | undefined>(undefined);
  readonly applyLabel = input('Apply for this unit →');

  readonly closed = output<void>();
  readonly apply = output<PublicFloorUnit>();
  /** The unit chosen on the plan, or null when none is. */
  readonly unitSelected = output<PublicFloorUnit | null>();

  readonly unitStatusMeta = UNIT_STATUS_META;
  readonly unitTypeLabel = unitTypeLabel;
  readonly unitStatuses = Object.keys(UNIT_STATUS_META) as PublicUnitStatus[];

  readonly building = signal<PublicBuildingView | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly selectedFloorUid = signal<string | null>(null);
  readonly selectedUnitUid = signal<string | null>(null);

  constructor() {
    effect(() => {
      void this.open(this.unitUid());
    });
  }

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

  /** Whether the unit may be applied for on this page. */
  applicable(unit: PublicFloorUnit): boolean {
    const rule = this.canApply();
    return rule ? rule(unit) : unit.status === 'AVAILABLE';
  }

  /** Opens the building of the unit, at its floor, with the unit chosen. */
  private async open(unitUid: string): Promise<void> {
    this.building.set(null);
    this.failed.set(false);
    this.loading.set(true);
    this.selectedFloorUid.set(null);
    this.selectedUnitUid.set(null);
    try {
      const building = await this.units.building(unitUid);
      if (this.unitUid() !== unitUid) return;
      this.building.set(building);
      const floor = building.floors.find((f) => f.units.some((u) => u.subject)) ?? building.floors[0];
      this.selectedFloorUid.set(floor?.uid ?? null);
      this.chooseUnit(floor?.units.find((u) => u.subject) ?? null);
    } catch {
      if (this.unitUid() === unitUid) this.failed.set(true);
    } finally {
      if (this.unitUid() === unitUid) this.loading.set(false);
    }
  }

  openStorey(floor: PublicFloor): void {
    this.selectedFloorUid.set(floor.uid);
    this.chooseUnit(floor.units.find((u) => u.subject) ?? null);
  }

  onStoreyKey(event: KeyboardEvent, floor: PublicFloor): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openStorey(floor);
    }
  }

  selectFloorUnit(unit: PublicFloorUnit): void {
    this.chooseUnit(unit);
  }

  onUnitKey(event: KeyboardEvent, unit: PublicFloorUnit): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectFloorUnit(unit);
    }
  }

  private chooseUnit(unit: PublicFloorUnit | null): void {
    this.selectedUnitUid.set(unit?.uid ?? null);
    this.unitSelected.emit(unit);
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

  readonly offerLabel = unitOfferLabel;

  /** The price the unit is offered at (its market setting); without one, its fees' price. */
  unitPrice(unit: PublicFloorUnit): string {
    return unitOfferPrice(unit) || this.feePrice(unit.fees);
  }

  /** The cheapest fee set on the unit, or that the price is on request. */
  feePrice(fees: PublicUnitFee[] | null | undefined): string {
    const cheapest = fees?.find((fee) => fee.amount != null);
    if (!cheapest) return 'On request';
    const amount = 'TZS ' + Number(cheapest.amount).toLocaleString('en-US');
    return (fees?.length ?? 0) > 1 ? `From ${amount}` : amount;
  }

  feeNames(fees: PublicUnitFee[] | null | undefined): string {
    return (fees ?? []).map((f) => f.name).filter(Boolean).join(', ') || '—';
  }

  area(value: number | null | undefined): string {
    return value == null ? '—' : `${Number(value).toLocaleString('en-US')} m²`;
  }
}
