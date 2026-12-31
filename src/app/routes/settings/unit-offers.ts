/**
 * How a unit is put on the market — `units.offer_types` (V100), mirroring
 * `UnitOfferType` on the backend. Each kind carries its own amounts, and the
 * backend clears the others:
 *
 * - For Sale: a sales amount, and a security deposit not more than it;
 * - Normal Lease: a lease amount per month;
 * - Hire Purchase Lease: none on the unit yet.
 */
export const UNIT_OFFER_OPTIONS = [
  { value: 'FOR_SALE', label: 'For Sale' },
  { value: 'NORMAL_LEASE', label: 'Normal Lease' },
  { value: 'HIRE_PURCHASE_LEASE', label: 'Hire Purchase Lease' },
];

/** The market setting as a unit record carries it. */
export interface UnitOffer {
  offerType?: string | null;
  saleAmount?: number | string | null;
  securityDepositAmount?: number | string | null;
  monthlyLeaseAmount?: number | string | null;
}

/** "For Sale", or "Not set" for a unit not yet put on the market. */
export const unitOfferLabel = (type?: string | null): string =>
  type ? (UNIT_OFFER_OPTIONS.find((o) => o.value === type)?.label ?? type) : 'Not set';

/** "TZS 50,000,000", keeping cents only where there are any. */
export const tzs = (amount?: number | string | null): string =>
  amount === null || amount === undefined || amount === ''
    ? ''
    : `TZS ${Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/**
 * The unit's price in one line: "TZS 50,000,000 · deposit TZS 5,000,000" for
 * sale, "TZS 300,000 a month" for a normal lease, empty otherwise.
 */
export function unitOfferPrice(u?: UnitOffer | null): string {
  switch (u?.offerType) {
    case 'FOR_SALE':
      return `${tzs(u.saleAmount)} · deposit ${tzs(u.securityDepositAmount)}`;
    case 'NORMAL_LEASE':
      return `${tzs(u.monthlyLeaseAmount)} a month`;
    default:
      return '';
  }
}

/** "For Sale · TZS 85,000,000 · deposit TZS 8,500,000"; empty while the unit has no setting. */
export function unitOfferSummary(u?: UnitOffer | null): string {
  if (!u?.offerType) return '';
  const price = unitOfferPrice(u);
  return price ? `${unitOfferLabel(u.offerType)} · ${price}` : unitOfferLabel(u.offerType);
}

/**
 * The rent a lease of the unit must use: its lease amount per month when it is
 * offered for a normal lease, otherwise null (the applicant gives the rent).
 * The backend refuses any other rent.
 */
export function unitLeaseRent(u?: UnitOffer | null): number | null {
  if (u?.offerType !== 'NORMAL_LEASE') return null;
  const amount = u.monthlyLeaseAmount;
  return amount === null || amount === undefined || amount === '' ? null : Number(amount);
}

/**
 * Whether the unit may be let on a normal lease: when it is offered for one, or
 * has no setting yet. A unit for sale or on a hire purchase lease may not; the
 * backend refuses it.
 */
export const unitCanBeLeased = (u?: UnitOffer | null): boolean =>
  !u?.offerType || u.offerType === 'NORMAL_LEASE';

/** The application types that buy a unit outright, as the backend counts them. */
export const BUYING_TYPES = ['BUY', 'PURCHASES'];

/**
 * The application types that buy a unit on hire purchase (V107), as the backend
 * counts them: for one of the unit's fees, a down payment (the fee's minimum
 * payment, as a percentage) before the approval, then monthly installments.
 */
export const HIRE_PURCHASE_TYPES = ['RENT_PURCHASES', 'HIRE_PURCHASE'];

/**
 * Whether the unit may be bought on hire purchase: when it is offered on a hire
 * purchase lease, or has no setting yet. A unit for sale outright or on a normal
 * lease may not; the backend refuses it.
 */
export const unitCanBeHirePurchased = (u?: UnitOffer | null): boolean =>
  !u?.offerType || u.offerType === 'HIRE_PURCHASE_LEASE';

/**
 * "TZS 7,000,000 down, then 12 monthly installments of TZS 5,250,000": the terms
 * of a hire purchase kept on an application, naming the last installment when the
 * cents left over make it differ.
 */
export const hirePurchaseTerms = (
  down?: number | string | null,
  months?: number | null,
  each?: number | string | null,
  last?: number | string | null,
): string => {
  if (down === null || down === undefined || !months) return '';
  const lastDiffers = last !== null && last !== undefined && Number(last) !== Number(each);
  return `${tzs(down)} down, then ${months} monthly installment${months === 1 ? '' : 's'} of ${tzs(each ?? 0)}` +
    (lastDiffers ? ` (the last ${tzs(last)})` : '');
};

/**
 * Whether the unit may be bought outright: when it is offered for sale, or has
 * no setting yet. A unit on a normal or hire purchase lease may not; the backend
 * refuses it.
 */
export const unitCanBeBought = (u?: UnitOffer | null): boolean =>
  !u?.offerType || u.offerType === 'FOR_SALE';

/**
 * Whether an application of this type buys the unit at its own price: a buying
 * type, for a unit offered for sale. Such an application chooses no fee; it keeps
 * the unit's sales amount and security deposit (V101).
 */
export const buysAtUnitPrice = (applicationType?: string | null, u?: UnitOffer | null): boolean =>
  BUYING_TYPES.includes(applicationType ?? '') && u?.offerType === 'FOR_SALE';

/** "TZS 85,000,000 · deposit TZS 8,500,000": a sale price kept on an application. */
export const salePrice = (saleAmount?: number | string | null, depositAmount?: number | string | null): string =>
  saleAmount === null || saleAmount === undefined ? '' : `${tzs(saleAmount)} · deposit ${tzs(depositAmount ?? 0)}`;
