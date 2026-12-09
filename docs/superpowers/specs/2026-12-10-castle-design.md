# Castles (0.22.0)

## Intent

The DM shows maps on a screen while narrating, so that everybody at the table sees the same
place (the DM, 2026-12-10). After taverns, workshops, houses, temples, shops and manors (0.21.0),
the castle is the seventh building the DM asked for. Generators first; the look, towards
Watabou's, comes in a later pass.

## The approach chosen

Two maps linked, like a city and its buildings (the DM chose B, 2026-12-10):

- **The castle seen from above**: the curtain wall with its towers and gate, the courtyard, and
  the roofs of the buildings in it, each with its pin. It is a new size of the city map,
  `castle`, the way the village is: same engine, plan file (`<id>-city.json`), editor, AI route,
  watercolour, secrets and pins.
- **Inside a building**: the keep and a tower become two new kinds of interior, next to the six
  of 0.21.0, with their floors, secret rooms and secret floors as they work now. From the keep's
  pin on the castle map the DM opens the keep's map; **Up** goes back to the courtyard.

Set aside: one map with everything (the DM's A), or with the keep's rooms inside the big map (C):
hard to read on a screen, and secrets would need doing again. A plan format of its own for the
courtyard: it would redo walls, gates, secrets and pins that the city engine already has.

## Goals

- A castle map from the castle's wiki page, by the AI or by hand, corrected by dragging.
- The wall: a ring of curtain wall with towers at its corners and a gatehouse at each gate,
  tight around a courtyard. Not round like a town's: a few straight sides.
- In the courtyard, the castle's places drawn as buildings: keep, tower, chapel, stables,
  barracks, hall, well, storehouse. One with a wiki page carries its pin.
- Around it, as for cities and villages: a moat, or a river or the coast; fields, a wood; the
  road to the gate.
- Players: a hidden place is an ordinary outbuilding in their picture; names of gates follow
  the city rules (only when known).
- The keep and the tower inside, as interiors:
  - keep: cellar or dungeon (cells), a hall, a guard room, an armoury, a chapel, the lord's
    bedrooms; large and square;
  - tower: narrow and tall, one or two rooms a floor, up to the four levels interiors have.
- New room kinds: `armoury`, `cell`, `barracks`.

## Non-goals and anti-goals

- No people, no sieges, no tokens.
- No dungeon under the castle: dungeons and caves are their own project.
- No change to what players can learn: every check stays in `atlas.ts`, as now.
- No format change that breaks a saved city or interior plan: new sizes, kinds and landmarks are
  only added.

## How it is drawn

- `src/app/utils/city/castle.ts` builds a castle, like `village.ts` builds a village, called by
  the city builder for `size: 'castle'`. It draws at a larger scale than a town: the courtyard
  fills about half the picture, so a keep is a building one can read, not a dot.
- The wall: a polygon of 4 to 7 sides around the courtyard's places, from the seed, with round
  towers at the corners, a gatehouse (two towers and a passage) where each gate is, and a
  wall-walk. Gates stand on the wall, at their points, as in a city.
- The courtyard is paved or beaten earth; places stand where their points are, as the
  village's landmarks do; a well when the plan has a square (its point is the courtyard's
  middle).
- Buildings without a page (the builder's call, 2026-12-10): the plan holds only places with a
  page, as for cities. The castle builder adds the usual outbuildings itself, from the seed,
  along the inside of the wall where nothing stands: stables, barracks, a storehouse, lean-tos.
  Like a village's houses they are not in the plan; **Other details** draws them again. No
  format change.
- A moat (the builder's call, 2026-12-10): a new field `moat: boolean` in the city plan,
  `false` when missing, so saved plans stay valid. A ring of water just outside the wall,
  crossed by a bridge at each gate. Independent of `water`: a castle may have a moat and a river
  or the coast. The editor offers it for castles only.
- New landmarks, drawn from the symbol library: `stable` (the barn), `barracks` (a long
  building), `chapel` (a small temple), `hall`. Existing ones keep, tower, wizard tower,
  warehouse and house serve too.
- Districts: none. A castle has its courtyard only.

## The AI

- On a page of type `location`, **Draw it here** asks the building AI as now. Its answer gains
  a third outcome next to a building and `notBuilding`: `castle`, a sentence, when the page
  describes a castle, a fortress or a stronghold. The app then asks the city AI for a castle
  from the same page.
- The city AI learns the castle size: the wall, towers, gates toward the roads, the
  courtyard's places, the water and the land around.
- The courtyard's places are the pages located directly in the castle (the builder's call,
  2026-12-10). A page located in the keep (the lord's chamber) belongs to the keep's interior:
  it is not a place in the courtyard, and has no pin there.
- The building AI learns the keep and the tower, and the new room kinds.
- The DM can always choose by hand: on a location's card, **Draw it here** has a choice beside
  it — let the AI decide, a building, a castle.

## A building without a page

A building opens only through its own page (the DM chose, 2026-12-10). A page has one map, and
the app never writes wiki pages. A keep or a tower without a page is drawn on the castle map but
can't be opened; the castle editor says that a page for it, located in the castle, lets the DM
draw its inside. Corner towers and gatehouses are part of the wall, never opened.

## Players

The castle is a city map: what players see of it is decided as for cities (hidden places become
outbuildings, names only when known, gates on the wall). The keep and the tower are interiors:
secret rooms and floors as in 0.21.0.

## Left to the builder

- The exact sizes, the number of towers, the look of the gatehouse and the moat's bridge.
- How the keep's and the tower's outlines are sized for each building size.
- Furniture for the new rooms, from the library (weapon racks, beds, hay, chests); new symbols
  only if one is missing.
