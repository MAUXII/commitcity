import { describe, expect, it } from "vitest";
import edgeCases from "../../../fixtures/edge-cases.json";
import large from "../../../fixtures/large.json";
import medium from "../../../fixtures/medium.json";
import tiny from "../../../fixtures/tiny.json";
import typical from "../../../fixtures/typical.json";
import { PLACEHOLDER_CATALOG, PLACEHOLDER_MANIFESTS, createCatalog } from "@/core/assets";
import { type CityInput, type CityModel, parseCityInput } from "@/core/model";
import { hash53 } from "@/core/random";
import { GENERATOR_VERSION } from "@/core/version";
import { generateCity, repeatRadii } from "./city";
import { findCollisions } from "./invariants";

const FIXTURES: Record<string, CityInput> = {
  tiny: parseCityInput(tiny),
  typical: parseCityInput(typical),
  medium: parseCityInput(medium),
  large: parseCityInput(large),
  "edge-cases": parseCityInput(edgeCases),
};

/** A compact, reviewable snapshot: every building, counts, and a digest of the rest. */
function summary(model: CityModel) {
  return {
    generatorVersion: model.generatorVersion,
    catalogVersion: model.catalogVersion,
    bounds: model.bounds,
    counts: {
      ground: model.ground.length,
      dirt: model.ground.filter((g) => g.kind === "dirt").length,
      roads: model.roads.length,
      buildings: model.buildings.length,
      decorations: model.decorations.length,
    },
    digest: hash53(JSON.stringify(model)).toString(16),
    buildings: model.buildings.map(
      (b) =>
        `${b.repoId} ${b.manifestId} @${b.origin.x},${b.origin.y} level ${b.level} facing ${b.facing}` +
        `${b.variant === "abandoned" ? " abandoned" : ""}${b.isAnnex ? " annex" : ""}`,
    ),
  };
}

describe("generateCity", () => {
  it.each(Object.keys(FIXTURES))("has no colliding occupants (%s)", (name) => {
    expect(findCollisions(generateCity(FIXTURES[name]!, PLACEHOLDER_CATALOG))).toEqual([]);
  });

  it.each(Object.keys(FIXTURES))("is deterministic and matches its snapshot (%s)", (name) => {
    const model = generateCity(FIXTURES[name]!, PLACEHOLDER_CATALOG);
    expect(generateCity(FIXTURES[name]!, PLACEHOLDER_CATALOG)).toEqual(model);
    expect(summary(model)).toMatchSnapshot();
  });

  it("parks each lorry at a bay level with the street its cab faces (04.5)", () => {
    for (const input of Object.values(FIXTURES)) {
      const model = generateCity(input, PLACEHOLDER_CATALOG);
      const roads = new Map(model.roads.map((r) => [`${r.x},${r.y}`, r]));
      const ground = new Map(model.ground.map((g) => [`${g.x},${g.y}`, g]));
      for (const d of model.decorations.filter((d) => d.kind === "lorry")) {
        const [sx, sy] = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ][d.side!]!;
        const r = roads.get(`${d.x + sx!},${d.y + sy!}`);
        expect(r).toBeDefined();
        expect(ground.get(`${d.x},${d.y}`)!.kind).toBe("yard");
        expect(r!.h ?? 0).toBe(ground.get(`${d.x},${d.y}`)!.h ?? 0);
      }
    }
  });

  it("puts front steps on a street's pavement below a house a level up (04.5)", () => {
    let total = 0;
    for (const input of Object.values(FIXTURES)) {
      const model = generateCity(input, PLACEHOLDER_CATALOG);
      const roads = new Map(model.roads.map((r) => [`${r.x},${r.y}`, r]));
      const ground = new Map(model.ground.map((g) => [`${g.x},${g.y}`, g]));
      const built = new Set<string>();
      for (const b of model.buildings)
        for (let dx = 0; dx < b.footprint; dx++)
          for (let dy = 0; dy < b.footprint; dy++)
            built.add(`${b.origin.x + dx},${b.origin.y + dy}`);
      for (const d of model.decorations.filter((d) => d.kind === "front-steps")) {
        total++;
        const r = roads.get(`${d.x},${d.y}`)!;
        expect(r).toBeDefined();
        const [sx, sy] = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ][d.side!]!;
        const house = `${d.x + sx!},${d.y + sy!}`;
        expect(built.has(house)).toBe(true);
        expect((ground.get(house)!.h ?? 0) - (r.h ?? 0)).toBe(8);
      }
    }
    expect(total).toBeGreaterThan(0);
  });

  it("lays each driveway between a house and its street, along the street's normal (04.4)", () => {
    let total = 0;
    for (const input of Object.values(FIXTURES)) {
      const model = generateCity(input, PLACEHOLDER_CATALOG);
      const roads = new Set(model.roads.map((r) => `${r.x},${r.y}`));
      const built = new Set<string>();
      for (const b of model.buildings)
        for (let dx = 0; dx < b.footprint; dx++)
          for (let dy = 0; dy < b.footprint; dy++)
            built.add(`${b.origin.x + dx},${b.origin.y + dy}`);
      for (const d of model.decorations.filter((d) => d.kind === "driveway")) {
        total++;
        const [ax, ay] = d.axis === 0 ? [1, 0] : [0, 1];
        // A road at one end of the strip, and a building beside it across the axis.
        expect(roads.has(`${d.x + ax},${d.y + ay}`) || roads.has(`${d.x - ax},${d.y - ay}`)).toBe(
          true,
        );
        expect(built.has(`${d.x + ay},${d.y + ax}`) || built.has(`${d.x - ay},${d.y - ax}`)).toBe(
          true,
        );
        expect(built.has(`${d.x},${d.y}`)).toBe(false);
        // Level with the street it opens onto: no wall between car and asphalt.
        const front = model.roads.find(
          (r) => (r.x === d.x + ax && r.y === d.y + ay) || (r.x === d.x - ax && r.y === d.y - ay),
        )!;
        const at = model.ground.find((g) => g.x === d.x && g.y === d.y)!;
        expect(front.h ?? 0).toBe(at.h ?? 0);
        // The street is level on both sides of that tile too, so no wall face
        // crosses the entrance.
        for (const s of [-1, 1]) {
          const side = model.roads.find(
            (r) => r.x === front.x + s * ay && r.y === front.y + s * ax,
          );
          if (side) expect(side.h ?? 0).toBe(front.h ?? 0);
        }
      }
    }
    expect(total).toBeGreaterThan(0);
  });

  it("never sets a bridge's deck against a crossing, bend or end at another height (04.4)", () => {
    for (const input of Object.values(FIXTURES)) {
      const model = generateCity(input, PLACEHOLDER_CATALOG);
      const at = new Map(model.roads.map((r) => [`${r.x},${r.y}`, r]));
      const water = new Set(
        model.ground.filter((g) => g.kind === "water").map((g) => `${g.x},${g.y}`),
      );
      const isRoad = (x: number, y: number) => at.has(`${x},${y}`);
      const straight = (x: number, y: number) =>
        (isRoad(x + 1, y) && isRoad(x - 1, y) && !isRoad(x, y + 1) && !isRoad(x, y - 1)) ||
        (isRoad(x, y + 1) && isRoad(x, y - 1) && !isRoad(x + 1, y) && !isRoad(x - 1, y));
      for (const deck of model.roads.filter((r) => water.has(`${r.x},${r.y}`)))
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const n = at.get(`${deck.x + dx},${deck.y + dy}`);
          if (!n || water.has(`${n.x},${n.y}`) || straight(n.x, n.y)) continue;
          expect(n.h ?? 0).toBe(deck.h ?? 0);
        }
    }
  });

  it("keeps the tile past a dead-end street clear of plants (04.4)", () => {
    for (const input of Object.values(FIXTURES)) {
      const model = generateCity(input, PLACEHOLDER_CATALOG);
      const roads = new Map(model.roads.map((r) => [`${r.x},${r.y}`, r.kind ?? "street"]));
      // Plants only: garden boundaries and driveways belong to the lots beside.
      const decorated = new Set(
        model.decorations
          .filter((d) => d.edge === undefined && d.axis === undefined && d.kind !== "patio")
          .map((d) => `${d.x},${d.y}`),
      );
      for (const r of model.roads) {
        const kind = r.kind ?? "street";
        if (kind !== "street" && kind !== "residential") continue;
        const links = (
          [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const
        ).filter(([dx, dy]) => roads.has(`${r.x + dx},${r.y + dy}`));
        if (links.length !== 1) continue;
        const [dx, dy] = links[0]!;
        for (const [back, side] of [
          [1, 0],
          [1, 1],
          [1, -1],
          [0, 1],
          [0, -1],
        ] as const) {
          const t = `${r.x - dx * back + dy * side},${r.y - dy * back + dx * side}`;
          if (!roads.has(t)) expect(decorated.has(t), t).toBe(false);
        }
      }
    }
  });

  it("stamps the generator and catalog versions", () => {
    const model = generateCity(FIXTURES.tiny!, PLACEHOLDER_CATALOG);
    expect(model.generatorVersion).toBe(GENERATOR_VERSION);
    expect(model.catalogVersion).toBe(PLACEHOLDER_CATALOG.version);
  });

  it("covers every road and building with ground", () => {
    const model = generateCity(FIXTURES.medium!, PLACEHOLDER_CATALOG);
    const ground = new Set(model.ground.map((g) => `${g.x},${g.y}`));
    for (const r of model.roads) expect(ground.has(`${r.x},${r.y}`)).toBe(true);
    for (const b of model.buildings) expect(ground.has(`${b.origin.x},${b.origin.y}`)).toBe(true);
  });

  it("keeps existing buildings and decorations when a newer repository is added", () => {
    const input = FIXTURES.medium!;
    const before = generateCity(input, PLACEHOLDER_CATALOG);
    const after = generateCity(
      {
        ...input,
        repos: [
          ...input.repos,
          { ...input.repos[0]!, id: "R_new", createdAt: "2026-09-30T00:00:00Z" },
        ],
      },
      PLACEHOLDER_CATALOG,
    );
    for (const building of before.buildings) expect(after.buildings).toContainEqual(building);
    // Nature only gives way where the new building or its road now stands, where
    // downtown has paved around it, and as the woods draw back a little from it.
    const added = after.buildings.find((b) => b.repoId === "R_new")!;
    const taken = new Set(after.roads.map((r) => `${r.x},${r.y}`));
    const paved = new Set(
      before.ground.filter((g) => g.kind === "pavement").map((g) => `${g.x},${g.y}`),
    );
    for (const g of after.ground)
      if (g.kind === "pavement" && !paved.has(`${g.x},${g.y}`)) taken.add(`${g.x},${g.y}`);
    const reach = 3;
    for (let dx = -reach; dx < added.footprint + reach; dx++)
      for (let dy = -reach; dy < added.footprint + reach; dy++)
        taken.add(`${added.origin.x + dx},${added.origin.y + dy}`);
    // Garden boundaries move as the new house takes its share of the block.
    for (const decoration of before.decorations)
      if (decoration.edge === undefined && !taken.has(`${decoration.x},${decoration.y}`))
        expect(after.decorations).toContainEqual(decoration);
  });

  it("turns some blocks of a large city into parks, but not a village", () => {
    const parks = (model: CityModel) =>
      new Set(model.decorations.filter((d) => d.repoId.startsWith("park:")).map((d) => d.repoId));
    expect(parks(generateCity(FIXTURES.large!, PLACEHOLDER_CATALOG)).size).toBeGreaterThan(0);
    expect(parks(generateCity(FIXTURES.tiny!, PLACEHOLDER_CATALOG)).size).toBe(0);
  });

  it("paves downtown in a city, but not in a village", () => {
    const paved = (model: CityModel) => model.ground.filter((g) => g.kind === "pavement");
    const tiny = generateCity(FIXTURES.tiny!, PLACEHOLDER_CATALOG);
    expect(paved(tiny)).toEqual([]);
    for (const input of [FIXTURES.medium!, FIXTURES.large!]) {
      const model = generateCity(input, PLACEHOLDER_CATALOG);
      // Pavement beside buildings, not only park plazas.
      const lots = new Set(
        model.buildings.flatMap((b) =>
          [-1, b.footprint].flatMap((d) => [
            `${b.origin.x + d},${b.origin.y}`,
            `${b.origin.x},${b.origin.y + d}`,
          ]),
        ),
      );
      expect(paved(model).filter((g) => lots.has(`${g.x},${g.y}`)).length).toBeGreaterThan(0);
      // Nothing wild grows on pavement: street trees only, some of them flowering.
      const pavement = new Set(paved(model).map((g) => `${g.x},${g.y}`));
      const onPavement = model.decorations.filter(
        (d) => d.repoId === "nature" && pavement.has(`${d.x},${d.y}`),
      );
      expect(onPavement.every((d) => d.kind === "tree" || d.kind === "blossom")).toBe(true);
    }
    // (A comparison of medium and large pavement used to stand here; it held only
    // through the plazas of whichever parks the large city had, so 04.3 dropped
    // it. Downtown paving round lots is checked above for both.)
  });

  it("grows wings beside the main building of a busy repository", () => {
    const input = FIXTURES.medium!;
    const model = generateCity(input, PLACEHOLDER_CATALOG);
    for (const repo of input.repos) {
      const parts = model.buildings.filter((b) => b.repoId === repo.id);
      const wings = repo.isFork ? 0 : Math.min(3, Math.floor((repo.commitCount ?? 0) / 300));
      expect(parts.length).toBe(1 + wings);
      const main = parts.find((b) => !b.wing)!;
      for (const w of parts.filter((b) => b.wing)) {
        expect(w.footprint).toBe(Math.max(1, main.footprint - 1));
        expect(w.family).toBe(main.family);
      }
    }
    expect(model.buildings.some((b) => b.wing)).toBe(true);
  });

  it("builds a house for every month with contributions", () => {
    const input = FIXTURES.typical!;
    const model = generateCity(input, PLACEHOLDER_CATALOG);
    const houses = model.buildings.filter((b) => b.repoId.startsWith("month:"));
    const active = input.activity!.filter((m) => m.contributions > 0);
    expect(houses.map((h) => h.repoId).sort()).toEqual(active.map((m) => `month:${m.month}`));
    expect(houses.every((h) => h.family === "residential")).toBe(true);
    // Far more buildings than repositories.
    expect(model.buildings.length).toBeGreaterThan(2 * input.repos.length);
    // Without the calendar, the same account is only its repositories.
    const bare = generateCity({ ...input, activity: undefined }, PLACEHOLDER_CATALOG);
    expect(bare.buildings.some((b) => b.repoId.startsWith("month:"))).toBe(false);
  });

  it("keeps every building in place when a new month of contributions comes in", () => {
    const input = FIXTURES.typical!;
    const before = generateCity(input, PLACEHOLDER_CATALOG);
    const after = generateCity(
      {
        ...input,
        activity: [
          ...input.activity!,
          { month: "2026-10", contributions: 30, privateContributions: 10 },
        ],
      },
      PLACEHOLDER_CATALOG,
    );
    for (const building of before.buildings) expect(after.buildings).toContainEqual(building);
    expect(after.buildings).toHaveLength(before.buildings.length + 1);
  });

  it("builds a village (a hamlet of houses) for a handful of repositories", () => {
    const model = generateCity(FIXTURES.tiny!, PLACEHOLDER_CATALOG);
    expect(model.buildings.map((b) => b.family)).toEqual(["village", "village"]);
    // The two houses face each other across the main street.
    const [a, b] = model.buildings;
    expect(a!.facing).toBe(1);
    expect(b!.facing).toBe(3);
  });

  it("joins every road into one network", () => {
    for (const input of Object.values(FIXTURES)) {
      const roads = generateCity(input, PLACEHOLDER_CATALOG).roads;
      const keys = new Set(roads.map((r) => `${r.x},${r.y}`));
      const seen = new Set<string>();
      const queue = roads.slice(0, 1).map((r) => `${r.x},${r.y}`);
      for (const k of queue) seen.add(k);
      for (let i = 0; i < queue.length; i++) {
        const [x, y] = queue[i]!.split(",").map(Number) as [number, number];
        for (const n of [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`])
          if (keys.has(n) && !seen.has(n)) {
            seen.add(n);
            queue.push(n);
          }
      }
      expect(seen.size).toBe(keys.size);
    }
  });

  it("grows woods away from the city, not beside its streets", () => {
    const TREES = new Set(["tree", "pine", "birch", "autumn"]);
    for (const input of [FIXTURES.medium!, FIXTURES.large!]) {
      const model = generateCity(input, PLACEHOLDER_CATALOG);
      const trees = new Set(
        model.decorations.filter((d) => TREES.has(d.kind)).map((d) => `${d.x},${d.y}`),
      );
      const roads = model.roads.map((r) => [r.x, r.y] as const);
      const gap = (x: number, y: number) =>
        Math.min(...roads.map(([rx, ry]) => Math.abs(rx - x) + Math.abs(ry - y)));
      const share = (tiles: [number, number][]) =>
        tiles.filter(([x, y]) => trees.has(`${x},${y}`)).length / tiles.length;
      // The countryside also holds farmland, meadows and clearings, so woods cover
      // only part of its land, but far more of it than of the land along the streets.
      const far: [number, number][] = [];
      const street: [number, number][] = [];
      const xs = model.ground.map((t) => t.x);
      const ys = model.ground.map((t) => t.y);
      const [minX, maxX, minY, maxY] = [
        Math.min(...xs),
        Math.max(...xs),
        Math.min(...ys),
        Math.max(...ys),
      ];
      // The land beyond the map's edge (outskirts.ts) carries on from it.
      const inner = (x: number, y: number) => Math.min(x - minX, maxX - x, y - minY, maxY - y) >= 8;
      for (const t of model.ground) {
        if (t.kind === "water") continue;
        const g = gap(t.x, t.y);
        if (g >= 6 && inner(t.x, t.y)) far.push([t.x, t.y]);
        else if (g <= 1) street.push([t.x, t.y]);
      }
      // The medium town's square (07.2) widens its map over lake shore and
      // fields: about 16% of its far land is wooded, against 2% by the streets.
      expect(share(far)).toBeGreaterThan(0.15);
      expect(share(street)).toBeLessThan(0.1);
    }
  });

  it("stands every building against a road, facing it", () => {
    for (const input of Object.values(FIXTURES)) {
      const model = generateCity(input, PLACEHOLDER_CATALOG);
      const roads = new Set(model.roads.map((r) => `${r.x},${r.y}`));
      for (const b of model.buildings) {
        const { x, y } = b.origin;
        const f = b.footprint;
        const front =
          b.facing === 0
            ? { x: x + f, y }
            : b.facing === 1
              ? { x, y: y + f }
              : b.facing === 2
                ? { x: x - 1, y }
                : { x, y: y - 1 };
        expect(roads.has(`${front.x},${front.y}`)).toBe(true);
      }
    }
  });

  it("never repeats a drawing right next door", () => {
    // Zoning packs the core with tall modern buildings, and a building in a
    // block two deep touches up to four others (both sides, behind and
    // diagonally behind), so five drawings per kind are needed for all of them
    // to differ.
    const catalog = createCatalog(
      ["a", "b", "c", "d", "e"].flatMap((name) =>
        PLACEHOLDER_MANIFESTS.map((m) => ({ ...m, id: `${m.id}-${name}` })),
      ),
    );
    const model = generateCity(FIXTURES.large!, catalog);
    for (const [i, a] of model.buildings.entries()) {
      for (const b of model.buildings.slice(i + 1)) {
        const touching =
          a.origin.x <= b.origin.x + b.footprint &&
          b.origin.x <= a.origin.x + a.footprint &&
          a.origin.y <= b.origin.y + b.footprint &&
          b.origin.y <= a.origin.y + a.footprint;
        if (touching && a.footprint === b.footprint) expect(a.manifestId).not.toBe(b.manifestId);
      }
    }
  });

  it("spreads the models of big buildings across the skyline", () => {
    // Six models per family and size, ids shaped like the real ones: family-model-….
    const catalog = createCatalog(
      [1, 2, 3, 4, 5, 6].flatMap((k) =>
        PLACEHOLDER_MANIFESTS.map((m) => ({ ...m, id: `${m.family}-m${k}-${m.id}` })),
      ),
    );
    const model = generateCity(FIXTURES.large!, catalog);
    const big = model.buildings.filter((b) => b.footprint >= 3);
    const modelOf = (id: string) => id.split("-").slice(0, 2).join("-");
    let close = 0;
    for (const [i, a] of big.entries())
      for (const b of big.slice(i + 1)) {
        const gap = Math.max(
          0,
          b.origin.x - (a.origin.x + a.footprint),
          a.origin.x - (b.origin.x + b.footprint),
          b.origin.y - (a.origin.y + a.footprint),
          a.origin.y - (b.origin.y + b.footprint),
        );
        if (gap < 10 && a.family === b.family && a.footprint === b.footprint)
          if (modelOf(a.manifestId) === modelOf(b.manifestId)) close++;
      }
    expect(big.length).toBeGreaterThan(20);
    // Within 10 tiles a model repeats only when all six are already close by:
    // at most 7 pairs here. Neighbourhoods (districts.ts) draw a quarter from
    // one family, so six models per family run out sooner than in a mixed city;
    // the real catalogue has far more.
    expect(close).toBeLessThanOrEqual(7);
  });

  it("counts repeats of big buildings further out than of houses (06.1)", () => {
    const house = repeatRadii(1, false);
    const mid = repeatRadii(2, false);
    const big = repeatRadii(3, false);
    for (const k of ["designRadius", "modelRadius", "lookalikeRadius"] as const) {
      expect(mid[k]).toBe(house[k] * 1.5);
      expect(big[k]).toBeGreaterThan(mid[k]);
    }
    expect(repeatRadii(4, false)).toEqual(big);
    expect(repeatRadii(1, true).modelRadius).toBeGreaterThan(house.modelRadius);
  });

  it("never puts a building or decoration on water, and roads only as short straight bridges", () => {
    for (const input of Object.values(FIXTURES)) {
      const model = generateCity(input, PLACEHOLDER_CATALOG);
      const water = new Set(
        model.ground.filter((g) => g.kind === "water").map((g) => `${g.x},${g.y}`),
      );
      const roads = new Set(model.roads.map((r) => `${r.x},${r.y}`));
      for (const d of model.decorations) expect(water.has(`${d.x},${d.y}`)).toBe(false);
      for (const r of model.roads) {
        if (!water.has(`${r.x},${r.y}`)) continue;
        // A bridge: a straight deck, short, raised over the water.
        expect(r.h ?? 0).toBeGreaterThan(0);
        const along = [
          [1, 0],
          [0, 1],
        ].filter(
          ([dx, dy]) =>
            roads.has(`${r.x + dx!},${r.y + dy!}`) || roads.has(`${r.x - dx!},${r.y - dy!}`),
        );
        expect(along.length).toBeGreaterThan(0);
        let run = 0;
        for (const [dx, dy] of along.slice(0, 1))
          for (let i = -8; i <= 8; i++)
            if (
              water.has(`${r.x + i * dx!},${r.y + i * dy!}`) &&
              roads.has(`${r.x + i * dx!},${r.y + i * dy!}`)
            )
              run++;
        expect(run).toBeLessThanOrEqual(8);
      }
      for (const b of model.buildings)
        for (let dx = 0; dx < b.footprint; dx++)
          for (let dy = 0; dy < b.footprint; dy++)
            expect(water.has(`${b.origin.x + dx},${b.origin.y + dy}`)).toBe(false);
    }
  });

  // The budget is per tile of the map: the 10 464 tiles (96 × 109) this fixture
  // covered up to generator version 20. Since version 21 the city follows its
  // valley and the map is larger, so the budget grows with it while the cost
  // per tile stays the same as before (docs/visual-reviews/04.1.md).
  //
  // It is counted in runs of a fixed piece of plain JavaScript (`yardstick`),
  // timed just before and after each generation, not in milliseconds: a busy
  // CI machine, with the other test files running at the same time, slowed
  // generation from about 50 ms to 90–150 ms and failed the old 50 ms budget
  // with no change to generation at all, while the yardstick slowed down with
  // it. The median of seven runs, in yardsticks, was 1.6–1.85 on an idle
  // laptop and 1.85–2.1 with every core busy; the budget, 1.7 per 10 464 tiles
  // (2.9 here), keeps the 1.7 times headroom the 50 ms budget had on that
  // laptop, so a real slowdown of generation still fails it.
  it("generates the 320-repository fixture within 1.7 yardsticks per 10 464 tiles of map", () => {
    const input = FIXTURES.large!;
    let model = generateCity(input, PLACEHOLDER_CATALOG);
    for (let i = 0; i < 2; i++) {
      model = generateCity(input, PLACEHOLDER_CATALOG);
      yardstick();
    }
    const ratios: number[] = [];
    const times: number[] = [];
    for (let i = 0; i < 7; i++) {
      let start = performance.now();
      yardstick();
      const before = performance.now() - start;
      start = performance.now();
      generateCity(input, PLACEHOLDER_CATALOG);
      const time = performance.now() - start;
      start = performance.now();
      yardstick();
      const after = performance.now() - start;
      times.push(time);
      ratios.push(time / ((before + after) / 2));
    }
    ratios.sort((a, b) => a - b);
    const { minX, minY, maxX, maxY } = model.bounds;
    const tiles = (maxX - minX + 1) * (maxY - minY + 1);
    expect(
      ratios[3],
      `runs: ${times.map((t) => t.toFixed(1)).join(", ")} ms; in yardsticks: ${ratios.map((r) => r.toFixed(2)).join(", ")}`,
    ).toBeLessThan((1.7 * tiles) / 10_464);
  });

  it("changes only a minority of buildings when a manifest is added", () => {
    const input = FIXTURES.large!;
    const before = generateCity(input, PLACEHOLDER_CATALOG);
    const added = {
      ...PLACEHOLDER_MANIFESTS[0]!,
      id: "new-brick-office",
      family: "brick" as const,
      footprint: 2 as const,
    };
    const after = generateCity(input, createCatalog([...PLACEHOLDER_MANIFESTS, added]));

    const changed = before.buildings
      .map((b, i) => ({ b, now: after.buildings[i]! }))
      .filter(({ b, now }) => b.manifestId !== now.manifestId);
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.length / before.buildings.length).toBeLessThan(0.5);
    // Only buildings drawn as the kind the new manifest fits can switch, and only to it.
    const drawn = new Map(PLACEHOLDER_MANIFESTS.map((m) => [m.id, m]));
    for (const { b, now } of changed) {
      expect(drawn.get(b.manifestId)).toMatchObject({ family: "brick", footprint: 2 });
      expect(now.manifestId).toBe("new-brick-office");
    }
    // Everything except the manifest choice stays put.
    expect(after.buildings.map((b) => ({ ...b, manifestId: "" }))).toEqual(
      before.buildings.map((b) => ({ ...b, manifestId: "" })),
    );
  });

  it("gives each junction to the most important road that meets it", () => {
    const rank = { lane: -1, track: 0, rural: 1, residential: 2, street: 3, avenue: 4 };
    let junctions = 0;
    for (const owner of ["demo0", "demo1", "demo7", "large-dev"])
      for (const n of [5, 8, 80]) {
        const input = { ...FIXTURES.large!, owner, repos: FIXTURES.large!.repos.slice(0, n) };
        const model = generateCity(input, PLACEHOLDER_CATALOG);
        const kindAt = new Map(model.roads.map((r) => [`${r.x},${r.y}`, r.kind ?? "street"]));
        for (const r of model.roads) {
          const around = [
            [1, 0],
            [0, 1],
            [-1, 0],
            [0, -1],
          ].flatMap(([dx, dy]) => kindAt.get(`${r.x + dx!},${r.y + dy!}`) ?? []);
          if (around.length < 3) continue;
          junctions++;
          const own = rank[r.kind ?? "street"];
          expect(
            around.every((k) => rank[k] <= own),
            `${owner} ${n} at ${r.x},${r.y}`,
          ).toBe(true);
        }
      }
    expect(junctions).toBeGreaterThan(20);
  });

  it("builds an empty city for an account with no repositories", () => {
    const model = generateCity({ ...FIXTURES.tiny!, repos: [] }, PLACEHOLDER_CATALOG);
    expect(model.buildings).toEqual([]);
    // Only the farms' lanes (04.3).
    expect(model.roads.filter((r) => r.kind !== "lane")).toEqual([]);
    expect(model.ground.length).toBeGreaterThan(0);
  });
});

/**
 * A fixed amount of plain JavaScript work of the kinds generation does (a
 * typed array filled and sorted, a Map keyed by strings, small objects), about
 * 30 ms on a laptop: a measure of how fast this machine runs right now.
 */
function yardstick(): number {
  let total = 0;
  // Three rounds, so a single pause of the machine weighs less.
  for (let round = 0; round < 3; round++) total += yardstickRound(round);
  return total;
}

function yardstickRound(seed: number): number {
  let x = 12345 + seed;
  const values = new Float64Array(60_000);
  for (let i = 0; i < values.length; i++) values[i] = x = (x * 48271) % 2147483647;
  values.sort();
  const map = new Map<string, { x: number; y: number }>();
  for (let i = 0; i < 40_000; i++)
    map.set(`${i % 211},${(i * 7) % 197}`, { x: i, y: values[i % values.length]! });
  let sum = 0;
  for (const v of map.values()) sum += v.x;
  return sum + values[100]!;
}
