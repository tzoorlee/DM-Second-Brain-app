# Interlude ingest — design

Date: 2026-12-08 · Target: app 0.14.0 · Template unchanged (vault format 1) ·
Status: approved by the DM on 2026-12-08

## Intent

Fronts now create interludes between sessions, and turning one into wiki pages still needs
a terminal. The DM does it in the app, without leaking to the players what their characters
didn't see.

**Non-goals**: judging by code whether a sentence is a secret; changing the template; a
separate ingest for interludes.

**Anti-goals**: a hidden fact in public text that the DM didn't notice; an interlude that
overwrites what happened after it.

## Approaches

Extend the ingest used for sessions and design (picked: the only sensible one). A separate
flow would duplicate discussion, staging, review and apply.

## Design

- **Where**: an **Interludes** group on the Ingest page, between Sessions and Design;
  **Ingest it now** on an approved interlude in the Studio; a link in the warnings of
  "Where we left off". Same steps as today: discussion, Proceed, review, apply.
- **Rules for the AI**: the template's INTERLUDE INGEST, repeated in the first message, so
  it also works in campaigns whose `CLAUDE.md` lacks it.
- **Refused by the app** during an interlude ingest:
  - a new page without `canon_status: established` and a `pg_known` of `true` or `false`;
  - hiding a page the players can see (`pg_known: false`, type `secret`, or a move to
    `secrets/`);
  - a log entry that is not of type `interlude` or doesn't name the file.
- **Review**: pages where what players can see changes are marked **Players will see this**,
  come first in their group, and are counted above the list. `last_updated` alone doesn't
  count. A page that can't be read counts as visible.
- **Order**: an interlude waits for every recap up to its `after_session`, and for earlier
  interludes (by `after_session`, then file date). It also waits when its `after_session` is
  later than the last recap. A session never waits for an interlude: it shows a note.
- **Late interludes**: when a later session is already in the wiki, the AI is told to add
  the interlude to the history without overwriting later facts or moving `last_updated` back.
- **Files written by hand**: a wrong name, a missing `date_in_world` or a wrong
  `after_session` is shown with what to fix, and doesn't block the others.
- **Bug fixed**: an interlude's log line, `## [date | session-14] interlude — …`, no longer
  makes session 14 look ingested.

Left to the builder: names, styling within the current look, wording of the prompts.
