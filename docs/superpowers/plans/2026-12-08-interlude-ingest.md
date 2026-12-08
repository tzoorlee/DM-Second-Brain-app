# Interlude Ingest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn interludes into wiki pages from the app, keeping hidden facts hidden.

**Architecture:** Interludes become a fourth kind of ingest source. The existing agent, staging, review and apply stay as they are; the interlude kind adds its own start message, write checks and a "what players see" comparison.

**Tech Stack:** Next.js 16.2.9, React 19, TypeScript, gray-matter, Vitest (node), pnpm.

**Spec:** `docs/superpowers/specs/2026-12-08-interlude-ingest-design.md`

## Global Constraints

- No new dependencies. Vault format 1 and `TEMPLATE_RELEASE` v0.6.0 unchanged.
- App UI in English. No endpoint takes a campaign file path from the browser.
- Session and design ingests behave as before, except for the log bug and the note.
- Call `matter(text, {})`, never `matter(text)`, in new code: without options gray-matter caches a failed parse as an empty one.

## Review Focus

1. Frontmatter by hand: unquoted `date_in_world: 1492-06-03` (YAML makes it a Date), `after_session: 14` or `session-014`: accepted. (Task 1)
2. `pg_known: "false"` as a string on a new page, which the app would show to players: refused. (Task 2)
3. A public page moved, then rewritten as hidden in the same ingest: refused. (Task 2)
4. An interlude ingested from a terminal long ago, with a name or frontmatter the app can't use: not reported as something to fix. (Task 1)
5. The DM breaks the frontmatter while the ingest is open: the ingest stays reachable and can be applied. (Task 1)

---

### Task 1: Interludes as sources

**Files:** Modify `src/app/utils/ingest-sources.ts`, `src/app/utils/brief.ts`, `src/app/components/studio/BriefPanel.tsx`. Test `tests/ingest-sources.test.ts`, `tests/brief.test.ts`.

**Interfaces — Produces:**
- `SourceKind` gains `'interlude'`; ids are `interlude-YYYY-MM-DD-<slug>`, accepted by `isSourceId`.
- `SourceInfo` gains `note?: string`: what to fix for `status: 'invalid-name'` (any kind), or the pending interlude for a session.
- `interludeInfo(id: string): { date: string; after: number } | { problem: string }`
- `latestIngestedSession(): number` (0 when none).

- [ ] **Step 1: Failing tests**
  - `## [1492 | session-03] interlude — Fire (raw/interludes/2026-01-01-fire.md)` in the log: `isSourceIngested('session-03')` is `false`, `isSourceIngested('interlude-2026-01-01-fire')` is `true`.
  - `listSources()` order: sessions, interludes by `after` then file date (`-2` before `-10`), design. README.md is skipped.
  - Accepted: `date_in_world: 1492-06-03`; `after_session` as `14`, `session-14`, `session-014`.
  - `invalid-name` with a note: `Bad Name.md` (rename it), no date (`add date_in_world`), `after_session: session-0` or missing (`add after_session: session-NN`), broken YAML. Logged files are never invalid: with a usable name they are `ingested`, otherwise left out. A broken file whose ingest is open stays `in-progress`.
  - `canStart('interlude-…')`: after 4 with session 4 pending → `ingest session-04 first`; after 4 with only session 10 pending → ok; after 11 with last recap 10 → `save the recap of session 11 first`; an earlier pending interlude → `ingest interlude-… first`; an invalid one blocks nothing.
  - A pending interlude after 3: session 4 can start, and its note names the interlude; session 3 has no note.
  - `fallbackLogLine` → `## [1492-06-03 | session-14] interlude — applied from the app (raw/interludes/…)`, with `unknown date | unknown session` when unreadable; `terminalCommand` → `claude "interlude ingest of raw/interludes/…"`.
  - Brief: a pending interlude gives `{ text, ingestId }` and no `command`; an invalid one shows its note.
- [ ] **Step 2:** `pnpm vitest run tests/ingest-sources.test.ts tests/brief.test.ts` → the new tests FAIL.
- [ ] **Step 3:** Implement. A YAML Date prints as `YYYY-MM-DD`. The session check ignores log lines matching `/^##\s*\[[^\]]*\]\s*interlude\b/i`. Remove the separate interlude list and `command` from the brief.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit `feat: interludes as ingest sources`.

### Task 2: The agent's rules and checks

**Files:** Create `src/app/utils/player-view.ts`. Modify `src/app/utils/ingest-prompts.ts`, `ingest-tools.ts`, `ingest-agent.ts`, `src/app/api/ingest/[id]/route.ts`. Test `tests/player-view.test.ts`, `tests/ingest-tools.test.ts`, `tests/ingest-agent.test.ts`, `tests/api-ingest.test.ts`.

**Interfaces:**
- Consumes: `kindOf`, `interludeInfo`, `latestIngestedSession` (Task 1).
- Produces: `playerView(path: string, content: string | null): string | null` (null = players can't open the page; otherwise its frontmatter without `last_updated`, plus the public body; throws nothing, unreadable pages return the raw text) and `publicChanges(s: IngestState): string[]`; the ingest view gains `publicChanges: string[]`, empty unless an interlude is in review.

- [ ] **Step 1: Failing tests**
  - `playerView`: null for `pg_known: false`, type `secret`, `secrets/x.md`, `index.md`, `log.md`; equal before and after when only the Secrets section or `last_updated` changes; different when public text or another field changes.
  - `publicChanges`: lists a new public page, a public text change and a hidden page made public; not a new hidden page, a Secrets-only change or a page only moved between public folders. Empty for a session ingest.
  - `write_page` in an interlude ingest refuses a new page with `canon_status: prepared`, without `pg_known`, or with `pg_known: "false"`; accepts `established` with `false`. It no longer asks for `first_seen: design`.
  - Refuses `pg_known: false` or `type: secret` on a page players can see, also after it was moved; `move_page` of such a page to `secrets/` is refused. A session ingest still allows all three.
  - `append_log` in an interlude ingest refuses a line without `] interlude —` or without the file.
  - The first message holds the file, the rules of the template's INTERLUDE INGEST and the log format; it mentions later sessions only when `latestIngestedSession() > after`; it never holds the session plan.
- [ ] **Step 2:** Run the four files → the new tests FAIL.
- [ ] **Step 3:** Implement. Compare a moved page with the original at `change.from`. Name INTERLUDE INGEST and its log format in `INGEST_PREAMBLE` and in the `append_log` error.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit `feat: interlude ingest keeps hidden facts hidden`.

### Task 3: Screens

**Files:** Modify `src/app/components/ingest/{api.ts,SourceList.tsx,IngestChat.tsx,ReviewPanel.tsx}`, `src/app/ingest/page.tsx`, `src/app/components/studio/DraftPanel.tsx`, `src/app/globals.css`. Test `tests/ingest-chat.test.ts`, `tests/ingest-review-panel.test.ts`.

**Interfaces — Consumes:** `SourceInfo.note`, `IngestView.publicChanges`. **Produces:** `publicFirst(changes: Change[], publicChanges: string[]): Change[]` (stable order), used inside each review group.

- [ ] **Step 1: Failing tests:** `idForItemFile('raw/interludes/2026-01-01-fire.md')` is `interlude-2026-01-01-fire`; `publicFirst` puts the listed paths first and keeps the order otherwise.
- [ ] **Step 2:** Run both files → FAIL.
- [ ] **Step 3:** Implement: the Interludes group (empty text: "No interludes yet. Write them in the World Studio."), notes in the list and above the chat, the "Interlude" heading for the material, the label **Players will see this** in the list and on the open page, and "N page(s) change what players see: check them first." above the list.
- [ ] **Step 4:** `pnpm test`, `pnpm lint`, `pnpm build` → PASS.
- [ ] **Step 5:** On the scratch campaign with the real model: an interlude with one known and one hidden fact, from the Studio link to Apply, with at least two messages. In Player Safe the hidden fact appears in no page or search. No console errors.
- [ ] **Step 6:** Commit `feat: interludes on the ingest page`.

### Task 4: Docs and version

**Files:** `README.md`, `CHANGELOG.md`, `package.json`.

- [ ] **Step 1:** README: interludes in the ingest section and **+ Interlude**, badge and format table 0.14; changelog 0.14.0 (Added, and the log bug under Fixed); version `0.14.0`.
- [ ] **Step 2:** `pnpm test`, `pnpm lint`, `pnpm build` → PASS.
- [ ] **Step 3:** Commit `docs: interlude ingest (v0.14.0)`.
