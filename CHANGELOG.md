# Changelog

All notable changes to this project are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning follows [Semantic Versioning](https://semver.org/).

Versions up to 0.3.2 were released as `dashboard/` inside the
[DM-Second-Brain template](https://github.com/tzoorlee/DM-Second-Brain/blob/main/CHANGELOG.md).

## [0.40.0] - 2026-12-19

### Added

- **Monsters** at the table: search the SRD by name, in English or in Italian, by challenge and by type, and open the stat block over the plan. No AI. Use puts the monster in your notes.
- **Adapt to my world**: the AI gives an SRD monster a name, looks, behaviour and a trait of your world. Its numbers stay those of the SRD: an answer with other numbers is refused. Adapted at the table it stays in the campaign; in the World Studio, step Rules reference (SRD), it belongs to the world and all its campaigns find it. They are in `output/monsters.md`.
- Stat blocks that are damaged in the SRD files, such as the Wraith of 5.2.1, are recognised and marked.

### Changed

- The **Names and people** box at the table is now **Names, NPCs and monsters**.

## [0.39.0] - 2026-12-19

### Added

- **People ready to play**: for someone you didn't prepare, the box above the notes gives at once a person with a name, looks, a manner to act out and something they want. Use puts them in your notes; Another name and Another person change them; Ask the AI makes one to measure.
- **Prepare people**, in the World Studio under the names: the AI prepares the stock from your naming conventions, tone and style notes, never from the geography, the lore pillars or the wiki. You can correct it by hand, in `output/people.md`.

### Changed

- The **Names** box at the table is now **Names and people**.

## [0.38.2] - 2026-12-19

### Security

- The app answers only on the computer it runs on. Before, the other devices on the same network could open it too, DM secrets included, unless a firewall stopped them. Start it with `pnpm dev` or `pnpm start` as always.
- A website can no longer reach the app by pointing its own name at your computer.

## [0.38.1] - 2026-12-19

### Changed

- The ingest chat opens with a short sentence in your language, instead of the app's long instructions to the AI.
- The AI of the ingest speaks the campaign's language from its first message.
- In a campaign written in Italian, the names of a dungeon's new rooms and the line of a clue ticked at the table are in Italian. What is already saved stays as it is.
- When you say that the players already know a fact that came from the world, the AI tells you at once how it becomes public, instead of promising what the app then refuses.
- In a preparation, the AI writes in the draft what changes on the pages that exist, for the ingest to update them, instead of asking you to do it by hand.

### Fixed

- Notes not saved yet belong to their campaign: they no longer show in the others open in the same browser, and can't be saved in the wrong one.
- The boxes of the common house rules stand beside their text.
- A river that ends in a hidden lake no longer shows players where the lake is. Maps already shown keep their picture until you redraw them: the Atlas marks the ones this concerns.
- The review of an ingest no longer says that players will see a page when they will stop seeing it, or when it belongs to a world, which has no players.
- The AI is told to keep who secretly leads or belongs to a faction in the DM's part of both pages.
- Links in the text of every page can be read on the dark background.

## [0.38.0] - 2026-12-19

### Added

- **Names ready to use**: under the naming conventions, in the World Studio, the AI prepares a stock of names for each people and area, which you correct. All the campaigns of a world use it.
- **Names** at the table: three names from the stock at once, with no AI, or made to measure when you say who they are for. **Use** puts one in your notes. A name already used, or already on a page or a map, is not offered again.
- A name from the stock for the districts and gates of a drawn city.

### Changed

- In a campaign written in Italian, the rooms the app adds to a building and the title it proposes for a session are in Italian. What is already saved stays as it is.

### Fixed

- The link to every symbol, in the map editors, can be read on the dark background.

## [0.37.0] - 2026-12-19

### Added

- **The app in Italian**: pages, buttons, notices and errors. The app starts in the browser's language, and you choose Italiano or English in the campaign menu or on the first page.

The app's language is its own: campaigns keep the language they are written in, the AI goes on writing in it, and the files of a campaign are the same in either. World Studio, Ingest, one-shot, wiki, SRD and DM keep their names.

## [0.36.0] - 2026-12-19

### Added

- **News from the world**: the facts other groups brought to the world are listed in each campaign, and you accept, postpone or ignore each. A fact later than the campaign's present waits for its date.
- An accepted fact arrives with the world's page, hidden from the players. Where the page is no longer as the world gave it, the AI writes the fact in the campaign's own page, with the usual review, and the app refuses any change to what the players read.

### Changed

- Your own corrections to the world, made before or after a fact, reach the campaigns on their own, apart from the fact.
- Discarding an ingest of facts that had stopped half way puts the world's pages back as they were.

## [0.35.0] - 2026-12-19

### Added

- **Bring to the world**: the AI reads the sessions and interludes you ingested and proposes what happened as dated facts. You choose which go to the world, which wait and which stay in the campaign, and review what they change in the world's pages. A map changed in play can go with a fact, as a new version. Player characters stay in their campaign.
- **New world** asks which rules it plays by: SRD 5.2.1, SRD 5.1 or none.
- **New campaign** asks whether what happens there can become part of the world. One that stands alone, such as a one-shot, never offers it.

### Changed

- A page or a map changed in the world by what one group did no longer follows by itself in the other campaigns. Accepting those facts there comes in the next version.

## [0.34.0] - 2026-12-19

### Added

- **Campaigns in a world**: **New campaign** makes one in a world whose design is in its wiki. It starts with the world's pages and maps, all hidden from its players, and has a World Studio with only its own steps.
- **When and what changed**, a step for a campaign that takes place at another time than the world's present, or in a world with other campaigns.
- The first design ingest of a campaign in a world proposes which pages the characters know from the start, and brings the others to the campaign's time.
- **The world has changed**: a campaign follows its world by itself where that asks nothing of you, and lists the rest, page by page and map by map: keep yours, take the world's, or write it by hand.

### Removed

- **Start from the world of another campaign**: worlds take its place, and a new campaign is always set in one. Campaigns made so, and those with no world, still open.

## [0.33.0] - 2026-12-19

### Added

- **Worlds**: a world exists on its own, with its wiki, its Atlas and its World Studio, and holds its campaigns. **New world** makes one. It has no players: in Player Safe, nothing of it is shown. Making a campaign inside a world comes next.
- **Calendar**, a new step of the World Studio: era, year, weekdays, months in order and festivals, from Harptos or of your own. The fields for a date offer its months and warn of one it doesn't have, and the wiki's calendar no longer keeps the months of Harptos.
- **Places** and **Dungeons** among the topics of Worldbuilding.
- Every page says at the top which world and campaign are open.

### Changed

- The Geography step no longer asks about the calendar, which has its own step.

Campaigns made before stay as they are.

## [0.32.1] - 2026-12-19

### Added

- A city on the coast can have **a river that flows into the sea** (**Water** in the city editor): it divides the town, with its bridges, and opens the shore at its mouth.
- A region can mark a place as a **town**: houses and a belfry, with no wall around them. A city keeps its wall.

### Fixed

- A mill by a river is a water mill, on the bank, with its wheel in the stream. Elsewhere it stays a windmill.
- The road into a city with no walls could stop short of the houses: it now always reaches them.
- In a new building the stairs come up into the corridor, when there is one, and not into a bedroom.
- A temple's one small room upstairs is drawn as a bell tower, and no longer as wide as the temple.

Cities, castles and buildings saved before keep their picture until you redraw them.

## [0.32.0] - 2026-12-19

### Added

- **Map and page**, in **Edit**, for the DM only: where a map drawn by the app and its page say different things. A room the page tells players of but the map keeps secret, and the reverse; a name on the map the page never mentions. A correction opens the editor with the change made, and nothing is saved until you save it. What you ignore comes back only if the page changes on that point. On a locked map it only reports.
- **Look for what is missing**, in the same box: the AI reads the page and the map's plan, and lists what the page names and the map lacks, with the page's words. **Add it with the AI** puts it on the map for you to check.
- When a session makes a place or a person public and the recap doesn't say the PCs heard the name, the ingest asks what they call it. That becomes the page's title; the true name stays in the secrets.

### Changed

- The AI draws a castle's keep, chapel, stables and barracks also when only the castle's page names them. In a city it can add a building with no page when you ask for it. Both only from text players know, as anyone sees a building with no page.

### Fixed

- Players read a map's name even when it was only in the secrets of its page: they now read the page's title instead.

## [0.31.1] - 2026-12-19

### Fixed

- **Names on maps no longer overlap**, in the Atlas and in the editors: in a crowd some move aside, and those that end up far from their place get a line to it. Districts, gates, rooms and the Party flag count too.
- The SRD 5.1 download brought only the license. It now brings the rules: if you chose 5.1, download it again from the World Studio. A download with no rules in it is refused.
- **Explore and show** on a secret room also shows the secret way to it, when there is only one the party can have come by. With more than one, the room's card says to tick it.
- A map whose place has no pin, such as the crypts of a region, is reached from the map of the place it is in (**Also here, with no pin**), and **↑ Up** leads back.
- The page's lines on a room's card show their links, not `[[the-page|its name]]`.

## [0.31.0] - 2026-12-19

### Changed

- **A new look for regions**, in colour, by the same hand as the cities: mountains and hills with their shaded side, larger in the middle of a range; broad-leaved woods, firs on cold ground, acacias on dry ground; reeds, dunes, snowy firs; shallows along the shores; fields around cities and villages; copses and grass on open land. Larger drawings for every kind of place.
- Roads go around lakes and the sea, become one where they run side by side, and cross a river on a bridge. Rivers widen toward their mouth, end where they meet another, and no mountain or hill stands on a road, a river or a place.
- A place on the shore is drawn a little inland. Its pin stays where you put it.
- The app draws the symbols of regions itself now: Azgaar's are no longer used. Thank you, Azgaar!
- Regions drawn before keep their picture until you click **Redraw** in **Edit**. On a locked map the new picture is a new version, "New look", and the old one stays in History.
- Redrawing a region whose players' picture doesn't change no longer hides it from them, as for cities.

## [0.30.0] - 2026-12-19

### Changed

- **A new look for cities, villages and castles**, in colour: roofs with their ridge and a tone for each district, blocks of houses around courtyards, parks with trees, walls with towers and gatehouses, shadows. Strips of fields and copses fill the land around.
- **Bridges cross the river at a right angle, from bank to bank**, and the road enters them without an elbow. Streets that cross near each other share one; nothing stands on a bridge or at its foot. A castle's bridge is in line with its gatehouse.
- **Streets and roads are curved**, go straight through the gates, and keep to their bank when they run by the river.
- Landmarks have blue roofs and a spot of their own, off the streets and the water.
- **Cities drawn before keep their picture** until you click **Redraw**, in **Edit**. On a locked map the new picture is a new version, "New look", and the old one stays in History.

## [0.29.0] - 2026-12-19

### Changed

- **A new look for buildings**: stone walls, wood and stone floors in colour with a tone for each room, shadows. **A cellar has ink hatching all around it**, as dungeons do, and a stone floor. Three or four floors go on two rows when that makes them larger.
- **Rooms furnished as they are used**: tables with seats around them, pews facing the altar, beds with the head at a wall and two to a room unless it is a large one, the oven by the hearth, the anvil before the forge. Nothing stands in a wall, at a door or on the stairs, nor tall furniture before a window, and no wall runs through the stairs.
- **Names stand on the room's wall**, as in dungeons. A click anywhere in a room chooses it.
- **Buildings drawn before keep their picture** until you click **Redraw**, in **Edit**. On a locked map the new picture is a new version, "New look", and the old one stays in History.

### Fixed

- The windows of a building no longer hint at the walls of a secret room in the players' picture.

## [0.28.0] - 2026-12-18

### Changed

- **A new look for dungeons and caves**: ink hatching along the walls on bare paper, in place of solid rock. Larger rooms; round shrines, cisterns, entrances and tombs; straight corridors, with stone doors; furniture set out as the room is used: pillars and graves in rows, the altar in the middle. Near chambers of a cave open into each other. Three or four levels go on two rows, so each is larger.
- **Names stand on the room's wall**, on two lines when long, and no longer hide it. A room with no name is a dot, with its kind on hover. A click anywhere in a room chooses it.
- **Dungeons and caves drawn before keep their picture** until you click **Redraw**, in the Atlas. Until then the party's exploring can't be marked on them. What the party found is kept; on a locked map the new picture is a new version, "New look", and the old one stays in History.

### Fixed

- The symbol library (`/atlas/symbols`) scrolls.

## [0.27.0] - 2026-12-18

### Added

- **Caves drawn by the app**: a dungeon's map can now be a cave, with irregular chambers, winding tunnels, narrows in place of doors, slopes in place of stairs, and lakes. Four themes: natural, mine, lair, settled; new rooms: cavern, lake, fungus, nest, dig, camp. **Generate → A cave** makes one with no AI; **Draw it here** picks the style from the page; **Style** in the editor turns a dungeon into a cave and back, keeping rooms, ways, names and what the party found.
- Everything at the table works as for dungeons: rooms explored one by one, the page's lines for each, secrets with no trace in the players' picture until found. Dungeons already drawn stay as they are.
- Cave furniture in the symbol library: stalagmite, fungus, crystals, nest, mine cart, rails, prop, slope.

## [0.26.0] - 2026-12-15

### Added

- **Dungeons drawn by the app**: on a dungeon's card, **Draw its map → Draw it here**. The AI proposes levels, sections, rooms named as the page names them, and the ways between them (doors, corridors, stairs, shafts, ladders); secrets from the DM-only part become secret rooms and ways. The app draws every level side by side, with corridors, doors, stairs and furniture. Five themes: crypt, ruin, temple, lair, sewer. **Generate** makes one with no AI; **Make it match the wiki** and the World Studio's **Make it match the draft** work as for the other maps.
- **At the table**, a dungeon's map shows its rooms to click: beside the map, the lines of the dungeon's page that name the room, DM-only ones included. **Explore and show** marks a room explored and shows the players' picture in one click; **Name known** and **Found** for secrets.
- Players see only the rooms explored and the start of the ways out of them; a secret leaves no trace until found. What the party found is kept apart (`<id>-play.json`): it changes on a locked map and never makes a version.
- Dungeon furniture in the symbol library: sarcophagus, bones, rubble, brazier, cage, chains, pool, bedroll, campfire, shaft, ladder, portcullis, throne.

## [0.25.0] - 2026-12-10

### Added

- **Maps in the World Studio**: in *Geography and cosmology*, *Worldbuilding*, *Starting point* and every **+ Prepare**, the chat column has a **Map** menu. **+ Map** generates a region, village, town, castle or building with a name, shown large next to the draft. **Another** draws a new one; **Make it match the draft** asks the AI to fit the map to what the draft says about that name. Both are proposals: **Keep** saves, **Discard** throws away. The maps live in the Atlas, hidden from players, with no page yet.
- **Approve** on the step locks its maps. Until a session is played, **Change map** and **Finish correction** rewrite version 1 instead of adding a version to the history; after a session, changes go into the history as for any map.
- In the Atlas, a Studio map shows **no page yet** until the ingest writes its page; then the app offers to **Tie** it to the page with its name, or **Not this one**. **Edit in the Atlas ↗** opens the map with a link back to its step.

## [0.24.0] - 2026-12-10

### Added

- **Lock** a map: its pictures and plan can't change by accident. To change it, **Unlock**, edit it, and **Save version** with the date in the world and what happened; **Cancel changes** puts back the last version.
- **History** of a map, in DM view: every version with its date and reason, newest first. Click one to see how the place was; **Restore this one** makes it the current map again, as a new version. Players only see the current map.

## [0.23.0] - 2026-12-10

### Added

- **Generate**: regions, villages, towns and cities, castles and buildings drawn by the app in a few seconds, with no AI, from a few choices. From **+ Map → Generate**, from **Draw its map → Generate** on a card, or with **Generate again** in an editor. The same choices and seed give the same map.
- Places without a page, on region and city maps: drawn with no name, seen by anyone, with no pin. **Give it a page** joins one to the wiki; **+ Place without a page** adds one.
- **Make it match the wiki**: the AI fits a map to its page, giving unnamed places their pages and adding the missing ones, and names nothing the wiki doesn't name.

## [0.22.0] - 2026-12-10

### Added

- **Castles drawn in the app**: on the card of a castle's page, **Draw its map**, then choose *A castle* (or let the AI decide: it says when a page is a castle). The AI places the gate and the buildings located directly in the castle; the app draws the curtain wall with a tower at each corner, a gatehouse at each gate, the courtyard, the outbuildings along the wall and, when asked, a moat with a bridge.
- The keep and the towers inside: two new kinds of building, with cells, an armoury and barracks among the rooms. A keep with its own page, located in the castle, opens from its pin; **Up** goes back to the castle.
- Stables, barracks, a chapel and a great hall in the library of symbols.

## [0.21.0] - 2026-12-10

### Added

- **Interiors drawn in the app**: on the card of a place that is not a city, **Draw its map → Draw it here**. A tavern, a workshop (smith, farrier, carpenter, potter, weaver, baker, tanner), a house, a temple, a shop or a manor: the AI proposes the floors and rooms from the page, the app draws walls, doors, windows, stairs and furniture, with the floors side by side. Drag a room and the walls follow; it works by hand too.
- Secret rooms and floors: players' picture gives a secret room's space to its neighbour, and leaves a secret floor out. Room names stay on the map, and players see only those you mark known.
- Furniture and fittings in the library of symbols: tables, beds, hearths, barrels, a bar, an anvil, altars, shelves and more.

## [0.20.1] - 2026-12-10

### Fixed

- Roads join at their crossings, and a village's roads run into its open space, instead of cutting each other with their edges.

### Changed

- On a city's or a village's card, **Or with Watabou** is folded away: the app draws them now. Other places open Watabou as before.

## [0.20.0] - 2026-12-10

### Added

- **Villages drawn in the app**: a village is the smallest size of a city map. Houses stand along the roads in, around an open space with a well, with yards and a few farms apart.
- **Land around** villages and cities: salt pans, fields, pasture, wood, vineyard, orchard, marsh, docks, a mill, a quarry, a graveyard. The AI places them where the wiki says; one with a page carries its pin, and players see plain land where that page is hidden.
- A library of symbols drawn once, seen from above, with a catalogue: palace, temple, inn, tower, wizard's tower, keep, warehouse, house, well, mill, barn, haystack, boat, quarry, graveyard. Places can now be drawn as a wizard's tower or a keep.

### Changed

- Bridges are one whole deck across the river, with railings.

## [0.19.0] - 2026-12-10

### Added

- **Cities drawn in the app**: on a city's card, **Draw its map → Draw it here**. The AI places the square, the districts, the gates and the places of the wiki; the app builds walls, streets and houses around them, in the same watercolour as region maps. Drag what is wrong and the city follows. It works by hand too, without an API key.
- District and gate names stay on the map, and players see only those you mark **Known to players**. Their picture has ordinary houses where a hidden place stands.
- A city that has a picture already keeps its pins when it is drawn again here.

## [0.18.0] - 2026-12-09

### Added

- **Maps drawn from the wiki**: in the Atlas, **+ Map → From the wiki** draws a region or the whole world. The AI proposes the land with its reasons, and you correct it on the map: places, coasts, woods, roads and rivers. It works by hand too, without an API key.
- Players get their own picture, drawn without hidden places and what leads to them. The Atlas says when it is out of date and redraws it.
- **Add what is new** puts the places of the last ingests on the map and moves nothing else.

## [0.17.0] - 2026-12-09

### Added

- **Draw its map**, on a place's card in the Atlas: opens the right [Watabou generator](https://watabou.github.io) already filled in (city, village, inn or house, cave, dungeon), then takes the exported picture as the place's map. The AI can suggest the choices from the wiki page. The map keeps its choices and seed, for the DM only.

## [0.16.0] - 2026-12-08

### Added

- **Atlas** (`/atlas`): your maps, with pins that open wiki pages beside them. A place shows its current state, what is notable, who is there, the latest event and the secrets, always read from the wiki. Go down from a region to a city and back up, zoom, and move the Party flag.
- Maps are pictures from any map maker, kept in `output/maps/`. Each is for the DM only until shown to the players, who can have a version of their own.

## [0.15.2] - 2026-12-08

### Fixed

- An interlude drafted from a front gets a short title from the AI instead of the whole sign. Without one, the app shortens the sign.

## [0.15.1] - 2026-12-08

### Changed

- The AI suggests an off-screen move for a front the characters left alone for a whole session, even if little time passed in the world.

### Fixed

- **Check first** no longer lists every page whose Secrets were reworded or shortened: only those where a secret is now told in the public text.
- Stopping a front no longer leaves the Fronts step blocked by contradictions about its old signs, and an overtaken front is only a warning.
- The AI no longer adds "To decide" lines to a front, which the app read as signs.
- A leftover clue reused by the AI no longer gets "(session 3)" at its end, which made the app see it as a new clue.
- In long ingests the agent reads a page again before rewriting it, instead of writing from memory.

## [0.15.0] - 2026-12-08

### Added

- Session review: **Check first** lists the few pages worth a look (now visible to players, text that left the Secrets, a new status) with the reason; the others are folded.
- An empty World Studio chat shows questions to start from.

### Changed

- The ingest agent asks only the questions that change the wiki in a way that matters, usually up to three, after any contradiction with it. It settles the rest cautiously and lists it under "Unless you say otherwise". Its summary is short.
- "Where we left off" shows each front's next sign, with the goal and the other signs folded, and the suggestions on top.
- A front's sign is one single fact. After a session the AI suggests ticking it when its heart came true, even if the characters repaired the damage.
- Formatting is shown in the chats and the ingest summary.
- Design ingest writes the world's own calendar, when the world describes one.

### Fixed

- The ingest chat's answer field is no longer squeezed by the token count.
- The name given to a new campaign is filled in Basics.
- Numbered lists keep the numbers as written.
- The ingest agent finds the material by its path, and copies quotes exactly.

## [0.14.1] - 2026-12-08

### Fixed

- Design ingest no longer shows the DM's plans in Player Safe. New events, adventures and quests stay hidden until they are played, plans and notes to the DM go under "Secrets (DM only)", and the review marks the pages players will see. **If you ingested your world with an earlier version, check it in Player Safe**: later ingests clean only the pages they touch.
- Leftover clues that a later plan words differently are listed apart, as probably covered, instead of coming back as new. The AI copies a reused clue word for word.
- The World Studio follows the language and setting chosen in Basics before that step is approved. The fields of Basics and House rules are saved as you leave them.
- Minor warnings no longer stop a step or plan from being saved, what you chose to keep is not reported again, and homebrew worlds are not compared with published lore.

## [0.14.0] - 2026-12-08

### Added

- Interlude ingest in the app, from the World Studio, the Ingest page and "Where we left off". Hidden facts stay out of public pages, and the review marks the pages where what players see changes.
- Interludes written by hand with a wrong name or frontmatter are listed with what to fix.

### Fixed

- The log line of an interlude no longer makes the session it follows look ingested. If you ingested interludes from a terminal, check the Ingest page for sessions that were skipped.
- A hidden page with invalid frontmatter could become visible in Player Safe after another page changed. It is now never shown until it is fixed.
- A page's title is never taken from its DM-only section.
- Renaming or deleting a file while its ingest is open no longer blocks every other ingest.

## [0.13.0] - 2026-12-08

### Added

- World Studio step **Hook and truths**: the campaign's pitch for the players, in the world bible's new `## Campaign Hook` and `## Campaign Truths` sections, with **Copy for the players**.
- World Studio step **Fronts**: the forces that move on their own, with a goal and signs, in `output/fronts.md`.
- Fronts in "Where we left off". After new recaps the AI suggests how they moved; accepting a sign that came true off-screen drafts its interlude.

### Changed

- The Summary is now step 11. Steps already done stay done.

### Fixed

- The AI no longer takes back what it read in a wiki page that was not sent again with the next message.

## [0.12.0] - 2026-12-08

### Added

- **+ Session** in the World Studio: a short plan for the next session, in `output/session-NN-plan.md`, available before the first session too. "Where we left off" is compiled from the campaign's files; the AI can search and read the wiki and the recaps.
- **At the table** (`/table`): the plan, the notes and a wiki search on one screen. Ticking a clue adds it to the notes.
- Session ingest receives what came out of the plan (revealed clues, locations, NPCs, monsters, rewards) as reference.

### Changed

- Player Safe lasts for the browser tab, through reloads and between the dashboard and the table.
- Session notes stay in sync between tabs.

### Fixed

- World Studio chat: the second message of a conversation no longer fails with "Invalid `signature` in `thinking` block".
- A page still loading when you switch to Player Safe no longer shows its secrets.

## [0.11.2] - 2026-10-19

### Fixed

- Design ingest:
  - a second Prepare of the same day and title (`…-2.md`) is queued after the original, and `-2` before `-10`;
  - the agent's instructions no longer speak of a "recap" for design;
  - the `append_log` example now shows both the session and the design format;
  - session ingests left open by 0.10 keep the `| session-NN]` log rule, so apply doesn't add a second log line.

## [0.11.1] - 2026-10-19

### Fixed

- A campaign made from the world of another no longer copies the old campaign's dated design files (`raw/worldbuilding/YYYY-MM-DD-…`). They were made for the old campaign's play and are already in its wiki, which arrives as history; copied, they blocked the new campaign's design queue.

## [0.11.0] - 2026-10-19

### Added

- **Design ingest** on the ingest page, next to sessions:
  - the initial design (every undated file of `raw/worldbuilding/`);
  - each dated design file (`YYYY-MM-DD-<slug>.md`, the Studio's + Prepare), in date order.
- The agent follows the template's DESIGN INGEST. New pages must be `prepared` with `first_seen: design`, and contradictions with `established` pages are flagged, not written.
- Sessions and design have separate queues; one ingest is open at a time.
- Links from the World Studio: **Ingest in the app** in the summary step, and **Ingest it now** for a written + Prepare.
- Without credentials, the page shows the terminal command for the selected source.

### Changed

- `GET /api/ingest` returns `sources` (each with its kind, files, status and terminal command) instead of `sessions`.
- `GET /api/ingest/:id/recap` is now `/source`.
- Ingest links use `?source=`; `?session=` still works.
- The campaign menu's "Ingest sessions" is now "Ingest".

## [0.10.1] - 2026-10-19

### Fixed

- Session ingest:
  - a one-word answer such as "go" or "vai" no longer counts as Proceed: only "proceed" or "procedi" does;
  - **Apply approved** is disabled while it runs, so a double click no longer shows a conflict after a successful apply;
  - a review request that arrives while an apply runs can no longer reopen the ingest;
  - the agent's `list_pages` now includes `index.md` and `log.md`;
  - after a reload, the chat no longer shows refused writes as "✎ path";
  - fewer false conflicts: a page the agent reads again counts as seen with your edits. The agent must also read an existing page before rewriting it;
  - moving a page back where it was undoes the move instead of being refused.

## [0.10.0] - 2026-10-19

### Added

- **Session ingest** (`/ingest`): an AI agent (Claude Sonnet 5.5, `INGEST_MODEL`) turns a session recap into wiki changes following the campaign's `CLAUDE.md` and `TEMPLATES.md`. It discusses the session first, then stages every change; you review each page as a diff, approve, reject or ask for changes, and apply. The wiki is written only on apply, with a conflict check for pages you edited meanwhile and a warning for links to rejected pages.
- Pages are checked before staging: valid frontmatter with a `type`, and DM-only text under exactly `## Secrets (DM only)`.
- Campaigns without `TEMPLATES.md` (made before template 0.5.0) use the pinned template release's, downloaded once into `.dm-second-brain/`.
- "Ingest it now" after saving a recap; **Ingest sessions** in the campaign menu.

## [0.9.0] - 2026-10-18

### Added

- **New campaign from the world of another**: "Start from: The world of …" in the new-campaign form. The world (world bible with the new name, setting, SRD, worldbuilding, and optionally the house rules) is copied; the old wiki becomes history in `raw/setting/from-<id>/`; sessions, interludes and the old campaign stay as they are.
- **Inherited world** step at the top of the World Studio for such campaigns: when the new campaign takes place and what changed, with the inherited history in the AI's context. The steps the copy already covers start approved; the summary adds the command to ingest the inherited history.
- `POST /api/campaigns` accepts `from` and `copyHouseRules`.

## [0.8.0] - 2026-10-18

### Added

- **+ Prepare** and **+ Interlude** in the World Studio, once the campaign has a session: new design in a dated `raw/worldbuilding/` file, or what happened off-screen in `raw/interludes/` (with `date_in_world` and `after_session`). Each shows draft / written / ingested, the command for the agent's ingest, and becomes read-only once the agent has ingested it.
- Written interludes are part of the AI's context, as history.

### Changed

- The nine steps use Claude Opus 5.5 (`STUDIO_MODEL`); Prepare and Interlude use Claude Sonnet 5.5 (`STUDIO_PREP_MODEL`).

### Fixed

- The Studio chat could reload the page in recent browsers (an effect returned a promise), losing the answer being written.

## [0.7.0] - 2026-10-18

### Added

- **World Studio** (`/studio`): build the world in nine steps, each a chat with an AI partner (Claude Opus 5) next to a live draft. The AI proposes edits you accept or reject and reports contradictions with earlier steps, the wiki and published lore; approving a step runs a coherence check and writes the draft to `raw/`.
- Step 1 form for the campaign basics (name, language, starting level, start date, homebrew / published / mixed setting); it also sets `CLAUDE.md`'s language and campaign name.
- House-rules checklist with common variants.
- **SRD download**: SRD 5.1 or 5.2.1 into `raw/srd/`, pinned markdown conversions (CC-BY-4.0) with an `ATTRIBUTION.md`.
- "Keep as deviation" adds a published-lore warning to the world-bible's deviations.
- World Studio in the campaign menu, and an offer to open it after creating a campaign.

### Changed

- New campaigns use template `v0.6.0` (interludes, setting reference, world-bible Campaign and Setting sections).

## [0.6.1] - 2026-10-18

### Changed

- New campaigns use template `v0.5.1` (clearer rules in `TEMPLATES.md` and `CLAUDE.md`; vault format still 1).

## [0.6.0] - 2026-10-18

### Added

- **Every link field on the entity sheet**: location, region, faction, owner, deity, quest giver, adventure, the secret's subjects and the history pages, shown by the linked page's title. Plain fields too: player, domains, symbol, SRD monster, an event's date and session. Empty fields are not shown.
- **Linked from**: the pages that point to the open one, grouped by type, with the field they use.
- **Quest dependencies**: the quests a quest requires (✓ when completed) and the ones it unlocks. An adventure lists its quests with their status.
- Labels and colors for the template's new types: adventure, deity, creature, lore.

### Changed

- **New campaigns use template `v0.5.0`** and get its `TEMPLATES.md`, the rules for every page type. Vault format is still 1.
- A `[[slug]]` written without a shown name displays the page's title.

### Security

- In Player Safe, link fields, Linked from and dependencies leave out hidden pages, and links inside DM-only sections don't count.

## [0.5.1] - 2026-10-18

### Changed

- **Campaign menu** redesigned: it looks like a selector, lists every campaign with its folder name and a ✓ on the open one, and adds a **New campaign** shortcut next to **Manage campaigns…**.

### Fixed

- A campaign with a broken `dm-second-brain.json` now says so, instead of asking to update the app.
- Campaign folders reached through a symlink are listed.
- Names in other scripts ("Дракон", "龍") create `campaign`, `campaign-2`, ... instead of failing. Line breaks in a name become spaces.
- `.active-campaign.json` is written in one step, so it is never read half-written.
- Opening an unknown campaign answers `404` instead of `400`.
- The template download stops at 20 MB.
- The setup screen no longer runs a search, which left a `503` in the browser console.

## [0.5.0] - 2026-10-18

### Added

- **Campaigns folder.** Set `CAMPAIGNS_DIR` to a folder of campaigns: the setup screen lists them and opens the one you pick. The choice is saved in `.active-campaign.json` and holds for the whole app.
- **New campaign** from the setup screen: the app downloads the template release it supports (`v0.4.0`) from GitHub, keeps only what a campaign needs, and opens it.
- **Campaign menu** on the campaign's name in the wiki panel, to switch campaign or manage them.
- `GET /api/campaigns`, `POST /api/campaigns` and `POST /api/campaigns/active`. They take campaign ids, never paths.
- Tests with Vitest (`pnpm test`).

### Changed

- `VAULT_PATH` still opens a single campaign and wins over `CAMPAIGNS_DIR`.
- `VAULT_PATH` and `CAMPAIGNS_DIR` accept paths starting with `~/`.

## [0.4.0] - 2026-10-18

### Changed

- **The app has its own repository.** It moved out of the template, with its history. The template keeps the agent rules, the folder structure and the example campaign.
- `VAULT_PATH` is now required: the app no longer reads the folder above itself. Without a valid campaign, a setup screen explains how to point the app at one.
- The package is named `dm-second-brain-app`.

### Added

- **Vault format check.** The app reads `dm-second-brain.json` at the campaign root and supports format 1. A campaign without the file is treated as format 1 and gets a notice. An unknown format is refused, so its secrets are never shown by mistake.
- `GET /api/vault` reports whether the campaign can be opened. The other endpoints answer `503` with a clear message when it can't.

### Security

- Saving a session recap no longer returns the file's absolute path.
