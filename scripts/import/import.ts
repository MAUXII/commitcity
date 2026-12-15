// Downloads third-party sprite sheets, cuts and normalises every sprite listed in
// sources.ts, and writes building and tile folders under assets/ with manifests
// that keep each source's own licence. Re-running it gives the same files.
// Usage: pnpm import-assets
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Img,
  Palette,
  bbox,
  clearKey,
  fillDiamond,
  crop,
  fitToFootprint,
  flipX,
  floodKey,
  half,
  padBottom,
  largestRegion,
  readPng,
  repaintBase,
  toPalette,
  topFace,
  trim,
  writePng,
} from "./image";
import { type BuildingSpec, ENV_SOURCES, SOURCES, type Source, TILE_SOURCES } from "./sources";

const ROOT = "assets";
const CACHE = join(".cache", "import");
/** Every imported building folder starts its model name with this, so re-runs can clean up. */
const MARKER = join(ROOT, "THIRD_PARTY.md");

const palette = new Palette(
  readFileSync(join(ROOT, "palette", "commitcity.hex"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => parseInt(l.trim().replace("#", ""), 16)),
);

function download(url: string, sha256: string): Buffer {
  mkdirSync(CACHE, { recursive: true });
  const file = join(CACHE, sha256 || createHash("sha256").update(url).digest("hex"));
  if (!existsSync(file)) {
    console.log(`  downloading ${url}`);
    execFileSync("curl", ["-sSfL", "--max-time", "120", "-o", file, url]);
  }
  const data = readFileSync(file);
  const hash = createHash("sha256").update(data).digest("hex");
  if (sha256 && hash !== sha256) throw new Error(`${url}: sha256 is ${hash}, expected ${sha256}`);
  return data;
}

function levelFor(sprite: Img, footprint: number): 1 | 2 | 3 {
  const above = sprite.height - footprint * 16;
  return above >= 36 + footprint * 6 ? 3 : above >= 16 + footprint * 4 ? 2 : 1;
}

/** Faded, desaturated copy for archived repositories (ART_DIRECTION §9.2). */
const abandoned = (img: Img) => toPalette(img, palette, { saturation: 0.35, brightness: 0.78 });

function cutBuilding(source: Source, sheet: Img, spec: BuildingSpec) {
  const rect = spec.rect ?? source.cell;
  if (!rect) throw new Error(`${spec.model}: no rect and no cell`);
  const [x0, y0, x1, y1] = rect;
  let raw = crop(sheet, x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
  if (source.background !== "alpha") {
    for (const key of source.background.clear ?? []) raw = clearKey(raw, key);
    if (source.background.flood) raw = floodKey(raw, source.background.flood);
  }
  // A sheet of many sprites may leave bits of neighbours in the rect; a file per
  // building does not, and its trees and fences are separate regions worth keeping.
  if (!spec.file) raw = largestRegion(raw);
  if (source.scale === 2) raw = half(raw);
  const sprite = trim(raw);
  const footprint =
    spec.footprint ??
    (Math.min(4, Math.max(1, Math.round((sprite.width - 2) / 32))) as 1 | 2 | 3 | 4);
  const level = spec.level ?? levelFor(sprite, footprint);
  let fitted = fitToFootprint(toPalette(sprite, palette), footprint);
  if (spec.sidewalk)
    fitted = repaintBase(fitted, [0xffffff, 0xc7dcd0], [0x9babb2, 0x7f708a], 3 + footprint * 3);
  return { footprint, level, fitted };
}

const imported: {
  source: string;
  page: string;
  authors: string[];
  license: string;
  ids: string[];
}[] = [];

// Remove folders a previous run wrote, so renamed or dropped sprites disappear.
const previous = existsSync(MARKER)
  ? [...readFileSync(MARKER, "utf8").matchAll(/`([a-z0-9-]+)`/g)].map((m) => m[1]!)
  : [];
for (const id of previous) {
  const dir = join(ROOT, "buildings", id);
  if (existsSync(join(dir, "manifest.json"))) rmSync(dir, { recursive: true, force: true });
}

for (const source of SOURCES) {
  console.log(`${source.title} (${source.license})`);
  const sheets = new Map<string, Img>();
  const sheetFor = (spec: BuildingSpec) => {
    const url = spec.file ? source.url + spec.file : source.url;
    if (!sheets.has(url))
      sheets.set(url, readPng(download(encodeURI(url), spec.sha256 ?? source.sha256)));
    return sheets.get(url)!;
  };
  const ids: string[] = [];
  const authors = new Set<string>();
  for (const spec of source.buildings) {
    const { footprint, level, fitted } = cutBuilding(source, sheetFor(spec), spec);
    if (!bbox(fitted)) throw new Error(`${spec.model}: nothing left after cutting`);
    const id = `${spec.family}-${spec.model}-l${level}`;
    const dir = join(ROOT, "buildings", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "view-0.png"), writePng(fitted));
    writeFileSync(join(dir, "view-0.abandoned.png"), writePng(abandoned(fitted)));
    const manifest = {
      id,
      family: spec.family,
      footprint,
      levels: [level],
      views: [0],
      symmetric: spec.symmetric ?? false,
      variants: ["default", "abandoned"],
      authors: spec.authors ?? source.authors,
      license: source.license,
      aiAssisted: false,
      source: source.page,
    };
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    for (const a of manifest.authors) authors.add(a);
    ids.push(id);
    console.log(`  ${id}  ${fitted.width}×${fitted.height}`);
  }
  imported.push({
    source: source.title,
    page: source.page,
    authors: [...authors],
    license: source.license,
    ids,
  });
}

for (const env of ENV_SOURCES) {
  console.log(`${env.title} (${env.license})`);
  const load = (file: string) => {
    let img = readPng(download(env.url + file, ""));
    for (const key of env.clear) img = clearKey(img, key);
    return img;
  };
  const ids: string[] = [];
  const credit = {
    authors: env.authors,
    license: env.license,
    aiAssisted: false,
    source: env.page,
  };
  for (const [kind, files] of Object.entries(env.ground)) {
    // The first tile of each strip is the flat one: 64 × 32 at (1, 1).
    const faces = files.map((file) =>
      toPalette(fillDiamond(half(crop(load(file), 1, 1, 64, 32))), palette, {
        brightness: env.brightness?.[kind] ?? env.groundBrightness,
        saturation: env.saturation?.[kind],
      }),
    );
    const variants =
      faces.length === 1
        ? [faces[0]!, flipX(faces[0]!), shift(faces[0]!), flipX(shift(faces[0]!))]
        : faces;
    const out = join(ROOT, "ground", kind);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    variants.forEach((v, i) => writeFileSync(join(out, `variant-${i}.png`), writePng(v)));
    const manifest = { id: kind, kind: "ground", ...credit };
    writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    ids.push(`ground/${kind}`);
    console.log(`  ground/${kind}`);
  }
  for (const [kind, cells] of Object.entries(env.vegetation)) {
    const out = join(ROOT, "vegetation", kind);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    cells.forEach(([file, stage], i) => {
      const sprite = trim(crop(load(file), stage * 50, 0, 45, 80));
      // Stand the trunk near the middle of the tile, not on its lowest corner.
      const fitted = fitToFootprint(toPalette(padBottom(sprite, 5), palette), 1, { flat: true });
      writeFileSync(join(out, `variant-${i}.png`), writePng(fitted));
    });
    const manifest = { id: kind, kind: "vegetation", ...credit };
    writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    ids.push(`vegetation/${kind}`);
    console.log(`  vegetation/${kind}`);
  }
  imported.push({
    source: env.title,
    page: env.page,
    authors: env.authors,
    license: env.license,
    ids,
  });
}

for (const tiles of TILE_SOURCES) {
  console.log(`${tiles.title} (${tiles.license})`);
  download(tiles.url, tiles.sha256);
  const dir = join(CACHE, `${tiles.sha256}.d`);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    execFileSync("unzip", ["-q", "-o", join(CACHE, tiles.sha256), "-d", dir]);
  }
  const ids: string[] = [];
  for (const [kind, file] of Object.entries(tiles.ground)) {
    const block = readPng(readFileSync(join(dir, file)));
    const top = bbox(block)?.y0 ?? 0;
    const face = toPalette(topFace(block, top), palette);
    // Four variants: the face, its mirror, and both shifted by half a texture repeat.
    const variants = [face, flipX(face), shift(face), flipX(shift(face))];
    const out = join(ROOT, "ground", kind);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    variants.forEach((v, i) => writeFileSync(join(out, `variant-${i}.png`), writePng(v)));
    const manifest = {
      id: kind,
      kind: "ground",
      authors: tiles.authors,
      license: tiles.license,
      aiAssisted: false,
      source: tiles.page,
    };
    writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    ids.push(`ground/${kind}`);
    console.log(`  ground/${kind}`);
  }
  imported.push({
    source: tiles.title,
    page: tiles.page,
    authors: tiles.authors,
    license: tiles.license,
    ids,
  });
}

/** Moves the diamond's texture 8 px sideways along its 2:1 axis, wrapping. */
function shift(face: Img): Img {
  const out = { ...face, data: face.data.slice() };
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 32; x++) {
      if (face.data[(y * 32 + x) * 4 + 3] === 0) continue;
      let sx = (x + 8) % 32;
      let sy = (y + 4) % 16;
      for (let k = 0; k < 4 && face.data[(sy * 32 + sx) * 4 + 3] === 0; k++) {
        sx = (sx + 8) % 32;
        sy = (sy + 4) % 16;
      }
      out.data.set(
        face.data.subarray((sy * 32 + sx) * 4, (sy * 32 + sx) * 4 + 4),
        (y * 32 + x) * 4,
      );
      out.data[(y * 32 + x) * 4 + 3] = 255;
    }
  return out;
}

const notice = [
  "# Third-party art",
  "",
  "These assets were imported by `pnpm import-assets` (`scripts/import/`). Each keeps",
  "its own licence, stated in its `manifest.json`; the CC BY-SA 4.0 licence in",
  "`ASSETS_LICENSE` does not apply to them. Sprites were cut from the sheets, mapped",
  "to the CommitCity palette and placed on the CommitCity grid; an abandoned copy was",
  "made by fading their colours.",
  "",
  ...imported.flatMap((s) => [
    `## ${s.source}`,
    "",
    `- Source: ${s.page}`,
    `- Authors: ${s.authors.join(", ")}`,
    `- Licence: ${s.license}${licenceUrl(s.license)}`,
    `- Assets: ${s.ids.map((id) => `\`${id}\``).join(", ")}`,
    "",
  ]),
].join("\n");
writeFileSync(MARKER, notice);
console.log(`✓ Wrote ${MARKER}`);

function licenceUrl(license: string): string {
  const urls: Record<string, string> = {
    "CC0-1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
    "CC-BY-4.0": "https://creativecommons.org/licenses/by/4.0/",
    "CC-BY-3.0": "https://creativecommons.org/licenses/by/3.0/",
    "Artistic-2.0": "https://opensource.org/license/artistic-2-0",
    "GPL-2.0-only": "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html",
  };
  return urls[license] ? ` (${urls[license]})` : "";
}
