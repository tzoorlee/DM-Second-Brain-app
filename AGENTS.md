<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

## Project note

This is the DM-Second-Brain app: a local companion for campaigns built with the
DM-Second-Brain template (https://github.com/tzoorlee/DM-Second-Brain). The campaign
wiki rules live in the campaign's own `CLAUDE.md`, not here.

The app opens a vault set by `VAULT_PATH`, or one picked in `CAMPAIGNS_DIR`. It supports the vault formats listed in
`SUPPORTED_VAULT_FORMATS` (`src/app/utils/vault.ts`). Raise that list only after the app
handles every change in the new format, above all how DM secrets are marked.
`TEMPLATE_RELEASE`, next to it, is the template release new campaigns are made from:
its vault format must be in that list, so raise them together.

A world is a folder in `CAMPAIGNS_DIR` with `dm-second-brain-world.json` (`SUPPORTED_WORLD_FORMATS`), its
own vault in `world/` and its campaigns, whole vaults, in `campaigns/<id>/`. A world has no players:
every route that answers in player mode asks `hiddenFromPlayers()` first, and its ingest writes only
`pg_known: false`. A campaign follows its world through `world-link.ts` and `world-maps.ts`: they only read the
world, what arrives is always hidden from players, and what the campaign changed, or its players know, is replaced
only when the DM says so. `.dm-second-brain/world/` and `world.json` (what it last took) are DM only, never read by the AI.
What was played reaches the world only as facts the DM chose (`world-facts.ts`), through `raw/facts/` and an ingest of the
world: their English labels are a file format. The recaps never leave their campaign, and one that stands alone (`alone` in
`world.json`) offers none. Pages and maps that facts changed wait in the other campaigns
(`world-batches.ts`) until the DM answers each fact (`world-news.ts`); `goThroughFacts` in `world-link.ts` alone decides what then arrives. `calendar.md` (`calendar-format.ts`) is a file format, in English whatever the
campaign's language; the order of its months is what lets two dates be compared.

Session plans (`output/session-NN-plan.md`) are DM-only and not canon: `/api/plan` answers
only with `mode=dm`, and unrevealed clues never reach the session ingest. Their English
headings (`PLAN_HEADINGS` in `src/app/utils/plan-format.ts`) are a file format: renaming
one breaks the plans already saved in campaigns.

Fronts (`output/fronts.md`) are DM-only plans too: only the Studio reads them, never an
ingest, and only the DM's answer moves one. Their `**Goal**` and `**Stopped**` labels are a
file format. A Studio step's `n` is the id of its saved draft: never renumber steps, give a
new one the next free number.

The stock of names (`output/names.md`, `names.ts`) is DM-only, in the world or in a campaign with no world: a campaign reads its world's and never
writes there (names used stay in its `.dm-second-brain/names.json`). Its kinds (`NAME_KINDS` in `names-format.ts`) are a file format. No ingest and no
other AI conversation reads it, and the AI that makes names is never told the titles of the wiki: the app leaves out those taken.
The stock of people (`output/people.md`, `people.ts`) follows the same rules, with `.dm-second-brain/people.json`: `Looks`, `Manner` and `Wants` are a file format, people have no
name there, and the AI that makes them is never given the geography, the lore pillars or the wiki. What a person wants goes in the notes as something the PCs don't know.
The monsters the DM adapted (`output/monsters.md`, `monsters.ts`) are DM-only too, read by no ingest and no other AI conversation: `From`, `Looks`, `Behaviour` and `Trait` are a file format. The file is
of the open vault, world or campaign, and a campaign also reads its world's. Numbers are always read from `raw/srd/`, never saved there nor changed by the AI (`newNumbers` in `srd-monsters.ts`), and a stat block that isn't
`sound` is shown with a warning, never corrected. `monster-names.ts` is only for the search.

Maps (`output/maps/`) are read only by the Atlas, never by the AI or an ingest:
map suggestions read the place's wiki page only. Exceptions: the region editor sends the AI
the land on screen (`<id>-land.json`), the city editor the city's plan (`<id>-city.json`), the
building editor the building's plan (`<id>-interior.json`), and Make it match the draft, in the
World Studio's Map tab, the step's draft with the map's plan. `src/app/utils/interior/` draws
buildings inside, with no text and no `Math.random`: a secret room leaves no trace in the players'
picture, and room names live only in the plan. Furniture (`arrange.ts`) and windows are told only of the
rooms players see, joined: never of where a secret one was. `LOOK` in its `draw.ts` works as the dungeons' one below.
`src/app/utils/city/` draws cities, villages and castles with the same rules and a `LOOK` of its own, and the land around them: streets and bridges (`ways.ts`) are told
nothing of the places, and a new place changes only the houses of its own cell; `src/app/utils/generate/` makes plans of every kind from a few choices and a seed, with the same rules and no AI, and gives its places no page; things the same everywhere come from `src/app/utils/symbols/`. District and gate names live only in
the plan: players see one only when the DM marked it known. `src/app/utils/region/` draws regions, with a `LOOK` of its own, no text and no
`Math.random`: the same land must give the same picture, and a hidden place no trace in it. Links to Watabou's generators carry no wiki text
but the name in the field. Never copy or translate code from TownGeneratorOS (GPL-3; this app is MIT).
A map's versions (`<id>@<n>…` in `output/maps/`) are DM only: players get the current map only. A locked map's
drawing changes only through a new version, or, for a map made in the World Studio, a correction of
version 1 while no session was played since it was locked.
`src/app/utils/dungeon/` draws dungeons and caves (a dungeon's plan with `style: 'cave'`) with the same rules: no text, no `Math.random`, and
secret rooms and ways laid out after everything else, so that they never move what players see.
Its ink (`ink.ts`) is told only of the shapes shown. A change to how the same plan is drawn raises `LOOK`
(`draw.ts`): maps saved with another look keep their picture, and wait for the DM to redraw them.
The dungeon editor sends the AI the dungeon's plan (`<id>-dungeon.json`). What the party found
(`<id>-play.json`) is DM only, never read by the AI or an ingest, and never part of a version.
`src/app/utils/atlas-check.ts` compares a map with its page, for the DM only: the AI gets that page and the map's plan
only when the DM asks what is missing, and what it says is kept only if it quotes the page. `<id>-check.json` is DM only,
never part of a version. The AI may add a place with no page to a city's plan only by quoting text players know.
`src/app/utils/atlas.ts` alone decides what players see of them: keep every check there.

The app speaks English and Italian (`src/app/i18n/`): the English text in the code is the key, its Italian is in `it.ts`,
and every text on screen goes through `t` of `useT()`, with whole sentences and `{names}` for values. The server speaks English only: its messages
are recognised in `it-messages.ts` when they are shown, and only the values listed in `APP_WORDS` (`translate.ts`) are translated with them:
names the DM gave never are, so don't pass them alone to `t`. A key whose English has two meanings ends with a note, `secret##f`, never shown.
World Studio, Studio, Ingest, one-shot, wiki, SRD and DM stay in English; the glossary is in `docs/superpowers/specs/2026-12-19-italian-design.md`. Nothing translated is ever saved in a campaign or told to the AI: the names of a building's rooms and a session's title follow
the campaign's language (`campaignLanguage()` in `campaign-language.ts`), never the app's; the other words the app saves are in English. The tests list what lacks its Italian.

`docs/superpowers/` holds the designs and plans of past releases, as they were decided: the code and this file win over them.

Before a pull request, run `pnpm test`, `pnpm lint` and `pnpm build`. The tests use a fake
model, so try changes to the AI conversation with the real one, over more than one message.
