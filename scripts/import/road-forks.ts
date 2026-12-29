// Forks of a divided road (04.3): where a single avenue splits round a planted
// median, its two carriageways ease apart over three tiles and the median opens
// as a nose between them, instead of turning off at right angles. Each
// carriageway is the imported straight tile moved sideways, so the road keeps
// its exact width, lines and grain through the fork. Nine pieces per fork (three rows of three tiles), for each of the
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
const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
/**
 * How far each carriageway's centre line is from the road's line at `s` tiles
 * from the fork's start: none at the start, a whole tile (where the divided
 * road's carriageways run) at its end, easing in and out so neither end kinks.
 */
const offset = (s: number) => ease(s / FORK_ROWS);
const slope = (s: number) => (offset(s + 0.01) - offset(s - 0.01)) / 0.02;

/**
 * Writes the fork pieces of a road set folder holding its 16 masks.
 *
 * The rule (04.3 review): a fork never changes the road's width. Each of the two
 * carriageways is the straight tile itself, moved sideways by `offset`: every
 * pixel copies the straight tile's pixel at the same distance from the nearer
 * carriageway's centre line, and at its own place along the road. So asphalt,
 * edge lines, dashes and width are exactly the straight road's, the pieces meet
 * the straight tiles on both ends without a step, and where the two carriageways
 * still overlap their inner edges fall inside the other's asphalt and vanish.
 */
export function writeForks(dir: string): void {
  const alongX = PNG.sync.read(readFileSync(join(dir, "mask-5.png")));
  const alongY = PNG.sync.read(readFileSync(join(dir, "mask-10.png")));
  const { width, height } = alongX;
  /** The straight tile's pixel at tile coordinates (u, v), or undefined off the tile. */
  const sample = (png: PNG, u: number, v: number) => {
    const px = Math.floor(((u - v) / 2 + 0.5) * width);
    const py = Math.floor(((u + v) / 2) * height);
    if (px < 0 || py < 0 || px >= width || py >= height) return undefined;
    const i = (py * width + px) * 4;
    return png.data[i + 3] ? png.data.subarray(i, i + 4) : undefined;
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
        // Along the fork from its start (s) and across from the road's line (t, signed).
        const rx = ox + u - 0.5;
        const ry = oy + v - 0.5;
        const s = rx * dx + ry * dy + 0.5;
        const t = rx * qx + ry * qy;
        // Across from the nearer carriageway's centre line.
        const c = offset(s);
        const across = Math.abs(t - c) <= Math.abs(t + c) ? t - c : t + c;
        // Measured square to the carriageway, so it keeps its width where it slants.
        const d = across / Math.hypot(1, slope(s));
        // The straight tile at that distance across, at this pixel's place along.
        const from = dx !== 0 ? sample(alongX, u, 0.5 + d * qy) : sample(alongY, 0.5 + d * qx, v);
        if (from) png.data.set(from, (py * width + px) * 4);
      }
    writeFileSync(join(dir, `fork-${side}-${row}${lane}.png`), PNG.sync.write(png));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const id of FORK_ROADS) writeForks(join("assets", "roads", id));
  console.log(`✓ Fork pieces for ${FORK_ROADS.join(", ")}`);
}
