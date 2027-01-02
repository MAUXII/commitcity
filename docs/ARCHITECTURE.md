# CommitCity — Technical Architecture

| | |
|---|---|
| **Status** | Draft — Phase 0 (Discovery & Specification) |
| **Audience** | Developers and technical reviewers |
| **Related docs** | [`VISION.md`](./VISION.md), [`ART_DIRECTION.md`](./ART_DIRECTION.md), [`ROADMAP.md`](./ROADMAP.md) |

This document describes **how CommitCity is built**: the stack, the layers of the system, the data models, and the procedural generation algorithm. It is a specification, not an implementation. Code samples are illustrative TypeScript types, not final APIs.

Each decision is marked as **Confirmed**, **Proposal** (to be validated, usually by a milestone), or **Open**.

---

## 1. Architectural principles

1. **Generation is pure.** City generation is a deterministic function with no I/O, no DOM, no rendering library, no clock, and no global randomness. It can run in Node, in the browser, or in a test.
2. **Rendering is a consumer.** The renderer only draws a model it receives. It never decides where things go.
3. **Data is normalized at the edge.** External data (GitHub API, fixtures) is converted into a small internal format before anything else sees it.
4. **Content is data.** Building types come from asset manifests, not from code.
5. **Add infrastructure only when a milestone needs it.** No database, queue, or service before a concrete requirement.

## 2. Stack evaluation

| Technology | Verdict | Reasoning | Status |
|---|---|---|---|
| **TypeScript** (strict) | Keep | Shared types between generation, rendering, and UI; essential for contributors. | Confirmed |
| **Next.js (App Router)** | Keep | Public city pages need server rendering, caching, and social preview images; it deploys natively to Vercel's free tier. The renderer itself runs only on the client. `cacheComponents` and `partialPrefetching` are on (milestone 5.1), so caching uses `use cache` (§10); pages that read the query string render it inside `<Suspense>`. | Confirmed |
| **PixiJS v8** | Keep | Mature WebGL/WebGPU 2D sprite renderer with batching, texture atlases, and nearest-neighbor scaling. Fits a sprite-based isometric city. | Confirmed — Milestone 1.1 (phone measurement pending, #10) |
| **@pixi/react** | Defer | Declaring thousands of sprites as React elements adds reconciliation overhead and makes sorting and culling harder to control. Proposal: PixiJS used imperatively inside one client component; React is used for UI only. Can be revisited. | Proposal |
| **Tailwind CSS** | Keep (UI only), when needed | Fast, consistent styling for panels and pages. Never used inside the canvas. Not added yet: the two product pages of milestone 5.2 use one plain stylesheet (`src/app/globals.css`). Revisit when the UI grows. | Deferred |
| **Zustand** | Keep (small), when needed | Lightweight store for UI state (selection, panels, orientation). Not used for city data or per-frame camera updates. Not added yet: milestone 3.2 needed only one component's state (§8). | Deferred |
| **Vitest** | Keep | Fast unit tests; generation is pure, so it is highly testable. | Confirmed |
| **tsx**, **pngjs** (dev only) | Keep | `tsx` runs the asset scripts in TypeScript with the same `@/` imports as `src/core`, so the rules are shared, not copied. `pngjs` reads and writes PNGs in Node with no native build step. | Confirmed (milestone 4.1) |
| **PostgreSQL** | Defer | No requirement yet. Public pages can be served from cached API results. It may become necessary for timelapse history or rate-limit protection. | Confirmed (deferred) |
| **GitHub API** | Keep | GraphQL, server side only (§10). | Confirmed (milestone 5.1) |
| **Package manager** | pnpm | Fast, strict dependency resolution, common in open-source projects. | Proposal |

### Alternatives considered for rendering

| Option | Why not (for now) |
|---|---|
| Canvas 2D | Simple, but slower for thousands of sprites, and no batching; would likely need a rewrite later. Good fallback if PixiJS proves problematic. |
| Phaser | A full game framework (physics, scenes, input) is more than we need; harder to integrate with Next.js pages. |
| Three.js (orthographic) | Designed for 3D; pixel-art sprites work, but depth and pixel-perfect scaling fight the engine. Contradicts the "not 3D" direction. |

## 3. System layers

```
┌────────────────────────────────────────────────────────────┐
│  UI (React, Tailwind, Zustand)                             │
│  pages, panels, controls, URL state                        │
├────────────────────────────────────────────────────────────┤
│  Renderer (PixiJS, client only)                            │
│  sprites, camera, culling, hit testing                     │
├────────────────────────────────────────────────────────────┤
│  View (pure TypeScript)                                    │
│  CityModel + orientation  →  sorted RenderList             │
├────────────────────────────────────────────────────────────┤
│  Generation (pure TypeScript)                              │
│  CityInput + AssetCatalog  →  CityModel                    │
├────────────────────────────────────────────────────────────┤
│  Data (adapters)                                           │
│  fixtures / GitHub API  →  CityInput                       │
└────────────────────────────────────────────────────────────┘
```

**Dependency rule (Confirmed):** a layer may import only from layers *below* it. `generation` and `view` must not import React, PixiJS, Next.js, or browser APIs. This is enforced by lint rules once code exists.

### 3.1 Repository layout (proposal)

A single Next.js application. No monorepo until a second package is genuinely needed.

```
commitcity/
  docs/                     project documentation
  assets/                   source art (see ART_DIRECTION.md §12)
  fixtures/                 sample CityInput JSON files for development and tests
  src/
    core/
      model/                shared types (CityInput, CityModel, …)
      random/               seeded PRNG and hashing
      generation/           CityInput → CityModel
      view/                 CityModel + orientation → RenderList
      assets/               manifest types and catalog
    data/                   adapters (fixtures, GitHub)
    renderer/               PixiJS code (client only)
    ui/                     React components and stores
    app/                    Next.js routes
  scripts/                  asset validation and atlas packing
```

## 4. Data models

### 4.1 Input: `CityInput`

The normalized, source-independent input to generation.

```ts
interface CityInput {
  owner: string;               // GitHub login, used for the city seed
  snapshotAt: string;          // ISO date the data was fetched
  repos: RepoInput[];
}

interface RepoInput {
  id: string;                  // stable GitHub node id
  name: string;
  description: string | null;
  createdAt: string;           // ISO date — drives placement order
  pushedAt: string | null;     // last activity
  primaryLanguage: string | null;
  stars: number;
  commitCount: number | null;  // may be unavailable (see §10)
  isFork: boolean;
  isArchived: boolean;
}
```

### 4.2 Assets: `BuildingManifest` and `AssetCatalog`

Matches `ART_DIRECTION.md` §12.

```ts
type Orientation = 0 | 1 | 2 | 3;
type Family = "residential" | "brick" | "modern" | "industrial" | "civic";
type Variant = "default" | "abandoned";

interface BuildingManifest {
  id: string;
  family: Family;
  footprint: 1 | 2 | 3 | 4;
  levels: number[];            // e.g. [1, 2]
  views: Orientation[];        // available views, at least [0]
  symmetric: boolean;
  variants: Variant[];
  authors: string[];
  license: string;
  aiAssisted: boolean;
}

interface AssetCatalog {
  version: string;             // hash of all manifests
  buildings: BuildingManifest[];
}
```

### 4.3 Output: `CityModel`

The complete, orientation-independent description of a city. World coordinates are integer tile coordinates; `(0, 0)` is the city center.

```ts
interface CityModel {
  generatorVersion: number;    // bumped on any change to the algorithm
  catalogVersion: string;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  ground: GroundTile[];
  roads: RoadTile[];
  buildings: Building[];
  decorations: Decoration[];   // trees, bushes, props
  aggregates: Aggregate[];     // grouped repositories (> 300, see §6.7)
}

interface Building {
  repoId: string;
  manifestId: string;
  origin: { x: number; y: number };   // top (back) corner of the footprint
  footprint: 1 | 2 | 3 | 4;
  family: Family;                      // resolved family, also used by placeholders
  facing: Orientation;                 // side that faces the road
  level: number;
  variant: Variant;
  isAnnex: boolean;
}

interface RoadTile { x: number; y: number }       // shape resolved in the view layer
interface GroundTile { x: number; y: number; kind: "grass" | "dirt" | "pavement"; variant: number }
interface Decoration { x: number; y: number; kind: string; variant: number; repoId: string }
interface Aggregate { origin: { x: number; y: number }; repoIds: string[] }
```

### 4.4 View: `ViewState` and `RenderList`

```ts
interface ViewState {
  orientation: Orientation;    // 0 only in current scope
  zoom: 1 | 2 | 3 | 4;         // integer scale
  center: { x: number; y: number }; // world position at screen center
}

interface RenderItem {
  layer: "ground" | "road" | "object";
  textureKey: string;          // see the key formats below
  screenX: number;             // integer pixels at 1x
  screenY: number;             // tiles: top vertex; objects: footprint front vertex
  depth: number;               // draw order within the layer
  pickId?: string;             // repoId for hit testing (buildings only)
}

interface RenderList {
  ground: RenderItem[];        // sorted by view (y, x)
  roads: RenderItem[];         // sorted by view (y, x)
  objects: RenderItem[];       // buildings and decorations, topologically sorted (§7.2)
}
```

`buildRenderList(model, orientation, tile)` in `src/core/view/renderList.ts` is pure: the same model and orientation always give the same list. **Confirmed** (milestone 3.1). Texture keys:

| Item | Key | Notes |
|---|---|---|
| Ground | `ground/<kind>/<variant>` | |
| Road | `road/<mask>` | Neighbor mask in view space: 1 = +x, 2 = +y, 4 = −x, 8 = −y. |
| Building | `building/<manifestId>/view-<v>/<variant>/level-<n>` | `v = rotateSide(facing, orientation)`. |
| Decoration | `decoration/<kind>/<variant>` | |



| Rule | Status |
|---|---|
| Generation never calls `Math.random`, `Date.now`, or anything locale- or environment-dependent. | Confirmed |
| Randomness comes from a small seeded PRNG implemented in the repository: `sfc32`, seeded through the `cyrb128` string hash, with `cyrb53` for single hashes. No dependency; only 32-bit integer math (`src/core/random`). | Confirmed (Milestone 2.1) |
| **Every repository has its own random stream**, seeded from `hash(owner + ":" + repo.id)`. Adding a repository never changes the random choices of another. Each decision type gets its own stream (`owner:id/building`, `owner:id/decoration`, …), so drawing one more number for one never shifts another. | Confirmed |
| All sorting uses explicit, total tie-breakers (for example `createdAt`, then `id`). | Confirmed |
| Only integer math for positions. | Confirmed |
| `generatorVersion` is bumped whenever output for the same input could change. Stability is guaranteed only within one version. | Confirmed |
| Test: generating the same fixture twice produces deep-equal models, and the model for each fixture is stored as a snapshot. | Confirmed |

## 6. Procedural generation

### 6.1 Overview

```
CityInput
  → normalize & sort repos (createdAt, id)
  → select individual repos (≤ 300) and aggregates
  → map each repo to building attributes (family, footprint, level, variant)
  → pack buildings side by side along the streets (chronological, blocks in terrain-driven growth order)
  → choose each building's drawing, avoiding its neighbours' drawings
  → lay roads, parks, ground and nature
  → CityModel
```

### 6.2 City grid: streets and blocks

The city is a grid of **blocks** of different sizes, separated by 1-tile roads. Every column of blocks has its own width and every row its own depth, from 4 to 10 tiles, picked by `hash(owner, axis, index)`; the center block is at least 6 × 6. Blocks are therefore rectangles of many shapes, not identical squares. Implemented in `src/core/generation/grid.ts` (generator version 3).

```
 R R R R R R R R R R R R R
 R [b][b][b] R [b][b][b][b] R …
 R  .  .  .  R [b]        R
 R [b][b]    R [b][b][b][b] R
 R R R R R R R R R R R R R
```

- **Buildings stand side by side.** Each building occupies only its own footprint. A block is filled around its edge: along the front-left side, then front-right, back-right and back-left, each building taking the first free spot against the road where its footprint fits, facing that road. Across the road, the next block does the same, so streets get a building on each side and tall buildings form a skyline. Implemented in `src/core/generation/packing.ts`.
- About one building in eight keeps a one-tile garden beside it (`hash(owner, repo id)`), so a street is not a solid wall.
- The space behind the buildings in a block is a backyard: grass and the occasional grove.

**Trade-off (generator version 3):** packing makes the city dense and city-like, but a building that grows (more stars) can push the buildings placed after it. Version 2 gave every repository a fixed 4 × 4 lot so that nothing ever moved, at the cost of a sparse grid of identical lots; the owner chose density. See `docs/decisions/0002-*` and §12.

### 6.3 Placement order: chronological growth

1. Repositories are sorted by `createdAt`, then `id`.
2. **Main street first.** The first buildings line both sides of the road between the center block and the block in front of it, taking turns from one side to the other, until that street is full. A town of a few repositories is one short street with houses facing each other.
3. Every other building goes to the first block, in **growth order** (§6.11), with room for its footprint. Until generator version 20 this was a square spiral (`spiral.ts`, still used by tests); since version 21 the order follows the terrain.
4. A block marked as a park (§6.6), on water, too steep to terrace or left green between neighbourhoods is skipped.

Result: the oldest repositories form the city center, and the city grows outward from it, along its roads and shores, like a real settlement.

**Stability guarantees (generator version 3):**

| Change | Effect |
|---|---|
| New repository created | Placed after all existing ones. Nothing else moves. |
| Repository gets more commits, or is archived | Its own building changes level or condition. Nothing else moves. |
| Repository gets more stars and its footprint changes | Its building changes size; buildings placed after it may move. *Accepted* (see `docs/decisions/0002-*`). |
| Repository deleted, or data scope changed | Newer repositories may move. *Accepted limitation* (see §12). |
| `generatorVersion` changes | The city may change. Documented in release notes. |

**Timelapse:** a city at date `T` is generated from the repositories with `createdAt ≤ T`. Because placement only depends on earlier repositories, every building keeps its position at every later date, as long as footprints do not change.

### 6.3.1 Villages

An account with **8 or fewer** repositories is a **village**: every building keeps the `village` family in the model, whatever its language, and is drawn as a **hamlet** (§6.12): cottages and traditional houses at the detail of the rest of the city. The ninth repository turns the village into a town, and buildings take their language families again. The `village` family is never chosen for an unknown language. Since generator version 22 the old code-drawn `village` drawings (cabins, barns, windmills) are no longer chosen; they stay in the catalogue for placeholders and history.

### 6.4 Districts

`VISION.md` lists "primary language → district". With chronological placement, spatially grouping languages into districts would conflict with stability (a new language would need space somewhere).

- **Current scope (Proposal):** language determines the **building family** (style), not position. Visual clusters still emerge because developers tend to use the same language in the same period.
- **Neighbourhoods (generator version 22):** districts by character rather than by language, §6.12.

### 6.5 Repository-to-building mapping

All thresholds are **proposals** to be tuned with real data.

| Attribute | Rule |
|---|---|
| **Footprint** | The larger of two scales. Stars, on a log scale: 0–9 → 1, 10–99 → 2, 100–999 → 3, ≥ 1000 → 4. Commits, so an everyday developer's active projects are big buildings even without stars: < 100 → 1, < 400 → 2, < 3000 → 3, ≥ 3000 → 4 (unknown → 1). Forks use stars only, since their commits are mostly their upstream's. |
| **Level** | From `commitCount`: < 50 → 1, < 500 → 2, ≥ 500 → 3. If `commitCount` is unknown, level 1. |
| **Family** | From `primaryLanguage` through a mapping table (for example web languages → `modern`, systems languages → `industrial`, scripting languages → `brick`, documentation/config → `residential`). Unknown languages: chosen from the repository's random stream, never `village`. In a village (§6.3.1) every building is `village`. |
| **Variant** | `abandoned` if archived, otherwise `default`. |
| **Wings** | A busy repository grows extra buildings beside its main one: one wing per 300 commits, at most 3, none for forks. A wing is one size smaller than the main building (minimum 1), shares its family, level and variant, and is placed right after it, so it stands beside it along the street. Every wing shows the same repository on hover and selection. |
| **Houses** | Every month of `CityInput.activity` with contributions is a house (`repoId` `month:YYYY-MM`): family `residential` (`village` in a village), 2 × 2 from 150 contributions, else 1 × 1; level 1 under 20 contributions, 2 under 80, else 3. Houses and repositories are placed together in time order (a month at its first day), so a new month or repository only ever adds at the edge. Hover and selection show the month and its counts. |
| **Annex** | Forks: footprint reduced by one (minimum 1) and `isAnnex = true`. |
| **Manifest** | Chosen among manifests matching family, footprint, level, and variant (see below). If none match, relax family first, then level. A placeholder exists for every footprint, so the search always succeeds. |

**Manifest choice uses rendezvous hashing (Proposal):** each candidate manifest gets a score `hash(repoSeed + manifest.id)` and the highest score wins. When artists add a new building type, only a small fraction of buildings switch to it, instead of the whole city reshuffling as a simple `hash % count` would cause.

### 6.6 Roads, ground, nature and parks

- **Roads.** A full block is closed by roads on all four sides. A block still filling up only has road in front of its buildings (one tile beyond each end), so a small town is a street and not a ring of asphalt. Road shapes (straight, corner, T, crossing) are **not** stored; the view layer derives them from neighbors, so they stay correct under rotation. **Confirmed** (milestone 3.1): each road tile gets a 4-bit mask of its view-space neighbors, which picks one of 16 textures.
- **Ground** fills the city bounds (everything built plus a 4-tile margin of countryside, 5 for a village), with variants from a position-based hash (`hash(seed, x, y)`), so ground never depends on repository order. Free tiles next to an abandoned building are dirt; tiles under woods and groves are `forest` floor, and a few round patches of open grass are a lighter `meadow`.
- **Geography** (`generation/geography.ts`). Each account gets one archetype from a hash of its login: a coast with a bay and islands, a cape between two seas, a river town, a lake district, a forest settlement, open plains or a valley between pine highlands. Water is a pure function of world position; the center block and the main street are always dry. Blocks whose ground or street ring would touch water are skipped; streets cross rivers on bridges chosen per crossing (§6.10). The countryside around the town (`generation/landscape.ts`) has beaches and rocky or reedy banks near water, farmland in whole parcels with tracks and hedgerows between them, woods with clearings, rock outcrops, and thins out toward the map edge; the renderer continues the edge land or open water to the horizon (`renderer/city/backdrop.ts`). A river meanders naturally, in town too, narrower near the centre.
- **Relief** (`generation/terrain.ts`, §6.10). A ground tile may carry a height `h` in world pixels, taken from the natural terrain and graded down next to anything built, so every street and building stands at 0. Ground too steep to farm is rock, high ground grows conifers. The render list gives each tile the heights of its four corners (the average of the tiles sharing each vertex) and lifts what stands on a tile by the height under its center. The renderer bends a sloped tile over its corners as a textured mesh (two triangles over the tile's repeating pattern, reaching a pixel or two into its neighbours) and paints the light per chunk (`renderer/city/shading.ts`): a light per vertex from the slope around it, interpolated across each tile like Gouraud shading, drawn as one overlay in normal blending (black for shade, warm sunlight for slopes facing the light). Depth sorting is unchanged, because what is built is flat and each tree stands on one tile; cliffs, height levels for buildings and roads on slopes would need height-aware sorting.
- **Land beyond the map** (`generation/outskirts.ts`). A ring of 26 tiles around the map is generated from the same terrain (rivers, coasts, hills, woods, farms), outside the city model, so it changes no city and agrees with the map at any size; its outermost tiles level off. It is drawn with the map: its ground in the same chunks at one texel per world pixel (a level of detail; flat tiles there are pattern meshes so the reduced cache leaves no seams), its trees inside the ground chunks. Past the ring the backdrop continues the edge land or open water.
- **Shores** (`renderer/city/shores.ts`). Tiles within two steps of a shore are painted per pixel from a continuous signed distance to the water (a softmin over tile centers plus noise), so coasts do not follow the tile grid: shallow to deep bands by distance from the land, surf, beaches, mud, rocks, quay walls on canals.
- **Farms** (`generation/farms.ts`). Some field parcels have a farmstead (4 × 4 tiles) or a farmhouse (2 × 2) in a corner, with a grass yard; decorations may stand on more than one tile (`Decoration.size`, vegetation manifests' `footprint`).
- **Nature.** Free land grows **wilder away from anything built**: each tile's distance to the nearest road, building or park sets a wildness (0 beside them, about 26 more per tile, with a ragged per-3 × 3 jitter), which is its chance of a tree or bush, so the countryside closes in as woods and an unbuilt block fills with trees while streets stay open. Closer in, trees grow in a few **groves**: the world is cut into 6 × 6 cells, and a cell holds a small round grove around a hashed center with a low chance (lower inside blocks than in the countryside). Elsewhere only a rare bush or flowers. Gardens between buildings get flowers, bushes or a tree; dirt gets weeds. Everything is a position hash, so nature never depends on repository order; it only gives way where a building or road now stands.
- **Parks.** About one block in ten holds no repository and becomes a park: a pond with a shore, a garden with a fountain, or, on small blocks, a paved plaza. Never one of the first four blocks or the main street, and never two within five blocks of each other in growth order. A park only appears once the city has grown past it and three of the four blocks beside it are built, and only if no earlier park candidate in growth order is within two blocks, so a village has none, no park or plaza stands alone at the town's edge and ponds do not cluster. A candidate that is not shown stays nature. Water is ground, auto-tiled like roads from a 4-bit mask of water neighbors, and no decoration sits on it.
- **Town square** (07.2). One block further along the main street (or, failing that, touching its blocks; the first of growth order 2 to 6 small enough for a paved plaza, else the smallest, which becomes a formal garden) is kept for the town square from the start. It opens once the town has 12 buildings, without waiting for the blocks round it, so a town of 15 to 100 repositories, which rolled parks rarely reach, has a heart: first as a village common (park kind `green`: lawn, a walk along and across it, a pavilion or fountain, groves of trees), then, once two built blocks stand beside it, laid out as the square for good. The block depends only on the grid and the terrain, so it is the same at every size; parks near it pass over its style. A square at least twice as long as wide is laid out in three zones (café terrace, monument, flowerbeds). Streets beside any park are residential streets with sidewalks (unless an avenue), so its paths meet a pavement; a road touching a park only at a corner counts too, so the bends match. A fountain or pavilion at the meeting of paths stands on a landing of path (the one footpath allowed under another decoration).
- **No repeated skylines.** Each building chooses its drawing (§6.5) after the buildings placed before it, with a penalty for the same drawing within 8 tiles and for the same model in other colours within 3 tiles, closer repeats weighing more. Candidates with the lowest penalty compete by rendezvous score.

### 6.7 Large accounts (> 300 repositories)

As decided in `VISION.md`, up to 300 repositories are individual buildings (the number is a proposal pending a benchmark). The remaining repositories are ranked by significance (forks and archived first, then lowest activity and stars) and grouped into **aggregate lots** placed after the individual ones in growth order, each representing up to N repositories as one generic neighborhood. **Proposal; details in a later milestone.**

### 6.8 Collision handling

Collisions are avoided by construction: buildings are packed into free block tiles only, roads only occupy road tiles, and decoration only occupies free tiles. The generator still verifies the invariant **"no two occupants share a tile"** in tests (and in development builds), so a bug fails loudly instead of rendering overlaps.

### 6.9 Rotation compatibility

Rotation is a **view transform**, never a regeneration:

- Each world tile `(x, y)` is rotated around the city center by `90° × orientation` to get view coordinates.
- A building's sprite view is `(facing + orientation) mod 4`; if that view is missing, the renderer falls back as defined in `ART_DIRECTION.md` §8.
- A building's origin in view space is the rotated footprint corner that becomes the top corner.
- Depth sorting (§7.2) is always done in view coordinates.

Because `CityModel` never stores screen positions, rotation adds no new generation logic.

### 6.10 Terrain and urban growth

The natural land is its own pure module, `generation/terrain.ts` (ADR 0005): a function of the owner's login and the tile position only, never of the repositories, so a city of 5 and one of 400 repositories stand on the same rivers, coasts, hills, woods and fields. It is computed lazily in 32 × 32 tile chunks and cached per owner; `terrainFor(owner)` returns it.

| Query | Returns |
|---|---|
| `water(x, y)` | Natural water (`sea`, `lake`, `river`, `canal`, `pond`) or null |
| `waterDistance(x, y)` | Steps to the nearest water, 0 on water, capped at `WATER_REACH` (8) |
| `shore(x, y)` | Nearest water within `SHORE_REACH` (3) steps of a land tile, with its kind and distance |
| `height(x, y)` | Natural ground height in world pixels (0 at water level) |
| `slope(x, y)` | Largest rise to a neighbour, in world pixels; `relief(x, y, r)` is the height range in a square |
| `land(x, y)` | Natural cover: woods, highland conifers, clearing, meadow, field, track, hedgerow, rocks, bank, beach, grass |
| `buildable(x, y)` | Dry, off the bank, height ≤ `BUILD_HEIGHT` (12) and slope ≤ `BUILD_SLOPE` (6) |
| `areaBuildable(rect)` | Every tile of a block buildable: the city may grow into it |
| `suitability(x, y, use)` | 0–1 for `building` or `road`: slope and height lower it, woods and rocks cost a little, riverbanks and coasts within 2–4 steps gain; roads may cross rivers and canals (bridges) |
| `gradedHeight(h, d)` | Height after building: 0 on built tiles, then natural height capped at `GRADE` (5) px per step away |
| `farmable(t, x, y)` | A farm building may stand: a dry, level field |

**How the city uses it (implemented, generator version 19).** The town is founded in a lowland basin around `terrain.centre`; hills rise 10–30 steps out along a ragged line, so a growing city meets them. Blocks that are not `areaBuildable` are skipped, like wet ones, and the street network keeps their edges as roads so it stays connected; the city therefore grows along valley floors, riverbanks and coasts and around hills. Built tiles are level; the ground beside them is graded back to the natural height (`gradedHeight`), so a hill near town is cut locally, never flattened globally. Woods and fields give way to clearings only beside what is built. Outside built areas nothing depends on the city: the stability test in `terrain.test.ts` compares cities of 5, 25 and 100 repositories, and a 5 → 400 repository sweep over five archetypes showed no change of water or land cover away from built tiles (height differences only from grading within reach of the bigger city). In development, `/dev/city?fixture=large&owner=<login>&repos=<n>&at=<x>,<y>` previews any city size with a fixed camera.

**Infrastructure on the terrain (implemented, generator version 20).**

- *Roads out of town* (`generation/routes.ts`, a pure function of the terrain, cached per owner): two or three routes leave the centre in directions chosen by the owner's hash and run 96 tiles out. Each is an A* search over tile and heading: steep land (slope > `ROAD_SLOPE`) is closed, climbing and height cost more, turns cost extra, and rivers and canals are crossed straight on a bridge (lakes and the sea never). Tiles on the city's street lines are cheaper, so a route joins the grid where it can. Each route's profile is cut so it never climbs more than 4 px a tile, and the ground beside it is graded down to it. As the city grows, it takes over the parts of the routes that lie inside it.
- *Terraces* (`generation/levels.ts`): a block is built on a level terrace at its median natural height, rounded to `LEVEL` (8 px), then lowered so that it stands at most one level per block of distance above any block within `SMOOTH_REACH` (3) blocks; a block that would need cutting more than two levels is not built. A block whose relief exceeds `TERRACE_RELIEF` (24 px), or that has steep or wet tiles, is not built either, so hillsides are terraced, never flattened. Only building footprints and paving are `level`; lawns and gardens are soft ground and slope down to whatever is beside them. Street heights follow the terraces of the blocks beside them and are smoothed so a street never climbs more than `STREET_GRADE` (8 px) a tile. Soft ground around what is built is cut and filled back to its natural height at `GRADE` px per step. The model records the result: `GroundTile.h` with `level: true` on a flat terrace, and `RoadTile.h`.
- *Road categories* (`RoadTile.kind`, generator version 20): `street` (the default, with sidewalks and crossings) within `BUILT_REACH` (2) tiles of a building in a core or midtown block, `residential` near any other building; elsewhere the category of the route the road belongs to (the first route is an `avenue`, the second a `rural` road, the third a `track`). A town road with no buildings beside it takes the category of the route it leads to, up to the next junction, so a road keeps one look between junctions; anything left is `rural`. A junction belongs to the most important road that meets it (avenue, street, residential, rural, track, in that order), so a main road runs on through it and side roads change look where they leave it.
- *Bridges*: the street network is joined over its cheapest steps, where a climb or a water crossing costs more. Further bridges stand only where a street reaches both banks of a stretch of water at most `MAX_BRIDGE` (5) tiles wide, at least `BRIDGE_SPACING` (10) steps from another bridge. Rivers keep their natural course through town. A deck stands at least `DECK` (4 px, one pak128 height step) above the water.
- *Rendering* (`view/renderList.ts`): a straight road tile is level across and climbs as one plane along its length; junctions, curves, dead ends and bridge decks are level, and the straight tiles beside them ramp to meet them. A terrace is flat. Soft ground (grass, lawns, gardens) has no walls: each of its corners takes the lowest of the hard tiles (water, roads, terraces) that share it, so it forms a grass bank down to them. Where two hard tiles disagree along an edge facing the camera, a retaining wall fills the step (`RenderList.walls`, drawn as dressed stone). Buildings stand level on their terrace. Raised tiles in front of a lower building are drawn again among the objects (`cap`), so they hide the building's foot. A bridge tile is drawn as the back of a pak128 stone arch bridge under the road surface (`RenderList.under`), with its near parapet among the objects. A straight bank tile next to a deck that is exactly `RAMP_RISE` (4 px) higher is drawn as pak128's matching ramp (its side wall and parapets), so ramp and deck meet without a step.
- *Road art*: one road set per category (`assets/roads/<kind>`), imported from pak128 (`scripts/import/infrastructure.ts`) and colour-graded at import to neutral greys (`ROAD_GRADES`). Rural roads and tracks are `overlay` sets that leave grass showing inside the tile. See ART_DIRECTION.md §10.

The stability tests in `terrain.test.ts` check geography and layout separately. *Geographical stability*: the terrain away from built tiles is the same for every city size. *Layout stability*: buildings keep their tile, facing and level, and every street stays (only stretches of a road out of town give way where the town grows over them and its own streets take over), as a city grows from 25 to 60 to 120 repositories; `growth.test.ts` checks the same from 5 to 400.

### 6.11 Organic growth (generator version 21, Milestone 04.1)

`generation/growth.ts` gives the order in which the town takes up the blocks of its street grid. Like the terrain and the roads out of town, it depends on the owner alone (terrain, street grid, terraces, routes), never on the repositories, so a city of 5 repositories takes the first blocks of the same order as a city of 400 and only ever grows at its edges (ADR 0002). It is computed lazily and cached per terrain.

- **A priority flood over blocks.** The two blocks of the main street come first. Then a Dijkstra search spreads to neighbouring blocks, cheapest first; ties go to the block reached first, so the order never depends on how far it is asked for. The cost of growing into a block is its size, times:
  - an **owner's lobe noise** (cell 22 tiles) and a **lean** in one direction, so no two towns share an outline and none is symmetric;
  - **relief**: one plus the block's mean unsuitability (`terrain.suitability(…, "road")`, slope and height), weighted per archetype (valleys most), so the town prefers valley floors but can terrace up a hillside;
  - **corridors**: a block on a road out of town is cheaper, so the town grows along its roads;
  - **waterfront**: a block with water 2–4 steps away is cheaper (coasts, capes, rivers, lakes), so a coastal town stretches along its shore;
  - **sprawl**: each further ring costs 6 % more, so corridors do not run out into endless ribbons.
- **Blocks the town grows over but does not build on** keep their cost plus a penalty: wet blocks (on or beside a river or canal, +2: the town crosses rivers on bridges), steep blocks (+3.5), and **green** blocks (+2.2), where a second noise field leaves a wood or meadow between neighbourhoods (never within two blocks of the centre or on a road out of town). Blocks holding sea or lake are never entered. Streets may still cross green and steep blocks along their edges, so the network stays joined.
- **Satellite villages.** Once the town alone would have grown to flood cost `SATELLITE_COST` + `SATELLITE_GAP`, one to three satellites (by archetype and owner) are founded on the roads out of town, on the first buildable block past that point, 34–52 tiles from the centre. Each joins the flood at its own cost (4, 5.5, 7), so it appears as a separate village somewhere between 100 and 200 repositories, grows around its own heart and later meets the town. Its first three blocks are midtown once it has six built blocks; before that it is houses.
- **Zones by growth rank.** Core, midtown and suburb no longer follow square rings: the first 12 % of the town's built blocks (and both main-street blocks) are the core, the next 33 % midtown, the rest suburbs. A town of fewer than three built blocks is all houses, fewer than six has a main street of shops. Downtown pavement follows the core.
- **Roads.** Below 25 repositories the road out of town is a country road, not an avenue. A road out of town keeps its line straight through a block that is still filling up (when it crosses the block in a straight line at least two tiles from the block's side streets); only a full block, a park or a building sends it round. After the streets and roads are joined, the network is tidied in three steps:
  - `thinParallels`: tiles of any 2 × 2 square of road that no block fronts are dropped while the network stays joined, corners first so the road turns instead of leaving a stub, so two parallel roads never form a strip of adjacent junctions (and adjacent zebra crossings). Where two junctions still stand side by side, one branch goes if the network stays joined.
  - `pruneStubs`: a dead end that fronts no block or park and does not leave the map is cut back to the next junction. This removes roads that stop a tile short of another road and the small loops round empty grass that a house standing on the line of a road out of town used to leave.
  - Where the town grows over a road out of town, its own streets take over; the land keeps the road's cut, so the ground away from the town is the same at every size.
- **Whole fields.** A farm parcel is a field only if at least 80 % of its land is open and level (`WHOLE_FIELD` in `terrain.ts`), and then the whole parcel is farmed, over scattered wood, slope and rocks. Growth still reads the land without this rule, so building placement does not depend on it. In the city, a parcel within one tile of a built or block tile goes back to meadow or grass, so no scrap of field is left inside the town.
- **Land past the map.** The drawn countryside is at least `LAND_SPAN` (150) tiles across, so a village is not a small diamond. Past it the renderer's backdrop follows the terrain's own water: 2-tile cells out to 96 tiles, keeping only land joined to the drawn mainland (so islets do not show as flat blobs), and 16-tile cells beyond. Coasts and rivers continue past the drawn edge. The backdrop is flat grass and water without trees or shores; at the camera limit its edge is visible (a tracked P2).

| Archetype | Lobes | Corridor | Waterfront | Green above | Relief | Satellites |
|---|---|---|---|---|---|---|
| coast | 0.7 | 0.7 | 0.4 | 0.74 | 1.6 | 1–2 |
| cape | 0.7 | 0.7 | 0.45 | 0.74 | 1.6 | 1 |
| river | 0.75 | 0.65 | 0.5 | 0.72 | 1.4 | 1–2 |
| lakes | 0.8 | 0.7 | 0.5 | 0.7 | 1.4 | 1–2 |
| forest | 0.85 | 0.65 | 0.7 | 0.64 | 1.4 | 1–2 |
| plains | 0.45 | 0.75 | 0.75 | 0.78 | 1 | 2–3 |
| valley | 0.6 | 0.65 | 0.65 | 0.72 | 1.6 | 1–2 |

Tests (`growth.test.ts`): no road ends within two tiles of a road it does not lead to; a farmed parcel is a whole field or no field; the order starts at the main street and never repeats a block; every block touches an earlier block of its own centre; the order is the same however far it is asked for; 60 built blocks fill well under their bounding box (a spiral fills it); a coastal town has more blocks near the sea than a square town of the same size; satellites appear only in large towns; and for seven archetypes at 5, 25, 50, 100, 200 and 400 repositories, buildings never move, all roads form one network, every building faces a road and no junction stands beside another.

Cost: a town that follows a narrow valley or a coast spans a longer map than a square one: the 320-repository fixture (a valley) grew from 10 464 to 16 320 tiles and generates in about 46 ms against 37 ms before, while the cost per tile fell. Its time test therefore allows 50 ms per 10 464 tiles of map, the old budget per tile (a cache in `levels.street` pays for most of the rest).

### 6.12 Neighbourhoods (generator version 22, Milestone 04.2)

`generation/districts.ts`. A neighbourhood is a square of 3 × 3 blocks of the street grid, offset per owner and satellite. It takes a **character** from its zone: the core is a `business` quarter (offices and towers) or an `oldtown` (tall historic brick, shops, public buildings); midtown is a `market` (shops, flats, low offices) or `terraces` (brick row houses and flats); suburbs are `garden` (traditional houses and villas) or `estate` (bungalows and modern houses); the industrial estate is `works` (workshops, sheds and yards, see Land use). Characters alternate across the grid so two side-by-side neighbourhoods of a zone never share one. A village, a satellite of fewer than six blocks and a town of fewer than three blocks are **hamlets**: cottages and houses, at most two storeys.

- **Look, not data.** A character decides the family and level a building is drawn with (`districtLook`) and ranks drawings by **style** (`styleOf`: office, flats, historic, terrace, shop, works, villa, house, cottage, modern house, civic, landmark). A drawing whose style the character does not list is chosen only when nothing else fits. The repository keeps its family, size and level in the model.
- **Land use (04.2.1).** Industry is not a neighbourhood character drawn by lot: each town sets aside an industrial estate, a strip about three blocks wide along one road out of town (`industryAxis`: a country road rather than the avenue, never the way to a satellite), from three blocks out (`landUseOf`). Heavy plant (cooling towers, tanks, gasholders) stands only on the strip's middle line from five blocks out, so at least two blocks from any house; a block of shops and low offices lines the strip's sides and its town end as a buffer. Satellites and small towns have no industry. The plan depends only on the owner, the terrain and the block, so land is set aside before it is built.
- **Frontage (04.2.1).** A lot's street is on one side of its footprint (`facing`). Houses, terraces and shops prefer a drawing with a view for that side (`facingMisfit`); a one-view drawing shows its front to the camera (sides 0 and 1), so on a lot whose street is behind it (sides 2 and 3) it costs `BACK_TO_STREET`. Towers, works and public buildings do not mind.
- **Scale steps.** A block next to a lower zone (8-neighbourhood in the block grid) is capped: core or midtown beside the suburbs at two storeys, so the skyline steps down instead of ending in a cliff (`levelCap`).
- **Public buildings.** One for the town plus one per 30 buildings; each model once per city while another fits (a drawing and its 3 × 3 lot count as one model). Exotic landmarks (television tower, cathedral, pagoda, mosque, arch, observatory) suit only the core. The saturated white-and-red clock tower is **retired**: `chooseManifest` relaxes the request before it settles for a rejected drawing.
- **Retired and restricted drawings.** Besides the clock tower and the code-drawn village art: drawings with a sign bubble or statues baked in, off-style houses (flat pink box, saturated red roofs, dark gothic tower house), vivid green and blue facades, and two 3 × 3 lots composed on a near-black slab.
- **Repetition.** Groups of near-identical drawings (`LOOKALIKES`) count as one model, kept 6 tiles apart; the same model is penalised within 5 tiles, and the first 40 buildings in placement order (a small town, or a city's oldest part) within 14.
- **Stability.** A block's character depends only on the owner, its satellite and its grid position; its zone can still change as the town grows (§6.11).

## 7. Rendering architecture

### 7.1 Scene structure

The renderer receives a `RenderList` and keeps PixiJS objects in sync with it.

| Container | Contents | Notes |
|---|---|---|
| `groundLayer` | Ground tiles | Static; rebuilt only on orientation change. Can be cached into chunked render textures. |
| `roadLayer` | Road tiles | Same as ground, drawn above it. |
| `objectLayer` | Buildings and decorations | Sorted by `depth`. |
| `overlayLayer` | Hover and selection outlines | Drawn by code, not by artists. |

UI (panels, buttons) is plain React/HTML **outside** the canvas.

### 7.2 Depth sorting

With square, non-overlapping footprints, objects are sorted in view space so that each one is drawn after everything it may cover:

```
a is behind b  when  a lies entirely on the -x or -y side of b
                     and the two overlap horizontally on screen
order          =     topological sort over "is behind"
tie-break      =     front-corner sum (vx + vy + 2 × (footprint - 1)), then vx, then pickId
```

Pairs that sit diagonally (behind on one axis, in front on the other) never overlap on screen, so they have no order. Only pairs that overlap horizontally are compared (a sweep by left edge); the sort runs only when the city or the orientation changes.

The front-corner sum alone, the original proposal, is **not** enough: a small object standing against the right or left wall of a large one has a lower sum than the large one but must be drawn after it. The milestone 1.1 unit tests include this case (`src/core/view/depth.test.ts`). **Confirmed** by the Milestone 1.1 hard-cases scene in all four orientations. The fallback, if needed, is slicing large sprites into 1-tile-wide vertical strips, each sorted independently.

### 7.3 Pixel integrity

- Textures use nearest-neighbor scaling. **Confirmed.**
- Zoom levels are integers only. **Confirmed.**
- The camera position is rounded to whole screen pixels before drawing. **Confirmed.**
- The canvas is sized in device pixels to avoid browser smoothing on high-DPI screens. **Confirmed.**

### 7.4 Interaction

- **Pan:** pointer drag, touch drag, keyboard arrows. The camera is clamped so the canvas center always stays over the ground; the clamp works in view tile space, where the ground is a rectangle.
- **Zoom:** wheel, pinch, keyboard; anchored at the pointer. Wheel deltas are accumulated so a trackpad zooms one integer step at a time like a mouse wheel.
- **Tap vs. drag:** a press that moves less than 6 CSS px is a tap; anything longer pans. A second finger turns the gesture into a pinch.
- **Hit testing:** screen point → candidate objects whose bounding box contains it, checked from front to back → alpha test against the sprite's pixel. Decorations are not pickable, so a click on a tree reaches the building behind it. `pickAt` and `spriteOrigin` live in `src/core/view/hitTest.ts`, so the renderer and the tests share the exact sprite placement. **Confirmed** (milestone 3.2): a test paints every building of the medium and edge-case cities in all four orientations and checks that every painted pixel picks its owner.
- **Highlight:** hover and selection are 1 px outlines generated from the sprite's alpha, drawn in `overlayLayer`, so a selected building stays visible even when another one stands in front of it.
- **Keyboard:** arrows pan, `+`/`-` zoom, `q`/`e` rotate, `n`/`p` select the next or previous building, `Escape` clears the selection.
- **Culling:** only objects intersecting the viewport (plus margin) are visible.

## 8. State management

| State | Owner | Notes |
|---|---|---|
| `CityInput` | Data layer | Loaded once per page. |
| `CityModel` | Memoized result of generation | Immutable; recomputed only when input or catalog changes. |
| `RenderList` | Memoized result of the view layer | Recomputed on orientation change. |
| Camera (center, zoom) | Renderer | Changes every frame during pan; kept out of React and Zustand to avoid re-renders. |
| Selection, orientation, panels | React state in the page component | Zustand was planned here; with one page and one panel, plain React state is enough. Revisit when several component trees need the same state. |
| Username, selected building | **URL** | The URL is the source of truth for anything shareable. |

Generation may later move to a Web Worker if it exceeds the performance budget; because it is pure, this needs no redesign.

## 9. Asset pipeline

1. Artists add a building folder with PNGs and `manifest.json` (`ART_DIRECTION.md` §12).
2. A validation script checks every manifest (schema, files exist, canvas sizes match footprints, palette colors only, hard alpha). It runs in CI and blocks invalid assets. **Confirmed** (milestone 4.1): the rules live in `src/core/assets/validate.ts`, are unit-tested, and run through `pnpm validate-assets` (`ART_DIRECTION.md` §12.1).
3. A packing script builds texture atlases and a catalog JSON. **Confirmed** (milestone 4.1): `pnpm pack-assets` shelf-packs every sprite into one `atlas.png` and writes `catalog.json` (`PackedAssets`: manifests plus frame rectangles) to `public/generated/assets/`, which is not committed. It runs before `dev` and `build`. One atlas is enough until it passes 2048 px; splitting it is future work.
4. The app fetches the catalog and atlas at runtime and decodes the atlas once, for both textures and hit masks. A building key resolves to a frame by manifest, nearest available view (`resolveView`) and variant; every level of a manifest uses the same drawing. Keys without a frame fall back to code-drawn placeholders, which stay in the catalog until real art covers every family and footprint (milestone 4.2). Night lights (milestone 06.6): a sprite with a lights overlay (`ART_DIRECTION.md` §11) has `lit` on its frame; its overlay sits at the same place on `lights-N.png`. The app reads those pages once at load, keeps each lit sprite's windows as pixel lists (`overlayPanes`) and drops the pages; a sprite without one has its windows guessed from its pixels (`findPanes`).
5. `catalogVersion` (a hash of all manifests) is recorded in each `CityModel`.

## 10. GitHub data

The adapter lives in `src/data/github` (milestone 5.1). `fetchCityInput(login, options)` takes `fetch` and a clock as options, so it is tested offline against the recorded responses in `fixtures/github/`. `getCityInput(login)` adds the cache and reads the token; it is what pages call.

| Topic | Approach | Status |
|---|---|---|
| API | GitHub GraphQL API: one query on `repositoryOwner`, so users and organizations both work. It returns public repositories the owner owns, oldest first, 100 per page, with stars, primary language, dates, fork and archive flags. A lookup stops after 1,000 repositories; generation handles large accounts (§6.7). | Confirmed |
| Contribution calendar | For users (not organizations), `fetchCityInput(…, { activity: true })` also reads the contribution calendar: one query for `contributionYears`, then one query per year (the 10 most recent) with an aliased `contributionsCollection` per UTC month, giving `contributionCalendar.totalContributions` and `restrictedContributionsCount` (private work the user chooses to show, as a count only). Any failure there leaves `CityInput.activity` out instead of failing the lookup. `getCityInput` turns it on. | Confirmed |
| Owner | `CityInput.owner` is the login as GitHub spells it, so every spelling of a login gives the same city seed. | Confirmed |
| Commit counts | Fetched in the same query through the default branch `history.totalCount`. Empty repositories, branches that point at a tag, and counts that time out (an error next to the data) give `null`. If large accounts make pages slow, drop the field or fetch it separately. | Confirmed (watch) |
| Errors | Every failure is a typed result, never an exception: `invalid-login` (checked before any request), `not-found`, `rate-limited` (with the reset time from the headers), `unauthorized` (token missing or wrong), `unavailable` (network, server error, unexpected data). | Confirmed |
| Authentication | Server-side requests with a project token in `GITHUB_TOKEN` (`.env.example`). Never in the client. | Confirmed |
| Rate limits | Authenticated requests have an hourly budget (GraphQL is measured in points). Every user lookup is cached. | Confirmed |
| Caching | `getCityInput` is a `use cache: remote` function, so the hosting platform's cache is shared across server instances; locally it falls back to memory. The cache key is the login in lower case. A city is refreshed in the background after a day (`cacheLife("days")`); a missing user is looked up again after an hour; rate limits and outages are kept for seconds only. Each entry is tagged `github:<login>` for `revalidateTag`. No database. | Confirmed |
| Timelapse history | Placement only needs `createdAt`, which is cheap. Showing *how buildings grew* over time needs historical activity, which is expensive to fetch and may be the first real reason to add persistence. | Open |
| Abuse protection | Limit lookups per IP and only allow existing GitHub users. | Later |

## 11. Performance targets

| Metric | Target | Status |
|---|---|---|
| Generation, 300 repositories | < 50 ms on a mid-range laptop | Proposal |
| Rendering, 300 buildings + full ground | Stable 60 fps while panning on a mid-range laptop; usable on a recent phone | Proposal |
| Initial load (atlases + code) | Small enough for mobile; measured once real art exists | Open |

The individual-building limit (300) is adjusted to whatever these targets allow.

## 12. Trade-offs and decision log

| Decision | Alternatives | Why this one | Status |
|---|---|---|---|
| Pure generation separated from rendering | Generator inside the renderer | Testable, reusable on the server (preview images), workable in a Web Worker | Confirmed |
| PixiJS used imperatively | @pixi/react; Canvas 2D; Phaser | Control over sorting, culling, and performance; React stays for UI | Confirmed |
| Buildings packed side by side in blocks of varied sizes (v3) | One fixed 4×4 lot per repository (v1–v2) | A city that reads like a city builder; a growing footprint can move later buildings | Confirmed by the owner |
| Chronological placement in a terrain-driven growth order (v21; a square spiral before) | Placement by language district; random placement | Stable, meaningful ("old code in the center"), timelapse-friendly, follows the land | Implemented |
| Deleted repositories shift newer ones | Persisting positions in a database | Avoids a database; deletion is rare | Proposal |
| Language → style, not position | Spatial language districts | Keeps placement stable; districts can come later | Proposal |
| Per-repository random streams | One global stream | Adding a repository does not change others | Confirmed |
| Rendezvous hashing for manifest choice | `hash % count` | Adding art changes few buildings | Proposal |
| No database in current scope | PostgreSQL from day one | No requirement yet; free hosting | Confirmed |

These decisions will be recorded as short ADRs in `docs/decisions/` when they are confirmed.

## 13. Open questions

1. Does PixiJS meet the performance targets with real-sized atlases on mobile? *(First milestone.)*
2. Does front-corner depth sorting hold up with tall buildings in the test scene, or do we need sprite slicing? *(First milestone.)*
3. ~~Is the 4×4 lot too sparse visually?~~ Yes: replaced by packed streets in generator version 3 (§6.2).
4. Which activity signal do we use if commit counts are too expensive to fetch?
5. How do we store history for a timelapse that shows growth, not only creation?
6. Do we want spatial language districts later, and how do they coexist with chronological placement?
