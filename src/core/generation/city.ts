import { type AssetCatalog, GROUND_VARIANT_COUNT } from "@/core/assets";
import {
  type Building,
  type CityInput,
  type CityModel,
  type Decoration,
  type GroundKind,
  MONTH_PREFIX,
  type RoadKind,
  type RoadTile,
  WATER_BODIES,
} from "@/core/model";
import { hash53, repoStream } from "@/core/random";
import { GENERATOR_VERSION } from "@/core/version";
import {
  VILLAGE_MAX_REPOS,
  type Zone,
  buildingTraits,
  createBuilding,
  designOf,
  houseTraits,
  modelOf,
  wingTraits,
  wingsFromCommits,
  zoneOf,
  zonedLook,
} from "./buildings";
import { StreetGrid } from "./grid";
import { sortRepos } from "./order";
import { MAIN_STREET_BLOCK, packBuildings } from "./packing";
import { isParkBlock, parkBlock } from "./parks";
import { LAND_GROUND, landscapeMargin } from "./landscape";
import { GRADE, HIGH, farmable, terrainFor } from "./terrain";
import { DECK, LEVEL, STREET_GRADE, envelope, levelsFor } from "./levels";
import { roadsFor } from "./routes";
import { farmsteads, tilesUnder } from "./farms";
import { blockAt } from "./spiral";
import {
  GROUND_MARGIN,
  connectRoads,
  decorateFree,
  dirtAround,
  distanceFrom,
  downtownRadius,
  fillGround,
  tileKey,
  inGrove,
  inMeadow,
  ringOf,
  roadAlong,
  uniqueRoads,
  wildness,
} from "./surroundings";

/** How far, in tiles, a building gives the street beside it sidewalks. */
const BUILT_REACH = 2;
/** Which road a junction belongs to when roads of different kinds meet there. */
const ROAD_RANK: Record<RoadKind, number> = {
  track: 0,
  rural: 1,
  residential: 2,
  street: 3,
  avenue: 4,
};
/** About one building in eight keeps a one-tile garden beside it. */
const GAP_CHANCE = 8;
/** Drawings are not repeated within this many tiles, models not right next door. */
const DESIGN_RADIUS = 8;
const MODEL_RADIUS = 3;
/**
 * A big building (3 × 3 or 4 × 4) is a landmark of the skyline: its model is not
 * repeated within this many tiles while any other model fits.
 */
const LANDMARK_RADIUS = 14;
/** Ground under each kind of countryside. */

/** Downtown pavement reaches this many tiles from a building, within its block. */
const PAVED_REACH = 2;
/** Longest stretch of water a street bridges, in tiles. */
const MAX_BRIDGE = 5;
/** Fewest steps between two bridges the city adds beside those it needs. */
const BRIDGE_SPACING = 10;

/**
 * CityInput + AssetCatalog → CityModel (ARCHITECTURE.md §6.1). Pure and
 * deterministic: the same input and catalog always give a deep-equal model.
 *
 * Buildings stand side by side along the streets of blocks of varied sizes; now
 * and then a block is a park. `aggregates` is always empty for now.
 */
export function generateCity(input: CityInput, catalog: AssetCatalog): CityModel {
  const owner = input.owner;
  const repos = sortRepos(input.repos);
  const grid = new StreetGrid(owner);
  const village = repos.length <= VILLAGE_MAX_REPOS;
  // Every repository is a main building, followed by the wings a busy one grows,
  // so the wings stand right beside it along the street. A garden comes after the
  // last of them. Every month with contributions is a house. Repositories and
  // months are placed in the order they happened, so the city only ever grows at
  // its edge (docs/decisions/0002-*).
  const groups = [
    ...repos.map((repo) => {
      const main = buildingTraits(repo, repoStream(owner, repo.id, "building"), village);
      const wings = wingsFromCommits(repo.commitCount, repo.isFork);
      const gap = hash53(`${owner}:gap:${repo.id}`) % GAP_CHANCE === 0;
      return {
        at: Date.parse(repo.createdAt),
        id: repo.id,
        parts: [
          { id: repo.id, traits: main, wing: 0, gap: gap && wings === 0 },
          ...Array.from({ length: wings }, (_, i) => ({
            id: repo.id,
            traits: wingTraits(main),
            wing: i + 1,
            gap: gap && i + 1 === wings,
          })),
        ],
      };
    }),
    ...(input.activity ?? [])
      .filter((m) => m.contributions > 0)
      .map((m) => ({
        at: Date.parse(`${m.month}-01T00:00:00Z`),
        id: `${MONTH_PREFIX}${m.month}`,
        parts: [
          { id: `${MONTH_PREFIX}${m.month}`, traits: houseTraits(m, village), wing: 0, gap: false },
        ],
      })),
  ].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const parts = groups.flatMap((g) => g.parts);
  const key = tileKey;
  // The city grows on the terrain (terrain.ts), which never depends on the
  // repositories: a block whose lot or streets would stand in the sea, a lake or
  // the river is left to nature, and so is one too steep or rugged to terrace.
  // The others are terraced at their own level (levels.ts).
  const terrain = terrainFor(owner);
  const levels = levelsFor(terrain, grid);
  const highways = roadsFor(terrain);
  const wetBlocks = new Map<number, boolean>();
  const wet = (k: number) => {
    let w = wetBlocks.get(k);
    if (w === undefined) {
      const r = grid.rect(blockAt(k));
      w = false;
      for (let x = r.x - 1; x <= r.x + r.w && !w; x++)
        for (let y = r.y - 1; y <= r.y + r.h && !w; y++) if (terrain.water(x, y)) w = true;
      wetBlocks.set(k, w);
    }
    return w;
  };
  const steepBlocks = new Map<number, boolean>();
  const steep = (k: number) => {
    let s = steepBlocks.get(k);
    if (s === undefined) {
      // The first blocks, on the main street, always stand in the town's lowland.
      s = k !== 0 && k !== MAIN_STREET_BLOCK && !levels.fits(grid.rect(blockAt(k)));
      steepBlocks.set(k, s);
    }
    return s;
  };
  const { placements, blocks } = packBuildings(
    grid,
    parts.map((p) => ({ footprint: p.traits.footprint, gap: p.gap })),
    (k) => isParkBlock(owner, k) || wet(k) || steep(k),
  );

  // Zones: the inner third of the built rings is the core, the next third
  // midtown, the rest suburbs, so every city has a skyline in the middle and
  // houses at its edge whatever its size.
  const radius = downtownRadius(groups.length, village);
  const byIndex = new Map(blocks.map((b) => [b.index, b]));
  const ringAt = (blockIndex: number) =>
    blockIndex === MAIN_STREET_BLOCK ? 0 : ringOf(byIndex.get(blockIndex)!.rect.block);
  const outer = Math.max(0, ...placements.map((p) => ringAt(p.blockIndex)));
  const coreRings = Math.floor(outer / 3);
  const zoneAt = (blockIndex: number) => zoneOf(ringAt(blockIndex), coreRings, outer);

  // Buildings in placement order, each steering away from its neighbours' drawings.
  const buildings: Building[] = [];
  const looks: { design: string; model: string }[] = [];
  // Buildings by the NEAR × NEAR cell their origin is in, so each one looks
  // only at the buildings around it.
  const NEAR = 16;
  const nearby = new Map<number, number[]>();
  let widest = 1;
  parts.forEach(({ id, traits, wing }, i) => {
    const p = placements[i]!;
    const f = traits.footprint;
    // Tiles between two footprints: 0 when they touch.
    const gap = (b: Building) =>
      Math.max(
        0,
        b.origin.x - (p.origin.x + f),
        p.origin.x - (b.origin.x + b.footprint),
        b.origin.y - (p.origin.y + f),
        p.origin.y - (b.origin.y + b.footprint),
      );
    const modelRadius = f >= 3 ? LANDMARK_RADIUS : MODEL_RADIUS;
    const reach = Math.max(DESIGN_RADIUS, modelRadius);
    const designs = new Map<string, number>();
    const models = new Map<string, number>();
    const x0 = Math.floor((p.origin.x - reach - widest) / NEAR);
    const x1 = Math.floor((p.origin.x + f + reach) / NEAR);
    const y0 = Math.floor((p.origin.y - reach - widest) / NEAR);
    const y1 = Math.floor((p.origin.y + f + reach) / NEAR);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++)
        for (const j of nearby.get(key(cx, cy)) ?? []) {
          const g = gap(buildings[j]!);
          if (g >= reach) continue;
          const { design, model } = looks[j]!;
          if (g < DESIGN_RADIUS) designs.set(design, Math.min(g, designs.get(design) ?? g));
          if (g < modelRadius) models.set(model, Math.min(g, models.get(model) ?? g));
        }
    // The closer a repeat, the worse: the same drawing counts double the same model.
    const penalty = (id: string) => {
      const d = designs.get(designOf(id));
      const m = models.get(modelOf(id));
      return (
        (d === undefined ? 0 : 2 * (DESIGN_RADIUS - d)) + (m === undefined ? 0 : modelRadius - m)
      );
    };
    const zone = zoneAt(p.blockIndex);
    const look = village ? traits : zonedLook(traits, zone, hash53(`${owner}:look:${id}:${wing}`));
    const building = createBuilding(
      owner,
      { id },
      traits,
      p,
      catalog,
      (m) => penalty(m.id),
      wing,
      look,
    );
    const cell = key(Math.floor(building.origin.x / NEAR), Math.floor(building.origin.y / NEAR));
    const bucket = nearby.get(cell);
    if (bucket) bucket.push(buildings.length);
    else nearby.set(cell, [buildings.length]);
    widest = Math.max(widest, building.footprint);
    buildings.push(building);
    looks.push({ design: designOf(building.manifestId), model: modelOf(building.manifestId) });
  });

  // A full block is closed by roads all round. A block still filling up only has
  // road along the sides where it has buildings, so a small town is a street and
  // not a ring of asphalt. Then the pieces are joined into one network along the
  // block edges, so no street is left hanging on its own.
  const used = blocks.filter((b) => b.buildings > 0);
  // A park shows once the spiral has grown past it. The main street block fills
  // early, out of spiral order, so it does not count.
  const last = Math.max(
    -1,
    ...used.filter((b) => b.index !== MAIN_STREET_BLOCK).map((b) => b.index),
  );
  const parks = blocks
    .filter(
      (b) => b.index < last && isParkBlock(owner, b.index) && !wet(b.index) && !steep(b.index),
    )
    .map((b) => ({ rect: b.rect, layout: parkBlock(owner, b.rect, b.index) }));
  const sides = [0, 1, 2, 3] as const;
  const pieces = [
    ...used.flatMap((b) => {
      const full = !b.hasRoom();
      return sides.filter((s) => full || b.usedSides.has(s)).flatMap((s) => roadAlong(b.rect, s));
    }),
    ...parks.flatMap((p) => sides.flatMap((s) => roadAlong(p.rect, s))),
  ];
  // Streets join up along the blocks in use and, where the city grew around a
  // hill, over it: the edges of the hillside blocks it skipped.
  const climbs = blocks.filter((b) => b.index < last && steep(b.index) && !wet(b.index));
  const edges = [...used, ...parks, ...climbs]
    .map((b) => b.rect)
    .flatMap((r) => sides.flatMap((s) => roadAlong(r, s)));
  // Streets cross water on bridges. The network joins up over the cheapest
  // crossing (connectRoads); more bridges stand where a street reaches both
  // banks of a narrow stretch, away from other bridges. Water on the edges of
  // the blocks the city grew around may be bridged.
  const wets = blocks.filter((b) => b.index < last && wet(b.index));
  edges.push(...wets.map((b) => b.rect).flatMap((r) => sides.flatMap((s) => roadAlong(r, s))));
  // Roads out of town (routes.ts) run through the land the city has not built
  // on; where a block or a park now stands, the streets around it take over.
  const taken = new Set<number>();
  for (const b of [...used.map((u) => u.rect), ...parks.map((p) => p.rect)])
    for (let dx = 0; dx < b.w; dx++)
      for (let dy = 0; dy < b.h; dy++) taken.add(key(b.x + dx, b.y + dy));
  // Here only within the streets' extent, so they do not stretch the map; the
  // rest of them inside the map is added once its bounds are known.
  const extent = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const t of pieces) {
    extent.x0 = Math.min(extent.x0, t.x);
    extent.y0 = Math.min(extent.y0, t.y);
    extent.x1 = Math.max(extent.x1, t.x);
    extent.y1 = Math.max(extent.y1, t.y);
  }
  const outward = highways.tiles.filter((t) => !taken.has(key(t.x, t.y)));
  const within = outward.filter(
    (t) => t.x >= extent.x0 && t.x <= extent.x1 && t.y >= extent.y0 && t.y <= extent.y1,
  );
  pieces.push(...within);
  edges.push(...within);
  // Streets climb as little as they can and bridge water only where they must.
  const climb = (t: { x: number; y: number }) =>
    levels.street(t.x, t.y) ?? terrain.height(t.x, t.y);
  const stepCost = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    1 + Math.abs(climb(b) - climb(a)) / LEVEL + (terrain.water(b.x, b.y) ? 6 : 0);
  const streets = connectRoads(pieces, edges, stepCost);
  {
    const ends = new Set(streets.map((t) => key(t.x, t.y)));
    const crossings: { deck: { x: number; y: number }[]; at: number }[] = [];
    const seen = new Set<number>();
    for (const t of edges) {
      const k = key(t.x, t.y);
      if (seen.has(k) || !terrain.water(t.x, t.y)) continue;
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ] as const) {
        // A run of water along the street, with a street on each bank.
        if (terrain.water(t.x - dx, t.y - dy)) continue;
        const deck = [];
        let x = t.x;
        let y = t.y;
        while (terrain.water(x, y) && deck.length <= MAX_BRIDGE) {
          deck.push({ x, y });
          x += dx;
          y += dy;
        }
        if (deck.length > MAX_BRIDGE || !ends.has(key(t.x - dx, t.y - dy)) || !ends.has(key(x, y)))
          continue;
        for (const d of deck) seen.add(key(d.x, d.y));
        crossings.push({ deck, at: Math.abs(t.x) + Math.abs(t.y) });
      }
    }
    // Short crossings first, then those nearest the centre.
    crossings.sort((a, b) => a.deck.length - b.deck.length || a.at - b.at);
    // The bridges the network already has count as taken spots.
    const decks: { x: number; y: number }[] = streets.filter((t) => terrain.water(t.x, t.y));
    for (const c of crossings) {
      const m = c.deck[c.deck.length >> 1]!;
      if (decks.some((d) => Math.abs(d.x - m.x) + Math.abs(d.y - m.y) < BRIDGE_SPACING)) continue;
      decks.push(m);
      streets.push(...c.deck);
    }
  }

  // Bounds: everything built, plus a margin of countryside.
  const xs: number[] = [];
  const ys: number[] = [];
  for (const r of streets) {
    xs.push(r.x);
    ys.push(r.y);
  }
  for (const b of buildings) {
    xs.push(b.origin.x, b.origin.x + b.footprint - 1);
    ys.push(b.origin.y, b.origin.y + b.footprint - 1);
  }
  const span =
    xs.length === 0
      ? 0
      : Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const margin = Math.max(GROUND_MARGIN, landscapeMargin(span));
  const bounds =
    xs.length === 0
      ? { minX: -margin, minY: -margin, maxX: margin - 1, maxY: margin - 1 }
      : {
          minX: Math.min(...xs) - margin,
          minY: Math.min(...ys) - margin,
          maxX: Math.max(...xs) + margin,
          maxY: Math.max(...ys) + margin,
        };
  const inBounds = (x: number, y: number) =>
    x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
  // The rest of the roads out of town inside the map, joined to the streets
  // wherever the blocks cut them; a stub left with no way to the town is dropped.
  const roads: RoadTile[] = uniqueRoads(
    mainNetwork(
      streets.length
        ? connectRoads(
            [...streets, ...outward.filter((t) => inBounds(t.x, t.y))],
            [...edges, ...outward],
            stepCost,
          )
        : [],
    ),
  );

  // What each street looks like: city streets beside built core and midtown
  // blocks, residential streets beside built suburban and village lots, and
  // everywhere else the road out of town the routes made (an avenue, a country
  // road, a track), so sidewalks end where the houses do.
  const zoneOfTile = new Map<number, Zone>();
  for (const b of used) {
    const zone = village ? "suburb" : zoneAt(b.index);
    for (let dx = 0; dx < b.rect.w; dx++)
      for (let dy = 0; dy < b.rect.h; dy++) zoneOfTile.set(key(b.rect.x + dx, b.rect.y + dy), zone);
  }
  const housed = new Set<number>();
  for (const b of buildings)
    for (let dx = 0; dx < b.footprint; dx++)
      for (let dy = 0; dy < b.footprint; dy++) housed.add(key(b.origin.x + dx, b.origin.y + dy));
  const roadKinds = new Map<number, RoadKind>();
  for (const r of roads) {
    let kind: RoadKind | undefined;
    for (let dy = -BUILT_REACH; dy <= BUILT_REACH && kind !== "street"; dy++)
      for (let dx = -BUILT_REACH; dx <= BUILT_REACH; dx++) {
        const k = key(r.x + dx, r.y + dy);
        if (!housed.has(k)) continue;
        const zone = zoneOfTile.get(k);
        if (zone === "core" || zone === "midtown") kind = "street";
        else kind ??= "residential";
      }
    kind ??= highways.kindAt(r.x, r.y);
    if (kind) roadKinds.set(key(r.x, r.y), kind);
  }
  // A town road with no houses beside it continues the road out of town it
  // leads to, up to the next junction, so a road keeps its look between
  // junctions; what is left is a country road.
  const roadAt = new Set(roads.map((r) => key(r.x, r.y)));
  const steps = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const;
  const degree = (x: number, y: number) =>
    steps.filter(([dx, dy]) => roadAt.has(key(x + dx, y + dy))).length;
  const queue = roads.filter((r) => {
    const k = roadKinds.get(key(r.x, r.y));
    return (k === "avenue" || k === "rural" || k === "track") && degree(r.x, r.y) <= 2;
  });
  for (let i = 0; i < queue.length; i++) {
    const { x, y } = queue[i]!;
    const kind = roadKinds.get(key(x, y))!;
    for (const [dx, dy] of steps) {
      const n = key(x + dx, y + dy);
      if (!roadAt.has(n) || roadKinds.has(n)) continue;
      roadKinds.set(n, kind);
      if (degree(x + dx, y + dy) <= 2) queue.push({ x: x + dx, y: y + dy });
    }
  }
  // A junction belongs to its most important road, so a main road runs on
  // through it and the side roads change look where they leave it.
  const kindOf = (x: number, y: number) => roadKinds.get(key(x, y)) ?? "rural";
  // Junctions side by side settle together; a kind only ever rises, so this ends.
  const junctions = roads.filter((r) => degree(r.x, r.y) >= 3);
  for (let changed = true; changed;) {
    changed = false;
    for (const r of junctions) {
      const own = kindOf(r.x, r.y);
      let best = own;
      for (const [dx, dy] of steps) {
        if (!roadAt.has(key(r.x + dx, r.y + dy))) continue;
        const k = kindOf(r.x + dx, r.y + dy);
        if (ROAD_RANK[k] > ROAD_RANK[best]) best = k;
      }
      if (best !== own) {
        roadKinds.set(key(r.x, r.y), best);
        changed = true;
      }
    }
  }
  for (const r of roads) {
    const kind = kindOf(r.x, r.y);
    if (kind !== "street") r.kind = kind;
  }

  // Ground kinds and the tiles nothing stands on.
  const kinds = new Map<number, GroundKind>();
  const blocked = new Set<number>();
  for (const r of roads) blocked.add(key(r.x, r.y));
  for (const b of buildings)
    for (let dx = 0; dx < b.footprint; dx++)
      for (let dy = 0; dy < b.footprint; dy++) blocked.add(key(b.origin.x + dx, b.origin.y + dy));
  const variants = new Map<number, number>();
  for (const p of parks) {
    for (const t of p.layout.water) {
      kinds.set(key(t.x, t.y), "water");
      variants.set(key(t.x, t.y), WATER_BODIES.indexOf("pond"));
    }
    for (const t of p.layout.pavement) kinds.set(key(t.x, t.y), "pavement");
  }
  for (const b of buildings)
    for (const t of dirtAround(b)) if (!kinds.has(key(t.x, t.y))) kinds.set(key(t.x, t.y), "dirt");

  const parkDecorations: Decoration[] = parks.flatMap((p) => p.layout.decorations);
  for (const d of parkDecorations) blocked.add(key(d.x, d.y));
  const inPark = new Set<number>();
  for (const p of parks)
    for (let dx = 0; dx < p.rect.w; dx++)
      for (let dy = 0; dy < p.rect.h; dy++) inPark.add(key(p.rect.x + dx, p.rect.y + dy));
  const gardens = new Set(used.flatMap((b) => b.gardens.map((t) => key(t.x, t.y))));
  const inBlock = new Set<number>();
  for (const b of used)
    for (let dx = 0; dx < b.rect.w; dx++)
      for (let dy = 0; dy < b.rect.h; dy++) inBlock.add(key(b.rect.x + dx, b.rect.y + dy));
  // Downtown: around the buildings of the blocks nearest the center the ground is
  // paved, like the dense core of a city builder, while the suburbs keep their
  // gardens and groves. A block still filling up keeps its empty part green.
  const downtown = new Set<number>();
  buildings.forEach((b, i) => {
    const space = byIndex.get(placements[i]!.blockIndex)!;
    // Both sides of the main street belong to downtown.
    const ring = space.index === MAIN_STREET_BLOCK ? 0 : ringOf(space.rect.block);
    if (ring > radius) return;
    for (let dx = -PAVED_REACH; dx < b.footprint + PAVED_REACH; dx++)
      for (let dy = -PAVED_REACH; dy < b.footprint + PAVED_REACH; dy++) {
        const x = b.origin.x + dx;
        const y = b.origin.y + dy;
        if (space.inside(x, y)) downtown.add(key(x, y));
      }
  });

  // The countryside grows wilder away from anything built: woods close in at the
  // edge, with a shaded floor under them, and lighter meadows in the open grass.
  const built = new Set([...blocked, ...inPark]);
  // Steps to the nearest built tile; with nothing built, all of it is countryside.
  const near = distanceFrom(built, bounds);
  const distance = built.size ? near : () => Infinity;
  // Heights (levels.ts). Lots are level terraces at their block's level and
  // streets climb between them, at most a level a tile; the ground around them
  // is cut down or filled up to meet them, then rises or falls back to the
  // natural ground by GRADE a step. Everywhere else the land keeps its shape.
  const PAD = 14;
  const bx0 = bounds.minX - PAD;
  const by0 = bounds.minY - PAD;
  const bw = bounds.maxX - bounds.minX + 1 + 2 * PAD;
  const bh = bounds.maxY - bounds.minY + 1 + 2 * PAD;
  const cell = (x: number, y: number) => (y - by0) * bw + (x - bx0);
  const inBox = (x: number, y: number) => x >= bx0 && x < bx0 + bw && y >= by0 && y < by0 + bh;
  const aim = new Float64Array(bw * bh).fill(Infinity);
  for (let i = -60; i <= 60; i++) {
    const sx = grid.start("x", i) - 1;
    const sy = grid.start("y", i) - 1;
    if (sx >= bx0 && sx < bx0 + bw)
      for (let y = by0; y < by0 + bh; y++) aim[cell(sx, y)] = levels.street(sx, y)!;
    if (sy >= by0 && sy < by0 + bh)
      for (let x = bx0; x < bx0 + bw; x++) aim[cell(x, sy)] = levels.street(x, sy)!;
  }
  for (const t of highways.tiles)
    if (inBox(t.x, t.y)) aim[cell(t.x, t.y)] = Math.min(aim[cell(t.x, t.y)]!, t.h);
  const streetLevel = envelope(bw, bh, aim, STREET_GRADE);
  const hard = new Float64Array(bw * bh).fill(NaN);
  for (const r of roads) {
    let h = Math.max(0, Math.round(streetLevel[cell(r.x, r.y)]!));
    // A bridge's deck stands clear of the water.
    if (terrain.water(r.x, r.y)) h = Math.max(h, DECK);
    hard[cell(r.x, r.y)] = h;
    if (h) r.h = h;
  }
  for (const t of highways.tiles)
    if (inBox(t.x, t.y) && !inBounds(t.x, t.y)) hard[cell(t.x, t.y)] = t.h;
  const lots = new Set<number>();
  for (const rect of [...used.map((u) => u.rect), ...parks.map((p) => p.rect)]) {
    const level = levels.block(rect);
    for (let dx = 0; dx < rect.w; dx++)
      for (let dy = 0; dy < rect.h; dy++) {
        hard[cell(rect.x + dx, rect.y + dy)] = level;
        lots.add(key(rect.x + dx, rect.y + dy));
      }
  }
  const cutTo = envelope(
    bw,
    bh,
    hard.map((v) => (Number.isNaN(v) ? Infinity : v)),
    GRADE,
  );
  const fillTo = envelope(
    bw,
    bh,
    hard.map((v) => (Number.isNaN(v) ? -Infinity : v)),
    GRADE,
    "max",
  );
  const heightAt = (x: number, y: number) => {
    const c = cell(x, y);
    const fixed = hard[c]!;
    if (!Number.isNaN(fixed)) return fixed;
    // Level with a terrace or street beside it, then GRADE a step back to nature.
    const natural = terrain.height(x, y);
    const h = Math.min(cutTo[c]! - GRADE, Math.max(fillTo[c]! + GRADE, natural));
    return Math.max(0, Math.round(h));
  };
  const groves: NonNullable<Parameters<typeof inGrove>[4]> = new Map();
  const meadows: NonNullable<Parameters<typeof inMeadow>[3]> = new Map();
  const free: Parameters<typeof decorateFree>[1][number][] = [];
  // Natural water, from the terrain.
  for (let y = bounds.minY; y <= bounds.maxY; y++)
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      const w = terrain.water(x, y);
      if (!w) continue;
      const k = key(x, y);
      if (!kinds.has(k)) {
        kinds.set(k, "water");
        variants.set(k, WATER_BODIES.indexOf(w));
      }
    }
  const parcels = terrain.parcels;
  const fieldTiles: { x: number; y: number }[] = [];

  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      const k = key(x, y);
      if (blocked.has(k) || inPark.has(k) || kinds.get(k) === "water") continue;
      const garden = gardens.has(k);
      if (downtown.has(k) && kinds.get(k) !== "dirt") {
        if (!kinds.has(k)) kinds.set(k, "pavement");
        free.push({ x, y, garden, dirt: false, density: 0, wild: 0, downtown: true });
        continue;
      }
      const d = distance(x, y);
      // Out of town the land follows the landscape: shores, woods, farms, rocks.
      if (
        !inBlock.has(k) &&
        !garden &&
        !kinds.has(k) &&
        (d >= 2 || (d >= 1 && terrain.shore(x, y)))
      ) {
        // The natural land, cleared locally: woods give way to open land right
        // next to the streets.
        let land = terrain.land(x, y);
        if (d <= 2 && (land === "forest" || land === "highland")) land = "clearing";
        kinds.set(k, LAND_GROUND[land]);
        if (land === "field") {
          const p = parcels.at(x, y);
          variants.set(k, parcels.crop(p.col, p.row, GROUND_VARIANT_COUNT));
          fieldTiles.push({ x, y });
        }
        free.push({
          x,
          y,
          garden,
          dirt: false,
          density: 0,
          wild: 0,
          land,
          edge: d <= 5,
          high: heightAt(x, y) >= HIGH,
        });
        continue;
      }
      // Land nothing is built on yet, in a block or next to town, goes back to the woods.
      const wild = garden ? 0 : wildness(owner, x, y, d);
      // Fewer groves inside blocks (backyards) than in the countryside.
      const density = inBlock.has(k) ? 8 : village ? 24 : 14;
      if (!kinds.has(k)) {
        if (wild >= 50 || (!garden && inGrove(owner, x, y, density, groves)))
          kinds.set(k, "forest");
        else if (!garden && inMeadow(owner, x, y, meadows)) kinds.set(k, "meadow");
      }
      free.push({ x, y, garden, dirt: kinds.get(k) === "dirt", density, wild });
    }
  }
  // Farms in the fields, on level ground; their yards are grass. Where a farm
  // is cut by the map's edge, the terrain says what lies beyond, so the farm
  // stands where it stands however large the map is; it belongs to the side of
  // the edge its corner is on (outskirts.ts draws the others).
  const inMap = (x: number, y: number) =>
    x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
  const farms = farmsteads(
    owner,
    parcels,
    fieldTiles,
    (x, y) =>
      farmable(terrain, x, y) &&
      !highways.near(x, y) &&
      (!inMap(x, y) || kinds.get(key(x, y)) === "field"),
  );
  for (const farm of farms)
    for (const t of tilesUnder(farm)) {
      if (!inMap(t.x, t.y)) continue;
      kinds.set(key(t.x, t.y), "grass");
      variants.delete(key(t.x, t.y));
    }
  const decorations = [
    ...parkDecorations,
    ...farms.filter((f) => inMap(f.x, f.y)),
    ...decorateFree(owner, free),
  ];
  const ground = fillGround(owner, bounds, kinds, variants);
  // A lot is level where something stands on it or it is paved; its lawns and
  // gardens may slope, so the terrace meets the street and its neighbours with
  // a grass bank rather than a wall.
  const footprints = new Set<number>();
  for (const b of buildings)
    for (let dx = 0; dx < b.footprint; dx++)
      for (let dy = 0; dy < b.footprint; dy++)
        footprints.add(key(b.origin.x + dx, b.origin.y + dy));
  for (const g of ground) {
    if (g.kind === "water") continue;
    const h = heightAt(g.x, g.y);
    if (h) g.h = h;
    const k = key(g.x, g.y);
    if (lots.has(k) && (footprints.has(k) || g.kind === "pavement")) g.level = true;
  }

  return {
    generatorVersion: GENERATOR_VERSION,
    catalogVersion: catalog.version,
    bounds,
    ground,
    roads,
    buildings,
    decorations,
    aggregates: [],
  };
}

/** The road tiles connected to the first one (the town's), in their order. */
function mainNetwork<T extends { x: number; y: number }>(tiles: readonly T[]): T[] {
  if (!tiles.length) return [];
  const keys = new Map(tiles.map((t) => [tileKey(t.x, t.y), t]));
  const start = tileKey(tiles[0]!.x, tiles[0]!.y);
  const seen = new Set([start]);
  const queue = [tiles[0]!];
  for (let i = 0; i < queue.length; i++) {
    const { x, y } = queue[i]!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const k = tileKey(x + dx, y + dy);
      const n = keys.get(k);
      if (n && !seen.has(k)) {
        seen.add(k);
        queue.push(n);
      }
    }
  }
  return tiles.filter((t) => seen.has(tileKey(t.x, t.y)));
}
