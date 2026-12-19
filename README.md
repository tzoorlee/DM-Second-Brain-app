# DM-Second-Brain App

![version](https://img.shields.io/badge/version-0.40.0-blue)
![vault format](https://img.shields.io/badge/vault%20format-1-purple)

A local companion app for campaigns built with the
[**DM-Second-Brain** template](https://github.com/tzoorlee/DM-Second-Brain), the
LLM-maintained wiki for D&D 5e campaigns, in English and Italian. With it you:

- build a [world](#worlds) and the campaigns set in it, with an AI partner in the
  [World Studio](#world-studio);
- prepare each session, and play it with the wiki, the plan and your notes
  [at the table](#session-plan-and-the-table);
- turn your recaps into wiki pages with the [ingest](#ingest-sessions-interludes-and-design), which you
  review page by page;
- draw and show maps in the [Atlas](#atlas).

It keeps the DM's secrets off the screen you share with the players. The AI is optional.

> [!WARNING]
> This app is designed for **local use only** (`localhost`). It has no authentication,
> so **do not deploy it or expose it to the web**. `pnpm dev` and `pnpm start` answer only on the
> computer they run on, at `localhost` or `127.0.0.1`.

## Getting started

You need Node.js 20.9 or newer (22.12 or newer to run the tests) and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/tzoorlee/DM-Second-Brain-app.git
cd DM-Second-Brain-app
pnpm install
cp .env.example .env.local
# edit .env.local and set CAMPAIGNS_DIR (or VAULT_PATH)
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). If the settings are missing or wrong,
the app shows a setup screen that explains what to fix.

If port 3000 is taken, run `pnpm dev -p 3100`. Keep to the same port: the browser stores
unsaved session notes separately for each address.

### Language

The app speaks Italian and English. It starts in your browser's language: change it in the campaign
menu, or on the first page. It is the language of the app only: each campaign keeps its own, set in
its World Studio, and the AI writes in that one.

The files of a campaign are the same with either language, so what the app itself writes in them stays
in the language of the campaign, if that is Italian, or in English: a session's first title (`Sessione 02 — Senza
titolo`) and the names of the rooms in a building (`Cucina`). The headings the app reads are always in English.
This README uses the English names of buttons and pages.

### Campaigns folder

Set `CAMPAIGNS_DIR` to a folder that holds your campaigns, one subfolder each. It can
start empty:

```bash
CAMPAIGNS_DIR=~/campaigns
```

The app lists every subfolder that has a `wiki/` folder and a lowercase name made of
letters, numbers and dashes (`my-campaign`); a symlink to a campaign folder counts too.
Pick one to open it; the choice is saved in
`CAMPAIGNS_DIR/.active-campaign.json`, so the app reopens it next time, for every
browser. Switch campaign from the menu on the campaign's name, at the top of the wiki
panel; it also has shortcuts to create a campaign and to manage them.

**New campaign** creates a subfolder from the
[template](https://github.com/tzoorlee/DM-Second-Brain): the app downloads the template
release it is built for (currently `v0.6.0`) from GitHub, so it needs an internet
connection. The new campaign gets the template's `CLAUDE.md`, `wiki/`, `raw/`, `output/`,
`TEMPLATES.md`, `dm-second-brain.json` and `.gitignore`, and is opened right away. The folder name comes
from the campaign name; names in other scripts (say "Дракон") get `campaign`,
`campaign-2`, ... and keep their title. To version it, run
`git init` inside it and keep the repository private: `secrets/` is not ignored.

### Worlds

A world exists on its own, before any campaign. **New world**, in the same menu, makes a folder
with the world's vault in `world/` and room for its campaigns in `campaigns/`:

```
valdombra/
  dm-second-brain-world.json
  world/        a vault like a campaign's: raw/, wiki/, output/maps/
  campaigns/    one folder for each campaign of the world
```

Open a world from the menu or the list to see its wiki, its Atlas and its
[World Studio](#world-studio), which has only the steps that belong to a world. A world has no
players, sessions or table: in Player Safe nothing of it is shown. Every page says at the top what
is open, such as `Valdombra › Le brume`.

Campaigns made before worlds stay as they are, and still open. Any text editor, Obsidian included,
can open these folders; none is needed.

### A campaign in a world

A new campaign is always set in a world. Once the design of the world is in its wiki, choose **New
campaign** and the world. The campaign is a whole vault of its own, in `campaigns/<id>/`, and starts
with the world's pages, maps, calendar, SRD, language and house rules (if the world has any). The
players know none of it: every page has `pg_known: false`, no map is shown, no name on a map is
marked known. What its players find out, and what happens at the table, stays in that campaign, so
two groups can play in the same world.

Its World Studio has only the campaign's own steps: basics, house rules, the starting point, the hook
and truths, the fronts and the summary. When the campaign doesn't take place in the world's present, or
the world has other campaigns, there is one more, **When and what changed**. The first design ingest
proposes which pages of the world the characters know from the start, and brings the others to the time
of the campaign. The AI here reads the world but can't change it: to change the world for everyone, open
the world.

### The world has changed

Only you change a world, in the world itself. When you open one of its campaigns, in DM view, the app
brings in what asks you nothing, and lists the rest under **The world has changed**:

| In the campaign | What happens |
|---|---|
| New in the world | It arrives, hidden from the players |
| A page or map never changed here, unknown to the players | It follows the world by itself |
| A page the players can read | You choose: **Keep mine** or **Take the world's** |
| A page or map changed here: in play, by hand, shown, explored | The same, or write the page by hand |
| Removed here | It comes back only if you say so |
| Removed from the world | It stays |

An answer holds until the world changes that page again. Taking the world's map adds a version, so
yours stays in its History. `raw/srd/`, `raw/setting/world/` (the world's design, to read) and the
world's part of `raw/world-bible.md` always follow the world, so don't write there by hand. Nothing is
taken while an ingest is open. A picture's version for players comes with it. With `VAULT_PATH` on one
of these campaigns the app doesn't see its world: open it from `CAMPAIGNS_DIR`. A map drawn for a place that has no page yet stays in the world. What a
campaign does never changes the world by itself.

### Bring to the world

When you make a campaign, you say whether what happens there can become part of the world. The choice
can't be changed later. One that stands alone (a one-shot, a trial) never offers what follows; it still
gets your corrections to the world, but not what other groups do there.

In the others, once a session or an interlude is ingested, **Bring to the world** (in the campaign menu)
finds what happened that the world would remember. The AI proposes facts, each with its date and its pages,
without naming the player characters. For each one you choose:

- **Bring**: it goes to the world, with the date it needs to have;
- **Not now**: it stays in the list;
- **Only here**: it never leaves the campaign.

You can correct a fact, write one yourself, and send with it a map you changed in play. The chosen ones
are written in the world, in `raw/facts/<campaign>-NN.md`, and the app opens the world on their ingest: as
always you discuss, then approve page by page. If it disagrees with what the world already says, for
example because of another group, the AI asks you. Discard that ingest and the facts go back to their
campaign, unless you corrected their file in the world: then it stays, to start again from it. This ingest is
done only in the app, not from a terminal: the app notes which pages must wait in the other campaigns.

A map goes whole, with the names of its rooms and places, and only you see it there. If the world has that map
already, its name, place and pins stay, and its drawing becomes an earlier version.

In the other campaigns, the pages and maps those facts changed stay as they were, so that the mill doesn't
burn there before its time, until you answer.

### News from the world

In each of the other campaigns that can be part of the world, **News from the world** (from the dashboard)
lists the facts. For each one you choose:

- **Accept**: it is true here too, hidden from the players until they find out;
- **Postpone**: it is asked again after the next session;
- **Ignore**: here it never happened. The page is then this campaign's own: the app asks about later
  corrections to it. You can still accept the fact later.

A fact later than the campaign's present waits for its date. The present is the date of the last session
ingested, or the start date before the first. If the app can't compare the two dates, it says so and asks.

If the page is still as the world gave it and the players don't know it, it arrives by itself with the
world's text, once every fact brought to the world together with this one is accepted. Otherwise the accepted facts go through an ingest of this campaign, which you review: on a page
the players know, only its Secrets can change.

A campaign made later starts from the world with all its facts.

### A single campaign

To open one campaign folder directly, set `VAULT_PATH` instead. It wins over
`CAMPAIGNS_DIR`, and the campaign menu and creation are turned off. With both
repositories cloned side by side:

```bash
VAULT_PATH=../my-campaign
# or the template's bundled example:
VAULT_PATH=../DM-Second-Brain/examples/silverbrook-campaign
```

Both settings can be absolute, relative to the app folder, or start with `~/`. Restart
the dev server after changing them.

## Vault format

A campaign declares its format in `dm-second-brain.json` at its root, for example
`{ "vaultFormat": 1 }`. The template's README describes each format.

| App version     | Vault formats |
| --------------- | ------------- |
| 0.4.0 and later | 1             |

If a campaign has no `dm-second-brain.json` (made before template 0.4.0), the app assumes
format 1 and shows a small notice. It refuses formats it doesn't know rather than guess,
because a newer format could mark secrets in a way this version doesn't hide.

## World Studio

Open **World Studio** from the campaign menu, or right after creating a world or a campaign. In
a campaign with no world, made before 0.34.0 or opened with `VAULT_PATH`, it
has twelve steps: basics, tone and pillars, geography and cosmology, naming, the
calendar, house rules, the SRD, worldbuilding, the starting point, the hook and truths, the fronts, and a
summary. In a [world](#worlds) the steps are eight: house rules, starting point, hook and truths,
and fronts belong to a campaign, which has [those alone](#a-campaign-in-a-world). Each step is a chat with
an AI partner next to a live draft of the file it writes:

- you write what you have in mind and discuss it; the AI proposes changes to the draft,
  which you accept or reject, and points out contradictions with earlier steps (and, once
  you have played, with the wiki);
- **Approve step** runs a last coherence check and writes the draft to `raw/`
  (`world-bible.md` by section, `house-rules.md`, `worldbuilding/`); the AI never writes
  files itself. A contradiction stops the save until you fix it or save anyway; a minor
  doubt doesn't. What you choose to keep is not reported again;
- the SRD step downloads the 2014 (5.1) or 2024 (5.2.1) rules reference into `raw/srd/`,
  from pinned CC-BY-4.0 markdown conversions, with the attribution;
- the summary opens the design ingest in the app, or gives you its command for a terminal.

Works with a published setting too: the steps then help you adapt it and record your
deviations from the published canon.

**Calendar** has a form too: the era, the current year, the weekdays, and the months in order, with
their days and the festivals between them. Start from Harptos or from months of your own, or ask the
AI for names. It is saved in `raw/worldbuilding/calendar.md`; once the design is in the wiki, its
months also replace those of `wiki/world/calendar.md`. The fields for a date (`812-Brumaio-3`, or
`812-Midwinter` for a festival) then offer its months and warn of one it doesn't have. Dates already
written never change.

**Naming conventions** has a stock of **names ready to use** under it: **Prepare names** has the AI read the
conventions and write about 20 names for each kind (women, men, places, districts, inns and shops) of each people
or area. They are in `output/names.md`, for your eyes only: remove what doesn't fit, write your own, ask for
**More names**. The stock belongs to the world, and all its campaigns use it, [at the table](#session-plan-and-the-table)
and for the districts and gates of a drawn city.

Below them, **People ready to play** works the same way: **Prepare people** writes about 10 people for each kind of each
people, with what they look like, how they act and what they want. They have no name: at the table the app gives them one
from the names. The AI reads your naming conventions, the tone, what does not exist in the world and the style notes, and
not the geography, the lore pillars or the wiki, so that a stranger gives no secret away. They are in `output/people.md`.

Two steps are optional, and belong to the campaign rather than to its world:

- **Hook and truths**: one sentence on what the campaign is about and six facts that set it
  apart, for the players to read before they make their characters. **Copy for the players**
  copies just that. The check warns you when a truth gives a secret away.
- **Fronts**: the forces that move on their own, such as a villain, a faction or a disaster,
  each with a goal and the signs that show it advancing. They are in `output/fronts.md`, for
  your eyes only. See [Fronts](#fronts-between-sessions).

**+ Session** prepares the next session, the first one included. See
[Session plan](#session-plan-and-the-table).

**Between sessions**, once `raw/sessions/` has a recap, the Studio adds two more tools:

- **+ Prepare**: new design for the next sessions (a region, a faction, the next adventure),
  written to a dated file in `raw/worldbuilding/`;
- **+ Interlude**: what happened off-screen since the last session, written to
  `raw/interludes/` with its in-world date; the AI helps you say, fact by fact, what the
  players know.

In a world, **+ Prepare** is how you add to it or correct it once its first design is in the wiki;
Worldbuilding is then read-only.

Both are checked against the wiki (what was played is the strongest constraint). Each shows
its status — draft, written, ingested — and, once written, **Ingest it now** and the
terminal command. After the agent has ingested one, it is read-only: start a new one to add more.

**Maps next to the draft**: in *Geography and cosmology*, *Worldbuilding*, *Starting point*
and every **+ Prepare**, the chat column has a **Map** menu. **+ Map** asks a name and a few
choices and generates the map, with no AI; **Another** draws a new one, and **Make it match the
draft** asks the AI to fit it to what the draft says about that name. Both are proposals you
**Keep** or **Discard**. The maps live in the [Atlas](#atlas), hidden from players, with no page
yet. **Approve** locks them with the step; until the next session is played, **Change map** and
**Finish correction** correct the first version instead of adding one to the map's history.
Once the ingest writes the page, the Atlas offers to **Tie** the map to it.

**AI credentials**: set `ANTHROPIC_API_KEY` in `.env.local`, or run `ant auth login`. With a
user-level key (`sk-ant-usr…`), also set `ANTHROPIC_WORKSPACE_ID` to the workspace to use. The
steps use `claude-opus-5-5` (`STUDIO_MODEL`); Session, Prepare and Interlude use the
faster `claude-sonnet-5-5` (`STUDIO_PREP_MODEL`). Each message costs a few cents
on your Anthropic account; the Studio shows the tokens each step used. Without credentials
the Studio still works: you write the drafts by hand.

**Privacy**: your campaign files and the conversation are sent to Anthropic to answer each
message. For a session plan that includes recaps and wiki pages, DM secrets too. Drafts and conversations are saved in the campaign's `.dm-second-brain/` folder;
the agent ignores it.

## Ingest: sessions, interludes and design

After a session, save the recap from the dashboard and choose **Ingest it now** (or
**Ingest** in the campaign menu). The ingest page does what the agent does in a
terminal with `claude "ingest raw/sessions/session-NN.md"`, following the campaign's
`CLAUDE.md` and `TEMPLATES.md`, but nothing reaches the wiki until you approve it:

1. **Discuss**: the agent reads the recap and the pages it touches, then lists the key
   takeaways, any contradiction with the wiki and the few questions that matter. The rest it settles
   cautiously, under "Unless you say otherwise". Answer by number; it writes nothing yet.
2. **Proceed**: the agent makes every change (new and updated pages, moved quests, the
   index and the log). Each page appears as "✎ path" while it works; the changes are kept
   in `.dm-second-brain/ingest/session-NN/staged/`, not in the wiki.
3. **Review**: **Check first** lists the pages that open or close to players, tell in
   public something that was in their Secrets, or change status. The others are grouped as new, changed, moved, and index &
   log. Each has a line diff against the wiki. Approve or reject each one, or **Ask for changes** with a
   note: the agent rewrites only those pages. The app warns when an approved page links to
   a new page you rejected.
4. **Apply approved** writes the approved pages to `wiki/`. If you edited one of them by
   hand meanwhile, the app shows the conflict and you choose: keep yours or take the
   agent's. The log then names the session, so it reads as ingested.

**Design** goes through the same page, under **Design**:

- **Initial design**: every undated file of `raw/worldbuilding/` (the World Studio's
  worldbuilding and starting point, and anything you wrote there). Start it from the Studio's
  summary step, **Ingest in the app**.
- **Dated design files** (`raw/worldbuilding/YYYY-MM-DD-<slug>.md`, the Studio's
  **+ Prepare**): each one once, in date order. **Ingest it now** in the Studio opens it.

The agent follows the template's DESIGN INGEST. New pages are `prepared` with
`first_seen: design` (the app refuses others), events aren't dated as having happened, and
anything that contradicts an `established` page is flagged, not written. Players see only
what people of the starting area know: new events, adventures and quests stay hidden until
the PCs meet them in a session, and the review marks every page with **Players will see
this**. A file named with
a date but not `YYYY-MM-DD-<slug>.md` is listed for you to rename.

**Interludes** (`raw/interludes/`, from **+ Interlude** or written by hand) are history the
characters didn't see. The agent follows the template's INTERLUDE INGEST: each fact stays
hidden unless the interlude says the PCs know it. The app refuses new pages that don't say
whether the PCs know them, and never lets an interlude hide a public page. It can't tell
whether a sentence is a secret, so the review marks with **Players will see this** every page
where public text or fields change: check those first. An interlude waits for the sessions
up to its `after_session` and for earlier interludes.

Sessions are ingested one at a time and in order, design in its own order; they don't
wait for each other or for interludes, but only one ingest is open at a time. Closing the page loses nothing: the
ingest resumes where it was. **Discard** drops it (the wiki is untouched) so you can start
again, for example after editing the recap.

The ingest uses `claude-sonnet-5-5` (`INGEST_MODEL`) with the Studio's credentials. A
session that touches about 15 pages costs well under a dollar on your Anthropic account
(most of the input is served from the prompt cache); the page shows the tokens used. The recap, the pages the agent reads, `CLAUDE.md` and `TEMPLATES.md` are sent
to Anthropic. Without credentials the page shows the terminal command instead.

## Features

- **Wiki browser** with ranked full-text search ([MiniSearch](https://github.com/lucaong/minisearch),
  in-process, no models to download): prefix and typo-tolerant matching, case and accents
  ignored, titles weighted above tags and tags above body text. Filters by `type`,
  `canon_status` and `status`, with options taken from your own frontmatter.
- **Entity sheets** with rendered markdown, clickable `[[wikilinks]]` and a Back button.
  They also show tags, `canon_status` (prepared or established) and every link field of
  the page (location, region, faction, owner, deity, quest giver, adventure...) by the
  linked page's title, plus plain fields such as a PC's player or an event's date.
- **Links between pages**: each sheet ends with **Linked from**, the pages that point to
  it. A quest shows its **Dependencies** (the quests it requires, ✓ when completed, and
  the ones it unlocks); an adventure shows its quests and their status. In Player Safe,
  hidden pages and DM-only text are left out of all of these.
- **Player Safe** mode for sharing your screen. It hides `secrets/` pages, entities with
  `pg_known: false`, and DM-only sections. Those are `## Secrets (DM only)`, or any
  level-2 heading that names the DM or GM, such as `## Segreti (solo DM)`. Each runs to
  the end of its page. The server enforces the same rules, not only the screen.
  The mode lasts for the browser tab, through reloads.
- **Session note taker** with `[[` autocompletion at the cursor and a draft kept in the
  browser. Ctrl/Cmd+S saves the recap as the next `raw/sessions/session-NN.md`.
- **Session plan** and **At the table**: see [below](#session-plan-and-the-table).
- `_template-*.md` starters, `index.md` and `log.md` are not listed.

> The app acts as **you, the DM**: it writes your session notes and the Studio texts you
> approve into `raw/`, session plans, fronts and maps into `output/`, and wiki pages only when you apply an ingest you reviewed (see [Ingest](#ingest-sessions-interludes-and-design)).

## Session plan and the table

**+ Session** in the World Studio opens the plan of your next session, a short file sized
for about 3 hours of play: characters, strong start, scenes, secrets and clues, locations,
NPCs, monsters and rewards. The method is that of Michael E. Shea's *Return of the Lazy
Dungeon Master*.

- **Where we left off**, above the draft, is compiled from your files without AI: the last
  recap, the characters, open quests (*stalled* after 3 sessions without changes), hidden
  secrets, prepared pages never played, and clues left over from earlier plans, to reuse or
  discard. It warns you about material the wiki doesn't have yet.
- The AI gets the same summary and the last two recaps, and can search and read the wiki.
- **Save plan** checks the plan against what was played and writes
  `output/session-NN-plan.md`. A plan is not canon. It becomes read-only once the session's
  recap is saved.

**At the table** (`/table`) shows the plan next to your notes, with a wiki search always
at hand (press `/`). Tick a clue when the players learn it: it goes into your notes, hence
into the recap. The session ingest also receives the revealed clues, locations, NPCs,
monsters and rewards of the plan as reference, never the clues still hidden. In Player
Safe the plan is not shown at all. Your notes stay visible.

**Names, NPCs and monsters**, above the notes in DM view, is for someone you didn't prepare. In **Names**, choose a people and a kind, and three
names of the [stock](#world-studio) are there at once, with no AI. **Use** puts one in your notes, on its own line.
For a name made to measure, write who it is for ("a dwarf innkeeper, a bit shady") and **Ask the AI**: in a few
seconds its names take the place of those shown, and **Back to the stock** brings the others back. The AI gets your
request and the naming conventions, not the plan nor the wiki. A name you used, or that a page or a map already
has, is not offered again.

**NPCs**, in the same box, gives one person to play: name, looks, manner and what they want. **Another name** keeps the person,
**Another person** keeps looking, **Ask the AI** makes one to measure. **Use** puts them in your notes, with what they want on a line
of its own (`The PCs don't know: …`), so that the ingest keeps it among the secrets of their page: delete that line, or rewrite it, if the
players learned it.

**Monsters**, in the same box, searches the SRD your world downloaded, by name (in English or in Italian), challenge and type, with no AI.
The stat block opens over the plan, in English as the SRD is. **Adapt to my world** asks the AI how that monster is in your world: a name,
looks, behaviour and a trait. The numbers stay those of the SRD, and an answer that brings others is refused. **Keep** saves it in
`output/monsters.md`: made at the table it stays in this campaign, made in the World Studio, step *Rules reference (SRD)*, all the campaigns of the world find it.
**Use** puts the monster in your notes, with what the PCs don't know on a line of its own. A few blocks are damaged in the SRD files, with lines
missing or mixed with another monster's: the app marks them and doesn't adapt them.

### Fronts between sessions

"Where we left off" starts with your fronts. When there are new recaps, opening **+ Session**
asks the AI once how the fronts moved (one call for all the new recaps, up to the last 5).
For each front it suggests at most one thing, with its reason, and you accept it or answer
**Not yet**:

- the next sign **came true off-screen**: the app ticks it and drafts the interlude, which
  you finish and approve;
- the next sign **came true in play**: the app ticks it, as the recap already tells it;
- the party **stopped** the front.

You can also tick signs and stop fronts by hand, with or without AI. Signs not ticked are
plans: the AI never treats them as facts, and the ingest never sees the fronts. Fronts come
from *Dungeon World*, by way of *Return of the Lazy Dungeon Master*.

## Atlas

**Atlas** (`/atlas`, linked from the dashboard and the table) shows your maps. Click a pin to
read, beside the map, what helps you tell that place: its current state, what is notable,
who is there, the latest event and, in DM view, its secrets. It is all read from the wiki page,
so it follows every ingest. A place with a square mark has a map of its own.

- **+ Map** adds a PNG, JPEG or WebP picture (up to 30 MB) from any map maker, or a photo of a
  drawing. **Edit** adds, moves and removes pins, and moves the Party flag.
- A new map is **for the DM only**. **Show to players** makes it visible in Player Safe, with
  only the pins of pages the players know. The map of a hidden page stays hidden.
- The app can't hide what is drawn in a picture: add a **version for players** without the
  secret rooms. When a picture the players see is replaced or removed, the map goes back to
  DM only.

**+ Map → From the wiki** draws a region, or the whole world. The AI reads the world bible and your
places and proposes the land: where each place is, hills, woods, water, roads, with its reasons and
what is only a guess. Correct it on the map itself: drag places, coasts and roads, add or remove,
undo, or tell the AI what to change. **Start empty** works without an API key.

- Players get a picture of their own, drawn again without hidden places and the roads and land
  that belong to them. **As players see it** shows it before you save.
- When the players learn of a place, or must no longer know it, **Edit** offers to redraw their
  picture. If it shows something now hidden, they don't see the map until then.
- **Edit the land** opens it again. **Add what is new** adds the places an ingest wrote and
  moves nothing else.

The app draws these maps itself: roads go around the water and cross rivers on bridges, and fields
surround cities and villages. A region drawn before version 0.31.0 keeps its old picture until you
click **Redraw** in **Edit**. On a locked map the new picture is a new version in History.

**Draw its map → Draw it here**, on a city's card, draws the city in the app. The AI places the
square, the districts with their kind and name, the gates toward the roads the wiki names, and the
places inside the city; the app builds the walls, streets and houses around them. Drag any of
them and the city follows; tell the AI what to change, or **Start by hand** without an API key.
Saving replaces a picture the city already had: pins of the places on it move to their buildings,
the others stay, and **Edit** lists them to check.

- Districts and gates are not wiki pages: their names stay on the map. Players see a name only
  once you tick **Known to players**.
- Players' picture has the same streets and walls, and ordinary houses where a hidden place
  stands. **As players see it** shows it before you save.
- **Villages** too: a village is the smallest size. Its houses stand along the roads in, around
  an open space with a well, with yards and a few farms apart.
- **Around**: the land around a village or a city, where the wiki says it is: salt pans, fields,
  pasture, wood, vineyard, orchard, marsh, docks, a mill (a water mill by a river, else a windmill),
  a quarry, a graveyard. One with a page
  carries that page's pin; players see plain land where its page is hidden from them.
- **Water**: a river, or the coast, also with a river that flows into the sea.
- Buildings, wells, mills and boats are drawn once, seen from above: **See every symbol**, in the
  editor, shows them all.

A city, village or castle drawn before version 0.32.1 keeps its old picture until you click **Redraw**
in **Edit**. On a locked map the new picture is a new version in History.

**Interiors**: on the card of a place that is not a city, **Draw its map → Draw it here** draws the
building inside: a tavern, a workshop (smith, farrier, carpenter…), a house, a temple, a shop or a
manor. The AI reads the page and proposes the floors and rooms, from what the page names first;
the app draws walls, doors, windows, stairs and furniture, each floor on the same sheet, a cellar
with a dungeon's hatching around it. Choose a floor above the map, drag a room's name and the walls follow; tell the AI what to change, or
**Start by hand**. A page that is not a building (a road, a wood) gets a sentence saying so.

**Castles**: on the same card, choose **It is → A castle** (or let the AI decide). A castle is drawn
from above like a town: its curtain wall with corner towers, a gatehouse at each gate, the courtyard
and the outbuildings, and a **Moat** if you tick it. Its places are the pages located directly in
it: drawn as a keep, a tower, a hall, a chapel, stables or barracks. To draw a keep or a tower
inside, give it its own page located in the castle and draw it from that page; its pin opens it.
The app never writes wiki pages: a keep without a page is drawn, but can't be opened.

- Rooms are not wiki pages: players see a room's name only once you tick **Players know its name**.
  A room with its own page carries that page's pin.
- A **secret** room is reached by a secret door: in the players' picture its space goes to a
  neighbouring room, furnished as that room. A secret floor is left out of their picture, with
  its trapdoor.
- A building drawn before version 0.32.1 keeps its old picture until you click **Redraw** in **Edit**.
  On a locked map the new picture is a new version in History.
- The map shows no people: it is a picture everybody shares while you tell the story, not a
  board for tokens.

**Dungeons**: on the card of a page of type dungeon, **Draw its map → Draw it here** draws it. The
AI reads the page and proposes the levels, the sections (the parts of a level as the page reads
them) and the rooms, named as the page names them, with the ways between them: doors, corridors,
and stairs, shafts or ladders between levels. What is under *Secrets (DM only)* becomes secret
rooms and ways. The app draws corridors around the rooms, doors, stairs and furniture, with every
level on one sheet; drag a room's name, add ways and levels in the side list, or **Start by hand**.
A crypt, a ruin, a temple, a lair or a sewer: the theme sets the usual rooms. Catacombs under a
temple or a city's sewers are a dungeon page of their own, located in the temple or the city.

- A dungeon drawn before version 0.28.0 keeps its old picture until you click **Redraw** in the
  Atlas; what the party found can't be marked on it until then. On a locked map the new picture
  is a new version in History.
- A **cave** is a dungeon drawn as rock dug by water, beasts or miners: chambers with irregular
  walls, winding tunnels, narrows in place of doors, lakes, stalagmites and fungus. Themes:
  natural, mine, lair, settled. The AI picks it from the page; **Style** in the editor changes it
  and keeps rooms, names and what the party found. One map is all built or all cave.
- **At the table**, the dungeon's map shows every room of every level, sections tinted. Click a
  room: beside the map, the lines of the dungeon's page that name it, under their headings, the
  DM-only ones in red. A line goes to the most specific name in it ("Cripta inferiore" before
  "Cripta"); case, accents and a leading article don't count.
- **Explore and show** marks the room explored and shows players the new picture, in one click.
  A secret room brings the secret way to it when there is only one the party can have come by;
  otherwise tick that way yourself.
  **Explored**, **Name known** and **Found** (for a secret room or way) change what the party found
  without showing it; the map then offers to draw it again.
- Players see only the rooms explored, and the start of each way out of them, the same length for
  every way: nothing tells where it goes. A secret room or way leaves no trace until it is found.
  Levels not reached are not drawn.
- What the party found is apart from the drawing, in `<id>-play.json`: it changes on a locked map,
  never makes a version, and stays when a version comes back.

**Map and page**: in **Edit**, on a map the app drew for a page, a list for you only of where the
two say different things. Nothing changes until you say so.

- A room the page tells players of but the map keeps secret: **Show it**. One players see but only
  the page's secrets name: **Make it secret** (for a district or a gate, **Hide its name**). A name
  the page never mentions: **Rename** or **Remove**. The editor opens with the change made: look at
  it, then save. The pages of the places inside count as the page too.
- **Look for what is missing** asks the AI what the page names and the map lacks: a lighthouse, a
  bridge, a cellar. It reads the page and the map's plan, and must quote the page. **Add it with the
  AI** puts it on the map, for you to check.
- **Ignore** leaves things as they are: an entry comes back only if the page changes on that point.
- On a locked map the list only reports: unlock the map to correct it.

**Generate**: a map in a few seconds, with no AI, for the place you are improvising at the table
or the world you are still writing. **+ Map → Generate**, or **Draw its map → Generate** on a
card: choose a region, a village, a town or city, a castle, a building, a dungeon or a cave, and a few choices
(size, water, walls, ground, coast, kind of building, theme, levels); each click gives another map. In an editor,
**Generate again** draws a new one from the same choices, and asks first when you changed the map.
A generated map is saved like any other: DM only, until you tick it for players.

- Its places have no page: a temple, an inn, a village, drawn with no name. Anyone sees them, and
  no pin. **Give it a page** joins one to a wiki page (on a region its roads follow); **+ Place
  without a page** adds one by hand. Districts and gates have no name until you give one.
- **Make it match the wiki**, in the editor of a map with a page, asks the AI to fit it to the
  page: unnamed places get their pages when the text says which they are, the places missing are
  added, and nothing gets a name the wiki doesn't give. Without the AI, the map stays as it is.

**Lock** a map once the place is decided: in **Edit**, the first lock asks the date in the world
and what happened ("Decided"), and keeps that map as version 1. A locked map's pictures and plan
can't change by accident: no editor opens, no picture is replaced, and the pins its plan puts on
the map stay where they are. Show to players, its name and page, the Party flag and other pins stay
free. When the story changes the place, **Unlock**, change the map as you like, then **Save
version** with the new date and what happened (for example *The smith died: the workshop is a
bakery*); **Cancel changes** puts back the last version instead.

- **History** lists every version, newest first. Click one to see its picture; **Back to now**
  returns. **Restore this one** makes it the current map again, as a new version.
- Each version keeps its own copy of the pictures and of the plan, next to the map in
  `output/maps/` (`<id>@<n>…`). Players only ever see the current map: the history is yours.

Or, on a place's card in DM view, **Draw its map** opens one of [Watabou's generators](https://watabou.github.io)
already filled in: city, village, inn or house, cave, dungeon. Make your choices, or let the AI
suggest them from the place's wiki page; export the picture there as PNG and drop it back in the
panel. The map keeps its choices and seed, so you can draw it again. Watabou's website receives
the name in the field, the choices and the seed, nothing else; for a place the players don't know
the name starts empty. The generators are Watabou's work and free to use: the maps can go in your
adventures, commercial ones too, but the author asks not to sell the maps themselves. Thank you, Watabou!

Maps are stored in the campaign, in `output/maps/` (`atlas.json`, the pictures
and, for a region, a city, a building or a dungeon, what it is drawn from: `<id>-land.json`,
`<id>-city.json`, `<id>-interior.json`, `<id>-dungeon.json`, and what the party found in a dungeon,
`<id>-play.json`; what you answered in **Map and page** is in `<id>-check.json`). The ingest doesn't read them; the AI gets a region's land, a city's plan, a
building's or a dungeon's plan only when you ask for a change, for what is new or for what is missing, and a Studio map's plan with
its step's draft when you ask it to match the draft. A campaign in a world gets the world's maps, without what another
campaign's players know of them.

## API

All endpoints are local and read the open campaign: the one set by `VAULT_PATH`, or the
one picked in `CAMPAIGNS_DIR`. If it can't be opened, they answer `503` with a message.
Campaigns are named by their folder name (the *id*), never by a path.

- `GET /api/vault` reports whether the campaign can be opened, which format it uses, and whether
  it is a `world`. In a world, every answer for players is a 404.
- `GET /api/search` accepts `q`, `mode` (`dm` or `player`; anything else is treated as
  `player`), `type`, `canon` and `status`.
- `GET /api/entity` returns one page with its `links` (resolved link fields, `linkedFrom`,
  and the quests it `unlocks`) and accepts `path` (as returned by search) and `mode`,
  with the same player-safe default. In player mode it answers 404 for hidden pages, the
  same as for missing ones, and removes the DM-only section on the server. It only serves
  pages the search index lists.
- `GET /api/session` returns the next session number. `POST /api/session` saves a recap.
- `GET /api/plan?mode=dm` returns the next session's plan; any other mode answers 404.
  `POST /api/plan/clue` with `{ "session", "text", "mark" }` marks a clue `open`,
  `revealed` or `discarded`.
- `POST /api/atlas/suggest` asks the AI how to draw the map of a wiki `page`.
- `GET /api/atlas/region` returns the land of a region map (`id`, `mode=dm`); `POST` answers what
  players may see of a land, or saves it with its pictures. `POST /api/atlas/region/propose` asks
  the AI for a land, a change or what is new, and saves nothing.
- `/api/atlas/city` and `/api/atlas/city/propose` do the same for a city's plan (`place` is the
  city's page), `/api/atlas/interior` and `/api/atlas/interior/propose` for a building's plan.
  A building's proposal has `notBuilding`, a sentence, and no plan when the page is not one.
  `/api/atlas/dungeon` (`GET` with `id` and `mode=dm` gives the plan and what the party found;
  `POST` answers what players may see, saves, or saves the players' `picture`) and
  `/api/atlas/dungeon/propose` do the same for a dungeon, with `notDungeon`.
  `POST /api/atlas/dungeon/play` marks a room `explored` or `known`, or a secret `found`;
  `GET /api/atlas/dungeon/lines` (`id`, `room`, `mode=dm`) gives the page lines of a room.
  With `match: true` and the map in `current`, a proposal fits the map to the wiki (Make it match the wiki).
- `GET /api/atlas/check` (`id`, `mode=dm`) lists where a map and its page say different things. `POST` with
  `action`: `ignore` (with `keys`) leaves entries as they are, `look` asks the AI what the map lacks.
- `GET /api/atlas` returns the maps and pins for a `mode`; `POST /api/atlas` changes them.
  `/api/atlas/image` reads a map's picture (`GET` with `id`, `mode` and `for`), adds a map
  (`POST`) or replaces a picture (`PUT`), with the raw image as the body. The player-safe
  default is the same, and hidden maps answer like missing ones.
- `GET /api/names?mode=dm` returns the stock of names without those taken; any other mode answers 404. `POST` with
  `{ "mode": "dm", "action": "..." }`: `fill` and `ask` (both ask the AI), `save` and `use`, each with
  the `vault` that `GET` returned, so that a change never lands in another campaign opened meanwhile.
- `POST /api/studio/fronts` ticks a sign, stops a front, or answers a suggestion;
  `POST /api/studio/fronts/check` asks the AI for suggestions when there are new recaps.
- `/api/studio/*`: the World Studio (overview, brief, steps, chat as NDJSON, approve, SRD,
  deviations). Steps are numbers; the browser never sends paths.
- `/api/ingest/*`: ingest of sessions, interludes and design (sources and status; per source id —
  `session-NN`, `design-initial`, `design-YYYY-MM-DD-<slug>` — state, start, chat and
  requested changes as NDJSON, review, page diff, source material, apply, discard). Only ids
  cross the API; wiki paths are checked against the slug pattern.
- `GET /api/campaigns` returns the mode (`campaigns-dir`, `vault-path` or `unconfigured`),
  what is open (`active`, with its title), the `worlds` with their campaigns, and the campaigns with
  no world.
- `POST /api/campaigns` with `{ "name": "...", "world": "<id>" }` creates a campaign in that world
  and opens it (`409` until the world's design is in its wiki); with `"alone": true` nothing of it ever goes to the world. `POST /api/campaigns/active` with `{ "id": "..." }` opens another campaign,
  with `{ "world": "...", "campaign": "..." }` one of a world, and with the world alone the world
  (`404` for an unknown id).
- `POST /api/worlds` with `{ "name": "...", "rules": "5.2.1" }` (or `5.1`, `none`) creates a world and
  opens it. This and the two above answer `409` when `VAULT_PATH` is set.
- `POST /api/world` with `{ "mode": "dm" }` brings into the open campaign what its world changed, and
  answers with what waits for you; with `kind`, `id`, `stamp` and `choice` (`mine`, `world` or `text`) it
  settles one change first. With `campaign`, `fact` and `answer` (`accept`, `postpone` or `ignore`) it answers
  a fact of News from the world; with `campaign` and `"write": true` it writes the accepted ones for an ingest here.
  `GET /api/world/image` is the world's picture of a map. Both are for `mode=dm` only.
- `POST /api/world/facts` with `{ "mode": "dm", "action": "..." }`: `view`, `look` (asks the AI), `set`,
  `send` and `take-back`, for Bring to the world.

Errors are in English, whatever the language of the app: the pages translate them.

## Project structure

This is a Next.js project.

- API endpoints are in `src/app/api/`.
- The pages are `src/app/page.tsx` (the dashboard), `table/`, `studio/`, `ingest/`, `atlas/` and `world/` (what a
  campaign exchanges with its world), with components in `src/app/components/`.
- The languages are in `src/app/i18n/`: the English text in the code is the key, `it.ts` has the Italian of the pages and
  `it-messages.ts` that of the server's messages.
- Tests are in `tests/` and run with `pnpm test` (Vitest).
- Utilities are in `src/app/utils/`:
  - `vault.ts` finds and checks the open campaign;
  - `campaigns.ts` lists, opens and creates worlds and campaigns;
  - `world-link.ts` and `world-maps.ts` bring a world's pages and maps into its campaigns;
  - `world-facts.ts` and `world-batches.ts` bring what was played to the world, `world-news.ts` brings it to the
    other campaigns;
  - `calendar-format.ts` reads and writes the calendar;
  - `names-format.ts` and `names.ts` read and fill the stock of names;
  - `template.ts` downloads and unpacks the template;
  - `wiki.ts` reads it;
  - `search.ts` builds the index;
  - `secrets.ts` finds DM-only text;
  - `plan-format.ts` and `session-plan.ts` read and write session plans, `brief.ts`
    compiles "Where we left off";
  - `fronts-format.ts` and `fronts.ts` read and change the fronts, and run their check;
  - `studio-*.ts` are the World Studio and `ingest-*.ts` the ingest;
  - `atlas.ts` keeps the maps and alone decides what players see of them, `map-check.ts` and `atlas-check.ts`
    compare a map with its page;
  - `region/`, `city/`, `interior/` and `dungeon/` draw the maps, with `symbols/`; `generate/` makes them with no AI.
- Designs and plans of past releases are in `docs/superpowers/`: see its [README](docs/superpowers/README.md).

## History

Until v0.3.2 this app lived in the template repository as `dashboard/`. It moved here,
history included, in 0.4.0. Its earlier changes are listed in the
[template's changelog](https://github.com/tzoorlee/DM-Second-Brain/blob/main/CHANGELOG.md).

## License

[MIT](LICENSE).
