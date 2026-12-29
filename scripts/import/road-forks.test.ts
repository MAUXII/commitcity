import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { FORK_ROWS } from "../../src/core/assets/tiles";

// The fork rule (04.3 owner correction): a carriageway's width comes from the
// straight road's sprite, so where a fork piece meets a straight tile their
// pixels are the same, at both ends of the fork and on every side.
const dir = join("assets", "roads", "avenue");
const read = (name: string) => PNG.sync.read(readFileSync(join(dir, `${name}.png`)));

/** Opaque pixels of a tile whose centre lies within `band` of the tile edge toward view side `side`. */
function edge(png: PNG, side: number, band = 0.06): string[] {
  const out: string[] = [];
  for (let py = 0; py < png.height; py++)
    for (let px = 0; px < png.width; px++) {
      const sx = (px + 0.5) / png.width;
      const sy = (py + 0.5) / png.height;
      const u = sx - 0.5 + sy;
      const v = sy - (sx - 0.5);
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const toEdge = [1 - u, 1 - v, u, v][side]!;
      if (toEdge > band) continue;
      const i = (py * png.width + px) * 4;
      out.push(
        png.data[i + 3]
          ? `${px},${py}:${[...png.data.subarray(i, i + 4)].join(",")}`
          : `${px},${py}:-`,
      );
    }
  return out;
}

describe("avenue fork pieces", () => {
  for (let side = 0; side < 4; side++) {
    const straight = read(side % 2 === 0 ? "mask-5" : "mask-10");
    const back = (side + 2) % 4;
    it(`match the straight road where they meet it (side ${side})`, () => {
      // The single road coming in, at the fork's first row.
      expect(edge(read(`fork-${side}-01`), back)).toEqual(edge(straight, back));
      // Each carriageway going out, at its last row.
      for (const lane of [0, 2])
        expect(edge(read(`fork-${side}-${FORK_ROWS - 1}${lane}`), side)).toEqual(
          edge(straight, side),
        );
    });
  }
});
