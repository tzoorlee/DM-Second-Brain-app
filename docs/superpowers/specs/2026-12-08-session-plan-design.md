# Session plan and table view — design

Date: 2026-12-08 · Target: app 0.12.0 · Template unchanged (vault format 1) ·
Status: approved by the DM on 2026-12-08

## Intent

The DM prepares each session before play and uses the app to keep everything coherent
and remembered. **+ Session** shows what is still open in the campaign, helps write a
short plan with the AI, and puts that plan on the DM's laptop during play.

The method follows the eight preparation steps of Michael E. Shea's *Return of the Lazy
Dungeon Master*, in our own words.

**Goals**

- Nothing open gets forgotten: the reminder is compiled by code, not by the AI's memory.
- A plan for a 3-hour session takes about half an hour.
- At the table, a clue, a place or a wiki page is found at a glance.
- What the players learn reaches the recap, and from there the wiki.

**Non-goals (later, or never)**

- Campaign hook, six truths and fronts in the World Studio; ready-made names; a wish list
  field on PC pages. These come next, as separate work.
- Encounter calculator, SRD stat blocks at the table, dice, initiative, maps, printing.
- Interlude ingest from the app.

**Anti-goals**

- A plan that becomes canon by itself. An unrevealed clue is not true yet.
- A plan visible to the players.
- Text, tables or maps copied from the book: the repository is public.

## Decided with the DM

- Sessions last about 3 hours; the plan is used on a laptop.
- The approach below (B), and unrevealed clues are kept instead of thrown away.
- A dedicated table screen (mockup B), with a search field always visible.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| A | Reuse the Studio chat as it is | Cheapest, but the AI gets at most 5 wiki pages per message, cut to 4,000 characters, and no recaps |
| **B** | **Brief compiled by code, plus read-only wiki tools for the AI** | **Complete and works without AI; only as current as the wiki, so missing ingests are flagged** |
| C | An agent that explores the whole wiki by itself | Slower, costlier, and the DM can't tell what it missed |

The DM picked **B**.

## 1. The plan file

`output/session-NN-plan.md`, where NN is the next session (highest recap + 1, two digits).
The template already reserves `output/` for session prep and calls it not canon. It is
outside `wiki/`, so search never lists it, and design ingest never reads it.

Fixed English headings, in this order, whatever the campaign's language:

| Heading | Content for 3 hours |
|---|---|
| `## Characters` | one line per PC: what they want now, what ties them to this session |
| `## Strong start` | one or two sentences: what is happening, the hook, the action |
| `## Scenes` | 3–6, a few words each |
| `## Secrets and clues` | 10, one sentence each, not tied to who or where reveals them |
| `## Locations` | about 5: evocative name and three features |
| `## NPCs` | name, role in the story, a known character to play them like |
| `## Monsters` | what makes sense in the story, with rough numbers |
| `## Rewards` | one or two, tied to a PC or to the story |

The numbers guide the AI; the app does not enforce them. Wiki entities are written as
`[[slug|Name]]`.

Each clue is a checkbox line, readable in any editor:

- `- [ ] text`: not revealed
- `- [x] text`: revealed at the table
- `- [-] text`: discarded by the DM

Saving a new version of a plan keeps the marks already on disk for clues whose text did
not change. A mark the DM changed in the draft itself wins over the file. A plan is editable until its session's recap exists, then read-only.

## 2. The brief: "Where we left off"

Compiled from the files on every read, never cached. It shows above the draft in the
Studio, each group expandable, and each page opens its sheet.

- **Last recap**: title and text.
- **PCs**: every `pc` that is not dead or retired, with Current State and Relationships.
- **Quests**: `pending` and `active`, with the session of `last_updated`; marked *stalled*
  when that is 3 or more sessions ago.
- **Secrets**: `secret` pages that are `hidden` or `partly-revealed`.
- **Never played**: pages with `canon_status: prepared`, except secrets, quests and
  history pages.
- **Leftover clues**: every `[ ]` clue of earlier plans. When the same text appears in
  several plans, only the latest counts. **Reuse** adds it to the current draft;
  **Discard** marks it `[-]`; left alone, it comes back next time.
- **Warnings**: recaps, interludes and design files not ingested yet, with a link to the
  ingest page (interludes: the terminal command).

Before session 1 there is no recap: the brief shows the starting point, the PCs if their
pages exist, and the prepared pages.

## 3. + Session in the Studio

- A third button next to + Prepare and + Interlude, **available before the first session
  too**. No form: it opens the next session's plan, creating it if needed. One plan per
  session.
- It is a new Studio item kind, `session`, on the existing items, state, chat, proposals
  and approval. It uses the `prep` model. The Studio may write only
  `output/session-\d+-plan.md` in `output/`.
- **Context**: world bible, house rules, worldbuilding and interludes as today, the brief,
  `wiki/index.md` and the last two recaps in full.
- **Read-only tools** for this kind: `search_wiki(query)`, `read_page(path)` (only pages
  the search index lists) and `read_recap(session)`. Up to 16 rounds per message, instead
  of 8. The chat shows each page read.
- **Behaviour**: start from the PCs; offer three strong starts; prefer prepared pages and
  leftover clues over new inventions; read a page before relying on it; report
  contradictions with established pages; say when a fight looks deadly for the party (an
  estimate, not a calculation).
- **Save plan** runs the coherence check against the same context plus every wiki page the
  plan links to (up to 30 pages of 4,000 characters; the app says when it had to cut).
  Unrevealed clues may be surprising, but may not contradict what was played.
- Without AI credentials the DM sees the brief and writes the plan by hand.

## 4. At the table

A new page, `/table`, opened from the campaign menu, from the dashboard and after
**Save plan**.

```
┌──────────────────────────────────────────────────────────────────┐
│ Session 15    [ Search the wiki…            / ]   DM | Player Safe │
├────────────────────────────────────────────┬─────────────────────┤
│ Strong start                               │ Session notes       │
│ Clues 3/10          Locations              │ …                   │
│ [x] …               NPCs                   │ - Revealed: …       │
│ [ ] …               Monsters               │                     │
│ Scenes              Rewards · Characters   │ [Save recap]        │
└────────────────────────────────────────────┴─────────────────────┘
```

- **Search** is always visible; `/` focuses it. Results open the entity sheet over the
  plan, as do the plan's links. Esc closes it. Notes stay visible and usable.
- **Ticking a clue** marks it in the plan file and adds `- Revealed: <text>` to the notes.
  Unticking removes the mark, and the line if it was not edited. If the file can't be
  written, the tick reverts and the error is shown.
- **Notes** are the dashboard's note taker, extracted into a shared component: same draft,
  autocomplete, Ctrl/Cmd+S and "Ingest it now". Two open tabs stay in sync through the
  browser's `storage` event.
- After the recap is saved, the played plan stays on screen until the page is reloaded.
- With no plan, the page still has search and notes, plus a link to + Session.
- Below 1024px, one panel at a time, like the dashboard.

## 5. Player Safe

- `GET /api/plan` returns the plan only with `mode=dm`; any other or missing mode answers
  404. The page also drops the plan from memory when the mode changes.
- Search and sheets use the existing player mode.
- The chosen mode is kept for the browser tab and shared by the dashboard and `/table`.
  Today it resets to DM on every load, so a reload or a change of page while sharing the
  screen would show the secrets.
- The notes stay visible in Player Safe, as they are today.

## 6. After the session

The session ingest receives the plan as reference, marked "not canon", so a place or NPC
that was played keeps its prepared details. Only revealed clues, Locations, NPCs, Monsters
and Rewards are sent: never Scenes, Strong start, Characters or unrevealed clues. The agent
uses them only for things the recap says happened, and the DM still reviews every page.

## 7. API

- `GET /api/plan?mode=dm`: the next session's plan, or `plan: null`.
- `POST /api/plan/clue` with `{ session, text, mark }`, `mark` being `open`, `revealed` or
  `discarded`. Session is a number; the text must match a clue of that plan exactly (404
  otherwise).
- `GET /api/studio/brief`: the brief.
- `POST /api/studio/items` accepts `{ "kind": "session" }`.

No endpoint takes a file path from the browser.

## 8. Tests and docs

Vitest, with the fake model where the AI is involved:

- plan parsing, marks kept on save, read-only once the recap exists;
- each group of the brief, with and without sessions; leftover clues across plans;
- the write allow-list and the read tools' limits;
- `/api/plan` hidden without `mode=dm`;
- what the ingest receives from the plan, above all that unrevealed clues are absent.

README: + Session, `/table`, credit to the book, and the outdated version badge and vault
format table. Changelog entry for 0.12.0.

## Left to the builder

Component and file names, styling within the app's current look, and wording of the
prompts.
