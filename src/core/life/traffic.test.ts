import { describe, expect, it } from "vitest";
import medium from "../../../fixtures/medium.json";
import { PLACEHOLDER_CATALOG } from "@/core/assets";
import { generateCity } from "@/core/generation/city";
import { parseCityInput } from "@/core/model";
import { buildRenderList, depthSlots, screenToWorld, surfaceHeight, TILE_32 } from "@/core/view";
import {
  CAR_LANE,
  CAR_ROADS,
  CAR_SPEED,
  TRAFFIC_PERIOD,
  WALKER_LANE,
  WALKER_SPEED,
  WALK_ROADS,
  octantOf,
  planLife,
  poseAt,
} from "./traffic";

const model = generateCity(parseCityInput(medium), PLACEHOLDER_CATALOG);
const options = { seed: "medium", bounds: model.bounds, carLooks: 8, walkerLooks: 6 };
const plan = planLife(model.roads, options);
const roadAt = new Map(model.roads.map((r) => [`${r.x},${r.y}`, r.kind ?? "street"]));

describe("planLife", () => {
  it("is deterministic", () => {
    expect(planLife(model.roads, options)).toEqual(plan);
  });

  it("puts cars on paved roads and walkers on streets with pavements", () => {
    expect(plan.cars.length).toBeGreaterThan(5);
    expect(plan.walkers.length).toBeGreaterThan(5);
    for (const r of plan.cars)
      for (const t of r.tiles) expect(CAR_ROADS.has(roadAt.get(`${t.x},${t.y}`)!)).toBe(true);
    for (const r of plan.walkers)
      for (const t of r.tiles) expect(WALK_ROADS.has(roadAt.get(`${t.x},${t.y}`)!)).toBe(true);
  });

  it("makes loops of neighbouring tiles", () => {
    for (const r of [...plan.cars, ...plan.walkers]) {
      const n = r.tiles.length;
      for (let i = 0; i < n; i++) {
        const a = r.tiles[i]!;
        const b = r.tiles[(i + 1) % n]!;
        expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);
      }
    }
  });

  it("does not depend on the order of the roads", () => {
    expect(planLife([...model.roads].reverse(), options)).toEqual(plan);
  });
});

describe("poseAt", () => {
  it("moves continuously and stays on its route's tiles", () => {
    for (const route of plan.cars.slice(0, 20)) {
      let last = poseAt(route, 0, 1, 0.16);
      for (let t = 0.05; t < 30; t += 0.05) {
        const p = poseAt(route, t, 1, 0.16);
        expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(0.2);
        expect(Math.floor(p.x)).toBe(p.tile.x);
        expect(Math.floor(p.y)).toBe(p.tile.y);
        last = p;
      }
    }
  });

  it("repeats the traffic every period, waits included", () => {
    for (const route of plan.cars) {
      expect(TRAFFIC_PERIOD % route.clock![route.tiles.length]!).toBe(0);
      for (const t of [3, 77.5, 1000]) {
        const a = poseAt(route, t, 0.9, 0.16);
        const b = poseAt(route, t + TRAFFIC_PERIOD / 0.9, 0.9, 0.16);
        expect(b.x).toBeCloseTo(a.x, 3);
        expect(b.y).toBeCloseTo(a.y, 3);
      }
    }
  });

  it("keeps to the right of the road", () => {
    // Straight along +x through tile (0, 0): the right is +y.
    const route = { tiles: [-1, 0, 1, 2].map((x) => ({ x, y: 0 })), phase: 0, look: 0 };
    const p = poseAt(route, 1.5, 1, 0.16);
    expect(p.heading).toBe(0);
    expect(p.x).toBeCloseTo(0.5);
    expect(p.y).toBeCloseTo(0.66);
  });

  it("cuts a long body's left bend in toward the corner, on time (06.7)", () => {
    // East into tile (0, 0), then north (−y) out of it: a left turn round the corner (0, 0).
    const tiles = [
      { x: -1, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: -1 },
    ];
    const plain = poseAt({ tiles, phase: 0, look: 0 }, 1.5, 1, CAR_LANE);
    const long = poseAt({ tiles, phase: 0, look: 0, hug: 0.1 }, 1.5, 1, CAR_LANE);
    expect(Math.hypot(plain.x, plain.y)).toBeCloseTo(0.5 + CAR_LANE);
    expect(Math.hypot(long.x, long.y)).toBeCloseTo(0.5 + CAR_LANE - 0.1);
    expect([long.dx, long.dy]).toEqual([plain.dx, plain.dy]);
    // In and out of the bend on the lane, as before.
    for (const t of [1, 2]) {
      const p = poseAt({ tiles, phase: 0, look: 0, hug: 0.1 }, t, 1, CAR_LANE);
      const q = poseAt({ tiles, phase: 0, look: 0 }, t, 1, CAR_LANE);
      expect(p.x).toBeCloseTo(q.x);
      expect(p.y).toBeCloseTo(q.y);
    }
  });

  it("has longer bodies cut their left bends further (06.7)", () => {
    const long = planLife(model.roads, {
      ...options,
      carNose: (look) => (look % 2 ? 0.42 : 0.27),
      carHalfWidth: (look) => (look % 2 ? 0.14 : 0.12),
    });
    const hugs = (odd: number) =>
      new Set(long.cars.filter((r) => r.look % 2 === odd).map((r) => r.hug ?? 0));
    const [everyday, bus] = [[...hugs(0)], [...hugs(1)]];
    expect(everyday).toHaveLength(1);
    expect(bus).toHaveLength(1);
    expect(bus[0]).toBeGreaterThan(everyday[0]! + 0.05);
    expect(bus[0]).toBeLessThan(0.15);
  });

  it("swings through a bend on the diagonal (06.3)", () => {
    // East into tile (0, 0), then south (+y) out of it: a right turn.
    const route = {
      tiles: [
        { x: -1, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: 1 },
      ],
      phase: 0,
      look: 0,
    };
    const facings: number[] = [];
    let last = poseAt(route, 1, 1, 0.16);
    for (let t = 1; t < 2; t += 0.01) {
      const p = poseAt(route, t, 1, 0.16);
      expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(0.02);
      expect(Math.hypot(p.dx, p.dy)).toBeCloseTo(1);
      if (facings.at(-1) !== p.facing) facings.push(p.facing);
      last = p;
    }
    // Straight, diagonal (+x+y), then straight down the new road; never back.
    expect(facings).toEqual([0, 1, 2]);
  });

  it("turns round through both diagonals at a dead end", () => {
    const route = {
      tiles: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      phase: 0,
      look: 0,
    };
    const facings: number[] = [];
    for (let t = 1; t < 2; t += 0.01) {
      const p = poseAt(route, t, 1, 0.16);
      if (facings.at(-1) !== p.facing) facings.push(p.facing);
    }
    // East, then round to the left (north is −y) and back west: 0, 7, 6, 5, 4.
    expect(facings).toEqual([0, 7, 6, 5, 4]);
  });
});

describe("people crossing the road (06.4)", () => {
  it("never puts anyone in front of or under a moving car", () => {
    let near = 0;
    let crossings = 0;
    for (let t = 0; t < 400; t += 0.25) {
      const cars = plan.cars.map((r) => poseAt(r, t, CAR_SPEED, CAR_LANE));
      for (const w of plan.walkers) {
        const p = poseAt(w, t, WALKER_SPEED, WALKER_LANE);
        const lx = p.x - p.tile.x - 0.5;
        const ly = p.y - p.tile.y - 0.5;
        if (
          Math.max(Math.abs(lx), Math.abs(ly)) < 0.45 &&
          Math.min(Math.abs(lx), Math.abs(ly)) < 0.3
        )
          crossings++;
        for (const c of cars) {
          const ex = p.x - c.x;
          const ey = p.y - c.y;
          // A car's body (06.2 sizes) and a person's width.
          if (Math.abs(ex * c.dx + ey * c.dy) < 0.33 && Math.abs(ey * c.dx - ex * c.dy) < 0.18)
            near++;
        }
      }
    }
    expect(crossings).toBeGreaterThan(0);
    expect(near).toBe(0);
  });

  it("walks round a junction's far corner square to the roads, not across it on the slant", () => {
    // East into tile (0, 0), then north (−y) out of it: a left turn on foot.
    const route = {
      tiles: [
        { x: -1, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: -1 },
      ],
      phase: 0,
      look: 0,
      foot: true,
    };
    const headings = new Set<number>();
    for (let t = 1.01; t < 1 + 1 + 2 * WALKER_LANE - 0.01; t += 0.01) {
      const p = poseAt(route, t, 1, WALKER_LANE);
      if (p.tile.x !== 0 || p.tile.y !== 0) continue;
      // Always on one of the two lines along the pavements' edges.
      const onFirst = Math.abs(p.y - (0.5 + WALKER_LANE)) < 1e-6;
      const onSecond = Math.abs(p.x - (0.5 + WALKER_LANE)) < 1e-6;
      expect(onFirst || onSecond).toBe(true);
      headings.add(p.heading);
    }
    expect([...headings].sort()).toEqual([0, 3]);
  });

  it("keeps the walkers on the traffic's period", () => {
    for (const route of plan.walkers) {
      if (!route.clock) continue;
      const n = route.tiles.length;
      expect(((TRAFFIC_PERIOD * WALKER_SPEED) / CAR_SPEED) % route.clock[n]!).toBeCloseTo(0, 6);
      const a = poseAt(route, 50, WALKER_SPEED, WALKER_LANE);
      const b = poseAt(route, 50 + TRAFFIC_PERIOD / CAR_SPEED, WALKER_SPEED, WALKER_LANE);
      expect(b.x).toBeCloseTo(a.x, 3);
      expect(b.y).toBeCloseTo(a.y, 3);
    }
  });
});

describe("cars changing speed (06.5)", () => {
  it("brakes into a stop and pulls away gradually", () => {
    let stops = 0;
    const dt = 0.1;
    for (const route of plan.cars) {
      const n = route.tiles.length;
      // Not through a dead end's U-turn, whose curve is not drawn at an even pace.
      const uturns = new Set(
        route.tiles
          .filter((_, i) => {
            const a = route.tiles[(i - 1 + n) % n]!;
            const b = route.tiles[(i + 1) % n]!;
            return a.x === b.x && a.y === b.y;
          })
          .map((t) => `${t.x},${t.y}`),
      );
      const seconds = route.clock![n]! / CAR_SPEED;
      let a = poseAt(route, 0, CAR_SPEED, CAR_LANE);
      let b = poseAt(route, dt, CAR_SPEED, CAR_LANE);
      for (let t = 2 * dt; t < seconds; t += dt) {
        const c = poseAt(route, t, CAR_SPEED, CAR_LANE);
        const v0 = Math.hypot(b.x - a.x, b.y - a.y) / dt;
        const v1 = Math.hypot(c.x - b.x, c.y - b.y) / dt;
        const near = [a, b, c].some((p) => uturns.has(`${p.tile.x},${p.tile.y}`));
        // Never more than a fifth of full speed gained or lost in a tenth of a second.
        if (!near) expect(Math.abs(v1 - v0)).toBeLessThan(CAR_SPEED / 5);
        if (v1 < 0.01 && v0 >= 0.01) stops++;
        a = b;
        b = c;
      }
    }
    expect(stops).toBeGreaterThan(0);
  });

  it("stops for people only at junctions people walk through, a couple per car", () => {
    const walked = new Set(plan.walkers.flatMap((w) => w.tiles.map((t) => `${t.x},${t.y}`)));
    let stops = 0;
    let empty = 0;
    for (const route of plan.cars) {
      const n = route.tiles.length;
      const long = route.waits!.map((w, i) => (w >= 4 ? i : -1)).filter((i) => i >= 0);
      expect(long.length).toBeLessThanOrEqual(2);
      for (const i of long) {
        const c = route.tiles[(i + 1) % n]!;
        stops++;
        if (!walked.has(`${c.x},${c.y}`)) empty++;
      }
    }
    // 08.0: a walker whose first loop would keep it at a kerb for over a
    // minute takes another, even if a crossing a car stops at is then left
    // with no one going over it (here 3 of 23 stops).
    expect(stops).toBeGreaterThan(20);
    expect(empty / stops).toBeLessThanOrEqual(0.15);
  });
});

describe("octantOf", () => {
  it("keeps the straight drawing for a fork's gentle swing", () => {
    expect(octantOf(1, 0.5)).toBe(0);
    expect(octantOf(-0.5, -1)).toBe(6);
    expect(octantOf(1, 1)).toBe(1);
    expect(octantOf(-1, 1)).toBe(3);
    expect(octantOf(1, -1)).toBe(7);
  });
});

describe("depthSlots", () => {
  it("puts road tiles after what stands behind them, with few conflicts", () => {
    for (const orientation of [0, 1, 2, 3] as const) {
      const list = buildRenderList(model, orientation, TILE_32);
      const slots = depthSlots(list.objects.map((o) => o.footprint));
      let conflicts = 0;
      for (const r of list.roads) {
        const x = (r.screenX / 16 + r.screenY / 8) / 2;
        const y = (r.screenY / 8 - r.screenX / 16) / 2;
        const slot = slots(Math.round(x), Math.round(y));
        expect(slot.index).toBeGreaterThanOrEqual(0);
        expect(slot.index).toBeLessThanOrEqual(list.objects.length);
        conflicts += slot.conflicts;
      }
      expect(conflicts).toBeLessThan(list.roads.length * 0.02);
    }
  });
});

describe("skyAt", () => {
  it("is plain daylight at noon and dark with lights at midnight", async () => {
    const { skyAt } = await import("./sky");
    expect(skyAt(12)).toEqual({ tint: [1, 1, 1], lights: 0 });
    expect(skyAt(0).lights).toBe(1);
    expect(skyAt(24)).toEqual(skyAt(0));
    expect(skyAt(-1)).toEqual(skyAt(23));
    const dusk = skyAt(19);
    expect(dusk.lights).toBeGreaterThan(0);
    expect(dusk.lights).toBeLessThan(1);
  });

  it("keeps the streets quiet at night and busy by day", async () => {
    const { activityAt } = await import("./sky");
    expect(activityAt(3).cars).toBeLessThan(0.3);
    expect(activityAt(3).people).toBeLessThan(0.15);
    expect(activityAt(12).cars).toBeGreaterThan(0.8);
    expect(activityAt(12).people).toBe(1);
    expect(activityAt(27)).toEqual(activityAt(3));
  });
});

describe("planLife on a divided avenue", () => {
  it("keeps cars off the verges of a fork and drives over the bridge", async () => {
    const large = (await import("../../../fixtures/large.json")).default;
    const { generateOutskirts } = await import("@/core/generation");
    const { forkPiece } = await import("@/core/view");
    const input = { ...parseCityInput(large), owner: "demo7" };
    const m = generateCity(input, PLACEHOLDER_CATALOG);
    const roads = [...m.roads, ...generateOutskirts("demo7", m).roads];
    const p = planLife(roads, { ...options, bounds: m.bounds });
    const paved = new Set(
      roads.filter((r) => CAR_ROADS.has(r.kind ?? "street")).map((r) => `${r.x},${r.y}`),
    );
    const kinds = new Map(roads.map((r) => [`${r.x},${r.y}`, r.kind]));
    let forks = 0;
    for (const r of p.cars)
      for (const t of r.tiles) {
        const f = forkPiece(t, paved, kinds);
        if (!f) continue;
        forks++;
        expect(f.lane === 1 || f.row === 2).toBe(true);
      }
    expect(forks).toBeGreaterThan(0);

    // Through the widening a car follows its carriageway's drawn centre line
    // (road-forks.ts), in its lane: never out on the median's grass.
    const ease = (s: number) => {
      const t = Math.min(1, Math.max(0, s / 3));
      return t * t * (3 - 2 * t);
    };
    const step = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const;
    let passes = 0;
    for (const r of p.cars)
      for (const pass of r.forks ?? []) {
        passes++;
        const [dx, dy] = step[pass.side]!;
        const [qx, qy] = step[(pass.side + 1) % 4]!;
        for (let t = 0; t < 3000; t += 0.5) {
          const q = poseAt(r, t, 0.9, 0.16);
          const s = (q.x - pass.x) * dx + (q.y - pass.y) * dy;
          if (s < 0 || s > 3) continue;
          const across = (q.x - pass.x) * qx + (q.y - pass.y) * qy;
          // The same loop may cross the strip again elsewhere, on another road.
          if (Math.abs(across) > 2) continue;
          const inside = Math.min(Math.abs(across - ease(s)), Math.abs(across + ease(s)));
          expect(inside).toBeLessThanOrEqual(0.17);
        }
      }
    expect(passes).toBeGreaterThan(0);
  });
});

describe("movement fixes (08.0)", () => {
  /** Over a whole period: the longest a walker stands in one place, in seconds. */
  const longestStand = (route: (typeof plan.walkers)[number]) => {
    let longest = 0;
    let still = 0;
    let last = poseAt(route, 0, WALKER_SPEED, WALKER_LANE);
    const step = 0.5;
    const period = (TRAFFIC_PERIOD / CAR_SPEED) * 1.01;
    for (let t = step; t < period; t += step) {
      const p = poseAt(route, t, WALKER_SPEED, WALKER_LANE);
      still = Math.hypot(p.x - last.x, p.y - last.y) < 1e-6 ? still + step : 0;
      longest = Math.max(longest, still);
      last = p;
    }
    return longest;
  };

  it("never leaves a walker standing in one place for minutes", () => {
    // Before 08.0 the time a walker's trip had left over was all spent on one
    // tile: every walker stood still for 7 to 10 minutes once a period.
    // Now the longest is a wait at a busy kerb for a gap in the traffic.
    for (const route of plan.walkers) expect(longestStand(route)).toBeLessThan(120);
  });

  it("shows a waiting walker standing, not walking on the spot", () => {
    let standing = 0;
    for (const route of plan.walkers.slice(0, 10))
      for (let t = 0; t < 600; t += 0.5) {
        const a = poseAt(route, t, WALKER_SPEED, WALKER_LANE);
        const b = poseAt(route, t + 0.25, WALKER_SPEED, WALKER_LANE);
        const moved = Math.hypot(a.x - b.x, a.y - b.y) > 1e-6;
        // Still on both sides of the step: flagged as standing.
        if (!moved && a.still && b.still) standing++;
        if (moved) expect(a.still && b.still).not.toBe(true);
      }
    expect(standing).toBeGreaterThan(0);
  });

  it("keeps people off bridges, whose decks have no pavement", () => {
    const bridges = new Set(["3,30", "3,31", "3,32"]);
    // A street over the water (such a deck sits between two streets).
    const roads = model.roads.map((r) =>
      bridges.has(`${r.x},${r.y}`) ? { ...r, kind: undefined } : r,
    );
    const p = planLife(roads, { ...options, bridges });
    for (const r of p.walkers)
      for (const t of r.tiles) expect(bridges.has(`${t.x},${t.y}`)).toBe(false);
  });

  it("moves cars a steady amount every frame, with no jumps", () => {
    const frame = 1 / 60;
    for (const route of plan.cars.slice(0, 30)) {
      let last = poseAt(route, 0, CAR_SPEED, CAR_LANE);
      for (let t = frame; t < 60; t += frame) {
        const p = poseAt(route, t, CAR_SPEED, CAR_LANE);
        expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThanOrEqual(CAR_SPEED * frame * 1.6);
        last = p;
      }
    }
  });

  it("draws someone on a raised road after that road's own tile (its cap)", () => {
    // A house behind, the raised road tile drawn again among the objects, a
    // parapet on the same tile and a house in front, in draw order.
    const footprints = [
      { x: 1, y: 2, size: 1 },
      { x: 2, y: 2, size: 1 },
      { x: 2, y: 2, size: 1 },
      { x: 3, y: 2, size: 1 },
    ];
    const cap = [false, true, false, false];
    // Before 08.0 a car there went before its own road's cap, which hid it.
    expect(depthSlots(footprints)(2, 2).index).toBe(1);
    expect(depthSlots(footprints, cap)(2, 2).index).toBe(2);
  });

  it("keeps cars on the road surface, rising and falling smoothly on slopes and bridges", async () => {
    // demo7 has bridges and ramps; heights as the renderer takes them, from
    // each road tile's corners, where the car is at every 1/60 s.
    const large = (await import("../../../fixtures/large.json")).default;
    const { generateOutskirts } = await import("@/core/generation");
    const m = generateCity({ ...parseCityInput(large), owner: "demo7" }, PLACEHOLDER_CATALOG);
    const around = generateOutskirts("demo7", m);
    const roads = [...m.roads, ...around.roads];
    const list = buildRenderList(m, 0, TILE_32, around);
    const corners = new Map<string, [number, number, number, number] | null>();
    for (const r of list.roads) {
      const v = screenToWorld({ x: r.screenX, y: r.screenY }, TILE_32);
      corners.set(`${Math.round(v.x)},${Math.round(v.y)}`, r.corners ?? null);
    }
    const heightAt = (x: number, y: number) => {
      const c = corners.get(`${Math.floor(x)},${Math.floor(y)}`);
      return c ? surfaceHeight(c, x - Math.floor(x), y - Math.floor(y)) : 0;
    };
    const p = planLife(roads, { ...options, bounds: m.bounds });
    const frame = 1 / 60;
    let climbing = 0;
    for (const route of p.cars) {
      let last = poseAt(route, 0, CAR_SPEED, CAR_LANE);
      let h0 = heightAt(last.x, last.y);
      for (let t = frame; t < 120; t += frame) {
        const q = poseAt(route, t, CAR_SPEED, CAR_LANE);
        const h = heightAt(q.x, q.y);
        // Steepest road: one 4 px height step over a tile at 0.9 tiles a second.
        expect(Math.abs(h - h0)).toBeLessThanOrEqual(0.2);
        if (Math.abs(h - h0) > 1e-3) climbing++;
        h0 = h;
        last = q;
      }
    }
    expect(climbing).toBeGreaterThan(0);
  });
});
