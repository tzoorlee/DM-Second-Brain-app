# Caves drawn by the app — design

Date: 2026-12-18 · Target: app 0.27.0 · Template unchanged (vault format 1) · Status: for the DM's approval

Builds on `2026-12-15-dungeons-design.md`, whose section "Caves" set the scope.

## Intent

The last generator before the pass on the look. A dungeon page that is a cave, a mine or a
den gets a map that looks dug by water or by picks, not by masons, and is explored at the
table exactly like a dungeon.

**Goals**

- The dungeon's plan with `style: 'cave'`: chambers with irregular walls, winding tunnels,
  narrows instead of doors, natural furniture.
- Made in every way a dungeon is: Generate, Draw it here, the editor, the Studio's Map tab.

**Non-goals**

- Any change to exploring, page lines, secrets, versions or what players see.
- Built and natural rooms drawn differently in one map: the style is the whole map's.
- Glades: they stay a link to Watabou.
- Restyling dungeons, or polishing caves beyond what is below: the pass on the look.

**Anti-goals**

- A secret way or chamber that shows in the players' picture as a bulge, a notch or a bend.
- A dungeon saved by 0.26.0 that draws differently after this release.

## Approaches

| | Trade-off |
|---|---|
| **1. The same layout, then a natural shape given to each room and way (chosen)** | **Chosen with the dungeons' design. The secrets' rules and the exploration hold as they are; the layout keeps a trace of its grid, which the winding hides** |
| 2. A layout of its own for caves | More natural plans; the secrets' rules written and tested twice |

The look, chosen by the DM among three mockups (2026-12-18): **A, as the dungeons** — the same
hatched rock, ink, floor colour and paper. Not ink strokes along the walls only (B), nor dark
rock (C).

## The plan

- `style`: `'built'` or `'cave'`. Nothing else changes shape; `version` stays 1.
- **Themes** belong to a style. Built: the five of today. Cave (our proposal, shown to the DM):

| Theme | What it is | Its usual rooms |
|---|---|---|
| `natural` | dug by water | cavern, lake, fungus |
| `mine` | dug for ore, worked or left | dig, storeroom, camp, collapsed |
| `lair` (the same word as today's) | a beast's or a band's den | nest, lair, cavern |
| `settled` | people live there | camp, storeroom, shrine, cavern |

- A theme that isn't of the plan's style is a fault, as an unknown theme is today.
- **New room kinds**: cavern, lake, fungus, nest, dig, camp. Every kind, old and new, is
  allowed in both styles: a shrine may stand in a cave.
- **Ways keep their kinds.** In a cave the editor calls `door` "Narrows", `corridor` "Tunnel"
  and `stairs` "Slope"; shaft and ladder stay.
- Sizes, levels and limits: as for dungeons.

## How it is drawn

- **Chambers**: an irregular closed line inside the room's own space in the layout, from
  numbers tied to the room only. No flagstones: plain floor with a few pebbles.
- **Tunnels**: the corridor's route, loosened and rounded, its width uneven, from numbers tied
  to the way only. It never strays into another room. It runs into the chamber until it meets
  its wall, so the chamber's shape never depends on which ways reach it.
- **Narrows**: the tunnel pinched where it meets each chamber, where a dungeon has its doors.
- **Secret ways**: the DM sees the secret door's mark at the wall. Players see an unbroken wall
  until it is found.
- **Stairs, shafts, ladders and furniture** stand inside the irregular line, clear of the
  openings players may see, as today.
- **Unexplored ways**: the same start of fixed length, fading out; it is the beginning of the
  tunnel as drawn later, so nothing moves when the party goes on.
- **New symbols** in the library: stalagmite, fungus, crystals, nest, mine cart, rails, timber
  prop, slope. Lakes are drawn to the chamber's shape.

The code stays in `src/app/utils/dungeon/`, with its rules: no text, no `Math.random`.

## Where the DM chooses

- **Generate**: "A cave" beside "A dungeon", on + Map, a dungeon's card, Generate again and the
  Studio; then theme, size, levels.
- **Draw it here**: the AI picks style and theme from the page. Changing a map, Make it match
  the wiki or the draft keep the style unless the DM asks for another.
- **The editor**: a Style choice above Theme. Changing it keeps rooms, ways, names and what the
  party found, and takes the new style's first theme unless the old one exists there too.

## Tests

- The players' picture with secrets unfound is the same, byte for byte, as that of the plan
  without them, over many seeds and every cave theme.
- The same plan gives the same picture; no text in it.
- No tunnel enters a room it doesn't join; furniture and stairs are inside their chamber.
- A `built` plan draws exactly as in 0.26.0.
- Then by hand: the AI on a real page, over more than one message, on a copy of a campaign.

## Rules to update

`AGENTS.md`: `src/app/utils/dungeon/` draws dungeons and caves. Changelog and version 0.27.0.

## Left to the builder

How irregular chambers and tunnels are, the symbols' drawing, each kind's furniture and the
default rooms of each theme.
