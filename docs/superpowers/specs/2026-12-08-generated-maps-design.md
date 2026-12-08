# Maps generated from the world — design

Date: 2026-12-08 · Target: app 0.17.0 (places) and 0.18.0 (regions) · Template unchanged
(vault format 1) · Status: approved by the DM on
2026-12-09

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

- Azgaar draws the regions, Watabou the single places.
- Start from our own world, not from a random one.
- A home-made generator for every environment stays on the to-do list (see the end).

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
| **A. Drive a fixed copy of Azgaar with our data (proposed)** | **Our places, our coast; its look needs tuning; about 30 MB to download once** |
| B. Link to Watabou Realm | Lovely at once, but not our world |
| C. Draw it ourselves | Full control and small, but months to look as good |
| D. Import maps made by hand in Azgaar | Simple, but the DM does all the work |

A was tried on 2026-12-08: sea to the south, a mountain range with a pass, a village, an inn
and a city at given points, and a road that found the pass by itself.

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

1. **The geography.** The DM picks a region or the whole world. The AI reads its places and
   proposes: the size in km, the climate, the land (sea, lakes, rivers, mountains, hills,
   woods, marshes, deserts as simple shapes), where each place is, with a short reason
   ("a day's walk from Vetralba, beyond the hills"), and the roads.
2. **The DM corrects it** on a plain sketch: drag places and shapes, read the reasons, add or
   remove a road, or tell the AI what to change. What the wiki doesn't say is marked as a
   guess. Nothing is drawn before the DM approves.
3. **Azgaar draws it** inside the app, without its windows. The DM sees the result and can
   try another seed: coast and hills change in detail, places don't move.
4. **Saved in the Atlas**: one picture for the DM, one for players, and the pins. The picture
   has no names: the pins carry them, so a name changes with the wiki.

Later, **Update from the wiki** on that map places only what is new. Places already there
move only if the DM drags them.

**What players see.** Their picture is drawn from a geography with no hidden places, no roads
to them and no land shapes tied to a hidden page. `atlas.ts` makes that list, with the same
check as the pins. A new picture leaves the map DM only, as today. When a place on the map
becomes known or hidden, the Atlas tells the DM that the players' picture is out of date.

**The copy of Azgaar.** A fixed version, built by us without its statistics and offline
worker, published as a release file with its licence. The app downloads it the first time,
checks its SHA-256 and serves it from this computer. So the names of the world stay here,
the same seed keeps giving the same map, and the app's repository stays small.

**Files.** `output/maps/geography.json`, one entry per generated map. The AI may read that
file, only to add places; it still never reads `atlas.json` or the pictures, and an ingest
reads none of them. `AGENTS.md` will say so.

## First step of stage 2: does it look good?

Before building the rest, a throwaway trial tunes Azgaar for a small region: gentle hills
instead of snowy peaks, larger icons, woods, marshes, rivers where we want them, and one of
its styles. The DM looks at two or three versions of the same region. If none is good enough
we stop and choose again between B, C and D, with stage 1 already useful.

## Errors

- No API key, or the AI fails: stage 1 works by hand; stage 2 says what is missing.
- The AI names a page that doesn't exist, or a place outside the map: dropped, and listed.
- A place falls in the sea: moved to the nearest land on the sketch, and marked.
- Azgaar's download or drawing fails: the geography is kept, and the DM can retry.

## Testing

- Links: every generator and choice, accents and spaces in names, a cleared name.
- AI answers: unknown values, pages and shapes are refused.
- Players' geography: a hidden place, its roads and its land never appear; two pages with the
  same name follow the Atlas's rule.
- Updating never moves a place already on the map.
- By hand: each Watabou link, and a region drawn from a copy of a real campaign.

## Left to the builder

Component names, the exact shape format, how the sketch is drawn, and how Azgaar's page is
driven, as long as it stays on this computer.

## To do later: our own generator

Wanted by the DM for every environment: cities, villages, inns and houses, caves, dungeons,
and in the end regions. Watabou picks districts and rooms at random; the wiki already knows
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
