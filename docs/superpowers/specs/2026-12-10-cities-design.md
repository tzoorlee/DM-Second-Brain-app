# City maps drawn by the app — design

Date: 2026-12-10 · Target: app 0.19.0 · Template unchanged (vault format 1) · Status: for the DM's approval

## Intent

The DM narrates routes through a city: from the gate of the Via Bianca, through the
Magazzini, to the square of the Pesa. For that they need to see where things are: square,
gates, districts, main streets. Watabou draws good cities, but picks districts at random and
knows nothing of the wiki. This is the second piece of the home-made generator (the first
was regions, 0.18.0), and the one the DM chose first.

**Goals**

- From a city's card in the Atlas, get its map in a couple of minutes: districts, walls,
  gates, main streets, square and the wiki's places where they belong.
- Correct it by moving a few things (a gate, a district's centre, a place); the city follows.
- Same look as the region maps: "watercolour" (style A of the 2026-12-10 sketches).

**Non-goals**

- Single houses, rooms, interiors. Interiors of significant places are on the to-do list.
- Villages: they stay with Watabou for now; the same engine can draw them later.
- Routes computed by the app (path, time). Seeing the streets is enough.
- Writing to the wiki. Names invented for districts and gates stay on the map: when the DM
  uses one at the table, the session ingest records it from the recap, as everything else.

**Anti-goals**

- A hidden place shown to players: as a pin, a special building, a label.
- A name players haven't heard shown in Player Safe.
- A city that moves what the DM has already narrated when it is updated.

## Decided with the DM

- Approach C (below): the AI places a few points, the program builds the city.
- Style: watercolour, like the regions.
- Invented names (districts, gates) stay on the map only, as proposals with a reason and a
  guess mark.
- Players see none of those names, unless the DM ticks "known to players" on each.
- Drawn as SVG, saved as pictures (as for regions), larger: 4500 × 3000.

## Approaches

| | Trade-off |
|---|---|
| A. A city as a denser region (district outlines filled with roofs) | Fastest to build, reuses the region editor; looks like blobs, streets and walls to fix by hand |
| B. Random city first, AI only names the cells | Looks like a city at once; the shape is chance, hard to bend to the wiki |
| **C. AI places points, program builds around them (chosen)** | **Follows the wiki and looks like a city; few things to move; a new editor, the longest work** |

A trial on 2026-12-10 built Carda with C in under 0.1 s: cells around a dense centre, each
cell to its nearest district, a wall around the inner cells with towers, gates on it, main
streets as shortest paths along cell borders from each gate to the square, blocks shrunk
from cells and cut into houses, a borough outside a gate, fields around. To improve: the wall
must hug the districts, houses are too large, landmarks are missing.

## The city's plan

What the AI proposes and the DM edits, saved as `output/maps/<map id>-city.json`:

- seed, size (from the people the wiki gives or implies, else from how it is described).
- walls yes/no; water: none, river (through the city, with its direction), coast (which
  side), and a harbour on it.
- the square: a point. More than one square allowed (market and cathedral square).
- districts: a centre point, a kind (market, rich, crafts, warehouses, homes, poor, harbour,
  temple, castle, park), a name, outside the walls or not, known to players or not.
- gates: a point near the wall, a name, the road it opens on (a direction, and the wiki page
  of that road when there is one, as the Via Bianca), known to players or not.
- places: wiki pages inside the city (those whose `location` or `region` leads to it, also
  through others, as for regions), each at a point chosen by the AI and moved by the DM, drawn as a landmark (palace, temple,
  inn, tower, warehouse, house) or as nothing but its pin.
- each item: reason and guess, as in regions.

## Scale and water (builder's calls, checked with the DM)

- The picture is always 3 : 2. The size decides how many cells and how wide the walls are: a
  small town sits in the middle with fields around it, a large city fills the picture.
- A river is a band the cells keep away from, with bridges where main streets cross it. A
  coast is the sea on one side, past a gently bent line. A harbour is a quay district along
  the coast, with piers.

## How it is drawn

From the plan and the seed, the same steps as the trial: cells, districts, walls, gates,
streets, blocks, houses; water and harbour; fields and the roads out of the gates. Each kind
of district has its own house size, colour and density (rich: large houses with gardens;
poor: small and crowded; warehouses: long sheds; park: trees). Landmarks are larger
buildings drawn by us, at their place. The square is open ground with a mark (a well, a
scale for the Pesa: kept simple, one mark per square). No text in the picture.

Same rule as regions: deterministic from the plan, with random numbers tied to each item.
Moving a district's centre or a gate may redraw a good part of the city: that is the DM's own
change, and undo is there. What must never move by itself is what the DM placed: the places,
gates, squares and districts keep their points; houses are redrawn only inside the cells a
change touches.

**Add what is new**, as for regions: the AI places only pages not on the map yet; nothing
already there moves. A new landmark takes the houses of its own cell.

## Editor

The region editor's frame and side list, with what a city has: drag the square, a district's
centre, a gate, a place; change kinds and names; tick "known to players"; walls, water,
size; another seed; undo; tell the AI what to change; "As players see it". Labels of
districts and gates are an overlay, like pins.

## Players

The city's layout is the same for everybody: anyone walking it sees its walls, gates, streets
and districts. So the players' picture has the same cells, streets, walls and gates as the
DM's, and only the landmark of a hidden place becomes ordinary houses: nothing gives it away,
not even a gap. Districts and gates have no wiki page; what players may not know is their
name.
Their labels: pins of known pages, and only the district and gate names ticked as known.
`atlas.ts` decides, as for regions; the out-of-date warning and the hiding rule of 0.18.0
apply here too.

## In the Atlas

- On a city's card, **Draw its map** offers "Draw it here" beside the Watabou generators.
- A city that already has a map (Carda, from Watabou) gets the new picture in its place,
  after a confirmation. The pins of the places on the plan move to their points; other pins
  stay where they were and the panel lists them to check, since the old picture's layout is
  gone.
- Labels of districts and gates show on the map in the Atlas, smaller than pins, not
  clickable. They follow the "known" ticks in Player Safe.
- A city map's place on the region map is its pin, as today.

## Errors

- The AI gives an unusable plan: error, and the DM can start from a default (square in the
  middle, four districts, two gates) by hand.
- A place in the water or outside the walls when it should be inside: a warning in the list.
- The plan file can't be read: the map and pins work, only editing says so.

## Left to the builder

Where the plan is kept in `atlas.json` (a field of its own or the region's with a kind);
component names; the exact district kinds' looks; how many cells per size; how landmarks
look; whether the region editor's code is shared or copied.

## To do later

Interiors of significant places (the DM's wish, 2026-12-10). Villages with this engine.
Showing the vector drawing directly in the Atlas for sharper zoom.
Better bridges: one whole bridge across the river, not two broken pieces (the DM, 2026-12-10).
