# 0005. Terrain is independent of the city

- **Status:** Proposed
- **Date:** 2026-12-18
- **Related:** [ADR 0001](./0001-separate-generation-from-rendering.md), [ADR 0002](./0002-deterministic-append-only-layout.md), [`ARCHITECTURE.md` §6.10](../ARCHITECTURE.md#610-terrain-and-urban-growth)

## Context

Up to generator version 18, ground height and land cover were computed from the distance to the nearest built tile and to the map's edge. The same tile could be a hill in a city of 25 repositories and flat in a city of 100, and woods, farms and the edge of the map moved as the city grew. A city that grows from 5 to hundreds of repositories must keep its rivers, coasts, hills and woods, and the generator needs to ask the land where it can grow.

## Decision

1. The natural terrain (`src/core/generation/terrain.ts`) is a pure function of the owner's login and the tile position: water, distance to water, shore, height, slope, land cover, buildability and suitability. It never reads repositories, activity, city bounds or built tiles.
2. The city is laid on top of it. The generator skips blocks the terrain rules out (`areaBuildable`), and changes the land only locally: built tiles are level, the ground around them climbs back to its natural height by at most `GRADE` pixels a step (`gradedHeight`), and woods and fields give way only under and beside what is built.
3. The land around the map (`outskirts.ts`) reads the same terrain, so it agrees with the map whatever the map's size.

## Alternatives considered

- **Flatten the landscape as the city grows.** Simple, but the world changes everywhere at each new repository, and hills never meet the town.
- **Store terrain per account.** Stable, but needs a database (none in the current scope, ADR 0002).
- **Keep terrain relative to the built area (v18).** Rejected: it is what made the geography move.

## Consequences

- Growth is local: tests (`terrain.test.ts`) compare cities of 5, 25 and 100 repositories and require the same water, land and height away from built tiles.
- The generator can place future features (roads along valleys, bridges, terraces) by querying the terrain instead of the rendered result.
- Changing the terrain's formulas changes every city: it needs a `generatorVersion` bump, as before.
