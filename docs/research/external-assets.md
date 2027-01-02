# External asset discovery (Milestone 01)

| | |
|---|---|
| **Status** | Followed by the import: `pnpm import-assets` (`scripts/import/`) now brings in pixel32's Pixel City and Municipal sets (CC0), luke1985's buildings (CC-BY 4.0) and acasas' earth tile (CC0); see `assets/THIRD_PARTY.md`. The validator accepts third-party licences with a `source` link. |
| **Date** | 2026-12-15 |
| **Repository state read** | `main` at `aef9a60` (the brief names `MAUXII/commitcity`; `commitcity/commitcity` now redirects there, so it is the same repository) |
| **Related** | [`ART_DIRECTION.md`](../ART_DIRECTION.md), [`ARCHITECTURE.md`](../ARCHITECTURE.md) §9, [ADR 0004](../decisions/0004-licensing.md), [`CONTRIBUTING.md`](../../CONTRIBUTING.md) §11 |

## Summary

- **No external family fits CommitCity as it is.** Every candidate fails at least one hard rule: the 32 × 16 tile, the 64-colour palette, hard alpha, or the CC BY-SA 4.0 licence that `pnpm validate-assets` enforces on every manifest.
- **The licence is the first filter, not the art.** The validator accepts only `"license": "CC-BY-SA-4.0"`. CC0 and CC BY / BY-SA 4.0 material can be brought under that licence; GPL-2.0 (OpenGFX), Artistic-2.0 (Simutrans pak128 and pak64) and "no redistribution" store licences (Metropolis, Kelano) cannot.
- **The only true pixel-art candidates at our scale are small:** acasas' 5 terrain tiles (CC0) and KipperFalcon's forest pack (CC0 with a contradictory extra clause, so unapproved until the author confirms).
- **The largest CC0 library, Kenney's isometric sets, is pre-rendered 3D**, about 4× our tile size, with anti-aliased edges and thousands of colours. Shrinking it to our grid loses almost all detail (sheet 02). It is useful as a checklist of tile types (roads, coasts, rivers, bridges), not as pixels.
- **The closest functional match is mmorwynn's Metropolis** (32 × 16 cells, four rotations, 16 road masks, vehicles), but it is a paid pack whose licence forbids redistributing the files as a collection. A public CC BY-SA repository is exactly that, so it needs the author's written permission.

Recommendation: approve the families in [§7](#7-recommended-shortlist), and decide on the two questions in [§9](#9-decisions-needed).

## 1. What was inspected

| Source | Inspected how | Sprites downloaded and measured |
|---|---|---|
| Simutrans pak128 | GitHub pages (WebFetch), `LICENSE.txt`, 5 house sheets and their `.dat` files from `raw.githubusercontent.com` | Yes, 5 files |
| pak-nippon | GitHub pages: README, `pak.nippon/license/pak64_licence.txt`, `img/` listing | **No.** Its art is stored as `.xcfgz`/`.xst` sources, not PNG, and the repository clone and API were blocked by this environment's proxy. |
| OpenGFX | GitHub pages, `LICENSE`, `sprites/png/houses` listing, 6 PNGs from `raw.githubusercontent.com` | Yes, 6 files |
| polyyai.itch.io | Creator page, both "City Builder" pack pages | **No.** 339–422 MB archives, and the packs are disclosed as AI-assisted graphics (§4). |
| mmorwynn — Metropolis | Store page | **No.** Paid ($6.99 sale, $9.99 list). |
| Kelano Studio — City Buildings | Store page | **No.** Paid ($4 minimum). |
| OGA — Isometric City | Page, `isometricCity.zip` | Yes, all |
| OGA — Isometric Buildings #1 | Page, `Isometric Buildings.zip` | Yes, all |
| OGA — Isometric Landscape | Page, `isometricLandscape.zip` | Yes, all |
| OGA — [FREE] Forest Isometric Pixel art | Page, `forest_isometric_pack_free.zip` | Yes, all |
| OGA — Pixel Art Isometric Terrain Tiles | Page, `pixel_art_isometric_terrain_-_thegameassetsmine.com-.zip` | Yes, all |
| OGA — Foliage Pack (100x) | Page, `kenney_foliagePack.zip` | Yes, all |
| OGA — Isometric road tiles (Nova) | Page, `roadTiles_nova.zip` | Yes, all |
| pca.svetikas.lt world texture | Page text only | Visual reference only; nothing downloaded |
| forum.theotown.com | Index page only | Visual reference only; nothing downloaded |

Direct `github.com` and `codeload.github.com` requests returned HTTP 403 from the session proxy, and itch.io returned 429 to scripted requests, so those pages were read through a page fetcher instead. Measurements (sizes, colours, alpha) come from a script run on the downloaded PNGs; SHA-256 sums of every archive are in [Appendix A](#appendix-a-downloaded-files).

## 2. CommitCity's asset requirements, from the code

Every value below was read from the repository, not assumed.

| Requirement | Value | Where it is defined |
|---|---|---|
| Projection | 2:1 pixel dimetric; `screenX = (x − y)·16`, `screenY = (x + y)·8` | `src/core/view/projection.ts` (`worldToScreen`), ART_DIRECTION §2 |
| Tile | 32 × 16 diamond; the city uses `TILE_32` (`TILE_64` exists only for the spike page) | `validate.ts` `TILE_WIDTH/HEIGHT`, `src/ui/city/useCity.ts:130` |
| Diamond edge | First row of column `x` is `ceil(dist / 2)`; 2 px wide top and bottom vertices | `validate.ts` `diamondTop` |
| Footprints | Square only: 1, 2, 3, 4 tiles | `manifest.ts`, `validate.ts` |
| Building canvas | Width `N × 32`; height `N × 16 + H`, `H` a positive multiple of 4; at most 3 empty rows on top | `validate.ts` `checkSprite`, ART_DIRECTION §4.2 |
| Anchor / pivot | Bottom-centre pixel of the canvas = front vertex of the footprint | `projection.ts` `footprintAnchor`, `hitTest.ts` `spriteOrigin` |
| Overhang | Nothing below the footprint's lower edges beyond 2 px | `validate.ts` `OVERHANG` |
| Ground / road tiles | Exactly 32 × 16, the whole diamond filled, nothing outside | `validate.ts` `checkFlatTile` |
| Tile sets | Ground `grass`, `dirt`, `pavement` × 4 variants; one road set with 16 masks (bit 1 lower-right, 2 lower-left, 4 upper-left, 8 upper-right); vegetation `tree`, `bush`, `flowers`, `weeds`, `dead-tree` × 3 variants on a 1 × 1 canvas (32 px wide) | `src/core/assets/tiles.ts` |
| Not supported yet | Water, shoreline, vehicles, props, animation, night lights: no kind exists for them in the pipeline | `tiles.ts` `TILE_IDS` |
| Orientations | Views 0–3; only view 0 required; missing views fall back to the nearest (`resolveView`); `symmetric: true` reuses view 0; mirroring buildings is forbidden | `atlas.ts`, ART_DIRECTION §8 |
| Variants and levels | `default` (required) and `abandoned`; levels 1–3; families `residential`, `brick`, `modern`, `industrial`, `civic` | `manifest.ts`, `validate.ts` |
| Palette | Resurrect 64, 64 colours in `assets/palette/commitcity.hex`; any other opaque colour fails | `validate.ts`, ART_DIRECTION §6 |
| Lighting | Fixed in screen space from the upper left: top lightest, left wall medium, right wall darkest | ART_DIRECTION §5 |
| Transparency | Hard alpha only (0 or 255); shadows are opaque palette pixels | `validate.ts`, ART_DIRECTION §4.3 |
| Scale | Authored at 1×, shown at integer zoom, nearest-neighbour | ART_DIRECTION §3, ARCHITECTURE §7.3 |
| Manifest | Exactly `id, family, footprint, levels, views, symmetric, variants, authors, license, aiAssisted` (tiles: `id, kind, authors, license, aiAssisted`); no extra fields | `validate.ts` `MANIFEST_KEYS`, `tiles.ts` `TILE_KEYS` |
| Atlas | `pnpm pack-assets` shelf-packs every sprite into one `atlas.png` (max 2048 px wide, 1 px gap) plus `catalog.json`, in `public/generated/assets/`, not committed | `scripts/pack-assets.ts`, `atlas.ts` `packShelves` |
| Licence | `"license"` must equal `"CC-BY-SA-4.0"`; `ASSETS_LICENSE` says "unless a file or its manifest states otherwise", but the validator allows no other value | `validate.ts` `ASSET_LICENSE`, `ASSETS_LICENSE`, ADR 0004 |
| Third-party rule | Submit only material you can license under the project's terms; nothing derived from TheoTown or any other game | CONTRIBUTING §11 |

Current catalogue on `main`: 24 buildings (brick and modern, footprints 1–4, levels 1–3, all `aiAssisted: true`, view 0 only), 3 ground sets, 1 road set, 5 vegetation sets.

## 3. Candidate inventory

"Native resolution" is the tile or cell the source is drawn for. "Semi-alpha" is the share of visible pixels with alpha between 1 and 254. Colours are distinct opaque RGB values across the pack's individual sprites.

### 3.1 Approvable licences (CC0)

| Pack | Source / file | Author | Licence evidence | Native resolution | Measured | Orientations | Projection | Visual fit | Effort |
|---|---|---|---|---|---|---|---|---|---|
| **Pixel Art Isometric Terrain Tiles** | [OGA](https://opengameart.org/content/pixel-art-isometric-terrain-tiles), `pixel_art_isometric_terrain_-_thegameassetsmine.com-.zip` → `PNG/` (`earth tile`, `grass tile`, `stone tile`, `tree`, `water tile`) | acasas | OGA licence field: CC0. No licence file in the zip. | 32 px wide blocks, top face a 32 × 16 diamond | 5 sprites (4 at 32 × 32, 1 at 32 × 37); 288 colours; 0 % semi-alpha | Symmetric | Clean 2:1 | Good: hard pixels, our scale. Darker, more textured than ours. | Low–medium |
| **Isometric Landscape** | [OGA](https://opengameart.org/content/isometric-landscape), `isometricLandscape.zip` → `PNG/landscapeTiles_000…` | Kenney | OGA: CC0; `License.txt`: "Creative Commons Zero, CC0" | ≈ 132 px tile (top face 2:1) | 128 sprites, mostly 132 × 99 / 132 × 83; 25 558 colours; 5.3 % semi-alpha | One per tile; directional pieces in N/E/S/W | 2:1 | Poor: smooth 3D render | Very high (redraw) |
| **Isometric City** | [OGA](https://opengameart.org/content/isometric-city), `isometricCity.zip` → `PNG/cityTiles_000…127`, `Details/cityDetails_000…010` | Kenney | As above | ≈ 132 px tile | 140 sprites; 15 283 colours; 5.2 % semi-alpha | Directional pieces | 2:1 | Poor | Very high |
| **Isometric Buildings #1** | [OGA](https://opengameart.org/content/isometric-buildings-1), `Isometric Buildings.zip` → `PNG/buildingTiles_000…` | Kenney | As above | ≈ 132 px, modular stacking pieces | 131 sprites; 35 704 colours; 3.8 % semi-alpha | One view per piece | 2:1 | Poor; no windows at 32 px | Very high |
| **Isometric road tiles (Nova)** | [OGA](https://opengameart.org/content/isometric-road-tiles-nova), `roadTiles_nova.zip` → `png/roadNE.png`, `crossroadNES.png`, `beachN.png`, `riverNS.png`, `bridgeEW.png`, `treeTall.png`… | Kenney | OGA: CC0; `readme.txt` only says "may use … in personal and commercial projects" | 100 px tile, flat vector art | 96 PNGs (88 tiles, 8 trees); 1 019 colours; 5.3 % semi-alpha | Directional pieces | 2:1 | Poor: flat vector look | High |
| **Foliage Pack (100x)** | [OGA](https://opengameart.org/content/foliage-pack-100x), `kenney_foliagePack.zip` → `PNG/Default size/foliagePack_001…` | Kenney | OGA: CC0; `License.txt`: CC0 | Side view, 64–268 px tall | 109 sprites; 28 853 colours | n/a | **Not isometric** (side view) | Poor | Not worth it |

### 3.2 Unapproved: licence unclear or incompatible

| Pack | Source / file | Author | Licence evidence | Why unapproved | Native resolution | Orientations | Visual fit |
|---|---|---|---|---|---|---|---|
| **[FREE] Forest Isometric Pixel art** | [OGA](https://opengameart.org/content/free-forest-isometric-pixel-art), `forest_isometric_pack_free.zip` → `Tileset/Slice 1…88.png`, `Trees/Tree_1…3.png`, `Trees/death_Tree_2…3.png`, `Rocks/`, `Leaves/`, `Aseprite_files/` | KipperFalcon | OGA licence field: CC0. `README.txt` says "CC0 1.0 Universal" **and** "❌ You may not redistribute … (modified or unmodified) as standalone content or as part of an asset collection" | A CC0 dedication cannot carry that restriction. Committing the files to a public repository that relicenses them CC BY-SA is redistribution in a collection. Needs written clarification from the author. | 32 px tiles (32 × 32 blocks, 2:1 top); trees 48–64 px wide, 64–80 px tall | Symmetric | **Best pixel-art match**: hard alpha (0 %), 34 colours, Aseprite sources. Trees are 2–2.5× taller than ours (32 × 32). |
| **OpenGFX** | [GitHub](https://github.com/OpenTTD/OpenGFX), `sprites/png/houses/base-1426-1429-flats.png`, `base-1421.1425.1424-offices.png`, `base-1467-1469-oldoffice.png`… | OpenGFX team | `LICENSE`: GPL-2.0 | GPL-2.0 art cannot be relicensed as CC BY-SA 4.0 (the one-way compatibility goes from BY-SA 4.0 to GPLv3, not back). | 64 × 31 tile; house frames 66 × 87, offsets −31 −56 (from the repository's own template image) | One view; several frames are construction stages | Good pixel art, 8-bit TTD palette, hard edges. Muted 1990s tones. |
| **Simutrans pak128** | [GitHub](https://github.com/simutrans/pak128), `cityhouses/res/res_00_08.png`, `res_01_10.png`, `res_02_15.png`, `res_03_20.png`, `res_05_07.png` (+ `.dat`) | Per building, e.g. "Patrick & Fabio Gonella", "Rmax500 & Fabio Gonella" (`copyright=` in each `.dat`) | README: graphics "implicitly" under Artistic License 2.0; `LICENSE.txt`: Artistic License 2.0 | Artistic 2.0 is not CC BY-SA 4.0 and lets modified versions be distributed only under its own conditions. Would need every author's permission. | 128 px cell (`dims=1,1,4` = four layouts) | **Four layouts per building** plus winter versions | Pre-rendered, anti-aliased; transparent key `#E7FFFF`; 7 183 colours in one sheet |
| **pak-nippon** | [GitHub](https://github.com/wa-st/pak-nippon), `img/way-road/*.xst`, `*.xcfgz` | wa (MIT part); Simutrans team (pak64 part) | README: wa's files MIT; pak64 files under `pak.nippon/license/pak64_licence.txt` (Artistic License; three images GPLv3) | Mixed licences per file; no PNG art to inspect. MIT-only files would be usable in principle, but sorting them needs a clone, which was blocked. | Not verified (built from `.xst` sources) | Not verified | Not inspected |
| **Metropolis** | [itch.io](https://mmorwynn.itch.io/metropolis), `metropolis.zip` (84 MB) | mmorwynn | Page: commercial and non-commercial use; "Do not resell or redistribute the asset files as an asset collection" | Paid, and the no-redistribution clause conflicts with a public CC BY-SA repository. Page also discloses "procedural generator and packaging code written with AI assistance"; "no AI image generator was used". | 64 × 32 **or 32 × 16** per ground cell (page) | **Four rotations**; day, night and lights-off; 16 road masks; 10 vehicles | Not downloaded; not verified |
| **City Buildings** | [itch.io](https://kelano-studio.itch.io/city-buildings), `CityBuildings.zip` (457 kB) | Kelano Studio | Page: "Free for commercial and non-commercial use. Credit appreciated but not required." No other terms | Paid; no grant to redistribute or modify; licence too vague to relicense. | "64 × 64 px per tile" (page) | Not stated | Not downloaded; page tags "No generative AI was used" |
| **City Builder: Residential Houses 50 / Commercial Buildings 73** | [itch.io](https://polyyai.itch.io/city-builder-residential-houses-50-pack), `house_part_1.zip`, `house_part_2.zip`; [commercial](https://polyyai.itch.io/city-builder-commercial-buildings-73-pack), `commercial_part_1…3.zip` | Polyy.AI | Page: CC0 1.0, "Don't resell unmodified" | **AI Disclosure: "AI Assisted — Graphics".** The brief rules out AI-made sprites, and the copyright of AI output is uncertain. | 256 × 256 renders, 32 angles (11.25° steps) | 32 angles | Not downloaded |

### 3.3 Visual reference only (excluded)

| Source | What it is | Terms found |
|---|---|---|
| [pca.svetikas.lt world texture](https://pca.svetikas.lt/docs/resources/world-texture/) | TheoTown plugin documentation for the base "world texture" atlases (`world_<x>_<y>.png` in 1024 px steps) | May be used in TheoTown plugins with credit; **use outside TheoTown requires the developers' permission** |
| [forum.theotown.com](https://forum.theotown.com/) | TheoTown community forum (plugins, tutorials) | No reuse terms on the index page |

Both stay reference only, in line with ART_DIRECTION's originality rule and CONTRIBUTING §11. Nothing was downloaded from them.

## 4. Licensing compatibility report

| Licence | Can it become `CC-BY-SA-4.0` in `assets/`? | Candidates |
|---|---|---|
| CC0 1.0 | **Yes.** Public-domain dedication; the adapted sprite can be published under CC BY-SA 4.0. Credit is optional; we should still list the original author in `authors`. | acasas, Kenney (all five packs) |
| CC0 plus an added restriction | **No, until clarified.** The added clause contradicts CC0; treat it as all rights reserved. | KipperFalcon |
| MIT | Yes in principle (permissive; keep the notice), but only for files proven to be wa's own | pak-nippon (part) |
| Artistic License 2.0 | No: modified versions must follow its own distribution terms | pak128, pak64 part of pak-nippon |
| GPL-2.0 / GPL-3.0 | No: BY-SA 4.0 → GPLv3 is the only allowed direction | OpenGFX, three pak64 images |
| Store licence with no-redistribution clause | No, without the author's written permission | Metropolis, Kelano |
| CC0 on AI-assisted graphics | Licence fine on paper; excluded by the brief and by ART_DIRECTION §14.4's uncertainty | Polyy.AI |

Two further points:

- **Provenance has no field.** The manifest schema has no place for an upstream URL or original licence, and the validator rejects unknown fields. Imported art needs either a schema change or a `CREDITS`/`NOTICE` file in each asset folder (also rejected today: `checkFiles` allows only `manifest.json` and declared PNGs). Either way it is a small code change for the import milestone.
- **AI flag.** Hand-drawn imported art would set `"aiAssisted": false`. Metropolis is a borderline case (code written with AI help, sprites rendered by code); it is the person's call.

## 5. Compatibility assessment

What each approvable or near-approvable family would need. "Yes" means the step is required.

| Step | acasas terrain | KipperFalcon forest (if cleared) | Kenney (any) | Metropolis (if licensed) |
|---|---|---|---|---|
| Sprite extraction | Yes: cut the top 32 × 16 face from each 32 × 32 block (our ground tiles are flat diamonds) | Yes: same for tiles; trees are single sprites | Yes | Unknown (ships atlases + JSON manifest) |
| Palette normalisation | Yes: 288 colours → 64; nearest-colour shifts hues (sheet 04) and needs a hand pass | Yes: 34 colours, easiest to map, but greens turn teal-grey (sheet 04) | Yes: 15 000–36 000 colours, mostly lost | Likely |
| Anchor correction | Minor: top vertex is 4 px wide, ours is 2 px | Minor for tiles; trees need a 32 px-wide canvas, but they are 48–64 px wide and up to 80 px tall | Yes | Unknown |
| Integer scaling | None (already 32 px) | None for tiles; trees are too tall for our buildings and cannot be halved cleanly | ×0.25 is not integer from 132 px; detail is lost (sheet 02) | None at the 32 × 16 export |
| Transparency conversion | None (hard alpha) | None | Yes: 4–5 % semi-alpha edge pixels | Unknown |
| Footprint metadata | n/a (tiles) | n/a | Yes, buildings are modular pieces, not footprints | Yes |
| Extra orientations | None (symmetric) | None | Buildings: yes, redraw | Shipped (four) |
| Lighting | Left faces lighter than right (checked by eye); fits | Same; fits | Smooth 3D shading gradients, not palette ramps; would need repainting | Unknown |
| New pipeline kinds | `water` and `stone` need new ground kinds | `rock` props need a new kind | — | Vehicles, water, props need new kinds |
| **Overall** | **Low–medium** | **Medium** (tiles); trees need redraw at our scale | **Very high**: a redraw that uses them as a guide | Unknown until bought and licensed |

No sprite was resized or redrawn to fit the grid. The shrunken and palette-mapped images in sheets 02 and 04 are automatic diagnostics that show what would be lost, not proposed assets.

## 6. Visual evidence

All sheets use the same neutral background, are drawn at 2×, and show one CommitCity tile (yellow diamond, 32 × 16) on each row for scale. Only real source PNGs are used.

In the repository (CommitCity and CC0 sources only):

| Sheet | Shows |
|---|---|
| [01 Buildings, native scale](images/external-assets/01-buildings-native-scale.png) | CommitCity buildings next to Kenney buildings and city tiles at 1:1 |
| [02 Buildings, equal tile scale](images/external-assets/02-buildings-equal-tile-scale.png) | Diagnostic nearest-neighbour shrink of Kenney to a 32 px tile |
| [03 Terrain, roads, vegetation](images/external-assets/03-terrain-roads-vegetation.png) | CommitCity ground, roads, vegetation; acasas; Kenney Nova, Landscape, Foliage, City details |
| [04 Palette fit](images/external-assets/04-palette-fit-diagnostic.png) | Source vs automatic nearest-colour copy in Resurrect 64 |

The full sheets, which also show OpenGFX (GPL-2.0), pak128 (Artistic-2.0) and KipperFalcon (unclear) sprites plus a fifth sheet of orientations, are kept **outside the repository** in the project's shared files (`research/external-assets/`), because redistributing those sprites here would itself raise the licence questions above. The scripts that made them (`sheets.py`, `analyze.py`, Python + Pillow, run outside the project) are stored there too.

![Buildings at native scale](images/external-assets/01-buildings-native-scale.png)

![Terrain, roads and vegetation](images/external-assets/03-terrain-roads-vegetation.png)

What the sheets show:

- **Our buildings are smaller and crisper than every external building set.** Kenney and pak128 buildings at native size are 4× our tile; shrunk to our grid they become blobs with no windows (sheet 02). OpenGFX at ×0.5 keeps more, because it is real pixel art.
- **Window size is the scale cue** (ART_DIRECTION §7). Only OpenGFX and Metropolis (by its 32 × 16 export) draw windows near our 2 × 3 px.
- **Terrain is where external art fits best.** acasas and KipperFalcon tiles are 32 px wide with a clean 2:1 top face, hard alpha and top-left light.
- **Trees and props are out of scale.** KipperFalcon trees (up to 80 px tall) are taller than our 60 px `modern-small-l3` tower.

## 7. Recommended shortlist

In order of value for effort. All need your approval before any import.

1. **acasas Pixel Art Isometric Terrain (CC0)** — approve now. Use the `water tile` and `stone tile` top faces as the starting point for new `water` and `stone` ground kinds; palette-map and hand-fix. Small (5 sprites), but licence-clean and at our scale.
2. **KipperFalcon Forest Isometric (CC0?)** — approve conditionally. Ask the author by email to confirm that inclusion in a public repository under CC BY-SA 4.0 is allowed. If yes: grass, sand, clay and water tile variants (from 88 tiles) and rocks; trees only as a guide for redrawn 32 px trees.
3. **Kenney Isometric Landscape / City / Nova (CC0)** — approve as **reference only**: the tile list for coasts, rivers, bridges, parking lots and road pieces, and the modular building idea. No pixels imported.
4. **Metropolis (mmorwynn)** — optional. The only external set that matches our scale, rotations and road masks. Worth one email asking whether a public CC BY-SA open-source project may include adapted sprites. If the answer is no, drop it; keeping licensed art out of the repository would need a separate "bring your own pack" loader, which is a bigger change than this milestone allows.

Not recommended: OpenGFX and pak128 (licences cannot become CC BY-SA), pak-nippon (mixed licences, not inspectable here), Kelano (vague licence, paid), Polyy.AI (AI-assisted graphics), Kenney Foliage (side view), and everything TheoTown.

## 8. Proposal for the next milestone: asset import pilot

**Objective:** bring one approved family into `assets/` end to end, with provenance, without changing any existing city.

| | |
|---|---|
| **Scope** | (1) Add provenance: a `source` object (`url`, `file`, `author`, `license`) to tile and building manifests, or an allowed `CREDITS.md` per folder; update `validate.ts`, its tests and ART_DIRECTION §12. (2) Add a `scripts/import/` helper that cuts the top diamond from a block tile and maps it to the palette, writing a draft PNG for hand cleanup (no AI). (3) Import acasas water/stone as drafts, cleaned by hand in a pixel editor. (4) If the KipperFalcon answer is yes, import 4 grass and 4 dirt variants as alternatives. |
| **Out of scope** | New pipeline kinds wired into generation (water placement changes cities, so it needs its own milestone and a `generatorVersion` bump), buildings, vehicles, rotation art. |
| **Dependencies** | Your approval of §7; author reply for KipperFalcon. |
| **Deliverables** | Schema + validator change with tests; import helper; cleaned tiles passing `pnpm validate-assets`; before/after screenshots in `/dev/city`. |
| **Acceptance** | Validator passes; every imported PNG names its source and licence; existing cities render unchanged; reviewer checks ART_DIRECTION §15. |

## 9. Decisions needed

1. **Which families to approve** from §7 (recommended: 1 now, 2 if the author agrees, 3 as reference, 4 only after asking).
2. **Whether to contact authors** (KipperFalcon, mmorwynn). A draft email can be prepared; nothing is sent without your go-ahead.

## Appendix A: downloaded files

Downloaded 2026-12-15 for measurement; none is committed except the CC0 sprites shown inside the contact sheets.

| File | SHA-256 |
|---|---|
| `pixel_art_isometric_terrain_-_thegameassetsmine.com-.zip` | `6eb20ec28b588b4f9e09a25f9e08580e6e0e71af27c9d9fcf337a0bb5a3739cd` |
| `Isometric Buildings.zip` | `0894214e3b604f3eef53b9fa633340ba4617e24053a6178fa81dab6bac3d6d5e` |
| `isometricCity.zip` | `bea03c38f340af6df14949cc7ca23ac68f30d087d4867350424f08b697a7e01c` |
| `kenney_foliagePack.zip` | `33bd564f2cebb6a68bee9a798650d669571a389a437b0bd601d257ca2b5e7aed` |
| `isometricLandscape.zip` | `18fa4fb22fa18bd4230e2422bc4123c986123c53966846b5a5bc219b331e7d3e` |
| `roadTiles_nova.zip` | `dc7ffbe7d65c26cb2f46c6ce4beabf07206f410466a31572f572456728ed8f12` |
| `forest_isometric_pack_free.zip` | `d0d792de88bf1f2da1b1dc6a0f1b3320222df1a0356ba31074ba4f38b17ddc4c` |
| pak128 `cityhouses/res/res_01_10.png` (and 4 others) | `68862136eea4845e7b51335e44b4e59848a15b06251c14e60083dd35ff52c4c8` |
| OpenGFX `sprites/png/houses/base-1426-1429-flats.png` (and 5 others) | `08ee8db5046a587f5c6de9ef3cb3d794f8bc389c40e49da4e64e6ea69203ae90` |

Upstream branches used: `simutrans/pak128@master`, `OpenTTD/OpenGFX@master`, `wa-st/pak-nippon@master`, read on 2026-12-15.
