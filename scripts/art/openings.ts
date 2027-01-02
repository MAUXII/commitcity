// Doors and the like on the high-detail buildings, in art units (scripts/art/
// hd.ts: 0.5 m along the map, 0.4 m upright). Shared with the proportion check
// (scripts/scale/check.ts), which holds every door taller than the people the
// city draws and no taller than a real door beside them: people are true to
// life (9 sprite px, 1.8 m; the 06.7 follow-up undid the 1.4 × people and the
// 2.65 m doors raised for them), so a house door is 2.05 m, as in life.
// Awnings and canopies over a pavement clear the door and the people.

/** Art units per metre upright and along the map. */
const UP = 2.5;
const ALONG = 2;

export const OPENINGS = {
  /** A front door: the opening's height, and the frame above it. */
  door: { height: 2.05 * UP, frame: 0.15 * UP, halfWidth: 0.55 * ALONG, frameWidth: 0.12 * ALONG },
  /** A shop's glass door, as tall as the shop window under its fascia. */
  shopDoor: { height: 2.62 * UP, halfWidth: 0.6 * ALONG },
  /** The fascia band above a shop window, up to the storey's top. */
  fascia: { height: 0.36 * UP },
  /** A garage door: a car (1.5 m) drives in with room to spare. */
  garage: { height: 2.2 * UP, halfWidth: 1.2 * ALONG },
  /** An entrance canopy on columns over a door: clear of the door's frame. */
  canopy: { clearance: 2.45 * UP },
  /** The underside of an awning over the pavement. */
  awning: { clearance: 2.4 * UP, thickness: 0.2 * UP },
} as const;

/** The top of a front door's frame above its floor. */
export const DOOR_TOP = OPENINGS.door.height + OPENINGS.door.frame;
