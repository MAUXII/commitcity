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
import { planLife, poseAt } from "../src/core/life/traffic";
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
/** Footprints in tiles (length, width): the 05.0 box cars and the pak128 city cars. */
const SIZES = { "05.0 cars": [0.45, 0.225], "06.2 cars": [0.54, 0.24] } as const;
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
    carLooks: 16,
    walkerLooks: 20,
  });
  const ms = performance.now() - started;
  const line = [
    `${spec.padEnd(22)} ${String(plan.cars.length).padStart(4)} cars ${String(plan.walkers.length).padStart(4)} walkers, planned in ${ms.toFixed(0)} ms`,
  ];
  // People inside a car's footprint (06.4: cars stop for people crossing).
  {
    const [length, width] = SIZES["06.2 cars"];
    let met = 0;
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
        const hit = cars.some((c) => {
          const ux = c.dx ?? 1;
          const uy = c.dy ?? 0;
          const ex = p.x - c.x;
          const ey = p.y - c.y;
          return (
            Math.abs(ex * ux + ey * uy) < length / 2 + PERSON &&
            Math.abs(-ex * uy + ey * ux) < width / 2 + PERSON
          );
        });
        if (hit) met++;
      }
    }
    line.push(`people under a car: ${met} of ${walkerSamples} samples`);
  }
  // Stops with nobody crossing in front of the car, and how hard cars brake
  // (06.5): a stop counts as used if someone passes in front of the car's nose
  // while it stands; an abrupt change is a speed change between samples of
  // over a third of full speed.
  {
    let moving = 0;
    let harsh = 0;
    let stops = 0;
    let empty = 0;
    let before = plan.cars.map((r) => poseAt(r, -STEP, CAR_SPEED, CAR_LANE));
    const speeds = plan.cars.map(() => CAR_SPEED);
    const standing = plan.cars.map(() => null as null | { used: boolean });
    for (let t = 0; t < SECONDS; t += STEP) {
      const cars = plan.cars.map((r) => poseAt(r, t, CAR_SPEED, CAR_LANE));
      const people = plan.walkers.map((w) => poseAt(w, t, WALKER_SPEED, WALKER_LANE));
      cars.forEach((c, i) => {
        const b = before[i]!;
        const v = Math.hypot(c.x - b.x, c.y - b.y) / STEP;
        const seen =
          c.tile.x >= bounds.minX &&
          c.tile.x <= bounds.maxX &&
          c.tile.y >= bounds.minY &&
          c.tile.y <= bounds.maxY;
        if (seen) {
          moving++;
          if (v < 2 && Math.abs(v - speeds[i]!) > CAR_SPEED / 3) harsh++;
        }
        speeds[i] = v < 2 ? v : CAR_SPEED;
        const stop = standing[i];
        if (v < 0.02 && seen) {
          const nx = c.x + (c.dx ?? 1) * 0.5;
          const ny = c.y + (c.dy ?? 0) * 0.5;
          const near = people.some((p) => Math.hypot(p.x - nx, p.y - ny) < 0.45);
          if (stop) stop.used ||= near;
          else standing[i] = { used: near };
        } else if (stop) {
          stops++;
          if (!stop.used) empty++;
          standing[i] = null;
        }
      });
      before = cars;
    }
    line.push(
      `stops with nobody in front ${empty} of ${stops}   abrupt speed changes ${((100 * harsh) / Math.max(1, moving)).toFixed(2)}%`,
    );
  }
  for (const [name, [length, width]] of Object.entries(SIZES)) {
    let samples = 0;
    let overlapping = 0;
    const kinds: Record<string, number> = {};
    for (let t = 0; t < SECONDS; t += STEP) {
      const boxes = plan.cars
        .map((r) => poseAt(r, t, CAR_SPEED, CAR_LANE))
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
          return { x: p.x, y: p.y, ux, uy, heading: p.heading };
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
            (Math.abs(ax * r.ux + ay * r.uy) * length) / 2 +
            (Math.abs(ax * -r.uy + ay * r.ux) * width) / 2;
          const gap = Math.abs((b.x - a.x) * ax + (b.y - a.y) * ay);
          if (gap >= extent(a) + extent(b)) return false;
        }
        return true;
      };
      samples += boxes.length;
      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i]!;
        const hit = boxes.find((b, j) => j !== i && overlaps(a, b));
        if (!hit) continue;
        overlapping++;
        const kind =
          hit.heading === a.heading
            ? "same"
            : (hit.heading + 2) % 4 === a.heading
              ? "opposite"
              : "crossing";
        kinds[kind] = (kinds[kind] ?? 0) + 1;
      }
    }
    line.push(
      `${name}: ${((100 * overlapping) / Math.max(1, samples)).toFixed(2)}% overlapping (${Object.entries(
        kinds,
      )
        .map(([k, n]) => `${k} ${n}`)
        .join(", ")})`,
    );
  }
  console.log(line.join("   "));
}
