# The look of dungeons and caves — design

Date: 2026-12-18 · Target: app 0.28.0 · Template unchanged (vault format 1) · Status: to be approved by the DM

First step of the pass on the look. Builds on `2026-12-15-dungeons-design.md` and
`2026-12-18-caves-design.md`: what players see, secrets and exploring stay as they say.

## Intent

Dungeons and caves are right but plain: small rooms lost on a grey sheet, scattered
furniture, stepped corridors, labels that cover the rooms. The DM wants them close to
Watabou's generators, which they find beautiful, to get a sense of the place and narrate it.

**Goals**

- The look the DM chose among two drafts: **B, ink hatching** along the walls, on bare paper.
- Rooms that fill the sheet and tell what they are at a glance.
- Names that can be read without hiding the room.

**Non-goals**

- Regions, cities, villages, castles and building interiors: later steps of the pass.
- New room kinds, themes, choices in Generate, or anything the AI is asked.
- A choice between looks, rooms at an angle, notes or numbers on the map.

**Anti-goals**

- Hatching, a bend or an empty space that tells players a secret is there.
- A map that changes its drawing while the party is in it, without the DM asking.

## Approaches

| | Trade-off |
|---|---|
| **1. One new look for every dungeon (chosen)** | One drawing to keep. A dungeon saved before must be redrawn once; the DM's campaigns have none yet |
| 2. Old dungeons keep the old drawing for ever | Nothing to redraw; two layouts and two drawings to keep and test |
| 3. Only the new ink, same layout | Least work; the small rooms, stepped corridors and scattered furniture stay |

The look, between A (solid rock, as today) and B: **B, chosen by the DM on 2026-12-18**.

## The drawing

- **Paper and ink**: no rock fill and no frame around a level. A band of short ink strokes in
  small bundles follows the walls, over a slightly darker wash, with a few dots and stones
  beyond it. Darker ink and a lighter floor than today.
- **Floor**: a soft shadow along the walls on one side. Dungeons have a dotted square grid in
  place of flagstones, for the look and not to scale; caves have none.
- **Doors**: a wooden leaf between two stone jambs. Secret doors keep their mark, for the DM.
- **Water**: an ink shore and a broken line inside it.
- **Levels**: side by side when they are two; three or four stand on two rows, so larger.

**Secrets.** The strokes are laid from the rooms, ways and stubs being shown and nothing else:
the players' picture never knows of the rest, not even as a space left clear. Around the start
of an unexplored way they fade with it, and never close its end.

## The layout

- **Larger rooms**, by the dungeon's own size choice: about +45% small, +28% medium, +10%
  large. Never by counting rooms: adding one must not resize the others. Where a level is
  crowded the editor warns, as today.
- **Round rooms** in dungeons: shrine, cistern, entrance, tomb. The kind decides.
- **Corridors**: straight where two rooms face each other; else from the middle of the wall.
  No one-cell steps. A corridor joins one already dug, or keeps clear of it and of rooms it
  doesn't serve.
- **Furniture laid out, not scattered**: pillars in rows, sarcophagi aligned, the altar or
  the pool in the centre, chests along walls. It keeps clear of doors and ways down, and loose
  stones keep off furniture, rugs and water.
- **Caves closer together**: chambers that are near open into each other by a short wide mouth
  in place of a thin tunnel; narrows stay narrow. Generate places a cave's chambers closer.

The order stays: what players may see first, from its own numbers; secrets last.

## Names

In the editor, at the table and on saved maps:

- A name stands on the room's lower wall, not over its middle, and wraps on two lines. If it
  would cover another name it goes to the upper wall.
- It follows the room as drawn, not the point in the plan: rooms pushed apart keep theirs.
- A room without a name has a small dot; its kind shows on hover, on focus and when chosen.
  In the editor too, where today every room says "cavern ?".
- Players' names are placed by the names they see only.

## Dungeons saved before

- The saved picture stays as it is until the DM asks. The map says it was drawn by an earlier
  version, with one button: **Redraw**. Exploring waits for it, so that the DM's and the
  players' pictures always match. What the party found is kept.
- On a locked map, Redraw makes a new version, "New look"; the earlier ones stay in History.
- The plan's file doesn't change. The atlas entry records which look drew the picture; none
  means the old one.

## Also

- `/atlas/symbols` scrolls: today its last symbols can't be reached.

## Tests

- The secrecy tests of 0.26.0 and 0.27.0, unchanged: the players' picture with secrets unfound
  is the same, byte for byte, as that of the plan without them, in both styles.
- Exploring a room never moves what was already shown.
- The same plan gives the same picture; no text and no `Math.random`.
- Over many seeds: no corridor through a room it doesn't serve, no one-cell step, furniture
  inside its room and clear of openings, no more rooms that don't fit than today.
- The 0.26.0 pins are replaced by pins of the new look.
- Redraw: what the party found is kept; a locked map gains a version; exploring waits for it.
- Dragging a room stays smooth: built once per move, and no hatching while it moves.
- By hand on a copy of a campaign: generate, edit, explore, show, redraw, with many rooms and
  with long names.

## Rules to update

`AGENTS.md`: the strokes are laid only from what is shown. README pictures if any, changelog,
version 0.28.0.

## Left to the builder

The strokes' exact length, weight and spacing, each kind's arrangement, how near two chambers
must be to open into each other, the symbols' touch-ups.
