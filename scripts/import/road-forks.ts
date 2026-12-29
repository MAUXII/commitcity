// Forks of a divided road (04.3): where a single avenue splits round a planted
// median, its pavement widens over three tiles and the median begins as a narrow
// nose, instead of the two carriageways turning off at right angles. Drawn per
// pixel in the road's own materials: the asphalt grain and the edge-line paint
// are sampled from the imported straight tile (mask 5), so the pieces match the
// road they join. Nine pieces per fork (three rows of three tiles), for each of the
// four view sides a fork can open toward (FORK_PIECES); ground shows through
// wherever there is no pavement.
// Run by import.ts after it writes the road sets; on its own:
// pnpm tsx scripts/import/road-forks.ts   (then pnpm validate-assets)
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import { FORK_PIECES, FORK_ROADS, FORK_ROWS } from "../../src/core/assets/tiles";

/** View sides, as the render list's SIDE_OFFSETS: +x, +y, -x, -y. */
const SIDES = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;
/** Edge line: its inner and outer distance from the pavement's edge, in tiles (as the straight tile's). */
const LINE_IN = 0.066;
const LINE_OUT = 0.03;
/** The straight tile leaves its side corners bare this many pixels in: so do the pieces, along their outer edge. */
const TIP = 4;

const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
/** Half the paved width at `s` tiles from the fork's start: one tile's, easing out to three. */
const outer = (s: number) => 0.5 + ease(s / FORK_ROWS);
/** Half the median's width: nothing on the first row, then a nose easing out to a tile. */
const nose = (s: number) => (s < 1 ? -1 : 0.5 * ease((s - 1) / (FORK_ROWS - 1)));
const slope = (f: (s: number) => number, s: number) => (f(s + 0.01) - f(s - 0.01)) / 0.02;

/** Writes the fork pieces of a road set folder holding its 16 masks. */
export function writeForks(dir: string): void {
  const straight = PNG.sync.read(readFileSync(join(dir, "mask-5.png")));
  const { width, height, data } = straight;
  const lum = (i: number) => (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
  // The road's materials: asphalt grain and line paint, as the straight tile has them.
  const centre: number[] = [];
  for (let y = height / 2 - 2; y < height / 2 + 2; y++)
    for (let x = width / 2 - 4; x < width / 2 + 4; x++) centre.push(lum((y * width + x) * 4));
  centre.sort((a, b) => a - b);
  const asphaltLum = centre[centre.length >> 1]!;
  const asphalt: number[][] = [];
  const paint: number[][] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const px = [data[i]!, data[i + 1]!, data[i + 2]!, 255];
    if (lum(i) < asphaltLum + 20) asphalt.push(px);
    else if (lum(i) > asphaltLum + 60) paint.push(px);
  }
  const pick = (from: number[][], px: number, py: number, salt: number) => {
    let h = (px * 73856093) ^ (py * 19349663) ^ (salt * 83492791);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    return from[((h ^ (h >>> 15)) >>> 0) % from.length]!;
  };

  for (const { side, row, lane } of FORK_PIECES) {
    const [dx, dy] = SIDES[side]!;
    const [qx, qy] = SIDES[(side + 1) % 4]!;
    // This tile's offset from the fork's first tile on the road's line.
    const ox = row * dx + (lane - 1) * qx;
    const oy = row * dy + (lane - 1) * qy;
    const png = new PNG({ width, height });
    for (let py = 0; py < height; py++)
      for (let px = 0; px < width; px++) {
        // Tile coordinates of the pixel's centre: u along view x, v along view y.
        const sx = (px + 0.5) / width;
        const sy = (py + 0.5) / height;
        const u = sx - 0.5 + sy;
        const v = sy - (sx - 0.5);
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        // Along the fork from its start (s) and across from the road's line (t).
        const rx = ox + u - 0.5;
        const ry = oy + v - 0.5;
        const s = rx * dx + ry * dy + 0.5;
        const t = Math.abs(rx * qx + ry * qy);
        const e = outer(s);
        const n = nose(s);
        if (t > e || t < n) continue;
        // Distance to each edge, square to it.
        const toOuter = (e - t) / Math.hypot(1, slope(outer, s));
        const toNose = n >= 0 ? (t - n) / Math.hypot(1, slope(nose, s)) : Infinity;
        const line = (d: number) => d >= LINE_OUT && d <= LINE_IN;
        if ((px < TIP || px >= width - TIP) && toOuter < LINE_IN + LINE_OUT) continue;
        const colour =
          line(toOuter) || line(toNose)
            ? pick(paint, px, py, side * 8 + row * 3 + lane)
            : pick(asphalt, px, py, side * 8 + row * 3 + lane);
        png.data.set(colour, (py * width + px) * 4);
      }
    writeFileSync(join(dir, `fork-${side}-${row}${lane}.png`), PNG.sync.write(png));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const id of FORK_ROADS) writeForks(join("assets", "roads", id));
  console.log(`✓ Fork pieces for ${FORK_ROADS.join(", ")}`);
}
