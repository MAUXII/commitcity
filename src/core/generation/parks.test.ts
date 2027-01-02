import { describe, expect, it } from "vitest";
import type { Decoration } from "@/core/model";
import type { BlockRect } from "./grid";
import { type ParkStyle, parkBlock, parkStyle, styleFits } from "./parks";

const STYLES: ParkStyle[] = ["pond", "plaza", "garden", "playground", "sports", "woods"];
const SIDES = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

const rect = (w: number, h: number): BlockRect => ({ block: { x: 3, y: -2 }, x: 10, y: -7, w, h });
const sizes = [
  [4, 4],
  [5, 6],
  [6, 6],
  [7, 5],
  [8, 8],
  [10, 6],
  [6, 10],
  [9, 9],
] as const;

/** Every tile a decoration covers. */
const tiles = (d: Decoration) =>
  Array.from({ length: (d.size ?? 1) ** 2 }, (_, i) => ({
    x: d.x + (i % (d.size ?? 1)),
    y: d.y + Math.floor(i / (d.size ?? 1)),
  }));

describe("parkBlock", () => {
  for (const style of STYLES)
    for (const [w, h] of sizes) {
      const r = rect(w, h);
      if (!styleFits(style, r)) continue;
      for (const owner of ["a", "b", "c"]) {
        const layout = parkBlock(owner, r, 12, style);
        const inside = (t: { x: number; y: number }) =>
          t.x >= r.x && t.y >= r.y && t.x < r.x + r.w && t.y < r.y + r.h;
        const edge = (t: { x: number; y: number }) =>
          t.x === r.x || t.y === r.y || t.x === r.x + r.w - 1 || t.y === r.y + r.h - 1;

        it(`${style} ${w}×${h} (${owner}) stays in its block and never stacks two things`, () => {
          const seen = new Set<string>();
          // Two stacks are allowed: a centrepiece on its landing of path (07.2)
          // and a lamp on a path's verge (07.1).
          const centre = new Set(
            layout.decorations
              .filter((d) => d.kind === "fountain" || d.kind === "pavilion")
              .map((d) => `${d.x},${d.y}`),
          );
          const paths = new Set(
            layout.decorations.filter((d) => d.kind === "footpath").map((d) => `${d.x},${d.y}`),
          );
          const stacked = (d: Decoration) =>
            (d.kind === "footpath" && centre.has(`${d.x},${d.y}`)) ||
            (d.kind === "lamp" && paths.has(`${d.x},${d.y}`));
          const laid = layout.decorations.filter((d) => !stacked(d));
          for (const t of [...laid.flatMap(tiles), ...layout.water]) {
            expect(inside(t)).toBe(true);
            const k = `${t.x},${t.y}`;
            expect(seen.has(k)).toBe(false);
            seen.add(k);
          }
          expect(layout.decorations.every((d) => d.repoId === "park:12")).toBe(true);
          expect(parkBlock(owner, r, 12, style)).toEqual(layout);
        });

        it(`${style} ${w}×${h} (${owner}) has paths joined up and open to a street`, () => {
          const paths = layout.decorations.filter((d) => d.kind === "footpath");
          if (style === "plaza") return;
          expect(paths.length).toBeGreaterThan(0);
          const at = new Map(paths.map((p) => [`${p.x},${p.y}`, p]));
          // Tiles a path may lead into without a path drawn: a centrepiece.
          const hubs = new Set(
            layout.decorations
              .filter((d) => d.kind === "fountain" || d.kind === "pavilion")
              .map((d) => `${d.x},${d.y}`)
              // A playground's path runs up to its sand, a small pond's to the water.
              .concat(layout.ground.filter((g) => g.kind === "sand").map((g) => `${g.x},${g.y}`))
              .concat(layout.water.map((t) => `${t.x},${t.y}`)),
          );
          let gates = 0;
          for (const p of paths) {
            SIDES.forEach(([dx, dy], s) => {
              const n = `${p.x + dx},${p.y + dy}`;
              const linked = ((p.links ?? 0) >> s) & 1;
              const out = !inside({ x: p.x + dx, y: p.y + dy });
              if (linked && out) gates++;
              if (linked && !out) expect(at.has(n) || hubs.has(n)).toBe(true);
              // A link is always mutual between two path tiles.
              if (at.has(n)) expect(((at.get(n)!.links ?? 0) >> ((s + 2) % 4)) & 1).toBe(linked);
            });
            // Only a tile on the park's edge opens onto the street.
            if (
              SIDES.some(
                ([dx, dy], s) => ((p.links ?? 0) >> s) & 1 && !inside({ x: p.x + dx, y: p.y + dy }),
              )
            )
              expect(edge(p)).toBe(true);
          }
          expect(gates).toBeGreaterThan(0);
        });

        it(`${style} ${w}×${h} (${owner}) lamps stand on a path's verge or face into the park`, () => {
          for (const l of layout.decorations.filter((d) => d.kind === "lamp")) {
            expect(l.variant).toBeLessThan(4);
            expect(l.side).toBeDefined();
            const path = layout.decorations.find(
              (d) => d.kind === "footpath" && d.x === l.x && d.y === l.y,
            );
            // On a path's tile: on the verge, never across the walk.
            if (path) expect(((path.links ?? 0) >> l.side!) & 1).toBe(0);
            else {
              const [dx, dy] = SIDES[l.side!]!;
              expect(inside({ x: l.x + dx, y: l.y + dy })).toBe(true);
            }
          }
        });

        it(`${style} ${w}×${h} (${owner}) a park with a walk has lamps along it`, () => {
          const walk = layout.decorations.filter((d) => d.kind === "footpath").length;
          const lamps = layout.decorations.filter((d) => d.kind === "lamp").length;
          if (walk >= 3) expect(lamps).toBeGreaterThan(0);
        });

        it(`${style} ${w}×${h} (${owner}) seats face into the park, not the street`, () => {
          for (const b of layout.decorations.filter((d) => d.kind === "bench")) {
            expect(b.variant).toBeLessThan(2);
            expect(b.side).toBeDefined();
            const [dx, dy] = SIDES[b.side!]!;
            expect(inside({ x: b.x + dx, y: b.y + dy })).toBe(true);
          }
        });
      }
    }

  it("gives ponds water and squares paving", () => {
    expect(parkBlock("a", rect(8, 8), 5, "pond").water.length).toBeGreaterThan(6);
    const square = parkBlock("a", rect(5, 6), 5, "plaza");
    expect(square.ground.length).toBe(30);
    expect(square.ground.every((g) => g.kind === "plaza")).toBe(true);
    expect(square.decorations.some((d) => d.kind === "statue" || d.kind === "fountain")).toBe(true);
  });

  it("puts a pitch on a big sports ground and courts on a small one", () => {
    const big = parkBlock("a", rect(8, 8), 5, "sports");
    expect(big.decorations.filter((d) => d.kind === "pitch")).toHaveLength(1);
    const small = parkBlock("a", rect(7, 4), 5, "sports");
    expect(small.decorations.filter((d) => d.kind === "court").length).toBeGreaterThan(0);
  });
});

describe("parkStyle", () => {
  it("keeps squares to small blocks and ponds to roomy ones", () => {
    for (let i = 0; i < 60; i++) {
      expect(parkStyle(`o${i}`, { w: 10, h: 8 }, i)).not.toBe("plaza");
      expect(parkStyle(`o${i}`, { w: 4, h: 8 }, i)).not.toBe("pond");
    }
  });

  it("passes over the styles of parks nearby while another fits", () => {
    for (let i = 0; i < 60; i++) {
      const avoid: ParkStyle[] = ["pond", "garden"];
      expect(avoid).not.toContain(parkStyle(`o${i}`, { w: 6, h: 6 }, i, avoid));
    }
  });
});
