import { describe, expect, it } from "vitest";
import type { RoadTile } from "@/core/model";
import { FORK_ROWS } from "@/core/assets";
import { DIVIDED_RUN, divideAvenues } from "./avenues";

const bounds = { minX: -40, minY: -40, maxX: 40, maxY: 40 };
const everywhere = { bounds, open: () => true, dividable: () => true };

/** An avenue along x from x0 to x1 at y = 0. */
const straight = (x0: number, x1: number): RoadTile[] =>
  Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ x: x0 + i, y: 0, kind: "avenue" }));

describe("divideAvenues", () => {
  it("splits a long straight avenue round a median on its own line, forking evenly at both ends", () => {
    const { roads, medians, noses } = divideAvenues(straight(-20, 20), everywhere);
    expect(roads.length).toBeGreaterThan(2 * DIVIDED_RUN);
    // A carriageway on each side, the same length, mirror images.
    const above = roads.filter((r) => r.y === -1).map((r) => r.x);
    const below = roads.filter((r) => r.y === 1).map((r) => r.x);
    expect(roads.every((r) => Math.abs(r.y) === 1)).toBe(true);
    expect(above).toEqual(below);
    // The median is the line between the forks: each fork's rows stay road,
    // the nose on mown grass beyond its first row.
    expect(medians.every((m) => m.y === 0)).toBe(true);
    const xs = medians.map((m) => m.x);
    expect(Math.min(...xs)).toBe(Math.min(...above) + FORK_ROWS);
    expect(Math.max(...xs)).toBe(Math.max(...above) - FORK_ROWS);
    expect(medians).toHaveLength(above.length - 2 * FORK_ROWS);
    expect(noses).toHaveLength(2 * (FORK_ROWS - 1));
    // Bare grass at the nose, trees only further on.
    expect(Math.min(...medians.map((m) => m.nose))).toBe(0);
  });

  it("leaves a short avenue single", () => {
    expect(divideAvenues(straight(0, DIVIDED_RUN - 2), everywhere).roads).toEqual([]);
  });

  it("keeps clear of other roads and of land that is not open", () => {
    // A road parallel to the avenue two tiles away on one side.
    const parallel = straight(-20, 20).map((r) => ({ x: r.x, y: 2 }));
    expect(divideAvenues([...straight(-20, 20), ...parallel], everywhere).roads).toEqual([]);
    // Nothing open on one side.
    expect(
      divideAvenues(straight(-20, 20), { ...everywhere, open: (_x, y) => y > 0 }).roads,
    ).toEqual([]);
  });

  it("forks short of a bridge, and runs on past the map's edge", () => {
    const { roads, medians } = divideAvenues(straight(-40, 40), {
      ...everywhere,
      dividable: (x) => x < 0,
    });
    expect(Math.max(...roads.map((r) => r.x))).toBe(-1);
    // A fork at the bridge end: its rows stay road. None at the edge: the median reaches it.
    expect(Math.max(...medians.map((m) => m.x))).toBe(-1 - FORK_ROWS);
    expect(Math.min(...medians.map((m) => m.x))).toBe(bounds.minX);
  });

  it("lets a side street cross the median", () => {
    const street: RoadTile[] = [
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 0, y: 3 },
    ];
    const { roads, medians } = divideAvenues([...straight(-20, 20), ...street], everywhere);
    expect(medians.some((m) => m.x === 0)).toBe(false);
    expect(medians.some((m) => m.x === -1)).toBe(true);
    expect(roads.some((r) => r.x === 0 && r.y === -1)).toBe(true);
    expect(roads.some((r) => r.x === 0 && r.y === 1)).toBe(false);
  });

  it("continues carriageways that come in from beyond the map's edge", () => {
    // The map's part (x <= 0) is divided round y = 0; the land beyond goes on.
    const laid: RoadTile[] = [-1, 1].flatMap((y) =>
      Array.from({ length: 21 }, (_, i) => ({ x: -20 + i, y, kind: "avenue" as const })),
    );
    const { roads, medians } = divideAvenues([...straight(1, 30), ...laid], everywhere);
    const above = roads.filter((r) => r.y === -1).map((r) => r.x);
    expect(Math.min(...above)).toBe(1);
    expect(Math.max(...above)).toBe(30);
    // No fork where it joins, one at the far end.
    expect(Math.min(...medians.map((m) => m.x))).toBe(1);
    expect(Math.max(...medians.map((m) => m.x))).toBe(30 - FORK_ROWS);
  });

  it("forks at once where carriageways come in but the land beyond cannot be divided", () => {
    const laid: RoadTile[] = [-1, 1].flatMap((y) =>
      Array.from({ length: 21 }, (_, i) => ({ x: -20 + i, y, kind: "avenue" as const })),
    );
    const { roads, medians } = divideAvenues([...straight(1, 30), ...laid], {
      ...everywhere,
      open: () => false,
    });
    expect(roads.map((r) => `${r.x},${r.y}`).sort()).toEqual(["1,-1", "1,1"]);
    expect(medians).toEqual([]);
  });
});
