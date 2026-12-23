// Reports which drawings each fixture city actually uses: how often, and their
// family, footprint, level, height and origin (code-drawn or third-party).
// Usage: pnpm asset-usage [fixture ...]   (after pnpm pack-assets)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type PackedAssets, createCatalog, withPlaceholders } from "../src/core/assets";
import { generateCity } from "../src/core/generation";
import { parseCityInput } from "../src/core/model";

const packed = JSON.parse(
  readFileSync(join("public", "generated", "assets", "catalog.json"), "utf8"),
) as PackedAssets;
const catalog = createCatalog(withPlaceholders(packed.buildings));
const byId = new Map(catalog.buildings.map((m) => [m.id, m]));
const height = (id: string) => {
  const frame = packed.frames[`building/${id}/view-0/default`];
  return frame ? frame.height / (frame.density ?? 1) : 0;
};
const origin = (id: string) => {
  const m = byId.get(id);
  if (!m) return "?";
  if (id.startsWith("placeholder-")) return "placeholder";
  return m.source ? new URL(m.source).pathname.split("/").pop()! : "code-drawn";
};

const fixtures = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["tiny", "typical", "medium", "large"];
const pad = (s: string | number, n: number) => String(s).padEnd(n);

for (const name of fixtures) {
  const input = parseCityInput(JSON.parse(readFileSync(join("fixtures", `${name}.json`), "utf8")));
  const model = generateCity(input, catalog);
  const counts = new Map<string, number>();
  for (const b of model.buildings) counts.set(b.manifestId, (counts.get(b.manifestId) ?? 0) + 1);
  const byOrigin = new Map<string, number>();
  for (const [id, n] of counts) byOrigin.set(origin(id), (byOrigin.get(origin(id)) ?? 0) + n);
  const tall = model.buildings.filter((b) => height(b.manifestId) - b.footprint * 16 >= 80).length;
  console.log(
    `\n## ${name}: ${model.buildings.length} buildings, ${counts.size} drawings, ${tall} towers (≥ 80 px above the lot), ${model.decorations.length} decorations, ${model.ground.length} ground tiles`,
  );
  // Towers by distance from the centre (tiles), to see whether the skyline is concentrated.
  const rings = new Map<number, { all: number; towers: number }>();
  for (const b of model.buildings) {
    const d = Math.floor(Math.max(Math.abs(b.origin.x), Math.abs(b.origin.y)) / 10) * 10;
    const r = rings.get(d) ?? { all: 0, towers: 0 };
    r.all++;
    if (height(b.manifestId) - b.footprint * 16 >= 80) r.towers++;
    rings.set(d, r);
  }
  console.log(
    "towers/buildings by distance: " +
      [...rings]
        .sort((a, b) => a[0] - b[0])
        .map(([d, r]) => `${d}-${d + 9}: ${r.towers}/${r.all}`)
        .join(", "),
  );
  console.log(
    "origin: " +
      [...byOrigin]
        .sort((a, b) => b[1] - a[1])
        .map(([o, n]) => `${o} ${n}`)
        .join(", "),
  );
  const families = new Map<string, number>();
  for (const b of model.buildings)
    families.set(
      `${b.family}/${b.footprint}`,
      (families.get(`${b.family}/${b.footprint}`) ?? 0) + 1,
    );
  console.log(
    "family/footprint wanted: " +
      [...families]
        .sort()
        .map(([k, n]) => `${k} ${n}`)
        .join(", "),
  );
  console.log(
    pad("drawing", 44) + pad("n", 4) + pad("family", 12) + pad("fp", 3) + pad("h", 5) + "origin",
  );
  for (const [id, n] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
    const m = byId.get(id)!;
    console.log(
      pad(id, 44) +
        pad(n, 4) +
        pad(m.family, 12) +
        pad(m.footprint, 3) +
        pad(height(id), 5) +
        origin(id),
    );
  }
}
