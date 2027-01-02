// The proportion check: every sprite the city places, measured in metres and
// held against its real size (scripts/scale/specs.ts). Deterministic: it reads
// the PNGs in assets/ and nothing else.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { OPENINGS } from "../art/openings";
import { type Measure, measure, measureDiagonal, readSprite } from "./measure";
import {
  BUILDING_CEILINGS,
  DECORATION_SPECS,
  EXEMPT,
  STOREY_METRES,
  type Spec,
  TRUE,
} from "./specs";
import { PX_PER_METRE_ALONG, PX_PER_METRE_UP, UNITS_PER_METRE } from "./world";
import { VEHICLE_BODIES } from "../../src/core/life/vehicles";

/** Pixels a measure may be off by, at density 2, for the edge of a drawing. */
export const SLACK_PX = 1.5;

export type Finding = {
  /** The asset folder and file, e.g. "bench/variant-0.png". */
  sprite: string;
  what: string;
  /** "span", "height", "missing spec", "storey", "ceiling", "height beside" (a ratio, not metres). */
  measure: string;
  /** Measured metres, and the range it must fall in. */
  got: number;
  allowed: readonly [number, number];
  /** How many times too big (> 1) or too small (< 1) against the nearest bound. */
  factor: number;
};

export type Row = { sprite: string; what: string; m: Measure; spec: Spec };

const ROOT = join(import.meta.dirname, "..", "..", "assets");

function density(dir: string): number {
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { density?: number };
  return m.density ?? 1;
}

const variantFiles = (dir: string) =>
  readdirSync(dir)
    .filter((f) => /^variant-\d+\.png$/.test(f))
    .map((f) => ({ file: f, variant: Number(f.slice(8, -4)) }))
    .sort((a, b) => a.variant - b.variant);

/** Holds one measure against its allowed range, with the slack of a pixel and a half. */
function hold(
  got: number,
  range: readonly [number, number],
  band: readonly [number, number],
  pxPerMetre: number,
): { ok: boolean; allowed: readonly [number, number]; factor: number } {
  const slack = SLACK_PX / pxPerMetre;
  const allowed = [Math.max(0, range[0] * band[0] - slack), range[1] * band[1] + slack] as const;
  const ok = got >= allowed[0] && got <= allowed[1];
  const factor = got > allowed[1] ? got / allowed[1] : got < allowed[0] ? got / allowed[0] : 1;
  return { ok, allowed, factor };
}

/** Measures every decoration variant; returns the rows and what is out of proportion. */
export function checkDecorations(root = ROOT): { rows: Row[]; findings: Finding[] } {
  const rows: Row[] = [];
  const findings: Finding[] = [];
  const base = join(root, "vegetation");
  for (const kind of readdirSync(base).sort()) {
    const dir = join(base, kind);
    if (!existsSync(join(dir, "manifest.json"))) continue;
    const kindSpec = DECORATION_SPECS[kind];
    if (!kindSpec) {
      if (kind in EXEMPT) continue;
      findings.push({
        sprite: `${kind}/`,
        what: kind,
        measure: "missing spec",
        got: 0,
        allowed: [0, 0],
        factor: Infinity,
      });
      continue;
    }
    const d = density(dir);
    for (const { file, variant } of variantFiles(dir)) {
      const spec = typeof kindSpec === "function" ? kindSpec(variant) : kindSpec;
      const sprite = readSprite(join(dir, file));
      const m = spec.diagonal ? measureDiagonal(sprite, d) : measure(sprite, d);
      const name = `${kind}/${file}`;
      if (!m) continue;
      const band = spec.band ?? TRUE;
      // Height above what touches the ground (a trunk, a post, feet) when the
      // spec names it, else above the whole box.
      const along = (PX_PER_METRE_ALONG * d) / 2;
      const up = (PX_PER_METRE_UP * d) / 2;
      if (spec.base !== undefined && !spec.diagonal)
        m.height = Math.max(0, m.px.h - (spec.base * along) / 2) / up;
      else if (spec.centred) m.height = Math.max(0, m.px.h - m.px.w / 4) / up;
      rows.push({ sprite: name, what: spec.what, m, spec });
      const span = hold(m.span, spec.span, band.span, along);
      if (!span.ok)
        findings.push({ sprite: name, what: spec.what, measure: "span", got: m.span, ...span });
      if (spec.flat || spec.diagonal) continue;
      const height = hold(m.height, spec.height, band.height, up);
      if (!height.ok)
        findings.push({
          sprite: name,
          what: spec.what,
          measure: "height",
          got: m.height,
          ...height,
        });
    }
  }
  return { rows, findings };
}

/** Buildings: no family taller than its ceiling; the drawn storey is 3 m. */
export function checkBuildings(root = ROOT): Finding[] {
  const findings: Finding[] = [];
  const base = join(root, "buildings");
  for (const id of readdirSync(base).sort()) {
    const dir = join(base, id);
    const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as {
      family: string;
      density?: number;
    };
    const family = id.split("-")[0]!;
    const ceiling = BUILDING_CEILINGS[manifest.family] ?? BUILDING_CEILINGS[family];
    if (ceiling === undefined) {
      findings.push({
        sprite: `${id}/`,
        what: `building family ${manifest.family}`,
        measure: "missing spec",
        got: 0,
        allowed: [0, 0],
        factor: Infinity,
      });
      continue;
    }
    const d = manifest.density ?? 1;
    for (const file of readdirSync(dir).filter((f) => /^view-\d\.png$/.test(f))) {
      const s = readSprite(join(dir, file));
      // Above the back corner of the footprint: the canvas holds the diamond
      // and, above it, the tallest pixel (docs/ART_DIRECTION.md §4.2).
      const height = (s.height - s.width / 2) / ((PX_PER_METRE_UP * d) / 2);
      if (height > ceiling)
        findings.push({
          sprite: `${id}/${file}`,
          what: `${family} building`,
          measure: "ceiling",
          got: height,
          allowed: [0, ceiling],
          factor: height / ceiling,
        });
    }
  }
  // The high-detail buildings are drawn with a storey of STOREY art units.
  const hd = readFileSync(join(import.meta.dirname, "..", "art", "hdmodels.ts"), "utf8");
  const storey = Number(/^const STOREY = ([\d.]+);/m.exec(hd)?.[1]);
  const metres = storey / UNITS_PER_METRE.up;
  if (Math.abs(metres - STOREY_METRES) > 0.2)
    findings.push({
      sprite: "scripts/art/hdmodels.ts STOREY",
      what: "storey of the high-detail buildings",
      measure: "storey",
      got: metres,
      allowed: [STOREY_METRES - 0.2, STOREY_METRES + 0.2],
      factor: metres / STOREY_METRES,
    });
  return findings;
}

/**
 * Doors on the high-detail buildings (scripts/art/openings.ts): a front or
 * shop door taller than the tallest person the city draws, with 10 cm to
 * spare, and no taller than real doors; a garage door above a car's roof; a
 * canopy clear of the door frame.
 */
export function checkOpenings(rows: Row[], o: typeof OPENINGS = OPENINGS): Finding[] {
  const people = rows.filter((r) => r.sprite.startsWith("walker/")).map((r) => r.m.height);
  const tallest = Math.max(0, ...people);
  const up = UNITS_PER_METRE.up;
  // Lowest and highest, in metres: doors clear the people by 10 cm, and a
  // house door is no more than a real one (2.3 m) beside them (06.7 follow-up:
  // 2.65 m doors were raised for people drawn 1.4 × life).
  const checks: [string, number, number, number][] = [
    ["front door", o.door.height / up, tallest + 0.1, 2.3],
    ["shop door", o.shopDoor.height / up, tallest + 0.1, 2.8],
    ["garage door", o.garage.height / up, 2, 2.5],
    ["entrance canopy", o.canopy.clearance / up, (o.door.height + o.door.frame) / up, 3],
    ["awning", o.awning.clearance / up, 2.1, 2.8],
  ];
  return checks
    .filter(([, got, min, max]) => got < min || got > max)
    .map(([what, got, min, max]) => ({
      sprite: "scripts/art/openings.ts",
      what,
      measure: "height",
      got,
      allowed: [min, max] as const,
      factor: got < min ? got / min : got / max,
    }));
}

/**
 * The kind of vehicle a car sprite shows side-on, running across the screen
 * (`VEHICLE_BODIES`; diagonal views 1 and 3 of each look), or undefined.
 */
function sideOnKind(sprite: string): string | undefined {
  const v = Number(/^car\/variant-(\d+)\.png$/.exec(sprite)?.[1]);
  const axis = VEHICLE_BODIES.length * 4;
  if (!Number.isFinite(v) || v < axis || (v - axis) % 2 === 0) return undefined;
  return VEHICLE_BODIES[Math.floor((v - axis) / 4)]?.kind;
}

/**
 * People side by side with what they stand beside, as drawn (06.7 follow-up:
 * each passed its own real size while people drawn 1.4 × life stood as tall
 * as a school bus). The tallest person's height in sprite pixels against the
 * height of a vehicle seen side-on (roof to wheels, plus the little of its
 * width the view shows): at most 0.7 of a school bus's (in life a person is
 * up to the bus's window line), and 0.6–1 of an everyday car's (above the
 * roof, not twice it). Front doors are held in `checkOpenings`.
 */
export function checkSideBySide(rows: Row[]): Finding[] {
  const people = rows.filter((r) => r.sprite.startsWith("walker/")).map((r) => r.m.px.h);
  if (!people.length) return [];
  const tallest = Math.max(...people);
  const median = (kind: string) => {
    const hs = rows
      .filter((r) => sideOnKind(r.sprite) === kind)
      .map((r) => r.m.px.h)
      .sort((a, b) => a - b);
    return hs.length ? hs[hs.length >> 1]! : undefined;
  };
  const checks: [string, number | undefined, number, number][] = [
    ["person beside a school bus", median("bus"), 0, 0.7],
    ["person beside a car", median("car"), 0.6, 1],
  ];
  return checks
    .filter(([, h, lo, hi]) => h !== undefined && (tallest < lo * h || tallest > hi * h))
    .map(([what, h, lo, hi]) => ({
      sprite: "walker/",
      what,
      measure: "height beside",
      got: tallest / h!,
      allowed: [lo, hi] as const,
      factor: tallest / h! / (tallest > hi * h! ? hi : lo),
    }));
}

export function checkAll(root = ROOT): { rows: Row[]; findings: Finding[] } {
  const { rows, findings } = checkDecorations(root);
  return {
    rows,
    findings: [
      ...findings,
      ...checkBuildings(root),
      ...checkOpenings(rows),
      ...checkSideBySide(rows),
    ],
  };
}

export function describe(f: Finding): string {
  if (f.measure === "missing spec")
    return `${f.sprite} has no real size: add it to scripts/scale/specs.ts`;
  if (f.measure === "height beside")
    return `${f.sprite} (${f.what}): ${f.got.toFixed(2)} of its height, allowed ${f.allowed[0].toFixed(2)}–${f.allowed[1].toFixed(2)}`;
  const times =
    f.factor > 1 ? `${f.factor.toFixed(2)}× too big` : `${(1 / f.factor).toFixed(2)}× too small`;
  return `${f.sprite} (${f.what}): ${f.measure} ${f.got.toFixed(2)} m, allowed ${f.allowed[0].toFixed(2)}–${f.allowed[1].toFixed(2)} m, ${times}`;
}
