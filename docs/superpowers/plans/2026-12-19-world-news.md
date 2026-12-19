# News from the world (0.36.0) Implementation Plan

Spec: `docs/superpowers/specs/2026-12-19-world-facts-design.md`, release 0.36.0. Executed directly in the
session, one reviewer at the end.

**How it works:** the world's record (`.dm-second-brain/facts.json`) also keeps the text of each page
before and after each file of facts. A campaign goes through those changes in order, page by page: first it
follows the world as it was before the facts, then, once each fact has its answer, it takes the text after
them, or keeps its own page and notes that text as the one it answered. The DM's corrections, before or
after, are told apart from the facts. The answers are in the campaign's `.dm-second-brain/world-news.json`.

- [x] **1. Dates** (`calendar-format.ts`): compare two dates, or say it can't be done.
- [x] **2. The world's record** (`world-batches.ts`): text before and after; a discarded ingest that had
  written pages puts them back.
- [x] **3. Answers** (`world-news.ts`): accept, postpone, ignore, waiting for its date; the file of accepted
  facts for the campaign's ingest, `raw/facts/world-NN.md`.
- [x] **4. Following** (`world-link.ts`): pages and maps go through the facts in order. A campaign that
  stands alone counts as ignoring them all.
- [x] **5. Ingest in the campaign**: its prompt; the app refuses any change to what players read.
- [x] **6. Interface**: first part of "The world has changed", dashboard notice.
- [x] **7.** README, CHANGELOG, AGENTS.md; tests, lint, build; real model; browser; reviewer.

**Review focus:** a fact reaching players · an ignored or future fact arriving inside a page · a correction
of the DM lost or never asked · two files of facts on one page with different answers · stopping half way.
