// How often moving cars overlap each other, measured with the cars' real
// footprints (06.2: the pak128 city cars are longer than the 05.0 ones). For each
// city it samples the traffic over a stretch of time, as the renderer places it
// (seed, lanes and speed of src/renderer/city/life.ts), and counts the share of
// car-samples inside the map whose footprint overlaps another car's.
// Usage: pnpm traffic-overlap [fixture[:owner[:repos]] ...]   (after pnpm pack-assets)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type PackedAssets, createCatalog, withPlaceholders } from "../src/core/assets";
import { generateCity, generateOutskirts } from "../src/core/generation";
import { bridgeTiles, planLife, poseAt } from "../src/core/life/traffic";
import {
  VEHICLE_BODIES,
  VEHICLE_SLOTS,
  vehicleHalfWidth,
  vehicleNose,
  vehicleOf,
} from "../src/core/life/vehicles";
import { parseCityInput } from "../src/core/model";
import { grownInput } from "../src/ui/city/growth";

const packed = JSON.parse(
  readFileSync(join("public", "generated", "assets", "catalog.json"), "utf8"),
) as PackedAssets;
const catalog = createCatalog(withPlaceholders(packed.buildings));

/** As in life.ts. */
const CAR_SPEED = 0.9;
const CAR_LANE = 0.16;
const WALKER_SPEED = 0.3;
const WALKER_LANE = 0.41;
/** A person's radius, in tiles, for meeting a car (06.4). */
const PERSON = 0.06;
/**
 * Footprints in tiles (length, width): the 05.0 box cars, the pak128 city cars
 * all as one, and (null) each vehicle's own body (06.7: buses, motorbikes).
 */
const SIZES: Record<string, readonly [number, number] | null> = {
  "05.0 cars": [0.45, 0.225],
  "06.2 cars": [0.54, 0.24],
  "own bodies": null,
};
/** A car's length and width in tiles, by its planned look, under one of SIZES. */
const bodyOf = (size: readonly [number, number] | null, look: number): [number, number] => {
  if (size) return [size[0], size[1]];
  const b = VEHICLE_BODIES[vehicleOf(look)]!;
  return [b.nose * 2, b.halfWidth * 2];
};
const SECONDS = Number(process.env.SECONDS_SAMPLED ?? 600);
const STEP = 0.25;

const specs = process.argv.slice(2);
for (const spec of specs.length ? specs : ["typical", "medium", "large", "medium:demo3:400"]) {
  const [fixture, owner, repos] = spec.split(":");
  let input = parseCityInput(JSON.parse(readFileSync(join("fixtures", `${fixture}.json`), "utf8")));
  if (owner) input = { ...input, owner };
  if (repos) input = grownInput(input, Number(repos));
  const model = generateCity(input, catalog);
  const { bounds } = model;
  const roads = [...model.roads, ...generateOutskirts(input.owner, model).roads];
  const started = performance.now();
  const plan = planLife(roads, {
    seed: `${bounds.minX},${bounds.minY},${bounds.maxX},${bounds.maxY}:${model.roads.length}`,
    bounds,
    carLooks: VEHICLE_SLOTS.length,
    carNose: vehicleNose,
    carHalfWidth: vehicleHalfWidth,
    walkerLooks: 20,
    bridges: bridgeTiles(model.ground, model.roads),
  });
  const ms = performance.now() - started;
  const line = [
    `${spec.padEnd(22)} ${String(plan.cars.length).padStart(4)} cars ${String(plan.walkers.length).padStart(4)} walkers, planned in ${ms.toFixed(0)} ms`,
  ];
  // People inside a car's footprint (06.4: cars stop for people crossing).
  {
    let met = 0;
    /** By kind of vehicle (06.7). */
    const under: Record<string, number> = {};
    let walkerSamples = 0;
    for (let t = 0; t < SECONDS; t += STEP) {
      const cars = plan.cars.map((r) => poseAt(r, t, CAR_SPEED, CAR_LANE));
      for (const w of plan.walkers) {
        const p = poseAt(w, t, WALKER_SPEED, WALKER_LANE);
        if (
          p.tile.x < bounds.minX ||
          p.tile.x > bounds.maxX ||
          p.tile.y < bounds.minY ||
          p.tile.y > bounds.maxY
        )
          continue;
        walkerSamples++;
        const hit = cars.findIndex((c, i) => {
          const [length, width] = bodyOf(null, plan.cars[i]!.look);
          const ux = c.dx ?? 1;
          const uy = c.dy ?? 0;
          const ex = p.x - c.x;
          const ey = p.y - c.y;
          return (
            Math.abs(ex * ux + ey * uy) < length / 2 + PERSON &&
            Math.abs(-ex * uy + ey * ux) < width / 2 + PERSON
          );
        });
        if (hit >= 0) {
          met++;
          const kind = VEHICLE_BODIES[vehicleOf(plan.cars[hit]!.look)]!.kind;
          under[kind] = (under[kind] ?? 0) + 1;
        }
      }
    }
    const by = Object.entries(under)
      .map(([k, n]) => `${k} ${n}`)
      .join(", ");
    line.push(`people under a car: ${met} of ${walkerSamples} samples${met ? ` (${by})` : ""}`);
  }
  // Cars and people at crossings (06.5). A stop is used if someone passes in
  // front of the car's nose while it stands. A walker is crossing while inside
  // a junction's carriageway (the cross through the tile's middle, off the
  // corner pavements); the wait before a crossing is how long they stood at the
  // kerb just before it, and a crossing is "in front of a car" if a standing
  // car's nose is near them on the way. An abrupt speed change is one of more
  // than a third of full speed between samples.
  {
    let moving = 0;
    let harsh = 0;
    let stops = 0;
    let empty = 0;
    let emptySeconds = 0;
    let crossings = 0;
    let fronted = 0;
    const waits: number[] = [];
    let before = plan.cars.map((r) => poseAt(r, -STEP, CAR_SPEED, CAR_LANE));
    let walkBefore = plan.walkers.map((w) => poseAt(w, -STEP, WALKER_SPEED, WALKER_LANE));
    const speeds = plan.cars.map(() => CAR_SPEED);
    const standing = plan.cars.map(() => null as null | { used: boolean; seconds: number });
    const walking = plan.walkers.map(() => ({
      still: 0,
      wait: 0,
      on: false,
      front: false,
      last: 0,
      at: -9,
    }));
    const roadSet = new Set(roads.map((r) => `${r.x},${r.y}`));
    const junction = (x: number, y: number) =>
      [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ].filter(([dx, dy]) => roadSet.has(`${x + dx!},${y + dy!}`)).length !== 2;
    const seen = (t: { x: number; y: number }) =>
      t.x >= bounds.minX && t.x <= bounds.maxX && t.y >= bounds.minY && t.y <= bounds.maxY;
    for (let t = 0; t < SECONDS; t += STEP) {
      const cars = plan.cars.map((r) => poseAt(r, t, CAR_SPEED, CAR_LANE));
      const people = plan.walkers.map((w) => poseAt(w, t, WALKER_SPEED, WALKER_LANE));
      const noses: { x: number; y: number }[] = [];
      cars.forEach((c, i) => {
        const b = before[i]!;
        const v = Math.hypot(c.x - b.x, c.y - b.y) / STEP;
        const inside = seen(c.tile);
        if (inside) {
          moving++;
          if (v < 2 && Math.abs(v - speeds[i]!) > CAR_SPEED / 3) harsh++;
        }
        speeds[i] = v < 2 ? v : CAR_SPEED;
        const stop = standing[i];
        if (v < 0.02 && inside) {
          const nx = c.x + (c.dx ?? 1) * 0.5;
          const ny = c.y + (c.dy ?? 0) * 0.5;
          noses.push({ x: nx, y: ny });
          const near = people.some((p) => Math.hypot(p.x - nx, p.y - ny) < 0.45);
          if (stop) {
            stop.used ||= near;
            stop.seconds += STEP;
          } else standing[i] = { used: near, seconds: STEP };
        } else if (stop) {
          stops++;
          if (!stop.used) {
            empty++;
            emptySeconds += stop.seconds;
          }
          standing[i] = null;
        }
      });
      people.forEach((p, i) => {
        const w = walking[i]!;
        const b = walkBefore[i]!;
        const still = Math.hypot(p.x - b.x, p.y - b.y) < 0.01;
        const fx = p.x - Math.floor(p.x) - 0.5;
        const fy = p.y - Math.floor(p.y) - 0.5;
        const on =
          seen(p.tile) &&
          junction(p.tile.x, p.tile.y) &&
          Math.min(Math.abs(fx), Math.abs(fy)) < 0.3 &&
          !still;
        if (on && !w.on) {
          w.on = true;
          w.front = false;
          w.wait = t - w.at < 1.5 ? w.last : 0;
        }
        if (w.on) w.front ||= noses.some((n) => Math.hypot(p.x - n.x, p.y - n.y) < 0.45);
        if (!on && w.on && !still) {
          w.on = false;
          crossings++;
          waits.push(w.wait);
          if (w.front) fronted++;
        }
        if (!still && w.still > 0) {
          w.last = w.still;
          w.at = t;
        }
        w.still = still ? w.still + STEP : 0;
      });
      before = cars;
      walkBefore = people;
    }
    waits.sort((a, b) => a - b);
    const mean = waits.reduce((a, b) => a + b, 0) / Math.max(1, waits.length);
    const p95 = waits[Math.floor(waits.length * 0.95)] ?? 0;
    const minutes = SECONDS / 60;
    line.push(
      `stops used ${stops - empty} of ${stops} (empty car-seconds ${(emptySeconds / minutes).toFixed(1)}/min)   crossings ${(crossings / minutes).toFixed(1)}/min, in front of a standing car ${((100 * fronted) / Math.max(1, crossings)).toFixed(0)}%, wait mean ${mean.toFixed(1)} s p95 ${p95.toFixed(1)} s   abrupt speed changes ${((100 * harsh) / Math.max(1, moving)).toFixed(2)}%`,
    );
  }
  for (const [name, size] of Object.entries(SIZES)) {
    let samples = 0;
    let overlapping = 0;
    const kinds: Record<string, number> = {};
    // The longest any two cars stay overlapping, in seconds (06.5).
    let runs = new Map<string, number>();
    let longest = 0;
    for (let t = 0; t < SECONDS; t += STEP) {
      const boxes = plan.cars
        .map((r, id) => ({ ...poseAt(r, t, CAR_SPEED, CAR_LANE), id }))
        .filter(
          (p) =>
            p.tile.x >= bounds.minX &&
            p.tile.x <= bounds.maxX &&
            p.tile.y >= bounds.minY &&
            p.tile.y <= bounds.maxY,
        )
        .map((p) => {
          // The car's footprint as a rectangle turned with it (06.3: through
          // a bend it faces a diagonal): its centre, its axes and half sizes.
          // Poses without a direction (before 06.3) face their heading.
          const step = [
            [1, 0],
            [0, 1],
            [-1, 0],
            [0, -1],
          ][p.heading]!;
          const ux = "dx" in p ? (p as { dx: number }).dx : step[0]!;
          const uy = "dy" in p ? (p as { dy: number }).dy : step[1]!;
          const [length, width] = bodyOf(size, plan.cars[p.id]!.look);
          return { x: p.x, y: p.y, ux, uy, heading: p.heading, id: p.id, length, width };
        });
      const overlaps = (a: (typeof boxes)[number], b: (typeof boxes)[number]) => {
        // Separating axes: the two axes of each rectangle.
        for (const [ax, ay] of [
          [a.ux, a.uy],
          [-a.uy, a.ux],
          [b.ux, b.uy],
          [-b.uy, b.ux],
        ] as const) {
          const extent = (r: typeof a) =>
            (Math.abs(ax * r.ux + ay * r.uy) * r.length) / 2 +
            (Math.abs(ax * -r.uy + ay * r.ux) * r.width) / 2;
          const gap = Math.abs((b.x - a.x) * ax + (b.y - a.y) * ay);
          if (gap >= extent(a) + extent(b)) return false;
        }
        return true;
      };
      samples += boxes.length;
      const next = new Map<string, number>();
      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i]!;
        const hit = boxes.find((b, j) => j !== i && overlaps(a, b));
        if (!hit) continue;
        if (a.id < hit.id) {
          const k = `${a.id},${hit.id}`;
          const run = (runs.get(k) ?? 0) + STEP;
          next.set(k, run);
          longest = Math.max(longest, run);
        }
        overlapping++;
        const kind =
          hit.heading === a.heading
            ? "same"
            : (hit.heading + 2) % 4 === a.heading
              ? "opposite"
              : "crossing";
        kinds[kind] = (kinds[kind] ?? 0) + 1;
      }
      runs = next;
    }
    line.push(
      `${name}: longest ${longest.toFixed(2)} s, ${((100 * overlapping) / Math.max(1, samples)).toFixed(2)}% overlapping (${Object.entries(
        kinds,
      )
        .map(([k, n]) => `${k} ${n}`)
        .join(", ")})`,
    );
  }
  console.log(line.join("   "));
}
