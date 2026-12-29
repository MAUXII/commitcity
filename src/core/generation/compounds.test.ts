import { describe, expect, it } from "vitest";
import { YARD_REACH, compoundOf } from "./compounds";

// A 10 × 5 block with a street along its +y side (y = 5) and one 2 × 2 works at (2, 2).
const block = { x: 0, y: 0, w: 10, h: 5 };
const works = [{ x: 2, y: 2, size: 2 }];
const inBlock = (x: number, y: number) => x >= 0 && x < 10 && y >= 0 && y < 5;
const underWorks = (x: number, y: number) => x >= 2 && x < 4 && y >= 2 && y < 4;
const open = (x: number, y: number) => inBlock(x, y) && !underWorks(x, y);
const road = (_x: number, y: number) => y === 5;
const fenceable = (x: number, y: number) => !underWorks(x, y) && !road(x, y);

describe("compoundOf", () => {
  const c = compoundOf("octocat", block, works, open, road, fenceable);
  const yard = new Set(c.yard.map((t) => `${t.x},${t.y}`));

  it("paves the open ground within reach of the works, and nothing further", () => {
    for (const t of c.yard) {
      expect(open(t.x, t.y)).toBe(true);
      expect(t.x).toBeLessThan(2 + 2 + YARD_REACH);
    }
    expect(yard.has("0,0")).toBe(true);
    expect(yard.has(`${2 + 2 + YARD_REACH},3`)).toBe(false);
  });

  it("offers a loading bay backed up to the works with the street straight ahead first", () => {
    expect(c.bays).toHaveLength(1);
    const first = c.bays[0]!.candidates[0]!;
    expect(first.y).toBe(4);
    expect(first.x === 2 || first.x === 3).toBe(true);
    // The street is on the bay's +y side.
    expect(first.side).toBe(1);
    for (const b of c.bays[0]!.candidates) expect(yard.has(`${b.x},${b.y}`)).toBe(true);
  });

  it("fences the yard from other land, never from the street", () => {
    expect(c.fences.length).toBeGreaterThan(0);
    for (const f of c.fences) {
      const [a, b] = [
        { x: f.x, y: f.y },
        f.edge === 0 ? { x: f.x + 1, y: f.y } : { x: f.x, y: f.y + 1 },
      ];
      const inYard = [a, b].filter((t) => yard.has(`${t.x},${t.y}`));
      expect(inYard).toHaveLength(1);
      expect(road(a.x, a.y) || road(b.x, b.y)).toBe(false);
    }
  });

  it("stores goods against walls and fences, never at the street, and is deterministic", () => {
    expect(c.stock.length).toBeGreaterThan(0);
    for (const t of c.stock) {
      expect(road(t.x, t.y + 1)).toBe(false);
      const against = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => !yard.has(`${t.x + dx!},${t.y + dy!}`));
      expect(against).toBe(true);
    }
    expect(compoundOf("octocat", block, works, open, road, fenceable)).toEqual(c);
  });

  it("has nothing without works", () => {
    expect(compoundOf("octocat", block, [], open, road, fenceable).yard).toHaveLength(0);
  });
});
