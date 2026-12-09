# Maps generated from the world — design

Date: 2026-12-08 · Target: app 0.17.0 (places) and 0.18.0 (regions) · Template unchanged
(vault format 1) · Status: approved by the DM on
2026-12-09; stage 1 released. Regions drawn by the app instead of Azgaar: decided by the DM the
same day, after the trial below

## Intent

The Atlas shows maps, but the DM has to make them elsewhere. The world is already written in
the wiki: draw it from there, to get a sense of the places and tell them better.

**Goals**

- From a place in the Atlas, get a fitting map of it in a couple of minutes: city, village,
  inn, dungeon, cave or glade.
- From the wiki, get the map of a region with its places where they belong, pins included.
- Grow with the campaign: a place added by an ingest joins the map, the others stay put.

**Non-goals**

- Battle maps with tokens or fog of war. Pins for the rooms of a dungeon.
- Writing to the wiki. The geography is a drawing aid, not canon.
- Nations, cultures, religions and economy from Azgaar. They could inspire new worlds later.

**Anti-goals**

- A hidden place shown to players, as a pin, an icon or a road that leads to it.
- Text invented by a generator (names, monsters, loot) taken for the campaign's own.
- A map that moves places the DM has already narrated.

## Decided with the DM

- The app draws the regions, in the style the DM chose ("B, watercolour"). Watabou draws the
  single places.
- Start from our own world, not from a random one.
- A home-made generator for the other environments stays on the to-do list (see the end).

## What the generators can do

Checked on 2026-12-08 in their code, and each tried live with invented names.

| Generator | For | We can set | We can't |
|---|---|---|---|
| Azgaar | Regions, worlds | Land and sea, mountains, climate, places at exact points, people, walls, port, roads between two places, seed, picture | Nothing found so far; small regions need tuning to look good |
| Watabou City | Cities, towns | Name, people, size, river, coast and its direction, walls, citadel, temple, plaza, shanty town, farms, crossroads, seed | Single buildings, district names |
| Watabou Village | Villages | Name, people, water (river, coast, island, pond, confluence, estuary), road (highway, crossroads, dead end, isolated), fields, orchards, square, palisade, density, sand or snow, seed | Single houses |
| Watabou Dwelling | Inns, houses, towers | Name, tavern or gothic rooms, floors, size, basement, spiral stairs, windows, seed | Which room goes where |
| Watabou Cave | Caves, glades | Name, cave or glade, size, shape, loops, entrances (none to many), water, road, seed | Single chambers |
| Watabou Dungeon | Dungeons, crypts, temples | Name, size, layout, secret rooms, back door, levels, water, temple / tomb / dwelling, ruin, treasure, danger, seed | Rooms and their text: story and notes are random |
| Watabou Realm | Regions | Name, kind of land, height, woods, marshes, danger, seed | **Where places are and what they are called** |

- Realm is the prettiest for a small region, but draws an invented one: not used.
- The same seed gives the same plan. The drawing can differ in small details (hatching).
- A new version of a generator can draw another map from the same seed. The picture saved in
  the campaign is what counts.
- Only Dungeon can be told by its link to download the picture (`export=png`). In the others
  the DM exports it from the menu.
- Licences: Azgaar is MIT. Watabou's maps are free to use, also in commercial adventures;
  its current code is not public, so we only link to it.

## Approaches

| Region maps | Trade-off |
|---|---|
| A. Drive a fixed copy of Azgaar with our data | Our places, our coast; 34 MB to download; seconds for each drawing |
| B. Link to Watabou Realm | Lovely at once, but not our world |
| **C. Draw it ourselves, with Azgaar's MIT symbols (chosen)** | **120 KB, instant, so the DM corrects the map itself; no computed coasts, rivers or whole worlds** |
| D. Import maps made by hand in Azgaar | Simple, but the DM does all the work |

A was tried on 2026-12-08: sea to the south, a mountain range with a pass, a village, an inn
and a city at given points, and a road that found the pass by itself.

On 2026-12-09 the same region was drawn both ways. With A we already decided land, places and
roads, and Azgaar added little more than the symbols. C looked as good, took about 10 ms, and
could draw what is special here: salt pans, the wreck, the white road.

## Stage 1: places (0.17.0)

In the Atlas, in DM view, the card of a place has **Draw its map**. It opens a panel:

```
Draw a map of Vetralba
Generator   [Village v]
People      [400]     Water [coast v]   Road [dead end v]
            [x] uncultivated  [x] no orchards  [ ] palisade ...
Seed        [482913]  (another)
            (Suggest from the wiki)
            [ Open in Watabou ]
Then export the picture there and drop it here.
```

- The generator comes from the page: `city` opens City, `dungeon` Dungeon, the others Village.
  The DM can change it.
- **Suggest from the wiki** asks the AI, which reads that page and answers only with values
  from the table above. Nothing is asked without the click. Without an API key the panel
  works by hand.
- **Open in Watabou** opens a new tab. The link carries the place's name and the choices, and
  nothing else from the wiki. The panel says so, and the name can be cleared: for a page
  the players don't know it starts empty. Then the generator invents a title.
- The dropped picture becomes the place's map in the Atlas, DM only as always. A place that
  already has a map gets its picture replaced after a confirmation.
- The choices and the seed are kept with the map in `atlas.json`, to open it again later.
- For dungeons the panel warns that story and room notes are invented, and shows how to hide
  them before exporting.

## Stage 2: regions (0.18.0)

**+ Map** gets a second choice, **From the wiki**.

1. **The AI proposes a geography.** The DM picks a region or the whole world. The AI reads the
   world bible and the pages of the places, and answers with: the width in km, the ground
   (temperate, dry, cold), the land (sea, lake, mountains, hills, wood, marsh, desert, salt
   flat, salt pans, snow) as rough outlines, the places with a mark (city, village, inn,
   tower, castle, ruin, temple, cave, camp, wreck, none), roads, paths and rivers. Each has a
   short reason, and is marked as a guess when the wiki doesn't say it. Places inside a city
   stay off the map.
2. **The DM corrects the map itself.** It is drawn at once, and again at every change: drag a
   place and its roads follow; drag a shape or its points; change a kind or a mark; add,
   remove, undo; another seed for the details; or tell the AI what to change. Without an API
   key the DM starts from an empty land and the list of places.
3. **Saved in the Atlas** when the DM says so: one picture for the DM, one for players, and
   the pins. The pictures have no names: the pins carry them, so a name follows the wiki.

Later, **Edit the land** opens the same editor, and **Add what is new** asks the AI only for
places that are not there yet. It never moves what is on the map. A pin the DM moved by hand
in the meantime wins over the old position.

**How it is drawn.** A function turns the geography and a seed into an SVG: rough outlines are
rounded, then every line is bent by the same noise, so that coasts look natural and shapes
that touch stay together. Symbols are scattered inside their outline, not too close to each
other, away from roads, rivers and places. Each shape has its own random numbers, so changing
one leaves the others alone. The browser turns the SVG into the pictures. Nothing leaves this
computer but the AI request.

**What players see.** Their picture is drawn from a geography without hidden places, without
roads, paths or rivers tied to a hidden page or leading to a hidden place, and without land
tied to a hidden page. `atlas.ts` makes it, with the same check as the pins. Saving leaves
the map DM only, as every new picture. When a place on the map becomes known or hidden, the
Atlas tells the DM that the players' picture is out of date, and redraws it on request.

**Files.** `output/maps/<map id>-land.json`, one for each drawn map, deleted with it. The AI may
read it, only in this editor; it still never reads `atlas.json` or the pictures, and an ingest
reads none of them. `AGENTS.md` will say so.

**Symbols.** The hills, mountains and trees come from Azgaar's Fantasy Map Generator (MIT):
its notice goes in `THIRD-PARTY.md`. Buildings, wreck and salt pans are ours.

## Errors

- No API key, or the AI fails: stage 1 works by hand; stage 2 says what is missing.
- The AI names a page that doesn't exist, or a place outside the map: dropped, and listed.
- A place falls in the water: the editor marks it, and the DM decides.
- The geography file can't be read: the map and its pins still work, only the editor says so.

## Testing

- Links: every generator and choice, accents and spaces in names, a cleared name.
- AI answers: unknown values, pages and shapes are refused.
- Players' geography: a hidden place, its roads and its land never appear; two pages with the
  same name follow the Atlas's rule.
- Updating never moves a place already on the map.
- By hand: each Watabou link, and a region drawn from a copy of a real campaign.

## Left to the builder

Component names, the colours and sizes of symbols, and how the editor's handles look.

## To do later: our own generator

Wanted by the DM for every environment: cities, villages, inns and houses, caves and
dungeons. The regions of stage 2 are its first piece. Watabou picks districts and rooms at random; the wiki already knows
them. Ours would put the square, the guild's palace and the inn of the wiki where they belong,
with the campaign's names and the pins already there, all on this computer.

One environment at a time, each with its own design, after the first two stages have been
used at the table. Cities come first: they gain the most.

Ideas worth knowing, from a reading of TownGeneratorOS (Watabou's city generator of 2019):
divide instead of draw; districts as cells around points, dense in the middle; walls as the
outline of the inner ones; gates where two districts meet; streets as the shortest way from
gate to square along the borders; each kind of district rates the free cells and takes the
best; blocks cut in two until they are houses; start again when the result is bad. **Its
licence is GPL-3 and this app is MIT: write ours from the ideas, never copy or translate its
code.**
