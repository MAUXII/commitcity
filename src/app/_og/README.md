# Link preview images

`card.tsx` draws the Open Graph / X card of the home page (`src/app/opengraph-image.tsx`) and of each city (`src/app/u/[login]/opengraph-image.tsx`). A folder starting with `_` is not a route.

- A city's card shows the account's own city. `src/renderer/raster/cityPicture.ts` draws it on the server in software, from the same generation, render list and packed atlas (`public/generated/assets`) as the browser, so the picture follows the art with no extra step. `next/og` then lays the wood sign (`assets/ui/panel-wood.png`, nine-slice) with the login and a short summary over it. The PNG is cached with the city's tag, so it refreshes with the city.
- The home card, and the card of a login that cannot be read, show a sample town.
- `PixelifySans-Regular.ttf`, `Jacquard12-Regular.ttf`: the interface fonts (ART_DIRECTION.md §16) as TTF, which `next/og` needs. SIL Open Font License 1.1, in `OFL.txt`.

The server reads the packed atlas and the wood panel from disk; `pnpm pack-assets` packs the atlas before `pnpm dev` and `pnpm build`, and `next.config.ts` traces both files into the server bundle.
