import { describe, expect, it } from "vitest";
import { traceWindows } from "./traceWindows";

/**
 * An isometric wall (falling half a pixel per pixel to the right) with a grid
 * of 3 × 4 windows, glass in `glass` and wall in `wall`.
 */
function facade(glass: number[], wall: number[], rows = 3, cols = 3) {
  const width = cols * 6 + 2;
  const height = rows * 7 + 2 + cols * 3;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const col = Math.floor((x - 2) / 6);
      const yy = y - 2 - col * 3;
      const inWindow =
        x >= 2 && (x - 2) % 6 < 3 && yy >= 0 && yy < rows * 7 && yy % 7 < 4 && col < cols;
      data.set([...(inWindow ? glass : wall), 255], (y * width + x) * 4);
    }
  return { width, height, data };
}

describe("traceWindows", () => {
  it("finds a grid of windows whose glass is lighter than the wall", () => {
    // Pale glass in a dark wall: the city's finder only trusts dark glass.
    const panes = traceWindows(facade([190, 205, 215], [70, 60, 55]));
    expect(panes).toHaveLength(9);
    expect(panes.every((p) => p.length === 12)).toBe(true);
  });

  it("finds nothing on a plain wall", () => {
    expect(traceWindows(facade([70, 60, 55], [70, 60, 55]))).toEqual([]);
  });
});
