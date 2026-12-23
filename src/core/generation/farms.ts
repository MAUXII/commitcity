import { DECORATION_VARIANT_COUNT } from "@/core/assets";
import type { Decoration } from "@/core/model";
import { hash53 } from "@/core/random";
import type { Parcels } from "./landscape";

// Farmsteads (ADR 0001: pure and deterministic). Fields are worked from a farm:
// some parcels have the whole farm (house, barns, silos) in one corner, some a
// lone farmhouse, the rest are fields reached by the tracks between them. Every
// choice comes from the parcel's position, so the countryside never depends on
// repository order, and the land around the map agrees with the map.

/** Chance out of 100 that a parcel has a farmstead, then a farmhouse. */
const FARMSTEAD = 14;
const FARMHOUSE = 30;

/**
 * Farm buildings on the field parcels whose tiles `field` accepts. `tiles` are
 * the candidate field tiles; a building stands only where every tile under it
 * is one of them, in a corner of its parcel.
 */
export function farmsteads(
  owner: string,
  parcels: Parcels,
  tiles: Iterable<{ x: number; y: number }>,
  field: (x: number, y: number) => boolean,
): Decoration[] {
  const seen = new Set<string>();
  const out: Decoration[] = [];
  for (const { x, y } of tiles) {
    const p = parcels.at(x, y);
    const key = `${p.col},${p.row}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const roll = hash53(`${owner}:farm:${key}`);
    const pick = roll % 100;
    const size = pick < FARMSTEAD ? 4 : pick < FARMSTEAD + FARMHOUSE ? 2 : 0;
    if (!size) continue;
    const r = parcels.rect(p.col, p.row);
    if (r.w < size + 1 || r.h < size + 1) continue;
    // A corner of the parcel, so the rest stays one field.
    const corner = Math.floor(roll / 100) % 4;
    const fx = corner & 1 ? r.x + r.w - size : r.x;
    const fy = corner & 2 ? r.y + r.h - size : r.y;
    let fits = true;
    for (let dx = 0; dx < size && fits; dx++)
      for (let dy = 0; dy < size && fits; dy++) if (!field(fx + dx, fy + dy)) fits = false;
    if (!fits) continue;
    out.push({
      x: fx,
      y: fy,
      kind: size === 4 ? "farmstead" : "farmhouse",
      variant: Math.floor(roll / 400) % DECORATION_VARIANT_COUNT,
      repoId: "nature",
      size,
    });
  }
  return out;
}

/** Every tile a decoration stands on. */
export function* tilesUnder(d: Decoration): Generator<{ x: number; y: number }> {
  const size = d.size ?? 1;
  for (let dx = 0; dx < size; dx++)
    for (let dy = 0; dy < size; dy++) yield { x: d.x + dx, y: d.y + dy };
}
