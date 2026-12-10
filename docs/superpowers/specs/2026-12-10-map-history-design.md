# Locked maps with a dated history — design

Project 2 of 3 (after the generator, before maps in the World Studio).

## Why

Once a place is decided, its map is part of the story: it should not change by accident, and when
the story changes it ("on 1492-Kythorn-20 the smith died, the workshop became a bakery") the DM
wants the new map and also how it was before, with when and why. The Atlas shows the latest
version and, to the DM, the whole history.

## Goals

- A **Lock** on any map: a locked map's drawing can't change.
- A change to a locked map is made by the DM only: **Unlock → edit → Save**, and the save asks for
  a world date and what happened. That makes a new version and locks the map again.
- Every version kept as it was: picture, players' picture, and the plan when the map is drawn by
  the app. The DM can look at any version, and restore one as a new version.
- Players see only the current version.

## Non-goals

- No change proposed by the AI or by the session ingest: the DM makes every version (the rule
  that no ingest reads maps stays).
- No reading of the world's calendar: the date is text as the campaign writes it; versions are in
  the order they were saved.
- No history for players, no comparison of two versions side by side, no deleting one version.

## Anti-goals

- An old version that shows players something hidden today, or a current picture that shows
  something an old version had: each version keeps its own pictures, and players get only the
  current one, through `atlas.ts` as now.
- A map saved before this project that changes in any way before the DM locks it.

## Approaches

- **A. A full copy per version (chosen by Fabio).** On each versioned save the version before is
  kept whole: plan, DM picture, players' picture. Works for every map (picture, Watabou, drawn).
  Costs disk: a few hundred KB a version.
- B. Copy only the plans, redraw pictures when asked: smaller, but nothing for maps from a
  picture or Watabou, and an old version would change look when the drawing code changes.
- C. Only a log of dates and reasons: cheapest, loses how the place was.

## Decided

**Lock.** In DM view, Edit, on the open map: **Lock**. The first lock asks the world date and
what happened (prefilled "Decided"), and makes version 1 from the map as it is. A locked map:

- shows a lock beside its name;
- refuses, in the UI and in `atlas.ts`, every change to its drawing: replacing the picture or the
  players' picture, removing the players' picture, saving a land, city or building plan, opening
  an editor to edit (Generate again, Ask the AI, Make it match the wiki come with the editor);
- keeps free: the party flag, Show to players, its name and its page, deleting the map
  (deleting removes its versions too, with the existing confirmation);
- pins: free on a map from a picture or Watabou. On a map drawn from a land or a plan, a planned
  place's pin is where the plan puts that place (`readRegion`/`readCity`/`readInterior` read it),
  so it is part of the drawing and locked; a pin of another page stays free. *(Builder check,
  my call: Fabio approved "pins free" before this came up.)*

**Redraw it** (the existing button when a page became public and the players' picture is out of
date) stays on a locked map: the editor's save goes through when the plan comes back exactly as
stored, which redraws the pictures and makes no version. It updates the current files and the
newest version's copies. *(My call: the drawing is the same for the same plan.)*

**Players while unlocked** see the current files, as today: an editor save that changes what
players would see already hides the map until the DM shows it again. *(My call.)*

**Unlock → edit → Save.** **Unlock** opens the map for change, nothing else. While unlocked, the
map behaves as today (any editor, picture replace). **Save version** (beside Lock while
unlocked) asks:

- **Date in the world**: free text, at most 60 characters, prefilled with the last version's date;
- **What happened**: required, at most 300 characters.

It makes a new version from the map as it is now and locks it. **Cancel** (lock again without
saving) puts the last version back: picture, players' picture, plan and pins as they were, and
**Show to players** as it was at Unlock, and locks. *(My call: Cancel is "as if I never
unlocked".)*
An editor's own Save while unlocked saves the current map as today: the version is made by Save
version, so several editor saves can go into one version.

**History.** Under the map's details in DM view: **History (n)**, newest first:

```
Il Mezzo Staio  🔒                       [Unlock]
History (3)
  ● now  1492-Kythorn-20  The smith died: the workshop is a bakery
  ○ v2   1492-Kythorn-14  Fire in the cellar
  ○ v1   1492-Kythorn-02  Decided
```

Clicking an older one shows its DM picture in the viewer, pins as they are now hidden, with a bar
"Version of 1492-Kythorn-14 — Back to now". On it, **Restore this one** (only when the map is
locked) makes a new version equal to that one: its pictures and plan become the current ones,
with the date and reason asked as for Save version (reason prefilled "Back to v2").
Its pins come back too. Show to players follows today's rule: it stays on only when the players'
picture is the same as the one they see now, else the map is hidden until the DM shows it.
*(My call.)*

**Players.** `atlasView('player')`, the image route in player mode and every players' route see
only the current map, as today. The history, the version list and old pictures are DM only.

**Files.** In `output/maps/`, beside the current files, a version `n` keeps
`<id>@<n>.<ext>`, `<id>@<n>-players.<ext>` (when it had one) and `<id>@<n>-land.json`,
`<id>@<n>-city.json` or `<id>@<n>-interior.json` (when drawn by the app). The current files stay
where they are; the newest version has its own `@n` copies too, which Cancel puts back. In `atlas.json` a map
gains optional fields, absent on every map never locked:

- `locked?: true`
- `versions?: { n: number; date: string; what: string; saved: string /* ISO time */; image: string;
  playersImage: string | null; plan: 'land' | 'city' | 'interior' | null; region/city/interior
  pages+key, drawing and pins as at that time }[]`; `shownAtUnlock?: boolean` while unlocked

A map never locked parses and is written exactly as before.

## Left to the builder

- The exact routes (likely `POST /api/atlas` actions `lock`, `unlock`, `saveVersion`, `cancel`,
  `restore`, and `GET /api/atlas/image` with `v=<n>` in DM mode only).
- Where the lock check lives in `atlas.ts` (one guard used by every drawing change).
- How the viewer shows an old picture, and the wording of the bar and forms (the UI stays in
  English).
- Tests: a never-locked map unchanged on disk; every drawing change refused while locked;
  versions' files written and removed with the map; players never reach an old version; Cancel
  restores the last version exactly; Restore makes a new version.
