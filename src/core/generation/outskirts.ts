import { GROUND_VARIANT_COUNT } from "@/core/assets";
import {
  type CityModel,
  type Decoration,
  type GroundTile,
  type RoadKind,
  type RoadTile,
  WATER_BODIES,
} from "@/core/model";
import { roadsFor } from "./routes";
import { DECK, levelLaneBends } from "./levels";
import { LAND_GROUND } from "./landscape";
import { HIGH, farmable, terrainFor } from "./terrain";
import { decorateFree, groundSeedOf, groundVariant, tileKey } from "./surroundings";
import { divideAvenues, medianPlanting } from "./avenues";
import { farmApron, farmsteads, terrainLane, tilesUnder } from "./farms";

// The land around the map (ADR 0001: pure and deterministic). The city's model
// covers the town and a margin of countryside; past it the same terrain
// (terrain.ts) goes on, so rivers, coasts, hills, woods and farms do not stop at
// the map's edge. Only the outer few tiles thin out and flatten, so the land
// drawn ends softly; as the city grows, that edge moves out.
// It is not part of the city model (nothing in it belongs to a repository and
// it does not change the city); the renderer asks for it when it draws.

/** Tiles of land drawn around the map on each side, at the least. */
export const OUTSKIRTS = 26;
/**
 * The land drawn is at least this many tiles across, so a village's map is
 * framed by as much countryside as a city's and the plain land past it
 * (renderer backdrop) stays out of view.
 */
const LAND_SPAN = 150;
/** How far the roads run on past the land drawn, in tiles: past any view. */
const BEYOND = 160;

export interface Outskirts {
  /** Ground of the ring around the map (never inside the model's bounds). */
  ground: GroundTile[];
  /**
   * Roads out of town past the map's edge (routes.ts), running on past these
   * tiles over the backdrop.
   */
  roads: RoadTile[];
  decorations: Decoration[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** Natural water anywhere (terrain.ts), for the land drawn past these tiles. */
  water: (x: number, y: number) => unknown;
}

export function generateOutskirts(owner: string, model: CityModel, ring?: number): Outskirts {
  const inner = model.bounds;
  const span = Math.min(inner.maxX - inner.minX, inner.maxY - inner.minY) + 1;
  ring ??= Math.max(OUTSKIRTS, Math.ceil((LAND_SPAN - span) / 2));
  const bounds = {
    minX: inner.minX - ring,
    minY: inner.minY - ring,
    maxX: inner.maxX + ring,
    maxY: inner.maxY + ring,
  };
  const inside = (x: number, y: number) =>
    x >= inner.minX && x <= inner.maxX && y >= inner.minY && y <= inner.maxY;
  const terrain = terrainFor(owner);
  const highways = roadsFor(terrain);
  // The road keeps the look it has on the map: a small town's road out is a
  // country road all the way, not an avenue past the map's edge (04.3).
  const avenue = model.roads.some((r) => r.kind === "avenue");
  // A road out of town ends where its route does (routes.ts REACH), which can
  // fall short of this land's edge: there it runs on straight to the edge, so
  // no road stops in the open (04.3). It stops at water.
  const runOn = new Map<number, RoadKind | undefined>();
  for (const t of highways.tiles) {
    if (inside(t.x, t.y)) continue;
    const next = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ].filter(([dx, dy]) => highways.has(t.x + dx!, t.y + dy!));
    if (next.length !== 1) continue;
    const [dx, dy] = [-next[0]![0]!, -next[0]![1]!];
    const kind = highways.kindAt(t.x, t.y);
    for (let x = t.x + dx, y = t.y + dy; ; x += dx, y += dy) {
      if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) break;
      if (inside(x, y) || terrain.water(x, y) || highways.has(x, y)) break;
      runOn.set(tileKey(x, y), kind);
    }
  }
  const isRoad = (x: number, y: number) => highways.has(x, y) || runOn.has(tileKey(x, y));
  const kindOf = (x: number, y: number): { kind?: RoadKind } => {
    let kind = runOn.has(tileKey(x, y)) ? runOn.get(tileKey(x, y)) : highways.kindAt(x, y);
    if (kind === "avenue" && !avenue) kind = "rural";
    return kind && kind !== "street" ? { kind } : {};
  };
  const parcels = terrain.parcels;
  const groundSeed = groundSeedOf(owner);
  const rimOf = (x: number, y: number) =>
    Math.min(x - bounds.minX, bounds.maxX - x, y - bounds.minY, bounds.maxY - y);
  // The outermost tiles level off, so the land ends without a raised edge: the
  // last few are flat, so no light from a slope reaches the very edge.
  const height = (x: number, y: number) => {
    const rim = rimOf(x, y);
    // The ground with the roads out of town cut into it.
    const h = highways.ground(x, y);
    if (rim >= 10) return h;
    const t = Math.max(0, (rim - 3) / 7);
    return Math.round(h * t * t * (3 - 2 * t));
  };

  const ground: GroundTile[] = [];
  const roads: RoadTile[] = [];
  const free: Parameters<typeof decorateFree>[1][number][] = [];
  for (let y = bounds.minY; y <= bounds.maxY; y++)
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      if (inside(x, y)) continue;
      const w = terrain.water(x, y);
      if (w) {
        ground.push({ x, y, kind: "water", variant: WATER_BODIES.indexOf(w) });
        // A road out of town crosses on a bridge.
        if (highways.has(x, y))
          roads.push({ x, y, h: Math.max(height(x, y), DECK), ...kindOf(x, y) });
        continue;
      }
      if (isRoad(x, y)) {
        const h = height(x, y);
        const tile: GroundTile = { x, y, kind: "grass", variant: groundVariant(groundSeed, x, y) };
        if (h) tile.h = h;
        ground.push(tile);
        roads.push(h ? { x, y, h, ...kindOf(x, y) } : { x, y, ...kindOf(x, y) });
        continue;
      }
      let land = terrain.land(x, y, rimOf(x, y));
      // Woods give way beside a road.
      if ((land === "forest" || land === "highland") && highways.near(x, y)) land = "clearing";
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
  // A divided avenue on the map runs on divided (avenues.ts): its
  // carriageways and planted median continue from the map's edge.
  const divided = new Set<number>();
  const medianDecorations: Decoration[] = [];
  if (model.roads.some((r) => r.kind === "avenue" && !highways.has(r.x, r.y))) {
    const level = new Map<number, number>();
    for (const r of [...model.roads, ...roads]) level.set(tileKey(r.x, r.y), r.h ?? 0);
    const levelOf = (t: { x: number; y: number }) => level.get(tileKey(t.x, t.y)) ?? 0;
    const split = divideAvenues([...model.roads, ...roads], {
      bounds,
      dividable: (x, y) => !terrain.water(x, y) && isRoad(x, y),
      open: (x, y, main) =>
        !inside(x, y) && !terrain.water(x, y) && Math.abs(height(x, y) - levelOf(main)) <= 8,
    });
    for (const t of [...split.roads, ...split.medians]) {
      const g = byTile.get(tileKey(t.x, t.y));
      if (!g || inside(t.x, t.y)) continue;
      const h = levelOf(t.main);
      if (h) g.h = h;
      else delete g.h;
      divided.add(tileKey(t.x, t.y));
    }
    for (const t of split.roads) {
      const g = byTile.get(tileKey(t.x, t.y));
      if (!g || inside(t.x, t.y)) continue;
      g.kind = "grass";
      const h = levelOf(t.main);
      roads.push(h ? { x: t.x, y: t.y, h, kind: "avenue" } : { x: t.x, y: t.y, kind: "avenue" });
    }
    // The avenue's own line becomes the median between its carriageways.
    const strip = new Set(
      split.medians.filter((t) => !inside(t.x, t.y)).map((t) => tileKey(t.x, t.y)),
    );
    const kept = roads.filter((r) => !strip.has(tileKey(r.x, r.y)));
    roads.length = 0;
    roads.push(...kept);
    const roadAt = new Map(roads.map((r) => [tileKey(r.x, r.y), r]));
    for (const t of split.noses) {
      const g = byTile.get(tileKey(t.x, t.y));
      if (!g || inside(t.x, t.y)) continue;
      g.kind = "lawn";
      // Level with the fork's first tile, as its carriageways.
      const h = levelOf(t.main);
      const r = roadAt.get(tileKey(t.x, t.y));
      for (const o of [g, r]) {
        if (!o) continue;
        if (h) o.h = h;
        else delete o.h;
      }
    }
    for (const t of split.medians) {
      const g = byTile.get(tileKey(t.x, t.y));
      if (!g || inside(t.x, t.y)) continue;
      g.kind = "lawn";
      const planted = medianPlanting(owner, t);
      if (planted) medianDecorations.push(planted);
    }
  }
  const fields = ground.filter((g) => g.kind === "field" && !divided.has(tileKey(g.x, g.y)));
  // A farm no lane reaches is not built (farms.ts `terrainLane`).
  const lanesOf = new Map<Decoration, { x: number; y: number }[]>();
  const farms = farmsteads(
    owner,
    parcels,
    fields,
    (x, y) => farmable(terrain, x, y) && !highways.near(x, y) && (inside(x, y) || rimOf(x, y) >= 3),
  ).filter((farm) => {
    // Built as on the map, from the terrain alone; the lane itself runs to
    // the nearest road drawn here.
    if (!terrainLane(farm, terrain, highways)) return false;
    const lane = terrainLane(farm, terrain, highways, isRoad) ?? [];
    lanesOf.set(farm, lane);
    return true;
  });
  for (const farm of farms)
    for (const t of tilesUnder(farm)) {
      const g = byTile.get(tileKey(t.x, t.y));
      if (!g) continue;
      g.kind = "grass";
      g.variant = groundVariant(groundSeed, t.x, t.y);
    }
  // Their lanes, as on the map: where the map draws the farm, it
  // draws the lane.
  const lanes = new Set<number>();
  const taken = new Set(roads.map((r) => tileKey(r.x, r.y)));
  for (const farm of farms) {
    if (inside(farm.x, farm.y)) continue;
    for (const t of lanesOf.get(farm) ?? []) {
      const k = tileKey(t.x, t.y);
      const g = byTile.get(k);
      if (!g || g.kind === "water" || taken.has(k)) continue;
      g.kind = "grass";
      g.variant = groundVariant(groundSeed, t.x, t.y);
      lanes.add(k);
      taken.add(k);
      roads.push(g.h ? { x: t.x, y: t.y, h: g.h, kind: "lane" } : { x: t.x, y: t.y, kind: "lane" });
    }
    const gate = lanesOf.get(farm)?.[0];
    if (gate)
      for (const t of farmApron(farm, gate)) {
        const k = tileKey(t.x, t.y);
        const g = byTile.get(k);
        if (!g || g.kind === "water" || (taken.has(k) && !lanes.has(k))) continue;
        g.kind = "dirt";
        g.variant = groundVariant(groundSeed, t.x, t.y);
        lanes.add(k);
      }
  }
  if (lanes.size) {
    levelLaneBends(roads);
    // The ground under a lane is the lane's own height.
    for (const r of roads) {
      if (r.kind !== "lane") continue;
      const g = byTile.get(tileKey(r.x, r.y));
      if (!g) continue;
      if (r.h) g.h = r.h;
      else delete g.h;
    }
  }
  // Past the land drawn the roads go on, over the plain land of the backdrop,
  // so none ends at the edge of the world (04.3 review, P1-03): every road at
  // the edge runs straight on, away from the road behind it, until water.
  const edgeRoads = roads.filter(
    (r) => r.kind !== "lane" && r.h === undefined && rimOf(r.x, r.y) === 0,
  );
  const atEdge = new Set(roads.map((r) => tileKey(r.x, r.y)));
  for (const r of edgeRoads) {
    const back = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ].filter(
      ([dx, dy]) => atEdge.has(tileKey(r.x + dx!, r.y + dy!)) && rimOf(r.x + dx!, r.y + dy!) === 1,
    );
    if (back.length !== 1) continue;
    const [dx, dy] = [-back[0]![0]!, -back[0]![1]!];
    for (let k = 1, x = r.x + dx, y = r.y + dy; k <= BEYOND; k++, x += dx, y += dy) {
      if (terrain.water(x, y)) break;
      roads.push(r.kind ? { x, y, kind: r.kind } : { x, y });
    }
  }
  return {
    ground,
    roads,
    decorations: [
      ...farms.filter((f) => !inside(f.x, f.y)),
      ...medianDecorations,
      ...decorateFree(
        owner,
        lanes.size || divided.size
          ? free.filter((t) => !lanes.has(tileKey(t.x, t.y)) && !divided.has(tileKey(t.x, t.y)))
          : free,
      ),
    ],
    bounds,
    water: terrain.geography.water,
  };
}
