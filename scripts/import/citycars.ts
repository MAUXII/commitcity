// Simutrans pak128 city cars (06.2): the cars that drive through the streets and
// stand on driveways. pak128 draws them at CommitCity's density 2, so they are
// used at their own size: the four views along the road axes and, for cars
// turning a corner (06.3), the four between them.
import { type Img, bbox, blank } from "./image";
import { clearSimutransKey } from "./simutrans";

export const PAK128_CARS = {
  title: "Simutrans pak128 city cars",
  page: "https://github.com/simutrans/pak128",
  url: "https://raw.githubusercontent.com/simutrans/pak128/master/citycars/",
  license: "Artistic-2.0",
};

/**
 * The cars, in the order of their looks (renderer CAR_LOOKS): everyday saloons,
 * hatchbacks and estates in ordinary colours, an SUV, a pickup, a kei van and a
 * taxi; then (06.7) kinds that read at a glance, as in SimCity 4's streets: a
 * school bus, a motorbike, a minivan, a full-size pickup, a kei van, a
 * tipper lorry and a boxy compact. New looks go at the end, so the numbers of
 * the ones before stay. Each name is a .dat and .png of the same name in
 * citycars/.
 */
export const CITY_CARS: readonly string[] = [
  "ms_elantra_red",
  "ms_elantra_blue",
  "ms_elantra_silver",
  "ms_accent_white",
  "ms_latio_blue",
  "ms_latio_gold",
  "ms_tuscon_white",
  "ms_tuscon_blue",
  "ms_scenic_green",
  "ms1_modusblue",
  "ms_megane_blue",
  "mhz-taxi",
  "ms_carry_white",
  "pmnv_pickup_0",
  "mhz_car_5",
  "ms_civic_biege",
  "school_bus_0",
  "moto_rider_0",
  "ms_van1_red",
  "pmnv_pickup_2",
  "ms_hijet_green",
  "rvg_dumptruck_4",
  "ms_cube_blue",
];

/**
 * The .dat direction drawn for a car heading toward each eighth of a turn in
 * view space, counted clockwise on screen from view side 0: +x (down-right),
 * +x+y (down), +y (down-left), −x+y (left), −x, −x−y (up), −y, +x−y (right).
 * Simutrans' north is up-right. Octants 0, 2, 4 and 6 are view sides 0–3.
 */
export const OCTANTS = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"] as const;

/** The image references of a city car's .dat, by direction: file, row, column. */
export function parseCarDat(
  text: string,
): Record<string, { file: string; row: number; col: number }> {
  const images: Record<string, { file: string; row: number; col: number }> = {};
  for (const m of text.matchAll(/^Image\[(\w+)\]\s*=\s*([^\s.]+)\.(\d+)\.(\d+)/gim))
    images[m[1]!.toUpperCase()] = { file: m[2]!, row: +m[3]!, col: +m[4]! };
  return images;
}

/** A view's 128-pixel cell, its key colour cleared and its paint graded. */
function carCell(sheet: Img, dat: string, octant: number): Img {
  const ref = parseCarDat(dat)[OCTANTS[octant]!];
  if (!ref) throw new Error(`no ${OCTANTS[octant]} view`);
  const cell = blank(128, 128);
  for (let y = 0; y < 128; y++) {
    const from = ((ref.row * 128 + y) * sheet.width + ref.col * 128) * 4;
    cell.data.set(sheet.data.subarray(from, from + 128 * 4), y * 128 * 4);
  }
  const name = /^name\s*=\s*(\S+)/im.exec(dat)?.[1]?.toLowerCase() ?? "";
  return largestPart(gradeCar(clearSimutransKey(cell), CALMER[name]));
}

/**
 * Only the car itself: the largest group of touching pixels. A few pak128
 * cells carry stray pixels from a neighbouring drawing (the kei van's), which
 * would otherwise widen the outline the footprint is measured from.
 */
function largestPart(img: Img): Img {
  const { width, height } = img;
  const part = new Int32Array(width * height).fill(-1);
  const sizes: number[] = [];
  for (let start = 0; start < width * height; start++) {
    if (part[start] !== -1 || img.data[start * 4 + 3] === 0) continue;
    const id = sizes.length;
    let size = 0;
    const stack = [start];
    part[start] = id;
    while (stack.length) {
      const p = stack.pop()!;
      size++;
      const x = p % width;
      const y = (p - x) / width;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const q = ny * width + nx;
          if (part[q] !== -1 || img.data[q * 4 + 3] === 0) continue;
          part[q] = id;
          stack.push(q);
        }
    }
    sizes.push(size);
  }
  if (sizes.length < 2) return img;
  const keep = sizes.indexOf(Math.max(...sizes));
  const data = img.data.slice();
  for (let p = 0; p < width * height; p++) if (part[p] !== keep) data.fill(0, p * 4, p * 4 + 4);
  return { ...img, data };
}

/**
 * One view of a car on a 64-pixel-wide canvas whose ground centre is 16 pixels
 * above the bottom middle, as the renderer places a car (its tile's centre).
 * pak128 draws each view in a 128-pixel cell, offset into its lane; the car's
 * footprint centre is found from its outline instead: the middle of its width,
 * and, along an axis, a quarter of its width above its lowest pixel (a box
 * along an axis spans twice its footprint's height on screen). A car on a
 * diagonal stands straight up or across the screen: its footprint then reaches
 * half its length (up the screen) or half its width (across) above its lowest
 * pixel: a quarter of what the view a quarter turn round spans across the
 * screen (its length or width times √2 × 32).
 */
export function carView(sheet: Img, dat: string, octant: number): Img {
  const clean = carCell(sheet, dat, octant);
  const box = bbox(clean);
  if (!box) throw new Error("empty view");
  // bbox's x1 and y1 are exclusive.
  const width = box.x1 - box.x0;
  const cx = (box.x0 + box.x1) / 2;
  let gy = box.y1 - width / 4;
  if (octant % 2 === 1) {
    // The view a quarter turn round: its width is this car's length or width.
    const across = bbox(carCell(sheet, dat, (octant + 2) % 8));
    if (!across) throw new Error("empty view");
    gy = box.y1 - (across.x1 - across.x0) / 4;
  }
  // Canvas heights step by 8 (one height unit at density 2).
  // Rounded as the car is placed below, so a long body (the tipper lorry, the
  // school bus) does not get a step of empty canvas over it.
  const height = Math.max(32, Math.ceil((16 + Math.round(gy) - box.y0) / 8) * 8);
  const out = blank(64, height);
  const dx = Math.round(32 - cx);
  const dy = Math.round(height - 16 - gy);
  for (let y = box.y0; y < box.y1; y++)
    for (let x = box.x0; x < box.x1; x++) {
      const i = (y * 128 + x) * 4;
      if (clean.data[i + 3] === 0) continue;
      const tx = x + dx;
      const ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= 64 || ty >= height) continue;
      out.data.set(clean.data.subarray(i, i + 4), (ty * 64 + tx) * 4);
    }
  return out;
}

/**
 * Tones the paint toward the city's colours (06.2 review): strongly saturated
 * bodies lose a little saturation and the brightest whites a little light, so a
 * taxi or a white van does not outshine the buildings. Lamps (saturated red or
 * pale warm yellow, small) and dark glass and tyres stay as drawn.
 */
/**
 * Cars whose paint still outshone the street after the usual grading (06.7
 * review: the school bus's yellow, the full-size pickup's red). Their paint is
 * the colour the lamp test keeps, so it goes for all their strongly coloured
 * pixels: saturation (instead of 0.86) and light.
 */
const CALMER: Readonly<Record<string, { sat: number; light: number }>> = {
  school_bus_0: { sat: 0.8, light: 0.95 },
  pmnv_pickup_2: { sat: 0.72, light: 0.9 },
};

export function gradeCar(img: Img, calmer?: { sat: number; light: number }): Img {
  const data = img.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const lamp = (r > 200 && g < 90 && b < 90) || (r > 230 && g > 220 && b < 140);
    if ((lamp && !calmer) || max < 60) continue;
    let k = 1;
    let s = 1;
    if (sat > 0.45) {
      s = calmer?.sat ?? 0.86;
      k = calmer?.light ?? 1;
    }
    if (sat < 0.15 && max > 215) k = 0.93;
    const mean = (r + g + b) / 3;
    for (let c = 0; c < 3; c++) {
      const v = data[i + c]!;
      data[i + c] = Math.max(0, Math.min(255, Math.round((mean + (v - mean) * s) * k)));
    }
  }
  return { ...img, data };
}
