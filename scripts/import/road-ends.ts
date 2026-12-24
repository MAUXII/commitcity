// Sidewalk ends (04.3): where a town street runs on as a road out of town, its
// sidewalks taper off across the last tile instead of stopping at its edge.
// Made from the imported straight tiles (scripts/import/infrastructure.ts) by
// clearing the sidewalk in a wedge toward the end, so the ground shows through;
// the asphalt and its markings are untouched.
// Run by import.ts after it writes the road sets; on its own:
// pnpm tsx scripts/import/road-ends.ts   (then pnpm validate-assets)
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import { SIDEWALK_ENDS, SIDEWALK_ROADS } from "../../src/core/assets/tiles";

/** Sidewalk depth from the tile's outer edge, as a share of the tile (both kinds measure about 0.2). */
const SIDEWALK = 0.24;
/** Where the taper starts, as a share of the tile along the road. */
const TAPER_FROM = 0.35;

/** Writes the sidewalk-end tiles of a road set folder holding its 16 masks. */
export function writeSidewalkEnds(dir: string): void {
  for (const { mask, side } of SIDEWALK_ENDS) {
    const png = PNG.sync.read(readFileSync(join(dir, `mask-${mask}.png`)));
    const { width, height, data } = png;
    // Asphalt's brightness: the median of the tile's centre.
    const lum = (i: number) => (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
    const centre: number[] = [];
    for (let y = height / 2 - 2; y < height / 2 + 2; y++)
      for (let x = width / 2 - 4; x < width / 2 + 4; x++) centre.push(lum((y * width + x) * 4));
    centre.sort((a, b) => a - b);
    const asphalt = centre[centre.length >> 1]!;
    for (let py = 0; py < height; py++)
      for (let px = 0; px < width; px++) {
        const i = (py * width + px) * 4;
        if (data[i + 3] === 0) continue;
        // Tile coordinates of the pixel's centre: u along view x, v along view y.
        const sx = (px + 0.5) / width;
        const sy = (py + 0.5) / height;
        const u = sx - 0.5 + sy;
        const v = sy - (sx - 0.5);
        // Along the road (0 at the far end, 1 at the end being tapered) and
        // across it (0 at a sidewalk's outer edge).
        const along = side === 0 ? u : side === 2 ? 1 - u : side === 1 ? v : 1 - v;
        const across = mask === 5 ? Math.min(v, 1 - v) : Math.min(u, 1 - u);
        if (across >= SIDEWALK || lum(i) < asphalt + 20) continue;
        // A wedge: the outer edge clears first, the kerb last, at the tile's end.
        const t = (along - TAPER_FROM) / (1 - TAPER_FROM);
        if (t > across / SIDEWALK) data[i + 3] = 0;
      }
    writeFileSync(join(dir, `end-${mask}-${side}.png`), PNG.sync.write(png));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const id of SIDEWALK_ROADS) writeSidewalkEnds(join("assets", "roads", id));
  console.log(`✓ Sidewalk ends for ${SIDEWALK_ROADS.join(", ")}`);
}
