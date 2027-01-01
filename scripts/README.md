# `scripts`

Development scripts, run with `tsx` so they share code with `src/core`.

| Command | What it does |
|---|---|
| `pnpm validate-assets [dir]` | Checks every building in `assets/` (or `dir`) against `docs/ART_DIRECTION.md`. Exits with 1 and lists the problems. Runs in CI. |
| `pnpm art` | Redraws the code-drawn art set (`scripts/art/`): ground, roads, vegetation and the buildings. `models.ts` draws every building model (houses, apartments, towers, industry, civic landmarks, brick and modern shapes, and the wooden village houses) in several colour schemes as solids that `solids.ts` ray-casts onto the 2:1 grid. Overwrites those folders in `assets/`. |
| `pnpm import-assets` | Downloads the third-party sheets listed in `scripts/import/sources.ts` (cached in `.cache/import/`, checked by SHA-256), cuts each sprite, maps it to the palette, sets hard alpha, places it on the footprint canvas and writes its folder, manifest (with its own `license` and `source`) and an abandoned copy. Rewrites `assets/THIRD_PARTY.md`. |
| `pnpm asset-usage [fixture ...]` | After `pnpm pack-assets`: lists the drawings each fixture city uses, with count, family, footprint, height and origin (code-drawn or third-party source), towers by distance from the centre, and the family/footprint mix the generator asks for. |
| `pnpm building-variety [--catalog] [fixture[:owner[:repos]] ...]` | After `pnpm pack-assets`: how repetitive each city looks (drawings, models and look-alike families used, share of buildings with a look-alike within 3 tiles, most repeated families); `--catalog` lists the look-alike families on offer per style and footprint. |
| `pnpm record-github <login> [scenario]` | Records the GitHub API responses for a login into `fixtures/github/<scenario>/` for the adapter tests. Needs `GITHUB_TOKEN`. |
| `pnpm trace-lights [id-filter]` | Writes the night-lights overlay (`view-N.lights.png`, `ART_DIRECTION.md` §11) of every imported building: traces its windows (`scripts/lib/traceWindows.ts`: small upright islands of one colour, framed by another, repeating on a grid; ribbon windows cut into rooms), with the in-browser finder filling in where the tracer finds few. Wrong traces are corrected in its `OVERRIDES`. Runs at the end of `pnpm import-assets`; code-drawn buildings write their own overlays in `pnpm art`. |
| `pnpm night-windows [filter]` | Per building model: share of views with windows to light, panes per view, and whether they come from an overlay or the finder (`""` for every building). `scripts/night-windows-sheet.ts out.png <new\|finder\|trace\|ref> <id> ...` draws them on a review sheet. |
| `pnpm pack-assets [dir]` | Validates, then packs every sprite into `public/generated/assets/atlas-N.png` and `catalog.json`, and the night-lights overlays into `lights-N.png` laid out like their atlas pages. Runs before `pnpm dev` and `pnpm build`. |
