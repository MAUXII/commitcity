// Farm lanes (04.3): the narrowest road, a pair of wheel ruts from a farmhouse
// to the nearest road. Made from the imported dirt track (pak128 road_030) by
// keeping only a narrow band along each arm of the tile, with a slightly
// uneven edge, so a lane reads as private access rather than as a country
// track. The ground shows through everywhere else.
// Run by import.ts after it writes the road sets; on its own:
// pnpm tsx scripts/import/road-lanes.ts   (then pnpm validate-assets)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";

/** Half the lane's width, in tiles (the track's is about half a tile). */
const HALF_WIDTH = 0.2;
/** How much the edge wanders, in tiles. */
const WANDER = 0.035;
/** View sides as the render list's SIDE_OFFSETS: the midpoint of each tile edge, in tile coordinates. */
const ARM_ENDS = [
  [1, 0.5],
  [0.5, 1],
  [0, 0.5],
  [0.5, 0],
] as const;

const segment = (u: number, v: number, x1: number, y1: number) => {
  // Distance from (u, v) to the segment from the tile's centre to (x1, y1).
  const dx = x1 - 0.5;
  const dy = y1 - 0.5;
  const t = Math.max(0, Math.min(1, ((u - 0.5) * dx + (v - 0.5) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(u - 0.5 - t * dx, v - 0.5 - t * dy);
};
const noise = (a: number, b: number) => {
  let h = (a * 73856093) ^ (b * 19349663);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return (((h ^ (h >>> 15)) >>> 0) % 1000) / 1000;
};

/** Writes the lane set from a track set folder into `out`. */
export function writeLanes(track: string, out: string): void {
  mkdirSync(out, { recursive: true });
  const full = PNG.sync.read(readFileSync(join(track, "mask-15.png")));
  for (let mask = 0; mask < 16; mask++) {
    const source = PNG.sync.read(readFileSync(join(track, `mask-${mask}.png`)));
    const { width, height } = source;
    const png = new PNG({ width, height });
    for (let py = 0; py < height; py++)
      for (let px = 0; px < width; px++) {
        const sx = (px + 0.5) / width;
        const sy = (py + 0.5) / height;
        const u = sx - 0.5 + sy;
        const v = sy - (sx - 0.5);
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        // Nearest arm (a lone tile is a patch round its centre).
        let d = Math.hypot(u - 0.5, v - 0.5);
        for (let side = 0; side < 4; side++)
          if (mask & (1 << side)) {
            const [ex, ey] = ARM_ENDS[side]!;
            d = Math.min(d, segment(u, v, ex, ey));
          }
        // The edge wanders by the screen pixel pair, the same on every tile, so lanes join.
        const edge = HALF_WIDTH + WANDER * (noise(px >> 1, py >> 1) - 0.5);
        if (d > edge) continue;
        const i = (py * width + px) * 4;
        const from = source.data[i + 3]! > 0 ? source : full;
        png.data.set(from.data.subarray(i, i + 4), i);
      }
    writeFileSync(join(out, `mask-${mask}.png`), PNG.sync.write(png));
  }
  const manifest = JSON.parse(readFileSync(join(track, "manifest.json"), "utf8")) as Record<
    string,
    unknown
  >;
  writeFileSync(
    join(out, "manifest.json"),
    JSON.stringify({ ...manifest, id: "lane", overlay: true }, null, 2) + "\n",
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  writeLanes(join("assets", "roads", "track"), join("assets", "roads", "lane"));
  console.log("✓ Farm lanes from the dirt track");
}
