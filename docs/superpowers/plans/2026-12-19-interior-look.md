# Look of building interiors — implementation plan

> For agentic workers: use superpowers:executing-plans, task by task.

**Goal:** buildings drawn in colour, furnished by use, hatched underground, names on the walls.
**Spec:** `docs/superpowers/specs/2026-12-19-interior-look-design.md` (the authority).
**Constraints:** no text and no `Math.random` in pictures; plan `version` 1; players' picture told
only of the union of the rooms they see; `atlas.ts` alone decides what players see.

## Review Focus

- A secret room or cellar: windows, furniture, floor tones, hatching, names and pins for players.
- Rooms joined into odd shapes; 16 rooms on a small floor; one room on a large one.
- A saved old building: labels, pins, locked, restored, players' picture by hand.
- Windows on an L-shaped floor, where one wall is partly inside.

## Task 1: Furniture and windows

`src/app/utils/interior/arrange.ts`: `arrange(kind, craft, parts, { doors, stairs, windows, outer }, r)` → `Thing[]`;
`partsOf(rects)`: the union as rectangles, largest first, the same however it was cut;
`footprint(thing)`: its box. `BuiltRoom.main`: the largest part. `build.ts` uses them; windows are laid
along the building's outline for the rooms players see, the same for DM and players.
Tests: `tests/interior-look.test.ts`, over every kind, size, craft and 8 seeds.

## Task 2: The drawing

`draw.ts`: stone walls, tones, shadows, doors, hatching underground (`hatching` of `dungeon/ink.ts`, in
picture pixels), rows of floors; `LOOK = 2`, `floorFrames(plan, look?)`, `toPicture(…, look?)`, `roomBoxes(plan)`.

## Task 3: Names and saved buildings

`InteriorMap.tsx`: names by `placeNames`, the floor with its surroundings, a click anywhere in a room.
`atlas.ts`: `interior.look`, `old`, **Redraw**, "New look" on a locked map; labels with `box`.

## Task 4: Release 0.29.0

README, AGENTS.md, CHANGELOG, version; trial by hand; one fresh reviewer.
