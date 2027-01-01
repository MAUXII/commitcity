// Doors and the like on the high-detail buildings, in art units (scripts/art/
// hd.ts: 0.5 m along the map, 0.4 m upright). Shared with the proportion check
// (scripts/scale/check.ts), which holds every door taller than the people the
// city draws: the walkers measure about 2.5 m (14 sprite px at 5 px a metre,
// 1.4 × life so they read at zoom 2, Milestone 06.2), so a door opening is
// 2.65 m, as a real 2 m door is to a real person. Awnings and canopies over a
// pavement clear them too.

/** Art units per metre upright and along the map. */
const UP = 2.5;
const ALONG = 2;

export const OPENINGS = {
  /** A front door: the opening's height, and the frame above it. */
  door: { height: 2.65 * UP, frame: 0.15 * UP, halfWidth: 0.55 * ALONG, frameWidth: 0.12 * ALONG },
  /** A shop's glass door, as tall as the shop window under its fascia. */
  shopDoor: { height: 2.62 * UP, halfWidth: 0.6 * ALONG },
  /** The fascia band above a shop window, up to the storey's top. */
  fascia: { height: 0.36 * UP },
  /** A garage door: a car (1.5 m) drives in with room to spare. */
  garage: { height: 2.2 * UP, halfWidth: 1.2 * ALONG },
  /** An entrance canopy on columns over a door: clear of the door's frame. */
  canopy: { clearance: 2.85 * UP },
  /** The underside of an awning over the pavement. */
  awning: { clearance: 2.65 * UP, thickness: 0.2 * UP },
} as const;

/** The top of a front door's frame above its floor. */
export const DOOR_TOP = OPENINGS.door.height + OPENINGS.door.frame;
