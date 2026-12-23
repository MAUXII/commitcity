import type { BuildingManifest, Family } from "@/core/assets";
import { hash53 } from "@/core/random";
import { type BuildingTraits, REJECTED, type Zone } from "./buildings";
import type { BlockPosition } from "./spiral";

// Neighbourhoods (ARCHITECTURE.md §6.12). A city reads as a real one when its
// districts each have a character: an office quarter, an old town, streets of
// brick terraces, a works quarter, garden suburbs, a modern estate, a hamlet.
// Blocks are grouped into neighbourhoods of about three by three blocks; each
// neighbourhood takes a character from its zone, and the character decides which
// drawings its buildings prefer. The repository keeps its family, size and level:
// only the look changes. Characters are a pure function of the owner and the
// block's position, so a neighbourhood keeps its character as the city grows.

/** What a neighbourhood is like. */
export type Character =
  /** Core: offices and towers. */
  | "business"
  /** Core: tall historic brick, shops and public buildings. */
  | "oldtown"
  /** Midtown: shops, flats and offices, mixed. */
  | "market"
  /** Midtown: brick terraces, town houses and flats. */
  | "terraces"
  /** Midtown or suburbs: workshops, yards and works. */
  | "works"
  /** Suburbs: traditional detached houses and villas. */
  | "garden"
  /** Suburbs: bungalows and modern houses. */
  | "estate"
  /** A village, a small satellite or a town of a few blocks: cottages and houses. */
  | "hamlet";

/** Characters a neighbourhood of each zone takes, in turn across the city. */
const CHARACTERS: Record<Zone, readonly Character[]> = {
  core: ["business", "oldtown"],
  midtown: ["market", "terraces", "works"],
  suburb: ["garden", "estate", "garden", "works"],
};

/** Blocks per side of a neighbourhood. */
const NEIGHBOURHOOD = 3;

/**
 * The character of a block: neighbourhoods are squares of NEIGHBOURHOOD blocks
 * per side, offset per owner, and take their zone's characters in a pattern
 * that never gives two side-by-side neighbourhoods of a zone the same one.
 */
export function characterOf(
  owner: string,
  nucleus: number,
  block: BlockPosition,
  zone: Zone,
  hamlet: boolean,
): Character {
  if (hamlet) return "hamlet";
  const h = hash53(`${owner}:district:${nucleus}`);
  const cx = Math.floor((block.x + (h % NEIGHBOURHOOD)) / NEIGHBOURHOOD);
  const cy = Math.floor((block.y + (Math.floor(h / 7) % NEIGHBOURHOOD)) / NEIGHBOURHOOD);
  const list = CHARACTERS[zone];
  const turn = Math.floor(h / 49) % list.length;
  // Side by side (x ± 1) always differ; for two characters, so do y ± 1 with the
  // diagonals alike; for three or four, every neighbour in the grid differs.
  const i = list.length === 2 ? cx + cy + turn : cx + 2 * cy + turn;
  return list[((i % list.length) + list.length) % list.length]!;
}

/** What a drawing looks like, for the neighbourhood it suits. */
export type Style =
  | "office"
  | "flats"
  | "historic"
  | "terrace"
  | "shop"
  | "works"
  | "villa"
  | "house"
  | "cottage"
  | "modernhouse"
  | "civic"
  /** Cooling towers, tank farms, power stations: works quarters away from houses. */
  | "heavy"
  /** A unique, exotic landmark: the business or old-town core only. */
  | "landmark"
  /** Kept in the catalogue but never chosen while anything else fits. */
  | "retired";

// pak128 houses (2 × 2, and their 3 × 3 lots) by look. Everything else of the
// residential family is a traditional "house".
// prettier-ignore
const COTTAGES = new Set([
  "pkr0002", "pkr0007", "pkr0019", "pkr0104", "pkr0110", "pkr0113", "pkr0114",
  "pkr0205", "pkr0209", "pkr0210", "pkr0213", "pkr0214", "pkr0216", "pkr0218",
  "pkr0310", "pkr0313", "pkr0314", "pkr0316", "pkr0608", "pkr0614", "pkr0705",
  "pkr0706", "pkr0707", "pkr0813", "pkr0816", "pkr1008",
]);
// prettier-ignore
const VILLAS = new Set([
  "pkr0015", "pkr0017", "pkr0018", "pkr0115", "pkr0117", "pkr0118", "pkr0119",
  "pkr0122", "pkr0215", "pkr0217", "pkr0220", "pkr0221", "pkr0222", "pkr0315",
  "pkr0319", "pkr0320", "pkr0322", "pkr0517", "pkr0518", "pkr0520", "pkr0714",
  "pkr0716", "pkr0717", "pkr0718", "pkr0719", "pkr0814",
]);
// prettier-ignore
const MODERN_HOUSES = new Set([
  "pkr0008", "pkr0013", "pkr0014", "pkr0103", "pkr0505", "pkr0507", "pkr0509",
  "pkr0514", "pkr0515", "pkr0709", "pkr1002", "pkr1010",
]);
/** pak128 brick buildings of the 19th century and older: gables, mansards, half-timbering. */
// prettier-ignore
const HISTORIC = new Set([
  "pkc0013", "pkc0018", "pkc0019", "pkc0126", "pkc0128", "pkc0321", "pkc0719",
  "pkc0918", "pkc2020", "pkr0131", "pkr0133", "pkr0134", "pkr0135", "pkr0137",
  "pkr0138", "pkr0139", "pkr0145", "pkr0146", "pkr0149", "pkr0224", "pkr0228",
]);
/** Civic drawings too exotic or too loud to repeat: once per city, in its core. */
// prettier-ignore
const LANDMARKS = new Set([
  "pktvtower1", "pkrussiancathedral", "pktriumph", "pkpagoda01", "pkrmaxmosque",
  "pkobservatory",
]);
/**
 * Drawings no longer chosen: the saturated white-and-red clock tower that stood
 * as the landmark of town after town (04.1 review). The code-drawn `village`
 * family (cabins, barns, windmills) is retired as a whole: its density and
 * outlines do not match the rest of the city.
 */
// prettier-ignore
const RETIRED = new Set([
  "pkrmaxclocktower",
  // 04.2 review round 1: a white sign bubble baked into the sprite; a facade of statues.
  "pkc0621", "pkblock6r0224c0621r0832c1015", "pkc0918",
  // Off-style houses: a flat pink box on a near-black lot, dark lots, saturated red
  // or orange roofs, a stark white-and-blue box, a dark gothic tower house.
  "pkr0115", "pkr0314", "pkr0213", "pkr0214", "pkr0113", "pkr0518", "pkr0224",
  // Vivid green and blue facades that outshout every street they stand on.
  "pki0633", "pki0645", "pki0529", "pkc0060", "pkc0160",
]);
/**
 * 3 × 3 lot versions whose import sampled a near-black lot from the building's own
 * shadow (04.2 review round 2): the building stands on a dark slab. The 2 × 2
 * originals stay in use.
 */
const RETIRED_LOTS = new Set(["pki0120x3", "pkc0840x3"]);
/** Heavy industry (cooling towers, power stations, tank farms, gasholders, silos). */
// prettier-ignore
const HEAVY = new Set([
  "pki0630", "pki0659", "pki0136", "pki0513", "pki0515", "pki0518", "pki0527",
  "pki0519", "pki0525", "pki0526", "pki0625", "pki0607", "pki0608", "pki0704",
]);
/**
 * Drawings that read as the same building at a glance: one artist's series of
 * facades, or code-drawn variants a, b, c of one model. Repeats of a family
 * nearby are avoided like repeats of a model.
 */
const LOOKALIKES: readonly (readonly string[])[] = [
  ["pkr0131", "pkr0133", "pkr0134", "pkr0135", "pkr0137", "pkr0138", "pkr0139", "pkr0145", "pkr0146", "pkr0149"],
  ["pkr0127", "pkr0227", "pkr0327", "pkr0219"],
  ["pkr0525", "pkr0527", "pkr0528", "pkr0619", "pkr0622", "pkr0129"],
  ["pkr0631", "pkr0632"],
  ["pkr0717", "pkr0718"],
  ["pkr0834", "pkr0836"],
  ["pkr0720", "pkr0723", "pkr0724"],
  ["pkr0014", "pkr0020"],
]; // prettier-ignore
const LOOKALIKE = new Map(LOOKALIKES.flatMap((g) => g.map((m) => [m, g[0]!] as const)));

/** The family of look-alike drawings a drawing belongs to. */
export function lookalikeOf(manifestId: string): string {
  const model = modelName(manifestId);
  return LOOKALIKE.get(model) ?? (model.startsWith("hd") ? model.replace(/[a-d]$/, "") : model);
}

/** "civic-pkstpeterx3-l23" → "pkstpeter": a drawing and its larger lot are one model. */
export function modelName(manifestId: string): string {
  let name = names.get(manifestId);
  if (name === undefined) {
    name = (manifestId.split("-")[1] ?? "").replace(/x3$/, "");
    names.set(manifestId, name);
  }
  return name;
}
const names = new Map<string, string>();

const HD_STYLES: readonly [prefix: string, style: Style][] = [
  ["hdbungalow", "modernhouse"],
  ["hdcubehouse", "modernhouse"],
  ["hdgablehouse", "house"],
  ["hdvilla", "villa"],
  ["hdrowhouses", "terrace"],
  ["hdtownhouse", "terrace"],
  ["hdtenement", "flats"],
  ["hdflats", "flats"],
  ["hdshophouse", "shop"],
  ["hdoffice", "office"],
  ["hdglasstower", "office"],
  ["hdworkshop", "works"],
  ["hdtankyard", "works"],
];

const FAMILY_STYLE: Record<Family, Style> = {
  brick: "flats",
  civic: "civic",
  industrial: "works",
  modern: "office",
  residential: "house",
  village: "cottage",
};

const styles = new Map<string, Style>();

export function styleOf(manifest: Pick<BuildingManifest, "id" | "family">): Style {
  const hit = styles.get(manifest.id);
  if (hit) return hit;
  const model = modelName(manifest.id);
  let style: Style = FAMILY_STYLE[manifest.family];
  const hd = HD_STYLES.find(([prefix]) => model.startsWith(prefix));
  if (hd) style = hd[1];
  else if (
    RETIRED.has(model) ||
    RETIRED_LOTS.has(manifest.id.split("-")[1] ?? "") ||
    manifest.family === "village"
  )
    style = "retired";
  else if (HEAVY.has(model)) style = "heavy";
  else if (LANDMARKS.has(model)) style = "landmark";
  else if (manifest.family === "residential") {
    if (COTTAGES.has(model)) style = "cottage";
    else if (VILLAS.has(model)) style = "villa";
    else if (MODERN_HOUSES.has(model)) style = "modernhouse";
  } else if (manifest.family === "brick" && HISTORIC.has(model)) style = "historic";
  styles.set(manifest.id, style);
  return style;
}

/**
 * Styles each character prefers, best first. The later ones are compatible
 * neighbours (flats in an old town, a shop among terraces): each step costs
 * a little, less than a look-alike next door, so a quarter keeps its main
 * style for most buildings and mixes in the others instead of repeating itself.
 */
const PREFER: Record<Character, readonly Style[]> = {
  business: ["office", "flats", "shop", "landmark", "civic", "historic"],
  oldtown: ["historic", "shop", "flats", "terrace", "civic", "landmark", "office"],
  market: ["shop", "flats", "terrace", "office", "historic", "civic"],
  terraces: ["terrace", "flats", "historic", "shop", "civic"],
  works: ["works", "heavy", "flats", "terrace", "shop", "modernhouse"],
  garden: ["house", "villa", "cottage", "civic", "modernhouse"],
  estate: ["modernhouse", "house", "cottage", "flats"],
  hamlet: ["cottage", "house", "villa", "civic"],
};

/**
 * How badly a drawing fits a neighbourhood: 0 for its first style, a little
 * more for each later one, a lot for a style it does not list or for heavy
 * industry in a block capped below three storeys (`cap`, next to houses). Retired
 * drawings come last of all.
 */
export function styleMisfit(character: Character, manifest: BuildingManifest, cap = 3): number {
  const style = styleOf(manifest);
  if (style === "retired") return REJECTED;
  // Heavy industry only where nothing lower stands next door.
  if (style === "heavy" && cap < 3) return 1000;
  const i = PREFER[character].indexOf(style);
  return i === -1 ? 1000 : i * 2;
}

/**
 * The family and level a building is drawn with in its neighbourhood, at most
 * `cap` storeys (the step down towards lower neighbourhoods next door). `roll`
 * is a number from the repository's seed, for the few public buildings; `civic`
 * false when the city has all the public buildings it needs.
 */
export function districtLook(
  traits: BuildingTraits,
  character: Character,
  cap: number,
  roll: number,
  civic = true,
): BuildingTraits {
  const { family, footprint: f, level } = traits;
  const look = (fam: Family, l: number): BuildingTraits => ({
    ...traits,
    family: fam,
    level: Math.max(1, Math.min(l, cap)),
  });
  if (family === "civic") return look("civic", level);
  const tall = f >= 2 ? Math.max(level, 2) : level;
  switch (character) {
    case "business":
      // Now and then a signature building on the skyline, while the city has room
      // for another public building.
      if (f >= 2 && civic && roll % 6 === 0) return look("civic", 3);
      if (f === 1 && family !== "modern") return look("brick", tall);
      return look("modern", tall);
    case "oldtown":
      if (f >= 2 && f <= 3 && civic && roll % 5 === 0) return look("civic", Math.max(level, 2));
      return look("brick", tall);
    case "market":
      if (f >= 2 && f <= 3 && family === "brick" && civic && roll % 4 === 0)
        return look("civic", level);
      if (family === "modern" && f >= 2) return look("modern", 1);
      if (family === "residential" || family === "village" || family === "industrial")
        return look("brick", level);
      return look(family, level);
    case "terraces":
      if (f >= 2 && f <= 3 && civic && roll % 6 === 0) return look("civic", level);
      return look("brick", level);
    case "works":
      if (family === "industrial") return look("industrial", level);
      if (f >= 2 && roll % 2 === 0) return look("industrial", Math.min(level, 2));
      return look("brick", Math.min(level, 2));
    case "garden":
      if (f === 4 && civic && roll % 3 === 0) return look("civic", level);
      return look("residential", Math.min(level, 2));
    case "estate":
      return look("residential", Math.min(level, 2));
    case "hamlet":
      if (f >= 2 && f <= 3 && civic && roll % 9 === 0) return look("civic", 1);
      return look("residential", Math.min(level, 2));
  }
}

/** The highest level a zone's buildings reach beside a neighbour of the lower zone. */
const STEP_CAP: Record<Zone, number> = { core: 3, midtown: 3, suburb: 2 };

/**
 * Most storeys for a block of `zone` whose lowest neighbouring zone is `lowest`:
 * a core block beside the suburbs steps down to mid-rise, a midtown block beside
 * them to two storeys, so the skyline falls in steps instead of a cliff.
 */
export function levelCap(zone: Zone, lowest: Zone): number {
  if (zone === "suburb") return STEP_CAP.suburb;
  if (lowest === "suburb") return 2;
  if (zone === "core" && lowest === "midtown") return 3;
  return STEP_CAP[zone];
}
