// Everything the city places is held to its real size (scripts/scale/specs.ts):
// a bench as long as a car, a lamp twice a lamp's height or a new kind of art
// with no stated size fails here, and so fails CI.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { describe as group, expect, it } from "vitest";
import { checkAll, checkDecorations, checkOpenings, checkSideBySide, describe } from "./check";
import { isShadow, measure } from "./measure";
import { DECORATION_VARIANTS } from "@/core/assets/tiles";
import { DECORATION_SPECS } from "./specs";
import { OPENINGS } from "../art/openings";

const ASSETS = join(import.meta.dirname, "..", "..", "assets");

group("proportion", () => {
  it("finds every sprite in proportion with its real size", () => {
    const { rows, findings } = checkAll();
    expect(rows.length).toBeGreaterThan(500);
    expect(findings.map(describe)).toEqual([]);
  });

  it("measures a box drawn at a known size", () => {
    // A 2 × 1 m box, 1.2 m tall, at density 2: (2 + 1) × 4 = 12 px wide, its
    // ground 6 px tall and its walls 1.2 × 5 = 6 px.
    const png = new PNG({ width: 64, height: 32 });
    for (let y = 10; y < 22; y++)
      for (let x = 20; x < 32; x++) png.data.set([180, 60, 50, 255], (y * 64 + x) * 4);
    const m = measure({ width: 64, height: 32, data: png.data }, 2)!;
    expect(m.span).toBeCloseTo(3);
    expect(m.height).toBeCloseTo(1.2);
  });

  it("leaves shadows on the grass out of the measure", () => {
    expect(isShadow([64, 92, 31])).toBe(true); // mul(GRASS, 0.62)
    expect(isShadow([46, 88, 62])).toBe(false); // park-green bench paint
  });

  it("fails a kind of art with no stated size, and a bench blown up to a car's length", () => {
    const root = mkdtempSync(join(tmpdir(), "scale-"));
    const veg = join(root, "vegetation");
    mkdirSync(veg);
    cpSync(join(ASSETS, "vegetation", "bench"), join(veg, "bench"), { recursive: true });
    // Blow the first bench up to twice its size.
    const png = PNG.sync.read(readFileSync(join(veg, "bench", "variant-0.png")));
    const big = new PNG({ width: png.width * 2, height: png.height * 2 });
    for (let y = 0; y < big.height; y++)
      for (let x = 0; x < big.width; x++)
        big.data.set(
          png.data.subarray(
            ((y >> 1) * png.width + (x >> 1)) * 4,
            ((y >> 1) * png.width + (x >> 1)) * 4 + 4,
          ),
          (y * big.width + x) * 4,
        );
    writeFileSync(join(veg, "bench", "variant-0.png"), PNG.sync.write(big));
    mkdirSync(join(veg, "new-thing"));
    writeFileSync(join(veg, "new-thing", "manifest.json"), '{"id":"new-thing","density":2}');
    const { findings } = checkDecorations(root);
    expect(findings.some((f) => f.sprite === "bench/variant-0.png" && f.measure === "span")).toBe(
      true,
    );
    expect(findings.some((f) => f.sprite === "new-thing/" && f.measure === "missing spec")).toBe(
      true,
    );
    expect(findings.some((f) => f.sprite === "bench/variant-1.png")).toBe(false);
  });

  it("holds doors taller than the people", () => {
    const { rows } = checkDecorations();
    expect(checkOpenings(rows)).toEqual([]);
    const giants = rows.map((r) =>
      r.sprite.startsWith("walker/") ? { ...r, m: { ...r.m, height: 2.6 } } : r,
    );
    expect(checkOpenings(giants).map((f) => f.what)).toContain("front door");
    // And no taller than real doors: the 2.65 m doors raised for the 1.4 ×
    // people (06.7 follow-up) fail.
    const raised = { ...OPENINGS, door: { ...OPENINGS.door, height: 2.65 * 2.5 } };
    expect(checkOpenings(rows, raised).map((f) => f.what)).toContain("front door");
  });

  it("holds people to scale beside a school bus and a car (06.7 follow-up)", () => {
    const { rows } = checkDecorations();
    expect(checkSideBySide(rows)).toEqual([]);
    // The 06.2–06.7 walkers, 14 px tall: as tall as the bus, over the car.
    const giants = rows.map((r) =>
      r.sprite.startsWith("walker/") ? { ...r, m: { ...r.m, px: { ...r.m.px, h: 14 } } } : r,
    );
    expect(checkSideBySide(giants).map((f) => f.what)).toEqual([
      "person beside a school bus",
      "person beside a car",
    ]);
  });

  it("states a size for every kind of decoration the renderer knows", () => {
    for (const kind of Object.keys(DECORATION_VARIANTS))
      expect(DECORATION_SPECS[kind], kind).toBeDefined();
  });
});
