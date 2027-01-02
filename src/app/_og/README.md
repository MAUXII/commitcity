# Link preview images

`card.tsx` draws the Open Graph / X card of the home page (`src/app/opengraph-image.tsx`) and of each city (`src/app/u/[login]/opengraph-image.tsx`) with `next/og`. A folder starting with `_` is not a route.

- `backdrops/<archetype>.jpg`: one CommitCity town per kind of land (`archetypeOf` in `src/core/generation/geography.ts`), 1200 × 630. A city's preview uses the picture of its own kind of land; the town in it is a fixture, not the account's own buildings, which only the browser renderer can draw. The pictures show assets under their own licences (`assets/THIRD_PARTY.md`).
- `PixelifySans-Regular.ttf`, `Jacquard12-Regular.ttf`: the interface fonts (ART_DIRECTION.md §16) as TTF, which `next/og` needs. SIL Open Font License 1.1, in `OFL.txt`.

## Taking the pictures again

After a visible change to the art, run `pnpm dev`, open each of these at a 1200 × 630 window with a device pixel ratio of 1, hide the interface, screenshot the canvas and save it as JPEG (quality 85):

| Archetype | Address |
|---|---|
| lakes | `/dev/city?fixture=medium&owner=town0&zoom=2&at=-1,7&t=30&time=day` |
| cape | `…&owner=town1…` |
| plains | `…&owner=town2…` |
| river | `…&owner=town3…` |
| valley | `…&owner=town11…` |
| coast | `…&owner=town14…` |
| forest | `…&owner=town17…` |
