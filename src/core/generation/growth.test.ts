import { describe, expect, it } from "vitest";
import large from "../../../fixtures/large.json";
import { PLACEHOLDER_CATALOG } from "@/core/assets";
import { type CityInput, type CityModel, parseCityInput } from "@/core/model";
import { generateCity } from "./city";
import { archetypeOf } from "./geography";
import { StreetGrid } from "./grid";
import { growthFor } from "./growth";
import { levelsFor } from "./levels";
import { townSquare } from "./parks";
import { roadsFor } from "./routes";
import { blockAt } from "./spiral";
import { terrainFor } from "./terrain";

// Milestone 04.1: the town grows from its main street over the terrain, not as
// a square spiral (growth.ts, docs/ARCHITECTURE.md §6.11).

const owners = ["demo0", "demo1", "demo2", "demo3", "demo4", "demo6", "demo7"];
const SIZES = [5, 25, 50, 100, 200, 400];

/**
 * The same account with `count` repositories, oldest first; past the fixture's
 * last one, copies of earlier ones every three days (as the dev page's
 * `grownInput`), with the months of activity up to the last one.
 */
function grown(owner: string, count: number): CityInput {
  const input = parseCityInput(large);
  const repos = [...input.repos].sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0,
  );
  const lag = repos.length;
  while (repos.length < count) {
    const source = repos[repos.length - lag]!;
    const last = Date.parse(repos[repos.length - 1]!.createdAt);
    const createdAt = new Date(last + 3 * 86_400_000).toISOString().replace(/\.\d+Z$/, "Z");
    const n = repos.length;
    repos.push({ ...source, id: `${source.id}~${n}`, name: `${source.name}-${n}`, createdAt });
  }
  const kept = repos.slice(0, count);
  const until = kept[kept.length - 1]!.createdAt.slice(0, 7);
  return {
    ...input,
    owner,
    repos: kept,
    activity: input.activity?.filter((m) => m.month <= until),
  };
}

const growthOf = (owner: string) => {
  const terrain = terrainFor(owner);
  const grid = new StreetGrid(owner);
  return growthFor(terrain, grid, levelsFor(terrain, grid), roadsFor(terrain));
};

const cities = new Map<string, CityModel>();
const city = (owner: string, n: number) => {
  const k = `${owner}:${n}`;
  let c = cities.get(k);
  if (!c) {
    c = generateCity(grown(owner, n), PLACEHOLDER_CATALOG);
    cities.set(k, c);
  }
  return c;
};

const tiles = (b: CityModel["buildings"][number]) => {
  const out: string[] = [];
  for (let dx = 0; dx < b.footprint; dx++)
    for (let dy = 0; dy < b.footprint; dy++) out.push(`${b.origin.x + dx},${b.origin.y + dy}`);
  return out;
};

describe("growth order", () => {
  it("starts with the two blocks of the main street and never visits a block twice", () => {
    for (const owner of owners) {
      const g = growthOf(owner);
      expect(g.at(0).block).toEqual({ x: 0, y: 0 });
      expect(g.at(1).block).toEqual({ x: 0, y: 1 });
      const seen = new Set<string>();
      for (let k = 0; k < 300; k++) {
        const { block } = g.at(k);
        const key = `${block.x},${block.y}`;
        expect(seen.has(key), `${owner} block ${k}`).toBe(false);
        seen.add(key);
      }
    }
  });

  it("grows each centre outward from blocks it already has", () => {
    for (const owner of owners) {
      const g = growthOf(owner);
      const taken = new Map<string, number>();
      const hearts = new Set<number>();
      for (let k = 0; k < 300; k++) {
        const { block, nucleus } = g.at(k);
        const beside = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => taken.get(`${block.x + dx!},${block.y + dy!}`) === nucleus);
        // The town's two first blocks and each satellite's first block are its heart.
        if (k > 1 && !hearts.has(nucleus) && nucleus > 0) hearts.add(nucleus);
        else if (k > 1) expect(beside, `${owner} block ${k}`).toBe(true);
        taken.set(`${block.x},${block.y}`, nucleus);
      }
    }
  });

  it("is the same order however far it is asked for", () => {
    const owner = "demo6";
    const far = growthOf(owner).at(250);
    // A fresh terrain cache, asked in a different order.
    const again = growthOf(owner);
    expect(again.at(250)).toEqual(far);
    for (let k = 0; k < 250; k++) expect(again.at(k)).toEqual(growthOf(owner).at(k));
  });

  it("is not a square: built blocks fill well under their bounding box", () => {
    for (const owner of owners) {
      const g = growthOf(owner);
      const built: { x: number; y: number }[] = [];
      for (let k = 0; built.length < 60; k++) {
        const b = g.at(k);
        if (b.use === "build" && b.nucleus === 0) built.push(b.block);
      }
      const w = Math.max(...built.map((b) => b.x)) - Math.min(...built.map((b) => b.x)) + 1;
      const h = Math.max(...built.map((b) => b.y)) - Math.min(...built.map((b) => b.y)) + 1;
      expect(built.length / (w * h), owner).toBeLessThan(0.8);
      // A square spiral fills its box.
      const spiral = Array.from({ length: 60 }, (_, k) => blockAt(k));
      const sw = Math.max(...spiral.map((b) => b.x)) - Math.min(...spiral.map((b) => b.x)) + 1;
      const sh = Math.max(...spiral.map((b) => b.y)) - Math.min(...spiral.map((b) => b.y)) + 1;
      expect(60 / (sw * sh)).toBeGreaterThan(0.8);
    }
  });

  it("builds a waterfront town along the coast", () => {
    // Coast and cape accounts: buildings stand nearer the water than they would
    // in a town of the same size grown as a square.
    const coastal = ["demo4", "demo6", "demo8", "demo10"].filter((o) =>
      ["coast", "cape"].includes(archetypeOf(o)),
    );
    expect(coastal.length).toBeGreaterThan(1);
    for (const owner of coastal) {
      const terrain = terrainFor(owner);
      const grid = new StreetGrid(owner);
      const g = growthOf(owner);
      // Blocks with the sea within 12 tiles of their centre.
      const near = (blocks: { x: number; y: number }[]) =>
        blocks.filter((b) => {
          const r = grid.rect(b);
          const cx = r.x + (r.w >> 1);
          const cy = r.y + (r.h >> 1);
          for (let dy = -12; dy <= 12; dy += 2)
            for (let dx = -12; dx <= 12; dx += 2) if (terrain.water(cx + dx, cy + dy)) return true;
          return false;
        }).length;
      const organic: { x: number; y: number }[] = [];
      for (let k = 0; organic.length < 40; k++)
        if (g.at(k).use === "build") organic.push(g.at(k).block);
      const square: { x: number; y: number }[] = [];
      for (let k = 0; square.length < 40; k++) {
        const r = grid.rect(blockAt(k));
        if (terrain.areaBuildable(r)) square.push(blockAt(k));
      }
      expect(near(organic), owner).toBeGreaterThan(near(square));
    }
  });
});

describe("a city growing from 5 to 400 repositories", () => {
  it("founds satellite villages only once the town is large", () => {
    let large = 0;
    for (const owner of owners) {
      const g = growthOf(owner);
      const satellites = (c: CityModel) => {
        // Blocks holding buildings, found by the block their first tile is in.
        const grid = new StreetGrid(owner);
        const index = new Map<string, number>();
        for (let k = 0; k < 400; k++) {
          const r = grid.rect(g.at(k).block);
          for (let dx = 0; dx < r.w; dx++)
            for (let dy = 0; dy < r.h; dy++) index.set(`${r.x + dx},${r.y + dy}`, g.at(k).nucleus);
        }
        return c.buildings.filter((b) => (index.get(`${b.origin.x},${b.origin.y}`) ?? 0) > 0)
          .length;
      };
      expect(satellites(city(owner, 25)), owner).toBe(0);
      if (satellites(city(owner, 400)) > 0) large++;
    }
    expect(large).toBeGreaterThanOrEqual(4);
  });

  it("keeps every building where it stood as it grows", () => {
    for (const owner of owners) {
      for (let i = 0; i + 1 < SIZES.length; i++) {
        const small = city(owner, SIZES[i]!);
        const big = city(owner, SIZES[i + 1]!);
        const where = new Map(big.buildings.map((b) => [`${b.repoId}:${b.wing}`, b] as const));
        for (const b of small.buildings) {
          const later = where.get(`${b.repoId}:${b.wing}`)!;
          expect(later.origin, `${owner} ${SIZES[i]}`).toEqual(b.origin);
        }
      }
    }
  });

  it("ends no road just short of another one", () => {
    // Round 2 of the 04.1 review: a road stopped in the grass a tile from the
    // next road. A dead end is fine where a road leaves the map or serves its
    // own block, never within two tiles of a road it does not lead to.
    for (const owner of owners)
      for (const n of SIZES) {
        const c = city(owner, n);
        // Farm lanes are private access (04.3): they end at the farm.
        const keys = new Set(c.roads.filter((r) => r.kind !== "lane").map((r) => `${r.x},${r.y}`));
        const near = (x: number, y: number, reach: number) => {
          const seen = new Set([`${x},${y}`]);
          const queue: [number, number][] = [[x, y]];
          for (let i = 0; i < queue.length; i++) {
            const [qx, qy] = queue[i]!;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ] as const) {
              const k = `${qx + dx},${qy + dy}`;
              if (seen.has(k) || !keys.has(k)) continue;
              if (Math.abs(qx + dx - x) > reach || Math.abs(qy + dy - y) > reach) continue;
              seen.add(k);
              queue.push([qx + dx, qy + dy]);
            }
          }
          return seen;
        };
        for (const r of c.roads) {
          if (r.kind === "lane") continue;
          const ends = [
            `${r.x + 1},${r.y}`,
            `${r.x - 1},${r.y}`,
            `${r.x},${r.y + 1}`,
            `${r.x},${r.y - 1}`,
          ];
          if (ends.filter((k) => keys.has(k)).length !== 1) continue;
          // A divided avenue's carriageways run on past the map's edge (04.3).
          const b = c.bounds;
          if (r.x === b.minX || r.x === b.maxX || r.y === b.minY || r.y === b.maxY) continue;
          const linked = near(r.x, r.y, 4);
          for (let dy = -2; dy <= 2; dy++)
            for (let dx = -2; dx <= 2; dx++) {
              const k = `${r.x + dx},${r.y + dy}`;
              expect(!keys.has(k) || linked.has(k), `${owner} ${n} at ${r.x},${r.y}`).toBe(true);
            }
        }
      }
  });

  it("joins every road into one network, every building facing a road, no junction beside another", () => {
    for (const owner of owners)
      for (const n of SIZES) {
        const c = city(owner, n);
        const keys = new Set(c.roads.map((r) => `${r.x},${r.y}`));
        const seen = new Set<string>();
        // A farm lane may run off the map to a road out there (04.3).
        const b = c.bounds;
        const queue = c.roads
          .filter(
            (r, i) =>
              i === 0 ||
              (r.kind === "lane" &&
                (r.x === b.minX || r.x === b.maxX || r.y === b.minY || r.y === b.maxY)),
          )
          .map((r) => `${r.x},${r.y}`);
        for (const k of queue) seen.add(k);
        for (let i = 0; i < queue.length; i++) {
          const [x, y] = queue[i]!.split(",").map(Number) as [number, number];
          for (const m of [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`])
            if (keys.has(m) && !seen.has(m)) {
              seen.add(m);
              queue.push(m);
            }
        }
        expect(seen.size, `${owner} ${n}`).toBe(keys.size);
        for (const b of c.buildings) {
          const { x, y } = b.origin;
          const f = b.footprint;
          const front = [`${x + f},${y}`, `${x},${y + f}`, `${x - 1},${y}`, `${x},${y - 1}`][
            b.facing
          ]!;
          expect(keys.has(front), `${owner} ${n} ${b.repoId}`).toBe(true);
        }
        // A farm lane meeting a road is a gate, not a junction (04.3).
        const streets = new Set(
          c.roads.filter((r) => r.kind !== "lane").map((r) => `${r.x},${r.y}`),
        );
        const degree = (x: number, y: number) =>
          [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`].filter((k) =>
            streets.has(k),
          ).length;
        // A divided avenue's fork is a solid block of avenue (04.3).
        const avenue = new Set(
          c.roads.filter((r) => r.kind === "avenue").map((r) => `${r.x},${r.y}`),
        );
        for (const r of c.roads) {
          if (r.kind === "lane" || degree(r.x, r.y) < 3) continue;
          for (const [dx, dy] of [
            [1, 0],
            [0, 1],
          ] as const)
            if (
              streets.has(`${r.x + dx},${r.y + dy}`) &&
              !(avenue.has(`${r.x},${r.y}`) && avenue.has(`${r.x + dx},${r.y + dy}`))
            )
              expect(degree(r.x + dx, r.y + dy), `${owner} ${n} at ${r.x},${r.y}`).toBeLessThan(3);
        }
        // No building stands on a road.
        const built = new Set(c.buildings.flatMap(tiles));
        expect(c.roads.filter((r) => built.has(`${r.x},${r.y}`))).toEqual([]);
      }
  });

  it("leaves no scraps of fields: a farmed parcel is a whole field or not farmed at all", () => {
    for (const owner of owners)
      for (const n of [100, 400]) {
        const c = city(owner, n);
        const terrain = terrainFor(owner);
        const { parcels } = terrain;
        const highways = roadsFor(terrain);
        const ground = new Map(c.ground.map((g) => [`${g.x},${g.y}`, g.kind]));
        const yards = new Set(
          c.decorations
            .filter((d) => d.kind === "farmstead" || d.kind === "farmhouse")
            .flatMap((d) =>
              Array.from({ length: (d.size ?? 1) ** 2 }, (_, i) => {
                const size = d.size ?? 1;
                return `${d.x + (i % size)},${d.y + Math.floor(i / size)}`;
              }),
            ),
        );
        const checked = new Set<string>();
        for (const g of c.ground) {
          if (g.kind !== "field") continue;
          const p = parcels.at(g.x, g.y);
          const id = `${p.col},${p.row}`;
          if (checked.has(id)) continue;
          checked.add(id);
          const r = parcels.rect(p.col, p.row);
          let open = 0;
          let fields = 0;
          for (let dx = 0; dx < r.w; dx++)
            for (let dy = 0; dy < r.h; dy++) {
              const k = `${r.x + dx},${r.y + dy}`;
              const kind = ground.get(k);
              if (kind === undefined || yards.has(k)) continue;
              // Water and roads out of town may cross a field.
              if (terrain.waterDistance(r.x + dx, r.y + dy) <= 2) continue;
              if (highways.near(r.x + dx, r.y + dy, 1)) continue;
              open++;
              if (kind === "field") fields++;
            }
          if (open === 0) continue;
          expect(fields / open, `${owner} ${n} parcel ${id}`).toBeGreaterThanOrEqual(0.75);
        }
      }
  });

  it("divides the avenue of a large city with a planted median, never a small town's (04.3)", () => {
    const dividedIn = (c: CityModel) => {
      const kind = new Map(c.roads.map((r) => [`${r.x},${r.y}`, r.kind ?? "street"]));
      const lawn = new Set(c.ground.filter((g) => g.kind === "lawn").map((g) => `${g.x},${g.y}`));
      let n = 0;
      for (const r of c.roads) {
        if (r.kind !== "avenue") continue;
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ] as const)
          if (
            kind.get(`${r.x + 2 * dx},${r.y + 2 * dy}`) === "avenue" &&
            lawn.has(`${r.x + dx},${r.y + dy}`)
          )
            n++;
      }
      return n;
    };
    let large = 0;
    for (const owner of owners) {
      expect(dividedIn(city(owner, 50)), owner).toBe(0);
      if (dividedIn(city(owner, 400)) >= 12) large++;
    }
    expect(large).toBeGreaterThanOrEqual(3);
  });

  it("leaves no country road ending in the open (04.3)", () => {
    for (const owner of owners)
      for (const n of SIZES) {
        const c = city(owner, n);
        const keys = new Set(c.roads.map((r) => `${r.x},${r.y}`));
        const built = new Set(c.buildings.flatMap(tiles));
        const b = c.bounds;
        for (const r of c.roads) {
          if (r.kind !== "rural" && r.kind !== "track" && r.kind !== "avenue") continue;
          if (r.x === b.minX || r.x === b.maxX || r.y === b.minY || r.y === b.maxY) continue;
          const degree = [
            [1, 0],
            [0, 1],
            [-1, 0],
            [0, -1],
          ].filter(([dx, dy]) => keys.has(`${r.x + dx!},${r.y + dy!}`)).length;
          if (degree > 1) continue;
          let housed = false;
          for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++)
              if (built.has(`${r.x + dx},${r.y + dy}`)) housed = true;
          expect(housed, `${owner} ${n} at ${r.x},${r.y}`).toBe(true);
        }
      }
  });

  it("gives every farm a lane or a road at its gate (04.3)", () => {
    let farms = 0;
    let reached = 0;
    for (const owner of owners) {
      const c = city(owner, 100);
      const ground = new Map(c.ground.map((g) => [`${g.x},${g.y}`, g.kind]));
      const roads = new Set(c.roads.map((r) => `${r.x},${r.y}`));
      for (const d of c.decorations) {
        if (d.kind !== "farmhouse" && d.kind !== "farmstead") continue;
        const size = d.size ?? 1;
        let inside = true;
        let gate = false;
        for (let i = -1; i <= size; i++)
          for (let j = -1; j <= size; j++) {
            const k = `${d.x + i},${d.y + j}`;
            if (!ground.has(k)) inside = false;
            const edge = i === -1 || j === -1 || i === size || j === size;
            if (edge && (roads.has(k) || ground.get(k) === "dirt")) gate = true;
          }
        if (!inside) continue;
        farms++;
        if (gate) reached++;
      }
    }
    expect(farms).toBeGreaterThanOrEqual(15);
    expect(reached / farms).toBeGreaterThanOrEqual(0.95);
  });

  it("runs the roads out of town straight, with hardly a jog (04.3)", () => {
    let jogs = 0;
    for (const owner of owners) {
      const tiles = roadsFor(terrainFor(owner)).tiles;
      let moves = "";
      for (let i = 1; i < tiles.length; i++) {
        const dx = tiles[i]!.x - tiles[i - 1]!.x;
        const dy = tiles[i]!.y - tiles[i - 1]!.y;
        moves +=
          Math.abs(dx) + Math.abs(dy) !== 1 ? "|" : dx ? (dx > 0 ? "E" : "W") : dy > 0 ? "S" : "N";
      }
      for (const route of moves.split("|")) {
        const runs = route.match(/(.)\1*/g) ?? [];
        for (let i = 1; i + 1 < runs.length; i++)
          if (runs[i]!.length <= 4 && runs[i - 1]![0] === runs[i + 1]![0]) jogs++;
      }
    }
    expect(jogs).toBeLessThanOrEqual(2);
  });
});

describe("town square", () => {
  const squareOf = (owner: string) => {
    const g = growthOf(owner);
    const grid = new StreetGrid(owner);
    return townSquare((k) => ({
      use: g.at(k).use,
      block: g.at(k).block,
      rect: grid.rect(g.at(k).block),
    }));
  };

  it("keeps a block beside the main street for a square", () => {
    for (const owner of owners) {
      const square = squareOf(owner);
      expect(square).toBeDefined();
      const g = growthOf(owner);
      const at = g.at(square!.index).block;
      const touches = [g.at(0).block, g.at(1).block].some(
        (h) => Math.abs(h.x - at.x) + Math.abs(h.y - at.y) === 1,
      );
      expect(touches).toBe(true);
    }
  });

  it("moves no building when the square opens or is laid out (07.2 review, P2-05)", () => {
    // Every size from a hamlet to past the square's change from common to
    // square, one repository at a time, for owners whose square changes early.
    for (const owner of ["demo0", "demo4"]) {
      let before = city(owner, 6);
      for (let n = 7; n <= 60; n++) {
        const after = city(owner, n);
        const where = new Map(after.buildings.map((b) => [`${b.repoId}:${b.wing}`, b] as const));
        for (const b of before.buildings) {
          const later = where.get(`${b.repoId}:${b.wing}`)!;
          expect([later.origin, later.facing, later.footprint], `${owner} ${n}`).toEqual([
            b.origin,
            b.facing,
            b.footprint,
          ]);
        }
        before = after;
      }
    }
  });

  it("gives a small town its square and keeps it as the town grows", () => {
    for (const owner of owners) {
      const id = `park:${squareOf(owner)!.index}`;
      const of = (n: number) =>
        city(owner, n)
          .decorations.filter((d) => d.repoId === id)
          .map((d) => JSON.stringify(d))
          .sort();
      expect(of(5)).toEqual([]);
      // A village green at first, laid out as the square once the town has
      // grown round it, and from then on the same at every size.
      for (const n of [25, 50]) expect(of(n).length).toBeGreaterThan(0);
      const square = of(100);
      expect(square.length).toBeGreaterThan(0);
      for (const n of [200, 400]) expect(of(n)).toEqual(square);
    }
  });
});
