import type { Footprint } from "./types";

export interface DepthItem {
  /** Stable id used as the last tie-break, for example a repo id. */
  id: string;
  /** Footprint in view space. */
  footprint: Footprint;
}

/** Sum of the front corner tile's coordinates (ARCHITECTURE.md §7.2). */
export function frontCornerDepth(footprint: Footprint): number {
  return footprint.x + footprint.y + 2 * (footprint.size - 1);
}

/**
 * Whether `a` must be drawn before `b`. Footprints must not overlap.
 *
 * `a` is behind `b` when it lies entirely on the -x or -y side of `b` and the two
 * can overlap on screen. Pairs that sit diagonally (behind on one axis, in front
 * on the other) never overlap on screen, so they have no order.
 */
export function isBehind(a: Footprint, b: Footprint): boolean {
  if (!overlapsHorizontally(a, b)) return false;
  const aBeforeB = a.x + a.size <= b.x || a.y + a.size <= b.y;
  const bBeforeA = b.x + b.size <= a.x || b.y + b.size <= a.y;
  return aBeforeB && !bBeforeA;
}

/**
 * Sorts objects back to front so that each one is drawn after everything it may
 * cover. Uses a topological sort over `isBehind`, with the front-corner depth,
 * then x, then id as the tie-break, so the result is deterministic.
 *
 * Runs only when the city or the orientation changes; only the pairs that
 * overlap on screen are compared.
 */
export function sortByDepth<T extends DepthItem>(items: readonly T[]): T[] {
  const n = items.length;
  const blockers = new Array<number>(n).fill(0);
  const followers: number[][] = items.map(() => []);

  // Only pairs that overlap on screen can have an order: a sweep over the items
  // by their left edge finds them without testing every pair.
  const left = items.map(({ footprint: f }) => f.x - f.y - f.size);
  const right = items.map(({ footprint: f }) => f.x - f.y + f.size);
  const byLeft = items.map((_, i) => i).sort((i, j) => left[i]! - left[j]! || i - j);
  for (let p = 0; p < n; p++) {
    const i = byLeft[p]!;
    for (let q = p + 1; q < n && left[byLeft[q]!]! < right[i]!; q++) {
      const j = byLeft[q]!;
      const a = items[i]!.footprint;
      const b = items[j]!.footprint;
      if (isBehind(a, b)) {
        followers[i]!.push(j);
        blockers[j]!++;
      } else if (isBehind(b, a)) {
        followers[j]!.push(i);
        blockers[i]!++;
      }
    }
  }

  const compare = (i: number, j: number) => compareItems(items[i]!, items[j]!);
  const ready: number[] = [];
  for (let i = 0; i < n; i++) if (blockers[i] === 0) ready.push(i);
  ready.sort(compare);

  const done = new Array<boolean>(n).fill(false);
  const result: T[] = [];
  while (result.length < n) {
    // A cycle should be impossible for non-overlapping footprints; if one appears
    // anyway, fall back to the smallest remaining item so the sort still finishes.
    const next = ready.length > 0 ? ready.shift()! : smallestRemaining(done, compare);
    if (done[next]) continue;
    done[next] = true;
    result.push(items[next]!);
    for (const f of followers[next]!) {
      blockers[f]!--;
      if (blockers[f] === 0 && !done[f]) insertSorted(ready, f, compare);
    }
  }
  return result;
}

function overlapsHorizontally(a: Footprint, b: Footprint): boolean {
  // Horizontal screen extent in half-tile units: from the left vertex (x - (y + size))
  // to the right vertex ((x + size) - y). Sprites are as wide as their footprint.
  const aLeft = a.x - a.y - a.size;
  const aRight = a.x - a.y + a.size;
  const bLeft = b.x - b.y - b.size;
  const bRight = b.x - b.y + b.size;
  return aLeft < bRight && bLeft < aRight;
}

function compareItems(a: DepthItem, b: DepthItem): number {
  return (
    frontCornerDepth(a.footprint) - frontCornerDepth(b.footprint) ||
    a.footprint.x - b.footprint.x ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

function insertSorted(list: number[], value: number, compare: (a: number, b: number) => number) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (compare(list[mid]!, value) <= 0) lo = mid + 1;
    else hi = mid;
  }
  list.splice(lo, 0, value);
}

function smallestRemaining(done: boolean[], compare: (a: number, b: number) => number): number {
  let best = -1;
  for (let i = 0; i < done.length; i++) {
    if (!done[i] && (best === -1 || compare(i, best) < 0)) best = i;
  }
  return best;
}

/** Where something moving on one tile goes among the sorted objects. */
export interface DepthSlot {
  /** How many objects are drawn before it. */
  index: number;
  /** Objects in front of the tile that come before `index` anyway (should be 0). */
  conflicts: number;
}

/**
 * For things that move among the objects (cars, people): given the sorted
 * objects' footprints (view space; undefined for items with none), returns a
 * lookup from a view tile to the place in that order where something standing
 * on the tile is drawn: after every object behind the tile, before every object
 * in front of it. Objects on the tile itself (a bridge's parapet) come after it,
 * except ground drawn again among the objects (`ground`, a raised tile's cap,
 * RenderItem.cap): that is the surface the thing stands on, so it comes
 * before (fix 08.0: a car on a raised road disappeared under its own tile).
 */
export function depthSlots(
  footprints: readonly (Footprint | undefined)[],
  ground?: readonly boolean[],
): (x: number, y: number) => DepthSlot {
  // Objects by the unit columns of screen width they cover (half-tile units).
  const columns = new Map<number, number[]>();
  footprints.forEach((f, i) => {
    if (!f) return;
    for (let k = f.x - f.y - f.size; k < f.x - f.y + f.size; k++) {
      let list = columns.get(k);
      if (!list) columns.set(k, (list = []));
      list.push(i);
    }
  });
  const cache = new Map<string, DepthSlot>();
  return (x, y) => {
    const k = `${x},${y}`;
    const hit = cache.get(k);
    if (hit) return hit;
    const t: Footprint = { x, y, size: 1 };
    let behind = -1;
    const front: number[] = [];
    for (const c of [x - y - 1, x - y])
      for (const i of columns.get(c) ?? []) {
        const f = footprints[i]!;
        if (isBehind(f, t)) behind = Math.max(behind, i);
        else if (ground?.[i] && f.size === 1 && f.x === x && f.y === y)
          behind = Math.max(behind, i);
        else if (isBehind(t, f)) front.push(i);
      }
    const slot = { index: behind + 1, conflicts: front.filter((i) => i <= behind).length };
    cache.set(k, slot);
    return slot;
  };
}
