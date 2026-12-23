import type { Facing as Side } from "@/core/model";
import { hash53 } from "@/core/random";
import { tileKey } from "./surroundings";

/**
 * Back gardens (04.2.1). A house owns the land behind it, from its back wall
 * toward the middle of its block, so the middle of a block of houses reads as
 * the gardens of the houses round it, divided by fences, hedges and low walls,
 * and not as an unexplained lawn. Land behind flats or offices, or that no house
 * reaches, stays one shared green.
 */

export interface YardHouse {
  /** Back (top) corner of the footprint. */
  x: number;
  y: number;
  size: number;
  /** Side that faces the street; the garden lies on the opposite side. */
  facing: Side;
}

export interface Divider {
  x: number;
  y: number;
  /** 0: along the tile's +x edge, 1: along its +y edge. */
  edge: 0 | 1;
  kind: DividerKind;
}

export type DividerKind = "fence" | "garden-hedge" | "garden-wall";

export interface BlockArea {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A garden reaches at most this far past the middle of its block into an empty half. */
const PAST_MIDDLE = 3;
/** A garden is at most this many tiles deep, so a block still filling up keeps open land. */
const DEPTH = 4;
/** Leftover tiles beside gardens join the nearest one within this many steps. */
const SIDE_REACH = 2;

const STEP: Record<Side, readonly [number, number]> = {
  0: [1, 0],
  1: [0, 1],
  2: [-1, 0],
  3: [0, -1],
};

/**
 * The gardens of one block: which house owns each open tile, and the dividers
 * between gardens. `open` says whether a tile of the block is free ground a
 * garden may take (not under a building, not paved). Houses come in placement
 * order, which settles every tie.
 */
export function yardsOf(
  owner: string,
  block: BlockArea,
  houses: readonly YardHouse[],
  open: (x: number, y: number) => boolean,
): { yards: Map<number, number>; dividers: Divider[] } {
  const yards = new Map<number, number>();
  const inside = (x: number, y: number) =>
    x >= block.x && x < block.x + block.w && y >= block.y && y < block.y + block.h;
  const free = (x: number, y: number) => inside(x, y) && open(x, y) && !yards.has(tileKey(x, y));
  const midX = block.x + block.w / 2;
  const midY = block.y + block.h / 2;

  // Each house runs one lane of garden per tile of its back wall, straight back:
  // first to the middle of the block, then, where the far half is still empty,
  // a little past it.
  const grow = (limit: number) =>
    houses.forEach((h, i) => {
      const [fx, fy] = STEP[h.facing];
      const [bx, by] = [-fx, -fy];
      for (let k = 0; k < h.size; k++) {
        // The tile just behind the footprint in lane k.
        let x = bx === 0 ? h.x + k : bx < 0 ? h.x - 1 : h.x + h.size;
        let y = by === 0 ? h.y + k : by < 0 ? h.y - 1 : h.y + h.size;
        // How far past the middle the lane is (negative before it).
        const past = (px: number, py: number) =>
          bx !== 0 ? (px + 0.5 - midX) * bx : (py + 0.5 - midY) * by;
        // A lane continues the house's own garden; it does not jump over another's.
        for (let depth = 0; depth < DEPTH && inside(x, y) && open(x, y); depth++) {
          const owned = yards.get(tileKey(x, y));
          if (owned !== undefined && owned !== i) break;
          if (owned === undefined) {
            if (past(x, y) > limit) break;
            yards.set(tileKey(x, y), i);
          }
          x += bx;
          y += by;
        }
      }
    });
  grow(0);
  grow(PAST_MIDDLE);

  // Leftover strips between gardens (between two houses, at a corner) join the
  // garden next to them, in rings, so a garden never takes a far-off patch.
  for (let ring = 0; ring < SIDE_REACH; ring++) {
    const add: [number, number][] = [];
    for (let y = block.y; y < block.y + block.h; y++)
      for (let x = block.x; x < block.x + block.w; x++) {
        if (!free(x, y)) continue;
        // Only tiles held between gardens (two or more sides): a tile past the
        // end of one garden stays open land.
        let first: number | undefined;
        let sides = 0;
        for (const [dx, dy] of [STEP[3], STEP[2], STEP[0], STEP[1]]) {
          const n = yards.get(tileKey(x + dx, y + dy));
          if (n === undefined) continue;
          first ??= n;
          sides++;
        }
        if (first !== undefined && sides >= 2) add.push([tileKey(x, y), first]);
      }
    if (!add.length) break;
    for (const [k, n] of add) yards.set(k, n);
  }

  // A divider wherever two gardens meet, or a garden meets open land.
  const dividers: Divider[] = [];
  const kindOf = (a: number, b: number): DividerKind | null => {
    const roll =
      hash53(`${owner}:divider:${block.x},${block.y}:${Math.min(a, b)}:${Math.max(a, b)}`) % 20;
    // A garden is closed off from open land too, so it reads as a garden.
    if (a < 0 || b < 0) return roll < 12 ? "garden-hedge" : roll < 17 ? "fence" : "garden-wall";
    return roll < 2 ? null : roll < 9 ? "garden-hedge" : roll < 16 ? "fence" : "garden-wall";
  };
  for (let y = block.y; y < block.y + block.h; y++)
    for (let x = block.x; x < block.x + block.w; x++) {
      if (!inside(x, y) || !open(x, y)) continue;
      const a = yards.get(tileKey(x, y)) ?? -1;
      for (const edge of [0, 1] as const) {
        const nx = edge === 0 ? x + 1 : x;
        const ny = edge === 0 ? y : y + 1;
        if (!inside(nx, ny) || !open(nx, ny)) continue;
        const b = yards.get(tileKey(nx, ny)) ?? -1;
        if (a === b) continue;
        const kind = kindOf(a, b);
        if (kind) dividers.push({ x, y, edge, kind });
      }
    }
  return { yards, dividers };
}
