# Visual review: proportion fix after 07.0

**Verdict: APPROVED WITH WARNINGS** in round 1 (2027-01-01). No second round required.

## Why

The owner found that the 07.0 park benches were as long as the cars beside them. Two review rounds had not compared the furniture with a car or a person, so proportion is now a deterministic rule (`docs/ART_DIRECTION.md` §3.1) checked in `pnpm test` (`scripts/scale/`), not something a visual review has to notice.

## What changed

- Park furniture redrawn to real sizes: benches (were 2.8 × life, 5 m long), picnic tables (2.9 ×), swings, slide, climbing frame, spring rider, lantern and double lamps (7 m to 4 m), bollard (2.7 m to 1 m), gazebo (7 m to 5 m across).
- High-detail houses: doors 2.65 m to the lintel (were 1.8 m, lower than the people), garage doors 2.2 m, awnings and entrance canopies from 2.65 m up; five houses got taller walls to fit (`scripts/art/openings.ts`).
- Harness: 635 decoration sprites measured in metres against stated sizes; a kind with no stated size fails; doors held above the tallest person measured; building heights capped per family; the high-detail storey held to 3 m. The old art fails it with 29 findings.

Evidence: pond park before and after, the scale line-up (`pnpm proportion --sheet`), houses before and after with a person, playground before and after.

## Findings

| ID | Finding | Disposition |
|---|---|---|
| P2-01 | Dark green benches lose their silhouette at their true size | Fixed: lighter painted green, highlighted top back slat, smaller contact shadow. Size unchanged. |
| P2-02 | Playground sand reads a little empty now the equipment is to scale | Documented: add wear and surface detail later; do not enlarge the equipment |
| P2-03 | Composite sprites are measured as one box; pak128 buildings only get a height ceiling | Documented limitation: add component checks (entrance, garage, awning, fence) for frequent composites over time |
| P3-01 | Green bench seat detail | Fixed with P2-01 |
| P3-02 | Café umbrella canopy dominates its table | Later |
| P3-03 | Smallest playground pieces faint on pale sand | Later |
| P3-04 | A boxy car baked into a driveway sprite | Later: check the driveway composites |
| Note | 14 px people are 2.8 m if every pixel counted | The check reads height above the feet's ground contact: about 2.5 m |

Opportunities: keep the line-up as a standard part of reviews for new props; check seated people against benches and tables before the park-life milestone; write down what each zoom level must show.
