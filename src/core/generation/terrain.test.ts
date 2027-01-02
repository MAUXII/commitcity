import { describe, expect, it } from "vitest";
import large from "../../../fixtures/large.json";
import { PLACEHOLDER_CATALOG } from "@/core/assets";
import { type CityInput, type CityModel, parseCityInput } from "@/core/model";
import { generateCity } from "./city";
import { OUTSKIRTS, generateOutskirts } from "./outskirts";
import { BUILD_HEIGHT, BUILD_SLOPE, GRADE, gradedHeight, terrainFor } from "./terrain";
import { LEVEL, TERRACE_RELIEF, levelsFor } from "./levels";
import { StreetGrid } from "./grid";
import { roadsFor } from "./routes";

const owners = ["demo0", "demo1", "demo2", "demo3", "demo4", "demo6", "demo7"];

/** The same account with its first `count` repositories, oldest first. */
function grown(owner: string, count: number): CityInput {
  const input = parseCityInput(large);
  const repos = [...input.repos].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  return { ...input, owner, repos: repos.slice(0, count) };
}

/** Every tile of a city and the land drawn around it. */
function land(owner: string, city: CityModel) {
  // The usual ring: a small map's wider ring reaches hills whose cut slopes a
  // larger city grades from further off than the `near` margin below.
  const around = generateOutskirts(owner, city, OUTSKIRTS);
  const tiles = new Map<string, { kind: string; h: number }>();
  const b = around.bounds;
  for (const g of [...city.ground, ...around.ground]) {
    // The outer edge of the land drawn thins out and moves as the city grows.
    if (Math.min(g.x - b.minX, b.maxX - g.x, g.y - b.minY, b.maxY - g.y) < 10) continue;
    tiles.set(`${g.x},${g.y}`, { kind: g.kind, h: g.h ?? 0 });
  }
  return tiles;
}

describe("terrainFor", () => {
  it("depends on the owner and the position only", () => {
    // Asked in two orders, for two owners in turn: the chunks the answers come
    // from never show in them.
    const points: [number, number][] = [];
    for (let y = -70; y <= 70; y += 3) for (let x = -70; x <= 70; x += 3) points.push([x, y]);
    const forward = points.map(([x, y]) => terrainFor("demo3").height(x, y));
    const backward = [...points]
      .reverse()
      .map(([x, y]) => (terrainFor("demo5").height(x, y), terrainFor("demo3").height(x, y)));
    expect(backward.reverse()).toEqual(forward);
  });

  it("measures water, shores and slopes consistently", () => {
    for (const owner of owners) {
      const t = terrainFor(owner);
      for (let y = -30; y <= 30; y++)
        for (let x = -30; x <= 30; x++) {
          const w = t.water(x, y);
          expect(w).toBe(t.geography.water(x, y));
          const d = t.waterDistance(x, y);
          if (w) {
            expect(d).toBe(0);
            expect(t.height(x, y)).toBe(0);
            expect(t.buildable(x, y)).toBe(false);
            continue;
          }
          expect(d).toBeGreaterThan(0);
          const shore = t.shore(x, y);
          if (d <= 3) expect(shore?.d).toBe(d);
          else expect(shore).toBeNull();
          if (t.buildable(x, y)) {
            expect(t.height(x, y)).toBeLessThanOrEqual(BUILD_HEIGHT);
            expect(t.slope(x, y)).toBeLessThanOrEqual(BUILD_SLOPE);
            expect(t.suitability(x, y, "building")).toBeGreaterThan(0);
          } else expect(t.suitability(x, y, "building")).toBe(0);
        }
    }
  });

  it("founds every town in a lowland", () => {
    for (const owner of owners) {
      const t = terrainFor(owner);
      for (let y = t.centre.y - 6; y <= t.centre.y + 6; y++)
        for (let x = t.centre.x - 6; x <= t.centre.x + 6; x++)
          expect(t.height(x, y)).toBeLessThanOrEqual(BUILD_HEIGHT);
    }
  });

  it("grades the ground up from built tiles at most GRADE pixels a step", () => {
    expect(gradedHeight(40, 0)).toBe(0);
    expect(gradedHeight(40, 1)).toBe(0);
    expect(gradedHeight(40, 2)).toBe(GRADE);
    expect(gradedHeight(3, 5)).toBe(3);
  });
});

/** Tiles from anything built within which the land may change as a city grows. */
const NEAR = 12;

describe("a growing city", () => {
  it("keeps its water, land and hills where they are", () => {
    for (const owner of ["demo0", "demo3", "demo6"]) {
      const big = generateCity(grown(owner, 100), PLACEHOLDER_CATALOG);
      // Tiles near anything a city built may be cleared or graded: the large
      // city's buildings, streets and terraced lots, and the stretches of road
      // out of town the small one still had where the large one grew over them.
      const builtBy = (c: CityModel) => [
        ...c.roads,
        ...c.buildings.flatMap((b) => {
          const tiles = [];
          for (let dx = 0; dx < b.footprint; dx++)
            for (let dy = 0; dy < b.footprint; dy++)
              tiles.push({ x: b.origin.x + dx, y: b.origin.y + dy });
          return tiles;
        }),
      ];
      // A farm parcel the town comes near goes back to grass as a whole, so the
      // margin is a parcel's widest span (10) and its line beyond 8 (04.3).
      const nearTo = (built: { x: number; y: number }[]) => {
        const near = new Set<string>();
        for (const t of built)
          for (let dx = -NEAR; dx <= NEAR; dx++)
            for (let dy = -NEAR; dy <= NEAR; dy++) near.add(`${t.x + dx},${t.y + dy}`);
        return near;
      };
      const reference = land(owner, big);
      for (const count of [5, 25]) {
        const smallCity = generateCity(grown(owner, count), PLACEHOLDER_CATALOG);
        const small = land(owner, smallCity);
        const t = terrainFor(owner);
        const lots = big.ground.filter(
          (g) => g.kind !== "water" && (g.h ?? 0) > t.height(g.x, g.y),
        );
        const near = nearTo([...builtBy(big), ...lots, ...smallCity.roads]);
        let compared = 0;
        for (const [key, tile] of small) {
          const other = reference.get(key);
          if (!other) continue;
          // Water never moves, even under a growing city (park ponds aside).
          if (!near.has(key) || tile.kind === "water")
            expect(tile.kind === "water", key).toBe(other.kind === "water");
          if (near.has(key)) continue;
          compared++;
          expect(tile, key).toEqual(other);
        }
        expect(compared).toBeGreaterThan(300);
      }
    }
  });

  it("builds on terraces, never where the land is too rugged to terrace", () => {
    for (const owner of owners) {
      const t = terrainFor(owner);
      const city = generateCity(grown(owner, 320), PLACEHOLDER_CATALOG);
      const grid = new StreetGrid(owner);
      const levels = levelsFor(t, grid);
      for (const b of city.buildings) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let dx = 0; dx < b.footprint; dx++)
          for (let dy = 0; dy < b.footprint; dy++) {
            const h = t.height(b.origin.x + dx, b.origin.y + dy);
            lo = Math.min(lo, h);
            hi = Math.max(hi, h);
          }
        expect(hi - lo).toBeLessThanOrEqual(TERRACE_RELIEF);
      }
      expect(levels.block(grid.rect({ x: 0, y: 0 })) % LEVEL).toBe(0);
    }
  });

  it("keeps its buildings, their levels and all its streets as it grows", () => {
    for (const owner of ["demo0", "demo3", "demo6"]) {
      const cities = [25, 60, 120].map((n) => generateCity(grown(owner, n), PLACEHOLDER_CATALOG));
      for (let i = 0; i + 1 < cities.length; i++) {
        const [small, big] = [cities[i]!, cities[i + 1]!];
        const heights = (c: CityModel) => new Map(c.ground.map((g) => [`${g.x},${g.y}`, g.h ?? 0]));
        const [hs, hb] = [heights(small), heights(big)];
        const where = new Map(big.buildings.map((b) => [`${b.repoId}:${b.wing}`, b] as const));
        for (const b of small.buildings) {
          const later = where.get(`${b.repoId}:${b.wing}`)!;
          expect(later.origin).toEqual(b.origin);
          expect(later.facing).toBe(b.facing);
          const at = `${b.origin.x},${b.origin.y}`;
          expect(hb.get(at)).toBe(hs.get(at));
        }
        // Every street stays; only stretches of a road out of town give way,
        // where the town has grown over them and its own streets take over.
        const roads = new Set(big.roads.map((r) => `${r.x},${r.y}`));
        const outward = roadsFor(terrainFor(owner));
        // Farm lanes go with their farm when the town reaches it (04.3).
        const lost = small.roads.filter((r) => r.kind !== "lane" && !roads.has(`${r.x},${r.y}`));
        expect(lost.filter((r) => !outward.has(r.x, r.y))).toEqual([]);
        expect(lost.length / small.roads.length).toBeLessThan(0.2);
      }
    }
  });
});
