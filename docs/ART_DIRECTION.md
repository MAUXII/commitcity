# CommitCity — Art Direction

| | |
|---|---|
| **Status** | Draft — Phase 0 (Discovery & Specification) |
| **Audience** | Pixel artists, designers, and developers working on rendering or assets |
| **Related docs** | [`VISION.md`](./VISION.md), [`ARCHITECTURE.md`](./ARCHITECTURE.md), [`CONTRIBUTING.md`](../CONTRIBUTING.md) |

This document defines **how CommitCity looks** and the **technical rules every sprite must follow** so that art from many contributors fits together in one city.

Each rule is marked as:

- **Rule** — must be followed for an asset to be accepted.
- **Guideline** — strongly recommended; reviewers may ask for changes.
- **Proposal** — not final; will be validated by the first technical milestone (see `ROADMAP.md`).

> **Originality.** TheoTown is our primary *visual reference* for mood, density, and level of detail. CommitCity never copies, traces, edits, extracts, or redistributes TheoTown assets, and never uses "TheoTown" as an input to image-generation tools. All assets must be original or properly licensed.

---

## 1. Aesthetic goals

What a CommitCity screenshot should feel like:

- **Dense and alive.** Streets, buildings, trees, and small props fill the space. Empty grass is a deliberate choice, not a default.
- **Readable at a glance.** Building size, style, and condition must be recognizable at the default zoom without reading any label.
- **Warm and cozy.** Slightly saturated colors, soft contrast, friendly shapes. Not gritty, not neon.
- **Coherent.** Every asset looks like it was drawn by the same hand, with the same palette, light, and outline rules.
- **Handmade.** Hard pixels, deliberate clusters, no blur, no photographic texture.

## 2. Projection

| Item | Specification | Status |
|---|---|---|
| Projection | **2:1 pixel dimetric** ("pixel isometric"): every diagonal edge moves 2 px horizontally for each 1 px vertically. | Rule |
| Vertical edges | Exactly vertical. | Rule |
| Free angles | None. Only horizontal, vertical, and 2:1 lines are allowed for structural edges. | Rule |
| Camera | Fixed elevation. The view can rotate only in 90° steps (later). | Rule |

The world is a square grid. Tile `(x, y)` is drawn at screen position:

```
screenX = (x - y) * (TILE_WIDTH / 2)
screenY = (x + y) * (TILE_HEIGHT / 2)
```

## 3. Tiles

| Item | Specification | Status |
|---|---|---|
| Base tile size | **32 × 16 px** diamond (width × height). | Confirmed |
| Diamond shape | Drawn inside a 32 × 16 box; top and bottom vertices are 2 px wide, left and right vertices are 1 px tall, following the 2:1 step. | Rule |
| Height unit | Heights are measured in pixels above the tile surface. One building storey ≈ **8 px**. | Guideline |
| Rendering scale | Assets are authored at **1×** and displayed at integer zoom levels (1×, 2×, 3×, 4×). The default view is expected to be 2× or 3×. | Rule |

**Why 32 × 16 (and not 64 × 32)?** A 32 × 16 tile matches the dense, small-scale look of the reference and keeps the art effort per building low, which matters for a project without a dedicated artist yet. 64 × 32 allows more detail but roughly quadruples the pixels per building. Milestone 1.1 rendered both sizes with placeholder art, and 32 × 16 was confirmed on 2026-10-09 ([report](reports/milestone-1.1-rendering-spike.md)).

### 3.1 Real-world scale

Everything in the city is drawn to one scale in metres, so a bench is never as long as a car. **Rule** (owner, January 2027, after the 07.0 benches came out as long as the cars beside them).

| Item | Specification | Status |
|---|---|---|
| Tile | **8 m** on a side. A pak128 saloon (4.4 × 1.8 m) spans 26 sprite pixels across, as it should. | Rule |
| Along the map | 4 sprite px per metre (density 2): a box L × W m standing square to the grid is (L + W) × 4 px wide. In the high-detail art, 16 units per tile side: 1 unit = 0.5 m. | Rule |
| Upright | 5 sprite px per metre (density 2); a storey of 3 m. In the high-detail art, 7.5 units to a storey: 1 unit = 0.4 m. | Rule |
| True to life | Vehicles, trees, buildings, ground: within 0.9–1.15 × a real range. | Rule |
| Furniture | Benches, tables, lamps, play equipment: true to life, within 1.2 × for pixel rounding (1.3 × until the 06.7 follow-up). | Rule |
| People | True to life (06.7 follow-up, the owner: people drawn 1.4 × life stood as tall as a bus): 9 sprite px from soles to hair, 1.8 m at 5 px per metre upright; 3 px across the shoulders, the arms the outer two; head two rows, legs three rows. The proportion check (`pnpm test`) holds their height to 0.9–1.15 × life and checks them side by side with a school bus (at most 0.7 of its side-on height) and an everyday car (0.6–1 of it). Nothing is exaggerated more than the people. | Rule |
| Motorbikes | None for now: the pak128 motorbike's rider is drawn larger than the city's people (06.7 follow-up). A motorbike needs a rider at people scale. | Rule |
| Doors, awnings, canopies | As in life, beside true-scale people (06.7 follow-up): house doors 2.05 m to the lintel, shop doors 2.62 m, garage doors 2.2 m, awnings from 2.4 m, entrance canopies from 2.45 m (`scripts/art/openings.ts`). `pnpm art` refuses a storey too low for its door; `pnpm test` holds every door above the tallest person and below real maxima (house door 2.3 m, shop door 2.8 m). | Rule |

Every decoration kind has its real size in `scripts/scale/specs.ts`. `pnpm test` measures every sprite (its opaque pixels, shadows on the ground left out) against it and fails on anything out of proportion, or on a new kind with no stated size. `pnpm proportion --sheet <file.png>` prints the same report and draws a line-up of each kind beside a person and a car. Write sizes in the art scripts in metres (`m()`, `mz()` in `scripts/art/parks.ts`).

## 4. Sprite specification

### 4.1 Footprints

| Item | Specification | Status |
|---|---|---|
| Allowed footprints (current scope) | **Square only**: 1×1, 2×2, 3×3, 4×4 tiles. | Rule |
| Rectangular footprints | Not allowed in current scope; they complicate rotation and depth sorting. | Rule |
| Occupancy | A building must not draw outside its footprint, except upward (height) and small overhangs ≤ 2 px. | Rule |

### 4.2 Canvas and anchor

For a building with an `N × N` footprint and a visual height of `H` px:

```
canvas width  = N * 32
canvas height = N * 16 + H
anchor        = bottom-center pixel of the canvas
              = the bottom (front) vertex of the footprint diamond
```

- The footprint diamond sits at the **bottom** of the canvas, filling the full width. **Rule.**
- `H` is the height of the tallest pixel above the diamond's top vertex, rounded up to a multiple of **4 px**. **Rule.**
- No empty padding above the tallest pixel. **Rule.**

Example: a 2×2 building, four storeys (≈ 32 px of wall plus roof) → canvas `64 × (32 + 40) = 64 × 72`.

### 4.3 File format

| Item | Specification | Status |
|---|---|---|
| Format | PNG, RGBA, 1× scale (never upscaled). | Rule |
| Transparency | Hard alpha only: every pixel is fully transparent or fully opaque. | Rule (current scope) |
| Colors | Only colors from the project palette (see §6), except high-detail buildings (§4.4). | Rule |
| Atlases | Artists deliver individual PNGs. Texture atlases are generated by tooling. | Rule |
| Shadows | Drawn as opaque palette pixels inside the footprint; no semi-transparent drop shadows. | Rule (current scope) |

### 4.4 High-detail buildings (density 2)

City buildings are drawn at twice the detail, to match the reference set (`docs/references/buildings.md`). Confirmed December 2026.

| Item | Specification | Status |
|---|---|---|
| Density | `"density": 2` in the manifest: two sprite pixels per world pixel. Every size in §4.2 doubles: canvas `N × 64` wide, `N × 32` plus a multiple of 8 tall, overhang 4 px. | Rule |
| Colors | Free (any RGB), hard alpha still required. Shading comes from materials and light, not from palette ramps. | Rule |
| Rendering | Shown at 1 screen pixel per sprite pixel at zoom 2; sampled smoothly below that, crisp above. | Rule |
| Sources | Simutrans pak128 buildings at their native resolution (`pnpm import-assets`, `scripts/import/pak128.ts`), and 1 × 1 buildings drawn by `scripts/art/hdmodels.ts` with the renderer in `scripts/art/hd.ts`. | Confirmed |
| Land and vegetation | Natural ground, water, trees, bushes, hedges and flower beds are density 2 too (`"density": 2` in the tile manifest; ground and water tiles 64 × 32). Trees come from Simutrans pak128 (halved) and OpenGFX (native 64 px tiles), lifted out of their dark originals, with their dithered drop shadows replaced by an opaque darker-grass shadow inside the tile (`scripts/import/nature.ts`). Grass, water, hedges and flowers are drawn in `scripts/art/terrain.ts`. Roads and all ground, town paving included, are density 2 too (§10); props stay at density 1. Downtown paving is the sidewalks' warm grey a shade darker, never a palette tile (checked by `scripts/lib/readAssets`). Confirmed December 2026: bright, natural, semi-realistic, matching the pak128 buildings. | Rule |

## 5. Light and shading

| Item | Specification | Status |
|---|---|---|
| Light direction | **Fixed in screen space, from the upper left.** | Rule |
| Face shading | Top faces lightest, **left-facing walls medium**, **right-facing walls darkest**. | Rule |
| Ramps | Each material uses a 3–5 step ramp from the palette (highlight → base → shadow → deep shadow). | Guideline |
| Hue shifting | Shadows shift slightly toward cool hues, highlights toward warm hues. | Guideline |

Because the light is fixed relative to the **screen**, a building drawn for one view **cannot be mirrored** to produce another view: mirroring would move the bright wall to the wrong side. See §8.

## 6. Palette

| Item | Specification | Status |
|---|---|---|
| Master palette | One shared palette for the whole project: Resurrect 64 plus 25 landscape colors (89), stored in the repository as `.gpl` (GIMP/Aseprite) and `.hex` files. | Rule |
| Starting point | **[Resurrect 64](https://lospec.com/palette-list/resurrect-64) by Kerrie Lake**, unchanged, in `assets/palette/`. It has ramps for brick, glass, concrete and vegetation. The palette page states no formal license; its author allows use in commercial games, and a list of colors is generally not copyrightable (`assets/palette/README.md`). | Confirmed (milestone 4.1) |
| Changes | Adding or changing palette colors requires a dedicated pull request and maintainer approval. | Rule |
| Pure black / white | Avoided. Outlines and highlights use palette colors. Resurrect 64 includes `#ffffff`; use it only for small sparkles. | Guideline |
| Enforcement | `pnpm validate-assets` rejects any opaque pixel whose color is not in `commitcity.hex`. | Rule |

## 7. Line and detail rules

- **Outlines**: dark, colored outlines (darkest shade of the adjacent material), 1 px. Inner edges may be softer or omitted ("selective outlining"). **Guideline.**
- **No anti-aliasing** against transparency. Internal manual AA is allowed sparingly. **Rule.**
- **No jaggies**: diagonal lines follow a clean 2:1 step pattern. **Rule.**
- **No orphan pixels or noise textures**; detail comes from intentional clusters (windows, signs, AC units, roof tiles). **Guideline.**
- **Windows** are the main scale cue: keep window size and spacing consistent across all buildings (proposal: 2×3 px windows with 2 px spacing at 32 × 16). **Guideline.**
- **No text** in sprites (it cannot be translated and does not survive rotation). Logos and letters are abstract shapes only. **Rule.**

## 8. Directional sprites and rotation

Four-direction rotation is **deferred** (see `VISION.md`), but assets must be ready for it.

| Item | Specification | Status |
|---|---|---|
| Views | A building may provide up to four views: `0`, `1`, `2`, `3` (the view orientation, rotating 90° clockwise each step). | Rule |
| Required views (current scope) | **View `0`**; houses, terraces and shops should have all four, so their front can face their street (a one-view house is not placed with its back to its street). | Rule |
| Required views (once rotation ships) | All four views for buildings. | Proposal |
| Meaning of a view | View `k` is the drawing whose front (entrance, shopfront) faces side `k` of the footprint: 0 = +x, 1 = +y (the two walls the camera sees), 2 = −x, 3 = −y. A building on a lot whose street is on side `k` is drawn with view `k` (04.2.1). | Rule |
| Fallback | If a view is missing, the renderer uses the opposite view (a building drawn in two views looks the same turned half round), else the nearest available view. A building never disappears. | Rule |
| Where views come from | Code-drawn buildings (`scripts/art/hdmodels.ts`) render four views by turning the model under the fixed light. pak128 houses, terraces and shops import every layout their source has (south → view 1, east → 0, north → 3, west → 2); towers, works and public buildings keep one view. | Confirmed (04.2.1) |
| Mirroring | **Not allowed for buildings** (breaks lighting, §5). Allowed for vegetation, small props, and ground decals, where the error is not noticeable. | Rule |
| Symmetric buildings | A building whose four sides are identical may reuse a single drawing for all views; it must declare this in its manifest (`"symmetric": true`). | Rule |
| Ground and roads | Ground and road tiles are rotation-safe by design: road shapes are chosen from neighbors on the rotated grid (auto-tiling), so one road set covers all views. | Proposal |

Each new view of a building is redrawn, not transformed. Plan for this effort when designing a building: simpler, more symmetric silhouettes are much cheaper to rotate.

## 9. Building families and proportions

Buildings are grouped in **families** that share materials, roof styles, and color ramps. Families map to districts (the mapping from repository language to district is defined in `ARCHITECTURE.md`).

Proposed initial families:

| Family | Look | Typical footprints |
|---|---|---|
| `residential` | Houses, cottages, row houses, apartment blocks and slim high-rises, pitched roofs, gardens | 1×1 to 4×4 |
| `brick` | Brick and stucco cottages, corner stores, row houses, tenements, schools, a station, art-deco towers | 1×1 to 4×4 |
| `modern` | Modern houses, filling stations, offices, malls, glass towers (round, tapered, dark), campuses | 1×1 to 4×4 |
| `industrial` | Sheds, water towers, wind turbines, container yards, warehouses, tanks, factories, power plants | 1×1 to 4×4 |
| `civic` | Monuments, clock towers, chapels, fire stations, libraries, hospitals, capitols, stadiums | 1×1 to 4×4 |
| `village` | Wooden buildings for small towns: log cabins, clapboard cottages, farmhouses with porches, a red barn, a wooden chapel, a general store, a windmill, a farm with crop rows, a log lodge. Horizontal boards (a darker seam every 2 px for siding, 3 px for logs), no lot of their own: they stand on the city's grass, with no sidewalk or fence that would read as a raised plot | 1×1 to 4×4 |

Paved, plaza and yard lots are drawn under a building; a building on grass (a house with a lawn, every village building) draws no lot, so the city's own ground shows and nothing reads as a raised plot.

The `village` family is used only for accounts with 8 or fewer repositories (`ARCHITECTURE.md` §6.3.1), and every footprint needs every level so a village never falls back to a city family.

Every family mixes several colour schemes (wall, roof and glass ramps from the palette), so no single colour dominates a district: brick is not only orange and glass is not only blue.

### 9.1 Levels and size

| Concept | Visual rule | Status |
|---|---|---|
| **Level** (activity) | Higher levels are taller and more detailed within the same footprint. Levels 1–3 per building type in current scope. | Proposal |
| **Footprint** (stars) | More significant repositories use larger footprints. | Proposal |
| **Max height** | ≈ 4× the canvas width, to keep towers from hiding large parts of the city. | Guideline |

### 9.2 Variants

| Variant | Meaning | Visual rule | Status |
|---|---|---|---|
| `default` | Active repository | Normal sprite | Rule |
| `abandoned` | Archived repository | Same silhouette, boarded windows, faded and desaturated colors, weeds | Rule |
| `annex` | Fork | One footprint size smaller than the equivalent original, simpler details | Proposal |

## 10. Ground, roads, and vegetation

- **Ground tiles**: grass, dirt, pavement (current scope). Water is auto-tiled like roads, with 16 shapes from a 4-bit neighbor mask: a sand shore on sides without water, ripples on open water. Each with 2–4 random variants to avoid repetition. **Guideline.**
- **Roads**: five categories, each a set auto-tiled with a 4-bit neighbor mask (16 shapes: straight, corner, T-junction, crossing, dead end, isolated), all from one family: Simutrans pak128 roads by Fabio Gonella, the artist of the pak128 bridge, halved to density 2 (64 × 32). They are colour-graded at import (`ROAD_GRADES` in `scripts/import/infrastructure.ts`): each pixel keeps its offset from its material's mean, and the means move to neutral, slightly cool greys, so the imported texture survives. Every paved category gets the same asphalt, `#62666a`, with its grain evened out (luma standard deviation 8): the owner rejected surfaces that change tone where categories meet. Categories differ by sidewalks and markings only. **Rule** (Milestone 04.0.1, December 2026).

  | Category | Look | Where |
  |---|---|---|
  | `street` | Asphalt `#62666a`, light cobbled sidewalks `#a8a9a3`, thin centre line, zebra crossings at junctions | Beside buildings in the core and midtown |
  | `residential` | The same asphalt, lighter sidewalks `#b4b5ae`, no markings | Beside other buildings and in villages |
  | `avenue` | The same asphalt, bright edge and centre lines `#dedcd0`, no sidewalks | The first road out of town |
  | `rural` | The same asphalt, dashed centre line, grass up to the edge (overlay) | The second road out of town, and town roads with no buildings |
  | `track` | Dirt, the pak128 colours | The third road out of town |

  Sidewalks end where the buildings do, and a road keeps one category between junctions. A junction takes the category of the most important road that meets it, so the main road runs on through it. Avenue and rural junctions are square: pak128 cuts their corners into an octagon edged with paint, which read as a patch stuck on the road, so the importer fills the tile with asphalt and draws a closed side as the straight road does (`squareJunctions`). Paved roads stay readable at zoom 1 without overpowering buildings: asphalt is darker than sidewalks, sidewalks lighter than lot paving.
- **Vegetation**: trees and bushes on 1×1 tiles, several species and sizes; they may slightly overlap neighboring tiles visually but never the footprint of a building. **Guideline.**
- **Props**: fountains (3 sizes), benches (two directions and a pair) and lamps (single, double, garden) stand on 1×1 tiles in parks, like vegetation. Fences and small signs later. **Guideline.**

## 11. Animation

No animation is required in current scope. When animation arrives:

| Item | Specification | Status |
|---|---|---|
| Style | Frame-by-frame, short loops, 2–8 frames. | Guideline |
| Frame rate | Low and consistent: 4–8 fps. | Guideline |
| Subtlety | Small elements only: smoke, flags, blinking lights, water. Buildings themselves never move. | Rule |
| Night lights | A building may come with a **lights overlay** per drawn view, `view-N.lights.png`: the same canvas as the sprite, transparent except its windows, each window painted in one flat colour of its own (pixels of one colour light together, as one room). Colours are data, not art: any distinct colour works; the generators use warm ones. Only on opaque pixels of the sprite, hard alpha. The city decides which windows are lit and in what lamplight; abandoned buildings stay dark. Code-drawn buildings write theirs from the renderer; imported ones are traced by `pnpm trace-lights`; a building without one has its windows guessed from its pixels. | Rule (06.6) |
| Frames layout | One horizontal strip per animation, equal frame sizes. | Guideline |

## 12. Asset structure and manifest

Every building is a folder containing its sprites and a manifest. This is what allows artists to add buildings **without changing code**.

```
assets/
  palette/
    commitcity.gpl
    commitcity.hex
  buildings/
    brick-office-small/
      manifest.json
      view-0.png
      view-0.abandoned.png
  ground/
    grass/
      manifest.json
      variant-0.png … variant-3.png
  roads/
    street/
      manifest.json
      mask-0.png … mask-15.png
  vegetation/
    tree/
      manifest.json
      variant-0.png … variant-2.png
```

Sprite files are named `view-<v>.png` for the `default` variant and `view-<v>.<variant>.png` for the others, for example `view-0.abandoned.png`. One drawing covers every level listed in `levels`; draw a second building folder when a level needs a different look. A symmetric building provides view 0 only. A folder must contain exactly the files its manifest declares. **Rule.**

Example `manifest.json` (the exact schema is defined in `ARCHITECTURE.md`):

```json
{
  "id": "brick-office-small",
  "family": "brick",
  "footprint": 2,
  "levels": [1, 2],
  "views": ["0"],
  "symmetric": false,
  "variants": ["default", "abandoned"],
  "authors": ["Jane Doe"],
  "license": "CC-BY-SA-4.0",
  "aiAssisted": false
}
```

Ground, roads and vegetation are tile sets: one folder per kind with a manifest (`id`, `kind` (`ground`, `road` or `vegetation`), `authors`, `license`, `aiAssisted`). Ground kinds are `grass`, `meadow` (lighter open patches), `forest` (the shaded floor under woods), `dirt` and `pavement`, with `variant-0.png` to `variant-3.png`. A road set has `mask-0.png` to `mask-15.png`, one per neighbor mask (bit 1 = lower-right neighbor, 2 = lower-left, 4 = upper-left, 8 = upper-right). Vegetation kinds are `tree`, `bush`, `flowers`, `weeds` and `dead-tree`, with `variant-0.png` to `variant-2.png`. Ground and road tiles are exactly one 32 × 16 diamond, fully covered; vegetation follows the building canvas rules for a 1×1 footprint and may be as short as the diamond. **Rule.**

Structures (`assets/structures/<id>/`, `kind` `structure`) are parts of the streets' infrastructure drawn as sprites. The only one is `bridge`: `back-<axis>.png` (deck and arch, drawn under the road surface) and `front-<axis>.png` (the near parapet, drawn among the objects), where axis 0 runs along view x and 1 along view y, plus `ramp-back-<side>.png` and `ramp-front-<side>.png`, the approach on a bank, climbing toward the view side its deck is on (0 = +x, 1 = +y, 2 = -x, 3 = -y). They follow the vegetation canvas rules. The deck sprite draws its deck 8 world pixels above its own ground diamond and is placed so the deck lies one pak128 height step (4 world pixels) above the bank; a ramp climbs those 4 pixels across its tile, so ramp and deck parapets meet without a step. **Rule.**

A road set's manifest may set `"overlay": true`: its tiles leave ground showing inside the diamond (a country road or track with grass up to it) and are drawn over the ground tile.

### 12.1 Automatic checks

`pnpm validate-assets` runs in CI on every pull request and lists every problem with the file, the first offending pixel, and what to change. It checks:

- the manifest: every field present, no unknown fields, valid values, `id` equal to the folder name, license `CC-BY-SA-4.0`;
- the files: every declared PNG exists, nothing undeclared;
- the canvas: width `N × 32`, height `N × 16` plus a multiple of 4, at most 3 empty rows on top (§4.2);
- occupancy: nothing drawn below the footprint's lower edges, beyond a 2 px overhang (§4.1);
- hard alpha and palette colors (§4.3, §6).

`pnpm test` also holds every decoration sprite and building to its real size (§3.1, `scripts/scale/`).

`pnpm pack-assets` (run automatically by `pnpm dev` and `pnpm build`) packs valid buildings and tile sets into an atlas, and the dev city at `/dev/city` uses them right away. A footprint keeps its placeholders until real art covers it in both variants.

## 13. Placeholder art

Until real art exists, the renderer uses **code-generated placeholders**: simple boxes that follow this document exactly (32 × 16 tiles, 2:1 edges, three-tone face shading, palette colors, correct canvas and anchor). Placeholders let development continue without art and prove that the geometry rules work. They remain as the fallback for any texture the atlas lacks.

## 14. AI-assisted art workflow

The first art set (milestone 4.2) is drawn by code in `scripts/art/` (`pnpm art` regenerates it). An AI assistant wrote those scripts, so every asset they produce sets `"aiAssisted": true`. Hand-drawn replacements are welcome; edit the PNGs directly and stop regenerating that folder.

The project has no pixel artist yet. AI image tools may be used to **draft** assets, under the rules below. AI output is treated as a starting point, never as a finished asset.

### 14.1 Tools

| Tool type | Use | Notes |
|---|---|---|
| General image models (for example ChatGPT image generation) | Concepts, mood, building ideas | Output is "pixel-art style", not real pixel art. Needs heavy cleanup. |
| Pixel-art-specific generators (for example PixelLab, Retro Diffusion) | Drafts closer to final assets | Evaluate first: they target real pixel grids and limited palettes. |
| Pixel editors (Aseprite, LibreSprite, Pixelorama) | Cleanup and final pass | Required for every AI-assisted asset. |

### 14.2 Base prompt

Use the same base prompt for every asset and change only the bracketed part. Do not name any existing game, studio, or artist.

```
Isometric pixel art building sprite, 2:1 dimetric projection, for a cozy
city-builder game. [A small 3-floor red-brick office building on a 2x2 tile
footprint, flat roof with AC units.] Light from the top-left: roof lightest,
left wall medium, right wall darkest. Limited palette (max 32 colors), crisp
1px dark colored outlines, no anti-aliasing, no gradients, no blur, no text,
no ground, no drop shadow. Single object centered on a solid #FF00FF
background. Hard square pixels, as if drawn at 64x72 pixels and upscaled 8x
with nearest-neighbor.
```

Tips:

- Generate several options and pick the one with the cleanest 2:1 edges.
- For an abandoned variant, start from the cleaned default sprite and edit it by hand instead of generating a new image; this keeps the silhouette identical.

### 14.3 Cleanup steps

1. **Remove the background** (the `#FF00FF` color) to transparency.
2. **Downscale** to the target canvas size (§4.2) using **nearest-neighbor** only.
3. **Map to the project palette** (§6); remove any color not in it.
4. **Fix the geometry**: redraw diagonal edges to a clean 2:1 step, make vertical edges straight, align the footprint to the diamond.
5. **Fix the shading** to match §5 (top lightest, left medium, right darkest).
6. **Fix outlines and noise** (§7): remove stray pixels, AA against transparency, and fake text.
7. **Check it in context**: place it next to existing assets at 1× and 2×.

### 14.4 Transparency and licensing policy

- Every AI-assisted asset sets `"aiAssisted": true` in its manifest and names the tool used in its pull request. **Rule.**
- Contributors must have the right to submit the output under the tool's terms of service. **Rule.**
- The copyright status of AI-generated images is legally uncertain in many places. Hand-drawn art is preferred, and **AI-assisted assets may be replaced** at any time by hand-drawn versions. **Rule.**
- Prompts must not reference existing games, studios, or artists by name. **Rule.**
- Assets are licensed under **CC BY-SA 4.0**, like all other artwork (details in `CONTRIBUTING.md`).

## 15. Asset review checklist

A reviewer checks every new asset against this list:

- [ ] Uses only palette colors and hard alpha.
- [ ] Authored at 1×; canvas and anchor follow §4.2.
- [ ] Square footprint, no drawing outside it (except height and ≤ 2 px overhang).
- [ ] Clean 2:1 diagonals and straight verticals.
- [ ] Light from the upper left; correct face shading.
- [ ] Outlines, windows, and detail density consistent with existing assets.
- [ ] No text, no references to existing games or brands.
- [ ] Manifest present and complete (authors, license, `aiAssisted`).
- [ ] Looks right next to existing assets at 1× and 2×.

Visual milestones also go through the independent visual review in [VISUAL_QA.md](VISUAL_QA.md); its records are in [visual-reviews/](visual-reviews/).

## 16. Interface art

Menus, panels, buttons and cursors share the city's palette and hard pixels, in a warm medieval style: wood, parchment, iron, gold and red cloth.

| Rule | Value |
|---|---|
| Source | `assets/ui/*.png`, drawn by `scripts/art/ui.ts` (`pnpm art`). Licensed like every asset (CC BY-SA 4.0). |
| Colors | Palette colors only, hard alpha. `pnpm validate-assets` checks it. |
| Scale | Drawn at 1x and shown at whole multiples: 2 CSS px per art pixel (`--px`), 3 on wide screens. |
| Nine-slice | Panels: 24 × 24, slice 8. Buttons and text field: 18 × 18, slice 6. Banner: 48 × 20, slice 4 14 8 14. Edges must look right when repeated or stretched along their length. |
| Buttons | Three images: idle, hover (one ramp step lighter) and pressed (2 px lower, no lip). |
| Icons | 10 × 10 symbols in parchment with a one-pixel ink shadow below (10 × 11 images), shown on square icon buttons. Notes are pinned by an 8 × 8 iron nail. |
| Cursors | An iron gauntlet in three-quarter view, 22 × 22 drawn, written at 2x (44 × 44), since browsers show cursor images at their CSS size. Pointer hotspot at the fingertip. |
| Font | [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) (SIL Open Font License), loaded with `next/font`. Book titles use [Jacquard 12](https://fonts.google.com/specimen/Jacquard+12), a pixel blackletter under the same license. |
| Sound | Interaction sounds are synthesized in the browser by [cuelume](https://www.npmjs.com/package/cuelume) (MIT): elements opt in with `data-cuelume-*` attributes, at half volume. A sound button on the landing page and in the city HUD turns them off, and the choice is remembered in the browser. No sound plays on hover. |
| Accessibility | Pieces are styles on real `<button>`, `<input>` and `<a>` elements, so keyboard and screen readers keep working. Every image has a CSS fallback cursor. |

`/dev/ui` shows every piece. The CSS lives in `src/app/ui.css`; a page opts in with the `ui` class.

## 17. Decisions recorded in this document

| Decision | Status |
|---|---|
| 2:1 pixel dimetric projection | Confirmed |
| Light fixed in screen space, from the upper left | Confirmed |
| Square footprints only in current scope | Confirmed |
| Single shared palette, hard alpha | Confirmed |
| Buildings defined by folder + manifest | Confirmed |
| No mirroring for buildings; one redrawn sprite per view | Confirmed |
| Only view `0` required in current scope | Confirmed |
| AI-assisted art allowed with disclosure, treated as replaceable | Confirmed |
| Base tile size 32 × 16 | Confirmed (Milestone 1.1) |
| Starting palette: Resurrect 64 by Kerrie Lake | Confirmed (milestone 4.1) |
| Building families, levels 1–3, `annex` rule | Proposal |
| Road auto-tiling with 16 shapes | Confirmed |
| Roads from one imported family (pak128), five categories, graded to neutral greys | Confirmed (Milestone 04.0.1) |
| Rejected: code-drawn roads with dark purple asphalt and saturated yellow lines (04.0) | Rejected December 2026 |
| Rejected: pak128 roads in their original warm brown (read as dirt at a distance) | Rejected December 2026 (visual review 04.0.1 round 1) |
| Rejected: OpenGFX urban roads (darker, high-contrast dashes, less detail than the pak128 buildings; tested in game) | Rejected December 2026 |
| One asphalt for every paved category; hierarchy from sidewalks and markings | Confirmed by the owner (December 2026) |
| Rejected: a different asphalt tone per road category (visible seams at junctions) | Rejected by the owner, December 2026 |
| Rejected: tall retaining walls around whole blocks and ponds; grass banks instead, walls only between hard surfaces | Rejected December 2026 |
| Lights overlay for night: one flat colour per window, `view-N.lights.png` (§11) | Confirmed (Milestone 06.6) |
| One real-world scale (8 m tiles, 3 m storeys), checked in `pnpm test` against stated sizes (§3.1) | Rule, January 2027 |

## 18. Open questions

1. Is 32 × 16 detailed enough for buildings to be recognizable, or do we need 64 × 32? *(Answered: 32 × 16, Milestone 1.1.)*
2. Which palette do we adopt, and does it have enough material ramps (brick, glass, concrete, vegetation)? *(Answered: Resurrect 64, milestone 4.1.)*
3. How many building types are needed for a city to feel varied? Initial guess: 2–3 per family and footprint.
4. Do pixel-art-specific AI tools produce consistent enough results to be worth using, compared with drawing simple buildings by hand?
