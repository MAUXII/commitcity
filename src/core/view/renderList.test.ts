import { describe, expect, it } from "vitest";
import tiny from "../../../fixtures/tiny.json";
import { PLACEHOLDER_CATALOG } from "@/core/assets";
import { generateCity } from "@/core/generation";
import { type CityModel, type RoadKind, parseCityInput } from "@/core/model";
import { isBehind } from "./depth";
import { rotateFootprint } from "./orientation";
import { TILE_32, footprintAnchor, screenToWorld } from "./projection";
import {
  forkPiece,
  buildRenderList,
  buildingKey,
  parseBuildingKey,
  roadKey,
  roadMask,
  sidewalkEnd,
} from "./renderList";
import type { Orientation } from "./types";

const ORIENTATIONS: Orientation[] = [0, 1, 2, 3];
const city = generateCity(parseCityInput(tiny), PLACEHOLDER_CATALOG);

/** A hand-made city: a plus-shaped road crossing and two buildings. */
const plus: CityModel = {
  generatorVersion: 0,
  catalogVersion: "test",
  bounds: { minX: -3, minY: -3, maxX: 3, maxY: 3 },
  ground: [],
  roads: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ],
  buildings: [
    {
      repoId: "big",
      manifestId: "placeholder-brick-2",
      origin: { x: 1, y: 1 },
      footprint: 2,
      family: "brick",
      facing: 1,
      level: 2,
      variant: "default",
      isAnnex: false,
    },
  ],
  decorations: [{ x: 3, y: 1, kind: "tree", variant: 0, repoId: "big" }],
  aggregates: [],
};

describe("buildRenderList", () => {
  it.each(ORIENTATIONS)("keeps every item of the tiny city at orientation %i", (o) => {
    const list = buildRenderList(city, o, TILE_32);
    expect(list.ground).toHaveLength(city.ground.length);
    expect(list.roads).toHaveLength(city.roads.length);
    // A bridge or ramp: its deck under the road, its parapet an object.
    expect(list.objects).toHaveLength(
      city.buildings.length + city.decorations.length + list.under.length,
    );
    expect(
      list.objects
        .filter((i) => i.pickId)
        .map((i) => i.pickId)
        .sort(),
    ).toEqual(city.buildings.map((b) => b.repoId).sort());
  });

  it.each(ORIENTATIONS)(
    "anchors buildings at their rotated front vertex at orientation %i",
    (o) => {
      const list = buildRenderList(city, o, TILE_32);
      for (const b of city.buildings) {
        const item = list.objects.find((i) => i.pickId === b.repoId)!;
        const anchor = footprintAnchor(
          rotateFootprint({ ...b.origin, size: b.footprint }, o),
          TILE_32,
        );
        expect([item.screenX, item.screenY]).toEqual([anchor.x, anchor.y]);
      }
    },
  );

  it.each(ORIENTATIONS)("draws objects back to front at orientation %i", (o) => {
    const list = buildRenderList(city, o, TILE_32);
    const footprints = list.objects.map((item) => {
      const size = item.pickId
        ? city.buildings.find((b) => b.repoId === item.pickId)!.footprint
        : 1;
      // Recover the view footprint from the anchor: the front vertex is (x + size, y + size).
      const front = screenToWorld({ x: item.screenX, y: item.screenY }, TILE_32);
      return { x: front.x - size, y: front.y - size, size };
    });
    footprints.forEach((a, i) =>
      footprints.forEach((b, j) => {
        if (isBehind(a, b)) expect(i, `${i} must be drawn before ${j}`).toBeLessThan(j);
      }),
    );
    list.objects.forEach((item, i) => expect(item.depth).toBe(i));
  });

  it.each(ORIENTATIONS)("rotates building views with the map at orientation %i", (o) => {
    const item = buildRenderList(plus, o, TILE_32).objects.find((i) => i.pickId === "big")!;
    expect(parseBuildingKey(item.textureKey)).toEqual({
      manifestId: "placeholder-brick-2",
      view: (1 + o) % 4,
      variant: "default",
      level: 2,
    });
  });

  it("matches the stored render list of the tiny city in all four orientations", () => {
    const summary = ORIENTATIONS.map((o) => {
      const list = buildRenderList(city, o, TILE_32);
      return {
        orientation: o,
        objects: list.objects.map((i) => `${i.textureKey} @${i.screenX},${i.screenY}`),
        roadShapes: [...new Set(list.roads.map((r) => r.textureKey))].sort(),
      };
    });
    expect(summary).toMatchSnapshot();
  });
});

describe("road auto-tiling", () => {
  const masks = (o: Orientation) => {
    const list = buildRenderList(plus, o, TILE_32);
    return list.roads.map((r) => {
      const t = screenToWorld({ x: r.screenX, y: r.screenY }, TILE_32);
      return `${t.x},${t.y}:${r.textureKey}`;
    });
  };

  it("connects a crossing, straights, and dead ends at orientation 0", () => {
    expect(masks(0).sort()).toEqual(
      [
        `0,0:${roadKey(0b1111)}`,
        `1,0:${roadKey(0b0101)}`,
        `2,0:${roadKey(0b0100)}`,
        `-1,0:${roadKey(0b0001)}`,
        `0,1:${roadKey(0b1000)}`,
        `0,-1:${roadKey(0b0010)}`,
      ].sort(),
    );
  });

  it("keeps the same number of each shape in every orientation", () => {
    const shapeCounts = (o: Orientation) => {
      const counts = new Map<number, number>();
      for (const entry of masks(o)) {
        const mask = Number(entry.split("/").pop());
        const bits = [0, 1, 2, 3].filter((b) => mask & (1 << b)).length;
        counts.set(bits, (counts.get(bits) ?? 0) + 1);
      }
      return [...counts.entries()].sort();
    };
    for (const o of ORIENTATIONS) expect(shapeCounts(o)).toEqual(shapeCounts(0));
  });

  it("lets a dirt road meet a paved one at its edge, not as a junction", () => {
    const model: CityModel = {
      ...plus,
      roads: [
        { x: -1, y: 0, kind: "avenue" },
        { x: 0, y: 0, kind: "avenue" },
        { x: 1, y: 0, kind: "avenue" },
        { x: 0, y: 1, kind: "track" },
        { x: 0, y: -1, kind: "lane" },
      ],
    };
    const keys = new Map(
      buildRenderList(model, 0, TILE_32).roads.map((r) => {
        const t = screenToWorld({ x: r.screenX, y: r.screenY }, TILE_32);
        return [`${t.x},${t.y}`, r.textureKey];
      }),
    );
    expect(keys.get("0,0")).toBe(roadKey(0b0101, "avenue"));
    expect(keys.get("0,1")).toBe(roadKey(0b1000, "track"));
    expect(keys.get("0,-1")).toBe(roadKey(0b0010, "lane"));
  });

  it("reads neighbors in view space", () => {
    const roads = new Set(["1,0", "0,-1"]);
    expect(roadMask({ x: 0, y: 0 }, roads)).toBe(0b1001);
  });

  it("gives every road in a generated city at least one neighbor", () => {
    for (const r of buildRenderList(city, 0, TILE_32).roads)
      expect(r.textureKey).not.toBe(roadKey(0));
  });
});

describe("building keys", () => {
  it("round-trips through parseBuildingKey", () => {
    const key = {
      manifestId: "placeholder-civic-4",
      view: 3 as const,
      variant: "abandoned",
      level: 3,
    };
    expect(parseBuildingKey(buildingKey(key))).toEqual(key);
    expect(parseBuildingKey("ground/grass/0")).toBeNull();
  });

  it("draws a bridge level over the water, with the road on each bank ramping up to it", () => {
    const ground = [-1, 0, 1, 2, 3, 4].map((x) => ({
      x,
      y: 0,
      kind: x === 1 || x === 2 ? ("water" as const) : ("grass" as const),
      variant: 0,
    }));
    const bridged: CityModel = {
      ...plus,
      bounds: { minX: -1, minY: 0, maxX: 4, maxY: 0 },
      ground,
      roads: [
        { x: -1, y: 0 },
        { x: 0, y: 0 },
        { x: 1, y: 0, h: 4 },
        { x: 2, y: 0, h: 4 },
        { x: 3, y: 0 },
        { x: 4, y: 0 },
      ],
      buildings: [],
      decorations: [],
    };
    for (const o of ORIENTATIONS) {
      const list = buildRenderList(bridged, o, TILE_32);
      const under = list.under.map((i) => i.textureKey);
      expect(under.filter((k) => k === `structure/bridge/back/${o % 2}`)).toHaveLength(2);
      // The banks ramp up toward the deck, which lies on opposite sides of them.
      const ramps = under.filter((k) => k.startsWith("structure/bridge/ramp-back/"));
      expect(ramps.map((k) => Number(k.split("/").pop())).sort()).toEqual(
        o % 2 === 0 ? [0, 2] : [1, 3],
      );
      expect(list.objects).toHaveLength(4);
      // The deck is level; its sides are the sprites', so no wall stands under it.
      const corners = list.roads.map((r) => r.corners);
      expect(corners.filter((c) => c?.every((h) => h === 4))).toHaveLength(2);
      expect(corners.filter((c) => c && Math.min(...c) === 0 && Math.max(...c) === 4)).toHaveLength(
        2,
      );
      expect(list.walls).toHaveLength(0);
    }
  });
});

describe("sidewalkEnd", () => {
  const kinds = (entries: [string, RoadKind | undefined][]) => new Map(entries);
  it("tapers a straight town street toward the road out of town it runs on as", () => {
    const at = kinds([
      ["0,0", "residential"],
      ["1,0", "rural"],
      ["-1,0", "residential"],
    ]);
    expect(sidewalkEnd({ x: 0, y: 0 }, 5, "residential", at)).toBe(0);
    expect(roadKey(5, "residential", 0)).toBe("road/residential/5-end0");
  });
  it("leaves junctions, bends, country roads and streets between two town streets alone", () => {
    const at = kinds([
      ["1,0", undefined],
      ["-1,0", "residential"],
      ["0,1", "rural"],
    ]);
    expect(sidewalkEnd({ x: 0, y: 0 }, 5, undefined, at)).toBeUndefined();
    expect(sidewalkEnd({ x: 0, y: 0 }, 7, undefined, at)).toBeUndefined();
    expect(sidewalkEnd({ x: 0, y: 0 }, 5, "rural", at)).toBeUndefined();
  });
});

describe("forkPiece", () => {
  // A divided avenue along +x: one carriageway from the edge, a fork block of
  // three rows, then two carriageways at y = ±1 round a median on y = 0 (04.3).
  const roads = new Set<string>();
  const kinds = new Map<string, RoadKind>();
  const add = (x: number, y: number) => {
    roads.add(`${x},${y}`);
    kinds.set(`${x},${y}`, "avenue");
  };
  for (let x = -3; x < 0; x++) add(x, 0);
  for (let x = 0; x < 3; x++) for (let y = -1; y <= 1; y++) add(x, y);
  for (let x = 3; x < 8; x++) {
    add(x, -1);
    add(x, 1);
  }

  it("names each tile of the fork block by its row and lane", () => {
    for (let x = 0; x < 3; x++)
      for (let y = -1; y <= 1; y++)
        expect(forkPiece({ x, y }, roads, kinds)).toEqual({ side: 0, row: x, lane: y + 1 });
  });

  it("leaves the single road and the carriageways alone", () => {
    expect(forkPiece({ x: -1, y: 0 }, roads, kinds)).toBeUndefined();
    expect(forkPiece({ x: 4, y: 1 }, roads, kinds)).toBeUndefined();
  });

  it("needs an avenue", () => {
    const streets = new Map([...kinds].map(([k]) => [k, "street" as RoadKind]));
    expect(forkPiece({ x: 1, y: 0 }, roads, streets)).toBeUndefined();
  });
});
