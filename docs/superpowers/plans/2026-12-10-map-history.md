# Locked maps with a dated history Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A DM can lock any Atlas map, change it only through Unlock → edit → Save version (with a world date and what happened), look at every past version and restore one, while players only ever see the current map.

**Architecture:** Everything that touches files stays in `src/app/utils/atlas.ts`, which alone decides what players see: optional `locked`, `versions` and `shownAtUnlock` fields on a stored map, a full copy of each version's pictures and plan under `<id>@<n>…` names, and one guard that every drawing change goes through. `POST /api/atlas` gets five actions and `GET /api/atlas/image` a DM-only `version=<n>`. The UI adds a `HistoryPanel` at the top of the edit panel, an old-version view in `MapView`, and turns off drawing controls while a map is locked.

**Tech Stack:** Next.js 16.2 App Router (read `node_modules/next/dist/docs/` before route code), React 19, TypeScript, zod 4, Vitest, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-10-map-history-design.md`

## Global Constraints

- The app UI stays in English.
- A map never locked parses and is written exactly as before: no new key appears in `atlas.json` for it.
- Version files live in `output/maps/`: `<id>@<n>.<ext>`, `<id>@<n>-players.<ext>`, `<id>@<n>-land.json` / `-city.json` / `-interior.json`. The current files stay where they are.
- Date in the world: free text, at most 60 characters. What happened: required, at most 300 characters. First lock prefills "Decided"; Restore prefills "Back to v<n>".
- Players (`atlasView('player')`, the image route in player mode, every players' route) see only the current map. History, the version list and old pictures are DM only.
- No AI, no ingest reads maps or versions (AGENTS.md rule stays). No `Math.random` in drawing code (unchanged here).
- Free while locked: party flag, Show to players, name, page, delete (which removes the versions too), pins on picture/Watabou maps, pins of pages not in the plan on drawn maps.
- Never copy TownGeneratorOS or Watabou code. Don't run prettier. Before the PR: `pnpm test`, `pnpm lint`, `pnpm build`.

## Review Focus

- **A map saved before this project** (no new keys) must stay byte-identical in `atlas.json` after any change to another map or to itself that is not a lock — pinned in Task 1.
- **A picture whose type changes between versions** (png in v1, jpg now): Cancel and Restore must leave the right current name and no orphan file — pinned in Task 3.
- **A version with no players' picture restored over a map that has one** (or the reverse): the players' file goes, `shown` turns off — pinned in Task 4.
- **A hand-edited `atlas.json`** with a version picture name like `../x.png` or another map's id: refused when read, as today for current pictures — pinned in Task 1.
- **A stale second tab**: Save version / Cancel on a map already locked, Lock on a map already locked, Restore while unlocked: a 409 with a clear message, nothing written — pinned in Task 3 and Task 4.

---

### Task 1: Versions in the stored map, Lock, and delete

**Files:**
- Modify: `src/app/utils/atlas.ts` (schemas near lines 35–78, `MapView`, `atlasView`, `deleteMap`, new functions)
- Test: `tests/atlas-history.test.ts` (new; copy the setup of `tests/atlas.test.ts` and `tests/atlas-city.test.ts`: `isolateEnv`, `makeCampaign`, `writePage`, PNG/JPG buffers, `status()`)

**Interfaces:**
- Produces:
  - `export interface VersionNote { date: string; what: string }`
  - `export interface VersionView { n: number; date: string; what: string; saved: string }`
  - `export function lockMap(id: string, note: VersionNote): void`
  - `MapView` gains DM-only `locked?: boolean` (only `true` when locked; absent otherwise) and `history?: VersionView[]` (oldest first; absent when the map has no versions).
  - Internal, used by later tasks: `type StoredVersion`; `cleanNote(note: VersionNote): VersionNote`; `snapshot(map: StoredMap, n: number, note: VersionNote): StoredVersion` (copies the current pictures and plan file to the `@n` names and returns the record); `versionFiles(id: string, v: StoredVersion): string[]` (every `@n` file name of a version).

- [ ] **Step 1: Write the failing tests**

```ts
it('writes a never-locked map exactly as before', () => {
  const a = createMap('World', null, PNG);
  const b = createMap('Carda', 'carda', PNG);
  setPin(a, 'carda', 10, 20);
  const before = fs.readFileSync(file(), 'utf-8');
  updateMap(b, { name: 'Carda' });
  expect(fs.readFileSync(file(), 'utf-8')).toBe(before);
  expect(before).not.toMatch(/locked|versions|shownAtUnlock/);
});

it('locks a map as version 1, with a copy of its pictures', () => {
  const id = createMap('World', null, PNG);
  setImage(id, 'players', JPG);
  setPin(id, 'carda', 10, 20);
  lockMap(id, { date: ' 1492-Kythorn-02 ', what: 'Decided' });
  expect(files()).toEqual(['atlas.json', `${id}-players.jpg`, `${id}.png`, `${id}@1-players.jpg`, `${id}@1.png`].sort());
  expect(only('dm')).toMatchObject({ locked: true, history: [{ n: 1, date: '1492-Kythorn-02', what: 'Decided' }] });
  expect(only('dm').history![0].saved).toMatch(/^\d{4}-\d\d-\d\dT/);
  expect(JSON.stringify(atlasView('player'))).not.toMatch(/locked|history|Kythorn/);
});

it('copies the plan of a drawn map into the version', () => {
  const id = saveCity(cityInput(PLAN));          // helper as in atlas-city.test.ts
  lockMap(id, { date: 'd', what: 'Decided' });
  expect(fs.readFileSync(path.join(dir(), `${id}@1-city.json`), 'utf-8')).toBe(fs.readFileSync(path.join(dir(), `${id}-city.json`), 'utf-8'));
});

it('checks the note', () => {
  const id = createMap('World', null, PNG);
  expect(status(() => lockMap(id, { date: 'x'.repeat(61), what: 'Decided' }))).toBe(400);
  expect(status(() => lockMap(id, { date: 'd', what: '  ' }))).toBe(400);
  expect(status(() => lockMap(id, { date: 'd', what: 'x'.repeat(301) }))).toBe(400);
  expect(status(() => lockMap(id, { date: '', what: 'Decided' }))).toBeUndefined();
  expect(status(() => lockMap(id, { date: '', what: 'Decided' }))).toBe(409);   // already locked
});

it('deletes a map with every version file', () => {
  const id = createMap('World', null, PNG);
  lockMap(id, { date: 'd', what: 'Decided' });
  deleteMap(id);
  expect(files()).toEqual(['atlas.json']);
});

it('refuses a version picture name that leads elsewhere', () => {
  const id = createMap('World', null, PNG);
  lockMap(id, { date: 'd', what: 'Decided' });
  const atlas = JSON.parse(fs.readFileSync(file(), 'utf-8'));
  atlas.maps[0].versions[0].image = '../x.png';
  fs.writeFileSync(file(), JSON.stringify(atlas));
  expect(status(() => atlasView('dm'))).toBe(500);
  atlas.maps[0].versions[0].image = `other@1.png`;
  fs.writeFileSync(file(), JSON.stringify(atlas));
  expect(status(() => atlasView('dm'))).toBe(500);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm vitest run tests/atlas-history.test.ts`
Expected: FAIL, `lockMap` is not exported (the first test may already pass: it pins today's behavior).

- [ ] **Step 3: Implement in `src/app/utils/atlas.ts`**

- `versionImage = z.string().regex(/^[a-z0-9]+@[1-9][0-9]*(-players)?\.(png|jpg|webp)$/)`.
- `VersionSchema = z.object({ n: z.int().min(1), date: z.string().max(60), what: z.string().min(1).max(300), saved: z.string(), image: versionImage, playersImage: versionImage.nullable(), plan: z.enum(['land', 'city', 'interior']).nullable(), drawing, region, city, interior, pins })` with `drawing/region/city/interior/pins` the same schemas `MapSchema` uses (pull them into shared consts).
- `MapSchema` gains `locked: z.literal(true).optional()`, `versions: z.array(VersionSchema).min(1).optional()`, `shownAtUnlock: z.boolean().optional()`. Extend the `.refine`: every version's `image` starts with `` `${id}@${n}.` `` and `playersImage` with `` `${id}@${n}-players.` ``; `n` strictly increasing.
- `cleanNote`: trims both; date over 60 → `CampaignError('Keep the date to 60 characters.', 400)`; empty what → `'Say what happened.'` 400; what over 300 → `'Keep what happened to 300 characters.'` 400.
- `lockMap`: locked → `CampaignError('That map is already locked.', 409)`; has versions (unlocked after an Unlock) → `'Save a version, or cancel, to lock this map again.'` 409. Else `versions = [snapshot(map, 1, note)]`, `locked = true`, save.
- `snapshot` copies with `fs.copyFileSync` into `resolveInCampaign`: `<id>.<ext>` → `<id>@<n>.<ext>`, players likewise, and the plan file (`landFile`/`planFile`/`interiorFile`) → `<id>@<n>-land|city|interior.json` when the map is drawn (`plan` from which of `region/city/interior` is set). `saved = new Date().toISOString()`.
- `deleteMap` also removes `versionFiles(id, v)` for each version.
- `atlasView` DM branch: `...(map.locked ? { locked: true } : {})`, `...(map.versions ? { history: map.versions.map(({ n, date, what, saved }) => ({ n, date, what, saved })) } : {})`.

- [ ] **Step 4: Run them to see them pass**

Run: `pnpm vitest run tests/atlas-history.test.ts tests/atlas.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

`bash $S/cm.sh "feat: lock a map as its first version"`

---

### Task 2: The lock guard on every drawing change, Redraw it, and fixed pins

**Files:**
- Modify: `src/app/utils/atlas.ts` (`setImage`, `removePlayersImage`, `saveRegion`, `saveCity`, `saveInterior`, `setPin`, `removePin`, `atlasView`)
- Test: `tests/atlas-history.test.ts`

**Interfaces:**
- Consumes: `lockMap`, `snapshot`, `StoredVersion` (Task 1).
- Produces:
  - `MapView` gains DM-only `fixed?: string[]`: the pages whose pin is part of the locked drawing; present only while locked on a drawn map.
  - Internal: `assertUnlocked(map: StoredMap): void` throws `CampaignError('That map is locked: unlock it to change its drawing.', 409)`; `plannedPages(map: StoredMap): Set<string>` (region: land places with a page; city: `planPins(readPlan)`; interior: `interiorPins(readInteriorPlan)`; empty for a picture; empty if the plan can't be read).
  - Every `saveRegion/saveCity/saveInterior` carries `locked`, `versions` and `shownAtUnlock` of the old map into the new record (only the keys the old map has).

- [ ] **Step 1: Write the failing tests**

```ts
it('refuses every change to a locked drawing', () => {
  const id = createMap('World', null, PNG);
  setImage(id, 'players', JPG);
  lockMap(id, { date: 'd', what: 'Decided' });
  const before = [fs.readFileSync(file(), 'utf-8'), files()];
  expect(status(() => setImage(id, 'dm', PNG2))).toBe(409);
  expect(status(() => setImage(id, 'players', PNG2))).toBe(409);
  expect(status(() => removePlayersImage(id))).toBe(409);
  expect([fs.readFileSync(file(), 'utf-8'), files()]).toEqual(before);
});

it('refuses a changed plan on a locked city, and redraws the same one with no new version', () => {
  const id = saveCity(cityInput(PLAN));
  lockMap(id, { date: 'd', what: 'Decided' });
  const moved = { ...PLAN, places: PLAN.places.map((p, i) => (i ? p : { ...p, x: 20 })) };
  expect(status(() => saveCity(cityInput(moved, id)))).toBe(409);
  saveCity({ ...cityInput(readCity(id), id), image: PNG2 });          // Redraw it
  expect(only('dm')).toMatchObject({ locked: true, history: [{ n: 1 }] });
  expect(fs.readFileSync(path.join(dir(), `${id}@1.png`))).toEqual(PNG2);
});
// The same two for saveRegion (with a land) and saveInterior (with a plan).

it('keeps the history when a drawn map is saved while unlocked', () => {
  // after Task 3 exists this uses unlockMap; here: write versions with lock, then hand-clear `locked`
  // in atlas.json, saveCity again, and expect versions still there and no `locked` key.
});

it('locks the pins the plan puts on a drawn map, and only those', () => {
  page('elsewhere');
  const id = saveCity(cityInput(PLAN));
  setPin(id, 'elsewhere', 5, 5);
  lockMap(id, { date: 'd', what: 'Decided' });
  expect(only('dm').fixed).toEqual(['palazzo', 'lair']);
  expect(status(() => setPin(id, 'palazzo', 1, 1))).toBe(409);
  expect(status(() => removePin(id, 'lair'))).toBe(409);
  setPin(id, 'elsewhere', 6, 6);
  setPin(id, 'carda', 7, 7);
  removePin(id, 'carda');
});

it('keeps pins free on a locked picture map, and keeps them in the newest version', () => {
  const id = createMap('World', null, PNG);
  lockMap(id, { date: 'd', what: 'Decided' });
  setPin(id, 'carda', 10, 20);
  expect(only('dm').fixed).toBeUndefined();
  expect(JSON.parse(fs.readFileSync(file(), 'utf-8')).maps[0].versions[0].pins).toEqual([{ page: 'carda', x: 10, y: 20 }]);
});

it('keeps free while locked: party, Show to players, name, page', () => {
  const id = createMap('World', null, PNG);
  lockMap(id, { date: 'd', what: 'Decided' });
  updateMap(id, { name: 'Mondo', place: 'carda', shown: true });
  setParty({ map: id, x: 1, y: 1 });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm vitest run tests/atlas-history.test.ts`
Expected: FAIL, the changes go through on a locked map and `fixed` is undefined.

- [ ] **Step 3: Implement in `src/app/utils/atlas.ts`**

- `setImage` and `removePlayersImage` call `assertUnlocked(map)` right after `open`.
- `saveRegion/saveCity/saveInterior`: when `old?.locked`, the call goes through only if `JSON.stringify(parseX(input))` equals `JSON.stringify(parseX(readX(id)))` (the same plan, with pins where they are now); otherwise `assertUnlocked` throws. When it goes through, after writing the current files: copy the new pictures over the newest version's `@n` pictures (new `@n` names if the type changed, the old `@n` file removed) and set that version's `region/city/interior` to the new `{ pages, key }`. No new version.
- `setPin/removePin`: on a locked map, a page in `plannedPages(map)` → `CampaignError('That pin is part of the locked drawing: unlock the map to move it.', 409)`. Any other pin change on a locked map is applied to the current pins and to the newest version's pins (so Cancel later puts back what the DM saw before Unlock).
- `atlasView` DM branch: `...(map.locked && drawnFrom(map) ? { fixed: map.pins.map(p => p.page).filter(p => plannedPages(map).has(p)) } : {})`.

- [ ] **Step 4: Run them to see them pass**

Run: `pnpm vitest run tests/atlas-history.test.ts tests/atlas*.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

`bash $S/cm.sh "feat: refuse changes to a locked map's drawing"`

---

### Task 3: Unlock, Save version, Cancel, and the routes

**Files:**
- Modify: `src/app/utils/atlas.ts`, `src/app/api/atlas/route.ts`
- Test: `tests/atlas-history.test.ts`, `tests/api-atlas.test.ts`

**Interfaces:**
- Consumes: `lockMap`, `snapshot`, `cleanNote`, `versionFiles`, `assertUnlocked` (Tasks 1–2).
- Produces:
  - `export function unlockMap(id: string): void`
  - `export function saveVersion(id: string, note: VersionNote): void`
  - `export function cancelUnlock(id: string): void`
  - Internal: `bringBack(map: StoredMap, v: StoredVersion): void` — copies the version's `@n` files to the current names (`<id>.<ext>`, `<id>-players.<ext>`, plan file), removes current files that the version does not have (another picture type, a players' picture it lacked, a plan file of another kind), and sets `image, playersImage, drawing, region, city, interior, pins` from the version.
  - `AtlasAction` gains `{ action: 'lock', id, date, what }`, `{ action: 'unlock', id }`, `{ action: 'save-version', id, date, what }`, `{ action: 'cancel', id }` (and `restore` in Task 4). Each answers `atlasView('dm')` as the other actions do.

- [ ] **Step 1: Write the failing tests**

```ts
it('unlocks, saves several edits as one version, and locks again', () => {
  const id = createMap('World', null, PNG);
  lockMap(id, { date: '1492-Kythorn-02', what: 'Decided' });
  unlockMap(id);
  expect(only('dm').locked).toBeUndefined();
  setImage(id, 'dm', JPG);
  setImage(id, 'players', PNG2);
  saveVersion(id, { date: '1492-Kythorn-14', what: 'Fire in the cellar' });
  expect(only('dm')).toMatchObject({ locked: true, history: [{ n: 1 }, { n: 2, date: '1492-Kythorn-14', what: 'Fire in the cellar' }] });
  expect(fs.readFileSync(path.join(dir(), `${id}@2.jpg`))).toEqual(JPG);
  expect(fs.readFileSync(path.join(dir(), `${id}@1.png`))).toEqual(PNG);
  expect(JSON.parse(fs.readFileSync(file(), 'utf-8')).maps[0].shownAtUnlock).toBeUndefined();
});

it('cancels to the last version exactly, across a change of picture type and plan', () => {
  const id = saveCity(cityInput(PLAN));
  setPin(id, 'carda', 3, 3);
  updateMap(id, { shown: true });
  lockMap(id, { date: 'd', what: 'Decided' });
  const before = { atlas: fs.readFileSync(file(), 'utf-8'), files: files(), bytes: files().map(f => fs.readFileSync(path.join(dir(), f))) };
  unlockMap(id);
  setImage(id, 'dm', JPG);                 // the plan and the players' picture go
  setPin(id, 'carda', 9, 9);
  cancelUnlock(id);
  expect(fs.readFileSync(file(), 'utf-8')).toBe(before.atlas);
  expect(files()).toEqual(before.files);
  expect(files().map(f => fs.readFileSync(path.join(dir(), f)))).toEqual(before.bytes);
});

it('puts back Show to players as it was at Unlock', () => {
  const id = createMap('World', null, PNG);
  lockMap(id, { date: 'd', what: 'Decided' });
  unlockMap(id);
  updateMap(id, { shown: true });
  cancelUnlock(id);
  expect(only('dm').shown).toBe(false);
});

it('answers a stale tab with 409 and writes nothing', () => {
  const id = createMap('World', null, PNG);
  expect(status(() => unlockMap(id))).toBe(409);
  expect(status(() => saveVersion(id, { date: 'd', what: 'x' }))).toBe(409);   // never locked: lock it first
  lockMap(id, { date: 'd', what: 'Decided' });
  const before = [fs.readFileSync(file(), 'utf-8'), files()];
  expect(status(() => saveVersion(id, { date: 'd', what: 'x' }))).toBe(409);
  expect(status(() => cancelUnlock(id))).toBe(409);
  expect(status(() => lockMap(id, { date: 'd', what: 'x' }))).toBe(409);
  expect([fs.readFileSync(file(), 'utf-8'), files()]).toEqual(before);
});
```

In `tests/api-atlas.test.ts`: posting `lock`, `unlock`, `save-version`, `cancel` with JSON answers 200 with the DM view (`locked` as expected), and `save-version` with `what: ''` answers 400.

Also complete Task 2's "keeps the history when a drawn map is saved while unlocked" test with `unlockMap` instead of editing the file.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm vitest run tests/atlas-history.test.ts tests/api-atlas.test.ts`
Expected: FAIL, the new functions and actions don't exist.

- [ ] **Step 3: Implement**

- `unlockMap`: not locked → `CampaignError('That map is not locked.', 409)`. Removes `locked`, sets `shownAtUnlock = map.shown`.
- `saveVersion`: locked → `'That map is locked: unlock it first.'` 409; no versions → `'Lock the map first.'` 409. Appends `snapshot(map, last.n + 1, cleanNote(note))` (note checked before any file is written), sets `locked = true`, deletes `shownAtUnlock`.
- `cancelUnlock`: same refusals as `saveVersion`. `bringBack(map, last)`, `shown = shownAtUnlock ?? shown`, `locked = true`, deletes `shownAtUnlock`. Write the pictures and plan before saving `atlas.json`; remove unneeded current files after, as `setImage` does.
- Delete keys with `delete map.x`, never set them to `undefined`, so the JSON matches byte for byte.
- `route.ts`: add the four actions to `Action` (`date: z.string()`, `what: z.string()`) and dispatch them.

- [ ] **Step 4: Run them to see them pass**

Run: `pnpm vitest run tests/atlas-history.test.ts tests/api-atlas.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

`bash $S/cm.sh "feat: unlock a map, save a new version or cancel"`

---

### Task 4: Restore a version, and old pictures for the DM only

**Files:**
- Modify: `src/app/utils/atlas.ts`, `src/app/api/atlas/route.ts`, `src/app/api/atlas/image/route.ts`
- Test: `tests/atlas-history.test.ts`, `tests/api-atlas.test.ts`

**Interfaces:**
- Consumes: `bringBack`, `snapshot`, `cleanNote` (Tasks 1–3).
- Produces:
  - `export function restoreVersion(id: string, n: number, note: VersionNote): void`
  - `export function readVersionImage(id: string, n: number, mode: SearchMode): { bytes: Buffer<ArrayBuffer>; ext: ImageExt } | null` — the version's DM picture; `null` in player mode, for a missing map or version.
  - `AtlasAction` gains `{ action: 'restore', id, n: number, date, what }`.
  - `GET /api/atlas/image?id=…&mode=dm&version=<n>` answers that version's DM picture; with any other mode, 404 like a missing map. (`v` is already the cache key of the current picture, so the version goes in `version`.)

- [ ] **Step 1: Write the failing tests**

```ts
const versions = (id: string) => { /* lock v1 with PNG + JPG players; unlock; setImage dm PNG2; removePlayersImage; saveVersion v2 */ };

it('restores an old version as a new one, with its pictures and pins', () => {
  const id = createMap('World', null, PNG);
  setImage(id, 'players', JPG);
  setPin(id, 'carda', 10, 20);
  lockMap(id, { date: 'd1', what: 'Decided' });
  unlockMap(id);
  setImage(id, 'dm', PNG2);
  removePlayersImage(id);
  setPin(id, 'carda', 50, 50);
  saveVersion(id, { date: 'd2', what: 'Changed' });
  restoreVersion(id, 1, { date: 'd3', what: 'Back to v1' });
  expect(only('dm')).toMatchObject({ locked: true, hasPlayersImage: true, history: [{ n: 1 }, { n: 2 }, { n: 3, what: 'Back to v1' }] });
  expect(only('dm').pins.map(p => [p.page, p.x, p.y])).toEqual([['carda', 10, 20]]);
  expect(readImage(id, 'dm', 'dm')!.bytes).toEqual(PNG);
  expect(fs.readFileSync(path.join(dir(), `${id}@3-players.jpg`))).toEqual(JPG);
});

it('keeps Show to players only when the players see the same picture', () => {
  // v1 players picture JPG, v2 the same JPG with another DM picture: restoring v1 keeps shown.
  // v2 without players' picture (players saw the DM one): restoring v1 turns shown off.
});

it('restores a version without a players picture over one with it', () => {
  // v1 without players' picture, v2 with one: restore v1 → no `<id>-players.*` file, hasPlayersImage false, shown false.
});

it('restores only a locked map, and only a version that exists', () => {
  // unlocked → 409 'Lock the map again before restoring a version.'; n = 9 → 404 'That version no longer exists: reload the page.'
});

it('gives old pictures to the DM only', () => {
  const id = createMap('World', null, PNG);
  lockMap(id, { date: 'd', what: 'Decided' });
  unlockMap(id); setImage(id, 'dm', JPG); saveVersion(id, { date: 'd', what: 'x' });
  updateMap(id, { shown: true });
  expect(readVersionImage(id, 1, 'dm')).toEqual({ bytes: PNG, ext: 'png' });
  expect(readVersionImage(id, 1, 'player')).toBeNull();
  expect(readVersionImage(id, 7, 'dm')).toBeNull();
});
```

In `tests/api-atlas.test.ts`: `GET /api/atlas/image?id&mode=dm&version=1` answers 200 with the old bytes; `mode=player&version=1` and no mode answer 404; `POST restore` answers 200 with three versions.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm vitest run tests/atlas-history.test.ts tests/api-atlas.test.ts`
Expected: FAIL, `restoreVersion` and `readVersionImage` don't exist.

- [ ] **Step 3: Implement**

- `restoreVersion`: not locked → `CampaignError('Lock the map again before restoring a version.', 409)`; no version `n` → `CampaignError('That version no longer exists: reload the page.', 404)`. Read the bytes players see now (`playersImage ?? image`), `bringBack(map, version n)`, compare with what they see after: different → `shown = false`. Then append `snapshot(map, last.n + 1, cleanNote(note))`; `locked` stays.
- `readVersionImage`: `mode !== 'dm'` → `null` before reading anything.
- Image route GET: when `version` is given, `readVersionImage(id, Number(version), mode)`; a `version` that is not a positive integer → 404.
- `route.ts`: add `restore` with `n: z.int().min(1)`.

- [ ] **Step 4: Run them to see them pass**

Run: `pnpm vitest run tests/atlas-history.test.ts tests/api-atlas.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

`bash $S/cm.sh "feat: restore an old version of a map"`

---

### Task 5: The history in the Atlas UI

**Files:**
- Create: `src/app/components/atlas/HistoryPanel.tsx`
- Modify: `src/app/components/atlas/EditPanel.tsx`, `src/app/components/atlas/MapView.tsx`, `src/app/components/atlas/api.ts`, `src/app/components/atlas/DrawPanel.tsx`, `src/app/atlas/page.tsx`, `src/app/globals.css` (only if a class is needed)
- Test: `tests/atlas-history.test.ts` stays the gate; this task is checked in the browser in Task 6.

**Interfaces:**
- Consumes: `MapView.locked`, `MapView.history`, `MapView.fixed` (Tasks 1–2); actions `lock | unlock | save-version | cancel | restore` (Tasks 3–4); `version=<n>` on the image route (Task 4).
- Produces:
  - `HistoryPanel({ map, busy, viewing, onView, onChange }: { map: MapView; busy: boolean; viewing: number | null; onView: (n: number | null) => void; onChange: (action: AtlasAction) => void })`
  - `imageUrl(map: MapView, mode: SecretsMode, version?: number)` in `api.ts`.
  - `MapView` component gains `version: number | null`.

- [ ] **Step 1: `HistoryPanel`, at the top of `EditPanel`**

- Never locked: **Lock** opens a small form: "Date in the world" (`maxLength={60}`, empty), "What happened" (`maxLength={300}`, "Decided"), buttons "Lock" / "Cancel"; sends `lock`.
- Locked: "🔒 Locked" and **Unlock** (sends `unlock`).
- Unlocked with history: **Save version…** opens the same form (date prefilled with the last version's date, what empty; sends `save-version`) and **Cancel changes** (sends `cancel`; hint "Back to the last version, as if you never unlocked").
- **History (n)**, newest first: `● now` for the last, `○ v<n>` for the others, each "date  what". Clicking an older one calls `onView(n)`; clicking "now" calls `onView(null)`.

- [ ] **Step 2: Locked state in `EditPanel`, `DrawPanel` and the page**

- `EditPanel` while `map.locked`: hides Edit the land/city/building, both picture inputs and Remove the players' version; keeps the Redraw it boxes, pins, party flag, Show to players, name/page, Delete. Remove pin is hidden for a pin in `map.fixed`. The delete confirmation adds "and its history" when `map.history`.
- `page.tsx`: `withLand/withCity/withInterior('edit')`, `drawHere`, `drawInside`, `generateHere` and `savePicture` on a locked map show the panel error "That map is locked: unlock it in Edit to change its drawing." and open nothing. The map selector shows " 🔒" after a locked map's name.
- `DrawPanel` with a locked `map` shows that same sentence in place of its drawing buttons.

- [ ] **Step 3: An old version in `MapView`**

- `page.tsx` keeps `viewing: number | null`, reset to `null` when the map changes, when editing ends and after any `onChange`.
- With `version` set, `MapView` uses `imageUrl(map, 'dm', version)`, hides pins, labels and the party flag, and ignores clicks and drags. A bar over the map: "Version of {date} — " + **Back to now**, and **Restore this one** when `map.locked`, which opens the note form (date prefilled with that version's date, what "Back to v{n}") and sends `restore`.
- A pin in `map.fixed` is not draggable.

- [ ] **Step 4: Check types and lint**

Run: `pnpm lint && pnpm exec tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

`bash $S/cm.sh "feat: lock, unlock and the history in the Atlas"`

---

### Task 6: Docs, version, and a check in the browser

**Files:**
- Modify: `README.md`, `CHANGELOG.md` (0.24.0), `AGENTS.md`, `package.json` (0.24.0 and the README badge)

- [ ] **Step 1: Docs**

- README, Atlas section: Lock, Unlock → Save version with date and what happened, Cancel, History and Restore; players see only the current map.
- CHANGELOG `0.24.0`: the same, in the existing style.
- AGENTS.md, maps paragraph: "A map's versions (`<id>@<n>…` in `output/maps/`) are DM only: players get the current map only, through `atlas.ts`; a locked map's drawing changes only through a new version."

- [ ] **Step 2: Full checks**

Run: `pnpm test > $S/test.log 2>&1; tail -5 $S/test.log; pnpm lint; pnpm build > $S/build.log 2>&1; tail -5 $S/build.log`
Expected: all tests pass, no lint errors, build succeeds.

- [ ] **Step 3: Browser check on the trial copy (never Fabio's campaigns, never port 3000 or 3100)**

`VAULT_PATH=$S/city/saline nohup npx next start -p 3217 > $S/trial.log 2>&1 &`, then in Chrome on `http://localhost:3217/atlas` in DM mode:
- Lock a drawn city map (v1 "Decided"); Edit the city and picture inputs are gone; a planned pin can't be dragged; Redraw it, if shown, still works.
- Unlock, edit the city, Save version (v2); open v1 from History: old picture, no pins, bar; Back to now.
- Unlock, change the picture, Cancel changes: the map is as v2.
- Restore v1: History (3), "Back to v1".
- Player mode: only the current map, no history.
Stop with `kill $(lsof -ti tcp:3217)`.

- [ ] **Step 4: Commit**

`bash $S/cm.sh "docs: locked maps with a dated history (v0.24.0)"`
