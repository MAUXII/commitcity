import { GROUND_VARIANT_COUNT } from "@/core/assets";
import { type CityModel, type Decoration, type GroundTile, WATER_BODIES } from "@/core/model";
import { hash53 } from "@/core/random";
import { geographyFor } from "./geography";
import { StreetGrid } from "./grid";
import { LAND_GROUND, Parcels, type Shore, landAt } from "./landscape";
import { CLIFF, HIGH, reliefFor } from "./relief";
import { decorateFree, tileKey } from "./surroundings";
import { farmsteads, tilesUnder } from "./farms";

// The land around the map (ADR 0001: pure and deterministic). The city's model
// covers the town and a margin of countryside; past it the same geography goes
// on, so rivers, coasts, hills, woods and farms do not stop at the map's edge.
// It is not part of the city model (nothing in it belongs to a repository and
// it does not change the city); the renderer asks for it when it draws.

/** Tiles of land drawn around the map on each side. */
export const OUTSKIRTS = 26;

/** Steps from the built town assumed at the map's edge. */
const EDGE_DISTANCE = 12;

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
  const outside = (x: number, y: number) =>
    Math.max(inner.minX - x, x - inner.maxX, inner.minY - y, y - inner.maxY, 0);
  const distance = (x: number, y: number) => EDGE_DISTANCE + outside(x, y);
  const geo = geographyFor(owner, new StreetGrid(owner));
  const parcels = new Parcels(owner);
  const relief = reliefFor(owner, geo, bounds, distance, true);

  // Natural water near each tile, up to three steps, as in the city's margin.
  const shoreOf = (x: number, y: number): Shore | null => {
    for (let d = 1; d <= 3; d++)
      for (let dy = -d; dy <= d; dy++) {
        const dx = d - Math.abs(dy);
        for (const sx of dx === 0 ? [0] : [-dx, dx]) {
          const w = geo.water(x + sx, y + dy);
          if (w) return { kind: w, d };
        }
      }
    return null;
  };

  const ground: GroundTile[] = [];
  const free: Parameters<typeof decorateFree>[1][number][] = [];
  for (let y = bounds.minY; y <= bounds.maxY; y++)
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      if (inside(x, y)) continue;
      const w = geo.water(x, y);
      if (w) {
        ground.push({ x, y, kind: "water", variant: WATER_BODIES.indexOf(w) });
        continue;
      }
      const rim = Math.min(x - bounds.minX, bounds.maxX - x, y - bounds.minY, bounds.maxY - y);
      let land = landAt(owner, x, y, distance(x, y), geo, shoreOf(x, y), parcels, rim);
      if (relief.steepness(x, y) >= CLIFF && land !== "forest" && land !== "highland")
        land = "rocks";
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
            : hash53(`${owner}:ground:${x},${y}`) % GROUND_VARIANT_COUNT,
      };
      const h = relief.at(x, y);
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
    (x, y) => byTile.get(tileKey(x, y))?.kind === "field" && relief.steepness(x, y) < 6,
  );
  for (const farm of farms)
    for (const t of tilesUnder(farm)) {
      const g = byTile.get(tileKey(t.x, t.y))!;
      g.kind = "grass";
      g.variant = hash53(`${owner}:ground:${t.x},${t.y}`) % GROUND_VARIANT_COUNT;
    }
  return { ground, decorations: [...farms, ...decorateFree(owner, free)], bounds };
}
