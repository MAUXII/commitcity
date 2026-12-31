// Simutrans pak128 city cars (06.2): the cars that drive through the streets and
// stand on driveways. pak128 draws them at CommitCity's density 2, so they are
// used at their own size; only the four views along the road axes are taken.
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
 * taxi. Each name is a .dat and .png of the same name in citycars/.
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
];

/**
 * The .dat direction drawn for a car heading toward view side 0 (+x, down-right
 * on screen), 1 (+y, down-left), 2 (−x) and 3 (−y). Simutrans' north is up-right.
 */
const DIRECTIONS = ["E", "S", "W", "N"] as const;

/** The image references of a city car's .dat, by direction: file, row, column. */
export function parseCarDat(
  text: string,
): Record<string, { file: string; row: number; col: number }> {
  const images: Record<string, { file: string; row: number; col: number }> = {};
  for (const m of text.matchAll(/^Image\[(\w+)\]\s*=\s*([^\s.]+)\.(\d+)\.(\d+)/gim))
    images[m[1]!.toUpperCase()] = { file: m[2]!, row: +m[3]!, col: +m[4]! };
  return images;
}

/**
 * One view of a car on a 64-pixel-wide canvas whose ground centre is 16 pixels
 * above the bottom middle, as the renderer places a car (its tile's centre).
 * pak128 draws each view in a 128-pixel cell, offset into its lane; the car's
 * footprint centre is found from its outline instead: the middle of its width,
 * and a quarter of its width above its lowest pixel (a box along an axis spans
 * twice its footprint's height on screen).
 */
export function carView(sheet: Img, dat: string, side: number): Img {
  const ref = parseCarDat(dat)[DIRECTIONS[side]!];
  if (!ref) throw new Error(`no ${DIRECTIONS[side]} view`);
  const cell = blank(128, 128);
  for (let y = 0; y < 128; y++) {
    const from = ((ref.row * 128 + y) * sheet.width + ref.col * 128) * 4;
    cell.data.set(sheet.data.subarray(from, from + 128 * 4), y * 128 * 4);
  }
  const clean = gradeCar(clearSimutransKey(cell));
  const box = bbox(clean);
  if (!box) throw new Error("empty view");
  // bbox's x1 and y1 are exclusive.
  const width = box.x1 - box.x0;
  const cx = (box.x0 + box.x1) / 2;
  const gy = box.y1 - width / 4;
  // Canvas heights step by 8 (one height unit at density 2).
  const height = Math.max(32, Math.ceil((16 + gy - box.y0 + 1) / 8) * 8);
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
export function gradeCar(img: Img): Img {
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
    if (lamp || max < 60) continue;
    let k = 1;
    let s = 1;
    if (sat > 0.45) s = 0.86;
    if (sat < 0.15 && max > 215) k = 0.93;
    const mean = (r + g + b) / 3;
    for (let c = 0; c < 3; c++) {
      const v = data[i + c]!;
      data[i + c] = Math.max(0, Math.min(255, Math.round((mean + (v - mean) * s) * k)));
    }
  }
  return { ...img, data };
}
