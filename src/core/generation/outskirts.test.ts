import { describe, expect, it } from "vitest";
import typical from "../../../fixtures/typical.json";
import { PLACEHOLDER_CATALOG } from "@/core/assets";
import { parseCityInput } from "@/core/model";
import { generateCity } from "./city";
import { generateOutskirts } from "./outskirts";

const owners = ["demo0", "demo1", "demo2", "demo3", "demo4", "demo6", "demo7"];
const cityOf = (owner: string) =>
  generateCity({ ...parseCityInput(typical), owner }, PLACEHOLDER_CATALOG);

describe("terrain", () => {
  it("keeps water flat and every building level on its terrace", () => {
    for (const owner of owners) {
      const city = cityOf(owner);
      const tiles = new Map(city.ground.map((g) => [`${g.x},${g.y}`, g]));
      for (const g of city.ground) if (g.kind === "water") expect(g.h ?? 0).toBe(0);
      for (const r of city.roads) {
        // Across a road its ground is the road's own height.
        expect(tiles.get(`${r.x},${r.y}`)!.h ?? 0).toBe(
          tiles.get(`${r.x},${r.y}`)!.kind === "water" ? 0 : (r.h ?? 0),
        );
      }
      for (const b of city.buildings) {
        const level = tiles.get(`${b.origin.x},${b.origin.y}`)!.h ?? 0;
        for (let dx = 0; dx < b.footprint; dx++)
          for (let dy = 0; dy < b.footprint; dy++) {
            const t = tiles.get(`${b.origin.x + dx},${b.origin.y + dy}`)!;
            expect(t.level).toBe(true);
            expect(t.h ?? 0).toBe(level);
          }
      }
    }
  });

  it("raises hills somewhere in the countryside", () => {
    const hilly = owners.filter((owner) => cityOf(owner).ground.some((g) => (g.h ?? 0) > 8));
    expect(hilly.length).toBeGreaterThan(owners.length / 2);
  });
});

describe("generateOutskirts", () => {
  it("surrounds the map without covering it, the same way every time", () => {
    for (const owner of owners.slice(0, 3)) {
      const city = cityOf(owner);
      const a = generateOutskirts(owner, city);
      const b = generateOutskirts(owner, city);
      expect(a).toEqual(b);
      const { minX, minY, maxX, maxY } = city.bounds;
      for (const g of a.ground)
        expect(g.x >= minX && g.x <= maxX && g.y >= minY && g.y <= maxY).toBe(false);
      const ring = (a.bounds.maxX - a.bounds.minX + 1) * (a.bounds.maxY - a.bounds.minY + 1);
      expect(a.ground.length).toBe(ring - (maxX - minX + 1) * (maxY - minY + 1));
    }
  });

  it("puts farm buildings only on grass", () => {
    let farms = 0;
    for (const owner of owners) {
      const city = cityOf(owner);
      const around = generateOutskirts(owner, city);
      const kinds = new Map(around.ground.map((g) => [`${g.x},${g.y}`, g.kind]));
      // Farm buildings, not the pitches and courts of parks (07.0).
      const large = [...city.decorations, ...around.decorations].filter(
        (d) => d.size && (d.kind === "farmhouse" || d.kind === "farmstead"),
      );
      farms += large.length;
      for (const d of large)
        for (let dx = 0; dx < d.size!; dx++)
          for (let dy = 0; dy < d.size!; dy++) {
            const k = `${d.x + dx},${d.y + dy}`;
            const ground = kinds.get(k) ?? city.ground.find((g) => `${g.x},${g.y}` === k)?.kind;
            expect(ground).toBe("grass");
          }
    }
    expect(farms).toBeGreaterThan(owners.length);
  });
});
