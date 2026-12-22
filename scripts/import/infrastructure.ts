// Infrastructure from Simutrans pak128: the stone arch bridge that carries a
// street over a river. pak128 draws a bridge tile as a back image (the deck, its
// far parapet and the arch under it) and a front image (the near parapet), so
// that vehicles can pass between them; CommitCity keeps the split, drawing its
// own road surface in between (ART_DIRECTION.md §12). The roads come from the
// same artist's set: city streets, residential streets, country roads, avenues
// and dirt tracks, one image per neighbour mask.
import { diamondTop } from "../../src/core/assets/validate";
import { type Img, bbox, crop, half } from "./image";
import { clearSimutransKey } from "./simutrans";

export const PAK128_BRIDGES = {
  title: "Simutrans pak128 bridges",
  page: "https://github.com/simutrans/pak128",
  url: "https://raw.githubusercontent.com/simutrans/pak128/master/infrastructure/road_bridges/",
  license: "Artistic-2.0",
};

export const PAK128_ROADS = {
  title: "Simutrans pak128 roads",
  page: "https://github.com/simutrans/pak128",
  url: "https://raw.githubusercontent.com/simutrans/pak128/master/infrastructure/roads/",
  license: "Artistic-2.0",
};

/** Road set folder (assets/roads/<id>) → pak128 way it is cut from. */
export const ROADS: Record<string, string> = {
  // Asphalt, cobbled sidewalks, a centre line and zebra crossings.
  street: "road_050",
  // Asphalt between cobbled sidewalks, no markings.
  residential: "road_040",
  // A narrow country road with a dashed centre line, no sidewalks.
  rural: "road_070",
  // Wide asphalt with edge lines and a dashed centre line.
  avenue: "road_090",
  // A dirt track.
  track: "road_030",
};

/**
 * The colours each paved road is graded to. pak128's asphalt is a warm brown
 * that reads as dirt beside CommitCity's buildings, and its sidewalks are as
 * dark as the asphalt, so junctions blur at a distance. Grading keeps the
 * texture (each pixel's offset from its material's mean) and moves the means
 * to neutral, slightly cool greys: darker asphalt, lighter sidewalks, off-white
 * markings. The categories differ in tone so they read apart without labels.
 * Dirt tracks keep their own colours.
 */
export const ROAD_GRADES: Record<string, RoadGrade> = {
  street: { asphalt: "62666a", sidewalk: "a8a9a3", marking: "d1cfc2" },
  residential: { asphalt: "75797c", sidewalk: "b4b5ae", marking: "d1cfc2" },
  rural: { asphalt: "717477", marking: "c9c7bb" },
  avenue: { asphalt: "50565b", marking: "dedcd0" },
};

export interface RoadGrade {
  asphalt: string;
  sidewalk?: string;
  marking: string;
}

type Material = "asphalt" | "sidewalk" | "marking";

/** A paved road pixel's material: bright and grey is a marking, greenish grey a cobbled sidewalk. */
function materialOf(r: number, g: number, b: number): Material {
  const y = luma(r, g, b);
  if (y > 150 && Math.max(r, g, b) - Math.min(r, g, b) < 30) return "marking";
  return g >= r ? "sidewalk" : "asphalt";
}

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Grades a road's 16 images together (see ROAD_GRADES); a material without a target stays asphalt. */
export function gradeRoad(images: Img[], grade: RoadGrade): Img[] {
  const sums: Record<Material, [number, number]> = {
    asphalt: [0, 0],
    sidewalk: [0, 0],
    marking: [0, 0],
  };
  const pick = (r: number, g: number, b: number): Material => {
    const m = materialOf(r, g, b);
    return m === "sidewalk" && !grade.sidewalk ? "asphalt" : m;
  };
  for (const img of images)
    for (let i = 0; i < img.data.length; i += 4) {
      if (img.data[i + 3] === 0) continue;
      const [r, g, b] = [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
      const sum = sums[pick(r, g, b)];
      sum[0] += luma(r, g, b);
      sum[1]++;
    }
  const target: Record<Material, string> = {
    asphalt: grade.asphalt,
    sidewalk: grade.sidewalk ?? grade.asphalt,
    marking: grade.marking,
  };
  return images.map((img) => {
    const out = { ...img, data: Uint8Array.from(img.data) } as Img;
    for (let i = 0; i < out.data.length; i += 4) {
      if (out.data[i + 3] === 0) continue;
      const [r, g, b] = [out.data[i]!, out.data[i + 1]!, out.data[i + 2]!];
      const m = pick(r, g, b);
      const [sum, n] = sums[m];
      const hex = target[m];
      const t = [0, 2, 4].map((j) => parseInt(hex.slice(j, j + 2), 16));
      const ty = luma(t[0]!, t[1]!, t[2]!);
      // Markings keep less of their texture: they are paint, not stone.
      const y = ty + (luma(r, g, b) - sum / n) * (m === "marking" ? 0.5 : 1);
      t.forEach((c, j) => (out.data[i + j] = Math.max(0, Math.min(255, Math.round((c * y) / ty)))));
    }
    return out;
  });
}

/**
 * Simutrans names a way image by the neighbours it joins: N is the upper right
 * (view -y), E the lower right (+x), S the lower left (+y), W the upper left (-x).
 * CommitCity's road mask has bit 1 = +x, 2 = +y, 4 = -x, 8 = -y.
 */
const SIDES: Record<string, number> = { E: 1, S: 2, W: 4, N: 8 };

/** The summer image of each road mask, from a way's .dat: mask → (row, column). */
export function roadCells(dat: string): Map<number, [number, number]> {
  const cells = new Map<number, [number, number]>();
  for (const m of dat.matchAll(/^Image\[([NSEW-]+)\]\[0\]\s*=\s*[\w.-]+?\.(\d+)\.(\d+)/gim)) {
    const mask = [...m[1]!].reduce((sum, side) => sum | (SIDES[side.toUpperCase()] ?? 0), 0);
    cells.set(mask, [Number(m[2]), Number(m[3])]);
  }
  return cells;
}

/**
 * One flat road tile: the cell's ground diamond, halved to 64 × 32 (density 2),
 * with whatever the artist drew past the diamond's edges cut off.
 */
export function cutRoadImage(sheet: Img, [row, column]: [number, number]): Img {
  const cell = clearSimutransKey(crop(sheet, column * CELL, row * CELL + CELL / 2, CELL, CELL / 2));
  const img = half(cell);
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const top = diamondTop(x, img.width);
      if (y < top || y >= img.height - top)
        img.data.fill(0, (y * img.width + x) * 4, (y * img.width + x) * 4 + 4);
    }
  return img;
}

/** Whether a road leaves bare ground inside its tiles: it is drawn over the ground. */
export function isOverlay(images: Img[]): boolean {
  return images.some((img) => {
    for (let y = 0; y < img.height; y++)
      for (let x = 0; x < img.width; x++) {
        const top = diamondTop(x, img.width);
        if (y >= top && y < img.height - top && img.data[(y * img.width + x) * 4 + 3] === 0)
          return true;
      }
    return false;
  });
}

/** The bridge sheet used, and its cells (row, column) for a deck along each view axis. */
export const BRIDGE = {
  sheet: "road_050_bridge",
  // pak128's EW images run along view x, its NS images along view y.
  axes: [
    { back: [1, 4], front: [1, 5] },
    { back: [1, 0], front: [1, 1] },
  ] as { back: [number, number]; front: [number, number] }[],
  // The ramps up onto the deck from each bank, by the side the deck is on, in
  // view order +x (E), +y (S), -x (W), -y (N).
  ramps: [
    { back: [3, 0], front: [3, 1] },
    { back: [2, 4], front: [2, 5] },
    { back: [3, 4], front: [3, 5] },
    { back: [2, 0], front: [2, 1] },
  ] as { back: [number, number]; front: [number, number] }[],
};

/** pak128's tiles are 128 px wide: half of a cell is one CommitCity tile at density 2. */
const CELL = 128;

/**
 * One bridge image at CommitCity's scale: 64 px wide at density 2, the tile's
 * ground diamond along its bottom and the deck 8 world pixels above it.
 */
export function cutBridgeImage(sheet: Img, [row, column]: [number, number]): Img {
  const cell = clearSimutransKey(crop(sheet, column * CELL, row * CELL, CELL, CELL));
  const img = half(cell);
  // Bottom-anchored: drop empty rows above, in whole height steps (8 px at density 2).
  // The canvas keeps at least the ground diamond (32 px).
  const top = Math.min(Math.floor((bbox(img)?.y0 ?? 0) / 8) * 8, img.height - 32);
  return crop(img, 0, top, img.width, img.height - top);
}
