// Trees and bushes from OpenGFX and Simutrans pak128, imported at high detail
// (density 2, ART_DIRECTION.md §4.4) to match the pak128 buildings. OpenGFX draws
// 64 px tiles, which is our density 2 already; pak128 draws 128 px tiles and is
// halved. Both are lifted out of their dark originals and lose their dithered
// drop shadows (the renderer lays a soft one under each tree instead).
import { diamondTop } from "../../src/core/assets";
import { type Img, blank, crop, flipX, half, trim } from "./image";

export interface NatureSource {
  title: string;
  page: string;
  url: string;
  authors: string[];
  license: string;
}

export const OPENGFX_TREES: NatureSource = {
  title: "OpenGFX temperate trees",
  page: "https://github.com/OpenTTD/OpenGFX",
  url: "https://raw.githubusercontent.com/OpenTTD/OpenGFX/master/sprites/png/trees/temperate/",
  authors: ["OpenGFX contributors"],
  license: "GPL-2.0-only",
};

export const PAK128_TREES: NatureSource = {
  title: "Simutrans pak128 trees",
  page: "https://github.com/simutrans/pak128",
  url: "https://raw.githubusercontent.com/simutrans/pak128/master/landscape/trees/",
  // Each tree's own .dat credits its artist (copyright=); see cutPlant.
  authors: [],
  license: "Artistic-2.0",
};

export const PAK128_FARMS: NatureSource = {
  title: "Simutrans pak128 farms",
  page: "https://github.com/simutrans/pak128",
  url: "https://raw.githubusercontent.com/simutrans/pak128/master/factories/",
  // The .dat credits its artist (copyright=).
  authors: [],
  license: "Artistic-2.0",
};

/**
 * Farm buildings from one pak128 farm's sheet, its summer views. A pak128 tile is
 * 2 × 2 of ours at density 2. Each variant lists cells (row, column) by the pak
 * tiles they fill, `[x][y]`: one cell stands on 2 × 2 tiles, a 2 × 2 block of
 * cells (the whole farm, as Simutrans builds it) on 4 × 4.
 */
export const FARMS: Record<string, { sheet: string; cells: [number, number][][] }[]> = {
  // The whole corn farm, seen from three sides: farmhouse, red barns, silos, windmill.
  farmstead: [
    {
      sheet: "corn_farm",
      cells: [
        [
          [2, 0],
          [2, 1],
        ],
        [
          [3, 0],
          [3, 1],
        ],
      ],
    },
    {
      sheet: "corn_farm",
      cells: [
        [
          [0, 0],
          [0, 1],
        ],
        [
          [1, 0],
          [1, 1],
        ],
      ],
    },
    {
      sheet: "corn_farm",
      cells: [
        [
          [0, 2],
          [0, 3],
        ],
        [
          [1, 2],
          [1, 3],
        ],
      ],
    },
  ],
  // A farmhouse alone, for the smaller holdings.
  farmhouse: [
    { sheet: "corn_farm", cells: [[[0, 0]]] },
    { sheet: "corn_farm", cells: [[[1, 2]]] },
    { sheet: "corn_farm", cells: [[[3, 3]]] },
  ],
};

/**
 * A farm variant at density 2 (pak128's own size): its cells laid out like
 * Simutrans lays out a building's tiles, the key and the black dithered shadows
 * cleared, its yard's grass turned to our grass (scripts/art/terrain.ts,
 * LAND.grass) so the yard sits in the fields without a dark patch, the rest
 * lifted a little like the trees.
 */
export function cutFarm(sheet: Img, cells: [number, number][][]): Img {
  const n = cells.length;
  const out = blank(128 * n, 64 * n + 64);
  for (let x = 0; x < n; x++)
    for (let y = 0; y < n; y++) {
      // Back to front: a cell's diamond sits 64 px right and 32 down per x step,
      // 64 left and 32 down per y step.
      const [row, col] = cells[x]![y]!;
      const left = 64 * (n - 1) + 64 * (x - y);
      const top = 32 * (x + y);
      const cell = crop(sheet, col * 128, row * 128, 128, 128);
      for (let j = 0; j < 128; j++)
        for (let i = 0; i < 128; i++) {
          const k = (j * 128 + i) * 4;
          const [r, g, b] = [cell.data[k]!, cell.data[k + 1]!, cell.data[k + 2]!];
          if ((r === 231 && g === 255 && b === 255) || r + g + b === 0) continue;
          out.data.set([r, g, b, 255], ((top + j) * out.width + left + i) * 4);
        }
    }
  const data = out.data;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    let [h, s, l] = rgbToHsl(data[i]!, data[i + 1]!, data[i + 2]!);
    if (h >= 50 && h <= 150 && s > 0.1) {
      // Grass and leaves: toward the grass hue, lighter and a little richer.
      h = h + (88 - h) * 0.6;
      l = Math.min(0.85, l * 1.35 + 0.05);
      s = Math.min(1, s * 1.15);
    } else l = Math.min(1, l * 1.08 + 0.02);
    data.set([...hslToRgb(h, s, l), 255], i);
  }
  return trimTop(out);
}

/** A colour treatment: lightness gain and lift, saturation, and an optional new foliage hue. */
export interface Grade {
  gain?: number;
  lift?: number;
  saturation?: number;
  /** Foliage (green to yellow hues) is turned to this hue, in degrees, for blossom. */
  hue?: number;
  /** Lightness added to recoloured foliage. */
  hueLift?: number;
}

/** One plant: an OpenGFX file and growth stage, or a pak128 tree, age and season. */
export type Plant =
  | { opengfx: string; stage: number; grade?: Grade; flip?: boolean }
  | { pak: string; age: number; season?: number; grade?: Grade; flip?: boolean };

/** A plant placed with its trunk base `dx`, `dy` sprite pixels from the tile centre. */
export type Placed = [plant: Plant, dx: number, dy: number];

const og = (n: string, stage: number, extra: Partial<Plant> = {}): Plant =>
  ({
    opengfx: `tree_wide_${n}_${n === "03" ? "conifer" : "leaf"}.gimp.png`,
    stage,
    ...extra,
  }) as Plant;
const pak = (name: string, age: number, season = 0, extra: Partial<Plant> = {}): Plant =>
  ({ pak: name, age, season, ...extra }) as Plant;

/** tree063 is olive in pak128: turned a little greener, so woods are not yellow. */
const GREENER: Grade = { hue: 100, saturation: 0.85 };
/** A darker green for depth inside groups. */
const DEEPER: Grade = { gain: 1.12, lift: 0.03, saturation: 0.9 };
const MUTED: Grade = { gain: 1.22, lift: 0.05, saturation: 0.68 };
const PINK: Grade = { hue: 335, hueLift: 0.22, saturation: 0.7 };
const WHITE_PINK: Grade = { hue: 345, hueLift: 0.26, saturation: 0.45 };

/**
 * Three variants per kind; each is one plant or a small group. Forests use
 * variant 2 most (surroundings.ts), so it is the group where one exists.
 */
export const PLANTS: Record<string, Placed[][]> = {
  tree: [
    [[pak("tree090", 4), 0, 0]],
    [[pak("tree063", 4, 0, { grade: GREENER }), 0, 0]],
    [
      [pak("tree090", 3), -11, -3],
      [pak("tree063", 3, 0, { flip: true, grade: GREENER }), 11, -1],
      [pak("tree090", 4, 0, { flip: true, grade: DEEPER }), 0, 5],
    ],
  ],
  // Full spruces rather than tall thin firs, mixed in the groups so a pine wood
  // is not one tree repeated.
  pine: [
    [[pak("tree121", 3), 0, 0]],
    [[pak("tree140", 3, 0, { flip: true, grade: GREENER }), 0, 0]],
    [
      [pak("tree083", 3), -11, -3],
      [pak("tree130", 3, 0, { flip: true, grade: DEEPER }), 10, -1],
      [pak("tree121", 2), -1, 5],
    ],
  ],
  birch: [
    [[pak("tree082", 4), 0, 0]],
    [[pak("tree080", 4, 3), 0, 0]],
    [
      [pak("tree082", 3), -10, -2],
      [pak("tree080", 3, 3, { flip: true }), 10, 0],
      [pak("tree082", 2), 0, 5],
    ],
  ],
  // Turning, not blazing: autumn foliage is muted so it does not shout in a green wood.
  autumn: [
    [[pak("tree090", 4, 1, { grade: MUTED }), 0, 0]],
    [[pak("tree082", 4, 1, { grade: MUTED }), 0, 0]],
    [
      [pak("tree090", 3, 1, { grade: MUTED }), -10, -2],
      [pak("tree080", 4, 1, { flip: true, grade: MUTED }), 10, 0],
      [pak("tree082", 3, 1, { grade: MUTED }), 0, 5],
    ],
  ],
  blossom: [
    [[og("16", 3, { grade: PINK }), 0, 0]],
    [[og("05", 3, { grade: WHITE_PINK }), 0, 0]],
    [[og("18", 3, { grade: PINK, flip: true }), 0, 0]],
  ],
  bush: [
    [[pak("tree071", 4), 0, 0]],
    [
      [pak("tree071", 3), -7, 0],
      [pak("tree071", 3, 0, { flip: true }), 8, 2],
    ],
    [
      [pak("tree071", 3), -8, 0],
      [pak("tree050", 3, 0, { flip: true }), 9, 2],
    ],
  ],
  "dead-tree": [
    [[pak("tree042", 4), 0, 0]],
    [[pak("tree062", 4), 0, 0]],
    [[pak("tree081", 4), 0, 0]],
  ],
};

/** Default lift: OpenGFX is a little dark, pak128 more so. */
const LIFT = {
  opengfx: { gain: 1.22, lift: 0.05, saturation: 1.08 },
  pak: { gain: 1.3, lift: 0.06, saturation: 0.96 },
} satisfies Record<string, Grade>;

/**
 * Cuts one plant, graded and with its key and shadow cleared, at density 2, and
 * returns it with its trunk base. `opengfx` and `pakTree` load the source images.
 */
export function cutPlant(
  plant: Plant,
  opengfx: (file: string) => Img,
  pakTree: (name: string) => { sheet: Img; dat: string },
): { img: Img; baseX: number; baseY: number; authors: string[] } {
  let img: Img;
  let authors = OPENGFX_TREES.authors;
  if ("opengfx" in plant) {
    // Seven growth stages, 50 px apart (45 wide and a white rule).
    img = crop(opengfx(plant.opengfx), plant.stage * 50, 0, 45, 80);
    img = clear(img, (r, g, b) => (r === 0 && g === 0 && b === 255) || (r & g & b) === 255);
    img = grade(img, { ...LIFT.opengfx, ...plant.grade });
  } else {
    const { sheet, dat } = pakTree(plant.pak);
    authors = [/^copyright\s*=\s*(.+?)\s*$/im.exec(dat)?.[1] ?? "Simutrans pak128 team"];
    const re = new RegExp(
      `^image\\[${plant.age}\\]\\[${plant.season ?? 0}\\]=\\S+?\\.(\\d+)\\.(\\d+)`,
      "im",
    );
    const m =
      re.exec(dat) ??
      new RegExp(`^image\\[${plant.age}\\]=\\S+?\\.(\\d+)\\.(\\d+)`, "im").exec(dat);
    if (!m) throw new Error(`${plant.pak}: no image for age ${plant.age}`);
    img = crop(sheet, +m[2]! * 128, +m[1]! * 128, 128, 128);
    // The key, and pure black: pak128 draws drop shadows as a black dither.
    img = clear(img, (r, g, b) => (r === 231 && g === 255 && b === 255) || r + g + b === 0);
    img = half(img);
    img = grade(img, { ...LIFT.pak, ...plant.grade });
  }
  if (plant.flip) img = flipX(img);
  img = trim(img);
  // The trunk base: the middle of the lowest row.
  const y = img.height - 1;
  const xs: number[] = [];
  for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3]) xs.push(x);
  const baseX = xs.length ? Math.round((xs[0]! + xs[xs.length - 1]!) / 2) : img.width >> 1;
  return { img, baseX, baseY: y, authors };
}

/**
 * Places plants on a one-tile density-2 canvas: 64 wide, the 32 px diamond at the
 * bottom, its centre the reference for each plant's offset. Height is rounded up
 * to the 8 px step (§4.2 at density 2); nothing is drawn below the diamond.
 */
export function composePlants(
  parts: { img: Img; baseX: number; baseY: number; dx: number; dy: number }[],
): Img {
  const W = 64;
  // Back plants first, so nearer ones overlap them.
  const order = [...parts].sort((a, b) => a.dy - b.dy);
  // The trunk base sits 2 px in front of the diamond's centre (row top + 18).
  let above = 0;
  for (const p of order) above = Math.max(above, p.baseY - p.dy - 18);
  const top = Math.ceil(above / 8) * 8;
  const height = top + 32;
  const out = blank(W, height);
  const cy = top + 18;
  // Soft shadows first, cast to the lower right (light from the upper left), as
  // opaque darker grass inside the footprint (ART_DIRECTION.md §4.3).
  for (const p of order) {
    const rx = Math.max(6, Math.min(22, Math.round(p.img.width * 0.42)));
    const ry = rx / 2;
    const sx = 32 + p.dx + Math.round(rx * 0.35);
    const sy = cy + p.dy + 1;
    for (let y = Math.floor(sy - ry); y <= sy + ry; y++)
      for (let x = sx - rx; x <= sx + rx; x++) {
        const e = ((x - sx) / rx) ** 2 + ((y - sy) / ry) ** 2;
        const local = y - top;
        const inside = local >= diamondTop(x, W) && local < 32 - diamondTop(x, W);
        if (e > 1 || !inside || x < 0 || x >= W) continue;
        const i = (y * W + x) * 4;
        const shade = e < 0.55 ? SHADE.core : SHADE.rim;
        // Overlapping shadows keep the darker tone.
        if (out.data[i + 3] && out.data[i]! <= shade[0]) continue;
        out.data.set([...shade, 255], i);
      }
  }
  for (const p of order) {
    const ox = 32 + p.dx - p.baseX;
    const oy = cy + p.dy - p.baseY;
    for (let y = 0; y < p.img.height; y++)
      for (let x = 0; x < p.img.width; x++) {
        const i = (y * p.img.width + x) * 4;
        if (!p.img.data[i + 3]) continue;
        const tx = ox + x;
        const ty = oy + y;
        if (tx < 0 || tx >= W || ty < 0 || ty >= height) continue;
        out.data.set(p.img.data.subarray(i, i + 4), (ty * W + tx) * 4);
      }
  }
  return trimTop(out);
}

/** Darker tones of the grass in scripts/art/terrain.ts (LAND.grass), for shadows. */
const SHADE = { core: [76, 112, 38], rim: [88, 128, 42] } as const;

/** Drops whole 8 px steps of empty rows from the top. */
function trimTop(img: Img): Img {
  let first = 0;
  outer: for (; first < img.height; first++)
    for (let x = 0; x < img.width; x++) if (img.data[(first * img.width + x) * 4 + 3]) break outer;
  const drop = Math.min(Math.floor(first / 8) * 8, img.height - 32);
  return drop > 0 ? crop(img, 0, drop, img.width, img.height - drop) : img;
}

function clear(img: Img, isKey: (r: number, g: number, b: number) => boolean): Img {
  const data = img.data.slice();
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3]! < 128 || isKey(data[i]!, data[i + 1]!, data[i + 2]!)) data.fill(0, i, i + 4);
  return { ...img, data };
}

// ---------- colour ----------

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255)) as [
    number,
    number,
    number,
  ];
}

/** Lifts lightness (`l × gain + lift`), scales saturation, and recolours foliage for blossom. */
export function grade(
  img: Img,
  { gain = 1, lift = 0, saturation = 1, hue, hueLift = 0 }: Grade,
): Img {
  const data = img.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    let [h, s, l] = rgbToHsl(data[i]!, data[i + 1]!, data[i + 2]!);
    l = Math.min(1, l * gain + lift);
    s = Math.min(1, s * saturation);
    if (hue !== undefined && h >= 45 && h <= 170 && s > 0.12) {
      h = hue;
      l = Math.min(0.95, l + hueLift);
    }
    const [r, g, b] = hslToRgb(h, s, l);
    data.set([r, g, b, 255], i);
  }
  return { ...img, data };
}
