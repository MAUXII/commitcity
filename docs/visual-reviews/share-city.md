# Visual review: sharing a city

Milestone: share card (copy link, system share, save picture) and link preview images for `/u/<login>` and the home page. Process: `docs/VISUAL_QA.md`.

## Round 1 (2027-01-02)

Sent: share card on desktop; share card with a building selected; phone layout and a saved picture; link previews at half size (long-login and unknown-login cards shown before their fixes); fixed long-login and home previews.

Verdict: **CHANGES REQUIRED** (P0 0, P1 1, P2 5, P3 5, 4 opportunities).

| ID | Severity | Finding | Action |
|---|---|---|---|
| P1-01 | P1 | Account previews show a fixture town of the same land type, so two accounts on the same archetype get the same skyline under different names. Preferred fix: draw the account's own city on the server (static, daytime, no traffic needed). | Round 2 |
| P2-01 | P2 | Statistics line unreadable at feed size (~320 px wide). Secondary text 30–36 px, lighter; drop languages before shrinking. | Round 2 |
| P2-02 | P2 | Share card does not say that the selected building is in the link. | Round 2 |
| P2-03 | P2 | Saved-picture sign too small after resizing. | Round 2 |
| P2-04 | P2 | Phone layout with three actions, long URL and a selected building unverified (320×568, 375×667, 390×844, 768×1024, 844×390). | Round 2 |
| P2-05 | P2 | Preview composition: too much empty grass, town pushed to a corner. | Round 2 |
| P3-01..05 | P3 | Card heading weight, URL field dominance, share glyph, flat sign (no inset/wood shading), copy "turned the same way". | Round 2 where cheap |

Approved: share button in the toolbar; clean PNG export without interface or outlines; orientation and repository deep links; long-login fix; home headline "Your code. Your city."; palette.

Opportunities (later): composed postcard export, more formats, timelapse export, repository-specific preview cards.

## Round 2 — 2027-01-02

**Verdict: APPROVED WITH WARNINGS** (P0 0, P1 0, P2 3, P3 5). No round 3 needed.

Resolved from round 1: P1-01 own-city previews (software compositor), P2-02 building named, P2-03 wood sign on saved pictures, P2-04 phone sizes, P2-05 adaptive framing (4×/3×/2×), flat sign. P2-01 (stats at feed size) improved.

| Finding | Action |
|---|---|
| P2-01 city title panel too wide (a regression from the 320 px fix) | Fixed: back to a compact grid; below 360 px the name moves under the brand instead of breaking letter by letter |
| P2-02 floating panels overlap, uneven 2 + 1 buttons | Fixed: Copy link · Share on one row, Save picture across the second (two balanced buttons without Share); the compact title panel no longer runs under the share card at 844 × 390 |
| P2-03 stats still microtext at ~190 px | Documented: 320 px is the readability target; measure rendered width and compact numbers later |
| P3 repo name weight, URL field ending mid-string, roofs cropped on large accounts, tiny-account framing, night sign prominence | Deferred to an interface polish pass |

Approved: authentic per-account previews, building sharing, hiding the building card on small screens, shared nine-slice art, save picture (exact camera and lighting) kept separate from the link preview (canonical framing). Suggested regression checks for the compositor (determinism, empty and 2-repo accounts, long names, cache refresh, generator-version invalidation, missing assets) and a cold-time and memory benchmark before deployment.
