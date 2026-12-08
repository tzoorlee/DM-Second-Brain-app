# Atlas: maps and pins — design

Date: 2026-12-08 · Target: app 0.16.0 · Template unchanged (vault format 1) ·
Status: approved by the DM on 2026-12-08

## Intent

Give the DM a sense of where things are and what is going on there, to tell the story
better. A map is the way into the wiki: click a place, read what matters, narrate.

**Goals**

- See the world at a glance, and go down from a region to a city or a dungeon.
- From any place, read its current state, who is there and what happened last, without
  losing sight of the map.
- Work with a map from anywhere: Mapforge, Inkarnate, a photo of a drawing.

**Non-goals (this version)**

- Drawing or generating maps. Generation from the wiki is the next project: with Mapforge's
  code if its author gives it an open licence, otherwise with a simpler generator of ours.
- Battle maps: grids, tokens, fog of war, distances.
- Maps read or changed by the AI or by an ingest; maps inherited by a new campaign.

**Anti-goals**

- A map, a pin or a name reaching the players before the DM shows it.
- Text to keep up to date in two places.

## Decided with the DM

- Maps are for narration, not for combat.
- Approach B, from the mockups.
- Generating maps from the wiki matters too, and follows this.

## Approaches

| Where the map lives | Trade-off |
|---|---|
| A. In the place's sheet | Simplest, but small, and clicking a pin leaves the map |
| **B. Its own page, the Atlas (picked)** | **Large map with the place beside it, for preparing and playing; one more page** |
| C. Beside the plan at the table | Handy in play, cramped on a laptop, no help in preparation |

## 1. The Atlas page (`/atlas`)

- A large map with its pins on the left, the chosen place on the right. Below 900px the
  place goes under the map.
- The header has the way back, the list of maps, the DM view / Player Safe switch shared with
  the rest of the app and, in DM view, **+ Map** and **Edit**.
- Zoom in, zoom out and fit, or pinch on the trackpad around the pointer; drag to move.
- A pin whose place has a map of its own looks different, and the card has **Open its map**.
  **Up** goes back to a map that has a pin for this place.
- **Party**: one flag per campaign, put on a map by the DM. Nothing else moves it.
- It opens from the dashboard, from the table, and from the sheet of any page that has a map
  or a pin. Session notes are already kept as a draft, so leaving the table loses nothing.

## 2. The card

Read from the wiki page each time, so it follows every ingest:

1. title, type and status;
2. **Current State**;
3. **Notable Features**, **Notable Places** or **Cities and Places**;
4. **People**, **Resident NPCs** or **Inhabitants**;
5. **Last time**: the latest entry of History / Chronology, or of the page's history page;
6. in DM view, **Secrets (DM only)**;
7. **Full page**, which opens the whole sheet over the card.

Missing sections are skipped. A page with none of them shows its full text. Links in the
card open that page in the same place, and the map stays.

## 3. Adding maps and pins (DM view only)

- **+ Map**: an image (PNG, JPEG or WebP, up to 30 MB), a name, and the wiki page it is the
  map of. No page means a map of the world.
- **Edit**: click the map and pick a wiki page to add a pin; drag a pin, or move it with the
  arrow keys; remove it. Places not on this map are listed, those inside it first.
- Pins are only wiki pages. Their position is a percentage, so a new image of the same shape
  keeps them.
- The image can be replaced. Deleting a map asks first and deletes its images, never wiki
  pages.

## 4. What players see

- A new map is **DM only**. **Show to players** is a choice for each map.
- The app can't hide what is drawn in an image, and says so next to that choice. A second
  image **for players** can be added: Player Safe then uses only that one.
- Replacing an image the players can see, or removing their version, makes the map DM only
  again: a new picture is never shown by surprise.
- In Player Safe a map appears only if it is shown and the page it belongs to is visible to
  players. Its pins appear only if their pages are. The Party flag appears on those maps only.
- The server applies these rules: hidden maps, pins, names and images are never sent, and a
  hidden map answers like a missing one. Anything but an explicit `mode=dm` is player-safe.
- Switching to Player Safe clears the map and the card at once, before the new answer.

## 5. Files

- `output/maps/atlas.json`: maps (id, name, place, images, shown, pins) and the Party flag.
  Pins name pages by their wiki slug, as links do.
- `output/maps/<id>.png` and `<id>-players.png` (or `.jpg`, `.webp`).
- They stay in the campaign folder, so they move and are backed up with it.
- A pin whose page no longer exists stays, marked, in DM view, and never reaches players.
- An unreadable `atlas.json` gives an error and is never overwritten.

## 6. Safety

- Images are recognised from their content, not their name. SVG is refused: it can hold
  scripts.
- File names come from the app's ids, never from the request. Images are sent without caching.
- Uploads are raw image bodies, not forms, so another website can't post one unnoticed.

## Testing

- The rules of section 4, each with its test on the server's answer: hidden map, map of a
  hidden page, hidden pin, player image, Party flag, missing mode.
- Card sections for city, region, dungeon, place, and a page with other headings.
- Uploads: wrong type, SVG, too large. A broken `atlas.json`. A missing page.
- By hand, on a copy of "Le Saline di Vetro": a region map, a city map, a large Mapforge
  export, Player Safe while the map is open.

## Left to the builder

Pin looks, zoom steps, and the wording of notes and errors.
