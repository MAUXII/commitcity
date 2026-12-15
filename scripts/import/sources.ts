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
  {
    id: "pak128",
    title: "Simutrans pak128 city buildings",
    page: "https://github.com/simutrans/pak128",
    url: "https://raw.githubusercontent.com/simutrans/pak128/master/cityhouses/",
    sha256: "",
    authors: ["Simutrans pak128 team"],
    license: "Artistic-2.0",
    // Simutrans' transparency key; row 1 of each file holds the first view (its first
    // line is a white separator, hence 129).
    background: { clear: [[231, 255, 255]] },
    scale: 2,
    cell: [0, 129, 128, 256],
    buildings: [
      {
        model: "pk0918c",
        family: "brick",
        file: "com/com_09_18.png",
        sha256: "56dd8a29c4c625c7f278f7206462c6664e51aa60a6b3af563c8f604e62c576cf",
        authors: ["Gelion"],
      },
      {
        model: "pk0922c",
        family: "brick",
        file: "com/com_09_22.png",
        sha256: "56793a392d90d68b7d7204f98319f8dd670ba4cd9003c80dbe9b9fd6fe97969b",
        authors: ["Gelion"],
      },
      {
        model: "pk1115c",
        family: "brick",
        file: "com/com_11_15.png",
        sha256: "232d9d681267afe59c4fd8b57884764c8abc9572de1fec66facec37a491c2261",
        authors: ["Gelion"],
      },
      {
        model: "pk0008r",
        family: "residential",
        file: "res/res_00_08.png",
        sha256: "c76ad1042448ddfd5937139731c48868259c4f92d8553587f3c6b142ec4bef23",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0014r",
        family: "residential",
        file: "res/res_00_14.png",
        sha256: "6c5e6de1cd42b2596726c405fce1ab2d145f947d411c6969bca8b125da8d5499",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0020r",
        family: "residential",
        file: "res/res_00_20.png",
        sha256: "8de4035924b65137660b42b0020248cfe60bccf8d62ad94fb1a0e41ea89c08a2",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0025r",
        family: "residential",
        file: "res/res_00_25.png",
        sha256: "e3d04f243effc404f326bc89b32705b8e70b59d98623f38bd29cdc11f5e2ce7c",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0029r",
        family: "residential",
        file: "res/res_00_29.png",
        sha256: "bee04afcdbfe11c9415b20c6f4b64b7971530eac68c0a92484f78d4ac242a616",
        authors: ["MHz & Fabio Gonella"],
      },
      {
        model: "pk0102r",
        family: "residential",
        file: "res/res_01_02.png",
        sha256: "430f285fc5f098abd0ef9ac002a36a20bb26b90110109abf98e2657b24a5a16b",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0103r",
        family: "residential",
        file: "res/res_01_03.png",
        sha256: "d9a1e203f60ef88c5af7fc796131c7c02f9a740d2cb4732530a419feccb63da0",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0105r",
        family: "residential",
        file: "res/res_01_05.png",
        sha256: "4fa5fe8d1f4ff53c512e77d47ea3a81114f11160d6b77dca086969e20bfbdc4a",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0110r",
        family: "residential",
        file: "res/res_01_10.png",
        sha256: "68862136eea4845e7b51335e44b4e59848a15b06251c14e60083dd35ff52c4c8",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0115r",
        family: "residential",
        file: "res/res_01_15.png",
        sha256: "83f8674d653ef578a168e32ab2e7ca00420635183a09c49627e5f82403247a84",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0119r",
        family: "residential",
        file: "res/res_01_19.png",
        sha256: "23d0ccf9d93554848f0806d0e5545457e5121971c44720c5b4d1287a3824fd6f",
        authors: ["MHz & Fabio Gonella"],
      },
      {
        model: "pk0122r",
        family: "residential",
        file: "res/res_01_22.png",
        sha256: "10c299925cf84a69b13422eb7ec2f8ff53776277426753f9994271d06185ce09",
        authors: ["James Starr & Fabio Gonella"],
      },
      {
        model: "pk0124r",
        family: "residential",
        file: "res/res_01_24.png",
        sha256: "b39b3f93e805a391315aac1d2e8f8f7855723cdcf7abb7035efd8bf34c2cb3f4",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0125r",
        family: "residential",
        file: "res/res_01_25.png",
        sha256: "9fc685305274fac55e1ffbb76d7fde90ccedb280c373678cab724c749e84f117",
        authors: ["MHz & Fabio Gonella"],
      },
      {
        model: "pk0129r",
        family: "residential",
        file: "res/res_01_29.png",
        sha256: "f44141931101d1a32a8b3dc45363a3417515cb4f220107581fde326dd0bd5fec",
        authors: ["MHz & Fabio Gonella"],
      },
      {
        model: "pk0150r",
        family: "residential",
        file: "res/res_01_50.png",
        sha256: "30d8af7e62f92ee9e40efd148d02d38a9041927f6f80b9e69660729c3c5db214",
        authors: ["Rmax500 & Fabio Gonella"],
      },
      {
        model: "pk0205r",
        family: "residential",
        file: "res/res_02_05.png",
        sha256: "7e5c88c0f8b958a2f48895d8b7ba1a23c82c1a58dd934326e301707f05a98cf7",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0213r",
        family: "residential",
        file: "res/res_02_13.png",
        sha256: "1ad0944ac0cb6eda2e9564669c3e2ef79f5e6102156ec090882dfe520f85ef9c",
        authors: ["MHz & Fabio Gonella"],
      },
      {
        model: "pk0215r",
        family: "residential",
        file: "res/res_02_15.png",
        sha256: "6406fcb6e2fd626ba5dfb79243fbba9002eb7d727cc462a5f4230a6a6a398c3b",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0216r",
        family: "residential",
        file: "res/res_02_16.png",
        sha256: "c044f876e06c8adf5f8f0fc84fdc1ecb93247608790d38ca4642d5322e6981fd",
        authors: ["MHz & Fabio Gonella & Sarlock"],
      },
      {
        model: "pk0217r",
        family: "residential",
        file: "res/res_02_17.png",
        sha256: "82c11dfd3afef532eb66a90d6c5852dfa5b827f664a809832a9d372d374235a7",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0309r",
        family: "residential",
        file: "res/res_03_09.png",
        sha256: "cd210990cdcf16afd2b35c3daf445598a94c6a2dfd88cadb7509987dcfc55287",
        authors: ["MHz & Fabio Gonella"],
      },
      {
        model: "pk0314r",
        family: "residential",
        file: "res/res_03_14.png",
        sha256: "6ffd0ee5dd37a07cd8c3241023ba804a8b108ad9b5bebf9f9d3371fbdde6ecb4",
        authors: ["MHz & Fabio Gonella"],
      },
      {
        model: "pk0315r",
        family: "residential",
        file: "res/res_03_15.png",
        sha256: "df861880359b6c9a1500da186535200c58041986a1ae070e28207136a443e76f",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0319r",
        family: "residential",
        file: "res/res_03_19.png",
        sha256: "c810f19368ef7b8ccc956b75fc60311aac88f74fa2d5d417f2b4a7fddb4a3446",
        authors: ["MHz & Fabio Gonella"],
      },
      {
        model: "pk0320r",
        family: "residential",
        file: "res/res_03_20.png",
        sha256: "f4c8bc7911899f36e4f8f374567b796444c48bb49dd4461aa2783d1d996c1a68",
        authors: ["Rmax500 & Fabio Gonella"],
      },
      {
        model: "pk0507r",
        family: "residential",
        file: "res/res_05_07.png",
        sha256: "20335d9cccd611002df25dd265891a004633119cd20777d5f56704c48bc0fd72",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0509r",
        family: "residential",
        file: "res/res_05_09.png",
        sha256: "6438c1a1bee51249ca0c45ff013685d6dc514f03018036218e31e84f49210c78",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0512r",
        family: "residential",
        file: "res/res_05_12.png",
        sha256: "a0c109fa12bcb96322e0ef3576990fa4a6d4b59a8a00983293d2e74b500c16e6",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0514r",
        family: "residential",
        file: "res/res_05_14.png",
        sha256: "dee66f0f3381750811fbfcb7fec6622d9594f191178d76bb7fa8e1c3a110d59b",
        authors: ["Patrick & Fabio Gonella"],
      },
      {
        model: "pk0516r",
        family: "residential",
        file: "res/res_05_16.png",
        sha256: "72e8973dad87ed178bb56359a05b87e19a0a43ea3a28fe127f47064ec15b4f2b",
        authors: ["MHz & Fabio Gonella"],
      },
    ],
  },
  {
    id: "opengfx",
    title: "OpenGFX town buildings",
    page: "https://github.com/OpenTTD/OpenGFX",
    url: "https://raw.githubusercontent.com/OpenTTD/OpenGFX/master/sprites/png/houses/",
    sha256: "",
    authors: ["OpenGFX contributors"],
    license: "GPL-2.0-only",
    // Palette index 0 (blue) is transparent; the sheets' white margins touch the border.
    // Construction-stage frames (bare skeletons) are left out.
    background: { clear: [[0, 0, 255]], flood: [255, 255, 255] },
    buildings: [
      {
        model: "og00",
        family: "brick",
        file: "arctichotel.png",
        sha256: "4c0a66b41b68f1a0525b823c5f908182b6e16571ff165d97236cdb3ec066fc91",
        rect: [51, 85, 115, 143],
      },
      {
        model: "og01",
        family: "brick",
        file: "base-1536-1537-oldflats.png",
        sha256: "e0e2c0e10a1b1163a3e06c56f37e80a59d0345fdf35db80f5a1af14b98ea28a7",
        rect: [0, 104, 66, 175],
      },
      {
        model: "og02",
        family: "brick",
        file: "base-1538-1539-oldflats.png",
        sha256: "e67db7dbdbca76e166fdecbf989982c37e4d2cacb5ebb2346710c34eca720c94",
        rect: [0, 88, 66, 175],
      },
      {
        model: "og03",
        family: "brick",
        file: "base-4444.4445.4576-offices.png",
        sha256: "eee89d883a2a0353ed4c8071f98dc2b16e961958be7a3313ae6fd66fccebba23",
        rect: [105, 196, 171, 275],
      },
      {
        model: "og04",
        family: "brick",
        file: "base-4477-4479.4577-office.png",
        sha256: "6ff8b928eddd85e980eac5c8eedb56c3db97c2879af349b313f72af40e4bcaa6",
        rect: [0, 192, 65, 263],
      },
      {
        model: "og05",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [258, 8, 324, 95],
      },
      {
        model: "og07",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [82, 127, 148, 207],
      },
      {
        model: "og09",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [515, 236, 579, 319],
      },
      {
        model: "og10",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [354, 352, 420, 431],
      },
      {
        model: "og12",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [162, 467, 227, 543],
      },
      {
        model: "og13",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [466, 811, 532, 879],
      },
      {
        model: "og15",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [323, 916, 388, 991],
      },
      {
        model: "og16",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [594, 1352, 660, 1439],
      },
      {
        model: "og17",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [674, 1472, 740, 1551],
      },
      {
        model: "og19",
        family: "brick",
        file: "buildings.png",
        sha256: "2d31c244376a43f79265d9b4da3ca5bc13eb90ec52d34213f4ccbdafa6baf1a7",
        rect: [226, 2372, 291, 2447],
      },
      {
        model: "og20",
        family: "modern",
        file: "morebuildings.png",
        sha256: "d7ea7f4ebf908555dc00ec2796ab40d0282e35fc548ccb48e90d8aaa5faf6321",
        rect: [230, 308, 290, 425],
      },
      {
        model: "og22",
        family: "modern",
        file: "temprtbuilds.png",
        sha256: "c76d8541be80e2ca26089a52023ea370023ee816883ae820073c87e575954b94",
        rect: [450, 8, 510, 85],
      },
      {
        model: "og24",
        family: "modern",
        file: "temprtbuilds.png",
        sha256: "c76d8541be80e2ca26089a52023ea370023ee816883ae820073c87e575954b94",
        rect: [578, 360, 640, 443],
      },
      {
        model: "og25",
        family: "modern",
        file: "towns02.png",
        sha256: "a688f835c5ad3e8f7ec073de8ff8cbb5479795e92841ee0bd1d49c2da39f54e4",
        rect: [674, 96, 738, 200],
      },
      {
        model: "og26",
        family: "modern",
        file: "towns02.png",
        sha256: "a688f835c5ad3e8f7ec073de8ff8cbb5479795e92841ee0bd1d49c2da39f54e4",
        rect: [2, 217, 66, 321],
      },
      {
        model: "og27",
        family: "modern",
        file: "towns02.png",
        sha256: "a688f835c5ad3e8f7ec073de8ff8cbb5479795e92841ee0bd1d49c2da39f54e4",
        rect: [594, 217, 658, 283],
      },
      {
        model: "og28",
        family: "modern",
        file: "towns02.png",
        sha256: "a688f835c5ad3e8f7ec073de8ff8cbb5479795e92841ee0bd1d49c2da39f54e4",
        rect: [178, 218, 242, 290],
      },
      {
        model: "og29",
        family: "modern",
        file: "towns02.png",
        sha256: "a688f835c5ad3e8f7ec073de8ff8cbb5479795e92841ee0bd1d49c2da39f54e4",
        rect: [258, 218, 322, 290],
      },
      {
        model: "og30",
        family: "modern",
        file: "towns02.png",
        sha256: "a688f835c5ad3e8f7ec073de8ff8cbb5479795e92841ee0bd1d49c2da39f54e4",
        rect: [418, 219, 482, 285],
      },
      {
        model: "og31",
        family: "modern",
        file: "towns02.png",
        sha256: "a688f835c5ad3e8f7ec073de8ff8cbb5479795e92841ee0bd1d49c2da39f54e4",
        rect: [498, 219, 562, 285],
      },
      {
        model: "og34",
        family: "modern",
        file: "tropical_modern_office.png",
        sha256: "d851a9d01e77346796aded1ae2a85874bbe8de3ad57681cddfd0b7e384f090ac",
        rect: [30, 205, 94, 324],
      },
      {
        model: "og35",
        family: "modern",
        file: "tropical_modern_office.png",
        sha256: "d851a9d01e77346796aded1ae2a85874bbe8de3ad57681cddfd0b7e384f090ac",
        rect: [195, 227, 259, 346],
      },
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
  /**
   * Vegetation kind → three sprites: a file of growth stages (cells 50 px apart)
   * and the stage to take. Kept at native scale.
   */
  vegetation: Record<string, [file: string, stage: number][]>;
}

const OGFX_TREES = "trees/temperate/";
const tree = (n: string, kind = "leaf") => `${OGFX_TREES}tree_wide_${n}_${kind}.gimp.png`;

export const ENV_SOURCES: EnvSource[] = [
  {
    title: "OpenGFX temperate trees and terrain",
    page: "https://github.com/OpenTTD/OpenGFX",
    url: "https://raw.githubusercontent.com/OpenTTD/OpenGFX/master/sprites/png/",
    authors: ["OpenGFX contributors"],
    license: "GPL-2.0-only",
    clear: [
      [0, 0, 255],
      [255, 255, 255],
    ],
    groundBrightness: 1.12,
    ground: {
      grass: ["terrain/grass-temperate.gimp.png"],
      meadow: ["terrain/bare-23-temperate.png"],
      forest: ["terrain/rough-temperate.png"],
      rocks: ["terrain/rocks-temperate.png"],
      field: [
        "terrain/field-08-temperate.png",
        "terrain/field-38-temperate.png",
        "terrain/field-58-temperate.png",
        "terrain/field-78-temperate.png",
      ],
    },
    vegetation: {
      tree: [
        [tree("15"), 3],
        [tree("16"), 3],
        [tree("07"), 3],
      ],
      pine: [
        [tree("03", "conifer"), 3],
        [tree("13"), 3],
        [tree("13"), 2],
      ],
      birch: [
        [tree("01"), 3],
        [tree("18"), 3],
        [tree("19"), 2],
      ],
      autumn: [
        [tree("11"), 3],
        [tree("12"), 3],
        [tree("17"), 5],
      ],
      bush: [
        [tree("02"), 1],
        [tree("05"), 1],
        [tree("16"), 1],
      ],
    },
  },
];
