// Measures how repetitive the buildings of a city look: how many distinct
// drawings, models and look-alike families each city uses, how often a building
// has a look-alike close by, and which models recur most. Also lists, per style
// and footprint, how many look-alike families the catalogue offers.
// Usage: pnpm building-variety [--catalog] [fixture[:owner[:repos]] ...]   (after pnpm pack-assets)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type PackedAssets, createCatalog, withPlaceholders } from "../src/core/assets";
import { generateCity } from "../src/core/generation";
import { lookalikeOf, modelName, styleOf } from "../src/core/generation/districts";
import { type Building, parseCityInput } from "../src/core/model";
import { grownInput } from "../src/ui/city/growth";

const packed = JSON.parse(
  readFileSync(join("public", "generated", "assets", "catalog.json"), "utf8"),
) as PackedAssets;
const catalog = createCatalog(withPlaceholders(packed.buildings));
const byId = new Map(catalog.buildings.map((m) => [m.id, m]));

const args = process.argv.slice(2);
const pad = (s: string | number, n: number) => String(s).padEnd(n);
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "-");

if (args.includes("--catalog")) {
  // style × footprint → look-alike families (and drawings) on offer
  const table = new Map<string, { families: Set<string>; drawings: number }>();
  for (const m of catalog.buildings) {
    if (m.id.startsWith("placeholder-")) continue;
    const style = styleOf(m);
    if (style === "retired") continue;
    const k = `${style} ${m.footprint}x${m.footprint}`;
    const t = table.get(k) ?? { families: new Set(), drawings: 0 };
    t.families.add(lookalikeOf(m.id));
    t.drawings++;
    table.set(k, t);
  }
  console.log("## catalogue: style footprint → look-alike families / drawings");
  for (const [k, t] of [...table].sort())
    console.log(`${pad(k, 20)} ${pad(t.families.size, 5)} ${t.drawings}`);
}

const cities = args.filter((a) => !a.startsWith("--"));
const NEAR = 3;
const BIG_NEAR = 8;
for (const spec of cities.length ? cities : ["typical", "medium", "large"]) {
  const [fixture, owner, repos] = spec.split(":");
  let input = parseCityInput(JSON.parse(readFileSync(join("fixtures", `${fixture}.json`), "utf8")));
  if (owner) input = { ...input, owner };
  if (repos) input = grownInput(input, Number(repos));
  const model = generateCity(input, catalog);
  const bs = model.buildings;
  const count = (f: (b: Building) => string) => new Set(bs.map(f)).size;
  const gap = (a: Building, b: Building) =>
    Math.max(
      0,
      b.origin.x - (a.origin.x + a.footprint),
      a.origin.x - (b.origin.x + b.footprint),
      b.origin.y - (a.origin.y + a.footprint),
      a.origin.y - (b.origin.y + b.footprint),
    );
  // A building with the same look-alike family (or the same model) within NEAR tiles.
  let nearFamily = 0;
  let nearModel = 0;
  let touchingFamily = 0;
  for (const a of bs) {
    const fa = lookalikeOf(a.manifestId);
    const ma = modelName(a.manifestId);
    let fam = false;
    let mod = false;
    let touch = false;
    for (const b of bs) {
      if (a === b) continue;
      const g = gap(a, b);
      if (g > NEAR) continue;
      if (lookalikeOf(b.manifestId) === fa) {
        fam = true;
        if (g === 0) touch = true;
      }
      if (modelName(b.manifestId) === ma) mod = true;
    }
    if (fam) nearFamily++;
    if (mod) nearModel++;
    if (touch) touchingFamily++;
  }
  // Big buildings are seen from further: a 2 × 2 or larger building with a
  // look-alike of its size within BIG_NEAR tiles.
  const big = bs.filter((b) => b.footprint >= 2);
  const bigPairs: string[] = [];
  let bigNear = 0;
  for (const a of big) {
    const fa = lookalikeOf(a.manifestId);
    const twin = big.find(
      (b) => b !== a && lookalikeOf(b.manifestId) === fa && gap(a, b) <= BIG_NEAR,
    );
    if (!twin) continue;
    bigNear++;
    if (bs.indexOf(a) < bs.indexOf(twin))
      bigPairs.push(
        `${fa} (${a.origin.x},${a.origin.y})–(${twin.origin.x},${twin.origin.y}) gap ${gap(a, twin)}`,
      );
  }
  const models = new Map<string, number>();
  for (const b of bs)
    models.set(lookalikeOf(b.manifestId), (models.get(lookalikeOf(b.manifestId)) ?? 0) + 1);
  const top = [...models].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const styles = new Map<string, { n: number; fam: Set<string> }>();
  for (const b of bs) {
    const m = byId.get(b.manifestId)!;
    const s = `${styleOf(m)} ${b.footprint}`;
    const t = styles.get(s) ?? { n: 0, fam: new Set() };
    t.n++;
    t.fam.add(lookalikeOf(b.manifestId));
    styles.set(s, t);
  }
  console.log(
    `\n## ${spec}: ${bs.length} buildings, ${count((b) => b.manifestId)} drawings, ${count((b) => modelName(b.manifestId))} models, ${count((b) => lookalikeOf(b.manifestId))} families`,
  );
  console.log(
    `look-alike within ${NEAR} tiles: ${pct(nearFamily, bs.length)} (touching ${pct(touchingFamily, bs.length)}), same model within ${NEAR}: ${pct(nearModel, bs.length)}`,
  );
  console.log(
    `big (2x2+) look-alike within ${BIG_NEAR} tiles: ${pct(bigNear, big.length)} of ${big.length}${bigPairs.length ? `: ${bigPairs.slice(0, 6).join("; ")}` : ""}`,
  );
  console.log(`top families: ${top.map(([k, n]) => `${k} ${n}`).join(", ")}`);
  console.log(
    `style footprint → buildings/families: ${[...styles]
      .sort((a, b) => b[1].n - a[1].n)
      .map(([k, t]) => `${k}: ${t.n}/${t.fam.size}`)
      .join(", ")}`,
  );
}
