// Validates the assets, then packs every sprite into one atlas for the app:
// public/generated/assets/{atlas.png,catalog.json} (ARCHITECTURE.md §9). Interface
// images are copied as they are to public/generated/ui, for CSS to use.
// Usage: pnpm pack-assets [assets-dir]
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { type AtlasFrame, type PackedAssets, frameKey, packPages } from "../src/core/assets";
import { readAssets } from "./lib/readAssets";

const root = process.argv[2] ?? "assets";
const out = join("public", "generated", "assets");
const { buildings, tiles, ui, problems } = readAssets(root);

if (problems.length > 0) {
  console.error(`✗ Not packing: ${problems.length} asset problem(s). Run pnpm validate-assets.`);
  process.exit(1);
}

const sprites = [
  ...buildings.flatMap(({ manifest, sprites }) =>
    sprites.map((s) => ({
      key: frameKey(manifest.id, s.view, s.variant),
      image: s.image,
      density: manifest.density ?? 1,
    })),
  ),
  ...tiles.flatMap(({ manifest, sprites }) =>
    sprites.map((s) => ({ key: s.textureKey, image: s.image, density: manifest.density ?? 1 })),
  ),
];
// High-detail sprites get pages of their own, so the renderer can sample them
// differently when zoomed out (src/renderer/city/assets.ts).
const positions: { x: number; y: number; page: number }[] = new Array(sprites.length);
const pages: { width: number; height: number }[] = [];
for (const density of [...new Set(sprites.map((s) => s.density))].sort()) {
  const group = sprites.flatMap((s, i) => (s.density === density ? [i] : []));
  const packed = packPages(group.map((i) => sprites[i]!.image));
  group.forEach((i, j) => {
    const p = packed.positions[j]!;
    positions[i] = { ...p, page: p.page + pages.length };
  });
  pages.push(...packed.pages);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const frames: Record<string, AtlasFrame> = {};
const catalog: PackedAssets = {
  images: pages.map((_, i) => `atlas-${i}.png`),
  buildings: buildings.map((b) => b.manifest),
  tiles: tiles.map((t) => t.manifest),
  frames,
};

const atlases = pages.map(({ width, height }) => {
  const atlas = new PNG({ width, height });
  atlas.data.fill(0);
  return atlas;
});
sprites.forEach(({ key, image, density }, i) => {
  const { x, y, page } = positions[i]!;
  const atlas = atlases[page]!;
  frames[key] = {
    x,
    y,
    width: image.width,
    height: image.height,
    ...(page ? { page } : {}),
    ...(density !== 1 ? { density } : {}),
  };
  for (let row = 0; row < image.height; row++) {
    const from = row * image.width * 4;
    atlas.data.set(
      image.data.subarray(from, from + image.width * 4),
      ((y + row) * atlas.width + x) * 4,
    );
  }
});
atlases.forEach((atlas, i) => writeFileSync(join(out, `atlas-${i}.png`), PNG.sync.write(atlas)));
writeFileSync(join(out, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
const uiOut = join("public", "generated", "ui");
rmSync(uiOut, { recursive: true, force: true });
mkdirSync(uiOut, { recursive: true });
for (const { file, path } of ui) copyFileSync(path, join(uiOut, file));

console.log(
  `✓ Packed ${sprites.length} sprites on ${pages.length} page(s) from ${buildings.length} buildings and ${tiles.length} tile sets into ${out}, and ${ui.length} interface images into ${uiOut}`,
);
