// The vehicles of city life (06.2 pak128 city cars; more kinds in 06.7, after
// SimCity 4's streets, where a school bus, a pickup or a motorbike reads at a
// glance). The drawings are scripts/import/citycars.ts's CITY_CARS, in order;
// this is what the planner, the renderer and the overlap report know of each.

/** A vehicle's body on the road, in tiles (a tile is 8 m). */
export interface VehicleBody {
  /** What it is, for reports. */
  kind: "car" | "van" | "pickup" | "bus" | "lorry" | "motorbike";
  /** From the centre to the nose (and to the tail): half its length. */
  nose: number;
  /** From the middle to each side: half its width. */
  halfWidth: number;
  /** Headlamps: a motorbike has one. */
  lamps: 1 | 2;
}

const car = (nose: number): VehicleBody => ({ kind: "car", nose, halfWidth: 0.12, lamps: 2 });

/**
 * By drawing (CITY_CARS order). Lengths and widths are measured from the
 * sprites: the width of the view along an axis is (length + width) × 4 px at
 * density 2, the width of a diagonal view its width × 5.66 px.
 */
export const VEHICLE_BODIES: readonly VehicleBody[] = [
  // 06.2: saloons, hatchbacks, estates, an SUV, a taxi, a kei van and a pickup.
  car(0.27),
  car(0.27),
  car(0.28),
  car(0.24),
  car(0.3),
  car(0.3),
  car(0.23),
  car(0.23),
  car(0.17),
  car(0.17),
  car(0.14),
  car(0.34),
  { kind: "van", nose: 0.22, halfWidth: 0.12, lamps: 2 },
  { kind: "pickup", nose: 0.27, halfWidth: 0.12, lamps: 2 },
  car(0.37),
  car(0.15),
  // 06.7: a short school bus (about 7 × 2.3 m), a motorbike and rider, a
  // minivan, a full-size pickup, a kei van, a tipper lorry and a boxy compact.
  { kind: "bus", nose: 0.42, halfWidth: 0.14, lamps: 2 },
  { kind: "motorbike", nose: 0.17, halfWidth: 0.06, lamps: 1 },
  { kind: "van", nose: 0.19, halfWidth: 0.09, lamps: 2 },
  { kind: "pickup", nose: 0.31, halfWidth: 0.13, lamps: 2 },
  { kind: "van", nose: 0.2, halfWidth: 0.09, lamps: 2 },
  { kind: "lorry", nose: 0.4, halfWidth: 0.11, lamps: 2 },
  car(0.26),
];

/**
 * How often each drawing drives by: the planner picks one of these slots per
 * car (its `look`), and the slot names the drawing. Everyday cars, vans and
 * pickups come twice, the motorbike three times, the school bus and the
 * lorry once, so a bus is a sight (about 1 car in 45) and never a fleet.
 */
export const VEHICLE_SLOTS: readonly number[] = [
  ...Array.from({ length: 16 }, (_, i) => [i, i]).flat(),
  18,
  18,
  19,
  19,
  20,
  20,
  22,
  22,
  17,
  17,
  17,
  16,
  21,
];

/** The drawing of a car planned with look `look` (`planLife` carLooks = VEHICLE_SLOTS.length). */
export const vehicleOf = (look: number): number => VEHICLE_SLOTS[look % VEHICLE_SLOTS.length]!;

/** Tiles from the centre to the nose of a car planned with look `look` (`PlanOptions.carNose`). */
export const vehicleNose = (look: number): number => VEHICLE_BODIES[vehicleOf(look)]!.nose;

/** Half the width, in tiles, of a car planned with look `look` (`PlanOptions.carHalfWidth`). */
export const vehicleHalfWidth = (look: number): number =>
  VEHICLE_BODIES[vehicleOf(look)]!.halfWidth;
