// A review sheet of night windows: each view of the given buildings, darkened,
// with the panes the night-window finder (core/assets/lights.ts) lights painted warm.
// Usage: pnpm tsx scripts/night-windows-sheet.ts out.png <git-ref|new> <building id> ...
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import { findPanes } from "../src/core/assets/lights";
const [out, ref, ...ids] = process.argv.slice(2);
const imgs: PNG[] = [];
for (const id of ids!)
  for (const v of [0, 1, 2, 3]) {
    const p = `assets/buildings/${id}/view-${v}.png`;
    const png = PNG.sync.read(ref === "new" ? readFileSync(p) : execSync(`git show ${ref}:${p}`));
    const panes = findPanes({ width: png.width, height: png.height, data: png.data });
    for (let i = 0; i < png.data.length; i += 4) {
      png.data[i] = png.data[i]! * 0.35;
      png.data[i + 1] = png.data[i + 1]! * 0.38;
      png.data[i + 2] = png.data[i + 2]! * 0.55;
    }
    for (const pane of panes) for (const k of pane) png.data.set([251, 185, 84, 255], k * 4);
    imgs.push(png);
  }
const W = imgs.reduce((s, i) => s + i.width + 4, 4);
const H = Math.max(...imgs.map((i) => i.height)) + 8;
const sheet = new PNG({ width: W, height: H });
sheet.data.fill(0);
for (let i = 3; i < sheet.data.length; i += 4) {
  sheet.data.set([20, 22, 34], i - 3);
  sheet.data[i] = 255;
}
let x = 4;
for (const img of imgs) {
  for (let y = 0; y < img.height; y++)
    for (let xx = 0; xx < img.width; xx++) {
      const s = (y * img.width + xx) * 4;
      if (!img.data[s + 3]) continue;
      const d = ((H - 4 - img.height + y) * W + x + xx) * 4;
      sheet.data.set(img.data.subarray(s, s + 4), d);
    }
  x += img.width + 4;
}
writeFileSync(out!, PNG.sync.write(sheet));
