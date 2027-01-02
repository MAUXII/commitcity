import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { type RenderItem, TILE_32, worldToScreen } from "../../../src/core/view";
import { auditRoads, edgeProfile } from "./roads";

const read = (kind: string, name: string) =>
  PNG.sync.read(readFileSync(join("assets", "roads", kind, `${name}.png`)));

const tiles = new Map(
  [
    ["avenue", "mask-5"],
    ["avenue", "mask-7"],
    ["avenue", "mask-13"],
    ["track", "mask-2"],
    ["track", "mask-8"],
  ].map(([kind, name]) => [`road/${kind}/${name!.slice(5)}`, read(kind!, name!)]),
);

const item = (x: number, y: number, textureKey: string): RenderItem => {
  const s = worldToScreen({ x, y }, TILE_32);
  return { layer: "road", textureKey, screenX: s.x, screenY: s.y, depth: 0 };
};

describe("road edge profiles", () => {
  it("see a straight avenue open along its axis and closed across it", () => {
    const png = read("avenue", "mask-5");
    expect(edgeProfile(png, 0, "opaque").span).not.toBeNull();
    expect(edgeProfile(png, 2, "opaque").span).not.toBeNull();
    expect(edgeProfile(png, 1, "opaque").span).toBeNull();
    expect(edgeProfile(png, 3, "opaque").span).toBeNull();
  });
});

describe("auditRoads", () => {
  it("passes a straight avenue with a track meeting it at its edge (04.3 rule)", () => {
    const roads = [
      item(-1, 0, "road/avenue/5"),
      item(0, 0, "road/avenue/5"),
      item(1, 0, "road/avenue/5"),
      item(0, 1, "road/track/8"),
    ];
    const found = auditRoads(roads, 0, tiles).filter((f) => f.world!.x === 0 && f.world!.y === 0);
    expect(found).toEqual([]);
  });

  it("flags a track turning the avenue into a junction, as before 6360970", () => {
    const roads = [
      item(-1, 0, "road/avenue/5"),
      item(0, 0, "road/avenue/7"),
      item(1, 0, "road/avenue/5"),
      item(0, 1, "road/track/8"),
    ];
    const checks = auditRoads(roads, 0, tiles).map((f) => f.check);
    expect(checks).toContain("road-dirt-junction");
  });

  it("flags a road that opens toward nothing", () => {
    const checks = auditRoads([item(0, 0, "road/avenue/5")], 0, tiles).map((f) => f.check);
    expect(checks.filter((c) => c === "road-open-end")).toHaveLength(2);
  });

  it("flags a height step where two road tiles meet", () => {
    const a = item(0, 0, "road/avenue/5");
    const b = {
      ...item(1, 0, "road/avenue/5"),
      corners: [4, 4, 4, 4] as [number, number, number, number],
    };
    const c = item(2, 0, "road/avenue/5");
    const found = auditRoads(
      [item(-1, 0, "road/avenue/5"), a, b, c, item(3, 0, "road/avenue/5")],
      0,
      tiles,
    );
    expect(found.filter((f) => f.check === "road-height-step").length).toBeGreaterThan(0);
  });
});
