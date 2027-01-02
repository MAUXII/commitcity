import {
  type AssetCatalog,
  type BuildingManifest,
  DECORATION_VARIANT_COUNT,
  GROUND_VARIANT_COUNT,
} from "@/core/assets";
import {
  type Building,
  type CityInput,
  type CityModel,
  type Decoration,
  type Facing,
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
} from "./buildings";
import { StreetGrid } from "./grid";
import { sortRepos } from "./order";
import {
  type Character,
  characterOf,
  facingMisfit,
  hasGarden,
  styleOf,
  industryAxis,
  landUseOf,
  districtLook,
  levelCap,
  lookalikeOf,
  modelName,
  styleMisfit,
} from "./districts";
import { BlockSpace, MAIN_STREET_BLOCK, packBuildings } from "./packing";
import { type ParkStyle, isParkBlock, parkBlock, parkStyle, styleFits, townSquare } from "./parks";
import { LAND_GROUND, type Land, fieldsOf, landscapeMargin } from "./landscape";
import { GRADE, HIGH, farmable, terrainFor } from "./terrain";
import {
  DECK,
  LEVEL,
  STREET_GRADE,
  envelope,
  levelLaneBends,
  levelsFor,
  straightRoad,
} from "./levels";
import { roadsFor } from "./routes";
import { divideAvenues, medianPlanting } from "./avenues";
import { farmApron, farmLane, farmsteads, laneCost, terrainLane, tilesUnder } from "./farms";
import { growthFor } from "./growth";
import { type DividerKind, type YardHouse, yardsOf } from "./yards";
import { type Compound, type Works, compoundOf } from "./compounds";
import {
  GROUND_MARGIN,
  connectRoads,
  decorateFree,
  dirtAround,
  distanceFrom,
  downtownRadius,
  fillGround,
  tileKey,
  TileMap,
  TileSet,
  tileX,
  tileY,
  inGrove,
  inMeadow,
  roadAlong,
  uniqueRoads,
  wildness,
} from "./surroundings";

/** How far, in tiles, a building gives the street beside it sidewalks. */
const BUILT_REACH = 2;
/** Which road a junction belongs to when roads of different kinds meet there. */
const ROAD_RANK: Record<RoadKind, number> = {
  lane: -1,
  track: 0,
  rural: 1,
  residential: 2,
  street: 3,
  avenue: 4,
};
/**
 * What divides back gardens in each kind of neighbourhood (04.2.1): hedges and
 * fences round houses, brick walls in the older, denser streets.
 */
const DIVIDERS: Partial<Record<Character, readonly DividerKind[]>> = {
  garden: ["garden-hedge", "fence", "garden-hedge"],
  estate: ["fence", "garden-hedge"],
  hamlet: ["fence", "garden-hedge"],
  terraces: ["garden-wall", "garden-hedge"],
  oldtown: ["garden-wall", "garden-hedge"],
  market: ["garden-wall", "fence"],
};
/** About one building in eight keeps a one-tile garden beside it. */
const GAP_CHANCE = 8;
/**
 * About one house in two keeps a tile beside it (04.4): where it is a
 * suburban house, that tile is its driveway.
 */
const HOUSE_GAP_CHANCE = 2;
/** Neighbourhoods whose houses have driveways beside them (04.4). */
const DRIVEWAY_CHARACTERS: ReadonlySet<Character> = new Set([
  "garden",
  "estate",
  "hamlet",
  "terraces",
]);
/** Open ground within this many tiles of both a works building and a house is planted as a belt (04.4). */
const BUFFER_REACH = 4;
const BUFFER_TREES = ["tree", "pine", "tree", "birch"] as const;
/** Looks of a flight of front steps (scripts/art/terrain.ts): two materials, each rising either way. */
const STEP_LOOKS = 4;
/** Cars drawn for driveways (scripts/art/terrain.ts). */
const CAR_LOOKS = 6;
/** Fifths of the driveways with a car parked on them. */
const CAR_SHARE = 3;
/**
 * Drawings are not repeated within this many tiles, nor models (the same
 * building in other colours) within a street's view (04.2.1).
 */
const DESIGN_RADIUS = 10;
const MODEL_RADIUS = 8;
/**
 * Along one street front (same side of the street, facing the same way) a
 * model repeated within this many tiles costs this much more: the eye reads a
 * row of houses as a set. Terraces are exempt, since a run of the same terrace
 * is how a terraced street looks.
 */
const ROW_RADIUS = 12;
const ROW_REPEAT = 12;
/** Twentieths of the houses with room for one that get a patio set. */
const PATIO_SHARE = 4;
/** Look-alike drawings (districts.ts) are not repeated within this many tiles. */
const LOOKALIKE_RADIUS = 6;
/** How much further repeats count per tile of footprint past the first. */
const SIZE_REACH = 0.5;
type Look = { design: string; model: string; family: string };
const lookCache = new Map<string, Look>();
/** The drawing, model and look-alike family of a manifest, worked out once per id. */
function lookOf(id: string): Look {
  let look = lookCache.get(id);
  if (look === undefined) {
    look = { design: designOf(id), model: modelOf(id), family: lookalikeOf(id) };
    lookCache.set(id, look);
  }
  return look;
}

/**
 * How far away a repeat of a drawing, a model or a look-alike still costs a
 * building of footprint `f` (`early`: among a small town's first buildings).
 * A big building is seen from further away, so its repeats count further out:
 * the radii grow by SIZE_REACH for each tile of footprint past the first (06.1).
 */
export function repeatRadii(f: number, early: boolean) {
  const size = 1 + (Math.min(f, 3) - 1) * SIZE_REACH;
  return {
    designRadius: DESIGN_RADIUS * size,
    modelRadius: (f >= 3 || early ? LANDMARK_RADIUS : MODEL_RADIUS) * size,
    lookalikeRadius: LOOKALIKE_RADIUS * size,
  };
}

/**
 * The first this many buildings (a small town, or the oldest part of a city) repeat
 * no model while another fits. Counted in placement order, not by city size, so a
 * town that grows past it keeps its buildings.
 */
const SMALL_TOWN = 40;
/**
 * A big building (3 × 3 or 4 × 4) is a landmark of the skyline: its model is not
 * repeated within this many tiles while any other model fits.
 */
const LANDMARK_RADIUS = 14;
/** Ground under each kind of countryside. */

/** Buildings a town needs before its square opens beside the main street. */
const SQUARE_OPENS = 12;
/** Parks within one block more than this of each other are different kinds (Chebyshev). */
const PARK_SPACING = 2;
/** Built blocks a town needs for a main street of shops, and for a core of towers. */
const TOWN_BLOCKS = 3;
const CITY_BLOCKS = 6;
/** Below this many repositories the road out of town is a country road, not an avenue. */
const AVENUE_REPOS = 25;
/** From this many repositories the avenue out of town is divided, with a median (04.3). */
const DIVIDED_REPOS = 100;
/** Most the land beside a divided avenue may differ from its road, in world pixels. */
const DIVIDED_STEP = 8;
/** Share of the town's built blocks, in growth order, that are its core and its midtown. */
const CORE_SHARE = 0.12;
const MIDTOWN_SHARE = 0.33;
/** Built blocks a satellite village needs to be a district, with a midtown heart. */
const SATELLITE_DISTRICT = 6;
/** Blocks at the heart of a satellite district that are midtown. */
const SATELLITE_HEART = 3;
/**
 * One public building (a church, a school, a town hall) for the town, and one
 * more for every this many buildings placed so far.
 */
const CIVIC_EVERY = 30;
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
      // Houses keep a tile beside them more often: their driveway (04.4).
      // By the repository's own family, the same in a village and a city, so
      // the town keeps its layout as it grows.
      const house =
        main.family === "residential" ||
        (village &&
          buildingTraits(repo, repoStream(owner, repo.id, "building")).family === "residential");
      const gap = hash53(`${owner}:gap:${repo.id}`) % (house ? HOUSE_GAP_CHANCE : GAP_CHANCE) === 0;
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
          {
            id: `${MONTH_PREFIX}${m.month}`,
            traits: houseTraits(m, village),
            wing: 0,
            gap: hash53(`${owner}:gap:${m.month}`) % HOUSE_GAP_CHANCE === 0,
          },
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
  // The town takes up blocks in its growth order (growth.ts): from the main
  // street out along its roads and waterfront, around hills and lakes, with
  // natural gaps and, in a large city, satellite villages. Blocks on water, too
  // steep to terrace or left green are skipped.
  const growth = growthFor(terrain, grid, levels, highways);
  const blockUse = (k: number) => growth.at(k).use;
  const wet = (k: number) => blockUse(k) === "wet";
  const steep = (k: number) => blockUse(k) === "steep";
  const green = (k: number) => blockUse(k) === "green";
  // A block by the main street is kept for the town square (parks.ts), and
  // about one block in ten further out for a park.
  const square = townSquare((k) => {
    const { use, block } = growth.at(k);
    return { use, block, rect: grid.rect(block) };
  });
  const keptForPark = (k: number) =>
    (k === square?.index || isParkBlock(owner, k)) && blockUse(k) === "build";
  const { placements, blocks } = packBuildings(
    grid,
    parts.map((p) => ({ footprint: p.traits.footprint, gap: p.gap })),
    (k) => keptForPark(k) || blockUse(k) !== "build",
    (k) => growth.at(k).block,
  );

  // Zones by growth rank: the first blocks the town took up are its core, the
  // next ones midtown, the rest suburbs, so every city has a skyline where it
  // began and houses at its edges whatever its shape (CORE_SHARE, MIDTOWN_SHARE).
  // A satellite village has a few midtown blocks at its heart, then suburbs.
  const radius = downtownRadius(groups.length, village);
  const byIndex = new Map(blocks.map((b) => [b.index, b]));
  const zones = new Map<number, Zone>();
  {
    const built = [...new Set(placements.map((p) => p.blockIndex))].sort((a, b) => a - b);
    const central = built.filter((k) => growth.at(k).nucleus === 0);
    central.forEach((k, i) => {
      const share = i / central.length;
      // A small town is houses round a main street of shops; past that the
      // two blocks of the main street are always the heart.
      const zone: Zone =
        central.length < TOWN_BLOCKS
          ? "suburb"
          : central.length < CITY_BLOCKS
            ? k <= MAIN_STREET_BLOCK
              ? "midtown"
              : "suburb"
            : k <= MAIN_STREET_BLOCK || share < CORE_SHARE
              ? "core"
              : share < CORE_SHARE + MIDTOWN_SHARE
                ? "midtown"
                : "suburb";
      zones.set(k, zone);
    });
    // A satellite is a village of houses until it has grown into a district.
    const sizes = new Map<number, number>();
    for (const k of built) {
      const n = growth.at(k).nucleus;
      sizes.set(n, (sizes.get(n) ?? 0) + 1);
    }
    const counts = new Map<number, number>();
    for (const k of built) {
      const n = growth.at(k).nucleus;
      if (n === 0) continue;
      const i = counts.get(n) ?? 0;
      counts.set(n, i + 1);
      const district = sizes.get(n)! >= SATELLITE_DISTRICT;
      zones.set(k, district && i < SATELLITE_HEART ? "midtown" : "suburb");
    }
  }
  const zoneAt = (blockIndex: number) => zones.get(blockIndex) ?? "suburb";

  // Neighbourhoods (districts.ts): each block takes the character of its
  // neighbourhood, and a block beside a lower zone steps its buildings down. A
  // village, a small satellite and a town of a couple of blocks are hamlets.
  const districts = new Map<
    number,
    { character: Character; cap: number; heavy: boolean; buffer?: boolean }
  >();
  const axis = village
    ? undefined
    : industryAxis(owner, terrain.centre, growth.satellites, highways);
  {
    const built = [...zones.keys()];
    const at = new Map<string, Zone>();
    const sizes = new Map<number, number>();
    for (const k of built) {
      const g = growth.at(k);
      at.set(`${g.block.x},${g.block.y}`, zoneAt(k));
      sizes.set(g.nucleus, (sizes.get(g.nucleus) ?? 0) + 1);
    }
    const rank: Record<Zone, number> = { core: 0, midtown: 1, suburb: 2 };
    const industrial = new Map<string, boolean>();
    for (const k of built) {
      const g = growth.at(k);
      const use = landUseOf(axis, g.block, g.nucleus, growth.satellites);
      industrial.set(`${g.block.x},${g.block.y}`, use === "industry" || use === "heavy");
    }
    const besideOtherUse = (b: { x: number; y: number }) => {
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if (industrial.get(`${b.x + dx},${b.y + dy}`) === false) return true;
      return false;
    };
    for (const k of built) {
      const g = growth.at(k);
      const zone = zoneAt(k);
      let lowest = zone;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const z = at.get(`${g.block.x + dx},${g.block.y + dy}`);
          if (z && rank[z] > rank[lowest]) lowest = z;
        }
      const size = sizes.get(g.nucleus)!;
      const hamlet = village || (g.nucleus === 0 ? size < TOWN_BLOCKS : size < SATELLITE_DISTRICT);
      const use = landUseOf(axis, g.block, g.nucleus, growth.satellites);
      districts.set(k, {
        character: characterOf(owner, g.nucleus, g.block, zone, hamlet, use),
        cap: levelCap(zone, lowest),
        // Heavy plant only where every built block round it is industry too.
        heavy: use === "heavy" && !besideOtherUse(g.block),
        buffer: use === "buffer",
      });
    }
  }
  /** Public buildings already in the city, by model: each stands once while another fits. */
  const civicModels = new Set<string>();
  let civicCount = 0;

  // Buildings in placement order, each steering away from its neighbours' drawings.
  const buildings: Building[] = [];
  const looks: Look[] = [];
  // Buildings by the NEAR × NEAR cell their origin is in, so each one looks
  // only at the buildings around it. The nearest repeat counts, so the order
  // of the comparisons does not matter.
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
    const { designRadius, modelRadius, lookalikeRadius } = repeatRadii(f, i < SMALL_TOWN);
    const reach = Math.max(designRadius, modelRadius, lookalikeRadius);
    const designs = new Map<string, number>();
    const models = new Map<string, number>();
    const families = new Map<string, number>();
    // Models already on this street front.
    const row = new Set<string>();
    // How far along the street a building is from this one, if it is on the
    // same front: same facing, same line of frontage.
    const along = (b: Building) =>
      b.facing !== p.facing
        ? Infinity
        : p.facing % 2 === 0
          ? b.origin.x + (p.facing === 0 ? b.footprint : 0) !==
            p.origin.x + (p.facing === 0 ? f : 0)
            ? Infinity
            : gap(b)
          : b.origin.y + (p.facing === 1 ? b.footprint : 0) !==
              p.origin.y + (p.facing === 1 ? f : 0)
            ? Infinity
            : gap(b);
    // A building can only be within `far` tiles if its origin lies in these cells.
    const far = Math.max(reach, ROW_RADIUS);
    const x0 = Math.floor((p.origin.x - far - widest) / NEAR);
    const x1 = Math.floor((p.origin.x + f + far) / NEAR);
    const y0 = Math.floor((p.origin.y - far - widest) / NEAR);
    const y1 = Math.floor((p.origin.y + f + far) / NEAR);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++)
        for (const j of nearby.get(key(cx, cy)) ?? []) {
          const b = buildings[j]!;
          const g = gap(b);
          if (g >= far) continue;
          const { design, model, family } = looks[j]!;
          if (along(b) < ROW_RADIUS) row.add(model);
          if (g >= reach) continue;
          if (g < designRadius) designs.set(design, Math.min(g, designs.get(design) ?? g));
          if (g < modelRadius) models.set(model, Math.min(g, models.get(model) ?? g));
          if (g < lookalikeRadius) families.set(family, Math.min(g, families.get(family) ?? g));
        }
    // The closer a repeat, the worse: the same drawing counts double the same
    // model, and a look-alike of a neighbour counts like a model.
    const penalty = (manifest: BuildingManifest) => {
      const { design, model, family } = lookOf(manifest.id);
      const d = designs.get(design);
      const m = models.get(model);
      const l = families.get(family);
      return (
        (d === undefined ? 0 : 2 * (designRadius - d)) +
        (m === undefined ? 0 : modelRadius - m) +
        (l === undefined ? 0 : lookalikeRadius - l) +
        (row.has(model) && styleOf(manifest) !== "terrace" ? ROW_REPEAT : 0)
      );
    };
    const district = districts.get(p.blockIndex) ?? {
      character: village ? "hamlet" : "garden",
      cap: 2,
      heavy: false,
    };
    const look = districtLook(
      traits,
      district.character,
      district.cap,
      hash53(`${owner}:look:${id}:${wing}`),
      civicCount < 1 + Math.floor(i / CIVIC_EVERY),
    );
    const building = createBuilding(
      owner,
      { id },
      traits,
      p,
      catalog,
      (m) =>
        styleMisfit(district.character, m, district.heavy, district.buffer) +
        facingMisfit(m, p.facing) +
        (civicModels.has(modelName(m.id)) ? 500 : 0) +
        penalty(m),
      wing,
      look,
    );
    if (building.manifestId.startsWith("civic-")) {
      civicModels.add(modelName(building.manifestId));
      civicCount++;
    }
    const cell = key(Math.floor(building.origin.x / NEAR), Math.floor(building.origin.y / NEAR));
    const list = nearby.get(cell);
    if (list) list.push(buildings.length);
    else nearby.set(cell, [buildings.length]);
    widest = Math.max(widest, building.footprint);
    buildings.push(building);
    looks.push(lookOf(building.manifestId));
  });

  // A full block is closed by roads all round. A block still filling up only has
  // road along the sides where it has buildings, so a small town is a street and
  // not a ring of asphalt. Then the pieces are joined into one network along the
  // block edges, so no street is left hanging on its own.
  const used = blocks.filter((b) => b.buildings > 0);
  // A park shows once the town has grown past it in growth order. The main
  // street block fills early, out of order, so it does not count.
  const last = Math.max(
    -1,
    ...used.filter((b) => b.index !== MAIN_STREET_BLOCK).map((b) => b.index),
  );
  // A park shows once the town has grown round it: at least two of the four
  // blocks beside it are built, so no park or plaza stands alone at the edge.
  // Blocks kept for a park never hold buildings, so one that never opened was
  // an empty lot inside the streets; since 07.0 every kept block opens. Parks
  // near each other are different kinds of place: each passes over the styles
  // of the earlier candidates within PARK_SPACING + 1 blocks, shown or not, so
  // a park's style never changes as the town grows.
  const builtAt = new Set(used.map((b) => `${b.rect.block.x},${b.rect.block.y}`));
  const beside = (b: (typeof blocks)[number]) => {
    const { x, y } = b.rect.block;
    return (
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const
    ).filter(([dx, dy]) => builtAt.has(`${x + dx},${y + dy}`)).length;
  };
  const candidates: { b: (typeof blocks)[number]; style: ParkStyle }[] = [];
  const parkBlocks: { b: (typeof blocks)[number]; style: ParkStyle }[] = [];
  // The town square is a candidate from the start, so the parks round it,
  // earlier in growth order or later, are other kinds of place.
  // A small town has not opened the square's block yet: it holds no building.
  const squareBlock =
    square &&
    (blocks[square.index] ??
      new BlockSpace(grid.rect(growth.at(square.index).block), square.index));
  const squareStyle: ParkStyle = square?.style ?? "plaza";
  if (squareBlock) candidates.push({ b: squareBlock, style: squareStyle });
  for (const b of squareBlock && !blocks.includes(squareBlock)
    ? [...blocks, squareBlock]
    : blocks) {
    // The square stands by the main street, so it opens with the town's size,
    // not once the town has grown past it.
    if (b === squareBlock) {
      // Until the town has grown round it, it is a village common; once two
      // built blocks stand beside it, it is laid out as the town's square.
      const grown = beside(b) >= 2;
      if (grown || placements.length >= SQUARE_OPENS)
        parkBlocks.push({ b, style: grown ? squareStyle : "green" });
      continue;
    }
    if (b.index >= last) continue;
    const kept = keptForPark(b.index);
    // A wood or meadow the town has grown all round becomes a wooded park.
    const wood = green(b.index) && styleFits("woods", b.rect);
    if (!kept && !wood) continue;
    const { x, y } = b.rect.block;
    const avoid = candidates
      .filter(
        (p) =>
          Math.max(Math.abs(p.b.rect.block.x - x), Math.abs(p.b.rect.block.y - y)) <=
          PARK_SPACING + 1,
      )
      .map((p) => p.style);
    // Beside the industrial estate a park is a wood, a pond or a sports
    // ground, never a playground, a garden or a square (07.0 review, P2-02).
    const g = growth.at(b.index);
    const use = landUseOf(axis, g.block, g.nucleus, growth.satellites);
    if (use === "industry" || use === "heavy" || use === "buffer")
      avoid.push("playground", "garden", "plaza");
    const style = wood ? "woods" : parkStyle(owner, b.rect, b.index, avoid);
    candidates.push({ b, style });
    if (beside(b) >= (wood ? 3 : 2)) parkBlocks.push({ b, style });
  }
  const parks = parkBlocks.map(({ b, style }) => ({
    rect: b.rect,
    index: b.index,
    layout: parkBlock(owner, b.rect, b.index, style),
  }));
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
  // Woods and meadows left between neighbourhoods are crossed the same way.
  // So are blocks kept for a park that has not opened yet (too few neighbours).
  const parked = new Set(parkBlocks.map((p) => p.b.index));
  const climbs = blocks.filter(
    (b) =>
      b.index < last &&
      (steep(b.index) ||
        (green(b.index) && !parked.has(b.index)) ||
        (keptForPark(b.index) && !parked.has(b.index))),
  );
  const edges = [...used, ...parks, ...climbs]
    .map((b) => b.rect)
    .flatMap((r) => sides.flatMap((s) => roadAlong(r, s)));
  // Streets cross water on bridges. The network joins up over the cheapest
  // crossing (connectRoads); more bridges stand where a street reaches both
  // banks of a narrow stretch, away from other bridges. Water on the edges of
  // the blocks the city grew around may be bridged.
  const wets = blocks.filter((b) => b.index < last && wet(b.index));
  edges.push(...wets.map((b) => b.rect).flatMap((r) => sides.flatMap((s) => roadAlong(r, s))));
  // The streets that front blocks and parks: never thinned away below.
  const fronting = new Set(pieces.map((t) => key(t.x, t.y)));
  // Roads out of town (routes.ts) run through the land the city has not built
  // on; where a full block or a park now stands, the streets around it take
  // over. A block still filling up keeps the road through it, so a village
  // lies along its road instead of sending it round the block, until a house
  // stands in the way.
  // Only a road straight across the block, well clear of its side streets.
  const crossedBy = (r: { x: number; y: number; w: number; h: number }) => {
    const xs = new Set<number>();
    const ys = new Set<number>();
    let n = 0;
    for (let dx = 0; dx < r.w; dx++)
      for (let dy = 0; dy < r.h; dy++)
        if (highways.has(r.x + dx, r.y + dy)) {
          xs.add(r.x + dx);
          ys.add(r.y + dy);
          n++;
        }
    if (n === 0) return true;
    const [x] = xs;
    const [y] = ys;
    if (xs.size === 1 && n === r.h) return x! >= r.x + 2 && x! <= r.x + r.w - 3;
    if (ys.size === 1 && n === r.w) return y! >= r.y + 2 && y! <= r.y + r.h - 3;
    return false;
  };
  const taken = new Set<number>();
  for (const b of [
    ...used.filter((u) => !u.hasRoom() || !crossedBy(u.rect)).map((u) => u.rect),
    ...parks.map((p) => p.rect),
  ])
    for (let dx = 0; dx < b.w; dx++)
      for (let dy = 0; dy < b.h; dy++) taken.add(key(b.x + dx, b.y + dy));
  for (const b of buildings)
    for (let dx = 0; dx < b.footprint; dx++)
      for (let dy = 0; dy < b.footprint; dy++) taken.add(key(b.origin.x + dx, b.origin.y + dy));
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
  const climb = (x: number, y: number) => levels.street(x, y) ?? terrain.height(x, y);
  const stepCost = (ax: number, ay: number, bx: number, by: number) =>
    1 + Math.abs(climb(bx, by) - climb(ax, ay)) / LEVEL + (terrain.water(bx, by) ? 6 : 0);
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
    pruneStubs(
      thinParallels(
        mainNetwork(
          streets.length
            ? connectRoads(
                [...streets, ...outward.filter((t) => inBounds(t.x, t.y))],
                [...edges, ...outward],
                stepCost,
              )
            : [],
        ),
        fronting,
      ),
      fronting,
      bounds,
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
  // A park's streets have pavements too, so its paths meet a sidewalk and not
  // the grass shoulder of a country road (07.2 review, P1-01). The ring's
  // corners touch the park only at a point, so diagonal neighbours count too,
  // or each bend would be a country road with a centre line (round 2, P2-01).
  const parkTiles = new Set<number>();
  for (const p of parks)
    for (let dx = 0; dx < p.rect.w; dx++)
      for (let dy = 0; dy < p.rect.h; dy++) parkTiles.add(key(p.rect.x + dx, p.rect.y + dy));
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
    const out = highways.kindAt(r.x, r.y);
    if (
      !kind &&
      out !== "avenue" &&
      [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => parkTiles.has(key(r.x + dx, r.y + dy))))
    )
      kind = "residential";
    kind ??= out;
    // A village's road out is a country road; the avenue comes with the town.
    if (kind === "avenue" && repos.length < AVENUE_REPOS) kind = "rural";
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

  // A country road that stops short (at a lake shore, against a block) with
  // nothing beside it is cut back to the road it leaves, so no road out of town
  // ends in the open (04.3). Town streets keep their ends: they front lots.
  {
    const at = new Map(roads.map((r) => [key(r.x, r.y), r]));
    const ends = (r: RoadTile) =>
      r.x !== bounds.minX &&
      r.x !== bounds.maxX &&
      r.y !== bounds.minY &&
      r.y !== bounds.maxY &&
      (r.kind === "rural" || r.kind === "track" || r.kind === "avenue") &&
      steps.filter(([dx, dy]) => at.has(key(r.x + dx, r.y + dy))).length <= 1 &&
      !near(r.x, r.y);
    const near = (x: number, y: number) => {
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) if (housed.has(key(x + dx, y + dy))) return true;
      return false;
    };
    let queue = roads.filter(ends);
    while (queue.length) {
      for (const r of queue) at.delete(key(r.x, r.y));
      const next: RoadTile[] = [];
      for (const r of queue)
        for (const [dx, dy] of steps) {
          const n = at.get(key(r.x + dx, r.y + dy));
          if (n && ends(n)) next.push(n);
        }
      queue = [...new Set(next)];
    }
    if (at.size !== roads.length) {
      const keep = roads.filter((r) => at.has(key(r.x, r.y)));
      roads.length = 0;
      roads.push(...keep);
    }
  }

  // A large city's avenue is a dual carriageway out in the open (avenues.ts).
  const occupied = new Set<number>([...housed, ...zoneOfTile.keys()]);
  for (const p of parks)
    for (let dx = 0; dx < p.rect.w; dx++)
      for (let dy = 0; dy < p.rect.h; dy++) occupied.add(key(p.rect.x + dx, p.rect.y + dy));
  const mainHeight = (t: { x: number; y: number }) =>
    highways.heightAt(t.x, t.y) ?? terrain.height(t.x, t.y);
  const divided =
    repos.length >= DIVIDED_REPOS
      ? divideAvenues(roads, {
          bounds,
          dividable: (x, y) => !terrain.water(x, y) && highways.has(x, y),
          bridge: (x, y) => !!terrain.water(x, y),
          open: (x, y, main) =>
            !occupied.has(key(x, y)) &&
            !terrain.water(x, y) &&
            Math.abs(highways.ground(x, y) - mainHeight(main)) <= DIVIDED_STEP,
        })
      : { roads: [], medians: [], noses: [] };
  for (const t of divided.roads) roads.push({ x: t.x, y: t.y, kind: "avenue" });
  if (divided.medians.length) {
    // The avenue's own line becomes the median between its carriageways.
    const strip = new Set(divided.medians.map((t) => key(t.x, t.y)));
    const keep = roads.filter((r) => !strip.has(key(r.x, r.y)));
    roads.length = 0;
    roads.push(...keep);
  }

  // Ground kinds and the tiles nothing stands on.
  const kinds = new TileMap<GroundKind>(bounds);
  const blocked = new TileSet(bounds);
  for (const r of roads) blocked.add(key(r.x, r.y));
  for (const b of buildings)
    for (let dx = 0; dx < b.footprint; dx++)
      for (let dy = 0; dy < b.footprint; dy++) blocked.add(key(b.origin.x + dx, b.origin.y + dy));
  const variants = new TileMap<number>(bounds);
  for (const p of parks) {
    for (const t of p.layout.water) {
      kinds.set(key(t.x, t.y), "water");
      variants.set(key(t.x, t.y), WATER_BODIES.indexOf("pond"));
    }
    for (const t of p.layout.ground) kinds.set(key(t.x, t.y), t.kind);
  }
  for (const b of buildings)
    for (const t of dirtAround(b)) if (!kinds.has(key(t.x, t.y))) kinds.set(key(t.x, t.y), "dirt");

  const parkDecorations: Decoration[] = parks.flatMap((p) => p.layout.decorations);
  for (const d of parkDecorations) blocked.add(key(d.x, d.y));
  // The median of a divided avenue: a mown strip planted with a tree every
  // other tile and shrubs between.
  const medianDecorations: Decoration[] = [];
  for (const t of divided.noses) kinds.set(key(t.x, t.y), "lawn");
  for (const t of divided.medians) {
    const k = key(t.x, t.y);
    kinds.set(k, "lawn");
    blocked.add(k);
    const planted = medianPlanting(owner, t);
    if (planted) medianDecorations.push(planted);
  }
  const inPark = new TileSet(bounds);
  for (const p of parks)
    for (let dx = 0; dx < p.rect.w; dx++)
      for (let dy = 0; dy < p.rect.h; dy++) inPark.add(key(p.rect.x + dx, p.rect.y + dy));
  const gardens = new TileSet(
    bounds,
    used.flatMap((b) => b.gardens.map((t) => key(t.x, t.y))),
  );
  const inBlock = new TileSet(bounds);
  for (const b of used)
    for (let dx = 0; dx < b.rect.w; dx++)
      for (let dy = 0; dy < b.rect.h; dy++) inBlock.add(key(b.rect.x + dx, b.rect.y + dy));
  // Downtown: around the buildings of the blocks nearest the center the ground is
  // paved, like the dense core of a city builder, while the suburbs keep their
  // gardens and groves. A block still filling up keeps its empty part green.
  const downtown = new TileSet(bounds);
  const manifestById = new Map(catalog.buildings.map((m) => [m.id, m]));
  buildings.forEach((b, i) => {
    const space = byIndex.get(placements[i]!.blockIndex)!;
    // Both sides of the main street belong to downtown; satellites have none.
    const g = growth.at(space.index);
    if (radius < 0 || g.nucleus !== 0) return;
    if (radius === 0 ? space.index > MAIN_STREET_BLOCK : zoneAt(space.index) !== "core") return;
    // A small town's main street paves only round its shops and public
    // buildings, a step out; its houses keep their gardens (04.2.1).
    const reach = radius === 0 ? 1 : PAVED_REACH;
    if (radius === 0) {
      const m = manifestById.get(b.manifestId);
      if (m && hasGarden(m)) return;
    }
    for (let dx = -reach; dx < b.footprint + reach; dx++)
      for (let dy = -reach; dy < b.footprint + reach; dy++) {
        const x = b.origin.x + dx;
        const y = b.origin.y + dy;
        if (space.inside(x, y)) downtown.add(key(x, y));
      }
  });

  // Driveways (04.4): a suburban house that kept the tile beside it along its
  // street parks there. The tile at the street is paved from the kerb toward the
  // garden, drawn as one piece that turns with the camera; the garden fences
  // stop at it.
  const driveways = new Set<number>();
  const drivewayDecorations: Decoration[] = [];
  {
    const roadSet = new Set(roads.map((r) => key(r.x, r.y)));
    buildings.forEach((b, i) => {
      const m = manifestById.get(b.manifestId);
      if (!m || !hasGarden(m)) return;
      const p = placements[i]!;
      const character = districts.get(p.blockIndex)?.character ?? (village ? "hamlet" : "garden");
      if (!DRIVEWAY_CHARACTERS.has(character)) return;
      const f = b.footprint;
      const { x, y } = b.origin;
      // The house's row along its street, and the tiles just past each end of it:
      // the one packing.ts kept after the house first, then the one before it.
      const [sx, sy] = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ][b.facing]!;
      const rowX = sx! > 0 ? x + f - 1 : x;
      const rowY = sy! > 0 ? y + f - 1 : y;
      const [ax, ay] = sx === 0 ? [1, 0] : [0, 1];
      const ends: [number, number][] =
        b.facing === 0
          ? [
              [rowX, rowY - 1],
              [rowX, rowY + f],
            ]
          : [
              [rowX + ax * f, rowY + ay * f],
              [rowX - ax, rowY - ay],
            ];
      for (const [tx, ty] of ends) {
        const k = key(tx, ty);
        if (!inBlock.has(k) || blocked.has(k) || downtown.has(k) || kinds.has(k)) continue;
        if (!roadSet.has(key(tx + sx!, ty + sy!))) continue;
        driveways.add(k);
        blocked.add(k);
        kinds.set(k, "lawn");
        const roll = hash53(`${owner}:driveway:${tx},${ty}`);
        drivewayDecorations.push({
          x: tx,
          y: ty,
          kind: "driveway",
          variant: roll % 5 < CAR_SHARE ? 1 + (Math.floor(roll / 5) % CAR_LOOKS) : 0,
          axis: b.facing % 2 === 0 ? 0 : 1,
          repoId: "yard",
        });
        return;
      }
    });
  }

  // Back gardens (04.2.1): each house owns the land behind it toward the middle
  // of its block, divided from its neighbours by fences, hedges and low walls.
  const yards = new TileSet(bounds);
  const dividers: Decoration[] = [];
  const lawns = new TileSet(bounds);
  const patios = new TileSet(bounds);
  const housesIn = new Map<number, YardHouse[]>();
  buildings.forEach((b, i) => {
    const m = manifestById.get(b.manifestId);
    if (!m || !hasGarden(m)) return;
    const at = placements[i]!.blockIndex;
    const list = housesIn.get(at) ?? [];
    list.push({ x: b.origin.x, y: b.origin.y, size: b.footprint, facing: b.facing });
    housesIn.set(at, list);
  });
  for (const space of used) {
    const houses = housesIn.get(space.index) ?? [];
    if (!houses.length) continue;
    const open = (x: number, y: number) => {
      const k = key(x, y);
      return !blocked.has(k) && !inPark.has(k) && !downtown.has(k) && !kinds.has(k);
    };
    const character = districts.get(space.index)?.character ?? (village ? "hamlet" : "garden");
    const plot = yardsOf(owner, space.rect, houses, open, DIVIDERS[character]);
    for (const k of plot.yards.keys()) lawns.add(k);
    // About one house in three has a patio set: a parasol behind every house
    // reads as a rule, not as households (04.2.1 review round 2).
    for (const t of plot.patios) {
      const roll = hash53(`${owner}:patio:${t.x},${t.y}`);
      if (roll % 20 >= PATIO_SHARE) continue;
      patios.add(key(t.x, t.y));
      dividers.push({
        x: t.x,
        y: t.y,
        kind: "patio",
        variant: Math.floor(roll / 20) % 3,
        repoId: "yard",
      });
    }
    // Every open tile of a block with houses is garden land, whoever owns it, so
    // its plants stay put when a new house redraws the boundaries.
    for (let x = space.rect.x; x < space.rect.x + space.rect.w; x++)
      for (let y = space.rect.y; y < space.rect.y + space.rect.h; y++)
        if (open(x, y)) yards.add(key(x, y));
    for (const d of plot.dividers)
      dividers.push({
        x: d.x,
        y: d.y,
        kind: d.kind,
        variant: d.look,
        edge: d.edge,
        repoId: "yard",
      });
  }

  for (const k of lawns) kinds.set(k, "lawn");

  // A street that stops (by the shore, at the edge of town) ends on its kerbed
  // cap with a clear verge past it (04.4): nothing planted on the tile beyond, so
  // the end reads as finished rather than as a road cut off by a tree.
  {
    const roadKind = new Map(roads.map((r) => [key(r.x, r.y), r.kind ?? "street"]));
    for (const r of roads) {
      const kind = r.kind ?? "street";
      if (kind !== "street" && kind !== "residential") continue;
      const links = (
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const
      ).filter(([dx, dy]) => roadKind.has(key(r.x + dx, r.y + dy)));
      if (links.length !== 1) continue;
      const [dx, dy] = links[0]!;
      // The tile past the cap, the two beside it and the two beside the cap.
      for (const [back, side] of [
        [1, 0],
        [1, 1],
        [1, -1],
        [0, 1],
        [0, -1],
      ] as const) {
        const x = r.x - dx * back + dy * side;
        const y = r.y - dy * back + dx * side;
        const k = key(x, y);
        if (roadKind.has(k) || blocked.has(k) || inPark.has(k) || kinds.get(k) === "water")
          continue;
        if (terrain.water(x, y)) continue;
        blocked.add(k);
      }
    }
  }

  // A planted belt between works and homes (04.4): open ground within BUFFER_REACH of
  // both a works building and a house is planted thick with trees, on either
  // side of the street, so a yard of tanks never stands bare against a garden.
  const bufferDecorations: Decoration[] = [];
  {
    // Every tile within BUFFER_REACH of a tile of the set.
    const around = (set: Set<number>) => {
      const out = new Set<number>();
      for (const k of set) {
        const x = tileX(k);
        const y = tileY(k);
        for (let dx = -BUFFER_REACH; dx <= BUFFER_REACH; dx++)
          for (let dy = -BUFFER_REACH; dy <= BUFFER_REACH; dy++) out.add(key(x + dx, y + dy));
      }
      return out;
    };
    const works = new Set<number>();
    const homes = new Set<number>();
    const blockOf = new Map<number, number>();
    for (const space of used)
      for (let dx = 0; dx < space.rect.w; dx++)
        for (let dy = 0; dy < space.rect.h; dy++)
          blockOf.set(key(space.rect.x + dx, space.rect.y + dy), space.index);
    buildings.forEach((b, i) => {
      const character = districts.get(placements[i]!.blockIndex)?.character;
      const m = manifestById.get(b.manifestId);
      const set = character === "works" ? works : m && hasGarden(m) ? homes : null;
      if (!set) return;
      for (let dx = 0; dx < b.footprint; dx++)
        for (let dy = 0; dy < b.footprint; dy++) set.add(key(b.origin.x + dx, b.origin.y + dy));
    });
    const nearWorks = works.size && homes.size ? around(works) : new Set<number>();
    const nearHomes = nearWorks.size ? around(homes) : new Set<number>();
    if (nearWorks.size)
      for (const [k, index] of blockOf) {
        if (!nearWorks.has(k) || !nearHomes.has(k)) continue;
        if (blocked.has(k) || inPark.has(k) || downtown.has(k) || patios.has(k)) continue;
        if (kinds.has(k) && kinds.get(k) !== "lawn") continue;
        const x = tileX(k);
        const y = tileY(k);
        const character = districts.get(index)?.character;
        if (!character) continue;
        const roll = hash53(`${owner}:buffer:${x},${y}`);
        bufferDecorations.push({
          x,
          y,
          kind: BUFFER_TREES[roll % BUFFER_TREES.length]!,
          variant: Math.floor(roll / 8) % DECORATION_VARIANT_COUNT,
          repoId: "yard",
        });
        blocked.add(k);
      }
  }

  // Industrial compounds (04.5): in the industrial estate the open land round
  // the works is a fenced concrete yard with goods stored on it and a lorry at
  // each works' loading bay, instead of a lawn.
  const compoundTiles = new TileSet(bounds);
  const compoundDecorations: Decoration[] = [];
  const compoundBays: Compound["bays"] = [];
  {
    const roadKeys = new TileSet(
      bounds,
      roads.map((r) => key(r.x, r.y)),
    );
    const built = new TileSet(bounds);
    for (const b of buildings)
      for (let dx = 0; dx < b.footprint; dx++)
        for (let dy = 0; dy < b.footprint; dy++) built.add(key(b.origin.x + dx, b.origin.y + dy));
    const worksIn = new Map<number, Works[]>();
    buildings.forEach((b, i) => {
      const m = manifestById.get(b.manifestId);
      if (!m || hasGarden(m)) return;
      const at = placements[i]!.blockIndex;
      if (districts.get(at)?.character !== "works") return;
      const list = worksIn.get(at) ?? [];
      list.push({ x: b.origin.x, y: b.origin.y, size: b.footprint });
      worksIn.set(at, list);
    });
    const road = (x: number, y: number) => roadKeys.has(key(x, y));
    const fenceable = (x: number, y: number) =>
      !built.has(key(x, y)) && !terrain.water(x, y) && kinds.get(key(x, y)) !== "water";
    for (const space of used) {
      const works = worksIn.get(space.index);
      if (!works) continue;
      const open = (x: number, y: number) => {
        const k = key(x, y);
        return (
          !blocked.has(k) &&
          !inPark.has(k) &&
          !downtown.has(k) &&
          !yards.has(k) &&
          (!kinds.has(k) || kinds.get(k) === "lawn")
        );
      };
      const c = compoundOf(owner, space.rect, works, open, road, fenceable);
      for (const t of c.yard) {
        const k = key(t.x, t.y);
        kinds.set(k, "yard");
        blocked.add(k);
        compoundTiles.add(k);
      }
      compoundBays.push(...c.bays);
      for (const t of c.stock)
        compoundDecorations.push({
          x: t.x,
          y: t.y,
          kind: "yard-stock",
          variant: t.look,
          axis: t.axis,
          repoId: "yard",
        });
      for (const f of c.fences)
        compoundDecorations.push({
          x: f.x,
          y: f.y,
          kind: "yard-fence",
          variant: f.look,
          edge: f.edge,
          repoId: "yard",
        });
    }
  }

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
  // Across a divided avenue, carriageways and median, the road is level.
  {
    const byKey = new Map(roads.map((r) => [key(r.x, r.y), r]));
    for (const t of [...divided.roads, ...divided.medians, ...divided.noses]) {
      // The line's level, as it would have been laid (the median is no road now).
      const h = Math.max(0, Math.round(streetLevel[cell(t.main.x, t.main.y)]!));
      hard[cell(t.x, t.y)] = h;
      const r = byKey.get(key(t.x, t.y));
      if (!r) continue;
      if (h) r.h = h;
      else delete r.h;
    }
  }
  // The roads out of town keep their cut through the land where the town did
  // not take them up (beyond the map, or replaced by its streets), so the land
  // a city grows past stays as it was; lots set below take precedence.
  for (const t of highways.tiles)
    if (inBox(t.x, t.y) && Number.isNaN(hard[cell(t.x, t.y)]!)) hard[cell(t.x, t.y)] = t.h;
  const lots = new TileSet(bounds);
  // A road out of town through a block still filling up runs at the block's level.
  const roadTile = new Map(roads.map((r) => [key(r.x, r.y), r]));
  for (const rect of [...used.map((u) => u.rect), ...parks.map((p) => p.rect)]) {
    const level = levels.block(rect);
    for (let dx = 0; dx < rect.w; dx++)
      for (let dy = 0; dy < rect.h; dy++) {
        hard[cell(rect.x + dx, rect.y + dy)] = level;
        lots.add(key(rect.x + dx, rect.y + dy));
        const road = roadTile.get(key(rect.x + dx, rect.y + dy));
        if (road) {
          if (level) road.h = level;
          else delete road.h;
        }
      }
  }
  // Only a straight stretch of road can climb (the renderer tilts it along its
  // length); crossings, bends, ends and bridge decks are drawn level. So two
  // such level pieces never meet at different heights: where a bridge lands
  // straight on a crossing or a street end, the crossing rises to the deck, and
  // the straight streets beyond it ramp down instead (04.4 visual QA).
  {
    const at = new Map(roads.map((r) => [key(r.x, r.y), r]));
    const isRoad = (x: number, y: number) => at.has(key(x, y));
    const levelPiece = (r: RoadTile) =>
      !!terrain.water(r.x, r.y) || !straightRoad(r.x, r.y, isRoad);
    const queue = roads.filter((r) => terrain.water(r.x, r.y));
    while (queue.length) {
      const r = queue.pop()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const n = at.get(key(r.x + dx, r.y + dy));
        if (!n || !levelPiece(n) || (n.h ?? 0) >= (r.h ?? 0)) continue;
        n.h = r.h;
        hard[cell(n.x, n.y)] = r.h!;
        queue.push(n);
      }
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
  // A field the town has cut into is no longer farmed: a parcel stays a field
  // only while nothing of the town (roads out of town aside) comes within two
  // steps of it; otherwise it, and the hedgerows and tracks around it, go back
  // to grass, so no crop remnants are left between the blocks.
  // Town tiles counted in a summed-area table over the map, so a parcel asks
  // in one step whether the town comes within a step of it.
  const tw = bounds.maxX - bounds.minX + 2;
  const th = bounds.maxY - bounds.minY + 2;
  const town = new Int32Array(tw * th);
  const mark = (k: number) => {
    const x = tileX(k);
    const y = tileY(k);
    if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) return;
    if (highways.has(x, y) && roadKeys.has(k)) return;
    town[(y - bounds.minY + 1) * tw + (x - bounds.minX + 1)] = 1;
  };
  const roadKeys = new Set(roads.map((r) => key(r.x, r.y)));
  for (const k of built) mark(k);
  for (const k of inBlock) mark(k);
  for (let y = 1; y < th; y++)
    for (let x = 1; x < tw; x++)
      town[y * tw + x] =
        town[y * tw + x]! +
        town[(y - 1) * tw + x]! +
        town[y * tw + x - 1]! -
        town[(y - 1) * tw + x - 1]!;
  const townIn = (x0: number, y0: number, x1: number, y1: number) => {
    x0 = Math.max(x0, bounds.minX) - bounds.minX;
    y0 = Math.max(y0, bounds.minY) - bounds.minY;
    x1 = Math.min(x1, bounds.maxX) - bounds.minX + 1;
    y1 = Math.min(y1, bounds.maxY) - bounds.minY + 1;
    if (x0 >= x1 || y0 >= y1) return false;
    return (
      town[y1 * tw + x1]! - town[y0 * tw + x1]! - town[y1 * tw + x0]! + town[y0 * tw + x0]! > 0
    );
  };
  const farmed = new Map<string, boolean>();
  const intact = (col: number, row: number) => {
    const id = `${col},${row}`;
    let ok = farmed.get(id);
    if (ok === undefined) {
      // The parcel with its line, and a step around it.
      const r = parcels.rect(col, row);
      ok = !townIn(r.x - 1, r.y - 1, r.x + r.w + 1, r.y + r.h + 1);
      farmed.set(id, ok);
    }
    return ok;
  };
  const countryside = fieldsOf(owner);
  const unfarmed = (x: number, y: number, kind: Land): Land => {
    if (kind !== "field" && kind !== "hedgerow" && kind !== "track") return kind;
    const p = parcels.at(x, y);
    let ok = intact(p.col, p.row);
    if (ok && p.line) {
      const next = parcels.at(p.lineX ? x + 1 : x, p.lineX ? y : y + 1);
      ok = intact(next.col, next.row);
    }
    if (ok) return kind;
    return countryside.meadow(x, y) > 0.55 ? "meadow" : "grass";
  };

  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      const k = key(x, y);
      if (blocked.has(k) || inPark.has(k) || patios.has(k) || kinds.get(k) === "water") continue;
      const yard = yards.has(k) && !gardens.has(k);
      const garden = gardens.has(k) || yard;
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
        let land = unfarmed(x, y, terrain.land(x, y));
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
      free.push({ x, y, garden, yard, dirt: kinds.get(k) === "dirt", density, wild });
    }
  }
  // Farms in the fields, on level ground; their yards are grass. Where a farm
  // is cut by the map's edge, the terrain says what lies beyond, so the farm
  // stands where it stands however large the map is; it belongs to the side of
  // the edge its corner is on (outskirts.ts draws the others).
  const inMap = (x: number, y: number) =>
    x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
  const sited = farmsteads(
    owner,
    parcels,
    fieldTiles,
    (x, y) =>
      farmable(terrain, x, y) &&
      !highways.near(x, y) &&
      (!inMap(x, y) || kinds.get(key(x, y)) === "field"),
  );
  // Every farm has a lane (04.3): a dirt track along the field tracks, parcel
  // lines and open grass to the nearest road (farms.ts). Whether a farm is
  // built depends on the terrain alone, so the map and the land beyond it agree.
  // A farm with a road at its gate needs none; where the town has taken the
  // land, the town wins.
  const roadKeySet = new TileSet(
    bounds,
    roads.map((r) => key(r.x, r.y)),
  );
  const atGate = (farm: Decoration) => {
    const size = farm.size ?? 1;
    for (let i = -1; i <= size; i++)
      for (let j = -1; j <= size; j++) if (roadKeySet.has(key(farm.x + i, farm.y + j))) return true;
    return false;
  };
  const laneKeys = new TileSet(bounds);
  const aprons = new TileSet(bounds);
  const cost = laneCost(terrain);
  const laneBlocked = (k: number) =>
    blocked.has(k) ||
    inBlock.has(k) ||
    inPark.has(k) ||
    gardens.has(k) ||
    yards.has(k) ||
    downtown.has(k) ||
    kinds.get(k) === "water";
  const farms = sited.filter((farm) => {
    if (atGate(farm)) return true;
    // A farm no lane reaches is not built: decided from the terrain alone.
    const lane = terrainLane(farm, terrain, highways);
    if (!lane) return false;
    // On the map the lane runs round the town's land to the roads as the town
    // laid them out, or off the map to a road out there. Where the town leaves
    // it no way through, the farm keeps its gate and goes without.
    const laid =
      farmLane(
        farm,
        (x, y) => (inMap(x, y) && laneBlocked(key(x, y)) ? Infinity : cost(x, y)),
        (x, y) => (inMap(x, y) ? roadKeySet.has(key(x, y)) : highways.has(x, y)),
      ) ?? [];
    for (const t of laid) {
      const k = key(t.x, t.y);
      if (!inMap(t.x, t.y) || laneKeys.has(k) || roadKeySet.has(k)) continue;
      laneKeys.add(k);
      // A farm lane is a road of its own kind, so it reads all the way.
      kinds.set(k, "grass");
      variants.delete(k);
      const h = heightAt(t.x, t.y);
      roads.push(h ? { x: t.x, y: t.y, h, kind: "lane" } : { x: t.x, y: t.y, kind: "lane" });
    }
    if (laid[0])
      for (const t of farmApron(farm, laid[0])) {
        const k = key(t.x, t.y);
        if (!inMap(t.x, t.y) || laneBlocked(k) || (roadKeySet.has(k) && !laneKeys.has(k))) continue;
        kinds.set(k, "dirt");
        variants.delete(k);
        aprons.add(k);
      }
    return true;
  });
  for (const farm of farms)
    for (const t of tilesUnder(farm)) {
      if (!inMap(t.x, t.y)) continue;
      kinds.set(key(t.x, t.y), "grass");
      variants.delete(key(t.x, t.y));
    }
  // A winding lane never breaks into a step between two bends (04.5).
  if (laneKeys.size) levelLaneBends(roads);
  // A driveway is kept only where a car could drive onto it (04.4 review): the
  // street in front is level with the driveway, and level along that stretch,
  // so no retaining wall or ramp stands between the asphalt and the car.
  {
    const roadHeight = new Map(roads.map((r) => [key(r.x, r.y), r.h ?? 0]));
    const reachable = (d: Decoration) => {
      const h = heightAt(d.x, d.y);
      const [ax, ay] = d.axis === 0 ? [1, 0] : [0, 1];
      for (const s of [1, -1]) {
        const fx = d.x + ax * s;
        const fy = d.y + ay * s;
        const at = roadHeight.get(key(fx, fy));
        if (at === undefined) continue;
        // Along the street: both neighbours of the road tile, where they are road.
        const along = [
          roadHeight.get(key(fx + ay, fy + ax)),
          roadHeight.get(key(fx - ay, fy - ax)),
        ];
        return at === h && along.every((a) => a === undefined || a === h);
      }
      return false;
    };
    for (let i = drivewayDecorations.length - 1; i >= 0; i--) {
      const d = drivewayDecorations[i]!;
      if (reachable(d)) continue;
      driveways.delete(key(d.x, d.y));
      drivewayDecorations.splice(i, 1);
    }
  }
  // A lorry stands at the first loading bay it can drive onto (04.5 review): the
  // street beside the bay is level with the yard, and level along that stretch,
  // so no retaining wall or ramp stands between the asphalt and the bay.
  const lorryDecorations: Decoration[] = [];
  {
    const roadHeight = new Map(roads.map((r) => [key(r.x, r.y), r.h ?? 0]));
    const usedBays = new Set<number>();
    const STEP_OF: readonly (readonly [number, number])[] = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ];
    for (const { candidates, look } of compoundBays) {
      const bay = candidates.find((c) => {
        if (usedBays.has(key(c.x, c.y))) return false;
        const [dx, dy] = STEP_OF[c.side]!;
        const at = roadHeight.get(key(c.x + dx, c.y + dy));
        const h = heightAt(c.x, c.y);
        if (at !== h) return false;
        return [
          roadHeight.get(key(c.x + dx + dy, c.y + dy + dx)),
          roadHeight.get(key(c.x + dx - dy, c.y + dy - dx)),
        ].every((a) => a === undefined || a === h);
      });
      if (!bay) continue;
      usedBays.add(key(bay.x, bay.y));
      lorryDecorations.push({
        x: bay.x,
        y: bay.y,
        kind: "lorry",
        variant: look,
        side: bay.side,
        repoId: "yard",
      });
    }
  }
  // Front steps (04.5): a house whose terrace stands a level above the street in
  // front of it gets a flight up the retaining wall from the pavement, so its
  // front door is reached from the street. Only on a level stretch of a street
  // with pavements running along the house, one flight to a street tile.
  const stepDecorations: Decoration[] = [];
  {
    const roadAt = new Map(roads.map((r) => [key(r.x, r.y), r]));
    const isRoad = (x: number, y: number) => roadAt.has(key(x, y));
    const used = new Set<number>();
    buildings.forEach((b) => {
      const m = manifestById.get(b.manifestId);
      if (!m || !hasGarden(m)) return;
      const [sx, sy] = NEIGHBOURS[[0, 2, 1, 3][b.facing]!]!;
      const f = b.footprint;
      // The middle tile of the house's street front, and the street past it.
      const i = Math.floor((f - 1) / 2);
      const tx = sx > 0 ? b.origin.x + f - 1 : sx < 0 ? b.origin.x : b.origin.x + i;
      const ty = sy > 0 ? b.origin.y + f - 1 : sy < 0 ? b.origin.y : b.origin.y + i;
      const r = roadAt.get(key(tx + sx, ty + sy));
      if (!r || used.has(key(r.x, r.y))) return;
      if ((r.kind ?? "street") !== "street" && r.kind !== "residential") return;
      if (heightAt(tx, ty) - (r.h ?? 0) !== LEVEL) return;
      // A straight along the house front, level with the tiles either side.
      if (!straightRoad(r.x, r.y, isRoad) || isRoad(r.x + sx, r.y + sy)) return;
      for (const s of [1, -1]) {
        const n = roadAt.get(key(r.x + sy * s, r.y + sx * s));
        if (n && (n.h ?? 0) !== (r.h ?? 0)) return;
      }
      used.add(key(r.x, r.y));
      stepDecorations.push({
        x: r.x,
        y: r.y,
        kind: "front-steps",
        variant: hash53(`${owner}:steps:${r.x},${r.y}`) % STEP_LOOKS,
        side: ((b.facing + 2) % 4) as Facing,
        repoId: "yard",
      });
    });
  }
  const decorations = [
    ...parkDecorations,
    ...medianDecorations,
    ...drivewayDecorations,
    ...bufferDecorations,
    ...compoundDecorations,
    ...stepDecorations,
    ...lorryDecorations,
    ...farms.filter((f) => inMap(f.x, f.y)),
    ...decorateFree(
      owner,
      laneKeys.size || aprons.size
        ? free.filter((t) => !laneKeys.has(key(t.x, t.y)) && !aprons.has(key(t.x, t.y)))
        : free,
    ),
    ...dividers,
  ];
  const ground = fillGround(owner, bounds, kinds, variants);
  // A lot is level where something stands on it or it is paved; its lawns and
  // gardens may slope, so the terrace meets the street and its neighbours with
  // a grass bank rather than a wall.
  const footprints = new TileSet(bounds);
  for (const b of buildings)
    for (let dx = 0; dx < b.footprint; dx++)
      for (let dy = 0; dy < b.footprint; dy++)
        footprints.add(key(b.origin.x + dx, b.origin.y + dy));
  // Under a lane the ground is the lane's own height, levelled at its bends.
  const laneHeight = new Map(
    roads.filter((r) => r.kind === "lane").map((r) => [key(r.x, r.y), r.h ?? 0]),
  );
  for (const g of ground) {
    if (g.kind === "water") continue;
    const h = laneHeight.get(key(g.x, g.y)) ?? heightAt(g.x, g.y);
    if (h) g.h = h;
    const k = key(g.x, g.y);
    if (
      lots.has(k) &&
      (footprints.has(k) || g.kind === "pavement" || g.kind === "yard" || driveways.has(k))
    )
      g.level = true;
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
/** The four neighbours of a tile, in the order the searches visit them. */
const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
/** The four diagonal neighbours of a tile. */
const DIAGONALS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

function mainNetwork<T extends { x: number; y: number }>(tiles: readonly T[]): T[] {
  if (!tiles.length) return [];
  const keys = new Map(tiles.map((t) => [tileKey(t.x, t.y), t]));
  const start = tileKey(tiles[0]!.x, tiles[0]!.y);
  const seen = new Set([start]);
  const queue = [tiles[0]!];
  for (let i = 0; i < queue.length; i++) {
    const { x, y } = queue[i]!;
    for (const [dx, dy] of NEIGHBOURS) {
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

/**
 * Drops dead ends that serve nothing: a road that stops short in the fields
 * where a block or a house cut the road out of town, or where the town's
 * streets took over from it. Streets that front blocks and parks stay, and so
 * do roads leaving the map.
 */
function pruneStubs<T extends { x: number; y: number }>(
  tiles: readonly T[],
  keep: ReadonlySet<number>,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
): T[] {
  const at = new Set(tiles.map((t) => tileKey(t.x, t.y)));
  const degree = (x: number, y: number) =>
    +at.has(tileKey(x + 1, y)) +
    +at.has(tileKey(x - 1, y)) +
    +at.has(tileKey(x, y + 1)) +
    +at.has(tileKey(x, y - 1));
  const prunable = (x: number, y: number) => {
    const k = tileKey(x, y);
    return (
      at.has(k) &&
      !keep.has(k) &&
      x > bounds.minX &&
      x < bounds.maxX &&
      y > bounds.minY &&
      y < bounds.maxY &&
      degree(x, y) <= 1
    );
  };
  const queue = tiles.filter((t) => prunable(t.x, t.y)).map((t) => ({ x: t.x, y: t.y }));
  while (queue.length) {
    const { x, y } = queue.pop()!;
    if (!prunable(x, y)) continue;
    at.delete(tileKey(x, y));
    queue.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
  return tiles.filter((t) => at.has(tileKey(t.x, t.y)));
}

/**
 * Drops road tiles that run right beside another road, where a road out of
 * town meets the town's streets alongside them: any tile of a 2 × 2 square of
 * road that no block fronts, as long as the network stays in one piece. Two
 * parallel roads one tile apart read as a strip of junctions, not as streets.
 */
function thinParallels<T extends { x: number; y: number }>(
  tiles: readonly T[],
  keep: ReadonlySet<number>,
): T[] {
  const at = new Map(tiles.map((t) => [tileKey(t.x, t.y), t]));
  const has = (x: number, y: number) => at.has(tileKey(x, y));
  const inSquare = (x: number, y: number) =>
    DIAGONALS.some(([dx, dy]) => has(x + dx, y) && has(x, y + dy) && has(x + dx, y + dy));
  // Whether the road tiles beside (x, y) still reach each other within `reach`
  // tiles of it once it is gone: then the network stays in one piece.
  const steps = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  const bypassed = (x: number, y: number, reach: number) => {
    const ends = steps.filter(([dx, dy]) => has(x + dx, y + dy));
    if (ends.length <= 1) return ends.length === 0;
    const [sx, sy] = ends[0]!;
    const seen = new Set([tileKey(x + sx, y + sy)]);
    const queue = [{ x: x + sx, y: y + sy }];
    for (let i = 0; i < queue.length; i++) {
      const t = queue[i]!;
      for (const [dx, dy] of steps) {
        const nx = t.x + dx;
        const ny = t.y + dy;
        const k = tileKey(nx, ny);
        if (Math.abs(nx - x) > reach || Math.abs(ny - y) > reach || seen.has(k) || !has(nx, ny))
          continue;
        seen.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
    return ends.every(([dx, dy]) => seen.has(tileKey(x + dx, y + dy)));
  };
  // First only tiles whose neighbours still run on, so taking the corner of a
  // square turns the road instead of leaving a stub; then any tile, and the
  // stubs left are pruned (pruneStubs).
  for (const tidy of [true, false]) {
    for (let changed = true; changed;) {
      changed = false;
      for (const t of tiles) {
        const k = tileKey(t.x, t.y);
        if (keep.has(k) || !at.has(k) || !inSquare(t.x, t.y)) continue;
        at.delete(k);
        const stub =
          tidy &&
          steps.some(
            ([dx, dy]) =>
              has(t.x + dx, t.y + dy) &&
              steps.filter(([ex, ey]) => has(t.x + dx + ex, t.y + dy + ey)).length < 2,
          );
        // Most detours are close by; the whole network is searched only when not.
        if (!stub && (bypassed(t.x, t.y, 4) || bypassed(t.x, t.y, Infinity))) changed = true;
        else at.set(k, t);
      }
    }
  }
  // Two junctions side by side read as a strip of crossings: the branch that
  // makes one of them a junction goes, where the network stays in one piece.
  const degree = (x: number, y: number) => steps.filter(([dx, dy]) => has(x + dx, y + dy)).length;
  for (const t of tiles) {
    if (!has(t.x, t.y) || degree(t.x, t.y) < 3) continue;
    for (const [dx, dy] of steps) {
      const ux = t.x + dx;
      const uy = t.y + dy;
      if (!has(ux, uy) || degree(ux, uy) < 3) continue;
      // The branches across the line between the two junctions.
      const branches = [
        [t.x + dy, t.y + dx],
        [t.x - dy, t.y - dx],
        [ux + dy, uy + dx],
        [ux - dy, uy - dx],
      ] as const;
      for (const [bx, by] of branches) {
        const k = tileKey(bx, by);
        const b = at.get(k);
        if (!b || keep.has(k) || degree(t.x, t.y) < 3 || degree(ux, uy) < 3) continue;
        at.delete(k);
        if (!bypassed(bx, by, Infinity)) at.set(k, b);
      }
    }
  }
  return tiles.filter((t) => at.has(tileKey(t.x, t.y)));
}
