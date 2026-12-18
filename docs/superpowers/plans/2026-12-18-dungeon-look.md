# The Look of Dungeons and Caves Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dungeons and caves drawn with ink hatching on paper, larger and tidier rooms, and names that don't hide them.

**Architecture:** `build.ts` gives every room its wall line, water and loose stones, whatever the style; furniture of built rooms moves to `arrange.ts`. A new `ink.ts` lays hatching from shown shapes only; `draw.ts` has one way of drawing for both styles. Names are placed in the browser by `names.ts` from boxes of the rooms as built. The atlas records the look a dungeon's picture was drawn with.

**Tech Stack:** TypeScript, React 19, Next.js 16, zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-dungeon-look-design.md`

## Global Constraints

- No text in pictures, no `Math.random`; the same plan gives the same picture.
- Open rooms and ways from their own numbers first, secrets last. Ink only from what is shown.
- `atlas.ts` alone decides what players see. The plan's `version` stays 1, vault format 1.
- Never copy or translate Watabou's code: by eye only.
- Before the PR: `pnpm test`, `pnpm lint`, `pnpm build`. Version 0.28.0.

## Review Focus

- A secret beside an explored room: hatching, shadow, door shift or a gap that differs for players.
- Exploring step by step: something already shown that moves.
- A crowded level (30 large rooms): no crash, warnings, no NaN.
- An old locked map that players are seeing: it stays as it is until Redraw.
- Long names, many names close together, no names at all.

---

### Task 1: Rooms, corridors and furniture

**Files:** Modify `src/app/utils/dungeon/build.ts`, `cave.ts`, `src/app/utils/generate/dungeon.ts`, `src/app/utils/symbols/furniture.ts`; create `src/app/utils/dungeon/arrange.ts`, `tests/dungeon-look.test.ts`; update `tests/dungeon-build.test.ts`, `dungeon-cave.test.ts`.

**Interfaces — Produces:**
- `BuiltRoom`: `cave?` is replaced by `line: Point[]`, `round: boolean`, `water: Point[] | null`, `pebbles: { at: Point; r: number }[]`, for both styles.
- `ROUND: readonly DungeonRoomKind[]` = shrine, cistern, entrance, tomb; `GROW: Record<DungeonSize, number>` = 1.45, 1.28, 1.1.
- `arrange(kind, shape: { rect: Point[]; line: Point[]; round: boolean }, clear: Point[], r): { things: Thing[]; water: Point[] | null }`.
- `tunnel(route, ends, others, narrow, r)`: a plain way shorter than 150 between its walls is a wide mouth.
- Symbols `stone-door`, `steps`.

- [ ] Write failing tests over generated dungeons (5 built themes × 3 sizes × 8 seeds): rooms `GROW` larger than `DIMS`; adding an open room resizes no other; round kinds have a 48-point line and the others four corners; two facing rooms with nothing between are joined by a two-point path; no inner stretch of a path of one cell; corridors at least 2 cells from rooms they don't serve, unless the level is cramped; hall pillars in two equal rows; sarcophagi share an angle; furniture inside `line`, off openings; pebbles off furniture and water; no more `cramped`/`moved` over the seeds than 0.27.0 (measured first, written in the test). Caves: at least a third of plain ways are mouths wider than 70.
- [ ] Run them: FAIL.
- [ ] Implement. Doors: the shared middle of the two walls where they overlap (a round wall offers its middle half); else the middle of each. A door on a spot already taken by a way of another kind or secrecy shifts by 4 cells.
- [ ] Run these and the secrecy tests of dungeon-build and dungeon-cave: PASS. Commit.

### Task 2: The ink

**Files:** Create `src/app/utils/dungeon/ink.ts`; modify `draw.ts`; update `tests/dungeon-draw.test.ts`, `dungeon-cave.test.ts`, `dungeon-pins.test.ts`.

**Interfaces — Produces:**
- `hatching(shapes: Point[][], seed: number, level: string, skip?: Point[][]): { strokes: string; dots: string }`: spots on a fixed grid, each with numbers of its own.
- `drawDungeon(plan, { seen, paper, levels })`: `levels` are built ones, to build once; `paper: false` also leaves the strokes out. `LOOK = 2`.
- `levelFrames`: one row up to two levels, two rows for three or four.

- [ ] Failing tests: no `dg-rock`; strokes present, absent with `paper: false`; every stroke spot of the players' picture is one the same shapes give alone; exploring one more room keeps every earlier room, way and stroke not under the new floor; byte equality with secrets removed, in both styles; frames of 3 levels on two rows and larger than in one; one `stub` group a stub.
- [ ] Run: FAIL. Implement. Run: PASS. Replace the pins. Look at rendered pictures: crypt, ruin with 4 levels, natural, mine, a players' view. Commit.

### Task 3: Names

**Files:** Create `src/app/components/atlas/names.ts`, `tests/dungeon-names.test.ts`; modify `DungeonMap.tsx`, `MapView.tsx`, `globals.css`, `atlas.ts`.

**Interfaces — Produces:**
- `placeNames(rooms: { id: string; name: string; box: Box }[], sheet: { w: number; h: number }): Map<string, { x: number; y: number; width: number }>`, percent in, percent and pixels out.
- `roomBoxes(plan, levels?, built?)` in `draw.ts`: id → `{ x, y, w, h }`, centre and size in percent of the picture, of rooms as built.
- `LabelView.box?: { w: number; h: number }`.

- [ ] Failing tests: the lower wall by default; the upper one when the lower would cover a name; two lines at most; order of rooms doesn't matter; labels and pins of a saved dungeon are at the built room's centre; a player's answer has boxes of known rooms only.
- [ ] Run: FAIL. Implement; nameless rooms are dots with their kind on hover, focus and selection. `DungeonMap` builds once per plan. PASS. Commit.

### Task 4: Dungeons saved before

**Files:** Modify `atlas.ts`, `page.tsx`, `EditPanel.tsx`; test `tests/atlas-dungeon.test.ts`.

**Interfaces — Produces:** stored `dungeon.look?: number`; `MapView.dungeon.old?: true`.

- [ ] Failing tests: an entry with no look is `old`, keeps its labels at the plan's points, refuses play and players' pictures with 409, and stays shown; saving the same plan makes it new and keeps the play; locked, it gains a version "New look" and version 1 keeps its picture; a Studio map still correctable is corrected instead; restoring an old version makes the map old and hidden.
- [ ] Run: FAIL. Implement; at the table an old map shows its saved picture with the notice and **Redraw**. PASS. Commit.

### Task 5: Release

- [ ] `/atlas/symbols` scrolls (its `main` takes the height and `overflow-y: auto`).
- [ ] AGENTS.md, README, CHANGELOG, version 0.28.0. `pnpm test`, `pnpm lint`, `pnpm build`. Commit.
- [ ] By hand on port 3100 with a copy of a campaign: generate, edit, drag, explore, show, redraw an old map, long names, many rooms, 4 levels.
- [ ] One fresh reviewer on the whole branch; fix what it finds. Push and PR only when the DM says so.
