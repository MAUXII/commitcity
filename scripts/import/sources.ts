// Third-party art imported by `pnpm import-assets`. Every source keeps its own
// licence; `import.ts` writes it into each manifest and into assets/THIRD_PARTY.md.
import type { Family } from "../../src/core/assets";

export type RGB = [number, number, number];
export type Rect = [x0: number, y0: number, x1: number, y1: number];

export interface BuildingSpec {
  /** Second word of the manifest id; the model name the generator uses for variety. */
  model: string;
  family: Family;
  /** Area of the sheet to cut. Defaults to the source's `cell`. */
  rect?: Rect;
  /** File under the source's `url` when each building has its own sheet. */
  file?: string;
  sha256?: string;
  /** Credited artists of this sprite when they differ from the source's. */
  authors?: string[];
  /** Tiles per side. Defaults to the source width ÷ 32, rounded. */
  footprint?: 1 | 2 | 3 | 4;
  /** Defaults to a level from the height above the footprint. */
  level?: 1 | 2 | 3;
  /** Repaint the white base slab as sidewalk (sheets that draw buildings on trays). */
  sidewalk?: boolean;
  /** Plain boxes look the same from every side and may serve all four views. */
  symmetric?: boolean;
}

export interface Source {
  id: string;
  title: string;
  page: string;
  /** Direct download of the sheet, or the folder that holds each building's `file`. */
  url: string;
  sha256: string;
  authors: string[];
  license: string;
  /**
   * How the sheet's background is removed: `flood` clears a colour where it touches
   * the border, `clear` clears colours everywhere (transparency keys).
   */
  background: { flood?: RGB; clear?: RGB[] } | "alpha";
  /** Shrink factor for sheets drawn at a larger scale (2 = 128 px tiles → 64 px). */
  scale?: 1 | 2;
  /** Default `rect` for sheets that hold one building per file. */
  cell?: Rect;
  buildings: BuildingSpec[];
}

// The 1 × 32 px pixel-city, luke1985 and OpenGFX buildings were retired in favour of
// the detailed pak128 set (pak128.ts): their style and scale did not match it.
export const SOURCES: Source[] = [];

/** Ground tiles cut from the top faces of isometric block tiles. */
export interface TileSource {
  title: string;
  page: string;
  url: string;
  sha256: string;
  authors: string[];
  license: string;
  /** Ground kind folder → file inside the zip. */
  ground: Record<string, string>;
}

export const TILE_SOURCES: TileSource[] = [
  {
    title: "Pixel Art Isometric Terrain Tiles",
    page: "https://opengameart.org/content/pixel-art-isometric-terrain-tiles",
    url: "https://opengameart.org/sites/default/files/pixel_art_isometric_terrain_-_thegameassetsmine.com-.zip",
    sha256: "6eb20ec28b588b4f9e09a25f9e08580e6e0e71af27c9d9fcf337a0bb5a3739cd",
    authors: ["acasas"],
    license: "CC0-1.0",
    ground: {
      dirt: "Pixel Art Isometric terrain - thegameassetsmine.com-/PNG/earth tile.png",
    },
  },
];

/** Ground tiles and one-tile vegetation cut from strips of 64 × 32 tiles. */
export interface EnvSource {
  title: string;
  page: string;
  /** Folder that holds the files. */
  url: string;
  authors: string[];
  license: string;
  /** Colours that are background in every file. */
  clear: RGB[];
  /**
   * Ground kind → one file (four variants made by mirroring and shifting it) or
   * four files (one variant each). Each file's first tile is the flat one; it is
   * halved to our 32 × 16 tile.
   */
  ground: Record<string, string[]>;
  /** Brightness factor for ground before palette mapping (our sprites are lighter). */
  groundBrightness?: number;
  /** Per-kind brightness, overriding `groundBrightness`. */
  brightness?: Record<string, number>;
  /** Per-kind saturation factor. */
  saturation?: Record<string, number>;
  /**
   * Vegetation kind → three sprites: a file of growth stages (cells 50 px apart)
   * and the stage to take. Kept at native scale.
   */
  vegetation: Record<string, [file: string, stage: number][]>;
}

// The OpenGFX trees and terrain tried in December 2026 were replaced by
// code-drawn ones (scripts/art/terrain.ts): mauricio chose a stylized look
// with clear silhouettes over their dense, grainy texture.
export const ENV_SOURCES: EnvSource[] = [];
