# Look of regions — implementation plan

> For agentic workers: use superpowers:executing-plans, task by task.

**Goal:** regions drawn in colour, in the cities' hand, with roads and rivers that are right every time.
**Spec:** `docs/superpowers/specs/2026-12-19-region-look-design.md` (the authority).
**Constraints:** no text and no `Math.random` in pictures; plan `version` 1; areas, places and lines
start from the DM's own points.

## Review Focus

- A road whose end, or whose only way, is in the water; a lake cut by the map's edge.
- A road that weaves along a river; many roads out of one town.
- A hidden lake, river or place: the players' picture is that of a plan that never had it.
- A settlement on the shore: the mark inland, the pin where the DM put it.
- The largest land allowed, and dragging in it.

## Task 1: Land, roads and rivers

`region/ground.ts`: `layOut(g)`, shores smoothed. `region/ways.ts`: `layWays(layout, g)` →
`{ rivers, ways, bridges }`. Tests `tests/region-ways.test.ts`: every rule, over grounds, coasts, seeds and edits.

## Task 2: Symbols and drawing

`region/symbols.ts`, `region/marks.ts`: the app's own. `region/draw.ts`: `buildLand(g)`, `drawRegion`,
`outlines`, `inWater`, `LOOK = 2`. Tests `tests/region-look.test.ts`, `tests/region-draw.test.ts`.

## Task 3: Regions saved before

`atlas.ts`: `region.look`, `old`, "New look" on a locked map; `EditPanel.tsx` says it. Tests in
`tests/atlas-region.test.ts`, as for cities.

## Task 4: Release 0.31.0

README, AGENTS.md, THIRD-PARTY.md, CHANGELOG, version; sheets for the DM; trial by hand; one fresh reviewer.
