# The look of regions — design

Status: approved by the DM on 2026-12-19.

Fourth and last step of the pass on the look, after `2026-12-19-city-look-design.md`.
Version 0.31.0.

## Why

The DM shows a region to tell a journey: the road, the pass, the wood, the ford. Today roads run
over lakes, rivers are threads with no bridges, mountains are one carpet of the same cones, woods
are loose dots, open land is empty, and towns are too small to find.

## Goals

- The look the DM chose among two drafts: **B, in colour**, in the same hand as the cities.
- Roads and rivers that are right every time: see below.
- Kinds of land told apart at a glance, and settlements seen first.

## Not in this step

New kinds of land, marks or lines; a choice of looks; changes to the plan's file, to the editor's
controls or to what the generator and the AI place. No names in the picture: the pins carry them.

## Approaches

The look, between A (ink on parchment) and B (colour): **B, chosen by the DM on 2026-12-19**. From
the region to the city one stays in the same world.

How to build it, the builder's call: areas, places and lines stay where the DM put them, and the
drawing is redone on them. Recolouring today's symbols would leave the carpet of mountains and the
roads in the water; a new land engine would move coasts the DM already drew.

## Roads and rivers

1. A road **goes around a lake**, along the shore on the shorter side, and never through it. The
   same along the sea. Only an end that the DM put in the water stays there.
2. Where a road or a path meets a river on land there is **one bridge**, in line with the road. Two
   roads that cross together share it.
3. Two roads that run side by side **become one** until they part.
4. A river widens toward its mouth, has no elbows, and opens into the lake or the sea.
5. **Nothing tall stands on a road, a river, a lake or a settlement**: mountains and hills keep
   clear, also of what is behind them.

## The drawing

- **Water**: smooth inked shores; the sea lighter near the coast, with a few small waves.
- **Mountains**: seven shapes, wide, with a lit and a shaded side, snow on the high ones; larger in
  the middle of a range, smaller at its edge, with a soft foot. No lone peak far from its range.
- **Hills**: soft rounded ones, in small groups. **Woods**: thick crowns, broad-leaved, fir or
  acacia with the ground. **Marsh**, **desert**, **snow** and **salt** each with its own sign. Salt
  pans stay as they are, ruined ones too, in the new colours.
- **Open land**: groups of trees and tufts of grass.
- **Settlements**: larger marks, redrawn: a walled city, a village around its tower, castle, tower,
  inn, temple, ruin, cave, camp, wreck. Cities and villages have **fields** around them, on open
  land only. A mark on the shore is drawn a little inland; its pin stays on the DM's point.

The new symbols are the app's own. Azgaar's, and their licence note, go if nothing uses them.

## Secrets

As now, the players' picture is drawn from a plan without what is hidden, as if it had never been
there: fields, bridges and the bends of a road go with the place, river or lake that made them.

## Regions saved before

They keep their picture until **Redraw**, in **Edit**, as cities do, with a `LOOK` of their own. On
a locked map the new picture is a new version, "New look", and the old one stays in History.

## Constraints

No text and no `Math.random` in the picture; the same plan gives the same picture. Plan version 1
and vault format 1 stay. The editor's outlines follow roads and shores as they are drawn. Dragging
stays smooth: the draft draws a region in about 20 ms.

## Checks

- Over every ground and coast and many seeds, generated and then edited: each rule above; no
  symbol or field in the water; every kind of land and every mark drawn.
- The players' picture equals that of a plan without its hidden places, areas and lines.
- The largest plan allowed stays quick.
- Saved before: kept, redrawn, locked, restored.
- By eye: a sheet of regions and of close-ups of bridges and shores, shown to the DM before the
  pull request. By hand on a copy of a campaign, then one reviewer on the whole branch.
