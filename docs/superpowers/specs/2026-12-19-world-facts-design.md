# World, campaign, session: part 2, what was played goes to the world

Status: approved by Fabio on 2026-12-19. Follows
[part 1](2026-12-19-world-campaign-design.md).

## Why

Two groups play in one world. When the DM says so, what one group did becomes part of the world, and
from there reaches the other. Nothing moves by itself.

## Decided by Fabio

- The world changes only on the DM's command. Player characters stay in their campaign. Every fact has
  its date in the world. The app never settles a contradiction.
- What moves is **facts**, chosen one by one, not pages or whole sessions.
- When a campaign is made, the DM says whether it can become part of the world. If not (a one-shot, a
  trial), bringing facts to the world is never offered there.

## Approaches

1. **Facts (chosen).** The AI reads what was played and proposes a dated list. The DM picks, and an
   ingest of the world writes them. Each can be taken or left by another group. It costs AI calls and has
   two steps.
2. Pages: compare the campaign's page with the world's and keep one. No AI, but a page mixes dates,
   and things only that group knows.
3. Sessions: bring a whole one. Quickest, but takes along what concerns that group alone.

## Two choices made at the start

**New world** also asks for the rules: SRD 5.2.1, SRD 5.1, or none. Today this is a step of the world's
Studio, which stays, to change it later. All campaigns of the world get its rules and can't change them.
If the download fails, the world is made all the same and the step says what is missing.

**New campaign** asks: *Can what happens here become part of the world?*

- **Yes** (chosen at first): both parts below.
- **No, it stands alone**: no "Bring to the world", now or later. It starts from the world like the
  others and gets the DM's own corrections to it, but not the facts of other groups.

The choice is fixed when the campaign is made. Campaigns made with 0.34.0 count as Yes.

## Bring to the world ("Porta nel mondo")

A button in the campaign, in DM view, when a session or an interlude has been ingested since the last time.

1. The AI reads those recaps and the pages they changed, and proposes the facts. Each has a date, one
   or two sentences, and the pages of the world it touches. It leaves out what only concerns the player
   characters, and calls them "a group of adventurers" unless the DM writes otherwise.
2. For each the DM says **bring**, **not now** (asked again next time) or **only here** (never asked
   again). Text and date can be corrected, and facts added by hand. A fact with no date can't be brought.
3. A map changed in play can go with a fact. It goes whole, as a new version of the world's, with no
   name known and nothing found.
4. The chosen facts are written in the world, in `raw/facts/<campaign>-NN.md`, and the app opens the
   world on their ingest. It is the ingest of today: discussion, proposed changes, review page by page.
5. Where the world already says otherwise, for example because of another group, the ingest lists it and
   asks. It never chooses.

In the world everything is `pg_known: false`, so a fact says nothing of what players know. The campaign
it came from already has it: it isn't asked about it again.

## News from the world ("Novità dal mondo")

The page "The world has changed" gets a first part, with the facts other groups brought. For each:

| Answer | What happens |
|---|---|
| **Accept** | it becomes true in this campaign, hidden from its players until they find out |
| **Postpone** | it is asked again at the next session |
| **Ignore** | here it never happened |

- **Dates.** A fact later than the campaign's present is listed as waiting, with its date, and is asked
  about when the campaign gets there. The present is the date of the last session ingested, or the start
  date before the first. If a date can't be compared, the app says so and asks at once.
- **Pages wait for their facts.** A world page changed by facts no longer follows by itself: otherwise the
  mill would be burnt here before it burns. This changes part 1's table only for those pages.
- **Writing an accepted fact.** Where the page was never changed here, the players don't know it and
  every fact on it is accepted, the world's text is taken, with no AI. Otherwise the accepted facts are
  ingested in the campaign, with the usual review.
- After Ignore, the page is this campaign's own. Later corrections to it in the world are asked about.

A campaign made later starts from the world with all its facts; *When and what changed* says which have
not happened yet.

## Secrets

- The recaps are read only in their own campaign. What reaches the world is the facts the DM chose, in
  the words they saw.
- Another campaign never sees which players or session a fact comes from, only the campaign's name, and
  only in DM view.
- Facts are DM only: every route answers 404 without `mode=dm`, and an accepted fact arrives hidden.

## Failures

- Nothing is brought while an ingest is open in the campaign or in the world.
- A fact counts as brought only when the world's ingest is applied. If it is discarded, the facts go back
  to "not now".
- If a page of the world changed during the ingest, the conflict is shown, as today.

## Not in this part

Player characters in the world, facts going to the world by themselves, merging two campaigns, undoing a
fact already brought (it is corrected in the world, as any page).

## Releases

- **0.35.0**: the two choices at the start, and Bring to the world. Until the next one, pages changed by
  facts wait in the other campaigns.
- **0.36.0**: News from the world.

## Tests

Each answer and each date case; a fact never reaching players; a campaign that stands alone never
offered it, from the API either; ingest discarded half way; two groups with facts on the same page.
Then the real model, over two campaigns of one world.
