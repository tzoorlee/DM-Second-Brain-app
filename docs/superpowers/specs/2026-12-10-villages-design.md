# Village maps — design

Date: 2026-12-10 · Target: app 0.20.0 · Template unchanged (vault format 1) · Status: approved by the DM, 2026-12-10

## Intent

Same purpose as city maps (0.19.0): the DM sees where things are, to narrate them. A village
is not a small city with districts: houses gather along the roads that come in, around an
open space or a well, and what matters most is around it — the salt pans of Vetralba, the
road north to the Torre del Gabelliere, Gli Specchi to the south, the hills to the east.

In the template villages are pages of type `city` (Vetralba: "circa 400 anime"), so **Draw it
here** already shows on their card. Today it draws them as a tiny walled-or-not city with
districts.

**Goals**

- A village drawn from the wiki in a couple of minutes: roads in from the directions the wiki
  names, houses along them, an open space, the wiki's places as buildings with pins, and the
  land around: salt pans, fields, pasture, wood, docks, a mill.
- Corrected by dragging, as cities.
- The surroundings can be used by cities too (the salt pans outside Carda, real fields in
  place of the generic ones).
- Bridges drawn as one whole bridge across the river (the DM saw two broken pieces).

**Non-goals**

- Interiors (next project). Single named houses beyond the wiki's places.
- A different editor or storage for villages.

**Anti-goals**, as for cities: a hidden place or a hidden surrounding visible to players; a
name players haven't heard in Player Safe; what the DM placed moving by itself.

## Decided with the DM

- Approach A: a village is the smallest size of the city engine, with the same plan, editor,
  storage and players' rules.
- What a village map shows: the sketch agreed on 2026-12-10 — houses along the roads around
  an open space, the roads toward the places the wiki names, the surroundings, the places as
  buildings with pins.

## Approaches

| | Trade-off |
|---|---|
| **A. A village is a size of the city engine, plus surroundings (chosen)** | Reuses AI, saving, Player Safe, replacing a Watabou map; new work is the houses along roads and drawing the surroundings |
| B. A separate engine and editor | Free to fit villages, but doubles saving, rules and AI |
| C. A village as a small region | Surroundings come free, but houses are blobs, no streets or open space |

## The plan, as it changes

- `size` gains `village`, below `town`, with its own scale: the houses fill about a fifth of the
  picture's width in the middle, the surroundings the rest. The AI picks it for up to about 500
  people; the other sizes and their scales don't change.
- A village has no walls by default and usually no districts (0 to 3; a fishing quarter, a
  few farms apart). Gates are the roads in: a name, a direction, the road's page.
- New list **surroundings** (also for cities): `{ id: 'l1'…, kind, x, y, size, page, guess,
  reason }`.
  - kind: salt-pans, fields, pasture, wood, vineyard, orchard, marsh, docks, mill, quarry,
    graveyard.
  - size: small or large.
  - page: the wiki page it is part of (Gli Specchi are abandoned salt pans with a page), or
    null.
  - at most 30.
- A plan saved by 0.19.0 (no surroundings) still reads: the list defaults to empty.
- A surrounding with a page carries that page's pin, at its point: the page is not also in
  places (the surrounding is kept, the place dropped). Pins, "unplanned" pins, "Add what is new" and the pages
  that hide the map from players count surroundings' pages as they count places.
- The village profile (no districts needed, houses along the roads, "Roads in", "open space")
  follows `size === 'village'` alone. Changing the size keeps everything in the plan.

## How it is drawn

- **Village houses:** a layout of their own, along the lines of the roads (not the city's
  district cells); houses stand along the streets and the roads in,
  thicker near the open space and thinning out, each with a yard or a garden plot; a few
  apart along the roads. The open space has a well.
- **Surroundings** are drawn around their point, as large as their size allows, without
  covering the village or the roads:
  - salt pans: a grid of pale square basins;
  - fields: strips;
  - pasture: plain grass with a fence;
  - wood: trees;
  - vineyard and orchard: rows of dots;
  - marsh: reeds;
  - docks: piers on the water;
  - mill, quarry and graveyard: a small drawing.
- In a village, where there are no surroundings, generic fields stay, thinner. A city without
  surroundings is drawn exactly as in 0.19.0; one with surroundings has them over its fields.
- **Bridges:** one deck across the whole width of the river, with railings, at the street's
  crossing. River cities look different once redrawn; their players' picture is not out of
  date for it.
- A surrounding never moves by itself: where it would cover the village or a road, that part
  of it is not drawn.
- Same rules as cities: deterministic, no text, numbers tied to items.

## A library of symbols (decided with the DM)

Things that are the same everywhere are drawn once, as SVG symbols in the app's style (ink and
watercolour, seen from above), and placed, turned and scaled by the drawing:

- **Generated each time** (their shape follows the plan): houses, blocks, walls, streets, rivers,
  fields, basins.
- **In the library:** landmarks (palace, temple, inn, tower, wizard's tower, castle keep,
  warehouse, house), village things (well, mill, barn, haystack, boat), later the furniture of
  interiors (table, bed, wardrobe, chest, barrel, chair, fireplace, shelf).
- Two families: the region maps keep their side-view icons (Azgaar's, `marks.ts`); cities,
  villages and interiors use the top-down library.
- The city landmarks drawn in code today move into the library.
- A **catalogue** shows every symbol, so the DM can judge them and ask for changes.
- Symbols are ours, or from collections whose licence allows it, credited in THIRD-PARTY.md.

The library grows with the work: its base and the village symbols now, the furniture with the
interiors.


As cities: the same layout for everybody. A surrounding whose page players don't know is drawn
in their picture as the plain land around (generic fields or grass), with no gap, and its page
counts among those that hide the map until redrawn. A surrounding with no page is public:
its kind is what anyone walking by sees.

## Editor

As cities, plus a **Surroundings** list (kind, size, page, remove, add) and their handles on
the map. For a village the list headings say "Roads in" instead of "Gates and squares", and
the main square is called "the open space".

## AI

The prompt gains the village size, the surroundings and the rule: put what the wiki says
around the place (salt pans, fishing, farming…), toward where it says it is; a village has
roads in, not gates, unless the text has walls.

## Left to the builder

Exact looks of each surrounding; how houses thin out; how a surrounding keeps clear of the
village; the wording in the editor.
