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
/** Footprints in tiles (length, width): the 05.0 box cars and the pak128 city cars. */
const SIZES = { "05.0 cars": [0.45, 0.225], "06.2 cars": [0.54, 0.24] } as const;
const SECONDS = 600;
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
  const plan = planLife(roads, {
    seed: `${bounds.minX},${bounds.minY},${bounds.maxX},${bounds.maxY}:${model.roads.length}`,
    bounds,
    carLooks: 16,
    walkerLooks: 20,
  });
  const line = [`${spec.padEnd(22)} ${String(plan.cars.length).padStart(4)} cars`];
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
          const along = p.heading % 2 === 0;
          const hx = (along ? length : width) / 2;
          const hy = (along ? width : length) / 2;
          return [p.x - hx, p.y - hy, p.x + hx, p.y + hy, p.heading] as const;
        });
      samples += boxes.length;
      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i]!;
        const hit = boxes.find(
          (b, j) => j !== i && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3],
        );
        if (!hit) continue;
        overlapping++;
        const kind = hit[4] === a[4] ? "same" : (hit[4] + 2) % 4 === a[4] ? "opposite" : "crossing";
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
