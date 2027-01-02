# Visual review: downtown paving

Fix: the owner reported that downtown squares between buildings were covered in a blue-grey tile with purple dashed joints and pale dots. It was the `pavement` ground tile, the last ground tile still drawn at density 1 in the old palette. Redrawn at density 2 in the sidewalks' warm grey, a shade darker (`scripts/art/terrain.ts`); generation unchanged. Guards: `validate-assets` refuses a ground tile that is not density 2; `scripts/lib/readAssets.test.ts` checks the real paving against the pak128 sidewalk stone (lightness 0.85 to 1.0, no coloured pixels). Process: `docs/VISUAL_QA.md`.

## Round 1 (2027-01-02)

Sent: six before/after images (medium city zoom 4; 100-repo downtown zoom 3; the same place in four rotations; typical city zoom 2; 400 repos zoom 2 and zoom 1). Sheets in `pavement/`. `pnpm qa:city` on 16 whole-city captures (4 scenes x 4 orientations): only the paving changed, the rest of the diff is moving traffic.

Verdict: **APPROVED** (P0 0, P1 0, P2 0, P3 2, 2 opportunities). No round 2.

| ID | Severity | Finding | Action |
|---|---|---|---|
| P3-01 | P3 | Straight, abrupt borders between paving, private lots and cobbled building bases at close zoom. | Later ground-material pass (edging stones) |
| P3-02 | P3 | Large paved courtyards are a little uniform at zoom 3. | Later: very subtle weathering or replacement slabs, no extra noise |

Approved: colour and joint strength (keep them; don't darken joints or add bright pixels), material order asphalt < yard < paving < sidewalk < limestone plaza, rotations, zoom 1 to 4, no visible grid, no generator bump.

Opportunities (later): furnishing for empty downtown courtyards (tree pits, benches, bike racks, café tables), a seam-contrast test for repeated paving.
