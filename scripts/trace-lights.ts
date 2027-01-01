// Writes the night-lights overlays (ART_DIRECTION.md §11) of the imported
// buildings: third-party sprites come without one, so their windows are traced
// (scripts/lib/traceWindows.ts). Where the tracer finds a view's windows it
// wins; where it finds few, the city's own finder (core/assets/lights.ts) fills
// in. A view with no windows found gets no overlay. Code-drawn buildings write
// their own overlays (scripts/art) and are left alone.
// Runs after `pnpm import-assets`. Usage: pnpm trace-lights [id-filter]
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import {
  ASSET_LICENSE,
  type BuildingManifest,
  type Pane,
  findPanes,
  lightsFiles,
  overlayColor,
  spriteFileName,
} from "../src/core/assets";
import { traceWindows } from "./lib/traceWindows";

const root = join("assets", "buildings");

/**
 * Where the tracer is wrong, checked by eye on review sheets
 * (scripts/night-windows-sheet.ts): "finder" keeps the finder's panes only;
 * `below` drops panes starting above that sprite row (skylights on a roof).
 */
const OVERRIDES: Record<string, "finder" | { below: number }> = {
  // Yellow frame lines between the glass, not windows.
  "modern-pkc0647-l3": "finder",
  // Skylights on the roof.
  "modern-pkc1025-l2": { below: 45 },
};
const filter = process.argv[2] ?? "";

/** A view's windows: traced, or the finder's with traced ones added where they don't overlap. */
function windowsOf(
  image: { width: number; height: number; data: Uint8Array },
  override?: "finder" | { below: number },
): Pane[] {
  const found = findPanes(image);
  if (override === "finder") return found;
  const below = override?.below ?? 0;
  const traced = traceWindows(image).filter((pane) => pane[0]! >= below * image.width);
  if (traced.length >= Math.max(2, found.length * 0.5)) return traced;
  const taken = new Set(found.flat());
  return [...found, ...traced.filter((pane) => !pane.some((p) => taken.has(p)))];
}

let written = 0;
let views = 0;
for (const id of readdirSync(root)
  .filter((d) => d.includes(filter))
  .sort()) {
  const manifest = JSON.parse(
    readFileSync(join(root, id, "manifest.json"), "utf8"),
  ) as BuildingManifest;
  if (manifest.license === ASSET_LICENSE) continue;
  for (const { file, view } of lightsFiles(manifest)) {
    const out = join(root, id, file);
    const png = PNG.sync.read(readFileSync(join(root, id, spriteFileName(view, "default"))));
    const panes = windowsOf(
      { width: png.width, height: png.height, data: png.data },
      OVERRIDES[id],
    );
    views++;
    if (!panes.length) {
      if (existsSync(out)) rmSync(out);
      continue;
    }
    const overlay = new PNG({ width: png.width, height: png.height });
    overlay.data.fill(0);
    panes.forEach((pane, i) => {
      const [r, g, b] = overlayColor(i + 1);
      for (const p of pane) overlay.data.set([r, g, b, 255], p * 4);
    });
    writeFileSync(out, PNG.sync.write(overlay));
    written++;
  }
}
console.log(`✓ Traced night lights: ${written} of ${views} imported views have windows`);
