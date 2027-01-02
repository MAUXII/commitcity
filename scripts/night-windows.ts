// Which building sprites light windows at night: for each model, the share of
// its views with windows to light and the mean number of panes, from the
// view's lights overlay when it has one ("overlay"), otherwise from the
// night-window finder ("finder", core/assets/lights.ts).
// Run: pnpm night-windows [filter]  (default: the hd models; "" for all)
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { findPanes, overlayPanes } from "../src/core/assets/lights";

const root = join("assets", "buildings");
const filter = process.argv[2] ?? "-hd";
const byModel = new Map<string, { views: number; lit: number; panes: number; overlay: number }>();
for (const id of readdirSync(root)
  .filter((d) => d.includes(filter))
  .sort()) {
  const model = id.replace(/[a-d]-l\d+$/, "");
  const row = byModel.get(model) ?? { views: 0, lit: 0, panes: 0, overlay: 0 };
  for (const v of [0, 1, 2, 3]) {
    let png: PNG;
    try {
      png = PNG.sync.read(readFileSync(join(root, id, `view-${v}.png`)));
    } catch {
      continue;
    }
    let panes;
    try {
      const mask = PNG.sync.read(readFileSync(join(root, id, `view-${v}.lights.png`)));
      panes = overlayPanes({ width: mask.width, height: mask.height, data: mask.data });
      row.overlay++;
    } catch {
      panes = findPanes({ width: png.width, height: png.height, data: png.data });
    }
    row.views++;
    if (panes.length > 0) row.lit++;
    row.panes += panes.length;
  }
  byModel.set(model, row);
}
for (const [model, r] of byModel)
  console.log(
    `${model.padEnd(36)} ${String(Math.round((100 * r.lit) / r.views)).padStart(3)} % lit, ${(r.panes / r.views).toFixed(1).padStart(5)} panes/view, ${r.overlay === r.views ? "overlay" : r.overlay ? "mixed" : "finder"}`,
  );
