// Audits of the city model, independent of the view: overlapping occupants,
// buildings that turn their back on the street, industry beside houses, and
// how often the same design repeats close by (owner's 04.2 notes).
import { findCollisions } from "../../../src/core/generation";
import type { Building, CityModel } from "../../../src/core/model";
import type { Finding, Metric } from "./report";

const OFFSETS = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
] as const;

/** The tiles just outside a footprint on side `side` (as roadMask's view sides, in world space). */
function besideSide(b: Building, side: number): { x: number; y: number }[] {
  const n = b.footprint;
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (side === 0) out.push({ x: b.origin.x + n, y: b.origin.y + i });
    if (side === 1) out.push({ x: b.origin.x + i, y: b.origin.y + n });
    if (side === 2) out.push({ x: b.origin.x - 1, y: b.origin.y + i });
    if (side === 3) out.push({ x: b.origin.x + i, y: b.origin.y - 1 });
  }
  return out;
}

const centre = (b: Building) => ({
  x: b.origin.x + b.footprint / 2,
  y: b.origin.y + b.footprint / 2,
});

/** Distance between two footprints in tiles (0 when they touch). */
function gap(a: Building, b: Building): number {
  const dx = Math.max(
    0,
    b.origin.x - (a.origin.x + a.footprint),
    a.origin.x - (b.origin.x + b.footprint),
  );
  const dy = Math.max(
    0,
    b.origin.y - (a.origin.y + a.footprint),
    a.origin.y - (b.origin.y + b.footprint),
  );
  return Math.max(dx, dy);
}

export interface LayoutOptions {
  /** Same design within this many tiles counts as a repeat. */
  repeatRadius?: number;
  /** Industry within this many tiles of a house is a finding. */
  industryGap?: number;
}

export function auditLayout(model: CityModel, options: LayoutOptions = {}) {
  const repeatRadius = options.repeatRadius ?? 4;
  const industryGap = options.industryGap ?? 2;
  const findings: Finding[] = [];
  const metrics: Metric[] = [];

  for (const c of findCollisions(model))
    findings.push({
      check: "overlap",
      severity: "P0",
      message: `tile claimed by ${c.occupants.join(" + ")}`,
      world: { x: c.x, y: c.y },
    });

  const roads = new Set(model.roads.map((r) => `${r.x},${r.y}`));
  const main = model.buildings.filter((b) => !b.wing && !b.isAnnex);

  // Facing: the side a building faces should have a road along it.
  let facingRoad = 0;
  let besideRoad = 0;
  for (const b of main) {
    const touches = [0, 1, 2, 3].filter((s) =>
      besideSide(b, s).some((t) => roads.has(`${t.x},${t.y}`)),
    );
    if (touches.length === 0) continue;
    besideRoad++;
    if (touches.includes(b.facing)) facingRoad++;
    else
      findings.push({
        check: "facing-away",
        severity: "P2",
        message: `${b.manifestId} faces side ${b.facing}, the road is on side ${touches.join("/")}`,
        world: b.origin,
        detail: { repo: b.repoId },
      });
  }
  metrics.push({
    name: "buildings by a road that face it",
    value: besideRoad ? Math.round((1000 * facingRoad) / besideRoad) / 10 : 100,
    unit: "%",
  });

  // Repetition: the same design again within `repeatRadius` tiles.
  let repeated = 0;
  let twinsTouching = 0;
  const designs = new Map<string, number>();
  for (const b of main) designs.set(b.manifestId, (designs.get(b.manifestId) ?? 0) + 1);
  for (let i = 0; i < main.length; i++) {
    const a = main[i]!;
    let near = false;
    for (let j = 0; j < main.length; j++) {
      if (i === j) continue;
      const b = main[j]!;
      if (b.manifestId !== a.manifestId) continue;
      const g = gap(a, b);
      if (g <= repeatRadius) near = true;
      if (g === 0 && j > i) {
        twinsTouching++;
        findings.push({
          check: "repeat-adjacent",
          severity: "P3",
          message: `${a.manifestId} twice side by side`,
          world: a.origin,
        });
      }
    }
    if (near) repeated++;
  }
  const top = [...designs.values()].sort((x, y) => y - x)[0] ?? 0;
  metrics.push(
    { name: "buildings", value: main.length },
    { name: "distinct designs", value: designs.size },
    {
      name: `buildings with the same design within ${repeatRadius} tiles`,
      value: main.length ? Math.round((1000 * repeated) / main.length) / 10 : 0,
      unit: "%",
    },
    { name: "identical designs touching", value: twinsTouching },
    {
      name: "share of the most used design",
      value: main.length ? Math.round((1000 * top) / main.length) / 10 : 0,
      unit: "%",
    },
  );

  // Industry beside houses ("never a power plant beside a house").
  // By the drawing's family (its manifest id starts with it), which is what shows.
  const look = (b: Building) => b.manifestId.split("-")[0];
  const houses = main.filter((b) => look(b) === "residential" || look(b) === "village");
  const works = main.filter((b) => look(b) === "industrial");
  let close = 0;
  for (const w of works) {
    const near = houses.filter((h) => gap(w, h) <= industryGap);
    if (near.length === 0) continue;
    close += near.length;
    findings.push({
      check: "industry-by-house",
      severity: "P2",
      message: `${w.manifestId} within ${industryGap} tiles of ${near.length} house(s)`,
      world: { x: Math.floor(centre(w).x), y: Math.floor(centre(w).y) },
      detail: { houses: near.map((h) => h.manifestId) },
    });
  }
  metrics.push({ name: `industry-house pairs within ${industryGap} tiles`, value: close });

  // Roads that no road connects to the rest (islands of road).
  metrics.push({
    name: "road pieces not connected to the main network",
    value: roadIslands(model),
  });
  return { findings, metrics };
}

/** Road tiles outside the largest connected road network. */
function roadIslands(model: CityModel): number {
  const set = new Set(model.roads.map((r) => `${r.x},${r.y}`));
  const seen = new Set<string>();
  let largest = 0;
  for (const start of set) {
    if (seen.has(start)) continue;
    let size = 0;
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const k = stack.pop()!;
      size++;
      const [x, y] = k.split(",").map(Number) as [number, number];
      for (const o of OFFSETS) {
        const n = `${x + o.x},${y + o.y}`;
        if (set.has(n) && !seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    largest = Math.max(largest, size);
  }
  return set.size - largest;
}
