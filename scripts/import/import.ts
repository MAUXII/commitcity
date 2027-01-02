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
  crop,
  fitDense,
  fitToFootprint,
  flipX,
  grade,
  floodKey,
  half,
  largestRegion,
  readPng,
  repaintBase,
  toPalette,
  topFace,
  trim,
  writePng,
} from "./image";
import {
  BRIDGE,
  PAK128_BRIDGES,
  PAK128_ROADS,
  ROADS,
  ROAD_GRADES,
  SQUARE_JUNCTIONS,
  cutBridgeImage,
  cutRoadImage,
  gradeRoad,
  isOverlay,
  roadCells,
  squareJunctions,
} from "./infrastructure";
import { PAK128 } from "./pak128";
import { CITY_CARS, PAK128_CARS, carView } from "./citycars";
import { lotCanvas, lotColour, lotGround, place } from "./lots";
import { clearSimutransKey, composeObject, parseDat } from "./simutrans";
import { hash53 } from "../../src/core/random";
import { writeSidewalkEnds } from "./road-ends";
import { writeForks } from "./road-forks";
import { writeLanes } from "./road-lanes";
import { FORK_ROADS, SIDEWALK_ROADS } from "../../src/core/assets/tiles";
import { type BuildingSpec, SOURCES, type Source, TILE_SOURCES } from "./sources";
import {
  type NatureSource,
  OPENGFX_TREES,
  PAK128_TREES,
  PAK128_FARMS,
  FARMS,
  cutFarm,
  PLANTS,
  composePlants,
  cutPlant,
} from "./nature";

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

/**
 * Near-black neutral pixels (every channel below 48, within 6 of each other)
 * become shades of `to`, from 55 % of it for black to 100 % at the threshold,
 * so a roof drawn almost black keeps its texture in a readable slate.
 */
function lift(img: Img, to: [number, number, number]): Img {
  const data = img.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! === 0) continue;
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    const hi = Math.max(r, g, b);
    if (hi >= 48 || hi - Math.min(r, g, b) > 6) continue;
    const t = 0.55 + 0.45 * (hi / 48);
    data.set([Math.round(to[0] * t), Math.round(to[1] * t), Math.round(to[2] * t)], i);
  }
  return { ...img, data };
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
      sheets.set(url, readPng(download(encodeURI(decodeURI(url)), spec.sha256 ?? source.sha256)));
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

// Simutrans pak128 at its native resolution: high-detail sprites in their own colours.
{
  const source = PAK128;
  console.log(`${source.title} (${source.license})`);
  const density = 2;
  const ids: string[] = [];
  const authors = new Set<string>();
  const built: {
    spec: (typeof source.buildings)[number];
    fitted: Img;
    views: Img[];
    levels: number[];
  }[] = [];
  /** Writes a building: `img` is view 0, or every view in order (0 to 3). */
  const writeDense = (
    id: string,
    family: string,
    footprint: number,
    levels: number[],
    img: Img | Img[],
    credited: string[],
  ) => {
    const out = join(ROOT, "buildings", id);
    mkdirSync(out, { recursive: true });
    const views = Array.isArray(img) ? img : [img];
    views.forEach((view, i) => {
      writeFileSync(join(out, `view-${i}.png`), writePng(view));
      writeFileSync(
        join(out, `view-${i}.abandoned.png`),
        writePng(grade(view, { saturation: 0.35, brightness: 0.78 })),
      );
    });
    const manifest = {
      id,
      family,
      footprint,
      levels,
      views: views.map((_, i) => i),
      symmetric: false,
      variants: ["default", "abandoned"],
      authors: credited,
      license: source.license,
      aiAssisted: false,
      source: source.page,
      density,
    };
    writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  };
  for (const spec of source.buildings) {
    const dir = spec.dat.slice(0, spec.dat.lastIndexOf("/") + 1);
    const dat = download(source.url + spec.dat, "").toString("latin1");
    const object = parseDat(dat, spec.name);
    const sheets = new Map<string, Img>();
    const load = (file: string) => {
      if (!sheets.has(file)) {
        const sha = spec.images[`${file}.png`] ?? "";
        sheets.set(
          file,
          clearSimutransKey(readPng(download(source.url + dir + file + ".png", sha))),
        );
      }
      return sheets.get(file)!;
    };
    const footprint = object.dims * 2;
    if (footprint > 4) throw new Error(`${spec.name}: ${object.dims} tiles is too large`);
    const fitOf = (o: typeof object) => {
      const composed = composeObject(o, load);
      return fitDense(spec.lift ? lift(composed, spec.lift) : composed, footprint, density);
    };
    // Simutrans layouts face south (+y, our side 1), east (+x, 0), north (−y, 3)
    // and west (−x, 2); a building with two layouts has views 0 and 1 only, and
    // the renderer shows the opposite view for north and west (resolveView). View k is the drawing whose front faces side k (ART_DIRECTION.md §8).
    // Only houses, terraces and shops need their front to the street: towers,
    // works and public buildings keep one view, which keeps the atlas small.
    const fronted = spec.family === "residential" || spec.family === "brick";
    const layouts = [object];
    for (let r = 1; r < 4 && fronted; r++) {
      try {
        layouts.push(parseDat(dat, spec.name, r));
      } catch {
        break;
      }
    }
    const drawn = layouts.map(fitOf);
    const views =
      drawn.length >= 4
        ? [drawn[1]!, drawn[0]!, drawn[3]!, drawn[2]!]
        : drawn.length >= 2
          ? [drawn[1]!, drawn[0]!]
          : [drawn[0]!];
    // The first layout decides the level and the larger lots, as before views.
    const fitted = drawn[0]!;
    const level = levelFor({ ...fitted, height: fitted.height / density }, footprint);
    // Houses and public buildings serve a level either side, so suburbs and small
    // towns (which ask for level 1) still find them.
    const levels =
      spec.family === "residential" || spec.family === "civic"
        ? level === 3
          ? [2, 3]
          : [1, 2]
        : [level];
    const id = `${spec.family}-${spec.model}-l${levels.join("")}`;
    writeDense(id, spec.family, footprint, levels, views, spec.authors);
    spec.authors.forEach((a) => authors.add(a));
    ids.push(id);
    if (footprint === 2) built.push({ spec, fitted, views, levels });
  }

  // Larger lots from the 2 × 2 buildings: one building on a 3 × 3 lot, or a 4 × 4
  // block of four (two towers on a plaza for offices). A fixed, hashed choice
  // keeps the set stable when buildings are added.
  const pick = <T extends { spec: { model: string } }>(list: T[], salt: string, n: number) =>
    [...list].sort((a, b) => hash53(salt + a.spec.model) - hash53(salt + b.spec.model)).slice(0, n);
  const families = [...new Set(built.map((b) => b.spec.family))];
  // Landmarks stay unique: never repeated on larger lots.
  const LANDMARKS = ["pktvtower1", "pkrussiancathedral", "pktriumph", "pkpagoda01", "pkrmaxmosque"];
  for (const family of families) {
    const members = built.filter(
      (b) => b.spec.family === family && !LANDMARKS.includes(b.spec.model),
    );
    // 3 × 3: the taller half of the family, each on its own lot.
    const tall = [...members].sort((a, b) => b.fitted.height - a.fitted.height);
    for (const b of pick(tall.slice(0, Math.ceil(tall.length / 2)), "lot3", 14)) {
      const ground = lotGround(3, lotColour(b.fitted), b.spec.model);
      const lots = b.views.map((view) => {
        const canvas = lotCanvas(3, view.height - 64);
        place(canvas, 3, ground, 3, 0, 0);
        place(canvas, 3, view, 2, 0.5, 0.5);
        return fitDense(canvas, 3, density);
      });
      const id = `${family}-${b.spec.model}x3-l${b.levels.join("")}`;
      writeDense(id, family, 3, b.levels, lots, b.spec.authors);
      ids.push(id);
    }
    // 4 × 4: four neighbours, or for offices two towers left and right of a plaza.
    // Offices pair two of the family's tallest towers; other families mix freely.
    const byHeight = [...members].sort((a, b) => b.fitted.height - a.fitted.height);
    const quads =
      family === "modern"
        ? pick(byHeight.slice(0, 16), "lot4", 16).flatMap((b, i, all) =>
            i % 2 === 0 ? [b, all[(i + 5) % all.length]!, b, b] : [],
          )
        : pick(members, "lot4", 40);
    // Public buildings stand alone: pak128 has 4 × 4 ones of its own.
    for (let q = 0; family !== "civic" && q + 3 < quads.length && q < 4 * 8; q += 4) {
      const four = quads.slice(q, q + 4);
      const above = Math.max(...four.map((b) => b.fitted.height)) - 32;
      const canvas = lotCanvas(4, above);
      place(canvas, 4, lotGround(4, lotColour(four[0]!.fitted), `${family}${q}`), 4, 0, 0);
      const slots: [number, number][] =
        family === "modern"
          ? [
              [2, 0],
              [0, 2],
            ]
          : [
              [0, 0],
              [2, 0],
              [0, 2],
              [2, 2],
            ];
      slots.forEach(([a, b], i) => place(canvas, 4, four[i]!.fitted, 2, a, b));
      const levels = [Math.max(...four.slice(0, slots.length).flatMap((b) => b.levels))];
      const used = four.slice(0, slots.length);
      const id = `${family}-pkblock${q / 4}${used.map((b) => b.spec.model.slice(2)).join("")}-l${levels[0]}`;
      writeDense(id, family, 4, levels, fitDense(canvas, 4, density), [
        ...new Set(used.flatMap((b) => b.spec.authors)),
      ]);
      ids.push(id);
    }
  }
  console.log(`  ${ids.length} buildings`);
  imported.push({
    source: source.title,
    page: source.page,
    authors: [...authors],
    license: source.license,
    ids,
  });
}

// Trees and bushes at high detail (nature.ts).
{
  const cache = new Map<string, Img>();
  const opengfx = (file: string) => {
    if (!cache.has(file)) cache.set(file, readPng(download(OPENGFX_TREES.url + file, "")));
    return cache.get(file)!;
  };
  const dats = new Map<string, string>();
  const pakTree = (name: string) => {
    if (!cache.has(name)) {
      cache.set(name, readPng(download(PAK128_TREES.url + name + ".png", "")));
      dats.set(name, download(PAK128_TREES.url + name + ".dat", "").toString("latin1"));
    }
    return { sheet: cache.get(name)!, dat: dats.get(name)! };
  };
  const used = { opengfx: new Set<string>(), pak: new Set<string>() };
  const pakAuthors = new Set<string>();
  for (const [kind, variants] of Object.entries(PLANTS)) {
    const out = join(ROOT, "vegetation", kind);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const sources = new Set<NatureSource>();
    const authors = new Set<string>();
    variants.forEach((group, i) => {
      const parts = group.map(([plant, dx, dy]) => {
        sources.add("pak" in plant ? PAK128_TREES : OPENGFX_TREES);
        if ("pak" in plant) used.pak.add(`vegetation/${kind}`);
        else used.opengfx.add(`vegetation/${kind}`);
        const cut = cutPlant(plant, opengfx, pakTree);
        cut.authors.forEach((a) => authors.add(a));
        if ("pak" in plant) cut.authors.forEach((a) => pakAuthors.add(a));
        return { ...cut, dx, dy };
      });
      writeFileSync(join(out, `variant-${i}.png`), writePng(composePlants(parts)));
    });
    // A folder has one licence, so each draws from one source only.
    const [source, ...others] = sources;
    if (!source || others.length) throw new Error(`vegetation/${kind}: needs exactly one source`);
    const manifest = {
      id: kind,
      kind: "vegetation",
      authors: [...authors].sort(),
      license: source.license,
      aiAssisted: false,
      source: source.page,
      density: 2,
    };
    writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    console.log(`  vegetation/${kind}`);
  }
  for (const [source, ids] of [
    [OPENGFX_TREES, used.opengfx],
    [PAK128_TREES, used.pak],
  ] as const)
    if (ids.size)
      imported.push({
        source: source.title,
        page: source.page,
        authors: source === PAK128_TREES ? [...pakAuthors].sort() : source.authors,
        license: source.license,
        ids: [...ids],
      });
}

// Farm buildings at pak128's own detail (nature.ts), on 2 × 2 tiles.
{
  const sheets = new Map<string, { img: Img; author: string }>();
  const sheetOf = (name: string) => {
    let sheet = sheets.get(name);
    if (!sheet) {
      const dat = download(`${PAK128_FARMS.url}${name}.dat`, "").toString("latin1");
      sheet = {
        img: readPng(download(`${PAK128_FARMS.url}${name}.png`, "")),
        author: /^copyright\s*=\s*(.+?)\s*$/im.exec(dat)?.[1] ?? "Simutrans pak128 team",
      };
      sheets.set(name, sheet);
    }
    return sheet;
  };
  const authors = new Set<string>();
  const ids: string[] = [];
  for (const [kind, variants] of Object.entries(FARMS)) {
    const out = join(ROOT, "vegetation", kind);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const kindAuthors = new Set<string>();
    variants.forEach(({ sheet, cells }, i) => {
      const { img, author } = sheetOf(sheet);
      kindAuthors.add(author);
      authors.add(author);
      writeFileSync(join(out, `variant-${i}.png`), writePng(cutFarm(img, cells)));
    });
    const manifest = {
      id: kind,
      kind: "vegetation",
      authors: [...kindAuthors].sort(),
      license: PAK128_FARMS.license,
      aiAssisted: false,
      source: PAK128_FARMS.page,
      density: 2,
      footprint: 2 * variants[0]!.cells.length,
    };
    writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    ids.push(`vegetation/${kind}`);
    console.log(`  vegetation/${kind}`);
  }
  imported.push({
    source: PAK128_FARMS.title,
    page: PAK128_FARMS.page,
    authors: [...authors].sort(),
    license: PAK128_FARMS.license,
    ids,
  });
}

// City cars (citycars.ts): the four views along the road axes of each car, then
// the four diagonal ones (06.3) after all of those, so the axis views keep
// their numbers: variant look × 4 + side, and 64 + look × 4 + n for octant 2n + 1.
{
  const out = join(ROOT, "vegetation", "car");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const authors = new Set<string>();
  CITY_CARS.forEach((name, look) => {
    const dat = download(`${PAK128_CARS.url}${name}.dat`, "").toString("latin1");
    const sheet = readPng(download(`${PAK128_CARS.url}${name}.png`, ""));
    authors.add(/^copyright\s*=\s*(.+?)\s*$/im.exec(dat)?.[1] ?? "Simutrans pak128 team");
    for (let octant = 0; octant < 8; octant++)
      writeFileSync(
        join(
          out,
          `variant-${(octant % 2) * CITY_CARS.length * 4 + look * 4 + Math.floor(octant / 2)}.png`,
        ),
        writePng(carView(sheet, dat, octant)),
      );
  });
  const manifest = {
    id: "car",
    kind: "vegetation",
    authors: [...authors].sort(),
    license: PAK128_CARS.license,
    aiAssisted: false,
    source: PAK128_CARS.page,
    density: 2,
  };
  writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log("  vegetation/car");
  imported.push({
    source: PAK128_CARS.title,
    page: PAK128_CARS.page,
    authors: [...authors].sort(),
    license: PAK128_CARS.license,
    // terrain.ts (pnpm art) parks these cars on the driveways.
    ids: ["vegetation/car", "vegetation/driveway"],
  });
}

// The stone arch bridge (infrastructure.ts): back and front images per view axis.
{
  const dat = download(`${PAK128_BRIDGES.url}${BRIDGE.sheet}.dat`, "").toString("latin1");
  const sheet = readPng(download(`${PAK128_BRIDGES.url}${BRIDGE.sheet}.png`, ""));
  const author = /^copyright\s*=\s*(.+?)\s*$/im.exec(dat)?.[1] ?? "Simutrans pak128 team";
  const out = join(ROOT, "structures", "bridge");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  BRIDGE.axes.forEach(({ back, front }, axis) => {
    writeFileSync(join(out, `back-${axis}.png`), writePng(cutBridgeImage(sheet, back)));
    writeFileSync(join(out, `front-${axis}.png`), writePng(cutBridgeImage(sheet, front)));
  });
  BRIDGE.ramps.forEach(({ back, front }, side) => {
    writeFileSync(join(out, `ramp-back-${side}.png`), writePng(cutBridgeImage(sheet, back)));
    writeFileSync(join(out, `ramp-front-${side}.png`), writePng(cutBridgeImage(sheet, front)));
  });
  const manifest = {
    id: "bridge",
    kind: "structure",
    authors: [author],
    license: PAK128_BRIDGES.license,
    aiAssisted: false,
    source: PAK128_BRIDGES.page,
    density: 2,
  };
  writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log("  structure/bridge");
  imported.push({
    source: PAK128_BRIDGES.title,
    page: PAK128_BRIDGES.page,
    authors: [author],
    license: PAK128_BRIDGES.license,
    ids: ["structure/bridge"],
  });
}

// Road sets (infrastructure.ts): one 64 × 32 tile per neighbour mask.
{
  const authors = new Set<string>();
  const ids: string[] = [];
  for (const [id, way] of Object.entries(ROADS)) {
    const dat = download(`${PAK128_ROADS.url}${way}.dat`, "").toString("latin1");
    const sheet = readPng(download(`${PAK128_ROADS.url}${way}.png`, ""));
    const author = /^copyright\s*=\s*(.+?)\s*$/im.exec(dat)?.[1] ?? "Simutrans pak128 team";
    authors.add(author);
    const cells = roadCells(dat);
    const out = join(ROOT, "roads", id);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const cut = Array.from({ length: 16 }, (_, mask) => {
      const cell = cells.get(mask);
      if (!cell) throw new Error(`${way}: no image for road mask ${mask}`);
      return cutRoadImage(sheet, cell);
    });
    const grade = ROAD_GRADES[id];
    const graded = grade ? gradeRoad(cut, grade) : cut;
    const images = SQUARE_JUNCTIONS.has(id) ? squareJunctions(graded) : graded;
    images.forEach((img, mask) => writeFileSync(join(out, `mask-${mask}.png`), writePng(img)));
    // Streets with sidewalks get tapered sidewalk ends, which leave ground showing.
    const ends = (SIDEWALK_ROADS as readonly string[]).includes(id);
    if (ends) writeSidewalkEnds(out);
    // Divided roads fork gradually round their median, on drawings of their own.
    const forks = (FORK_ROADS as readonly string[]).includes(id);
    if (forks) writeForks(out);
    const manifest = {
      id,
      kind: "road",
      authors: [author],
      license: PAK128_ROADS.license,
      aiAssisted: false,
      source: PAK128_ROADS.page,
      density: 2,
      ...(ends || forks || isOverlay(images) ? { overlay: true } : {}),
    };
    writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    ids.push(`roads/${id}`);
    console.log(`  roads/${id}`);
  }
  // Farm lanes: a narrow band of the dirt track.
  writeLanes(join(ROOT, "roads", "track"), join(ROOT, "roads", "lane"));
  ids.push("roads/lane");
  console.log("  roads/lane");
  imported.push({
    source: PAK128_ROADS.title,
    page: PAK128_ROADS.page,
    authors: [...authors].sort(),
    license: PAK128_ROADS.license,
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
