// The city's scale in metres: how many sprite pixels a metre is, along the map
// and upright. Everything the proportion check measures is read against these
// numbers, so they are derived from the two things the city is built on and
// that the owner has accepted: the pak128 cars (true to life) and the storey of
// the buildings (docs/ART_DIRECTION.md §3, scripts/art/hdmodels.ts STOREY).
//
// - A map tile is 8 m on a side. A pak128 saloon (4.4 × 1.8 m) seen along a
//   road spans 26 sprite pixels across: (4.4 + 1.8) m × 4 px/m ≈ 25 px.
// - The high-detail art (scripts/art/hd.ts) draws 16 units per tile side, so
//   one unit along the map is 0.5 m, and 7.5 units of height make a storey of
//   3 m, so one unit upright is 0.4 m. The 2:1 projection agrees: a camera 30°
//   above the ground draws a metre upright 1.22 times as long as a metre along
//   a map axis (cos 30° / cos 45°), 4.9 px against 4 px.

/** Metres on a side of one map tile. */
export const METRES_PER_TILE = 8;

/**
 * Sprite pixels (at density 2) that one metre along a map axis moves on screen
 * across: a box L × W m standing square to the grid is (L + W) × this wide, and
 * its ground diamond (L + W) × this / 2 tall.
 */
export const PX_PER_METRE_ALONG = 64 / 2 / METRES_PER_TILE;

/** Sprite pixels (at density 2) that one metre upright spans on screen. */
export const PX_PER_METRE_UP = 5;

/** Art units (scripts/art/hd.ts) per metre: along the map, and upright. */
export const UNITS_PER_METRE = { along: 16 / METRES_PER_TILE, up: 7.5 / 3 } as const;
