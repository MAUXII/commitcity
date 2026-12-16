import { type AssetCatalog, GROUND_VARIANT_COUNT } from "@/core/assets";
import {
  type Building,
  type CityInput,
  type CityModel,
  type Decoration,
  type GroundKind,
  MONTH_PREFIX,
  WATER_BODIES,
} from "@/core/model";
import { hash53, repoStream } from "@/core/random";
import { GENERATOR_VERSION } from "@/core/version";
import {
  VILLAGE_MAX_REPOS,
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
import { geographyFor } from "./geography";
import { LAND_GROUND, Parcels, type Shore, landAt, landscapeMargin } from "./landscape";
import { CLIFF, HIGH, reliefFor } from "./relief";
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
  // The city grows around the water: a block whose lot or streets would stand in
  // the sea, a lake or the river is left to nature.
  const geo = geographyFor(owner, grid);
  const wetBlocks = new Map<number, boolean>();
  const wet = (k: number) => {
    let w = wetBlocks.get(k);
    if (w === undefined) {
      const r = grid.rect(blockAt(k));
      w = false;
      for (let x = r.x - 1; x <= r.x + r.w && !w; x++)
        for (let y = r.y - 1; y <= r.y + r.h && !w; y++) if (geo.water(x, y)) w = true;
      wetBlocks.set(k, w);
    }
    return w;
  };
  const { placements, blocks } = packBuildings(
    grid,
    parts.map((p) => ({ footprint: p.traits.footprint, gap: p.gap })),
    (k) => isParkBlock(owner, k) || wet(k),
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
    for (const [j, b] of buildings.entries()) {
      const g = gap(b);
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
    .filter((b) => b.index < last && isParkBlock(owner, b.index) && !wet(b.index))
    .map((b) => ({ rect: b.rect, layout: parkBlock(owner, b.rect, b.index) }));
  const sides = [0, 1, 2, 3] as const;
  const pieces = [
    ...used.flatMap((b) => {
      const full = !b.hasRoom();
      return sides.filter((s) => full || b.usedSides.has(s)).flatMap((s) => roadAlong(b.rect, s));
    }),
    ...parks.flatMap((p) => sides.flatMap((s) => roadAlong(p.rect, s))),
  ];
  const edges = [...used.map((b) => b.rect), ...parks.map((p) => p.rect)].flatMap((r) =>
    sides.flatMap((s) => roadAlong(r, s)),
  );
  // Streets cross the river on bridges: where a street reaches both banks, every
  // few blocks, and anywhere the network needs one to join up.
  const band = geo.band;
  if (band) {
    const along = band.axis;
    const ends = new Set(pieces.map((t) => key(t.x, t.y)));
    const tile = (a: number, c: number) => (along === "x" ? { x: a, y: c } : { x: c, y: a });
    let lastBridge = -Infinity;
    const streets: number[] = [];
    for (const r of [...used.map((b) => b.rect), ...parks.map((p) => p.rect)])
      streets.push(r[along] - 1, r[along] + (along === "x" ? r.w : r.h));
    for (const a of [...new Set(streets)].sort((p, q) => Math.abs(p) - Math.abs(q) || p - q)) {
      const deck = [];
      for (let c = band.lo; c <= band.hi; c++) deck.push(tile(a, c));
      edges.push(...deck);
      const lo = tile(a, band.lo - 1);
      const hi = tile(a, band.hi + 1);
      if (!ends.has(key(lo.x, lo.y)) || !ends.has(key(hi.x, hi.y))) continue;
      if (Math.abs(a - lastBridge) < 10) continue;
      lastBridge = a;
      pieces.push(...deck);
    }
  }
  const roads = uniqueRoads(connectRoads(pieces, edges));

  // Bounds: everything built, plus a margin of countryside.
  const xs: number[] = [];
  const ys: number[] = [];
  for (const r of roads) {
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
  const distance = distanceFrom(built, bounds);
  const groves: NonNullable<Parameters<typeof inGrove>[4]> = new Map();
  const meadows: NonNullable<Parameters<typeof inMeadow>[3]> = new Map();
  const free: Parameters<typeof decorateFree>[1][number][] = [];
  // Natural water, and how far each land tile is from it (up to three steps).
  const cols = bounds.maxX - bounds.minX + 1;
  const cells = cols * (bounds.maxY - bounds.minY + 1);
  const shoreStep = new Int8Array(cells).fill(-1);
  const shoreKind = new Uint8Array(cells);
  const queue = new Int32Array(cells);
  let tail = 0;
  for (let y = bounds.minY; y <= bounds.maxY; y++)
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      const w = geo.water(x, y);
      if (!w) continue;
      const k = key(x, y);
      if (!kinds.has(k)) {
        kinds.set(k, "water");
        variants.set(k, WATER_BODIES.indexOf(w));
      }
      const i = (y - bounds.minY) * cols + (x - bounds.minX);
      shoreStep[i] = 0;
      shoreKind[i] = WATER_BODIES.indexOf(w);
      queue[tail++] = i;
    }
  for (let head = 0; head < tail; head++) {
    const i = queue[head]!;
    const d = shoreStep[i]! + 1;
    if (d > 3) continue;
    const x = i % cols;
    const visit = (j: number) => {
      if (shoreStep[j] !== -1) return;
      shoreStep[j] = d;
      shoreKind[j] = shoreKind[i]!;
      queue[tail++] = j;
    };
    if (x + 1 < cols) visit(i + 1);
    if (x > 0) visit(i - 1);
    if (i + cols < cells) visit(i + cols);
    if (i >= cols) visit(i - cols);
  }
  const shoreAt = (x: number, y: number): Shore | null => {
    const i = (y - bounds.minY) * cols + (x - bounds.minX);
    const d = shoreStep[i]!;
    return d < 0 ? null : { kind: WATER_BODIES[shoreKind[i]!] as Shore["kind"], d };
  };
  const parcels = new Parcels(owner);
  const relief = reliefFor(owner, geo, bounds, distance);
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
      const shore = shoreAt(x, y);
      if (!inBlock.has(k) && !garden && !kinds.has(k) && (d >= 2 || (d >= 1 && shore))) {
        const rim = Math.min(x - bounds.minX, bounds.maxX - x, y - bounds.minY, bounds.maxY - y);
        let land = landAt(owner, x, y, d, geo, shore, parcels, rim);
        // Slopes too steep to farm or grow on are bare rock.
        if (relief.steepness(x, y) >= CLIFF && land !== "forest" && land !== "highland")
          land = "rocks";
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
          high: relief.at(x, y) >= HIGH,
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
  // Farms in the fields, on level ground; their yards are grass.
  const farms = farmsteads(
    owner,
    parcels,
    fieldTiles,
    (x, y) => kinds.get(key(x, y)) === "field" && relief.steepness(x, y) < 6,
  );
  for (const farm of farms)
    for (const t of tilesUnder(farm)) {
      kinds.set(key(t.x, t.y), "grass");
      variants.delete(key(t.x, t.y));
    }
  const decorations = [...parkDecorations, ...farms, ...decorateFree(owner, free)];
  const ground = fillGround(owner, bounds, kinds, variants);
  for (const g of ground) {
    const h = relief.at(g.x, g.y);
    if (h) g.h = h;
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
