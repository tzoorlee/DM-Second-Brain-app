# Maps in the World Studio — design

Project 3 of 3 (after the generator, 0.23.0, and locked maps with a dated history, 0.24.0).
Target release: 0.25.0.

## Intent

Fabio uses maps to get a sense of places and narrate better, not as battle maps. While he
builds the world in the Studio he wants the map **next to the text**: generate a town, look at
it, write about it ("there is a river here, so the port goes there"), and the other way round:
write first, then ask the map to fit what he wrote. Both ways of working, by his choice (C).

When a step is approved its maps are decided, so they lock. Rethinking a map **before play**
is not story: it corrects the first version instead of adding one to the history.

## Goals

- In the steps **3. Geography and cosmology**, **7. Worldbuilding**, **8. Starting point** and
  in every **+ Prepare** item, the chat column has a second tab: the map of this step.
- **+ Map** in that tab: a name and the generator's choices; the map is generated at once and
  shown large, next to the draft.
- **Another** (new seed), **Make it match the draft** (the AI fits the map to what the draft
  says about that name), **Edit in the Atlas ↗** (the existing editors, with a way back).
- Several maps per step, picked from a menu (`Map: Ashford ▾`).
- **Approve** on the step locks every map of the step (version 1).
- Changing a locked Studio map while **no session has been played since it was approved**
  rewrites version 1 when the step is approved again; after a session, changes go through the
  dated history as for any map.
- After an ingest, when a page exists whose name matches a Studio map that has no page, the
  app **offers** to tie them ("This map is called Ashford: tie it to the page Ashford?"); the
  DM decides.

## Non-goals

- No maps in interludes or session plans: there maps change through the history (0.24.0).
- No editors inside the Studio (option C of the mockups): fine edits stay in the Atlas.
- No automatic tying of maps to pages, and no wiki page written by the app.
- No new drawing styles, no name generator.

## Anti-goals

- The ingest reading a map, or a map leaking into `raw/` (no marker in the draft text).
- Players seeing a world not yet revealed: Studio maps start hidden from players.
- A history cluttered with prep rethinks ("moved the port" on day zero).
- Breaking any map saved before this change: `atlas.json` without the new field must parse
  and behave exactly as before.

## Constraints

- AGENTS.md: maps are read only by the Atlas, never by the AI or an ingest, with listed
  exceptions. This adds one exception: **Make it match the draft** sends the AI the Studio
  step's draft together with the map's plan (land, city or interior). AGENTS.md is updated in
  the same change.
- `src/app/utils/atlas.ts` alone decides what players see and keeps every check on maps,
  including the new lock and correction rules.
- Generation stays pure and seeded (`src/app/utils/generate/`), pictures carry no text and no
  `Math.random`.
- A Studio step's `n` is the id of its saved draft: steps are not renumbered.
- UI in English; conversation with Fabio in Italian.
- `pnpm test`, `pnpm lint`, `pnpm build` before the PR; Make it match the draft tried with the
  real model over more than one message.

## Approaches

Where the app remembers that "the Ashford map belongs to step 7":

1. **In the Atlas (chosen).** Each map in `atlas.json` gets an optional field naming the Studio
   step it was made in. The Studio lists Atlas maps filtered by step; approval locks them;
   a new function in `atlas.ts` rewrites version 1 under the "no session since" rule. Every map
   rule stays in `atlas.ts`, and the map stays "of step 7" when opened from the Atlas.
2. In the Studio state (each step keeps a list of map ids). Rejected: rules split across two
   places, and a map deleted in the Atlas leaves a dangling id.
3. A marker in the draft (`<!-- map: … -->`). Rejected: drafts go to `raw/` and the ingest reads
   them; maps must never reach it.

Layout, from the mockups: **B**, the map in place of the chat, next to the draft. Rejected:
A (a Maps tab beside Draft: text and map not visible together), C (the full editors in the
Studio: much more work, too narrow on a laptop).

## The design

### What the DM sees

```
 Steps            | [Chat] [Map: Ashford ▾]            | Draft
 ○ 3. Geography   | ┌──────────────────────────────┐   | ## Cities
 ● 7. Worldbuild. | │      map of Ashford, large    │   | **Ashford**: river port,
 ○ 8. Start       | └──────────────────────────────┘   | two bridges, fish market
                  | [Another] [Make it match the draft] |  east of the walls…
                  | [Edit in the Atlas ↗]   unlocked    |
```

- The tab **Map** appears only in steps 3, 7, 8 and in Prepare items. Its menu lists the
  step's maps by name and ends with **+ Map**. With no map yet the tab shows **+ Map** alone.
- **+ Map** opens the generator's choices (the existing `GeneratePanel` choices: what, size,
  details) with a **Name** field. On Generate the map is created in the Atlas, hidden from
  players, with no page, tied to this step, and shown in the tab.
- On the mobile layout (tabs Steps · Chat · Draft) the Map is a choice inside the Chat tab,
  as on desktop.
- An approved step's maps show **locked**; **Another** and **Make it match the draft** are
  disabled while locked. See "Changing a map after approval".
- **Edit in the Atlas ↗** opens the map in the Atlas editor in a new browser tab; the Atlas
  shows a "← Back to step 7" link for a map tied to a step. On returning to the Studio tab the
  map is read again (focus or a Refresh button: the builder's call).

### Data

- `MapSchema` gets `studio: z.int().min(0).optional()`: the Studio step or item `n` the map
  was made in. Absent on every other map, so `atlas.json` is written as before.
- `VersionSchema` gets `before: z.string().nullable().optional()` on the first version of a
  Studio map, however it was locked (Studio approval or the Atlas's own Lock): the latest played
  session at the time (`latestSession()`, e.g. `session-03`, or null before the first). This is
  what "no session since" compares against.
- *Our call:* `place === null` today means "the whole world" (`MapForm.tsx`, and the city and
  interior editors offer every wiki place for such a map). A Studio map with `place === null`
  means **no page yet** instead, unless it also has `world: true` (optional field, set by a
  "This is the whole world" tick in + Map, offered for regions only). A no-page-yet map shows
  in the Atlas as "Ashford · no page yet", gets the tie hint, and its editors offer no wiki
  places for pins. A whole-world Studio map behaves as the world map does today and never gets
  the hint.
- *Our call:* `notThisOne: string[]` (optional) on a map: pages the DM refused to tie it to.
- No change to plan files.

### Approval and locking

When a step with maps is approved (`approveStep`, after the draft is written), for each map
with `studio === n`:

- **never locked:** lock it, version 1 with date `""` (or the world's start date if the
  builder finds one cheaply) and what `Approved in the World Studio`, `before` set as above.
- **locked:** nothing to do (this includes a map locked earlier with the Atlas's Lock).
- **unlocked and correctable** (see below): finish the correction: rewrite version 1 from the
  map as it is now (images, plan copy, pins), keep `before`, lock again. No new version.
- **unlocked and not correctable:** untouched; the Atlas history rules apply.

Approval failing the coherence check doesn't lock anything (the draft wasn't written).

### Changing a map after approval

A Studio map is **correctable** when it has exactly one version and that version's `before`
equals `latestSession()`. The rule is computed, not stored: no correction flag (*our call*).

- **Unlocking** a correctable map, from the Studio (**Change map**) or from the Atlas
  (**Unlock**), starts a correction. Another, Make it match the draft and the Atlas editors
  work again.
- While a correctable map is unlocked, the Atlas shows **Finish correction** (rewrites version
  1 from the map as it is, keeps its `before`, locks again) and **Cancel changes** (as today),
  instead of Save version. The Studio tab shows the same two buttons. Approving the step again
  also finishes it, but is never required: fixing a map must not force re-approving a draft
  (a Prepare item's file may already be ingested).
- If a session gets played while a correction is open, the map is no longer correctable:
  the Atlas offers Save version as for any map, and the change enters the history dated. *Our
  call:* acceptable, and rare.
- A non-correctable locked Studio map shows only **Edit in the Atlas ↗** in the Studio, with a
  line: "A session was played since: changes go into the map's history."

`atlas.ts` exports the correction functions (`finishCorrection` or similar) and enforces the
rule itself; routes never decide it.

### Make it match the draft

Same request and rules as Make it match the wiki (`MATCH_REQUEST`, `NO_PAGE_RULE`, invents no
names, adds no page-less places), with the step's current draft (the saved draft, or the text
on screen if unsaved: builder's call, saved draft preferred) in place of the page, and the map's
name telling the AI which place it is about. The DM-secret rules for drafts are the same as for
the Studio chat. One extra line in AGENTS.md lists this exception.

*Our call:* the answer is a **proposal**, as in the Atlas editors: the Studio shows it in the
large map area with the AI's notes (guesses, reasons, what the app dropped) and **Keep** /
**Discard**; nothing is saved before Keep. Only the fixed request in the Studio: free-text
wishes stay in the Atlas editors. "More than one message" when testing means: Make it match,
edit the draft, Make it match again on the same map.

### Tying a map to its page

- A Studio map with `place === null` whose name (case and accents folded) equals a wiki page's
  title or slug gets a hint on its Atlas card and in the Studio tab: "This map is called
  Ashford: tie it to the page Ashford?" with **Tie** and **Not this one**.
- **Tie** sets `place`; the map then behaves as any map of that page (card, pins, players'
  rules). **Not this one** silences the hint for that pair (stored on the map).
- The ingest is unchanged and never reads maps.

### Players

Studio maps are created with `shown: false`. Nothing in this project shows a map to players;
the DM uses the existing Show to players in the Atlas.

## Left to the builder

- Exact component split (a `StudioMap` panel reusing the generate choices and the map view).
- How the Studio refreshes a map edited in the Atlas tab.
- Whether the date of version 1 can come from the world bible's calendar cheaply; else empty.
- Tests: schema round-trip without the new fields; approval locks; correction rewrites v1 only
  while no session since; hint matching with accents.
