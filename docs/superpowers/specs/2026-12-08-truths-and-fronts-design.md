# Truths and fronts — design

Date: 2026-12-08 · Target: app 0.13.0 · Template unchanged (vault format 1) ·
Status: approved by the DM on 2026-12-08

## Intent

Give the campaign a pitch the players can build characters on, and keep the big forces of
the story moving between sessions without the DM having to remember them.

The ideas (campaign hook, six truths, fronts) come from Michael E. Shea's *Return of the
Lazy Dungeon Master*; fronts come originally from *Dungeon World*. All wording is ours.

**Goals**

- A hook and six truths ready to read or send to the players before session zero.
- Fronts that come back every time a session is prepared, in their current state.
- What happens off-screen becomes history only when the DM says so.

**Non-goals**

- Interlude ingest in the app (a good next step, separate work).
- Fronts on the table screen; links between fronts and wiki pages; a required number of
  truths or fronts.

**Anti-goals**

- A front that advances by itself.
- A future sign treated as true by the AI, the wiki or the ingest.
- A front, or a secret inside a truth, reaching the players.

## Decided with the DM

- Truths and fronts are separate: truths are for the players, fronts for the DM only.
- The AI suggests how fronts move and the DM accepts or refuses.
- It does so when + Session is opened, not after the recap and not during the ingest.

## Approaches

| When the AI suggests | Trade-off |
|---|---|
| When the recap is saved | The game is fresh, but it adds a review at the end of the night |
| During the session ingest | Reuses a review, but misses terminal ingests and mixes played with off-screen events |
| **When + Session opens (picked)** | **No extra step after play, and no recap is skipped; suggestions wait until the next preparation** |

## 1. Two new Studio steps

Placed after Starting point and before Summary. Both are optional: they never block the
Summary or the design ingest.

Step numbers are the ids of saved drafts, so the existing ones stay as they are: the new
steps are 10 and 11 internally. The screen and the prompts number steps by position
(1 to 11, Summary last).

**Hook and truths** writes two sections of `raw/world-bible.md`, so every later check
respects them:

- `## Campaign Hook`: one sentence, what the characters must do.
- `## Campaign Truths`: six facts that set this campaign apart, one line each.

The AI keeps secrets out and warns when a truth gives one away. **Copy for the players**
copies only these two sections, without headings meant for the app. Older world bibles get
the sections on the first save. They belong to one campaign: "Start from the world of…"
does not copy them.

**Fronts** writes `output/fronts.md`.

## 2. The fronts file

It lives in `output/`, like session plans: not canon, never searched, never ingested, not
copied to a new campaign. The Studio's write allow-list gains this one file.

```markdown
# Fronts

## The Salt Baron
- **Goal**: control the harbour
- [x] Fishing boats stop going out (session-13)
- [ ] The fishermen disappear
- [ ] The baron's flag flies over the lighthouse

## The Guild
- **Goal**: …
- **Stopped**: session-14
- [ ] …
```

- Three fronts with three visible signs each is what the AI suggests, not a limit.
- `(session-NN)` is the last session played when the sign came true.
- `**Goal**` and `**Stopped**` are fixed English labels; the rest is in the campaign's
  language. Unknown lines are kept as they are.
- A front is *active*, *stopped*, or *complete* (every sign came true).
- Saving an older draft of the step keeps marks made meanwhile in + Session, as session
  plans already do with clues.

## 3. Fronts in "Where we left off"

The first group of the brief, open by default: each front with its goal, its signs and
its state. The DM can tick or untick a sign, and stop or resume a front, by hand. This is
all there is without AI credentials.

**The check.** Opening the next session's plan runs it when there are AI credentials, an
active front and recaps not checked yet. It runs once per new recap, in the background: the
plan is usable meanwhile.

- It reads the fronts, the world bible, every unchecked recap (up to the last 5; the app
  says when it left some out) and the interludes. It uses the `prep` model.
- For each active front it returns at most one suggestion, with a one-sentence reason that
  names the session:
  - **off-screen**: the next sign came true while the party was elsewhere;
  - **in play**: the recap shows the sign already happened;
  - **stopped**: the party ended this front.
- No suggestion is a normal answer.
- Suggestions and the last session checked are kept in `.dm-second-brain/studio/`, so a
  reload neither loses them nor pays again. If the check fails, nothing is marked as
  checked and the brief shows the error with **Try again**.
- Fronts written after some sessions start from now: earlier recaps are not checked.

**Answers**

- **Accept** on *in play* or *stopped* updates the file. No interlude: the recap already
  says it.
- **Accept** on *off-screen* asks for the in-world date, ticks the sign and creates an
  interlude draft with the sign's text and the line "The PCs don't know.", in the
  campaign's language, for the DM to finish and approve as usual.
- **Not yet** drops the suggestion; the next recap may bring it back.

Until that interlude is approved, the brief shows "Interlude still to write" with a link.
Unticking the sign removes the reminder; the interlude draft stays.

A suggestion whose sign changed meanwhile is dropped instead of applied.

## 4. What the AI knows

- + Session, + Prepare and + Interlude receive the fronts with one rule: ticked signs
  happened, the others are plans and must not be told as facts.
- + Session may turn the next sign of a front into a clue or a scene.
- The session and design ingests never receive the fronts. They read the truths through
  the world bible.

## 5. Safety

- Only the Studio reads the fronts. No page or endpoint used in Player Safe returns them.
- Endpoints take a front's name and a sign's text, never a path; text that does not match
  exactly answers 404.

## 6. Tests and docs

Vitest with the fake model: parsing and marks (hand-written lines, CRLF); saved states of
steps 1 to 9 still load; world bibles without the new sections; truths and fronts absent
from an inherited world; each kind of suggestion; a check runs once per recap and again
after a failure; stale suggestions; no fronts in either ingest.

The check is also tried with the real model before the pull request. README, AGENTS and
changelog are updated.

## Left to the builder

File and component names, styling within the current look, wording of the prompts.
