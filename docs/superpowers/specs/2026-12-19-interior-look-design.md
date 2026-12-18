# The look of building interiors — design

Status: approved by the DM on 2026-12-19.

Second step of the pass on the look, after `2026-12-18-dungeon-look-design.md`. Builds on
`2026-12-10-interiors-design.md`. Version 0.29.0.

## Why

The DM shows a building to tell a place. Today tables have no chairs, pews don't face the altar,
beds stand anywhere, some furniture goes under walls or in front of windows, buildings are small
on the sheet, and names cover the rooms.

## Goals

- The look the DM chose among two drafts: **B, in colour**: wood and stone floors, stone walls,
  furniture in full colour.
- **Anything underground has ink hatching around it**, as dungeons do (asked by the DM).
- Rooms furnished the way they are used.
- Larger buildings on the sheet, and names that don't hide the room.

## Not in this step

Round towers, outbuildings and gardens, people, new room or building kinds, a choice of looks,
changes to the plan's file. Cities and regions are the next steps.

## Approaches

The look, between A (ink, pale floors, like dungeons) and B (colour): **B, chosen by the DM on
2026-12-19**, with A's hatching underground. An inn must not look like a crypt; shadow, paper and
hatching keep the two related.

Saved buildings, as for dungeons: one new look for all, with **Redraw** for maps saved before.
The DM's campaigns have none.

## The drawing

- Outer walls of stone, with an inked edge; inner walls thinner and dark. A soft shadow along the
  upper and left walls of each room.
- Planks and slabs in a few close tones, set by each room, so that two rooms side by side don't
  run into each other. Straw and grass as now, in the same hand.
- Doors are a closed leaf in the wall, as in dungeons. Windows stand within the wall.
- A floor below ground (a cellar, secret or not) has hatching all around its outer wall, and
  stone floors. Floors above ground have a light shadow on the paper instead.
- Floors stand side by side or on two rows, whichever makes them larger, with room between them
  for the hatching and the floor's name.

## Furniture

Set out by the room's use, from the room's own numbers, inside its walls and clear of doors,
windows where it is tall, stairs and other pieces.

- Common room: tables with seats around them, in rows; counter in a corner with barrels behind;
  hearth on a wall, with nothing on it.
- Temple: altar at one end, pews in rows facing it with an aisle, pillars in two rows when wide.
- Bedroom: one or two beds with the head at a wall, a chest at the foot, a wardrobe. More beds
  only in a large room, in a row. Barracks: beds in two facing rows.
- Kitchen, workshops: the fire on a wall, what is used with it beside it, the table in the middle.
- Library and study: shelves along the walls, the desk with its chair. Store and cellar: goods
  grouped along the walls and in corners.
- Hall: a long table with seats along it, a rug, the hearth; a large room is never left with one
  rug only.

## Secrets

As now, the players' picture shows no trace of a secret room or floor, not even in where things
stand. Windows, which today follow the hidden room's walls, follow the outer wall and the rooms
players see. A secret cellar is not drawn for players, and the other floors take its place.

## Names

On the room's lower wall, on two lines when long, as in dungeons; a room with no name is a dot in
the editor. A click anywhere in a room chooses it. Pins of rooms with a page stay over the room.

## Buildings saved before

They keep their picture, with names where they were, until **Redraw**. On a locked map it makes a
new version, "New look", and the old picture stays in History.

## Constraints

No text and no `Math.random` in the picture; the same plan gives the same picture. Plan `version`
1 and vault format 1 stay. Watabou by eye only, no code.

## Checks

- Over all buildings, sizes and crafts and several seeds: nothing overlaps, stands in a wall,
  on an opening or on the stairs; every table in a common room has a seat; pews face the altar.
- The players' picture is the same as the picture of a plan whose secrets are empty of their
  kind, name and page; no secret floor, no mark.
- Every floor below ground has hatching; none above has.
- Saved before: kept, redrawn, locked, restored.
- By hand on a copy of a campaign, then one reviewer on the whole branch.
