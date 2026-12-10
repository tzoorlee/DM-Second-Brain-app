# Maps in the World Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate, look at and fit maps next to the draft in Studio steps 3, 7, 8 and Prepare items; lock them on approval; correct version 1 until a session is played; offer to tie them to their page after the ingest.

**Architecture:** Every rule stays in `src/app/utils/atlas.ts`: maps gain an optional `studio` step number (plus `world`, `notThisOne`), first versions gain `before`, and "correctable" is computed. The Studio gets a Map tab in its chat column that reuses the generator, the browser-side pictures (`region-picture.ts`) and the propose routes, which learn a second source: a Studio step's draft.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, zod 4, Vitest (node env, fake model via `setStudioModel`).

**Spec:** `docs/superpowers/specs/2026-12-10-studio-maps-design.md`

## Global Constraints

- Release 0.25.0 (`package.json`, `CHANGELOG.md`).
- Map steps: `3`, `7`, `8` and every item of kind `prepare`; never interludes, session plans, or other steps.
- `atlas.json` without the new fields parses and is written byte-for-byte as before (fields absent, never `undefined`/`null` written).
- A Studio map is created with `shown: false` and `place: null`.
- Version 1 made by Studio approval: `date: ""`, `what: "Approved in the World Studio"`.
- Correctable ⇔ `map.studio !== undefined` and exactly one version and that version has `before` and `before === latestSession()`.
- UI copy in English, exactly: `Map`, `+ Map`, `Another`, `Make it match the draft`, `Edit in the Atlas ↗`, `Change map`, `Finish correction`, `Cancel changes`, `Keep`, `Discard`, `This is the whole world`, `no page yet`, `Tie`, `Not this one`, `This map is called {name}: tie it to the page {title}?`, `A session was played since: changes go into the map's history.`, `← Back to step {n}`.
- Pictures: no text, no `Math.random`; seeds from `newSeed()`.
- The ingest never reads maps; nothing writes wiki pages.
- Before the PR: `pnpm test`, `pnpm lint`, `pnpm build`; Make it match the draft tried with the real model over more than one message.

## Review Focus

- A Studio map deleted in the Atlas while its step is open in the Studio: the Map tab drops it, approval doesn't fail. → test in Task 2.
- A Studio step approved with a map whose plan file is missing or unreadable: approval still writes the draft and locks the other maps. → test in Task 2.
- Name matching for the tie hint with accents and case ("Città Alta" vs page `città-alta` / title "città alta"), and NFD file names. → test in Task 3.
- A correction left open when a session file appears: Finish correction refused, Save version allowed and creates v2. → test in Task 2.
- Make it match the draft on a step whose draft doesn't mention the map's name: the AI still answers, but no name absent from the draft survives. → test in Task 4.

---

### Task 1: Studio fields on maps

**Files:**
- Modify: `src/app/utils/atlas.ts` (MapSchema, VersionSchema, MapView, `RegionInput`/`CityInput`/`InteriorInput`, `saveRegion`/`saveCity`/`saveInterior`, `atlasView`)
- Modify: `src/app/api/atlas/region/route.ts`, `city/route.ts`, `interior/route.ts` (accept `studio`, `world`)
- Modify: `src/app/components/atlas/region-picture.ts`, `src/app/components/atlas/api.ts`
- Test: `tests/atlas-studio.test.ts` (new; copy the setup of `tests/atlas-history.test.ts`)

**Interfaces:**
- Produces: `MapSchema` optional fields `studio: z.int().min(0)`, `world: z.literal(true)`, `notThisOne: z.array(slug)`; `VersionSchema` optional `before: z.string().nullable()`.
- Produces: `RegionInput`, `CityInput`, `InteriorInput` gain `studio?: number; world?: boolean` — used only when `id === null` (a new map); ignored for an existing map, which keeps its own.
- Produces: `MapView` DM-only optional fields `studio?: number; world?: true; correctable?: true; tie?: { page: string; title: string }` (`correctable` and `tie` are filled in Tasks 2 and 3).
- Produces: client `saveRegion/saveCity/saveInterior(map: { id; name; place; studio?: number; world?: boolean }, …)`.

- [ ] **Step 1: Write the failing tests** in `tests/atlas-studio.test.ts`:
  - `it('keeps atlas.json as it was for maps without studio fields')`: save a city with no studio → `stored()` has no `studio`, `world`, `notThisOne` keys; `atlasView('dm').maps[0]` has no `studio` key.
  - `it('records the step on a new map')`: `saveCity({ ...cityInput(PLAN), place: null, studio: 7 })` → `stored().studio === 7`, `stored().shown === false`, `only('dm').studio === 7`, `only('player')` has no `studio`.
  - `it('records world only when asked')`: `saveRegion({ ...regionInput(LAND), studio: 3, world: true })` → `stored().world === true`; same without `world` → key absent.
  - `it('ignores studio on an existing map')`: create without studio, save again with `id` and `studio: 7` → no `studio` key.
- [ ] **Step 2: Run** `pnpm vitest run tests/atlas-studio.test.ts` — Expected: FAIL (unknown keys stripped / `studio` undefined).
- [ ] **Step 3: Implement** the schema fields, inputs and view fields above; the three save routes pass `studio`/`world` through (zod: `studio: z.int().min(0).optional(), world: z.boolean().optional()`); the client save helpers and `atlasApi.saveRegion/saveCity/saveInterior` send them. Write `world: true` only when true.
- [ ] **Step 4: Run** `pnpm vitest run tests/atlas-studio.test.ts tests/atlas-history.test.ts tests/atlas.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: maps remember the Studio step they were made in`

### Task 2: Lock on approval, and corrections before play

**Files:**
- Modify: `src/app/utils/atlas.ts` (`lockMap`, `saveVersion`, new `isCorrectable`, `finishCorrection`, `lockStudioMaps`, `atlasView`)
- Modify: `src/app/utils/studio-steps.ts` (new `stepHasMaps`)
- Modify: `src/app/utils/studio-ai.ts` (`approveStep`, after `writeStepContent`)
- Modify: `src/app/api/atlas/route.ts` (action `finish-correction`)
- Test: `tests/atlas-studio.test.ts`, `tests/studio-ai.test.ts`

**Interfaces:**
- Consumes: Task 1 fields; `latestSession(): string | null` from `src/app/utils/studio-items.ts`.
- Produces: `stepHasMaps(n: number): boolean` (true for 3, 7, 8 and items of kind `prepare`).
- Produces: `lockStudioMaps(n: number): void` — for each map with `studio === n`: never locked → `lockMap` with the Studio note; locked → nothing; unlocked and correctable → `finishCorrection`; unlocked and not correctable → nothing. A map that throws is skipped (the others still lock).
- Produces: `finishCorrection(id: string): void` — requires unlocked and correctable (else 409 `This map can't be corrected any more: save a version instead.`); rewrites version 1 from the map as it is now (snapshot n=1, same `date`, `what`, `before`; new `saved`), removes v1 copies no longer used, deletes `shownAtUnlock`, locks.
- Produces: `lockMap` sets `before: latestSession()` on version 1 when `map.studio !== undefined`.
- Produces: `saveVersion` on a correctable map → 409 `Finish the correction instead: no session was played since this map was approved.`
- Produces: `MapView.correctable` (DM only) and route action `{ action: 'finish-correction', id }`.

- [ ] **Step 1: Write the failing tests** (`tests/atlas-studio.test.ts`; sessions are files `raw/sessions/session-NN.md`):
  - `it('locks a Studio map with the Studio note')`: Studio city, `lockStudioMaps(7)` → `stored().locked`, `versions[0]` has `{ n: 1, date: '', what: 'Approved in the World Studio', before: null }`.
  - `it('leaves maps of other steps and non-Studio maps alone')`.
  - `it('rewrites version 1 when corrected before play')`: lock, `unlockMap`, `saveCity` with a changed plan, `finishCorrection` → one version, its plan copy equals the new plan, `locked`.
  - `it('also finishes a correction on approval')`: same, but `lockStudioMaps(7)` instead of `finishCorrection`.
  - `it('refuses Save version while correctable, and allows it after a session')`: `status(() => saveVersion(id, note)) === 409`; write `raw/sessions/session-01.md`; `only('dm').correctable` undefined; `finishCorrection` → 409; `saveVersion` → 2 versions.
  - `it('sets before when the Atlas locks a Studio map')`: with `session-02.md` present, `lockMap(id, note)` → `versions[0].before === 'session-02'`; a non-Studio map gets no `before` key.
  - `it('skips a map whose plan is missing and locks the rest')`: two Studio maps, delete one's `-city.json`, `lockStudioMaps(7)` doesn't throw and locks the other.
  - In `tests/studio-ai.test.ts`: `it('approving step 7 locks its maps')` and `it('approving step 4 locks nothing')`; and `it('a map deleted in the Atlas does not stop approval')`.
- [ ] **Step 2: Run** `pnpm vitest run tests/atlas-studio.test.ts tests/studio-ai.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above; `approveStep` calls `if (stepHasMaps(n)) lockStudioMaps(n)` right after `writeStepContent`. `restoreVersion`/`cancelUnlock` stay as they are.
- [ ] **Step 4: Run** the same command plus `tests/atlas-history.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: Studio maps lock on approval and are corrected before play`

### Task 3: No page yet, and tying a map to its page

**Files:**
- Modify: `src/app/utils/atlas.ts` (`atlasView` `tie`, new `refuseTie`)
- Modify: `src/app/api/atlas/route.ts` (action `not-this-one`)
- Test: `tests/atlas-studio.test.ts`

**Interfaces:**
- Produces: `MapView.tie` (DM only) for a map with `studio !== undefined`, `place === null`, no `world`, when exactly one wiki place page (via `placesIn`) has `fold(title) === fold(map.name)` or `fold(slug) === fold(slugified name)`, and that slug is not in `notThisOne`. `fold = s => s.normalize('NFC').toLocaleLowerCase()` with accents kept but case and Unicode form folded; spaces and hyphens equal. More than one match → no hint.
- Produces: `refuseTie(id: string, page: string): void` → adds the slug to `notThisOne`; route action `{ action: 'not-this-one', id, page }`. Tie itself uses the existing `update` action with `place`.

- [ ] **Step 1: Write the failing tests**: `it('offers to tie a Studio map to the page with its name')` (map "Città Alta", page file `città-alta.md` written NFD, title "Città Alta" → `tie.page === 'città-alta'`); `it('offers nothing for whole-world, non-Studio or already tied maps')`; `it('offers nothing after Not this one')`; `it('offers nothing to players')`; `it('offers nothing when two pages match')`.
- [ ] **Step 2: Run** `pnpm vitest run tests/atlas-studio.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat: offer to tie a Studio map to its page`

### Task 4: Make it match the draft

**Files:**
- Modify: `src/app/utils/region-ai.ts`, `city-ai.ts`, `interior-ai.ts` (a draft source)
- Modify: `src/app/utils/match-wiki.ts` (`MATCH_DRAFT_REQUEST`, `draftFor`)
- Modify: `src/app/api/atlas/region/propose/route.ts`, `city/propose/route.ts`, `interior/propose/route.ts`
- Modify: `src/app/components/atlas/api.ts`
- Modify: `AGENTS.md` (the exception)
- Test: `tests/match-draft.test.ts` (new; copy the setup of `tests/match-wiki.test.ts`)

**Interfaces:**
- Produces: each `proposeX` accepts, in place of `place`, `draft: { step: number; name: string }` (exactly one of the two). With a draft: the prompt carries `<world-bible>` and `<draft name="…">` (the step's text) instead of the page blocks; the task is `MATCH_DRAFT_REQUEST` on the current plan (`current` required, 400 without); allowed page slugs are only those already on the plan; names kept only if they appear in the draft or world bible (same `ownName` check as match); no new page-less places (`NO_PAGE_RULE`).
- Produces: `MATCH_DRAFT_REQUEST = 'Fit this map to what the draft says about the place named in it. Move or remove only what the text contradicts; keep everything else exactly as it is. Name nothing the text does not name.'`
- Produces: `draftFor(step: number): string` in `match-wiki.ts` — `loadStep(step).draft ?? readStepContent(step)`; 400 `This step has no maps.` unless `stepHasMaps(step)`.
- Produces: propose routes' body: `place` optional, new optional `draft: { step: int, name: string(1..100) }`; exactly one present (else 400). Client `atlasApi.proposeRegion/City/Interior` take `place: string | null, …, draft?: { step; name }`.
- Produces: AGENTS.md, after the building editor sentence: `Make it match the draft, in the World Studio's Map tab, sends the AI the step's draft with the map's plan.`

- [ ] **Step 1: Write the failing tests** with the fake model capturing prompts: `it('sends the draft and the plan, not the wiki')` (prompt contains the draft text and `<map>`, no `<page `); `it('drops names the draft does not have')`; `it('needs a map to fit')` → 400; `it('refuses a step without maps')` (step 4) → 400; `it('refuses place and draft together')` → 400; `it('answers 503 without AI')`.
- [ ] **Step 2: Run** `pnpm vitest run tests/match-draft.test.ts tests/match-wiki.test.ts` — Expected: FAIL on the new file.
- [ ] **Step 3: Implement** the source switch in the three `proposeX` and routes, and the AGENTS.md line.
- [ ] **Step 4: Run** the same command plus `tests/city-ai.test.ts tests/region-ai.test.ts tests/interior-ai.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: make a Studio map match the step's draft`

### Task 5: The Map tab in the Studio

**Files:**
- Create: `src/app/components/studio/StudioMap.tsx`
- Create: `src/app/components/studio/studio-map.ts` (pure helpers)
- Modify: `src/app/studio/page.tsx` (Chat / Map toggle in the chat column), `src/app/components/studio/api.ts` (overview carries `hasMaps` per step/item, or use `stepHasMaps` on the client), `src/app/globals.css`
- Test: `tests/studio-map.test.ts` (pure helpers)

**Interfaces:**
- Consumes: Tasks 1–4; `generate`, `choiceOf` (`utils/generate/choice.ts`), `GeneratePanel`, `newSeed`, `drawRegion/drawCity/drawInterior`, `saveRegion/saveCity/saveInterior` (client), `atlasApi.read('dm')`, `readRegion/readCity/readInterior` endpoints, the propose endpoints with `draft`.
- Produces: `stepMaps(view: AtlasView, n: number): MapView[]` (by `studio === n`, ordered by name) and `mapState(map: MapView): 'open' | 'locked-correctable' | 'correcting' | 'locked' | 'history'` in `studio-map.ts`.
- Behaviour:
  - Column header buttons `Chat` and `Map: {name} ▾` (a select of the step's maps plus `+ Map`); only when `stepHasMaps(n)` and the step isn't read-only.
  - `+ Map`: Name (required, ≤100), `GeneratePanel` (all whats), `This is the whole world` checkbox when what is region. Generate → `generate(choice, newSeed())`, save with `{ id: null, name, place: null, studio: n, world }`, select it.
  - The saved map shows as the DM image (`/api/atlas/image?id=…&version=dm&mode=dm`, cache-busted by `v`).
  - `Another` → new seed with `choiceOf(current plan)`; `Make it match the draft` → propose with `draft: { step: n, name }`. Both show a **proposal**: the SVG drawn in the browser, the AI notes, `Keep` (saves through the client save helper with the map's id) and `Discard`. Nothing is saved before Keep.
  - States: `open` (never locked, or correcting): Another / Make it match / Edit in the Atlas; `correcting` also shows `Finish correction` and `Cancel changes` (existing `cancel` action). `locked-correctable`: `Change map` (existing `unlock`) and Edit in the Atlas. `locked`/`history`: Edit in the Atlas and the line `A session was played since: changes go into the map's history.`
  - `tie` present → the hint with `Tie` (update place) and `Not this one`.
  - `Edit in the Atlas ↗` opens `/atlas?map={id}&step={n}` in a new tab; the tab reloads the atlas view on window `focus`.
- [ ] **Step 1: Write the failing tests** for `stepMaps` and `mapState` (each of the five states from `MapView` fields: `locked`, `correctable`, `history` length, `studio`).
- [ ] **Step 2: Run** `pnpm vitest run tests/studio-map.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the helpers, then `StudioMap.tsx` and the page toggle; on the mobile tabs the toggle sits inside the Chat tab.
- [ ] **Step 4: Run** `pnpm vitest run tests/studio-map.test.ts && pnpm lint` — Expected: PASS, no lint errors. Then `pnpm dev -p 3100` on a copy of a campaign: create, Another, Keep, Discard, approve the step (map locks), Change map, Finish correction.
- [ ] **Step 5: Commit** `feat: the Map tab in the World Studio`

### Task 6: The Atlas side

**Files:**
- Modify: `src/app/atlas/page.tsx` (open `?map=`, back link for `?step=`, editor place lists, tie hint), `src/app/components/atlas/HistoryPanel.tsx` (Finish correction), `src/app/components/atlas/PlaceCard.tsx` or the map header (`no page yet` label)
- Test: `tests/generate-ui.test.ts` or a new `tests/atlas-studio-ui.test.ts` for any pure helper added

**Interfaces:**
- Consumes: `MapView.studio/world/correctable/tie`; route actions `finish-correction`, `not-this-one`.
- Behaviour:
  - `/atlas?map={id}` opens that map; with `&step={n}` the header shows `← Back to step {n}` linking to `/studio?step={n}`.
  - A map with `studio` and `place === null` and no `world` is labelled `{name} · no page yet`; its city, region and building editors get an empty list of wiki places (`places={[]}`, `lands={[]}` where today `place === null` gives every place).
  - HistoryPanel: when `correctable` and unlocked, `Finish correction` replaces `Save version` (no date/what fields); `Cancel changes` stays.
  - The tie hint, as in the Studio.
- [ ] **Step 1: Write a failing test** for the one pure decision added (e.g. `editorPlaces(map: MapView, entities) → EntitySummary[]` returning `[]` for a no-page-yet map and the current lists otherwise).
- [ ] **Step 2: Run** it — Expected: FAIL.
- [ ] **Step 3: Implement** the behaviour above.
- [ ] **Step 4: Run** `pnpm vitest run && pnpm lint` — Expected: PASS. Check in the browser: Edit in the Atlas from the Studio, back link, Finish correction, tie hint after writing a page by hand.
- [ ] **Step 5: Commit** `feat: Studio maps in the Atlas`

### Task 7: Release

**Files:**
- Modify: `package.json` (0.25.0), `CHANGELOG.md`, `README.md` (Studio and Atlas sections)
- Modify: the roadmap memory after merge (not in the repo)

- [ ] **Step 1:** CHANGELOG entry 0.25.0 "Maps in the World Studio" with the user-facing points of the spec's Goals; README: one paragraph in the Studio section, one line in the Atlas section.
- [ ] **Step 2:** Real model: on a copy of a campaign, step 7 with a town described in the draft: Make it match the draft, change the draft, Make it match again, Keep — names only from the draft.
- [ ] **Step 3: Run** `pnpm test && pnpm lint && pnpm build` — Expected: all pass (the 1 s region timing test may fail under load, as on main).
- [ ] **Step 4: Commit** `docs: maps in the World Studio (v0.25.0)`
