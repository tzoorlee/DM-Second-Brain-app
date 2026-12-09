# Procedural map generator — design

## Intent

Fabio wants **variety**: at the table he improvises ("a tavern on the road", "the castle the
players just saw") and needs a map at once, different each time, without writing a page or
waiting for the AI. When he builds the world, fidelity to what he wrote matters: the AI stays,
as an optional layer on top of a generated map.

This is the first of three projects, in this order:

1. **The generator** (this document).
2. Maps locked after they are decided, with a dated history of the story's changes ("on day X
   the smith died, the workshop became a bakery"): the Atlas shows the latest version and the
   whole history.
3. Maps in the World Studio: drawn next to the text while writing geography, cities and
   buildings, locked when the step is approved, tied to their wiki pages once the ingest
   creates them (approach A: they live in the Atlas from the start).

Project 1 must not close doors on 2 and 3: a generated map can exist without a wiki page.

## Goals

- **Generate** a region, a village, a town or city (small, medium, large), a castle or a
  building (every interior kind) from a few choices and a seed, with no AI and no network.
- **Another** gives a new seed and a visibly different map; the same seed and choices always
  give the same map.
- Reachable **without a page** (Atlas, **+ Map**) and **from a place's card** (in place of
  **Start by hand**, using what the card knows: its type, and for a building the kind chosen
  in *It is*).
- The result opens in the editors that exist (region, city, building) and is saved as any
  other map.
- **Make it match the wiki**: on a generated map that has a page, one button asks the AI to
  change the plan to fit the page, keeping what it can. Optional; without credentials the
  generator works fully.

## Non-goals

- No name generator: districts, gates and anonymous places stay unnamed until the DM writes a
  name. (A name generator is on the roadmap, separately.)
- No locking or history (project 2), no Studio integration (project 3).
- No new drawing styles: the generator writes plans; the existing builders draw them.
- No dungeons or caves (Watabou until then).

## Anti-goals

- Copying or translating TownGeneratorOS or any Watabou code (GPL-3; this app is MIT).
  Watabou is a reference for the look, by eye only.
- `Math.random` or text in pictures: generation is seeded (`random(seed, …)` from
  `city/geometry.ts`), and pictures carry no text, as AGENTS.md requires.
- A generated map that leaks anything to players: generated content has no secrets, but the
  DM's later edits follow the existing rules in `atlas.ts`.
- Variety that is noise: every rule must make sense for the kind (a port town has docks and
  warehouses; a smith has a forge).

## Constraints

- Plans are the saved format (`<id>-land.json`, `<id>-city.json`, `<id>-interior.json`).
  Plans saved before this change must parse, draw and key exactly as before.
- Generation is pure: `(choices, seed) → plan`, in `src/app/utils/generate/`, testable in the
  Vitest node environment.
- The UI stays in English; the conversation with Fabio is Italian.
- `pnpm test`, `pnpm lint`, `pnpm build` before the PR; the AI layer tried with the real model
  over more than one message.

## Approaches

Decided in conversation:

- **Mixed system** (chosen): a procedural generator as the base, the AI as an optional layer
  ("make it match the wiki"). Rejected: AI only (no variety on demand, slow, costs, needs a
  key); keyword parsing of pages without AI (language-dependent, misses directions and
  negations, mixes DM secrets with what is visible).
- **Where Studio maps live: A**, in the Atlas from the start (project 3); this is why the
  generator must produce maps with no page.

For the generator itself, one sensible way: rule tables per kind, driven by the seed, writing
the existing plan formats. The builders already turn plans into pictures deterministically.

## The design

### Choices before generating

```
Generate a map
  What      [ City ▾ ]   region · village · town or city · castle · building
  Size      [ medium ▾ ] (town or city: town, small, medium, large; building: small, medium, large)
  Details   only what makes sense for the kind:
            region: ground (temperate, dry, cold), coast yes/no
            city/village: water (none, river, coast), walls (city only)
            castle: moat (any, yes, no)
            building: kind (tavern, workshop + craft, house, temple, shop, manor, keep, tower)
            [ Generate ]  [ Another ]
```

"Any" choices are drawn from the seed. **Another** keeps the choices and takes a new seed.

### What each generator writes

- **Region** (`Geography`): ground, km; areas (hills, mountains, woods, lakes, marsh, the sea
  on a coast) placed as blobs; rivers from high ground to the sea or a lake; roads between
  settlements; a few **anonymous settlements** (marks: city, village, inn, castle, ruin…).
- **Village / town / city** (`CityPlan`): the size; squares; districts of sensible kinds for
  the size and the water (harbour and warehouses on a coast, a castle district in a large
  walled city, poor quarters outside the walls…); gates on the walls toward roads; the land
  around (fields, pasture, wood, mill, graveyard, docks…); a few **anonymous landmarks**
  (a temple, an inn, a warehouse…).
- **Castle** (`CityPlan`, size `castle`): one gate (sometimes a postern), moat per choice or
  seed, and **anonymous buildings** in the courtyard: a keep, and some of hall, chapel,
  stables, barracks, a tower, stores.
- **Building** (`InteriorPlan`): floors and rooms from rule tables per kind and size, with
  variants: rooms the kind always has, rooms it often has (drawn from the seed), sometimes an
  extra floor (a cellar, an attic). Room positions vary with the seed within sensible zones
  (the kitchen behind the common room, the shop floor on the street).

### Anonymous places (format change)

Today a place on a region or a city map is a wiki page. A generated map needs things drawn
**with no page**: a settlement mark, a temple, a castle's chapel. Proposed (my call):

- `Place.page` (region) and `CityPlace.page` (city, castle) become `string | null`. An
  anonymous place is drawn as its mark or landmark, has no pin, no name, and is always visible
  to players (there is no page to hide).
- In the editors it shows as "An inn (no page)", movable and removable; the DM can give it a
  page later (choose one from the wiki), which turns it into an ordinary place. This is also
  how maps made before their pages (project 3) will bind to them.
- Plans saved before have only pages: they parse, draw and key as before.
- `atlas.ts` keeps every check: pins and hidden places skip anonymous ones.
- **Roads in a region** (my call): an anonymous region place gets an optional `id` (`p1`, `p2`…,
  present only on anonymous places, so saved lands keep their keys). A line's `from` and `to`
  name a page or such an id; roads follow anonymous settlements when they move. When the DM
  gives a settlement a page, its lines are rewritten from the id to the page, and the id goes.
  Removing an anonymous settlement removes its id from the lines' ends, as for a page today.

### Where it is reached

- **Atlas, + Map**: a third way beside the picture and Watabou: **Generate**. The map is saved
  with no place, as any map can be today, and named by the DM.
- **A place's card, Draw its map**: **Start by hand** becomes **Generate**, which opens the same
  Generate panel with the choices pre-set from what the card knows, never by asking the AI
  (my call): a city page → town or city; *It is → A castle* → castle; otherwise a building,
  whose kind the DM picks in the panel (default tavern). **Draw it here** (AI from the wiki)
  stays as it is.
- **Starting empty** stays possible (my call): a small **Start empty** link in the Generate
  panel, and the **Start by hand** offered when the AI says a page is not a building stays.
- In the editors, **Other details** keeps its meaning (same plan, new seed for the builder's
  own details); a new **Generate again** opens the Generate panel with the choices read from
  the plan itself (kind, size, water, walls, moat are all in it) and replaces the plan with a
  new one, after a confirmation when it differs from the saved plan.
- **Nothing marks a map as generated** (my call): no new field is saved. A generated map is a
  plan like any other, so **Generate again** and **Make it match the wiki** are offered on
  every map the app draws (the latter only when the map has a page).

### Make it match the wiki

On a map whose page is known, a button sends the plan to the existing AI change path
("change it as the DM asks") with a fixed request: fit the plan to the page and the places
inside it, keep what doesn't contradict them. What it may change (my call):

- give anonymous places the pages they match; the rest stay anonymous;
- add the pages inside the place that are not on the map, as the AI does today;
- move or remove what the page contradicts (a river the text doesn't have, a missing moat);
- name districts and gates only with names the text gives; never invent one (the prompt's
  "invent the others" rule is turned off for this request).

The three AI paths learn that a place may have no page: they see anonymous places as
`{ page: null, mark/landmark, x, y }`, and their answer checks accept them.

### Tests

- Same choices and seed → identical plan; across 50 seeds, plans differ (districts, rooms,
  areas), and every one parses with the existing schemas, builds and draws with no throw, no
  `NaN`, no text.
- Rules hold: a coast city has harbour or warehouses; a walled city has gates on its wall; a
  workshop of a craft has that craft's room; a keep has a cellar; no generated room is cramped
  in the default sizes.
- Anonymous places: drawn for DM and players alike, no pin, old plans' keys unchanged, a
  hidden page next to an anonymous place still leaves no trace.
- No `Math.random` in `src/app/utils/generate/` (a test reads the source, as for the other
  drawing folders, if one exists; else added).

## Left to the builder

- The exact rule tables (how many districts per size, room probabilities), within the
  constraints above; tuned by looking at rendered samples.
- How the region generator shapes areas and rivers, as long as rivers run downhill to water
  and nothing leaves the map's −20…120 range.
- Component layout of the Generate panel, following the existing panels' style.
