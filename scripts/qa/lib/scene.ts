// A QA scene: one fixture city, as the dev page shows it (src/ui/city/CityView.tsx),
// generated here in Node with the real art catalogue, so audits see what players see.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type RgbaImage, createCatalog, withPlaceholders } from "../../../src/core/assets";
import { generateCity, generateOutskirts } from "../../../src/core/generation";
import { type CityModel, parseCityInput } from "../../../src/core/model";
import {
  type Orientation,
  type RenderList,
  TILE_32,
  buildRenderList,
} from "../../../src/core/view";
import { grownInput } from "../../../src/ui/city/growth";
import { readAssets } from "../../lib/readAssets";

export interface Scene {
  /** Short name used in file names and reports. */
  name: string;
  fixture: "tiny" | "typical" | "medium" | "large" | "edge-cases";
  owner?: string;
  repos?: number;
}

/** The query string of the dev page for a scene. */
export function sceneQuery(
  scene: Scene,
  view: { o?: Orientation; zoom?: number; at?: { x: number; y: number } } = {},
): string {
  const q = new URLSearchParams({ fixture: scene.fixture });
  if (scene.owner) q.set("owner", scene.owner);
  if (scene.repos) q.set("repos", String(scene.repos));
  if (view.at) q.set("at", `${view.at.x},${view.at.y}`);
  if (view.zoom) q.set("zoom", String(view.zoom));
  if (view.o) q.set("o", String(view.o));
  return q.toString();
}

export interface Art {
  catalog: ReturnType<typeof createCatalog>;
  /** Tile sprites (ground, roads, water, decorations) by texture key. */
  tiles: Map<string, RgbaImage>;
}

let art: Art | undefined;
/** The art in `assets/`, read once. */
export function loadArt(root = "assets"): Art {
  if (art) return art;
  const { buildings, tiles } = readAssets(root);
  const loaded: Art = {
    catalog: createCatalog(withPlaceholders(buildings.map((b) => b.manifest))),
    tiles: new Map(tiles.flatMap((t) => t.sprites.map((s) => [s.textureKey, s.image] as const))),
  };
  art = loaded;
  return loaded;
}

export interface BuiltScene {
  scene: Scene;
  model: CityModel;
  surroundings: ReturnType<typeof generateOutskirts>;
  /** Render lists by orientation, built on demand. */
  view(o: Orientation): RenderList;
}

export function buildScene(scene: Scene): BuiltScene {
  const { catalog } = loadArt();
  const raw = JSON.parse(readFileSync(join("fixtures", `${scene.fixture}.json`), "utf8"));
  const parsed = parseCityInput(raw);
  const grown = scene.repos ? grownInput(parsed, scene.repos) : parsed;
  const input = scene.owner ? { ...grown, owner: scene.owner } : grown;
  const model = generateCity(input, catalog);
  const surroundings = generateOutskirts(input.owner, model);
  const lists = new Map<Orientation, RenderList>();
  return {
    scene,
    model,
    surroundings,
    view(o) {
      let list = lists.get(o);
      if (!list) lists.set(o, (list = buildRenderList(model, o, TILE_32, surroundings)));
      return list;
    },
  };
}

/**
 * The standard scene set: every archetype (demo0..demo7 cover them) at three
 * sizes, plus the small fixtures. Same scenes before and after a change.
 */
export const STANDARD_SCENES: Scene[] = [
  { name: "tiny", fixture: "tiny" },
  { name: "typical", fixture: "typical" },
  { name: "medium", fixture: "medium" },
  ...["demo0", "demo1", "demo2", "demo3", "demo4", "demo6", "demo7"].flatMap((owner) =>
    [10, 100, 400].map((repos): Scene => ({
      name: `${owner}-${repos}`,
      fixture: "large",
      owner,
      repos,
    })),
  ),
];

/** Scenes picked by name or prefix (comma separated), or all of them. */
export function pickScenes(filter?: string): Scene[] {
  if (!filter) return STANDARD_SCENES;
  const wanted = filter.split(",");
  const out = STANDARD_SCENES.filter((s) =>
    wanted.some((w) => s.name === w || s.name.startsWith(w)),
  );
  // Ad-hoc scene: owner-repos, e.g. "octocat-250".
  for (const w of wanted)
    if (!out.some((s) => s.name.startsWith(w))) {
      const m = /^(.+)-(\d+)$/.exec(w);
      if (m) out.push({ name: w, fixture: "large", owner: m[1], repos: Number(m[2]) });
    }
  return out;
}
