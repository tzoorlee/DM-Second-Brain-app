# World, campaign, session: part 1, the structure

Status: draft, to be approved by Fabio. The rules it follows were approved on 2026-12-19.

## Why

Today a world is born inside a campaign, and a new campaign in it starts from a copy of the old
one. Fabio wants the world to come first and exist on its own, with campaigns in it and sessions
in those, so that two groups can play in one world and, when the DM says so, change it for each
other.

Three parts, each its own design and release:

1. **This one**: worlds, campaigns in them, the Studio split in two, the calendar, conversion.
2. **Porta nel mondo** and **Novità dal mondo**: what was played goes to the world on command,
   reviewed change by change, and reaches the other campaigns, which accept, postpone or ignore it.
3. The Italian translation and the manual.

## Rules already decided

- The world changes only on the DM's command, never because a session was ingested.
- What the players know is per campaign. The world's secrets are the same for all; what a group
  found out is its own.
- Player characters stay in their campaign.
- Every fact has its date in the world. The app never settles a contradiction by itself.
- Nobody loses anything: existing campaigns are converted on a copy.

## Approaches

1. **The world is a vault, and each campaign a whole vault that follows it (chosen).** The app
   keeps for each page the version it got from the world. A page the campaign hasn't changed
   follows the world; one it has changed is the campaign's own. Every campaign still opens by
   itself in Obsidian and in Claude Code, as the template promises, and almost none of the app's
   code has to know of two folders.
2. One wiki shared by all, with each campaign's changes layered over it. Truly a single copy, but
   the pages of a campaign folder would no longer make a wiki by themselves: links break in
   Obsidian, Claude Code sees half of it, and every read in the app changes.
3. One wiki shared by all and changed by all. Simplest, but the rejected option B: two groups at
   the same date spoil each other's game.

What the DM sees is one world: they correct a city once, in the world. The copies are how the
app keeps a campaign safe from changes its players have already seen otherwise.

## Folders

```
CAMPAIGNS_DIR/
  valdombra/
    dm-second-brain-world.json     { "worldFormat": 1 }
    world/                         a vault, format 1: raw/, wiki/, output/maps/, …
    campaigns/
      le-brume/                    a vault, format 1, as today
        .dm-second-brain/world.json    what it got from the world
      vent-anni-dopo/
  test-primo/                      a campaign with no world, as today
```

- `world/` and `campaigns/` are siblings, so that Claude Code in a campaign doesn't also read the
  world's `CLAUDE.md`.
- The vault format doesn't change, and no new template release is needed.
- `.active-campaign.json` holds `{ "world": "valdombra", "campaign": "le-brume" }`; `campaign`
  null means the world itself is open. The old `{ "id": … }` still opens a campaign with no world.
- `VAULT_PATH` still opens one campaign folder, with no world around it.
- Only ids cross the API, never paths, checked as today.

## What belongs where

| World | Campaign |
|---|---|
| Name of the world, language, setting, tone, pillars, geography, cosmology, names | Name of the campaign, starting level, start date |
| Calendar | Hook, truths, fronts, starting point |
| SRD and its edition | House rules (starting from the world's, if it has any) |
| Regions, cities, places, dungeons, factions, NPCs, deities, creatures, items, lore, past events | Player characters, quests, adventures, events at the table |
| Secrets of the world | What players know; secrets of this campaign |
| Maps of places | What the party found, names marked known, maps of its own |

A world has no sessions, interludes, session plans, fronts or Table.

Where one thing holds both kinds, it is split by field, not by section:

- In the world bible, **output language** and **rules edition** follow the world, and so does all of
  `## Setting` but the deviations. **Keep as deviation** in a campaign writes one of the campaign's
  own, kept after the world's.
- `wiki/index.md` and `wiki/log.md` are each vault's own: a page that arrives adds or updates its
  line in the index. `raw/srd/` and `raw/setting/world/` always follow the world.

## What the DM does

**The picker** lists worlds, each with its campaigns under it. **+ New world**; in a world,
**+ New campaign**. Below, campaigns with no world, each with **Give it a world**. "Start from the
world of another campaign" goes away: one gives that campaign a world, then starts another in it.

**The top of every page** says where one is: `Valdombra › Le brume`. Clicking *Valdombra* opens
the world.

**An open world** shows its wiki, its Atlas and its Studio, in the DM view only: it has no
players. The Studio's steps, in order:

1. Basics (name, language, setting) · 2. Tone and pillars · 3. Geography and cosmology ·
4. Names · 5. **Calendar** · 6. SRD · 7. Worldbuilding · 8. Summary and design ingest

After the first ingest, **+ Prepare** adds to the world or corrects it, and its ingest writes the
pages, with the usual review: today it waits for the first session, which a world never has. The
Worldbuilding step then says so and is read-only, as its files are already in the wiki. The world's
ingest writes every page `pg_known: false`.

**An open campaign** has:

1. Basics (name, level, start date) · 2. **When and what changed** (only in a world that has other
campaigns, or on request) · 3. House rules · 4. Starting point · 5. Hook and truths · 6. Fronts ·
7. Summary

then **+ Session**, **+ Prepare** and **+ Interlude**, as today. The AI in the campaign's Studio
reads the world's texts, and can't change them: it says which step of the world to open.

A campaign with no world keeps today's Studio, with the two new things below.

**Calendar**: a step with a form, not a chat: months in order, each with its days and, if any, a
second name, and between them single festival days, also one every so many years; weekdays; the era; the current year. It starts with three buttons:
*Harptos*, *our own months*, *blank*. The AI proposes names when asked. It writes
`raw/worldbuilding/calendar.md`, and, in a wiki already ingested, the months of
`wiki/world/calendar.md`, whose Harptos list would otherwise stay. Dates are still written
`812-Brumaio-3`, a festival `1492-Midwinter`; the fields for them offer the months of the calendar, and warn of a month that
isn't in it. Dates already written are never changed. The order of months is what part 2 needs to
compare two dates.

**Worldbuilding** gains two topics, **Places** and **Dungeons**, so that a tavern or a crypt has
somewhere to be designed. Their files are `places.md` and `dungeons.md`.

## A new campaign in a world

1. The app makes it from the template, as today.
2. The world's part of the world bible is written in its `raw/world-bible.md`, with the campaign's
   own `## Campaign`.
3. The world's wiki pages are copied in, each `pg_known: false`. Past events stay `established`,
   the rest is as the world has it. The log names the world as their source.
4. The world's design goes to `raw/setting/world/`, where it is reference: so the campaign has no
   design waiting to be ingested that the world already has.
5. The maps are copied, with no name marked known, nothing found, and no earlier versions.
6. The app notes the version of every page, map and section it gave.

7. The campaign's own design ingest then does two things more, both reviewed as usual:
   - it proposes which of the copied pages the characters know from the start, as anyone from the
     starting area would (the town, its temple, the calendar), and opens those;
   - from *When and what changed*, it brings the copied pages to this campaign's time: twenty years
     later, or before some events, which it lists for the DM to remove or hide. Only here may it
     rewrite a page that is `established`.

It can be started only when the world's design is ingested; before that the button says so.

## When the world changes

Only the DM changes it, in the world's Studio, Atlas or design ingest. When a campaign of it is
opened, for each page:

| In the campaign | What happens |
|---|---|
| never changed, unknown to the players | it follows the world by itself |
| never changed, known to the players | listed under **The world has changed**, to take or leave: it is text they read |
| changed in play | stays as it is, and is listed, with what changed in the world since: **keep mine**, **take the world's**, or correct it by hand |
| new in the world | arrives, `pg_known: false` |
| gone from the world | stays |

- What play writes on every page (`pg_known`, `canon_status`, `first_seen`, `last_updated`) is the
  campaign's, and doesn't count as a change.
- Maps follow the same table, whole. They arrive as the world has them, locked or not, with one
  version, not shown, and without the players' picture, which would show what another group knew.
  One the campaign locked, changed or showed is never replaced by itself; taking the world's adds
  a version.
- The world's sections of the world bible always follow: nobody edits them in the campaign.
- Nothing is taken while an ingest is open, and never in Player Safe.
- Any choice holds until the world's page changes again. No AI merges texts in this part.

Part 2 widens this list with what other groups did, with its dates.

## Conversion: Give it a world

For a campaign with no world. The app asks the world's name, shows what goes where, and makes
`<world>/world/` and `<world>/campaigns/<campaign>/` beside the old folder.

- The campaign is copied whole: sessions, drafts, maps, versions, git history.
- The world gets places, factions, NPCs, deities, creatures, items and lore **as they are now**,
  and the events that happened (`established`): it is this world's history. Player characters,
  quests, adventures and events only prepared stay out. The pages of `secrets/` are a checklist,
  all ticked: a plot about the characters themselves is unticked by the DM.
- It gets too the world's fields of the world bible, the SRD, `raw/setting/`, and the undated
  design but the starting point. Its log gets one design line, so nothing waits to be ingested
  again, and the Studio steps this covers start approved.
- **Tidy up the world**: those pages carry traces of the group that played: the characters' names,
  links to them, "session 3", a title that is only what the characters call a person whose name
  they never learned. The app takes out the links and the session fields by itself. The rest the
  AI rewrites as the history of the world ("a band of strangers freed Nello"), with the true name
  as title, and the DM reviews it page by page, as in an ingest. Until it is done, or declined,
  **+ New campaign** in that world says why it would be better to wait.
- The converted campaign keeps its own titles and texts: its pages count as changed in play from
  the start wherever they differ from the world's, and nothing is offered back to it.
- The world's pages are all `pg_known: false`; what the players of that campaign know stays in
  the campaign.
- The old folder isn't touched. The picker shows it as *converted to Valdombra* and no longer
  opens it by mistake; deleting it is up to the DM.
- If anything fails, the new folder goes, and everything is as before.

The conversion itself uses no AI; tidying up does, and costs about as much as a long ingest.

## Secrets

- A page arriving from the world is always hidden from the players.
- No session file, player character's page or log line of a campaign goes to the world. What its
  pages still say of the group is what **Tidy up the world** is for.
- A world is served only with `mode=dm`; the player mode of every API answers 404 there.
- `.dm-second-brain/world.json` is DM only, never read by the AI.

## Left to the builder

The module's names, the hash, the wording of the interface, how the two texts are shown side by
side (the ingest review already does it).

## Out, for now

- Porta nel mondo, Novità between campaigns, comparing dates: part 2.
- Moving a campaign from one world to another; a world inside a world.
- Two people working at once.

## Tests

- The two lists of steps; saved drafts keep their numbers (Calendar takes 12).
- A new campaign leaks nothing: no page, map, name or found room known to its players.
- Each row of the table of changes, for pages and maps.
- Conversion of a copy of the trial campaign: in the campaign, same pages and same player view
  before and after; no link in the world to a page it hasn't; the old folder byte for byte the same, a failure halfway leaves nothing.
- `VAULT_PATH` and campaigns with no world work as before.
- By hand, with the real model: a world made from nothing, two campaigns in it, a session in one;
  a world tidied up after conversion.

## Order of building

One release each, so that each can be tried: (a) folders, picker and an open world, with the two
Studios, the calendar and the new topics; (b) new campaigns in a world and **The world has
changed**; (c) **Give it a world** and **Tidy up**. Until (c) the campaigns of today stay as they are,
and starting from the world of another campaign stays too.
