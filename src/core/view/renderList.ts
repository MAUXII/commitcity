import type { CityModel, Decoration, GroundTile, RoadKind, RoadTile } from "@/core/model";
import { FORK_ROADS, FORK_ROWS, forkKey } from "@/core/assets";
import { type DepthItem, sortByDepth } from "./depth";
import { rotateFootprint, rotateSide, rotateTile } from "./orientation";
import { footprintAnchor, worldToScreen } from "./projection";
import type { Footprint, Orientation, Side, TileSize } from "./types";

/** One sprite to draw (ARCHITECTURE.md §4.4). Lists are already in draw order. */
export interface RenderItem {
  layer: "ground" | "road" | "object";
  /** Which texture to draw; see the key helpers below for the formats. */
  textureKey: string;
  /**
   * Integer screen pixels at 1×. Ground and road items: the tile's top vertex.
   * Objects: the footprint's front vertex, where the sprite's bottom-center goes.
   */
  screenX: number;
  screenY: number;
  /** Draw order within the layer, from back to front. */
  depth: number;
  /** Repository id for hit testing; buildings only. */
  pickId?: string;
  /**
   * Ground on a slope: heights in world pixels of the tile's top, right, bottom
   * and left corners. The renderer tilts the tile between them. Absent when flat.
   */
  corners?: [number, number, number, number];
  /**
   * Objects only: a piece of raised ground drawn again among the objects (its
   * tile's texture over `corners`, and its walls), so that it hides the foot of
   * a building standing lower behind it.
   */
  cap?: { walls: Wall[] };
  /** Objects on the map only: the footprint in view space, for placing moving things among them. */
  footprint?: Footprint;
}

/**
 * A retaining wall: the vertical face between a tile and a lower tile in front
 * of it (view +x or +y). Points are screen pixels at 1×: the top edge from left
 * to right, then the bottom edge from right to left.
 */
export interface Wall {
  points: [number, number, number, number, number, number, number, number];
  /** Which way it faces on screen: "left" faces the light, "right" is in shade. */
  face: "left" | "right";
}

/** How high the bridge deck sprites draw their deck over the tile's ground diamond, in world pixels. */
export const BRIDGE_RISE = 8;
/** How far a bridge ramp sprite climbs across its tile, in world pixels (one pak128 height step). */
export const RAMP_RISE = 4;

export interface RenderList {
  ground: RenderItem[];
  /**
   * What stands under the roads: the deck and arch of each bridge tile, drawn
   * over the water and under the road surface. Bottom-anchored like objects.
   */
  under: RenderItem[];
  roads: RenderItem[];
  /** Retaining walls, drawn over the ground and roads, under the objects. */
  walls: Wall[];
  objects: RenderItem[];
  /** Decorations of the land around the map, back to front; drawn behind `objects`. */
  far: RenderItem[];
}

/** Land around the map that is drawn with it (generation/outskirts.ts). */
export interface Surroundings {
  ground: readonly GroundTile[];
  /** Roads out of town past the map's edge (generation/routes.ts). */
  roads?: readonly RoadTile[];
  decorations: readonly Decoration[];
  /** Inclusive tile bounds of the map and the land around it. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /**
   * Natural water anywhere in the world (world tiles), so the land and water
   * past the land drawn follow the terrain to the horizon.
   */
  water?: (x: number, y: number) => unknown;
}

/** Neighbor bits in view space: 1 = +x, 2 = +y, 4 = -x, 8 = -y (same order as `Side`). */
export type RoadMask = number;

const SIDE_OFFSETS: readonly { x: number; y: number }[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

/**
 * CityModel + orientation → sorted render list. Pure: the renderer only creates
 * sprites for these items and never sorts or projects anything itself.
 */
/** Tile keys are numbers: x and y offset into [0, KEY_SPAN). */
const KEY_OFFSET = 8192;
const KEY_SPAN = 16384;

export function buildRenderList(
  model: CityModel,
  orientation: Orientation,
  tile: TileSize,
  around?: Surroundings,
): RenderList {
  const flat = <T extends { x: number; y: number }>(items: readonly T[]) =>
    items
      .map((item) => ({ item, view: rotateTile(item, orientation) }))
      .sort((a, b) => a.view.y - b.view.y || a.view.x - b.view.x);

  const groundTiles = flat(around ? [...model.ground, ...around.ground] : model.ground);
  // Water is auto-tiled like roads: shores face the neighbors that are land. Past
  // the edge of the map the sea goes on (the renderer's backdrop), so only land
  // tiles of the map make a shore.
  const land = new Set(
    groundTiles
      .filter(({ item }) => item.kind !== "water")
      .map(({ view }) => `${view.x},${view.y}`),
  );
  const waterSet: TileSet = { has: (k) => !land.has(k) };
  // Tiles by number (vk): this function looks them up hundreds of thousands of
  // times in a large city, and building a string key each time was most of its cost.
  const vk = (x: number, y: number) => (x + KEY_OFFSET) * KEY_SPAN + (y + KEY_OFFSET);
  const unkey = (k: number) =>
    [Math.floor(k / KEY_SPAN) - KEY_OFFSET, (k % KEY_SPAN) - KEY_OFFSET] as const;
  const waterTiles = new Set(
    groundTiles.filter(({ item }) => item.kind === "water").map(({ view }) => vk(view.x, view.y)),
  );
  // Heights. Natural ground slopes: a corner of it is as high as the average of
  // the tiles that share it. A terrace (a lot, a park) is flat at its own level,
  // and a road is level across and climbs along its length: a corner of it is
  // the average of the road tiles that share it. Where two tiles then disagree
  // along their common edge, a retaining wall fills the step.
  const heights = new Map<number, number>();
  const level = new Set<number>();
  for (const { item, view } of groundTiles) {
    if (item.h) heights.set(vk(view.x, view.y), item.h);
    if (item.level) level.add(vk(view.x, view.y));
  }
  const allRoads = around?.roads ? [...model.roads, ...around.roads] : model.roads;
  const roadHeights = new Map<number, number>();
  for (const r of allRoads) {
    const v = rotateTile(r, orientation);
    roadHeights.set(vk(v.x, v.y), r.h ?? 0);
  }
  // A road over water is a bridge: its deck is level, and the road on each bank
  // ramps up to it.
  const bridges = new Set([...roadHeights.keys()].filter((k) => waterTiles.has(k)));
  const corner = (x: number, y: number) =>
    ((heights.get(vk(x - 1, y - 1)) ?? 0) +
      (heights.get(vk(x, y - 1)) ?? 0) +
      (heights.get(vk(x - 1, y)) ?? 0) +
      (heights.get(vk(x, y)) ?? 0)) /
    4;
  /**
   * A corner of natural or graded ground: where it touches something laid out
   * (a road, a level lot, water) it meets the lowest of them, so the ground banks
   * down to it instead of standing over it on a wall; elsewhere it averages the
   * tiles around it.
   */
  const softCorner = (x: number, y: number) => {
    let low = Infinity;
    // The four tiles around the vertex, and which of their corners it is.
    const around: [number, number, number][] = [
      [x - 1, y - 1, 2],
      [x, y - 1, 3],
      [x - 1, y, 1],
      [x, y, 0],
    ];
    for (const [tx, ty, i] of around) {
      const k = vk(tx, ty);
      if (waterTiles.has(k) && !bridges.has(k)) low = Math.min(low, 0);
      else if (roadHeights.has(k)) low = Math.min(low, roadCorners(tx, ty)[i]!);
      else if (level.has(k)) low = Math.min(low, heights.get(k) ?? 0);
    }
    return low < Infinity ? low : corner(x, y);
  };
  // A road climbs only along a straight stretch, as a plane tilted along its
  // length, so its markings stay straight; crossings, bends, ends and bridges
  // are level, and the straight tiles beside them ramp to meet them.
  const isRoad = (x: number, y: number) => roadHeights.has(vk(x, y));
  const straightAxis = (x: number, y: number): 0 | 1 | null => {
    const alongX = isRoad(x + 1, y) && isRoad(x - 1, y);
    const alongY = isRoad(x, y + 1) && isRoad(x, y - 1);
    const sideX = isRoad(x + 1, y) || isRoad(x - 1, y);
    const sideY = isRoad(x, y + 1) || isRoad(x, y - 1);
    if (bridges.has(vk(x, y))) return null;
    if (alongX && !sideY) return 0;
    if (alongY && !sideX) return 1;
    return null;
  };
  /** Height of a straight road tile's end toward its neighbour (nx, ny). */
  const roadEnd = (x: number, y: number, nx: number, ny: number) => {
    const own = roadHeights.get(vk(x, y))!;
    const next = roadHeights.get(vk(nx, ny));
    if (next === undefined) return own;
    return straightAxis(nx, ny) === null ? next : (own + next) / 2;
  };
  const roadCorners = (x: number, y: number): [number, number, number, number] => {
    const axis = straightAxis(x, y);
    if (axis === 0) {
      const back = roadEnd(x, y, x - 1, y);
      const front = roadEnd(x, y, x + 1, y);
      return [back, front, front, back];
    }
    if (axis === 1) {
      const back = roadEnd(x, y, x, y - 1);
      const front = roadEnd(x, y, x, y + 1);
      return [back, back, front, front];
    }
    const h = roadHeights.get(vk(x, y))!;
    return [h, h, h, h];
  };
  // The road on a bank ramps up onto a bridge's deck: where it climbs exactly
  // as high as the bridge sprites draw it, it is drawn as the bridge's ramp.
  const ramps = new Map<number, { side: number; base: number }>();
  for (const k of roadHeights.keys()) {
    if (bridges.has(k)) continue;
    const [x, y] = unkey(k);
    const axis = straightAxis(x, y);
    if (axis === null) continue;
    SIDE_OFFSETS.forEach((o, side) => {
      const n = vk(x + o.x, y + o.y);
      if (side % 2 !== axis || !bridges.has(n) || ramps.has(k)) return;
      const low = roadEnd(x, y, x - o.x, y - o.y);
      if (roadHeights.get(n)! - low === RAMP_RISE) ramps.set(k, { side, base: low });
    });
  }
  const anyHeight = heights.size > 0 || [...roadHeights.values()].some((h) => h !== 0);
  const cornerCache = new Map<number, [number, number, number, number] | null>();
  const cornersOf = (x: number, y: number): [number, number, number, number] | null => {
    if (!anyHeight) return null;
    const k = vk(x, y);
    const hit = cornerCache.get(k);
    if (hit !== undefined) return hit;
    let c: [number, number, number, number];
    const road = roadHeights.get(k);
    if (road !== undefined) c = roadCorners(x, y);
    // Water lies flat at sea level, so the walls beside it reach down to it.
    else if (waterTiles.has(k)) c = [0, 0, 0, 0];
    else if (level.has(k)) {
      const h = heights.get(k) ?? 0;
      c = [h, h, h, h];
    } else
      c = [softCorner(x, y), softCorner(x + 1, y), softCorner(x + 1, y + 1), softCorner(x, y + 1)];
    const out = c.some((h) => h !== 0) ? c : null;
    cornerCache.set(k, out);
    return out;
  };
  /** Height of the ground under a tile's center. */
  const lift = (x: number, y: number) => {
    const c = cornersOf(x, y);
    return c ? Math.round((c[0] + c[1] + c[2] + c[3]) / 4) : 0;
  };

  // Retaining walls on the faces turned to the camera: a tile's front edges
  // (toward view +x and +y) where the tile in front is lower.
  const tiles = new Set(groundTiles.map(({ view }) => vk(view.x, view.y)));
  const wallsOf = (x: number, y: number): Wall[] => {
    const out: Wall[] = [];
    // A bridge's and its ramps' sides are their sprites' (`under`).
    if (bridges.has(vk(x, y)) || ramps.has(vk(x, y))) return out;
    const a = cornersOf(x, y) ?? [0, 0, 0, 0];
    const top = worldToScreen({ x, y }, tile);
    const w = tile.width / 2;
    const h = tile.height / 2;
    const right = { x: top.x + w, y: top.y + h };
    const bottom = { x: top.x, y: top.y + 2 * h };
    const left = { x: top.x - w, y: top.y + h };
    if (tiles.has(vk(x + 1, y))) {
      const b = cornersOf(x + 1, y) ?? [0, 0, 0, 0];
      // A's right and bottom corners over B's top and left corners.
      const d1 = a[1] - b[0];
      const d2 = a[2] - b[3];
      if (Math.max(d1, d2) >= 1)
        out.push({
          points: [
            bottom.x,
            bottom.y - a[2],
            right.x,
            right.y - a[1],
            right.x,
            right.y - Math.min(a[1], b[0]),
            bottom.x,
            bottom.y - Math.min(a[2], b[3]),
          ],
          face: "right",
        });
    }
    if (tiles.has(vk(x, y + 1))) {
      const c = cornersOf(x, y + 1) ?? [0, 0, 0, 0];
      // A's left and bottom corners over C's top and right corners.
      const d1 = a[3] - c[0];
      const d2 = a[2] - c[1];
      if (Math.max(d1, d2) >= 1)
        out.push({
          points: [
            left.x,
            left.y - a[3],
            bottom.x,
            bottom.y - a[2],
            bottom.x,
            bottom.y - Math.min(a[2], c[1]),
            left.x,
            left.y - Math.min(a[3], c[0]),
          ],
          face: "left",
        });
    }
    return out;
  };
  const walls: Wall[] = [];
  for (const { view } of groundTiles) walls.push(...wallsOf(view.x, view.y));

  const ground = groundTiles.map(({ item, view }, depth): RenderItem => {
    const screen = worldToScreen(view, tile);
    // Water stays at its level, under a bridge too.
    const corners = item.kind === "water" ? null : cornersOf(view.x, view.y);
    if (corners)
      return {
        layer: "ground",
        textureKey: `ground/${item.kind}/${item.variant}`,
        screenX: screen.x,
        screenY: screen.y,
        depth,
        corners,
      };
    return {
      layer: "ground",
      textureKey:
        item.kind === "water"
          ? waterKey(waterMask(view, waterSet))
          : `ground/${item.kind}/${item.variant}`,
      screenX: screen.x,
      screenY: screen.y,
      depth,
    };
  });

  const roadTiles = flat(allRoads);
  const roadSet = new Set(roadTiles.map(({ view }) => `${view.x},${view.y}`));
  const kindAt = new Map(roadTiles.map(({ item, view }) => [`${view.x},${view.y}`, item.kind]));
  // A dirt road (a field track or a farm lane) meets a paved road at its edge:
  // it never turns the paved tile into a junction, so the paved road keeps its
  // width and lines where a track comes in (04.3 review). The dirt road still
  // runs up to the asphalt.
  const DIRT = new Set<RoadKind | undefined>(["track", "lane"]);
  const pavedSet = new Set(
    roadTiles.filter(({ item }) => !DIRT.has(item.kind)).map(({ view }) => `${view.x},${view.y}`),
  );
  const roads = roadTiles.map(({ item: road, view }, depth): RenderItem => {
    const screen = worldToScreen(view, tile);
    const mask = roadMask(view, DIRT.has(road.kind) ? roadSet : pavedSet);
    const item: RenderItem = {
      layer: "road",
      textureKey: (() => {
        const fork = DIRT.has(road.kind) ? undefined : forkPiece(view, pavedSet, kindAt);
        return fork
          ? forkKey(road.kind ?? "street", fork.side, fork.row, fork.lane)
          : roadKey(mask, road.kind, sidewalkEnd(view, mask, road.kind, kindAt));
      })(),
      screenX: screen.x,
      screenY: screen.y,
      depth,
    };
    const corners = cornersOf(view.x, view.y);
    if (corners) item.corners = corners;
    return item;
  });

  // Footpaths through parks (07.0) lie on the ground like the roads, tilted
  // with it, so a path crossing a gentle slope stays one line. Their shape is
  // the one they show on screen, sixteen per look.
  const footpaths = flat(model.decorations.filter((d) => d.links !== undefined));
  footpaths.forEach(({ item: d, view }) => {
    let links = 0;
    for (let s = 0; s < 4; s++)
      if (d.links! & (1 << s)) links |= 1 << rotateSide(s as Side, orientation);
    const screen = worldToScreen(view, tile);
    const path: RenderItem = {
      layer: "road",
      textureKey: `decoration/${d.kind}/${d.variant * 16 + links}`,
      screenX: screen.x,
      screenY: screen.y,
      depth: roads.length,
    };
    const corners = cornersOf(view.x, view.y);
    if (corners) path.corners = corners;
    roads.push(path);
  });

  // Bridge tiles and their ramps: the deck, arch or ramp under the road
  // surface, the near parapet among the objects. A deck's sprites run along the
  // bridge's view axis; a ramp's climb toward the side its bridge is on.
  const bridgeAxis = (x: number, y: number) =>
    roadSet.has(`${x + 1},${y}`) || roadSet.has(`${x - 1},${y}`) ? 0 : 1;
  const structures = new Map<number, { back: string; front: string; base: number }>();
  for (const { view } of roadTiles) {
    const k = vk(view.x, view.y);
    const ramp = ramps.get(k);
    if (bridges.has(k)) {
      const axis = bridgeAxis(view.x, view.y);
      structures.set(k, {
        back: structureKey("bridge", "back", axis),
        front: structureKey("bridge", "front", axis),
        base: roadHeights.get(k)! - BRIDGE_RISE,
      });
    } else if (ramp)
      structures.set(k, {
        back: structureKey("bridge", "ramp-back", ramp.side),
        front: structureKey("bridge", "ramp-front", ramp.side),
        base: ramp.base,
      });
  }
  const under = [...structures].map(([k, s], depth): RenderItem => {
    const [x, y] = unkey(k);
    const anchor = footprintAnchor({ x, y, size: 1 }, tile);
    return {
      layer: "road",
      textureKey: s.back,
      screenX: anchor.x,
      screenY: anchor.y - s.base,
      depth,
    };
  });

  interface ObjectEntry extends DepthItem {
    textureKey: string;
    pickId?: string;
  }
  const entries: ObjectEntry[] = [
    ...model.buildings.map((b): ObjectEntry => ({
      id: b.wing ? `b:${b.repoId}:${b.wing}` : `b:${b.repoId}`,
      footprint: rotateFootprint({ ...b.origin, size: b.footprint }, orientation),
      textureKey: buildingKey({
        manifestId: b.manifestId,
        view: rotateSide(b.facing, orientation),
        variant: b.variant,
        level: b.level,
      }),
      pickId: b.repoId,
    })),
    ...model.decorations
      .filter((d) => d.links === undefined)
      .map((d): ObjectEntry => {
        if (d.axis !== undefined)
          return {
            id: `d:${d.x},${d.y}`,
            footprint: rotateFootprint({ x: d.x, y: d.y, size: d.size ?? 1 }, orientation),
            // A quarter turn swaps the axes on screen; variant 2k + axis.
            textureKey: `decoration/${d.kind}/${d.variant * 2 + (d.axis ^ (orientation % 2))}`,
          };
        if (d.side !== undefined)
          return {
            id: `d:${d.x},${d.y}`,
            footprint: rotateFootprint({ x: d.x, y: d.y, size: 1 }, orientation),
            // Four sides per look: variant 4k + the side on screen.
            textureKey: `decoration/${d.kind}/${d.variant * 4 + rotateSide(d.side, orientation)}`,
          };
        if (d.edge === undefined)
          return {
            id: `d:${d.x},${d.y}`,
            footprint: rotateFootprint({ x: d.x, y: d.y, size: d.size ?? 1 }, orientation),
            textureKey: `decoration/${d.kind}/${d.variant}`,
          };
        // A divider between two tiles stands on the one that has it on its + side
        // in this view, drawn along that edge.
        const a = rotateTile(d, orientation);
        const b = rotateTile(
          d.edge === 0 ? { x: d.x + 1, y: d.y } : { x: d.x, y: d.y + 1 },
          orientation,
        );
        const on = a.x + a.y <= b.x + b.y ? a : b;
        return {
          id: `e:${d.x},${d.y},${d.edge}`,
          footprint: { ...on, size: 1 },
          // Variant 2 × look + the edge it runs along on screen.
          textureKey: `decoration/${d.kind}/${d.variant * 2 + (a.x === b.x ? 1 : 0)}`,
        };
      }),
    ...[...structures].map(([k, s]): ObjectEntry => {
      const [x, y] = unkey(k);
      return { id: `s:${x},${y}`, footprint: { x, y, size: 1 }, textureKey: s.front };
    }),
  ];
  // Things on a hillside stand on the ground under their footprint's center; a
  // building stands level on its terrace.
  const baseOf = (entry: ObjectEntry) => {
    const f = entry.footprint as Footprint;
    if (entry.id.startsWith("s:")) return structures.get(vk(f.x, f.y))!.base;
    return entry.id.startsWith("b:") || f.size === 1
      ? lift(f.x, f.y)
      : Math.round(corner(f.x + f.size / 2, f.y + f.size / 2));
  };
  // Raised ground in front of a building hides its foot: such tiles are drawn
  // again among the objects, after the building. A tile k steps in front is
  // drawn k - 1 half tiles lower on screen, so it must be that much higher.
  const textureOf = new Map<number, string>();
  ground.forEach((g, i) => {
    const v = groundTiles[i]!.view;
    textureOf.set(vk(v.x, v.y), g.textureKey);
  });
  // Road tiles only: footpaths come after them in the list and are never caps.
  roadTiles.forEach(({ view }, i) => textureOf.set(vk(view.x, view.y), roads[i]!.textureKey));
  const occupied = new Set<number>();
  for (const e of entries) {
    const f = e.footprint as Footprint;
    for (let dx = 0; dx < f.size; dx++)
      for (let dy = 0; dy < f.size; dy++) occupied.add(vk(f.x + dx, f.y + dy));
  }
  const caps = new Map<number, ObjectEntry>();
  for (const e of entries) {
    if (!e.id.startsWith("b:")) continue;
    const f = e.footprint as Footprint;
    const base = baseOf(e);
    for (let k = 1; k <= 4; k++) {
      const band: [number, number][] = [];
      for (let j = -k; j < f.size + k; j++) band.push([f.x + f.size - 1 + k, f.y + j]);
      for (let i = -k; i < f.size - 1 + k; i++) band.push([f.x + i, f.y + f.size - 1 + k]);
      for (const [x, y] of band) {
        const key = vk(x, y);
        if (caps.has(key) || occupied.has(key) || !textureOf.has(key)) continue;
        const c = cornersOf(x, y);
        if (!c || Math.max(...c) - base <= (tile.height / 2) * (k - 1) + 1) continue;
        caps.set(key, {
          id: `c:${x},${y}`,
          footprint: { x, y, size: 1 },
          textureKey: textureOf.get(key)!,
        });
      }
    }
  }
  entries.push(...caps.values());
  const objects = sortByDepth(entries).map((entry, depth): RenderItem => {
    const f = entry.footprint as Footprint;
    if (entry.id.startsWith("c:")) {
      const screen = worldToScreen(f, tile);
      return {
        layer: "object",
        textureKey: entry.textureKey,
        screenX: screen.x,
        screenY: screen.y,
        depth,
        corners: cornersOf(f.x, f.y)!,
        cap: { walls: wallsOf(f.x, f.y) },
        footprint: f,
      };
    }
    const anchor = footprintAnchor(f, tile);
    const item: RenderItem = {
      layer: "object",
      textureKey: entry.textureKey,
      screenX: anchor.x,
      screenY: anchor.y - baseOf(entry),
      depth,
      footprint: f,
    };
    if (entry.pickId !== undefined) item.pickId = entry.pickId;
    return item;
  });

  // Far decorations stand on single tiles, so plain back-to-front order is exact
  // among them; they are drawn behind everything on the map.
  // Larger ones sort by their front corner.
  const far = (around?.decorations ?? [])
    .map((item) => ({ item, f: rotateFootprint({ ...item, size: item.size ?? 1 }, orientation) }))
    .sort((a, b) => a.f.x + a.f.y + 2 * a.f.size - (b.f.x + b.f.y + 2 * b.f.size) || a.f.x - b.f.x)
    .map(({ item, f }, depth): RenderItem => {
      const anchor = footprintAnchor(f, tile);
      const up =
        f.size === 1 ? lift(f.x, f.y) : Math.round(corner(f.x + f.size / 2, f.y + f.size / 2));
      return {
        layer: "object",
        textureKey: `decoration/${item.kind}/${item.variant}`,
        screenX: anchor.x,
        screenY: anchor.y - up,
        depth,
      };
    });

  return { ground, under, roads, walls, objects, far };
}

/** Which of the four view-space neighbors are also roads. */
/** A set of tiles, as far as the masks need one. */
type TileSet = Pick<ReadonlySet<string>, "has">;

export function roadMask(view: { x: number; y: number }, roads: TileSet): RoadMask {
  let mask = 0;
  SIDE_OFFSETS.forEach((offset, side) => {
    if (roads.has(`${view.x + offset.x},${view.y + offset.y}`)) mask |= 1 << side;
  });
  return mask;
}

/**
 * Water's neighbour mask: the four sides as for roads, and bits 16, 32, 64, 128
 * for the diagonal neighbours (+x+y, -x+y, -x-y, +x-y) that are land while both
 * sides next to them are water: the inner corners of a shore.
 */
export function waterMask(view: { x: number; y: number }, water: TileSet): number {
  let mask = roadMask(view, water);
  const corners: [number, number, number, number][] = [
    [1, 1, 1, 2],
    [-1, 1, 2, 4],
    [-1, -1, 4, 8],
    [1, -1, 8, 1],
  ];
  corners.forEach(([dx, dy, a, b], i) => {
    if (mask & a && mask & b && !water.has(`${view.x + dx},${view.y + dy}`)) mask |= 16 << i;
  });
  return mask;
}

/** A road tile's texture: its kind's drawing for its neighbour mask, or its sidewalk end. */
export function roadKey(mask: RoadMask, kind: RoadKind = "street", end?: number): string {
  return end === undefined ? `road/${kind}/${mask}` : `road/${kind}/${mask}-end${end}`;
}

/**
 * The view side toward which a straight town street with sidewalks runs on as
 * a road without them, so its sidewalks taper off there (04.3); undefined
 * otherwise, or when both ends do.
 */
export function sidewalkEnd(
  view: { x: number; y: number },
  mask: RoadMask,
  kind: RoadKind | undefined,
  kindAt: ReadonlyMap<string, RoadKind | undefined>,
): number | undefined {
  if ((kind ?? "street") !== "street" && kind !== "residential") return undefined;
  const sides = mask === 5 ? [0, 2] : mask === 10 ? [1, 3] : [];
  const ends = sides.filter((side) => {
    const o = SIDE_OFFSETS[side]!;
    const k = `${view.x + o.x},${view.y + o.y}`;
    if (!kindAt.has(k)) return false;
    const next = kindAt.get(k) ?? "street";
    return next !== "street" && next !== "residential";
  });
  return ends.length === 1 ? ends[0] : undefined;
}

/**
 * The piece of a fork a road tile is, where a divided road splits round its
 * median (avenues.ts): three rows of three road tiles, the road's line running
 * in from behind the first row and the median beginning past the last, with a
 * carriageway on each side of it. Undefined for any other tile.
 */
export function forkPiece(
  view: { x: number; y: number },
  roads: ReadonlySet<string>,
  kindAt: ReadonlyMap<string, RoadKind | undefined>,
): { side: number; row: number; lane: number } | undefined {
  const at = (x: number, y: number) => roads.has(`${x},${y}`);
  for (let side = 0; side < 4; side++) {
    const d = SIDE_OFFSETS[side]!;
    const q = SIDE_OFFSETS[(side + 1) % 4]!;
    for (let row = 0; row < FORK_ROWS; row++)
      for (let lane = 0; lane < 3; lane++) {
        // The fork's first tile on the road's line.
        const ox = view.x - row * d.x - (lane - 1) * q.x;
        const oy = view.y - row * d.y - (lane - 1) * q.y;
        const kind = kindAt.get(`${ox},${oy}`);
        if (!kind || !(FORK_ROADS as readonly string[]).includes(kind)) continue;
        const cell = (r: number, l: number) => at(ox + r * d.x + l * q.x, oy + r * d.y + l * q.y);
        let fits = !cell(-1, -1) && !cell(-1, 1) && !cell(FORK_ROWS, 0);
        fits &&= cell(FORK_ROWS, -1) && cell(FORK_ROWS, 1);
        for (let r = 0; fits && r < FORK_ROWS; r++) fits = cell(r, -1) && cell(r, 0) && cell(r, 1);
        if (fits) return { side, row, lane };
      }
  }
  return undefined;
}

/** A structure's sprite: a deck part along view axis 0 (x) or 1 (y), or a ramp toward a view side. */
export function structureKey(
  id: string,
  part: "back" | "front" | "ramp-back" | "ramp-front",
  index: number,
): string {
  return `structure/${id}/${part}/${index}`;
}

/** Water tiles use the same neighbor mask as roads, counting water neighbors. */
export function waterKey(mask: RoadMask): string {
  return `water/${mask}`;
}

export interface BuildingKey {
  manifestId: string;
  /** View of the sprite: the facing side in view space (ART_DIRECTION.md §8). */
  view: Side;
  variant: string;
  level: number;
}

/** `building/<manifestId>/view-<view>/<variant>/level-<level>` */
export function buildingKey(key: BuildingKey): string {
  return `building/${key.manifestId}/view-${key.view}/${key.variant}/level-${key.level}`;
}

export function parseBuildingKey(textureKey: string): BuildingKey | null {
  const match = /^building\/([^/]+)\/view-([0-3])\/([^/]+)\/level-(\d+)$/.exec(textureKey);
  if (!match) return null;
  return {
    manifestId: match[1]!,
    view: Number(match[2]) as Side,
    variant: match[3]!,
    level: Number(match[4]),
  };
}
