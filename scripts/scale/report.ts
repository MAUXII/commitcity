// `pnpm proportion`: measures every sprite the city places against its real
// size (scripts/scale/specs.ts), prints what is out of proportion and exits
// non-zero if anything is. With `--sheet <file.png>` it also draws a line-up:
// one of each kind standing on a common ground line beside a person and a car,
// at 4 ×, so proportion can be seen as well as measured.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { checkAll, describe } from "./check";
import { type Sprite, readSprite, solidBox } from "./measure";

const ROOT = join(import.meta.dirname, "..", "..", "assets", "vegetation");

const { rows, findings } = checkAll();
const kinds = new Set(rows.map((r) => r.sprite.split("/")[0]));
console.log(`Measured ${rows.length} sprites of ${kinds.size} kinds against their real sizes.`);
for (const f of findings) console.log(`✗ ${describe(f)}`);
if (!findings.length) console.log("✓ Everything is in proportion.");

const at = process.argv.indexOf("--sheet");
if (at > 0) writeSheet(process.argv[at + 1]!);
process.exitCode = findings.length ? 1 : 0;

function writeSheet(out: string) {
  const S = 4;
  const GAP = 6;
  const person = "walker/variant-0.png";
  const car = "car/variant-0.png";
  // The first variant of each look that is not a ground piece, and the pieces
  // the park furniture is read against.
  const pick = [
    // The 06.7 vehicles, each beside the person and the everyday car: school
    // bus, motorbike, minivan, full-size pickup, kei van, tipper lorry, compact.
    ...[64, 68, 72, 76, 80, 84, 88].map((v) => `car/variant-${v}.png`),
    "bench/variant-0.png",
    "bench/variant-5.png",
    "picnic/variant-0.png",
    "lamp/variant-0.png",
    "lamp/variant-1.png",
    "lamp/variant-2.png",
    "lamp/variant-3.png",
    "playground/variant-0.png",
    "playground/variant-1.png",
    "playground/variant-2.png",
    "playground/variant-3.png",
    "fountain/variant-0.png",
    "fountain/variant-2.png",
    "statue/variant-0.png",
    "pavilion/variant-0.png",
    "tree/variant-0.png",
    "pine/variant-0.png",
    "bush/variant-0.png",
    "fence/variant-0.png",
    "patio/variant-0.png",
    "lorry/variant-0.png",
  ];
  const density = (kind: string) =>
    (JSON.parse(readFileSync(join(ROOT, kind, "manifest.json"), "utf8")) as { density?: number })
      .density ?? 1;
  const crop = (name: string) => {
    const s = readSprite(join(ROOT, name));
    const b = solidBox(s) ?? { x0: 0, y0: 0, x1: s.width, y1: s.height };
    // Keep the shadow in the picture, cropped to the opaque box.
    let y1 = b.y1;
    for (let y = b.y1; y < s.height; y++)
      for (let x = 0; x < s.width; x++) if (s.data[(y * s.width + x) * 4 + 3]) y1 = y + 1;
    const k = 2 / density(name.split("/")[0]!);
    return { s, b: { ...b, y1 }, k };
  };
  const items = pick
    .filter((p) => readdirSync(join(ROOT, p.split("/")[0]!)).includes(p.split("/")[1]!))
    .map((p) => [crop(person), crop(p), crop(car)]);
  const width = (c: ReturnType<typeof crop>) => (c.b.x1 - c.b.x0) * c.k;
  const height = (c: ReturnType<typeof crop>) => (c.b.y1 - c.b.y0) * c.k;
  const perRow = 6;
  const rowsOf = [];
  for (let i = 0; i < items.length; i += perRow) rowsOf.push(items.slice(i, i + perRow));
  const rowW = (r: (typeof items)[number][]) =>
    r.reduce((a, g) => a + g.reduce((b, c) => b + width(c) + 2, 0) + GAP * 2, GAP);
  const rowH = (r: (typeof items)[number][]) => Math.max(...r.flat().map(height)) + GAP;
  const W = Math.max(...rowsOf.map(rowW)) * S;
  const H = rowsOf.reduce((a, r) => a + rowH(r), GAP) * S;
  const png = new PNG({ width: W, height: H });
  for (let i = 0; i < W * H; i++) png.data.set([108, 150, 56, 255], i * 4);
  let oy = GAP;
  for (const r of rowsOf) {
    const base = oy + rowH(r) - GAP / 2;
    let ox = GAP;
    for (const g of r) {
      for (const c of g) {
        blit(png, c.s, c.b, c.k, ox, base - height(c), S);
        ox += width(c) + 2;
      }
      ox += GAP * 2;
    }
    for (let x = 0; x < W; x++)
      png.data.set([84, 120, 44, 255], (Math.round(base * S) * W + x) * 4);
    oy += rowH(r);
  }
  writeFileSync(out, PNG.sync.write(png));
  console.log(`Line-up: ${out}`);
}

function blit(
  png: PNG,
  s: Sprite,
  b: { x0: number; y0: number; x1: number; y1: number },
  k: number,
  ox: number,
  oy: number,
  S: number,
) {
  const f = k * S;
  for (let y = b.y0; y < b.y1; y++)
    for (let x = b.x0; x < b.x1; x++) {
      const i = (y * s.width + x) * 4;
      if (!s.data[i + 3]) continue;
      for (let dy = 0; dy < f; dy++)
        for (let dx = 0; dx < f; dx++) {
          const px = Math.round((ox + (x - b.x0) * k) * S) + dx;
          const py = Math.round((oy + (y - b.y0) * k) * S) + dy;
          if (px < 0 || py < 0 || px >= png.width || py >= png.height) continue;
          png.data.set(
            [s.data[i]!, s.data[i + 1]!, s.data[i + 2]!, 255],
            (py * png.width + px) * 4,
          );
        }
    }
}
