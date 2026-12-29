import { describe, expect, it } from "vitest";
import type { RoadTile } from "@/core/model";
import { levelLaneBends, straightRoad } from "./levels";

describe("levelLaneBends", () => {
  it("gives touching bends of a lane one height, and leaves straights to ramp", () => {
    // An S-bend: (0,0)-(1,0) bend at (1,0), bend at (1,1), then on to (2,1)-(3,1).
    const roads: RoadTile[] = [
      { x: -1, y: 0, kind: "lane", h: 10 },
      { x: 0, y: 0, kind: "lane", h: 11 },
      { x: 1, y: 0, kind: "lane", h: 13 },
      { x: 1, y: 1, kind: "lane", h: 16 },
      { x: 2, y: 1, kind: "lane", h: 17 },
      { x: 3, y: 1, kind: "lane", h: 19 },
    ];
    levelLaneBends(roads);
    const h = (x: number, y: number) => roads.find((r) => r.x === x && r.y === y)!.h;
    expect(h(1, 0)).toBe(13);
    expect(h(1, 1)).toBe(13);
    expect(h(0, 0)).toBe(11);
    expect(h(2, 1)).toBe(17);
  });

  it("takes the height of a town road the lane joins", () => {
    const roads: RoadTile[] = [
      { x: 0, y: 0, h: 8 },
      { x: 0, y: 1, h: 8 },
      { x: 1, y: 1, kind: "lane", h: 11 },
      { x: 1, y: 2, kind: "lane", h: 12 },
    ];
    levelLaneBends(roads);
    expect(roads[0]!.h).toBe(8);
    expect(roads[2]!.h).toBe(8);
    expect(roads[3]!.h).toBe(8);
  });

  it("knows a straight from a bend", () => {
    const set = new Set(["0,0", "1,0", "2,0", "2,1"]);
    const isRoad = (x: number, y: number) => set.has(`${x},${y}`);
    expect(straightRoad(1, 0, isRoad)).toBe(true);
    expect(straightRoad(2, 0, isRoad)).toBe(false);
    expect(straightRoad(0, 0, isRoad)).toBe(false);
  });
});
