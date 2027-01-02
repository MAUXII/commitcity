import { describe, expect, it } from "vitest";
import { findPanes, overlayColor, overlayPanes } from "./lights";

function image(rows: string[]) {
  // "w" wall, "g" glass, "." empty.
  const width = rows[0]!.length;
  const data = new Uint8Array(width * rows.length * 4);
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      const i = (y * width + x) * 4;
      if (c === ".") return;
      data.set(c === "g" ? [40, 60, 90, 255] : [180, 120, 90, 255], i);
    }),
  );
  return { width, height: rows.length, data };
}

describe("findPanes", () => {
  it("finds small islands of dark glass and ignores large dark areas", () => {
    const panes = findPanes(
      image([
        "gggggggggg",
        "gggggggggg",
        "wwwwwwwwww",
        "wggwwwggww",
        "wggwwwggww",
        "wggwwwggww",
        "wwwwwwwwww",
        "wwwwwwwwww",
        "wggwwwggww",
        "wggwwwggww",
        "wggwwwggww",
        "wwwwwwwwww",
        "wgwwwwwwww",
      ]),
    );
    // Four 2×3 windows on two floors; the roof is too big and the single
    // pixel too small.
    expect(panes).toEqual([
      [31, 32, 41, 42, 51, 52],
      [36, 37, 46, 47, 56, 57],
      [81, 82, 91, 92, 101, 102],
      [86, 87, 96, 97, 106, 107],
    ]);
  });

  it("ignores a lone dark patch that nothing repeats", () => {
    expect(findPanes(image(["wwwww", "wggww", "wggww", "wggww", "wwwww"]))).toEqual([]);
  });
});

describe("findPanes among greenery", () => {
  it("skips dark patches in leaves and at the sprite's edge", () => {
    const leaf = (rows: string[]) => {
      const img = image(rows.map((r) => r.replace(/l/g, "w")));
      rows.forEach((row, y) =>
        [...row].forEach((c, x) => {
          if (c === "l") img.data.set([60, 140, 50, 255], (y * img.width + x) * 4);
        }),
      );
      return img;
    };
    expect(findPanes(leaf(["llll", "lggl", "lggl", "llll"]))).toEqual([]);
    // Three dark patches in a pink flower bed: framed and repeated, but not windows.
    const bed = image(["wwwwwwwwww", "wggwggwggw", "wggwggwggw", "wwwwwwwwww"]);
    bed.data.forEach((_, i) => {
      if (i % 4 === 0 && bed.data[i] === 180) bed.data.set([200, 90, 160, 255], i);
    });
    expect(findPanes(bed)).toEqual([]);
    expect(findPanes(image(["gg.", "ggw", "www"]))).toEqual([]);
  });
});

describe("overlayPanes", () => {
  it("groups an overlay's pixels by colour, in order of first pixel", () => {
    const data = new Uint8Array(4 * 2 * 4);
    const put = (p: number, c: number[]) => data.set([...c, 255], p * 4);
    put(1, overlayColor(2));
    put(2, overlayColor(1));
    put(5, overlayColor(2));
    put(6, overlayColor(1));
    expect(overlayPanes({ width: 4, height: 2, data })).toEqual([
      [1, 5],
      [2, 6],
    ]);
  });

  it("gives thousands of windows distinct colours", () => {
    const seen = new Set<string>();
    for (let i = 1; i <= 3000; i++) seen.add(overlayColor(i).join());
    expect(seen.size).toBe(3000);
  });
});
