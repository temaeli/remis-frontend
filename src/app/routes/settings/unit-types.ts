/**
 * What kind of unit a unit is — the database enum `unit_types` on `units`,
 * from the DBA's table of 2026-11-17. Mirrors `UnitType` on the backend, in
 * the order the type declares its labels.
 */

const UNIT_TYPES = [
  'HOUSE',
  'APARTMENT',
  'STUDIO',
  'BEDSITTER',
  'DUPLEX',
  'MAISONETTE',
  'PENTHOUSE',
  'VILLA',
  'BUNGALOW',
  'TOWNHOUSE',
  'COTTAGE',
  'COMMERCIAL_UNIT',
  'OFFICE_UNIT',
  'SHOP_UNIT',
  'WAREHOUSE_UNIT',
  'STORAGE_UNIT',
  'PARKING_UNIT',
  'SERVANT_QUARTERS',
  'DETACHED_HOUSE',
  'SEMI_DETACHED_HOUSE',
  'SINGLE_ROOM',
  'ONE_BEDROOM',
  'TWO_BEDROOMS',
  'THREE_BEDROOMS',
  'FOUR_BEDROOMS',
  'FIVE_BEDROOMS',
  'SIX_BEDROOMS',
  'SEVEN_BEDROOMS',
  'EIGHT_BEDROOMS',
  'NINE_BEDROOMS',
  'TEN_OR_MORE_BEDROOMS',
  'OTHERS',
];

/** "SEMI_DETACHED_HOUSE" → "Semi Detached House"; "TEN_OR_MORE_BEDROOMS" → "Ten or More Bedrooms". */
const labelOf = (value: string): string =>
  value
    .toLowerCase()
    .split('_')
    .map((word, i) => (i > 0 && word === 'or' ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');

export const UNIT_TYPE_OPTIONS = UNIT_TYPES.map((value) => ({ value, label: labelOf(value) }));

export const unitTypeLabel = (value?: string | null): string =>
  UNIT_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value ?? '';
