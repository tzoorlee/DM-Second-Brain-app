# Interior maps drawn by the app — design

Date: 2026-12-10 · Target: app 0.21.0 · Template unchanged (vault format 1) · Status: for the DM's approval

## Intent

The DM shows the map on a screen while narrating, so that the DM and the players share the
same picture of the place: where the common room is, where the stairs go down to the cellar,
which door leads to the forge. There are no miniatures and no counted squares: the map is a
shared reference, not a battle map. Today an inn or a house opens Watabou's "Dwellings"
generator, which knows nothing of the wiki. After regions (0.18.0), cities (0.19.0) and
villages (0.20.0), interiors are the next piece of the home-made generator. Dungeons and caves
come after, as a project of their own. The look is polished last, for every generator
together, towards Watabou's generators (by eye only: never their code).

**Goals**

- From a building's card in the Atlas, get its interior in a couple of minutes: rooms where
  the wiki says, doors, stairs, windows, and the furniture each room needs.
- Six kinds of building: tavern, workshop (smith, farrier, and other crafts), house, temple,
  shop, manor. The castle, the seventh the DM asked for, comes next in 0.22.0 (the DM,
  2026-12-10).
- Correct it by moving and changing rooms; the building follows.
- Players see the same building, without what they don't know: secret rooms leave no trace,
  room names only when the DM marked them known.

**Non-goals**

- People on the map (the DM, 2026-12-10): they move every session; the place's card lists them.
- A grid, scale for combat, doors and corridors sized for movement.
- Dungeons and caves (next project; Watabou until then).
- Polishing the look: after all the generators are done (the DM, 2026-12-10).
- Writing to the wiki. Room names invented by the AI stay on the map, as district names do.
- Things in a room as wiki items (the chest's contents, "Piero's seat at the table").

**Anti-goals**

- A secret room that players can guess: a gap, a door to nothing, a wall too thick, an odd
  empty corner.
- A room name players haven't heard shown in Player Safe.
- A building that rearranges rooms the DM has already narrated when something else changes.

## Decided with the DM

- Approach A (below): the AI proposes the plan from the wiki page, the app builds the building.
- The map is shown to players on a screen, with secrets hidden.
- The six kinds above in 0.21.0; the castle in 0.22.0, built on what this release teaches.
- No people on the map.
- Dungeons and caves apart, later.
- Generators first, the look later; Watabou is the reference for the look.

## Approaches

| | Trade-off |
|---|---|
| **A. The AI proposes kind, floors and rooms; the app builds walls, doors, stairs and furniture (chosen)** | **Follows the wiki, every building different, reuses the city editor's way of working; the layout engine is new work** |
| B. A few fixed layouts per kind; the AI picks one and names the rooms | Fast to build; after three taverns they all look alike, little to change |
| C. The DM draws walls and rooms by hand | Total freedom; a real drawing editor, the AI saves no work |

## The building's plan

What the AI proposes and the DM edits, saved as `output/maps/<map id>-interior.json`:

- seed; kind (tavern, workshop, house, temple, shop, manor); for a workshop, its craft
  (smith, farrier, carpenter, potter, weaver, baker, tanner, other); size (small, medium, large).
- floors, in order from the lowest: each has a level (cellar, ground, upper, attic), secret or
  not, and its rooms. At least the ground floor, never secret; at most four floors.
- rooms: a kind (from the list below), a name, a point on its floor (where the DM wants it,
  in percent of the floor), a size (small, medium, large), known to players or not, secret or
  not, and a page (a wiki place inside the building, as a chapel in the manor) or none.
- each item: reason and guess, as in regions and cities.

Room kinds, with the furniture each gets by default: common room (tables, benches, hearth,
bar), kitchen (hearth, oven, table, barrels), bedroom (bed, chest, wardrobe), cellar (barrels,
crates, shelves), storeroom (crates, sacks, shelves), workshop (by craft: forge and anvil for
a smith, workbench for a carpenter, wheel and kiln for a potter...), shop floor (counter,
shelves), hall (long table, chairs, hearth, rug), study (desk, bookcase, chair), library
(bookcases), chapel (altar, a few pews), nave (altar, rows of pews, statues), stable (stalls,
hay), privy, corridor, stairs room (stairs only), yard (well, cart, hay), guard room (table,
weapon rack, beds), throne room (throne, rug, pillars), prison (cells, chains).

Each kind of building has its usual rooms: a tavern always has a common room, a kitchen and
somewhere to sleep, even when the page names only the common room. The AI adds them, marked
as guesses; the DM removes what is wrong.

## How it is drawn

From the plan and the seed, for each floor: an outline (a rectangle, or an L for a manor or a
large tavern), the same on every floor above ground; the outline divided into rooms around
their points, each room near its asked size; doors between rooms that belong together (the
kitchen beside the common room, the bedrooms off a corridor or the stairs), an entrance from
the street on the ground floor, windows on outer walls except in cellars; stairs at the same
spot on the floors they join; furniture of each room's kind along its walls and in its middle,
from the symbol library. Thick outer walls, thin inner ones. Rooms the DM marks secret are
reached through a secret door, drawn as such for the DM.

Stairs belong to the building, not to a room (builder's call): their spot is fixed by the
outline and the seed, the same on every floor, and the rooms are laid out around it. So
moving or changing a room redraws only its floor. What redraws every floor: kind, craft,
size, seed, adding or removing a floor. A secret floor is reached by a trapdoor instead of
stairs, in a room of the floor next to it (builder's call).

Floors are drawn side by side in one picture (3 : 2, 3000 × 2000), lowest on the left; their
names (Cellar, Ground floor, Upper floor) are labels over the picture, like district names,
always visible: they give nothing away.

Same rules as cities: no text in the picture, no `Math.random`, deterministic from the plan,
random numbers tied to each room and floor. A room the DM placed keeps its point; changing a
room redraws its floor, never the other floors.

**The castle** is not in this release. In 0.22.0 it adds a curtain wall with towers and a gate
around a courtyard, from the city engine's walls, and a keep and towers with their own floors;
its plan format is decided then, from what this release teaches. Nothing in 0.21.0's format
may need to change for it: a castle plan will be a kind of its own.

## Furniture

The symbol library (`src/app/utils/symbols/`) grows with furniture seen from above, drawn once:
table, chair, bench, bed, chest, wardrobe, barrel, crate, sack, shelves, hearth, oven, counter,
bar, anvil, forge, workbench, potter's wheel, kiln, altar, pew, statue, pillar, throne, rug,
desk, bookcase, weapon rack, stall, hay, cell bars, stairs, well, cart. The catalogue page
shows them with the buildings.

## Editor

The city editor's frame and side list, with a floor chooser: drag a room's point; change its
kind, name and size; tick "known to players" and "secret"; add or remove a room or a floor;
kind, craft, size; another seed; undo; tell the AI what to change; "As players see it".

## Players

Everyone who walks in sees the same walls, doors and furniture, so the players' picture is
the DM's except:

- A secret room, until the DM unticks "secret": its space goes to the neighbouring room it
  shares the longest wall with, its door becomes wall, and that larger room is furnished
  again for its new size (builder's call), so no bare corner shows. Nothing shows that it
  exists. When the DM unticks "secret", the players' picture changes: they have found it.
- A secret floor (a hidden cellar) is not drawn; the floors left are spread over the picture;
  where its trapdoor was, players see the room's furniture (a rug, a crate).
- A room with a page hidden from players: drawn as an ordinary room of its kind, no pin.
- Room names: only those ticked known. Floor names are always shown.

`atlas.ts` decides, as for cities; the out-of-date warning and the hiding rule apply.

## In the Atlas

- On a place's card (a page of type location that is not a city), **Draw its map → Draw it
  here** draws its interior. The AI chooses the kind from the page; the DM can change it.
  When the page is not a building (a wood, a bridge, a ruin), the AI says so and proposes
  nothing; the DM can still start by hand (builder's call).
  Watabou stays, folded, as for cities.
- From the village or city map, the place's pin opens its interior, and **Up** goes back, as
  for any map of a place today.
- A building that already has a picture (from Watabou) gets the new one after a confirmation;
  pins of pages on the plan move to their rooms, others stay and the panel lists them.

## Errors

- The AI gives an unusable plan: error, and the DM can start from the kind's default (a
  tavern: common room, kitchen, cellar, two bedrooms upstairs) by hand.
- A room that cannot fit its floor: it is drawn as large as it can be, with a warning in the
  list.
- The plan file can't be read: the map and pins work, only editing says so.

## Left to the builder

The layout algorithm (any that meets the rules above); the exact outline sizes per kind and
size; furniture placement rules; how the castle's courtyard is laid out; component names;
whether the city editor's code is shared or copied.

## To do later

The castle (0.22.0). Dungeons and caves. The look of every generator, towards Watabou's. People on the map, if the
DM ever wants them.
