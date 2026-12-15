// Third-party art imported by `pnpm import-assets`. Every source keeps its own
// licence; `import.ts` writes it into each manifest and into assets/THIRD_PARTY.md.
import type { Family } from "../../src/core/assets";

export type Rect = [x0: number, y0: number, x1: number, y1: number];

export interface BuildingSpec {
  /** Second word of the manifest id; the model name the generator uses for variety. */
  model: string;
  family: Family;
  rect: Rect;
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
  /** Direct download of the sheet. */
  url: string;
  sha256: string;
  authors: string[];
  license: string;
  /** How the sheet's background is removed. */
  background: { flood: [number, number, number] } | "alpha";
  buildings: BuildingSpec[];
}

const PIXEL_CITY_PAGE = "https://opengameart.org/content/pixel-city";
const MUNICIPAL_PAGE = "https://opengameart.org/content/pixel-city-municipal-buildings";
const LUKE_PAGE = "https://opengameart.org/content/isometric-buildings-0";

export const SOURCES: Source[] = [
  {
    id: "pixelcity",
    title: "Pixel City",
    page: PIXEL_CITY_PAGE,
    url: "https://opengameart.org/sites/default/files/pixel%20city.png",
    sha256: "80b4efd1977f91b7f69b42026289df9361ea9bd10f90a0925c32f6c9efdf9c2e",
    authors: ["pixel32"],
    license: "CC0-1.0",
    background: { flood: [255, 255, 255] },
    buildings: [
      { model: "pxgrey", family: "modern", rect: [12, 225, 46, 283], symmetric: true },
      { model: "pxmast", family: "modern", rect: [127, 224, 161, 290], symmetric: true },
      { model: "pxribbon", family: "modern", rect: [177, 225, 211, 290], symmetric: true },
      { model: "pxaerial", family: "modern", rect: [12, 304, 46, 354], symmetric: true },
      { model: "pxred", family: "brick", rect: [128, 306, 162, 357], symmetric: true },
      { model: "pxsteel", family: "modern", rect: [177, 301, 211, 361], symmetric: true },
      { model: "pxtan", family: "brick", rect: [128, 367, 162, 425], symmetric: true },
      { model: "pxslate", family: "modern", rect: [177, 371, 211, 425], symmetric: true },
      { model: "pxcottage", family: "residential", rect: [80, 398, 114, 425], sidewalk: true },
    ],
  },
  {
    id: "municipal",
    title: "Pixel City - Municipal buildings",
    page: MUNICIPAL_PAGE,
    url: "https://opengameart.org/sites/default/files/municipal%20buildings_0.png",
    sha256: "b6bd3dc183c72ffe6264ad553addd4e7efe41a3a4437174906c5dfc4a1536461",
    authors: ["pixel32"],
    license: "CC0-1.0",
    background: { flood: [255, 255, 255] },
    buildings: [
      { model: "pxpolice", family: "civic", rect: [2, 24, 72, 73], sidewalk: true },
      { model: "pxhospital", family: "civic", rect: [85, 26, 151, 72], sidewalk: true },
      { model: "pxfirehall", family: "civic", rect: [166, 19, 236, 73], sidewalk: true },
      { model: "pxhighschool", family: "civic", rect: [244, 25, 314, 73], sidewalk: true },
      { model: "pxoutpost", family: "civic", rect: [23, 88, 57, 117], sidewalk: true },
      { model: "pxclinic", family: "civic", rect: [100, 88, 134, 117], sidewalk: true },
      { model: "pxfirestation", family: "civic", rect: [185, 89, 219, 118], sidewalk: true },
      { model: "pxschoolhouse", family: "civic", rect: [262, 89, 296, 118], sidewalk: true },
      { model: "pxworkshop", family: "industrial", rect: [24, 138, 58, 165], sidewalk: true },
      { model: "pxdepot", family: "industrial", rect: [80, 137, 114, 166], sidewalk: true },
      { model: "pxmill", family: "industrial", rect: [140, 136, 174, 167], sidewalk: true },
      { model: "pxshed", family: "industrial", rect: [200, 141, 234, 167], sidewalk: true },
      { model: "pxtanks", family: "industrial", rect: [263, 138, 297, 170], sidewalk: true },
      { model: "pxstorage", family: "industrial", rect: [83, 184, 117, 216], sidewalk: true },
    ],
  },
  {
    id: "luke1985",
    title: "isometric buildings",
    page: LUKE_PAGE,
    url: "https://opengameart.org/sites/default/files/atlas_4.png",
    sha256: "8ef3616475d72e151526681fff858adb3dbe8d04ea218f157dda9586aaa865ff",
    authors: ["luke1985"],
    license: "CC-BY-4.0",
    background: "alpha",
    buildings: [
      { model: "lkskyline", family: "modern", rect: [0, 0, 96, 155] },
      { model: "lkhelipad", family: "modern", rect: [96, 0, 160, 41] },
      { model: "lkwarehouse", family: "industrial", rect: [160, 0, 224, 48] },
      { model: "lkfactory", family: "industrial", rect: [224, 0, 320, 82] },
      { model: "lkrefinery", family: "industrial", rect: [320, 0, 416, 90] },
      { model: "lkcooling", family: "industrial", rect: [416, 0, 512, 75] },
      { model: "lkpower", family: "industrial", rect: [512, 0, 608, 96] },
      { model: "lkmarket", family: "brick", rect: [608, 0, 704, 58] },
      { model: "lkbungalow", family: "residential", rect: [704, 0, 767, 60], footprint: 2 },
      { model: "lkgable", family: "residential", rect: [767, 0, 830, 60], footprint: 2 },
      { model: "lkchimney", family: "residential", rect: [830, 0, 893, 60], footprint: 2 },
      { model: "lkranch", family: "residential", rect: [893, 0, 956, 60], footprint: 2 },
      { model: "lkstripes", family: "modern", rect: [956, 0, 1052, 120] },
      { model: "lkbalcony", family: "residential", rect: [1052, 0, 1148, 123], footprint: 3 },
      { model: "lktwins", family: "residential", rect: [1148, 0, 1239, 123], footprint: 3 },
      { model: "lkflats", family: "residential", rect: [1239, 0, 1335, 83] },
    ],
  },
];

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
