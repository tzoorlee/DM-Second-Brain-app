# Interior maps: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Interiors of six kinds of building (tavern, workshop, house, temple, shop, manor), proposed by the AI from the place's page, built and drawn by the app with furniture from the symbol library, edited like a city, with secrets hidden from players.

**Architecture:** A new plan (`InteriorPlan`: kind, size, floors, rooms) saved as `<map id>-interior.json`, beside the city plan and with the same life: zod schema and cleaning, a builder that lays out each floor, a drawer that puts the floors side by side in one SVG, `atlas.ts` storage and players' rules, an AI proposal, and an editor. Code lives in `src/app/utils/interior/`, mirroring `src/app/utils/city/`; geometry helpers come from `src/app/utils/city/geometry.ts`.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` first), React 19, TypeScript, zod, Vitest, pnpm. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-10-interiors-design.md`.

## Global Constraints

- App 0.21.0. Vault format 1, template unchanged. City maps and their keys unchanged.
- Kinds: tavern, workshop, house, temple, shop, manor. No castle (0.22.0).
- No people on the map. No grid.
- No text in pictures, no `Math.random`, same plan same picture. `atlas.ts` alone decides what players see.
- Maps are read by the Atlas only; the interior editor sends the AI the building's plan (`<id>-interior.json`), as the city editor does.
- Symbols: ours. Never TownGeneratorOS or Watabou code; Watabou is a reference for the look, by eye.

## Review Focus

1. A secret room whose neighbours are all secret, or that holds the stairs' spot, or is alone on its floor: the players' picture has no gap and no throw.
2. Many rooms on a small floor (16 on a small house): no throw, every room drawn, a warning.
3. Moving or changing a room on one floor leaves the other floors' drawing byte-identical.
4. A page given to two rooms, or a room whose page is hidden: one pin; no pin and no name for players.
5. Removing floors: the ground floor can't be removed or made secret; a secret cellar's trapdoor leaves no trace for players.

---

### Task 1: Furniture in the symbol library

**Files:** Modify `src/app/utils/symbols/top.ts`, `src/app/atlas/symbols/page.tsx`; test `tests/symbols.test.ts`.

**Interfaces:**
- Produces: `FURNITURE_IDS` (`table`, `chair`, `bench`, `bed`, `chest`, `wardrobe`, `barrel`, `crate`, `sack`, `shelves`, `hearth`, `oven`, `counter`, `bar`, `anvil`, `forge`, `workbench`, `potters-wheel`, `kiln`, `loom`, `altar`, `pew`, `statue`, `pillar`, `rug`, `desk`, `bookcase`, `weapon-rack`, `stall`, `hay`, `stairs`, `trapdoor`, `well`, `cart`, `door`, `secret-door`, `window`); `TopSymbol` widened to include them; `symbolDefs` and `placeSymbol` unchanged in signature. Furniture is drawn in the same -10…10 box, at a nominal size in metres-free units the builder chooses (`TOP_SYMBOLS[id].size`).

- [ ] **Step 1: Failing tests:** every `FURNITURE_IDS` entry has a symbol with balanced tags, no `<text`, and appears on the catalogue page's list; the city hashes pinned in `tests/symbols.test.ts` are unchanged.
- [ ] **Step 2–4:** FAIL, draw the symbols (ink lines and flat fills like the buildings; wood, stone, cloth tones), PASS. Render the catalogue (`$S/spike/shotsvg.mjs`) and look at it. Commit `feat: furniture in the symbol library`.

### Task 2: The interior plan

**Files:** Create `src/app/utils/interior/plan.ts`, `src/app/utils/interior/check.ts`; test `tests/interior-plan.test.ts`.

**Interfaces:**
- Produces, in `plan.ts`:
  - `BUILDINGS = ['tavern','workshop','house','temple','shop','manor']`, `CRAFTS = ['smith','farrier','carpenter','potter','weaver','baker','tanner','other']`, `LEVELS = ['cellar','ground','upper','attic']`, `BUILDING_SIZES = ['small','medium','large']`, `ROOM_SIZES = ['small','medium','large']`.
  - `ROOM_KINDS = ['common-room','kitchen','bedroom','cellar','storeroom','workshop','shop-floor','hall','study','library','chapel','nave','stable','privy','corridor','stairs','yard','guard-room']`; types `Building`, `Craft`, `Level`, `RoomKind`.
  - `interface Room extends Note { id; kind: RoomKind; name: string; x: number; y: number; size: RoomSize; known: boolean; secret: boolean; page: string | null }` (`x`, `y` in percent of its floor; `Note` from `city/plan.ts`).
  - `interface Floor { id: string; level: Level; secret: boolean; rooms: Room[] }`.
  - `interface InteriorPlan { seed: number; kind: Building; craft: Craft | null; size: BuildingSize; floors: Floor[] }`.
  - `MAX_INTERIOR = { floors: 4, rooms: 16, name: 60, reason: 300 }`; `freeInteriorId(prefix: 'f' | 'r', taken: { id: string }[]): string`.
- Produces, in `check.ts`:
  - `InteriorPlanSchema` (zod): floors sorted by `LEVELS` order, one floor per level, exactly one `ground` and it is not secret, 1–16 rooms per floor, room ids unique across floors, pages unique, `craft` null unless kind is `workshop`.
  - `cleanInteriorPlan(idea: unknown, pages: Set<string>): { plan: InteriorPlan; dropped: string[] }`: loose like `cleanCityPlan` (unknown page → null with a note, repeated page → null, extra rooms/floors dropped with a note, floors sorted, missing ground added with the kind's default rooms).
  - `defaultInterior(kind: Building, seed: number): InteriorPlan`: the kind's usual rooms (tavern: common room, kitchen, cellar floor with a cellar, upper floor with two bedrooms; workshop: workshop, storeroom, upper bedroom; house: hall, kitchen, bedroom; temple: nave, chapel, storeroom; shop: shop floor, storeroom, upper bedroom; manor: hall, kitchen, study, library, upper floor with three bedrooms), each `guess: true`.
  - `interiorForPlayers(plan: InteriorPlan, isPublic: (page: string) => boolean): InteriorPlan`: drops secret floors; a secret room stays as `{ ...room, kind: <its kind>, name: '', page: null, known: false }` with `secret: true` so the builder merges it (walls stay the DM's); pages hidden from players → null; names of rooms not known → `''`.
  - `interiorPicture(plan: InteriorPlan): InteriorPlan`: names `''` and notes blank (the drawing never depends on them).

- [ ] **Step 1: Failing tests:** schema accepts every default; refuses two grounds, a secret ground, 17 rooms, a repeated page; `cleanInteriorPlan` on an AI answer with an unknown page, a repeated page, five floors, no ground; `interiorForPlayers` drops a secret floor, blanks a hidden page and unknown names, keeps a secret room's point and size; review-focus 5 (ground can't be secret: refused by the schema).
- [ ] **Step 2–4:** FAIL, implement, PASS. Commit `feat: the interior plan`.

### Task 3: Building the floors

**Files:** Create `src/app/utils/interior/build.ts`; test `tests/interior-build.test.ts`.

**Interfaces:**
- Consumes: Task 2 types; `random`, `hash`, `dist`, `area`, `inside`, `clip`, `shrink` from `city/geometry.ts`; `Thing` from `city/village.ts`.
- Produces:
  - `interface BuiltRoom { id: string; kind: RoomKind; poly: Point[]; secret: boolean; merged: string | null }` (`merged`: for players, the room whose space it joined).
  - `interface BuiltFloor { id: string; level: Level; outline: Point[]; rooms: BuiltRoom[]; walls: Point[][]; doors: { at: Point; angle: number; secret: boolean }[]; windows: { at: Point; angle: number }[]; stairs: { poly: Point[]; kind: 'stairs' | 'trapdoor' } | null; things: Thing[]; cramped: string[] }`, in floor units (one unit = one picture pixel at 3000 × 2000).
  - `buildInterior(plan: InteriorPlan): BuiltFloor[]`; `floorOutline(plan: InteriorPlan): Point[]` (same for every floor; L-shaped for a large manor or tavern); `stairsSpot(plan: InteriorPlan): Point[]` (from outline and seed only).
- Rules (the spec's; the algorithm is the builder's): rooms tile the outline minus the stairs spot; each room's area follows its size (small 1, medium 2, large 4, then scaled); a room contains its point when the room can; every room is reachable from the entrance (ground) or the stairs (other floors) through doors; a secret room only through a secret door; windows on outer walls, none in cellars; furniture of each kind along the walls, none across a door; a secret floor next to a floor makes that floor's stairs a trapdoor in a room, not the stairs spot. Random numbers keyed by `(seed, floor id, room id)`; the outline and stairs by `(seed, kind, size)` only. A secret room in the players' plan (Task 2) is laid out as the DM's, then joined to the neighbour with the longest shared wall that is not secret (any neighbour if all are), its door removed, and the joined room furnished again.
- Suggested: split the outline recursively, ordering rooms by their points along the longer side and cutting at the area share, then shrink to walls.

- [ ] **Step 1: Failing tests:** for every default of every kind and three seeds: room areas sum to the outline minus stairs (±1%); every room ≥ 30 units wide; the door graph reaches every room; secret rooms only by secret doors; no window in a cellar; stairs polygon equal on all non-secret-adjacent floors; same plan → same output; moving a room on the upper floor leaves the ground floor's `BuiltFloor` deep-equal (review-focus 3); 16 rooms on a small house: no throw, `cramped` non-empty (review-focus 2); players' plan with a secret room whose neighbours are all secret, one holding the stairs' spot, one alone on its floor: no throw, no gap (room areas still tile), its `merged` set (review-focus 1); secret cellar: ground floor has a trapdoor for the DM, none for players, and the same walls (review-focus 5).
- [ ] **Step 2–4:** FAIL, implement, PASS. Commit `feat: interiors laid out floor by floor`.

### Task 4: Drawing

**Files:** Create `src/app/utils/interior/draw.ts`; test `tests/interior-draw.test.ts`.

**Interfaces:**
- Consumes: Task 3; `symbolDefs`, `placeSymbol` (Task 1); paper and ink from `city/draw.ts` (export what is needed, no change to city output).
- Produces: `INTERIOR_WIDTH = 3000`, `INTERIOR_HEIGHT = 2000`; `floorFrames(plan: InteriorPlan): { id: string; level: Level; x: number; y: number; w: number; h: number }[]` (percent of the picture, lowest floor on the left, spread over the width, same scale for all floors); `drawInterior(plan: InteriorPlan, { paper = true } = {}): string`; `interiorWarnings(plan: InteriorPlan): { id: string; problem: 'cramped' }[]`; `toPicture(plan, floorId, [x, y]): [number, number]` (a room point to percent of the picture, for pins and labels).
- Look: the paper of the city maps; floor tones per room kind (wood, stone, flagstones for cellars and kitchens); thick dark outer walls, thin inner walls; doors as gaps with a leaf; secret doors dotted (DM only); windows as breaks with glass; furniture from the library.

- [ ] **Step 1: Failing tests:** balanced tags and no `<text` for every default; same plan same string; a players' plan with a secret room contains no `secret-door` use and the same number of wall segments on the outline; `floorFrames` of a plan with a secret cellar for players has one frame fewer and frames don't overlap; city hashes unchanged.
- [ ] **Step 2–4:** FAIL, implement, PASS. Render the defaults of the six kinds (trial generator from `$S/spike/vtrial.ts.txt`, adapted) and look at them; send the pictures to the DM. Commit `feat: interiors drawn`.

### Task 5: Atlas, API and AI

**Files:** Modify `src/app/utils/atlas.ts`; create `src/app/utils/interior-ai.ts`, `src/app/api/atlas/interior/route.ts`, `src/app/api/atlas/interior/propose/route.ts`; modify `src/app/utils/studio-ai.ts` if the idea schema lives there; tests `tests/atlas-interior.test.ts`, `tests/interior-ai.test.ts`.

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces, in `atlas.ts` (mirroring the city functions): `StoredMap.interior: { pages: string[]; key: string | null } | null` (default `null`); `interiorKey(players: InteriorPlan): string`; `parseInterior(value: unknown): InteriorPlan`; `readInterior(id: string): InteriorPlan`; `playersInterior(plan)`; `saveInterior(input: InteriorInput): string` with `InteriorInput` like `CityInput`. Pins: one per room with a page, at `toPicture` of its point. Labels: floor names (`Cellar`, `Ground floor`, `Upper floor`, `Attic`) always, over each frame's top; room names for the DM, and for players only those known. Every place where `map.city` is handled (`drawnFrom`, outdated, versions, remove, replace) handles `map.interior` too. Replacing a picture: pins of pages on the plan move to their rooms, the others stay and are listed as `unplanned`, as for cities.
- Produces, in `interior-ai.ts`: `interface InteriorProposal { plan: InteriorPlan | null; dropped: string[]; notBuilding: string | null }`; `proposeInterior({ place, current, request }: { place: string; current: InteriorPlan | null; request: string }): Promise<InteriorProposal>`. Prompt: the six kinds and crafts; rooms from the page's "Notable Features" first, the kind's usual rooms added as guesses; no people; secrets from the page's DM-only section become secret rooms or floors, never names known to players; a place inside with its own page is a room with that page; if the page is not a building, `notBuilding` with one sentence and no plan. Ids of rooms the AI gives back unchanged are kept (as `sameIds` in `city-ai.ts`).
- API: `GET /api/atlas/interior?id=` (DM only), `POST /api/atlas/interior` (save; `players: true` returns the players' SVG), `POST /api/atlas/interior/propose`; same checks and errors as the city routes.

- [ ] **Step 1: Failing tests:** saving pins each room page once (review-focus 4) and lists pages; a hidden page: no pin and no label for players, map outdated until redrawn; floor labels for players; replacing a Watabou picture needs `replace`; the AI's plan arrives cleaned; a "not a building" answer gives `notBuilding` and no plan; ids kept when the AI returns the same rooms.
- [ ] **Step 2–4:** FAIL, implement, PASS. Three real proposals on a copy of the campaign (`$S/city/saline`): Il Pesce di Vetro (a tavern with its cellar and common room), Il Mezzo Staio, and La Via Bianca (not a building); a second message on the tavern ("add a stable behind"). Commit `feat: the AI proposes interiors`.

### Task 6: Editor

**Files:** Create `src/app/components/atlas/interior-edit.ts`, `useInterior.ts`, `InteriorPanel.tsx`, `InteriorMap.tsx`; modify `DrawPanel.tsx`, `src/app/atlas/page.tsx`, `globals.css`; test `tests/interior-edit.test.ts`.

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces, in `interior-edit.ts`: `moveRoom(plan, id, [x, y])`, `setRoom(plan, id, change: Partial<Pick<Room, 'kind' | 'name' | 'size' | 'known' | 'secret' | 'page'>>)`, `addRoom(plan, floorId, kind): InteriorPlan` (point 50, 50, size medium), `removeRoom(plan, id)` (refused when it is the floor's last room), `addFloor(plan, level)` (with one room of the level's usual kind), `removeFloor(plan, floorId)` (refused for ground), `setBuilding(plan, change: Partial<Pick<InteriorPlan, 'kind' | 'craft' | 'size' | 'seed'>>)`.
- Editor: the city editor's frame; a floor chooser (tabs) above the map, which shows the chosen floor; drag room handles; side list per floor: kind, name, size, known, secret, page (places inside this building); floor: level, secret, + room, remove; building: kind, craft, size, another seed; undo; tell the AI; "As players see it"; warnings ("too many rooms for this floor"). A "not a building" answer shows its sentence and **Start by hand**.
- `DrawPanel`: **Draw it here** for pages of type `location` that are not cities (cities keep theirs); Watabou folded as for cities.

- [ ] **Step 1: Failing tests:** each edit function, the two refusals (review-focus 5), `addFloor` keeps level order.
- [ ] **Step 2–4:** FAIL, implement, PASS; `pnpm test`, `pnpm lint`, `pnpm build`. Try in the browser on the copy: the Pesce di Vetro from the AI to saved, a room dragged, a room made secret and the players' view checked, floor added and removed, the pin opened from Vetralba's map and **Up** back. Commit `feat: interiors in the editor`.

### Task 7: Documents and version

- [ ] README (interiors after villages), CHANGELOG 0.21.0, AGENTS.md (`src/app/utils/interior/`, `<id>-interior.json` sent to the AI only from its editor), version 0.21.0 in `package.json` and badge. `pnpm test`, `pnpm lint`, `pnpm build` pass. Commit `docs: interior maps (v0.21.0)`.

Then the whole-branch review by a fresh reviewer, one round of fixes, push and merge when the DM says so.
