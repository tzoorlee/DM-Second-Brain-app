# Campaigns in a world (0.34.0) Implementation Plan

Spec: `docs/superpowers/specs/2026-12-19-world-campaign-design.md`, release (b). Executed directly in
the session, one reviewer at the end.

**Constraints:** vault format and template release don't change. Only ids cross the API; a page's path
sent by the browser is matched against the list, never resolved. Nothing from the world arrives visible to
players. The world's folder is only read. Steps are never renumbered: *When and what changed* is 13.

**How the app knows what changed:** `.dm-second-brain/world/wiki/<page>` in the campaign is the world's
text it last took or answered. World ≠ base: the world changed. Campaign ≠ base: the campaign did.
`pg_known`, `canon_status`, `first_seen` and `last_updated` never count. For maps, a hash in
`.dm-second-brain/world.json`.

- [ ] **1. Pages** (`world-link.ts`): `compareWorld`, `followWorld(link, first)`, `choosePage`. Index line
  and log entry. Tests: each row of the table.
- [ ] **2. World bible, SRD, setting** (`world-link.ts`, `worldbible.ts`): the world's sections follow, the
  campaign's deviations stay after them.
- [ ] **3. Maps** (`world-maps.ts`): arrive not shown, without players' picture, names known or play, one
  version if locked; taking one the campaign changed adds a version. A map with no page yet stays in the
  world; one being changed there arrives as last locked.
- [ ] **4. Creation** (`campaigns.ts`, `api/campaigns`): `{ name, world }`, refused until the world's design
  is ingested. "Start from the world of another campaign" goes away; campaigns made so still open.
- [ ] **5. Studio and ingest**: steps 1 13 5 8 10 11 9; the AI reads the world and can't change it; the
  first design ingest proposes what the characters know and brings pages to the campaign's time.
- [ ] **6. Interface**: picker, notice on the dashboard, `/world` to answer, `api/world` (DM only, nothing
  written while an ingest is open).
- [ ] **7.** README, CHANGELOG, AGENTS.md; tests, lint, build; real model; browser; reviewer.

**Review focus:** a leak to players (page, map picture, known name, play) · a page edited by hand or with
broken frontmatter · a page or map removed in the campaign · two tabs answering · a failure half way.
