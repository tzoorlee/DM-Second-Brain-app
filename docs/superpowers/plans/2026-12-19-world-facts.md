# Bring to the world (0.35.0) Implementation Plan

Spec: `docs/superpowers/specs/2026-12-19-world-facts-design.md`, release 0.35.0. Executed directly in the
session, one reviewer at the end.

**How it is kept:** the campaign's `.dm-second-brain/world-facts.json` holds the facts and the DM's answers.
Sent ones are a file of the world, `raw/facts/<campaign>-NN.md`: whether they were brought is read from the
world's log, never noted twice. `.dm-second-brain/facts.json` in the world says which pages and maps each
file changed; a campaign's `world.json` says which files it already has, and whether it stands alone.

- [x] **1. Choices at the start**: rules in New world; "can become part of the world" in New campaign.
- [x] **2. Facts in the campaign** (`world-facts.ts`): what is due, the AI's list, answers, send, take back.
- [x] **3. Ingest of facts in the world**: source kind `facts`, its prompt, checks on pages and log, discard
  removes the file, apply records pages and takes the maps (`world-batches.ts`).
- [x] **4. Pages wait** (`world-link.ts`, `world-maps.ts`): pages and maps changed by another group's facts
  don't follow; the campaign a fact came from isn't asked.
- [x] **5. Interface**: `/world/bring`, notice, menu, ingest list.
- [x] **6.** README, CHANGELOG, AGENTS.md; tests, lint, build; real model; browser; reviewer.

**Review focus:** a campaign that stands alone offering it from the API · a fact or map reaching players ·
writing in the world without the DM · a failure half way · two campaigns on the same page.
