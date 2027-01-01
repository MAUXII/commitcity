import { type BuildingManifest, FAMILIES, type Variant, type View } from "./manifest";

// Rules for artist-made assets (ART_DIRECTION.md §4, §6, §8, §12). Pure: the
// scripts read files and PNGs, then hand the data here, so every rule is unit
// tested. Messages say what is wrong and what to do, for contributors who never
// read this code.

/** Base tile size (ART_DIRECTION.md §3). */
const TILE_WIDTH = 32;
const TILE_HEIGHT = 16;
/** Building height is rounded up to a multiple of this (§4.2). */
const HEIGHT_UNIT = 4;
/** How far a building may draw below its footprint's lower edges (§4.1). */
const OVERHANG_UNIT = 2;

export const ASSET_LICENSE = "CC-BY-SA-4.0";

/**
 * Licences accepted for third-party art (SPDX ids). Imported assets keep their
 * own licence, name it in the manifest with a `source` link, and are listed in
 * `assets/THIRD_PARTY.md` (see `scripts/import/`).
 */
export const THIRD_PARTY_LICENSES: readonly string[] = [
  "CC0-1.0",
  "CC-BY-3.0",
  "CC-BY-4.0",
  "CC-BY-SA-3.0",
  "GPL-2.0-or-later",
  "GPL-2.0-only",
  "GPL-3.0-or-later",
  "Artistic-2.0",
  "MIT",
];

/** Optional on every manifest; required when the licence is not ASSET_LICENSE. */
const OPTIONAL_KEYS = ["source"] as const;
/** Optional on building and tile manifests: high-detail art (§4.4). */
export const DENSITY_KEYS = ["density"] as const;
/** Sprite pixels per world pixel a building may be drawn at (ART_DIRECTION.md §4.4). */
export const DENSITIES: readonly number[] = [1, 2];

const VARIANTS: readonly Variant[] = ["default", "abandoned"];
const LEVELS = [1, 2, 3];
const MANIFEST_KEYS = [
  "id",
  "family",
  "footprint",
  "levels",
  "views",
  "symmetric",
  "variants",
  "authors",
  "license",
  "aiAssisted",
] as const;
const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** An RGBA image, 4 bytes per pixel, row-major. */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/** Reads a `.hex` palette (one `rrggbb` per line) into a set of 0xRRGGBB values. */
export function parsePalette(text: string): Set<number> {
  const colors = new Set<number>();
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    if (!/^#?[0-9a-fA-F]{6}$/.test(line)) throw new Error(`palette line ${i + 1}: "${line}"`);
    colors.add(parseInt(line.replace("#", ""), 16));
  }
  return colors;
}

/** `view-0.png` for the default variant, `view-0.abandoned.png` for the others. */
export function spriteFileName(view: View, variant: Variant): string {
  return variant === "default" ? `view-${view}.png` : `view-${view}.${variant}.png`;
}

/** Every PNG a manifest promises. A symmetric building draws only view 0 (§8). */
export function spriteFiles(
  manifest: BuildingManifest,
): { file: string; view: View; variant: Variant }[] {
  const views: View[] = manifest.symmetric ? [0] : manifest.views;
  return views.flatMap((view) =>
    manifest.variants.map((variant) => ({ file: spriteFileName(view, variant), view, variant })),
  );
}

/**
 * Checks a parsed `manifest.json` against the schema (ARCHITECTURE.md §4.2) and
 * returns it typed, or null with the problems found. `folder` is the building's
 * folder name, which must equal its id.
 */
export function parseManifest(
  value: unknown,
  folder: string,
): { manifest: BuildingManifest | null; problems: string[] } {
  const fields = checkCommonFields(value, MANIFEST_KEYS, folder, DENSITY_KEYS);
  if (!fields.record) return { manifest: null, problems: fields.problems };
  const { record: m, problems } = fields;
  const has = (key: string) => key in m;

  if (has("family") && !FAMILIES.includes(m.family as never))
    problems.push(`"family" must be one of ${FAMILIES.join(", ")}`);
  if (has("footprint") && ![1, 2, 3, 4].includes(m.footprint as number))
    problems.push(`"footprint" must be 1, 2, 3 or 4 (tiles per side)`);
  if (has("levels") && !isSet(m.levels, (v) => LEVELS.includes(v as number)))
    problems.push(`"levels" must be a non-empty list of distinct levels from 1 to 3`);
  if (has("views")) {
    if (!isSet(m.views, (v) => [0, 1, 2, 3].includes(v as number)))
      problems.push(`"views" must be a non-empty list of distinct views from 0 to 3`);
    else if (!(m.views as number[]).includes(0)) problems.push(`"views" must include view 0`);
  }
  if (has("density") && !DENSITIES.includes(m.density as number))
    problems.push(`"density" must be ${DENSITIES.join(" or ")} (sprite pixels per world pixel)`);
  if (has("symmetric") && typeof m.symmetric !== "boolean")
    problems.push(`"symmetric" must be true or false`);
  if (has("variants")) {
    if (!isSet(m.variants, (v) => VARIANTS.includes(v as Variant)))
      problems.push(`"variants" must be a non-empty list from: ${VARIANTS.join(", ")}`);
    else if (!(m.variants as string[]).includes("default"))
      problems.push(`"variants" must include "default"`);
  }
  if (problems.length > 0) return { manifest: null, problems };
  const manifest = m as unknown as BuildingManifest;
  return {
    manifest: {
      ...manifest,
      levels: [...manifest.levels].sort((a, b) => a - b),
      views: [...manifest.views].sort((a, b) => a - b),
    },
    problems,
  };
}

/**
 * Checks what every manifest shares: a JSON object with exactly `keys`, an `id`
 * equal to its folder, and authors, license and AI disclosure (§12, §14.4).
 */
export function checkCommonFields(
  value: unknown,
  keys: readonly string[],
  folder: string,
  optional: readonly string[] = [],
): { record: Record<string, unknown> | null; problems: string[] } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { record: null, problems: ["manifest.json must contain a JSON object"] };
  }
  const m = value as Record<string, unknown>;
  const problems: string[] = [];
  for (const key of keys) {
    if (!(key in m)) problems.push(`missing field "${key}"`);
  }
  const allowed = [...keys, ...OPTIONAL_KEYS, ...optional];
  for (const key of Object.keys(m)) {
    if (!allowed.includes(key))
      problems.push(`unknown field "${key}" (allowed: ${allowed.join(", ")})`);
  }
  const has = (key: string) => key in m;
  if (has("id")) {
    if (typeof m.id !== "string" || !ID_PATTERN.test(m.id))
      problems.push(`"id" must be lowercase words joined by dashes, like "brick-office-small"`);
    else if (m.id !== folder) problems.push(`"id" is "${m.id}" but the folder is "${folder}"`);
    else if (m.id.startsWith("placeholder-"))
      problems.push(`"id" must not start with "placeholder-" (reserved for code-drawn boxes)`);
  }
  if (
    has("authors") &&
    !(
      Array.isArray(m.authors) &&
      m.authors.length > 0 &&
      m.authors.every((a) => typeof a === "string" && a.trim() !== "")
    )
  )
    problems.push(`"authors" must be a non-empty list of names`);
  if (has("license")) {
    if (m.license !== ASSET_LICENSE && !THIRD_PARTY_LICENSES.includes(m.license as string))
      problems.push(
        `"license" must be "${ASSET_LICENSE}" or a third-party licence: ${THIRD_PARTY_LICENSES.join(", ")}`,
      );
    else if (m.license !== ASSET_LICENSE && !isUrl(m.source))
      problems.push(`third-party art needs "source": the https URL it was taken from`);
  }
  if (has("source") && !isUrl(m.source)) problems.push(`"source" must be an https URL`);
  if (has("aiAssisted") && typeof m.aiAssisted !== "boolean")
    problems.push(`"aiAssisted" must be true or false (ART_DIRECTION.md §14.4)`);
  return { record: m, problems };
}

/** `view-0.lights.png`: the optional night-lights overlay of a view (ART_DIRECTION.md §11). */
export function lightsFileName(view: View): string {
  return `view-${view}.lights.png`;
}

/** The lights overlays a folder may contain: one per drawn view. */
export function lightsFiles(manifest: BuildingManifest): { file: string; view: View }[] {
  const views: View[] = manifest.symmetric ? [0] : manifest.views;
  return views.map((view) => ({ file: lightsFileName(view), view }));
}

/** The PNG files a folder must and must not contain, given its manifest. */
export function checkFolderFiles(manifest: BuildingManifest, files: readonly string[]): string[] {
  const optional = new Set(lightsFiles(manifest).map((l) => l.file));
  return checkFiles(
    spriteFiles(manifest).map((s) => s.file),
    files.filter((f) => !optional.has(f)),
  );
}

/**
 * Checks a lights overlay against its view's sprite: the same canvas, hard
 * alpha, and light only on the building itself (no lit pixel over a
 * see-through one). Its colours are data, not art: one colour per window,
 * whose pixels light together (see `overlayPanes`).
 */
export function checkLights(lights: RgbaImage, sprite: RgbaImage): string[] {
  if (lights.width !== sprite.width || lights.height !== sprite.height)
    return [
      `canvas is ${lights.width} × ${lights.height} px; it must match its sprite, ${sprite.width} × ${sprite.height}`,
    ];
  const problems: string[] = [];
  let soft = 0;
  let outside = 0;
  let first: [number, number] | null = null;
  let firstOutside: [number, number] | null = null;
  for (let i = 0; i < lights.width * lights.height; i++) {
    const a = lights.data[i * 4 + 3]!;
    if (a !== 0 && a !== 255) {
      soft++;
      first ??= [i % lights.width, Math.floor(i / lights.width)];
    } else if (a === 255 && sprite.data[i * 4 + 3] !== 255) {
      outside++;
      firstOutside ??= [i % lights.width, Math.floor(i / lights.width)];
    }
  }
  if (first)
    problems.push(
      `pixel (${first[0]}, ${first[1]}) and ${soft - 1} more are semi-transparent; use alpha 0 or 255`,
    );
  if (firstOutside)
    problems.push(
      `pixel (${firstOutside[0]}, ${firstOutside[1]}) and ${outside - 1} more light a see-through pixel of the sprite`,
    );
  return problems;
}

/** Every expected file must exist; any other file except `manifest.json` is an error. */
export function checkFiles(expected: readonly string[], files: readonly string[]): string[] {
  const problems: string[] = [];
  for (const file of expected) {
    if (!files.includes(file)) problems.push(`${file} is missing (the manifest declares it)`);
  }
  for (const file of files) {
    if (file === "manifest.json") continue;
    if (!expected.includes(file))
      problems.push(
        `${file} is not declared by the manifest (expected files: ${expected.join(", ")})`,
      );
  }
  return problems;
}

/**
 * Checks one building sprite: canvas size (§4.2), no drawing below the footprint
 * (§4.1), hard alpha (§4.3) and palette colors (§6). Returns problems, each with
 * the first offending pixel and how many pixels share the problem. `flat` allows
 * a sprite no taller than its footprint, for low plants and props. A sprite of
 * `density` 2 is drawn at twice the detail: every size doubles, and its colours
 * are free (§4.4), so only density-1 sprites are held to the palette.
 */
export function checkSprite(
  image: RgbaImage,
  footprint: number,
  palette: ReadonlySet<number>,
  { flat = false, density = 1 }: { flat?: boolean; density?: number } = {},
): string[] {
  const { width, height, data } = image;
  const HEIGHT_STEP = HEIGHT_UNIT * density;
  const OVERHANG = OVERHANG_UNIT * density;
  const expectedWidth = footprint * TILE_WIDTH * density;
  const diamond = footprint * TILE_HEIGHT * density;
  const tooShort = flat ? height < diamond : height <= diamond;
  if (width !== expectedWidth || tooShort || (height - diamond) % HEIGHT_STEP !== 0) {
    const valid = `${expectedWidth} × (${diamond} + a multiple of ${HEIGHT_STEP})`;
    return [
      `canvas is ${width} × ${height} px; a footprint-${footprint} building must be ${valid}`,
    ];
  }

  let firstOpaqueRow = height;
  const issues = {
    alpha: new Issue("semi-transparent pixel", "use fully opaque or fully transparent pixels"),
    color: new Issue("color not in the palette", "use only assets/palette/commitcity.hex"),
    outside: new Issue(
      "pixel below the footprint",
      `buildings may only extend upward, or ${OVERHANG} px past the lower edges`,
    ),
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const alpha = data[i + 3]!;
      if (alpha === 0) continue;
      if (alpha !== 255) {
        issues.alpha.add(x, y, `alpha ${alpha}`);
        continue;
      }
      firstOpaqueRow = Math.min(firstOpaqueRow, y);
      const rgb = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
      if (density === 1 && !palette.has(rgb))
        issues.color.add(x, y, `#${rgb.toString(16).padStart(6, "0")}`);
      if (y > height - 1 - diamondTop(x, width) + OVERHANG) issues.outside.add(x, y);
    }
  }

  const problems = Object.values(issues).flatMap((issue) => issue.report());
  if (firstOpaqueRow === height) problems.unshift("the sprite is empty");
  else if (firstOpaqueRow >= HEIGHT_STEP && height > diamond)
    problems.push(
      `${firstOpaqueRow} empty rows at the top; crop the canvas so at most ${HEIGHT_STEP - 1} remain`,
    );
  return problems;
}

/**
 * Checks a ground or road tile: exactly one 32 × 16 diamond (64 × 32 at density
 * 2), fully covered so neighbors meet without gaps, nothing outside it, hard
 * alpha, and palette colors at density 1 (§4.4).
 */
export function checkFlatTile(
  image: RgbaImage,
  palette: ReadonlySet<number>,
  density = 1,
  { overlay = false }: { overlay?: boolean } = {},
): string[] {
  const { width, height, data } = image;
  const [tileWidth, tileHeight] = [TILE_WIDTH * density, TILE_HEIGHT * density];
  if (width !== tileWidth || height !== tileHeight)
    return [`canvas is ${width} × ${height} px; tiles must be ${tileWidth} × ${tileHeight}`];
  const issues = {
    gap: new Issue("transparent pixel inside the diamond", "fill the whole tile"),
    outside: new Issue("pixel outside the diamond", "tiles may not draw outside it"),
    alpha: new Issue("semi-transparent pixel", "use fully opaque or fully transparent pixels"),
    color: new Issue("color not in the palette", "use only assets/palette/commitcity.hex"),
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const top = diamondTop(x, width);
      const inside = y >= top && y < height - top;
      const i = (y * width + x) * 4;
      const alpha = data[i + 3]!;
      if (alpha === 0) {
        // An overlay (a country road) is drawn over the ground, which shows through.
        if (inside && !overlay) issues.gap.add(x, y);
        continue;
      }
      if (!inside) issues.outside.add(x, y);
      if (alpha !== 255) {
        issues.alpha.add(x, y, `alpha ${alpha}`);
        continue;
      }
      const rgb = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
      if (density === 1 && !palette.has(rgb))
        issues.color.add(x, y, `#${rgb.toString(16).padStart(6, "0")}`);
    }
  }
  return Object.values(issues).flatMap((issue) => issue.report());
}

/**
 * Checks an interface image (panel, button, cursor; ART_DIRECTION.md §16): any
 * size, but hard alpha and palette colors like every other asset.
 */
export function checkUiImage(image: RgbaImage, palette: ReadonlySet<number>): string[] {
  const { width, height, data } = image;
  const issues = {
    alpha: new Issue("semi-transparent pixel", "use fully opaque or fully transparent pixels"),
    color: new Issue("color not in the palette", "use only assets/palette/commitcity.hex"),
  };
  let empty = true;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const alpha = data[i + 3]!;
      if (alpha === 0) continue;
      empty = false;
      if (alpha !== 255) {
        issues.alpha.add(x, y, `alpha ${alpha}`);
        continue;
      }
      const rgb = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
      if (!palette.has(rgb)) issues.color.add(x, y, `#${rgb.toString(16).padStart(6, "0")}`);
    }
  }
  const problems = Object.values(issues).flatMap((issue) => issue.report());
  return empty ? ["the image is empty", ...problems] : problems;
}

/** First row of a 2:1 diamond of `width` in column `x` (ART_DIRECTION.md §2). */
export function diamondTop(x: number, width: number): number {
  const half = width / 2;
  return Math.ceil((x < half ? half - 1 - x : x - half) / 2);
}

function isUrl(value: unknown): boolean {
  return typeof value === "string" && /^https:\/\/\S+$/.test(value);
}

function isSet(value: unknown, valid: (v: unknown) => boolean): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(valid) &&
    new Set(value).size === value.length
  );
}

/** Collects pixels that break one rule, so the report stays one line per rule. */
class Issue {
  private count = 0;
  private first = "";

  constructor(
    private readonly what: string,
    private readonly fix: string,
  ) {}

  add(x: number, y: number, detail?: string) {
    if (this.count++ === 0) this.first = `(${x}, ${y})${detail ? ` ${detail}` : ""}`;
  }

  report(): string[] {
    if (this.count === 0) return [];
    const more = this.count > 1 ? ` and ${this.count - 1} more` : "";
    return [`${this.what} at ${this.first}${more}; ${this.fix}`];
  }
}
