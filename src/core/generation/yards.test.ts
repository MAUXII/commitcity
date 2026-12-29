import { describe, expect, it } from "vitest";
import { tileKey } from "./surroundings";
import { yardsOf } from "./yards";

// A 6 × 6 block: a row of three 2-tile houses along its +y street, facing it,
// and one house on its −y street, facing away from the block.
const block = { x: 0, y: 0, w: 6, h: 6 };
const front = [0, 2, 4].map((x) => ({ x, y: 4, size: 2, facing: 1 as const }));
const back = { x: 0, y: 0, size: 2, facing: 3 as const };
const under = (houses: readonly { x: number; y: number; size: number }[]) => {
  const tiles = new Set<number>();
  for (const h of houses)
    for (let dx = 0; dx < h.size; dx++)
      for (let dy = 0; dy < h.size; dy++) tiles.add(tileKey(h.x + dx, h.y + dy));
  return tiles;
};

describe("yardsOf", () => {
  it("gives each house the land behind it, up to the middle of the block", () => {
    const houses = [...front, back];
    const taken = under(houses);
    const { yards } = yardsOf("o", block, houses, (x, y) => !taken.has(tileKey(x, y)));
    // Behind the front houses, row 3 (their half) belongs to the house in front.
    for (const [i, h] of front.entries()) expect(yards.get(tileKey(h.x, 3))).toBe(i);
    // The back house takes its half; where the far half has no house, the front
    // gardens reach past the middle.
    expect(yards.get(tileKey(0, 2))).toBe(3);
    expect(yards.get(tileKey(1, 2))).toBe(3);
    expect(yards.get(tileKey(2, 2))).toBe(1);
    expect(yards.get(tileKey(5, 2))).toBe(2);
  });

  it("divides gardens from each other and from open land, one material per house", () => {
    const taken = under(front);
    const open = (x: number, y: number) => !taken.has(tileKey(x, y));
    const { yards, dividers } = yardsOf("o", block, front, open);
    const kinds = new Map<number, Set<string>>();
    for (const d of dividers) {
      const n = d.edge === 0 ? tileKey(d.x + 1, d.y) : tileKey(d.x, d.y + 1);
      const a = yards.get(tileKey(d.x, d.y));
      const b = yards.get(n);
      expect(a ?? b).not.toBeUndefined();
      expect(a).not.toBe(b);
      const owner = a === undefined ? b! : b === undefined ? a : Math.min(a, b);
      kinds.set(owner, (kinds.get(owner) ?? new Set()).add(d.kind));
    }
    expect(dividers.length).toBeGreaterThan(0);
    for (const k of kinds.values()) expect(k.size).toBe(1);
  });

  it("keeps a garden in proportion to its house", () => {
    const small = [{ x: 0, y: 5, size: 1, facing: 1 as const }];
    const taken = under(small);
    const { yards } = yardsOf("o", block, small, (x, y) => !taken.has(tileKey(x, y)));
    // Two tiles deep behind a one-tile cottage.
    expect([...yards.keys()].sort()).toEqual([tileKey(0, 3), tileKey(0, 4)].sort());
  });

  it("is deterministic", () => {
    const taken = under(front);
    const open = (x: number, y: number) => !taken.has(tileKey(x, y));
    expect(yardsOf("o", block, front, open)).toEqual(yardsOf("o", block, front, open));
  });
});
