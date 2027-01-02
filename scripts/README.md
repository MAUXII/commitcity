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
| `pnpm pack-assets [dir]` | Validates, then packs every sprite into `public/generated/assets/atlas.png` and `catalog.json`. Runs before `pnpm dev` and `pnpm build`. |
| `pnpm qa:city [--base <ref>]` | The whole visual check (`scripts/qa/`, `docs/VISUAL_QA.md` §2): runs the audit, captures the standard scenes in the game in all four orientations, captures close-ups of the worst findings, and with `--base` does the same on another branch or commit in a temporary worktree and compares the two. Writes `qa-out/city/summary.md` and labelled sheets. |
| `pnpm qa:audit [--scenes a,b] [--strict]` | Finds visual errors without a browser, from the render list and the real sprites: road width steps, height steps, roads opening onto nothing, dirt roads turning asphalt into a junction, overlaps, buildings facing away from their street, industry beside houses, repeated designs. `--strict` exits 1 on any P0/P1. |
| `pnpm qa:capture [--scenes a,b] [--zoom n] [--orient 0,1]` | Reproducible game screenshots of fixed scenes (`/dev/city`, headless Chromium), with a labelled sheet. `--findings <report.json>` captures close-ups of audit findings instead. Starts `next dev` if nothing answers. First time on a new machine: `pnpm exec playwright install chromium`. |
| `pnpm qa:compare <before> <after>` | Pixel diff of same-named screenshots: changed share, where, a diff image and a before/after/diff sheet; compares the audit counts too when both folders have one. |
