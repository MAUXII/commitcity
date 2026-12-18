import { GROUND_VARIANT_COUNT } from "@/core/assets";
import { type CityModel, type Decoration, type GroundTile, WATER_BODIES } from "@/core/model";
import { LAND_GROUND } from "./landscape";
import { HIGH, farmable, terrainFor } from "./terrain";
import { decorateFree, groundSeedOf, groundVariant, tileKey } from "./surroundings";
import { farmsteads, tilesUnder } from "./farms";

// The land around the map (ADR 0001: pure and deterministic). The city's model
// covers the town and a margin of countryside; past it the same terrain
// (terrain.ts) goes on, so rivers, coasts, hills, woods and farms do not stop at
// the map's edge. Only the outer few tiles thin out and flatten, so the land
// drawn ends softly; as the city grows, that edge moves out.
// It is not part of the city model (nothing in it belongs to a repository and
// it does not change the city); the renderer asks for it when it draws.

/** Tiles of land drawn around the map on each side. */
export const OUTSKIRTS = 26;

export interface Outskirts {
  /** Ground of the ring around the map (never inside the model's bounds). */
  ground: GroundTile[];
  decorations: Decoration[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export function generateOutskirts(owner: string, model: CityModel, ring = OUTSKIRTS): Outskirts {
  const inner = model.bounds;
  const bounds = {
    minX: inner.minX - ring,
    minY: inner.minY - ring,
    maxX: inner.maxX + ring,
    maxY: inner.maxY + ring,
  };
  const inside = (x: number, y: number) =>
    x >= inner.minX && x <= inner.maxX && y >= inner.minY && y <= inner.maxY;
  const terrain = terrainFor(owner);
  const parcels = terrain.parcels;
  const groundSeed = groundSeedOf(owner);
  const rimOf = (x: number, y: number) =>
    Math.min(x - bounds.minX, bounds.maxX - x, y - bounds.minY, bounds.maxY - y);
  // The outermost tiles level off, so the land ends without a raised edge: the
  // last few are flat, so no light from a slope reaches the very edge.
  const height = (x: number, y: number) => {
    const rim = rimOf(x, y);
    const h = terrain.height(x, y);
    if (rim >= 10) return h;
    const t = Math.max(0, (rim - 3) / 7);
    return Math.round(h * t * t * (3 - 2 * t));
  };

  const ground: GroundTile[] = [];
  const free: Parameters<typeof decorateFree>[1][number][] = [];
  for (let y = bounds.minY; y <= bounds.maxY; y++)
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      if (inside(x, y)) continue;
      const w = terrain.water(x, y);
      if (w) {
        ground.push({ x, y, kind: "water", variant: WATER_BODIES.indexOf(w) });
        continue;
      }
      const land = terrain.land(x, y, rimOf(x, y));
      const tile: GroundTile = {
        x,
        y,
        kind: LAND_GROUND[land],
        variant:
          land === "field"
            ? (() => {
                const p = parcels.at(x, y);
                return parcels.crop(p.col, p.row, GROUND_VARIANT_COUNT);
              })()
            : groundVariant(groundSeed, x, y),
      };
      const h = height(x, y);
      if (h) tile.h = h;
      ground.push(tile);
      free.push({
        x,
        y,
        garden: false,
        dirt: false,
        density: 0,
        wild: 0,
        land,
        edge: false,
        high: h >= HIGH,
      });
    }
  // Farms, as on the map (farms.ts): a parcel the map's edge cuts keeps its own.
  const byTile = new Map<number, GroundTile>();
  for (const g of ground) byTile.set(tileKey(g.x, g.y), g);
  const fields = ground.filter((g) => g.kind === "field");
  const farms = farmsteads(
    owner,
    parcels,
    fields,
    (x, y) => farmable(terrain, x, y) && (inside(x, y) || rimOf(x, y) >= 3),
  );
  for (const farm of farms)
    for (const t of tilesUnder(farm)) {
      const g = byTile.get(tileKey(t.x, t.y));
      if (!g) continue;
      g.kind = "grass";
      g.variant = groundVariant(groundSeed, t.x, t.y);
    }
  return {
    ground,
    decorations: [...farms.filter((f) => !inside(f.x, f.y)), ...decorateFree(owner, free)],
    bounds,
  };
}
