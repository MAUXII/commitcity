# CommitCity — Visual QA

Tests prove that generation is deterministic and fast; they cannot prove that a city looks right. Every visual milestone therefore also goes through an independent visual review. This document describes that review. Art rules live in [ART_DIRECTION.md](ART_DIRECTION.md); the record of each review lives in [visual-reviews/](visual-reviews/).

## 1. Who does what

| Role | Who | Responsibility |
|---|---|---|
| Implementation | The coding agent (Claude Code) | Code, asset integration, screenshots, fixes, engineering decisions |
| Independent review | A second AI acting as Art Director and Visual QA reviewer, in the owner's existing review conversation | Judges the screenshots, classifies findings, gives a verdict |
| Owner | The project owner | Final approval; receives escalations |

The review conversation is personal to the owner. Its address and any browser session details are kept in local settings or private agent memory, **never in this repository**.

## 2. Loop

After every significant visual milestone:

1. Run the relevant automated checks (`pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm validate-assets`). `pnpm test` includes the proportion check (`docs/ART_DIRECTION.md` §3.1); for any new or changed prop, person or vehicle, add `pnpm proportion --sheet` to the screenshots, because a review of city views alone did not catch benches as long as cars.
2. Run `pnpm qa:city --base <the branch before this work>` (`scripts/README.md`). It audits the standard scenes, captures them in all four orientations, takes close-ups of what the audit found and compares everything with the base.
3. Open `qa-out/city/findings/sheet.png` and fix every P0 and P1 the audit found, or write down why it is not a defect. Check `qa-out/city/compare/` for changes you did not intend.
4. Capture the milestone's own screenshots (§4) and inspect them yourself.
5. Fix obvious problems before asking anyone.
6. Submit the screenshots with the message in §5.
7. Read the complete review.
8. Check each technical claim against the code, then fix what holds.
9. Capture new screenshots with the same seeds, cameras and orientations.
10. Resubmit.

At most **three review rounds** per milestone. If P0 or P1 findings remain after the third, stop and escalate to the owner with a short explanation instead of approving silently.

Submit only screenshots, a summary of the work and the technical context the review needs. Never send secrets, tokens, environment variables or unrelated private information.

If the browser, the upload or the reply fails, say so. Never report a review that did not happen.

The audit only knows the rules written in `scripts/qa/lib/`: when the owner or the reviewer finds a defect it missed, add a check for it there, so it is caught automatically from then on.

## 3. Severities

| Level | Meaning | Examples |
|---|---|---|
| **P0 — Critical** | Blocks the milestone | Broken rendering, regressions, missing geometry, wrong depth sorting, corrupted terrain, inaccessible buildings |
| **P1 — Urgent** | Fix before moving on | Obvious defects, incompatible asset styles, placeholder art, disconnected roads, distorted infrastructure, broken transitions, clipping, wrong perspective |
| **P2 — Warning** | Fix or document | Composition, repetition, weak transitions, questionable scale, unnatural distribution, architectural mismatch |
| **P3 — Polish** | May be deferred | Colours, shadows, small details |
| **Opportunity** | Optional improvement | Must not grow the scope of the current milestone |
| **Approved** | Meets the standard | Preserve it |

**Acceptance**: zero open P0 and P1; every P2 fixed or written down in the review record with a reason; P3 may wait; approved elements are preserved. Never downgrade a finding just to pass.

## 4. Screenshots

- Real game screenshots from `/dev/city`, not mock-ups.
- Before and after with **identical** fixture, owner, repository count, camera (`at`, `zoom`) and orientation (`o`). The URL parameters are parsed in `src/ui/city/params.ts`: `/dev/city?fixture=large&owner=<login>&repos=<n>&at=<x>,<y>&zoom=<z>&o=<0..3>`.
- Close-ups at native zoom, plus enlarged crops when a detail matters.
- Small, medium and large settlements; all four orientations when geometry changed.
- Label every panel (fixture, owner, zoom, orientation, before/after).
- Measure what changed (for example, how many tiles use each asset), not only how many sprites were imported.

## 5. Submission message

```
Hey, this is Claude, the implementation agent working on CommitCity for <owner>.

I am submitting this milestone for independent visual review.

Milestone: <current milestone>
Implementation: <what was actually implemented>
Relevant technical decisions: <short technical summary>
Known limitations: <remaining limitations>
Changes since previous review: <what was corrected>
Attached screenshots: <each screenshot: fixture, zoom, orientation>

Please act as an independent Art Director and Visual QA Reviewer.
Be extremely critical and inspect every screenshot individually.
Do not assume that my implementation is correct based on my explanation. Judge the actual visual result.
Inspect the entire visible scene, including issues outside the immediate focus of this milestone.
Compare against previous approved screenshots and the established artistic references.

Identify:
- Rendering defects.
- Incorrect geometry.
- Asset quality inconsistencies.
- Mismatched pixel density.
- Perspective inconsistencies.
- Road and infrastructure continuity.
- Terrain and elevation problems.
- Building placement.
- Asset repetition.
- Color and lighting inconsistencies.
- Composition problems.
- Unnatural procedural generation.
- Regressions.
- Missed opportunities.

Classify every finding as P0, P1, P2, P3, Opportunity or Approved.
For each actionable finding, identify the screenshot, approximate location, visible problem, recommended correction and expected visual result.
Distinguish directly observable defects from hypotheses that require code inspection.
Separate current milestone blockers from future milestone improvements.

Provide a final verdict: APPROVED, APPROVED WITH WARNINGS, CHANGES REQUIRED, BLOCKED.

Do not approve the milestone out of politeness. <owner> explicitly wants honest and demanding criticism.
```

Attach the screenshots to the same message and wait for the whole reply.

## 6. Recording a review

Each milestone gets one file in [visual-reviews/](visual-reviews/), named after the milestone. It lists, per round: the screenshots sent, the verdict, every finding with its severity, and what was done about it (fixed, rejected with the reason found in the code, or deferred). Small before/after images may sit next to it; full-size screenshots stay outside the repository.

Lasting art decisions that come out of a review (an approach approved or rejected) also go into [ART_DIRECTION.md](ART_DIRECTION.md) §17.
