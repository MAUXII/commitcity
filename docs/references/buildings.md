# Building quality targets

The maintainer's reference set is 14 screenshots of TheoTown, Simutrans (pak128,
pak128.japan) and SimCity-style cities. They are copyrighted game art, so they
are **not** in this repository; they live in the project's shared files
(`references/buildings/01…14`). Use them only as targets, never as sources
(ART_DIRECTION.md, originality).

What new buildings must match:

- **Detail density.** Art is drawn at density 2 (two sprite pixels per world
  pixel, ART_DIRECTION §4.4): windows are framed, 2–3 px panes with glass,
  sills and curtains; walls carry texture (brick courses, render, siding,
  concrete bands); roofs show tile rows, parapets, plant, dormers, chimneys.
- **Light.** Upper left: roofs lightest, left walls lit, right walls about half,
  with soft shadows cast to the lower right onto the lot and darker wall feet.
- **Silhouettes.** Setbacks, crowns, bays, balconies, porches, stepped or
  mansard roofs, podiums under towers. No plain boxes; a colour change is not a
  new building.
- **Materials and colours.** Muted, realistic: red and brown brick, cream and
  ochre render, grey concrete, blue-grey glass with sky reflections, terracotta
  and slate roofs. Saturated colour only in small accents (awnings, signs).
- **Lots.** Every building stands on its own lot: paving with joints in town,
  lawn with hedges, paths and bushes for houses, yards for industry.
- **Scale.** About 7.5 world px per storey; one pak128 tile spans 2 × 2 of ours.

Families: houses (`residential`), traditional town buildings and apartments
(`brick`), offices, towers and modern houses (`modern`), works and yards
(`industrial`), and public buildings and landmarks (`civic`). The village family
keeps its own wooden style.
