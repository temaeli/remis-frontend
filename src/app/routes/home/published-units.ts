import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { environment as env } from '@env/environment';

/** One of a published unit's fees: what buying it costs. */
export interface PublicUnitFee {
  uid: string;
  name?: string | null;
  amount?: number | null;
}

/**
 * A unit on the market, as anyone may see it — `GET /anonymous/units/published`.
 * Only what a buyer needs to choose and apply; never who holds it or what it owes.
 */
export interface PublicUnit {
  uid: string;
  name: string;
  assignedNumber?: string | null;
  description?: string | null;
  area?: number | null;
  netArea?: number | null;
  grossArea?: number | null;
  /** `unit_types`: APARTMENT, SHOP_UNIT, TWO_BEDROOMS … */
  unitType?: string | null;
  floor?: string | null;
  building?: string | null;
  publishedAt?: string | null;
  /** Cheapest first. */
  fees?: PublicUnitFee[] | null;
  /** The unit's market setting (V100): FOR_SALE, NORMAL_LEASE or HIRE_PURCHASE_LEASE; null while not set. */
  offerType?: string | null;
  /** For sale: what the unit is sold for. */
  saleAmount?: number | null;
  /** For sale: the security deposit the buyer pays. */
  securityDepositAmount?: number | null;
  /** Normal lease: the rent for one month, which a lease of it must use. */
  monthlyLeaseAmount?: number | null;
}

/** How a unit stands, coarsely, as the public is told. */
export type PublicUnitStatus = 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'OCCUPIED' | 'NOT_OFFERED';

/** A unit on a floor of the building view. */
export interface PublicFloorUnit {
  uid: string;
  name: string;
  assignedNumber?: string | null;
  description?: string | null;
  area?: number | null;
  netArea?: number | null;
  grossArea?: number | null;
  unitType?: string | null;
  status: PublicUnitStatus;
  /** The unit the view was opened for. */
  subject: boolean;
  /** Cheapest first; only for units that can be applied for. */
  fees?: PublicUnitFee[] | null;
  /** The market setting, as on {@link PublicUnit}; only for units that can be applied for. */
  offerType?: string | null;
  saleAmount?: number | null;
  securityDepositAmount?: number | null;
  monthlyLeaseAmount?: number | null;
}

export interface PublicFloor {
  uid: string;
  name: string;
  assignedNumber?: string | null;
  area?: number | null;
  baseFloor: boolean;
  units: PublicFloorUnit[];
}

/**
 * The building a published unit is in —
 * `GET /anonymous/units/published/{uid}/building`: its floors, base first, and
 * the units on each with where they stand. Never who holds them.
 */
export interface PublicBuildingView {
  unitUid: string;
  building?: string | null;
  buildingNumber?: string | null;
  buildingDescription?: string | null;
  unitCount: number;
  floors: PublicFloor[];
}

/**
 * The units the office has published, for the public home page. Read over plain
 * HTTP from `/anonymous`, which needs no sign-in, so a visitor sees them before
 * they have an account.
 */
@Injectable({ providedIn: 'root' })
export class PublishedUnitsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${env.SERVER_URL}/anonymous/units/published`;

  readonly list = signal<PublicUnit[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);

  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const units = await firstValueFrom(this.http.get<PublicUnit[]>(this.url));
      this.list.set(Array.isArray(units) ? units : []);
    } catch {
      this.failed.set(true);
      this.list.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  /** The building of a published unit, to look inside before applying. */
  building(unitUid: string): Promise<PublicBuildingView> {
    return firstValueFrom(
      this.http.get<PublicBuildingView>(`${this.url}/${encodeURIComponent(unitUid)}/building`),
    );
  }
}

/** Where the unit chosen on the home page waits while its visitor signs in or registers. */
const APPLY_FOR_KEY = 'remis.applyForUnit';

/** Keeps the unit a visitor chose to apply for, to open its application once they are in. */
export const rememberUnitToApplyFor = (unitUid: string): void => {
  try {
    localStorage.setItem(APPLY_FOR_KEY, unitUid);
  } catch {
    // Private browsing or storage switched off: they choose the unit again.
  }
};

/** The unit waiting to be applied for, if any, left in place. */
export const peekUnitToApplyFor = (): string | null => {
  try {
    return localStorage.getItem(APPLY_FOR_KEY);
  } catch {
    return null;
  }
};

/**
 * The unit waiting to be applied for, if any — taken, so it opens once. Taken
 * by the Applications page, not at sign-in: an applicant with an incomplete
 * profile is kept on their profile first, and the unit waits for them.
 */
export const takeUnitToApplyFor = (): string | null => {
  try {
    const unitUid = localStorage.getItem(APPLY_FOR_KEY);
    localStorage.removeItem(APPLY_FOR_KEY);
    return unitUid;
  } catch {
    return null;
  }
};
