# Procedural Map Generator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate regions, villages, towns, cities, castles and buildings from a few choices and a seed, with no AI, different at each seed, in the editors that exist; the AI stays as an optional "Make it match the wiki".

**Architecture:** Pure generators in `src/app/utils/generate/` write the existing plan formats (`Geography`, `CityPlan`, `InteriorPlan`); the builders already draw plans deterministically. Region and city plans learn **anonymous places** (`page: null` with an `id`), so a generated map needs no wiki page. A Generate panel in the Atlas and on place cards opens the result in the existing editors.

**Tech Stack:** Next.js 16.2.9 (read `node_modules/next/dist/docs/` before Next code), React 19, TypeScript, zod, Vitest (node), pnpm.

**Spec:** `docs/superpowers/specs/2026-12-10-generator-design.md`

## Global Constraints

- No `Math.random` and no text in `src/app/utils/generate/`, `city/`, `region/`, `interior/`: randomness from `random(...key)` / `hash(...)` in `src/app/utils/city/geometry.ts`, keyed by the seed.
- Never copy or translate TownGeneratorOS or Watabou code (GPL-3; app is MIT).
- Plans saved before must parse, draw and key exactly as before: the pinned hashes in `tests/symbols.test.ts` and the key tests stay green unchanged.
- `src/app/utils/atlas.ts` alone decides what players see; an anonymous place is always visible to players and never has a pin.
- No invented names: generated districts, gates and anonymous places have `name: ''` / no name.
- UI text in English. Commit trailers via `bash $S/cm.sh "<msg>"`.
- Before the PR: `pnpm test`, `pnpm lint`, `pnpm build`; the AI layer tried with the real model over more than one message.

## Review Focus

1. A saved land or city plan from before (no `id` on places, every place with a page): identical key, picture and players' view — pinned in Task 1.
2. An anonymous place later given a page that is hidden: players lose it and the roads ending on it, as for any hidden page — pinned in Task 1.
3. Generate on a card whose place already has a map with its own picture: the editor opens with `replaces: true`, never overwriting silently — pinned in Task 6.
4. Every choice combination at seeds 1 and `MAX_SEED`: no throw, plan parses, draws with no `NaN` — pinned in Tasks 2–5.
5. **Make it match the wiki** without credentials or on a map with no page: the button is absent or answers the existing "no AI" message; the generated map is untouched — pinned in Task 7.

---

### Task 1: Anonymous places

**Files:**
- Modify: `src/app/utils/region/geography.ts`, `region/check.ts`, `region/draw.ts`, `src/app/utils/city/plan.ts`, `city/check.ts`, `city/build.ts`, `city/draw.ts`, `src/app/utils/atlas.ts`, `src/app/components/atlas/region-edit.ts`, `city-edit.ts`, `RegionPanel.tsx`, `RegionMap.tsx`, `CityPanel.tsx`, `CityMap.tsx`, `useRegion.ts`
- Test: `tests/region-check.test.ts` (or the existing region schema test file), `tests/city-plan.test.ts`, `tests/city-edit.test.ts`, `tests/atlas-city.test.ts` / `tests/atlas-region.test.ts` (existing atlas tests)

**Interfaces:**
- Produces:
  - Region `Place`: `page: string | null`; `id?: string` present **only** when `page === null` (`p1`, `p2`…). `Line.from` / `Line.to`: a page or such an id. `linePoints` finds ends by `page ?? id`.
  - City `CityPlace`: `page: string | null`; `id?: string` only when `page === null` (`a1`, `a2`…).
  - `export const placeKey = (p: { page: string | null; id?: string }) => p.page ?? p.id!` in `region/geography.ts`; city code imports it.
  - `freeId(prefix: 'a' | 'l' | 'p', …)` (region), `freeCityId(prefix: 's' | 'd' | 'g' | 'l' | 'a', …)` (city).
  - `givePage(g: Geography, id: string, page: string): Geography` in `region-edit.ts`: sets the page, drops the id, rewrites lines' `from`/`to` from the id to the page.
  - `giveCityPage(plan: CityPlan, id: string, page: string): CityPlan` in `city-edit.ts`.
  - `addAnonymousPlace(g, mark)` / `addAnonymousCityPlace(plan, landmark)` for the editors' "+ Without a page".

- [ ] **Step 1: Failing tests**
  - `GeographySchema` accepts `{ page: null, id: 'p1', … }`, rejects a page-less place without id and an id on a place with a page; a line from `p1` to a page passes; a line to a missing id fails.
  - `CityPlanSchema` the same for `{ page: null, id: 'a1' }`.
  - Old plans: `GeographySchema.parse(old)` and `CityPlanSchema.parse(old)` equal the input; `regionKey`/`cityKey` of their players' view equal values computed before the change (record them in the test from `main`'s code at task start).
  - Players: `forPlayers` / `cityForPlayers` keep anonymous places with `guess: false, reason: ''`; the atlas pins of a city or region map never include one.
  - `givePage(g, 'p1', 'borgo')` gives the place the page, no `id`, and the road `from: 'p1'` now `from: 'borgo'`; with `borgo` hidden, `forPlayers` drops the place and the road.
  - The city builder draws an anonymous landmark the same whether or not its id changes (landmark keyed by position and kind, not by page).
- [ ] **Step 2:** `pnpm vitest run <those files>`: FAIL on the new tests only.
- [ ] **Step 3:** Implement. Let `npx tsc --noEmit` list every use of `.page` that now may be null; each one either uses `placeKey` (editor keys, selection, drag, ends of lines) or skips anonymous places (pins, "missing" page lists, AI page lists). Editors show an anonymous place as "An inn (no page)" with a **Give it a page** select of the wiki places not on the map.
- [ ] **Step 4:** `pnpm test`: PASS, pinned hashes unchanged.
- [ ] **Step 5:** Commit `feat: places without a page on region and city maps`.

### Task 2: Seeded generators: buildings

**Files:**
- Create: `src/app/utils/generate/choice.ts`, `src/app/utils/generate/building.ts`
- Test: `tests/generate-building.test.ts`, `tests/generate-pure.test.ts`

**Interfaces:**
- Produces in `choice.ts`:
  ```ts
  export type Choice =
    | { what: 'region'; ground: Ground | 'any'; coast: 'any' | 'yes' | 'no' }
    | { what: 'city'; size: Exclude<Size, 'castle'>; water: WaterKind | 'any'; walls: 'any' | 'yes' | 'no' }
    | { what: 'castle'; moat: 'any' | 'yes' | 'no' }
    | { what: 'building'; kind: Building; craft: Craft | null; size: BuildingSize };
  export type Generated = { map: 'region'; geography: Geography } | { map: 'city'; plan: CityPlan } | { map: 'building'; plan: InteriorPlan };
  export function generate(choice: Choice, seed: number): Generated;   // dispatches
  export function choiceOf(m: Generated): Choice;                       // for Generate again: read from the plan, 'any' never returned
  ```
- `generateBuilding(choice: Extract<Choice, { what: 'building' }>, seed: number): InteriorPlan` in `building.ts`.

- [ ] **Step 1: Failing tests**
  - Same choice and seed → `toEqual`; for each kind, across seeds 1..50 at least 5 distinct room-kind lists (`floors.map(f => f.rooms.map(r => r.kind))` serialised).
  - Each plan parses with `InteriorPlanSchema`; `buildInterior` gives no `cramped` room at every size for seeds 1..20; `drawInterior` has no `NaN|undefined|<text`.
  - Rules: a workshop's ground floor has a `workshop` room and `craft` = the choice's craft; a tavern has `common-room` and `kitchen`; a keep has a `cellar` level; a tower has one room a floor; no `stairs` rooms; every room `known: false, secret: false, guess: false, page: null`, names from `roomName`.
  - Seeds 1 and `MAX_SEED` for every kind and size: no throw.
  - `generate-pure.test.ts`: no file in `src/app/utils/generate/` contains `Math.random`.
- [ ] **Step 2:** Run: FAIL.
- [ ] **Step 3:** Rule tables per kind: `always` rooms, `often` rooms each with a probability, an optional extra level (cellar/attic) with a probability, room sizes by building size; positions in zones per kind (street to the south), jittered by the seed. Reuse `roomName`, `freeInteriorId`.
- [ ] **Step 4:** PASS. Render 6 samples to `$S/spike/` and look at them; tune.
- [ ] **Step 5:** Commit `feat: generated buildings`.

### Task 3: Seeded generators: villages, towns and cities

**Files:** Create `src/app/utils/generate/city.ts`. Test `tests/generate-city.test.ts`.

**Interfaces:** `generateCity(choice: Extract<Choice, { what: 'city' }>, seed: number): CityPlan` (`moat` absent).

- [ ] **Step 1: Failing tests**
  - Determinism; across seeds 1..50 of `medium`, at least 10 distinct `districts.map(d => d.kind)` lists.
  - Parses with `CityPlanSchema`; `drawCity` clean; `cityWarnings` has no `water` or `outside` for generated places.
  - Rules: `water: 'coast'` → a `harbour` or `warehouses` district (village: `docks` land); walls → 1..`MAX_CITY.gates` gates; a village has no walls and 0..3 districts; `large` walled may have a `castle` district; districts at least 10 of x apart; every name `''`, `known: false`; anonymous landmarks (temple, inn, warehouse…) with ids `a1…`, none in water.
  - Every size × water × walls at seeds 1 and `MAX_SEED`: no throw.
- [ ] **Step 2–4:** FAIL, implement (counts by size from the existing prompt's ranges in `city-ai.ts`: 4–9 districts for a city, 2–4 town, 0–3 village; gates 15–30 from the middle; surroundings outside the houses), PASS; render samples and look.
- [ ] **Step 5:** Commit `feat: generated villages, towns and cities`.

### Task 4: Seeded generators: castles

**Files:** Create `src/app/utils/generate/castle.ts`. Test `tests/generate-castle.test.ts`.

**Interfaces:** `generateCastle(choice: Extract<Choice, { what: 'castle' }>, seed: number): CityPlan` (size `castle`, `moat: true` only when there is one).

- [ ] **Step 1: Failing tests:** determinism; one anonymous `keep` always, 2..5 of `hall | chapel | stable | barracks | tower | warehouse`, all inside the wall (`buildCity(...).castle.wall`) and no `outside` warning; one gate, a second (postern) in some seeds; `moat: 'no'` → no `moat` key, `'yes'` → `moat: true`; seeds 1 and `MAX_SEED` clean.
- [ ] **Step 2–4:** FAIL, implement within the wall's courtyard (places 42–58 of x, 38–62 of y, as the castle prompt says), PASS; render samples.
- [ ] **Step 5:** Commit `feat: generated castles`.

### Task 5: Seeded generators: regions

**Files:** Create `src/app/utils/generate/region.ts`. Test `tests/generate-region.test.ts`.

**Interfaces:** `generateRegion(choice: Extract<Choice, { what: 'region' }>, seed: number): Geography`.

- [ ] **Step 1: Failing tests:** determinism and variety (areas' kinds and counts differ across seeds); parses with `GeographySchema`; `drawRegion` clean; coast `'yes'` → a `sea` area touching one edge; every river line ends in a sea or lake area or off the map; roads join anonymous settlements by their ids; settlements not inside sea or lake areas; `ground: 'cold'` may have `snow`, `'dry'` may have `desert`, `'temperate'` neither; points within −20..120; seeds 1 and `MAX_SEED` clean.
- [ ] **Step 2–4:** FAIL, implement (blobs of hills/mountains/woods/marsh/lakes from seeded centres; rivers from high ground downhill to water; 3–8 settlements with marks city/village/inn/castle/ruin; roads as a tree between them), PASS; render samples.
- [ ] **Step 5:** Commit `feat: generated regions`.

### Task 6: Generate in the Atlas

**Files:**
- Create: `src/app/components/atlas/GeneratePanel.tsx`
- Modify: `src/app/atlas/page.tsx`, `DrawPanel.tsx`, `useCity.ts`, `useInterior.ts`, `CityPanel.tsx`, `InteriorPanel.tsx`, `RegionPanel.tsx`, `region-picture.ts`
- Test: `tests/generate-ui.test.ts` (pure helpers only)

**Interfaces:**
- Consumes: `generate`, `choiceOf`, `Choice` (Task 2).
- Produces: `OpenCity.place` and `OpenInterior.place` become `string | null` (asking the AI disabled when null); `choiceFromPage(type: string | undefined, as: Drawn): Choice` in `GeneratePanel.tsx`'s helper file `src/app/components/atlas/generate-choice.ts` (city page → `{ what: 'city', size: 'medium', water: 'any', walls: 'any' }`; `as === 'castle'` → castle; else building tavern medium).

- [ ] **Step 1: Failing tests** for `choiceFromPage` and for "Generate again keeps the choices": `choiceOf(generate(c, 7))` equals `c` with `'any'` resolved.
- [ ] **Step 2–4:** FAIL, implement, PASS:
  - **+ Map**: a third start, **Generate**, beside *From a picture* and *From the wiki*: the panel (What, Size, Details, **Generate**, **Another**, **Start empty**), the map name, and optionally its place; opens the matching editor with `id: null`.
  - **Draw its map** on a card: **Start by hand** → **Generate**, opening the panel with `choiceFromPage`; a place whose map has its own picture opens the editor with `replaces: true` (Review Focus 3: test that the panel passes `replaces` through).
  - Editors: **Generate again** (choices from `choiceOf`), confirming when the plan differs from the saved one; **Other details** unchanged.
  - The **Start by hand** after "not a building" stays.
- [ ] **Step 5:** Browser on a copy (`$S/city/saline`): a city, a castle, a tavern and a region generated, **Another** three times each, saved; a card's Generate; players' view of a generated city. `pnpm test`, `pnpm lint`, `pnpm build`. Commit `feat: generate maps in the Atlas`.

### Task 7: Make it match the wiki

**Files:** Modify `src/app/utils/city-ai.ts`, `region-ai.ts`, `interior-ai.ts`, `city/check.ts`, `region/check.ts`, the editors' AI sections, `api.ts`. Test `tests/city-ai.test.ts`, `tests/region-ai.test.ts`, `tests/interior-ai.test.ts`.

**Interfaces:** each `propose*` takes `match?: boolean`; with `match`, the request is the fixed text below and the city prompt's "Invent the others" rule is replaced by "Use only names the text gives; leave the others empty."

Fixed request: `Fit this map to the page and the places inside it. Give an unnamed place the page it matches. Add the places that are not on it. Move or remove only what the text contradicts; keep everything else exactly as it is.`

- [ ] **Step 1: Failing tests:** the prompt shows anonymous places as `{"page":null,"id":"a1",…}`; an answer giving `a1` a page binds it (id gone, region lines rewritten); an answer naming a district with a name not in any page text is blanked with `match`; anonymous places the AI returns unchanged stay; with no AI available the route answers the existing `NO_AI` 503 and nothing changes (Review Focus 5).
- [ ] **Step 2–4:** FAIL, implement (loose schemas accept `page: null` with `id`), PASS. Button **Make it match the wiki** in each editor's *Ask the AI*, only when `place !== null`.
- [ ] **Step 5:** Real model on the copy: generate a city for Carda, then **Make it match the wiki**, then a second message; the same for a tavern. Commit `feat: make a generated map match the wiki`.

### Task 8: Documents and version

- [ ] README (Atlas: Generate, places without a page, Make it match the wiki), CHANGELOG 0.23.0, AGENTS.md (`src/app/utils/generate/` under the same rules as the drawing folders), `package.json` 0.23.0 and the README badge. `pnpm test`, `pnpm lint`, `pnpm build`. Commit `docs: generated maps (v0.23.0)`.
