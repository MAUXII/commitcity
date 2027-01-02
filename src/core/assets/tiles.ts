import {
  DENSITY_KEYS,
  DENSITIES,
  type RgbaImage,
  checkCommonFields,
  checkFlatTile,
  checkSprite,
} from "./validate";

// Ground, road and vegetation assets (ART_DIRECTION.md §10, §12). Each is a folder
// with a manifest and a fixed set of PNGs; the file names match the variants and
// shapes the generator and view layer produce, so every texture key has art.

export type TileKind = "ground" | "road" | "water" | "vegetation" | "structure";

export const TILE_KINDS: readonly TileKind[] = [
  "ground",
  "road",
  "water",
  "vegetation",
  "structure",
];

/** Folder under `assets/` for each kind. */
export const TILE_FOLDERS: Record<TileKind, string> = {
  ground: "ground",
  road: "roads",
  water: "water",
  vegetation: "vegetation",
  structure: "structures",
};

/** Ground variants per kind; the generator picks one by position hash. */
export const GROUND_VARIANT_COUNT = 4;
/** Variants per decoration kind; the generator picks one per decoration. */
export const DECORATION_VARIANT_COUNT = 3;
/**
 * Decorations with more drawings than that: a driveway has one per axis for
 * each of its seven looks (04.4).
 */
export const DECORATION_VARIANTS: Readonly<Record<string, number>> = {
  driveway: 14,
  // Garden boundaries: three looks, each along either edge (04.4).
  fence: 6,
  "garden-hedge": 6,
  "garden-wall": 6,
  // Industrial yards (04.5): seven loads along either axis, two lorries toward
  // each side, and a mesh fence in two finishes along either edge.
  "yard-stock": 14,
  lorry: 8,
  "yard-fence": 4,
  // Front steps up a terrace wall: four looks against each side (04.5).
  "front-steps": 16,
  // City life (not placed by the generator): a car toward each side in 23
  // looks (pak128 city cars, 06.2; buses, motorbikes, vans and trucks 06.7),
  // then toward each diagonal for turning corners (06.3), a walker toward each side in twenty looks
  // (ten outfits in two palettes) and four frames of a step.
  car: 176,
  walker: 320,
  // Parks and squares (07.0): a footpath in each of sixteen shapes in two looks,
  // benches facing each side in two looks, playground pieces either way round,
  // ball courts in two looks along either axis, and a football pitch likewise.
  footpath: 32,
  bench: 8,
  playground: 8,
  court: 4,
  pitch: 2,
  picnic: 2,
  pavilion: 2,
  // Park lamps: a lantern post, a double post, a bollard and a floodlight mast,
  // each against one of the four sides of its tile (07.1).
  lamp: 16,
};
export const ROAD_SHAPE_COUNT = 16;
/**
 * Water tiles are auto-tiled like roads, with four more bits for the diagonal
 * neighbours, so inner corners of a shore curve too: one shape per mask.
 */
export const WATER_SHAPE_COUNT = 256;

/** Folder ids each kind accepts: the names the generator uses. */
const TILE_IDS: Record<TileKind, readonly string[] | null> = {
  ground: [
    "grass",
    "lawn",
    "meadow",
    "forest",
    "dirt",
    "pavement",
    "field",
    "rocks",
    "sand",
    // Concrete hardstanding round works (04.5).
    "yard",
    // Stone paving of a town square (07.0).
    "plaza",
  ],
  road: null,
  water: ["water"],
  // Props live with the vegetation: they stand on one tile the same way.
  vegetation: [
    "tree",
    "pine",
    "birch",
    "autumn",
    "blossom",
    "bush",
    "hedge",
    // What divides two back gardens; the variant says which edge (04.2.1).
    "fence",
    "garden-hedge",
    "garden-wall",
    // A table under a parasol behind a house (04.2.1).
    "patio",
    // A paved strip beside a house, with or without a car (04.4).
    "driveway",
    // An industrial yard's stored goods, a lorry at its loading bay and its
    // security fence (04.5).
    "yard-stock",
    "lorry",
    "yard-fence",
    // Steps from the pavement up to a house a level above its street (04.5).
    "front-steps",
    // Cars and people moving through the streets, drawn by the renderer.
    "car",
    "walker",
    "reeds",
    "flowers",
    "weeds",
    "dead-tree",
    "fountain",
    "bench",
    "lamp",
    // Parks and squares (07.0): paths, beds, monuments, a gazebo or bandstand,
    // playground pieces, picnic tables, ball courts (2 × 2) and a pitch (4 × 4).
    "footpath",
    "flowerbed",
    "statue",
    "pavilion",
    "playground",
    "picnic",
    "court",
    "pitch",
    // Farm buildings stand on more than one tile (`footprint` in their manifests).
    "farmhouse",
    "farmstead",
  ],
  // Parts of the streets' infrastructure drawn as sprites: a bridge's back
  // (deck and arch, under the road surface) and front (the near parapet).
  structure: ["bridge"],
};

export interface TileManifest {
  id: string;
  kind: TileKind;
  authors: string[];
  license: string;
  aiAssisted: boolean;
  /** Where third-party art was taken from (required unless the licence is CC-BY-SA-4.0). */
  source?: string;
  /** Sprite pixels per world pixel: 2 for high-detail art (ART_DIRECTION.md §4.4). Default 1. */
  density?: 1 | 2;
  /** Vegetation only: the side of the square of tiles it stands on. Default 1. */
  footprint?: 1 | 2 | 4;
  /** Roads only: drawn over the ground, which shows through where the road leaves it bare. */
  overlay?: true;
}

const TILE_KEYS = ["id", "kind", "authors", "license", "aiAssisted"] as const;

export function parseTileManifest(
  value: unknown,
  folder: string,
  kind: TileKind,
): { manifest: TileManifest | null; problems: string[] } {
  const fields = checkCommonFields(value, TILE_KEYS, folder, [
    ...DENSITY_KEYS,
    "footprint",
    "overlay",
  ]);
  if (!fields.record) return { manifest: null, problems: fields.problems };
  const { record: m, problems } = fields;
  if ("kind" in m && m.kind !== kind)
    problems.push(`"kind" must be "${kind}" for a folder under assets/${TILE_FOLDERS[kind]}/`);
  const ids = TILE_IDS[kind];
  if (ids && typeof m.id === "string" && !ids.includes(m.id))
    problems.push(`${kind} folders must be named one of: ${ids.join(", ")}`);
  if ("density" in m && !DENSITIES.includes(m.density as number))
    problems.push(`"density" must be ${DENSITIES.join(" or ")} (sprite pixels per world pixel)`);
  if ("footprint" in m && (kind !== "vegetation" || ![1, 2, 4].includes(m.footprint as number)))
    problems.push(`"footprint" must be 1, 2 or 4, and only for vegetation`);
  if ("overlay" in m && (kind !== "road" || m.overlay !== true))
    problems.push(`"overlay" must be true, and only for roads`);
  if (problems.length > 0) return { manifest: null, problems };
  return { manifest: m as unknown as TileManifest, problems };
}

/** Road kinds with sidewalks: their straight tiles have a tapered end (04.3). */
export const SIDEWALK_ROADS = ["street", "residential"] as const;
/**
 * The straight tiles with a sidewalk end: along view x (mask 5) ending toward
 * view +x or -x, along view y (mask 10) toward +y or -y.
 */
export const SIDEWALK_ENDS: readonly { mask: 5 | 10; side: 0 | 1 | 2 | 3 }[] = [
  { mask: 5, side: 0 },
  { mask: 5, side: 2 },
  { mask: 10, side: 1 },
  { mask: 10, side: 3 },
];

/** Road kinds whose divided stretches fork gradually, with drawings of their own (04.3). */
export const FORK_ROADS = ["avenue"] as const;
/** Rows of tiles a fork takes to split: the pavement widens over all of them, the median's nose begins on the second. */
export const FORK_ROWS = 3;
/**
 * The pieces of a fork where a single road splits round a median: for each view
 * side the fork opens toward (`side`, as SIDE_OFFSETS), the row (0 where the
 * road starts to widen, up to FORK_ROWS - 1) and the lane across it (0 on
 * the side a quarter turn back from `side`, 1 on the road's line, 2 opposite).
 */
export const FORK_PIECES: readonly { side: number; row: number; lane: number }[] = [
  0, 1, 2, 3,
].flatMap((side) =>
  Array.from({ length: FORK_ROWS }, (_, row) =>
    [0, 1, 2].map((lane) => ({ side, row, lane })),
  ).flat(),
);

/** The texture key of a fork piece. */
export function forkKey(kind: string, side: number, row: number, lane: number): string {
  return `road/${kind}/fork${side}-${row}${lane}`;
}

/** The PNGs a tile folder must contain, with the render-list texture key each one serves. */
export function tileFiles(manifest: TileManifest): { file: string; textureKey: string }[] {
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
  switch (manifest.kind) {
    case "ground":
      return range(GROUND_VARIANT_COUNT).map((i) => ({
        file: `variant-${i}.png`,
        textureKey: `ground/${manifest.id}/${i}`,
      }));
    case "road":
      return [
        ...range(ROAD_SHAPE_COUNT).map((mask) => ({
          file: `mask-${mask}.png`,
          textureKey: `road/${manifest.id}/${mask}`,
        })),
        ...((SIDEWALK_ROADS as readonly string[]).includes(manifest.id) ? SIDEWALK_ENDS : []).map(
          ({ mask, side }) => ({
            file: `end-${mask}-${side}.png`,
            textureKey: `road/${manifest.id}/${mask}-end${side}`,
          }),
        ),
        ...((FORK_ROADS as readonly string[]).includes(manifest.id) ? FORK_PIECES : []).map(
          ({ side, row, lane }) => ({
            file: `fork-${side}-${row}${lane}.png`,
            textureKey: forkKey(manifest.id, side, row, lane),
          }),
        ),
      ];
    case "water":
      return range(WATER_SHAPE_COUNT).map((mask) => ({
        file: `mask-${mask}.png`,
        textureKey: `water/${mask}`,
      }));
    case "vegetation":
      return range(DECORATION_VARIANTS[manifest.id] ?? DECORATION_VARIANT_COUNT).map((i) => ({
        file: `variant-${i}.png`,
        textureKey: `decoration/${manifest.id}/${i}`,
      }));
    case "structure":
      // The deck along each view axis (0 runs along view x, 1 along view y), and
      // the ramp onto it from each side (the deck lies toward view +x, +y, -x, -y).
      return [
        ...(["back", "front"] as const).flatMap((part) =>
          range(2).map((axis) => ({
            file: `${part}-${axis}.png`,
            textureKey: `structure/${manifest.id}/${part}/${axis}`,
          })),
        ),
        ...(["ramp-back", "ramp-front"] as const).flatMap((part) =>
          range(4).map((side) => ({
            file: `${part}-${side}.png`,
            textureKey: `structure/${manifest.id}/${part}/${side}`,
          })),
        ),
      ];
  }
}

/**
 * Checks one tile image. Ground, road and water tiles are one full 32 × 16 diamond;
 * vegetation follows the rules of a 1 × 1 building (bottom-anchored, grows upward).
 */
export function checkTile(
  image: RgbaImage,
  kind: TileKind,
  palette: ReadonlySet<number>,
  density = 1,
  footprint = 1,
  overlay = false,
): string[] {
  return kind === "vegetation" || kind === "structure"
    ? checkSprite(image, footprint, palette, { flat: true, density })
    : checkFlatTile(image, palette, density, { overlay });
}
