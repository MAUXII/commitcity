import { describe, expect, it } from "vitest";
import type { Decoration, RoadTile } from "@/core/model";
import { planStrolls, strollAt } from "./parks";

// A small park: a street along y = -1, a gate at (2, 0) going down to a bend,
// along and round to a path that ends at a pond's edge.
//
//   y=0   . . P . .        P(2,0) links up (gate) and down
//   y=1   . . P P P        (2,1) bend, (3,1) straight, (4,1) bend
//   y=2   . . . . P ~      (4,2) a bend ending at the water to +x
const path = (x: number, y: number, links: number): Decoration => ({
  x,
  y,
  kind: "footpath",
  variant: 0,
  repoId: "park:1",
  links,
});
// Bits: 1 +x, 2 +y, 4 −x, 8 −y.
const decorations: Decoration[] = [
  path(2, 0, 8 | 2),
  path(2, 1, 8 | 1),
  path(3, 1, 4 | 1),
  path(4, 1, 4 | 2),
  path(4, 2, 8 | 1),
  { x: 0, y: 3, kind: "bench", variant: 0, repoId: "park:1", side: 0 },
];
const roads: RoadTile[] = [0, 1, 2, 3, 4].map((x) => ({ x, y: -1 }) as RoadTile);
/** The corners the bends curve round, from their tile's middle. */
const BENDS: Record<string, [number, number]> = {
  "2,1": [0.5, -0.5],
  "4,1": [-0.5, 0.5],
  "4,2": [0.5, -0.5],
};
const options = { seed: "octocat", walkerLooks: 20 };
const onPath = new Set(decorations.filter((d) => d.links).map((d) => `${d.x},${d.y}`));

describe("planStrolls", () => {
  const strolls = planStrolls(decorations, roads, options);

  it("puts people on a park's paths, as many as it has room for", () => {
    expect(strolls.length).toBeGreaterThan(0);
    expect(strolls.length).toBeLessThanOrEqual(8);
  });

  it("is deterministic", () => {
    const again = planStrolls(decorations, roads, options);
    for (let t = 0; t < 300; t += 7.3)
      strolls.forEach((s, i) => expect(strollAt(again[i]!, t)).toEqual(strollAt(s, t)));
  });

  it("keeps every stroller on the path tiles, moving without jumps", () => {
    for (const s of strolls) {
      let last: { x: number; y: number } | null = null;
      for (let t = 0; t < 600; t += 0.1) {
        const p = strollAt(s, t);
        expect(onPath.has(`${Math.floor(p.x)},${Math.floor(p.y)}`)).toBe(true);
        if (last) expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(0.05);
        last = p;
      }
    }
  });

  it("stays near the middle of the path (it is 0.375 tiles wide)", () => {
    for (const s of strolls)
      for (let t = 0; t < 600; t += 0.5) {
        const p = strollAt(s, t);
        const fx = p.x - Math.floor(p.x) - 0.5;
        const fy = p.y - Math.floor(p.y) - 0.5;
        const tile = `${Math.floor(p.x)},${Math.floor(p.y)}`;
        // A bend is a quarter ring round the corner between its two sides.
        const corner = BENDS[tile];
        if (!corner) expect(Math.min(Math.abs(fx), Math.abs(fy))).toBeLessThan(0.19);
        else {
          expect(Math.abs(Math.hypot(fx - corner[0], fy - corner[1]) - 0.5)).toBeLessThan(0.19);
        }
      }
  });

  it("stops at the water and goes out of the gate now and then", () => {
    let looked = false;
    let away = false;
    for (const s of strolls)
      for (let t = 0; t < 2000; t += 1) {
        const p = strollAt(s, t);
        if (!p.moving && !p.away && p.heading === 0 && Math.floor(p.x) === 4) looked = true;
        if (p.away) away = true;
      }
    expect(looked).toBe(true);
    expect(away).toBe(true);
  });

  it("walks a square's free paving, round what stands on it", () => {
    const squares = [];
    for (let y = 10; y < 14; y++) for (let x = 10; x < 14; x++) squares.push({ x, y });
    const statue: Decoration = { x: 11, y: 11, kind: "statue", variant: 0, repoId: "park:2" };
    const street = [10, 11, 12, 13].map((x) => ({ x, y: 9 }) as RoadTile);
    const people = planStrolls([statue], street, options, squares);
    expect(people.length).toBeGreaterThan(0);
    for (const s of people) {
      let last: { x: number; y: number } | null = null;
      for (let t = 0; t < 600; t += 0.1) {
        const p = strollAt(s, t);
        if (last) expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(0.05);
        last = p;
        const tile = `${Math.floor(p.x)},${Math.floor(p.y)}`;
        expect(tile).not.toBe("11,11");
        expect(Math.floor(p.x)).toBeGreaterThanOrEqual(10);
        expect(Math.floor(p.y)).toBeGreaterThanOrEqual(10);
      }
    }
  });

  it("leaves a city without paths empty", () => {
    expect(planStrolls([], roads, options)).toEqual([]);
  });
});
