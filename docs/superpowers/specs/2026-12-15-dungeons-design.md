# Dungeons drawn by the app — design

Date: 2026-12-15 · Target: app 0.26.0 (dungeons), 0.27.0 (caves) · Template unchanged (vault format 1) · Status: for the DM's approval (builder check done)

## Intent

After regions, cities, villages, interiors, castles and the generator, dungeons and caves are
the last generators the DM wants before a pass on the look. Today a dungeon page opens
Watabou's One Page Dungeon, which knows nothing of the wiki and nothing of what the party has
already seen.

A dungeon is played differently from a building: the party explores it **room by room**, and
the players' picture must grow as they go. The DM wants, at the table:

- a picture for the players like the interiors' one (no text, no trace of secrets), showing
  only what they have explored;
- an overview for the DM of the whole complex, every level and section, and by clicking a
  room, what the dungeon's wiki page says about it.

The DM keeps writing what is in each room (monsters, traps, treasure, clues) in the dungeon's
wiki page, as today. The map does not hold that content: it points at it.

**Goals**

- From a dungeon's card in the Atlas, get its map in a couple of minutes: levels, sections,
  rooms, corridors, stairs between levels, secret rooms and passages.
- At the table, one click on a room marks it explored and shows the players the new picture.
- Clicking a room in the DM's view shows the lines of the dungeon page that name it, the
  *Secrets (DM only)* section included.
- Generate a dungeon with no AI from a few choices and a seed; fit it to the wiki with
  Make it match the wiki; draw it in the World Studio like the other maps.
- 0.27.0: caves, the same plan drawn as natural tunnels and chambers.

**Non-goals**

- A battle map: no grid, no scale for combat, no tokens, no people drawn.
- Holding the rooms' content in the map. The page holds it; the app never writes the wiki.
- One wiki page per room (a room may still have one, as in interiors, for a special room).
- Fog of war inside a room: a room is explored or not.
- Polishing the look: after all the generators (the DM, 2026-12-09).
- Caves in 0.26.0.

**Anti-goals**

- Players guessing what they haven't seen: a corridor whose length tells how far the next
  room is, a level label for a level they haven't reached, a gap where a secret room is.
- A secret room or passage leaving any trace in the players' picture before it is found.
- The DM having to unlock a locked map, or save a version, because the party walked into a
  room.
- Too many clicks at the table: exploring a room and showing it is one click.

## Decided with the DM (2026-12-15)

- Rooms revealed one by one as the party explores (option A), not a whole section at once.
- The room's content lives in the dungeon's wiki page; the DM sees it by clicking the room.
- Room and page are joined **by name** (option 1): the lines of the page that name the room.
  Not a numbered key (would change the template and the ingest), not a page per room (the app
  never writes pages; a room can still have its own page, as in interiors).
- The DM's overview is **every level drawn side by side** (layout A), sections as coloured
  zones, stairs between levels as lines, the page excerpt beside the map. Not a schematic of
  sections (layout B).
- A **new kind of map**, "dungeon", with its own plan and engine (approach 2); caves are the
  same plan with another drawing.
- Two releases: dungeons in 0.26.0, caves in 0.27.0.
- **Only pages of type dungeon** get a dungeon map. Catacombs under a temple or a city's
  sewers are a dungeon page of their own, whose `location` points at the temple or city, as
  the template already allows. One place keeps one map; `planKind`, `mapFor` and the card's
  choices only gain a branch.

## Approaches

| | Trade-off |
|---|---|
| 1. Dungeons and caves as two more kinds of building in the interiors engine | Floors, secrets, editor already there; but the engine divides one outline into rooms, while a dungeon is rooms scattered and joined by corridors, with sections and stairs between any two points: the wrong shape |
| **2. A new kind of map, "dungeon", with its own plan and engine; caves a drawing style of it (chosen)** | **Made for levels, sections, corridors and exploration; reuses the interiors' rules (no text, no `Math.random`, `atlas.ts` decides for players), history, Studio, generator, Make it match. New layout engine to write** |
| 3. Two engines, one for dungeons, one for caves | Most freedom; twice the work and twice the secret and exploration rules for the same behaviour |

## Two parts: the plan and the play

The dungeon is split in two files, because they change at different times:

- **The plan** — what the dungeon *is*, prepared by the DM: `output/maps/<id>-dungeon.json`.
  It is the drawing: locking, versions, the Studio's corrections apply to it as to every
  drawn map.
- **The play** — what the party has *found*: `output/maps/<id>-play.json`. It changes at the
  table and is never part of the drawing: changing it never needs an unlock or a version, and
  restoring a version keeps it (ids no longer in the plan are ignored). DM only, like the
  plan.

Builder's call left open: the name of the play file, and whether it is one file per map or an
entry in `atlas.json`. It must not be copied into versions.

## The plan

- `version: 1`, seed, `style: 'built'` (0.27.0 adds `'cave'`), theme, size.
- **Theme** (0.26.0, DM may change): crypt, ruin (a fallen fort or keep), temple, lair (a
  hideout of bandits, cultists or a beast), sewer. It sets the usual rooms and the furniture.
  Our call; the builder may add one if a theme is clearly missing.
- **Size**: small (6–9 rooms, 1 level), medium (10–16, 1–2 levels), large (17–30, 2–4
  levels). Our call.
- **Levels**, from the entrance down, at most 4: id, secret or not (a hidden lower level,
  reached by a secret way), sections.
- **Sections**, in one level each, at most 8 in all: id, name (DM only, never drawn, never
  seen by players), and its rooms. A section is the DM's way of reading the dungeon ("the
  flooded crypts"); it is drawn as a tinted zone in the DM's view only.
- **Rooms**, at most 30: id, kind, name, point in percent of its level, size (small, medium,
  large), secret or not, entrance or not (at least one non-secret entrance on level 1), page
  or none, note (reason, guess) as in every plan.
- **Ways** between rooms, explicit, because how rooms join is what the DM narrates: id, from,
  to, kind (door, corridor, stairs, shaft or ladder), secret or not. Door and corridor join
  rooms of the same level; stairs, shaft and ladder join rooms of two levels next to each
  other. A secret room is reached only through secret ways. The engine routes corridors;
  the plan says only which rooms they join.

Room kinds (proposal; the builder sets the final list with its furniture): entrance, hall,
chamber, crypt, tomb, shrine, guard post, barracks, cell, storeroom, armoury, treasury,
throne room, cistern, lair, collapsed. Each theme has its usual rooms, as each kind of
building has (a crypt always has tombs, a lair has a lair).

Furniture from the symbol library, grown with: sarcophagus, bones, rubble, pillar, statue,
altar, brazier, cage, chains, well, pool, throne, chest, barrel, crate, bed roll, campfire,
stairs down, ladder, shaft. Seen from above, drawn once, in the catalogue page.

## How it is drawn

From the plan and the seed: each room a rectangle near its point and size; corridors
routed along a grid between the rooms they join, around other rooms; doors where a way meets
a room; stairs, shafts and ladders drawn at both ends; furniture of the room's kind. Levels
side by side in one picture (3 : 2), the entrance level on the left, like the floors of an
interior. Rooms the DM placed keep their point; changing a room redraws its level only.

Same rules as every drawn map: no text in the picture, no `Math.random`, deterministic from
the plan, random numbers tied to each room, way and level. Code in `src/app/utils/dungeon/`.

**One layout, and secrets never shape it** (our call, after the builder check): the engine
lays out the non-secret rooms and ways first, from their own random numbers only; secret rooms
and ways are then fitted into the rock left free, moving nothing already placed. So no
corridor bends around a secret room, and the players' picture is the DM's picture trimmed:
it never moves when the party explores or finds a secret. Empty rock between rooms is normal
in a dungeon, so a free space tells nothing. When a secret room doesn't fit near its point, it
goes to the nearest free space, and the editor says so.

## What the players see

Built from the plan and the play, decided in `atlas.ts` only:

- **Explored rooms**, with their walls, doors and furniture.
- **Ways between two explored rooms**, whole.
- **From an explored room, the start of each way to an unexplored room**: a stub of the same
  fixed length for every way, fading out, so it tells nothing of where it goes or how far.
  Stairs, shafts and ladders show their top or bottom in the explored room.
- **Secret** rooms and ways, until the DM marks them **found** (in the play): nothing. No
  stub, no door, no gap; furniture as usual.
- **Room names** only for rooms the DM marks known (in the play). Section names never.
- **Levels** with no explored room are not drawn and have no label; the levels left are
  spread over the picture. Level labels (Level 1, Level 2…) are labels over the picture,
  never in it.
- Nothing explored yet: the players' picture is empty, and Show to players says so.

The out-of-date warning and the hiding rule work as for interiors: when the play changes,
the players' picture is out of date until redrawn and shown again.

## At the table: the DM's view

Layout A, as in the mockup:

- Every level side by side, every room, sections as tinted zones with their names, secret
  rooms and ways drawn as such, explored rooms marked, stairs between levels as lines.
- **Click a room**: beside the map, the room's name and the lines of the dungeon page that
  name it (see below), grouped under their headings; the *Secrets (DM only)* lines shown as
  such. Buttons: **Explore and show** (marks it explored, redraws the players' picture and
  shows it, in one click), **Explored**, **Name known**, **Found** (for a secret room or way),
  **Open page** (the dungeon page, or the room's own page if it has one).
- The play's buttons work on a locked map, since they don't touch the drawing.

### The page lines

The page is the map's place, a page of type dungeon. For the clicked room, the app shows each
line (list item or paragraph) of that page that contains the room's name, ignoring case and
accents, as a whole word or phrase. With the heading it is under. When the room has its own
page, a link to it as well. A room with no name, or a name found nowhere, shows "The page
says nothing about this room" and Open page.

Names (our call, after the builder check): two rooms may share a name, and the editor warns,
since the same lines then show for both. A line is given to the most specific name it
contains: a line naming "Lower crypt" shows for the room "Lower crypt", not for "Crypt". A
plain name ("Hall") matching many lines shows them all. The AI and Make it match are told to
name rooms as specifically as the page does.

Read on the server with `mode=dm` only; never sent to the players' view, never to an ingest.
Make it match the wiki and the AI's first draft name rooms after the areas the page
describes, so that the names match from the start.

## In the Atlas

- On a dungeon's card (a page of type dungeon), **Draw its map → Draw it here** asks the AI
  for a plan from the page: rooms named after the areas the page names, ways that follow what
  it says, the theme's usual rooms added as guesses, secrets from *Secrets (DM only)* made
  secret. The Watabou link stays as the other choice.
- **Generate** (+ Map → Generate, a card's Generate, Generate again): choices theme, size,
  levels (any, 1–4), and the seed. No AI, no names, rooms with no page.
- **Make it match the wiki**, as for the other maps: names rooms after the page, adds what
  the page names, removes only what it contradicts.
- **The editor**: the interiors' frame and side list, with a level chooser. Drag a room; change
  its kind, name, size, section; tick secret and entrance; add or remove a room, a way, a
  section, a level; theme, size, another seed; undo; tell the AI what to change; "As players
  see it" (with the current play).
- **Lock, versions, history**: as for every drawn map. Versions hold the plan and the DM's
  picture, never the play nor a players' picture (our call): a players' picture of an old
  version would show what the party had explored then. Restoring a version leaves the
  players' picture out of date until the DM redraws it, from the restored plan and the
  current play.

## In the World Studio

A dungeon can be drawn from the Map tab of steps 3, 7, 8 and Prepare, like the other maps:
Make it match the draft names rooms after the draft. Approving the step locks it; corrections
before the first session rewrite version 1. The play starts empty.

## Caves (0.27.0)

The same plan with `style: 'cave'`: chambers with irregular walls instead of rectangles,
winding tunnels instead of corridors, no doors (narrows instead), pools, stalagmites, fungus,
bones as furniture; themes for caves (natural cave, mine, lair, glade-in-a-cave is Watabou's
"glade" and stays Watabou's). Exploration, page lines and the players' rules are those of
0.26.0, unchanged. Nothing in 0.26.0's format may need to change for it.

## Rules to update

- `AGENTS.md`: the dungeon editor sends the AI the dungeon's plan (`<id>-dungeon.json`);
  `src/app/utils/dungeon/` draws with no text and no `Math.random`; the play file is DM only
  and never read by the AI or an ingest.
- The app's version 0.26.0; vault format and template unchanged.

## Left to the builder

- The final room kinds and their furniture; the corridor routing; the stub's length.
- Where the play is stored (see above), and its exact shape.
- How the DM's view draws section zones and explored marks (overlay, not the picture).
- Whether a name also matches inside a longer word ("Atrio" in "Atrioventricolare": no, whole
  words).
- Limits beyond those above (name lengths, reason lengths) as in interiors.
