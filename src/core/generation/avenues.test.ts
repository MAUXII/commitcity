import { describe, expect, it } from "vitest";
import type { RoadTile } from "@/core/model";
import { DIVIDED_RUN, divideAvenues } from "./avenues";

const bounds = { minX: -40, minY: -40, maxX: 40, maxY: 40 };
const everywhere = { bounds, open: () => true, dividable: () => true };

/** An avenue along x from x0 to x1 at y = 0. */
const straight = (x0: number, x1: number): RoadTile[] =>
  Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ x: x0 + i, y: 0, kind: "avenue" }));

describe("divideAvenues", () => {
  it("lays a second carriageway two tiles off a long straight avenue, linked at both ends", () => {
    const { roads, medians } = divideAvenues(straight(-20, 20), everywhere);
    const ys = new Set(roads.map((r) => r.y));
    expect(roads.length).toBeGreaterThan(DIVIDED_RUN);
    // The carriageway lies on one side, its two links in the median's row.
    const side = [...ys].find((y) => Math.abs(y) === 2)!;
    expect(ys).toEqual(new Set([side, side / 2]));
    expect(roads.filter((r) => r.y === side / 2)).toHaveLength(2);
    // The median fills the rest of the row between the carriageways.
    expect(medians.every((m) => m.y === side / 2)).toBe(true);
    expect(medians.length + 2).toBe(roads.filter((r) => r.y === side).length);
  });

  it("leaves a short avenue single", () => {
    expect(divideAvenues(straight(0, DIVIDED_RUN - 2), everywhere).roads).toEqual([]);
  });

  it("keeps clear of other roads and of land that is not open", () => {
    // A road parallel to the avenue three tiles away on one side, nothing open on the other.
    const parallel = straight(-20, 20).map((r) => ({ x: r.x, y: 3 }));
    const { roads } = divideAvenues([...straight(-20, 20), ...parallel], {
      ...everywhere,
      open: (_x, y) => y > 0,
    });
    expect(roads).toEqual([]);
  });

  it("stops short of a bridge with a link, and runs on past the map's edge", () => {
    const { roads, medians } = divideAvenues(straight(-40, 40), {
      ...everywhere,
      dividable: (x) => x < 0,
    });
    expect(Math.max(...roads.map((r) => r.x))).toBe(-1);
    // A link at the bridge end, none at the edge: the median reaches it.
    const links = roads.filter((r) => Math.abs(r.y) === 1);
    expect(links.map((r) => r.x)).toEqual([-1]);
    expect(Math.min(...medians.map((m) => m.x))).toBe(bounds.minX);
  });

  it("continues a carriageway already laid, from where it ends", () => {
    // The map's part (x <= 0) is divided at y = 2; the land beyond goes on.
    const laid = Array.from({ length: 21 }, (_, i) => ({
      x: -20 + i,
      y: 2,
      kind: "avenue" as const,
    }));
    const { roads, medians } = divideAvenues([...straight(-20, 30), ...laid], everywhere);
    const twin = roads.filter((r) => r.y === 2).map((r) => r.x);
    expect(Math.min(...twin)).toBe(1);
    expect(Math.max(...twin)).toBe(30);
    // No link where it joins the carriageway already there, one at the far end.
    expect(roads.filter((r) => r.y === 1).map((r) => r.x)).toEqual([30]);
    expect(medians.every((m) => m.y === 1 && m.x > 0)).toBe(true);
  });
});
