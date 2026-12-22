// Infrastructure from Simutrans pak128: the stone arch bridge that carries a
// street over a river. pak128 draws a bridge tile as a back image (the deck, its
// far parapet and the arch under it) and a front image (the near parapet), so
// that vehicles can pass between them; CommitCity keeps the split, drawing its
// own road surface in between (ART_DIRECTION.md §12).
import { type Img, bbox, crop, half } from "./image";
import { clearSimutransKey } from "./simutrans";

export const PAK128_BRIDGES = {
  title: "Simutrans pak128 bridges",
  page: "https://github.com/simutrans/pak128",
  url: "https://raw.githubusercontent.com/simutrans/pak128/master/infrastructure/road_bridges/",
  license: "Artistic-2.0",
};

/** The bridge sheet used, and its cells (row, column) for a deck along each view axis. */
export const BRIDGE = {
  sheet: "road_050_bridge",
  // pak128's EW images run along view x, its NS images along view y.
  axes: [
    { back: [1, 4], front: [1, 5] },
    { back: [1, 0], front: [1, 1] },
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
  const top = Math.floor((bbox(img)?.y0 ?? 0) / 8) * 8;
  return crop(img, 0, top, img.width, img.height - top);
}
