// A review sheet of night windows: each view of the given buildings, darkened,
// with every pane it can light painted warm (each pane in a slightly different
// tone, so neighbouring panes read apart). Panes come from the view's lights
// overlay when it has one, otherwise from the night-window finder
// (core/assets/lights.ts).
// Usage: pnpm tsx scripts/night-windows-sheet.ts out.png <source> <building id> ...
//   source: "new" (files on disk, overlay when present), "finder" (files on
//   disk, finder only), "trace" (files on disk, scripts/lib/traceWindows.ts)
//   or a git ref (finder on that revision's sprites).
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import { findPanes, overlayPanes } from "../src/core/assets/lights";
import { traceWindows } from "./lib/traceWindows";

const [out, ref, ...ids] = process.argv.slice(2);
const read = (p: string): PNG | null => {
  if (ref === "new" || ref === "finder" || ref === "trace")
    return existsSync(p) ? PNG.sync.read(readFileSync(p)) : null;
  try {
    return PNG.sync.read(execSync(`git show ${ref}:${p}`, { stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    return null;
  }
};
const MAX_WIDTH = 1200;
const rows: PNG[][] = [];
for (const id of ids!) {
  const row: PNG[] = [];
  for (const v of [0, 1, 2, 3]) {
    const p = `assets/buildings/${id}/view-${v}.png`;
    const png = read(p);
    if (!png) continue;
    const mask = ref === "new" ? read(`assets/buildings/${id}/view-${v}.lights.png`) : null;
    const image = { width: png.width, height: png.height, data: png.data };
    const panes = mask
      ? overlayPanes({ width: mask.width, height: mask.height, data: mask.data })
      : ref === "trace"
        ? traceWindows(image, process.env.GLASS === "blue" ? { glass: "blue" } : {})
        : findPanes(image);
    for (let i = 0; i < png.data.length; i += 4) {
      png.data[i] = png.data[i]! * 0.35;
      png.data[i + 1] = png.data[i + 1]! * 0.38;
      png.data[i + 2] = png.data[i + 2]! * 0.55;
    }
    panes.forEach((pane, n) => {
      const c = n % 2 ? [251, 185, 84, 255] : [255, 214, 120, 255];
      for (const k of pane) png.data.set(c, k * 4);
    });
    row.push(png);
  }
  // Flow the views along rows up to a sheet width.
  for (const img of row) {
    const last = rows[rows.length - 1];
    const used = last ? last.reduce((s, i) => s + i.width + 4, 4) : Infinity;
    if (last && used + img.width + 4 <= MAX_WIDTH) last.push(img);
    else rows.push([img]);
  }
}
const W = Math.max(...rows.map((r) => r.reduce((s, i) => s + i.width + 4, 4)));
const H = rows.reduce((s, r) => s + Math.max(...r.map((i) => i.height)) + 4, 4);
const sheet = new PNG({ width: W, height: H });
for (let i = 0; i < sheet.data.length; i += 4) sheet.data.set([20, 22, 34, 255], i);
let y = 4;
for (const row of rows) {
  let x = 4;
  const h = Math.max(...row.map((i) => i.height));
  for (const img of row) {
    for (let r = 0; r < img.height; r++)
      for (let c = 0; c < img.width; c++) {
        const s = (r * img.width + c) * 4;
        if (img.data[s + 3]! < 128) continue;
        sheet.data.set(img.data.subarray(s, s + 3), ((y + h - img.height + r) * W + x + c) * 4);
      }
    x += img.width + 4;
  }
  y += h + 4;
}
writeFileSync(out!, PNG.sync.write(sheet));
console.log(`✓ ${out}: ${ids!.length} buildings`);
