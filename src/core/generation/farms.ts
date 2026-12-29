import { DECORATION_VARIANT_COUNT } from "@/core/assets";
import type { Decoration } from "@/core/model";
import { hash53 } from "@/core/random";
import type { Land, Parcels } from "./landscape";
import type { Roads } from "./routes";
import { ROAD_SLOPE, type Terrain } from "./terrain";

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

/**
 * The farm's yard where its lane arrives (04.3 review, round 2): the lane's
 * first tile (its gate) and the tiles beside it along the same side of the
 * farm, laid as packed earth, so the ruts widen into a yard at the farm's edge
 * instead of stopping on the grass.
 */
export function farmApron(
  farm: Decoration,
  gate: { x: number; y: number },
): { x: number; y: number }[] {
  const size = farm.size ?? 1;
  const out = [gate];
  // Along the side the gate is on.
  const alongX = gate.y === farm.y - 1 || gate.y === farm.y + size;
  for (const d of [-1, 1]) {
    const t = alongX ? { x: gate.x + d, y: gate.y } : { x: gate.x, y: gate.y + d };
    const i = alongX ? t.x - farm.x : t.y - farm.y;
    if (i >= 0 && i < size) out.push(t);
  }
  return out;
}

/** Most a farm lane may cost (`farmLane`): about twenty steps over grass. */
export const LANE_BUDGET = 64;

/** Price of a lane's step over each kind of land; fields are walked round, not crossed. */
const LANE_COST: Partial<Record<Land, number>> = {
  track: 1,
  hedgerow: 2,
  grass: 2,
  meadow: 2,
  clearing: 3,
  beach: 3,
  forest: 5,
};

/** What a step of a farm lane costs on a tile, from the terrain alone (Infinity where it cannot go). */
export function laneCost(terrain: Terrain): (x: number, y: number) => number {
  return (x, y) => {
    if (terrain.water(x, y) || terrain.slope(x, y) > ROAD_SLOPE) return Infinity;
    return LANE_COST[terrain.land(x, y)] ?? Infinity;
  };
}

/**
 * The lane from a farm to the nearest road out of town (04.3), from the terrain
 * alone, so the map and the land around it build the same farms whatever the
 * size of the city; null when none is within reach. It follows the field
 * tracks where it can, but always ends on a road, so it can be followed all
 * the way.
 */
export function terrainLane(
  farm: Decoration,
  terrain: Terrain,
  highways: Roads,
  isRoad: (x: number, y: number) => boolean = (x, y) => highways.has(x, y),
): { x: number; y: number }[] | null {
  return farmLane(farm, laneCost(terrain), isRoad);
}

/**
 * The cheapest lane from a farm to a road (04.3): the tiles to lay as a dirt
 * track, from the farm's gate out, or null when no road is within reach. `cost`
 * is the price of a step onto a tile (Infinity where a lane cannot go); a lane
 * prefers the field tracks and the lines between parcels to crossing a field.
 * Ties break by a fixed order of directions, so the lane is deterministic.
 */
export function farmLane(
  farm: Decoration,
  cost: (x: number, y: number) => number,
  isRoad: (x: number, y: number) => boolean,
  budget = LANE_BUDGET,
): { x: number; y: number }[] | null {
  const size = farm.size ?? 1;
  const k = (x: number, y: number) => `${x},${y}`;
  const under = new Set([...tilesUnder(farm)].map((t) => k(t.x, t.y)));
  const best = new Map<string, number>();
  const from = new Map<string, string | null>();
  // A bucket queue: costs are small whole numbers.
  const buckets: { x: number; y: number }[][] = [];
  const push = (x: number, y: number, c: number, prev: string | null) => {
    const id = k(x, y);
    if (c > budget || c >= (best.get(id) ?? Infinity)) return;
    best.set(id, c);
    from.set(id, prev);
    (buckets[c] ??= []).push({ x, y });
  };
  const steps = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const;
  // Every tile round the farm's edge is a gate.
  for (let i = -1; i <= size; i++)
    for (let j = -1; j <= size; j++) {
      const edge = i === -1 || j === -1 || i === size || j === size;
      const corner = (i === -1 || i === size) && (j === -1 || j === size);
      if (!edge || corner) continue;
      const x = farm.x + i;
      const y = farm.y + j;
      if (isRoad(x, y)) return [];
      const c = cost(x, y);
      if (c !== Infinity) push(x, y, Math.round(c), null);
    }
  for (let c = 0; c < buckets.length; c++) {
    for (const t of buckets[c] ?? []) {
      const id = k(t.x, t.y);
      if (best.get(id) !== c) continue;
      for (const [dx, dy] of steps) {
        const nx = t.x + dx;
        const ny = t.y + dy;
        if (under.has(k(nx, ny))) continue;
        if (isRoad(nx, ny)) {
          const lane: { x: number; y: number }[] = [];
          for (let at: string | null = id; at; at = from.get(at) ?? null) {
            const [x, y] = at.split(",").map(Number);
            lane.push({ x: x!, y: y! });
          }
          return lane.reverse();
        }
        const step = cost(nx, ny);
        if (step !== Infinity) push(nx, ny, c + Math.round(step), id);
      }
    }
  }
  return null;
}
