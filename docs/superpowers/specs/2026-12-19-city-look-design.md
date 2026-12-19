# The look of cities, villages and castles — design

Status: approved by the DM on 2026-12-19.

Third step of the pass on the look, after `2026-12-18-dungeon-look-design.md` and
`2026-12-19-interior-look-design.md`. Version 0.30.0.

## Why

The DM shows a city to tell a route: the gate, the bridge, the square, the temple. Today rivers,
coasts and roads are angular, bridges stand askew to their road or in pairs, paving runs out of the
walls and into the river, blocks are one mosaic of tiny houses, and the places that matter hardly
stand out.

## Goals

- The look the DM chose among two drafts: **B, in colour**.
- **Bridges that are right every time** (asked by the DM): see below.
- Districts told apart at a glance, and landmarks seen first.
- Villages and castles in the same hand.

## Not in this step

Regions (the next step), new district, landmark or land kinds, a choice of looks, changes to the
plan's file or to the editor's controls.

## Approaches

The look, between A (ink on paper, as dungeons) and B (colour): **B, chosen by the DM on
2026-12-19**. Colour says which district one is in, and goes with the buildings' look.

How to build it, the builder's call: the plan, the cells, the districts and the wall stay as they
are; streets, bridges, blocks, houses and the drawing are redone on them. Only repainting today's
shapes would leave the mosaic and the bridges; a new city engine would move every district and wall
the DM already placed.

## Bridges

A trial over 200 river towns found what goes wrong. The rules, in this order:

1. A bridge crosses the river **at a right angle**, from bank to bank, and its road enters it
   **straight**, for a short stretch on both sides. The road bends before that stretch, in a curve,
   with no elbow.
2. Roads that cross near each other **share one bridge**. Two bridges are never close together.
3. A road that only runs beside the river **stays on its bank**: no bridge, no road in the water.
4. **Nothing stands on a bridge or on its approaches**: no house, landmark, yard, tree or fountain.
   A landmark gives way to the bridge, never the other way, so a hidden place moves no bridge.
5. **No gate on the river or at a bridge's foot**: it moves along the wall, clear of the water.
6. A road is as wide as its bridge where they meet. A castle's bridge over the moat is in line with
   its gatehouse and its road.

## The drawing

- **Water**: smooth banks, an inked edge, thin lines along the shore. Nothing of the town in it but
  piers, docks and boats: squares, paving and landmarks stop at the bank. A harbour's piers start
  from the shore.
- **Streets and roads**: smooth, the main ones wider. They join where they meet. Fields, pastures
  and woods stop at a road's verge.
- **Blocks**: rows of joined houses around a courtyard or a garden, with alleys between. Roofs have
  two slopes, a ridge and a soft shadow.
- **Districts**: red roofs for market and homes, brown for crafts, small scattered roofs for the
  poor, large sheds for warehouses, villas with gardens for the rich, grey for harbour and castle.
  No slivers: a piece too thin for a house is left to the street or the garden.
- **Landmarks**: blue roofs, or grey stone, that no house has; larger, with a paved precinct for
  the great ones. The building stays over the point the DM placed, unless that is water or a bridge.
- **Walls**: paving up to the wall and not beyond. The wall opens where the river passes, with a
  tower on each side. Gates have two towers and face their road.
- **Parks**: lawns, paths, a pond, trees in groups.
- **Land around**: fields in strips with furrows, grouped with lanes between rather than a mosaic
  of cells; scattered trees, never on roads, fields or water.
- **Villages**: the same roofs, yards and kitchen gardens along curved lanes. **Castles**: the same
  walls and roofs, at their own scale.

## Secrets

As now, the players' picture is drawn from a plan without the hidden places: the same as if they
had never been there. A place changes only the houses of its own cell; streets, bridges, trees and
walls never depend on places.

## Cities saved before

They keep their picture until **Redraw**, in **Edit**, as buildings do. Pins are the plan's own
points and stay right on both pictures. On a locked map the new picture is a new version, "New
look", and the old one stays in History. A change to how the same plan is drawn raises the city's
`LOOK`.

## Constraints

No text and no `Math.random` in the picture; the same plan gives the same picture. Plan `version` 1
and vault format 1 stay. Dragging in the editor stays smooth: a large city builds and draws in
about 100 ms in the draft, and no slower than that here. Watabou by eye only, no code.

## Checks

- Over every size, water and wall, and many seeds: each bridge rule above; no house, landmark,
  paving or square in the water; nothing outside the wall that belongs inside; no slivers.
- The players' picture equals the picture of a plan without its hidden places; a new place changes
  only its own cell.
- Saved before: kept, redrawn, locked, restored.
- By eye: a sheet of bridge close-ups and one map of each kind, shown to the DM before the pull
  request. By hand on a copy of a campaign, then one reviewer on the whole branch.
