# Truths and Fronts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the campaign's hook and truths for the players, and fronts whose moves the AI suggests each time a session is prepared.

**Architecture:** Two Studio steps (ids 10 and 11, shown before Summary) reuse the existing drafts, chat and approval. A pure module reads and edits `output/fronts.md`; a server module keeps the check's state in `.dm-second-brain/studio/fronts.json` and applies the DM's answers. The brief shows fronts first and starts the check.

**Tech Stack:** Next.js 16.2.9, React 19, TypeScript, Vitest, Anthropic SDK with zod structured output. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-08-truths-and-fronts-design.md`

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code.
- Vault format 1, `TEMPLATE_RELEASE` v0.6.0, template unchanged. App UI in English.
- The repository is public: no text copied from the book. Say "signs", not "portents".
- A front never advances without the DM's action. Unticked signs are plans, never facts.
- Fronts never reach an ingest, the wiki, search, the dashboard or `/table`.
- Endpoints take names and texts, never paths; no exact match answers 404.
- Saved states of steps 0 to 9 and of items from 101 keep working.
- Every task ends with `pnpm test`, `pnpm lint` and `npx tsc --noEmit` green, then one commit with the attribution line.

## Review Focus

1. A sign written by hand as `- text` or `* [X] text`, or a file with CRLF, still shows and can be ticked (Task 1).
2. Two tabs, or React's double effect, open + Session together: one AI call, not two (Task 4).
3. The DM edits or renames a front while the check runs: its suggestion is dropped, never applied to another sign (Task 4).
4. An older Fronts draft saved after a sign was ticked in + Session keeps the tick (Task 3).
5. Accepting an off-screen sign with an empty date changes nothing: no tick, no interlude (Task 4).

## Files

| File | Responsibility |
|---|---|
| `src/app/utils/fronts-format.ts` (new) | Pure: parse and edit the fronts file |
| `src/app/utils/fronts.ts` (new) | The file on disk, the check, suggestions and reminders |
| `src/app/api/studio/fronts/route.ts` (new) | Mark, stop, resume, accept, dismiss |
| `src/app/api/studio/fronts/check/route.ts` (new) | Runs the check when it is due |
| `src/app/components/studio/FrontsGroup.tsx` (new) | Fronts in the brief |
| `src/app/components/studio/pitch.ts` (new) | Pure: the text copied for the players |
| `worldbible.ts`, `studio-steps.ts`, `studio-ai.ts`, `studio-prompts.ts`, `studio-inherited.ts`, `brief.ts` in `src/app/utils/` | Extended |
| `api.ts`, `StepList`, `SummaryStep`, `DraftPanel`, `BriefPanel` in `src/app/components/studio/`, `src/app/studio/page.tsx`, `api/studio/route.ts`, `api/studio/steps/[n]/route.ts` | Extended |

---

### Task 1: Fronts format

**Files:** Create `src/app/utils/fronts-format.ts`. Test `tests/fronts-format.test.ts`.

**Interfaces — Produces:**

```ts
export interface Sign { text: string; done: boolean; session: number | null }
export interface Front { name: string; goal: string; signs: Sign[]; stopped: boolean; stoppedSession: number | null; state: 'active' | 'stopped' | 'complete' }
export const EMPTY_FRONTS: string; // "# Fronts\n\n"
export function parseFronts(markdown: string): Front[];
// null when the front or the sign is not there; session 0 writes no "(session-NN)"
export function markSign(markdown: string, front: string, sign: string, done: boolean, session: number): string | null;
export function setStopped(markdown: string, front: string, stopped: boolean, session: number): string | null;
// Marks and Stopped lines on disk win, unless the draft changed them since `base`
export function keepFrontMarks(draft: string, onDisk: string, base?: string): string;
```

`text` excludes the box and the trailing `(session-NN)`. A `- **Label**:` line is never a sign. A front with no signs is active. `**Stopped**` goes right after `**Goal**`, or first in the section. Sessions are written with two digits, like recap file names.

- [ ] **Step 1: Failing tests**, with the spec's Salt Baron example as `MD`:
  - `parseFronts(MD)[0]` equals `{ name: 'The Salt Baron', goal: 'control the harbour', signs: [{ text: 'Fishing boats stop going out', done: true, session: 13 }, { text: 'The fishermen disappear', done: false, session: null }, …], stopped: false, stoppedSession: null, state: 'active' }`; The Guild is `stopped` with `stoppedSession: 14`; all signs done gives `complete`.
  - `- a`, `* [X] b`, `1. c` and CRLF give three signs, `b` done; ticking `a` keeps CRLF.
  - `markSign(MD, 'The Salt Baron', 'The fishermen disappear', true, 15)` contains `- [x] The fishermen disappear (session-15)` and changes no other line; unticking it gives back `MD`; an unknown front or sign gives `null`.
  - `setStopped` then resume gives back the original text.
  - The same sign text in two fronts: only the named front changes.
  - `keepFrontMarks`: a tick on disk survives an older draft; a mark changed in the draft since `base` wins; a Stopped line on disk survives.
- [ ] **Step 2:** `pnpm vitest run tests/fronts-format.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: fronts format`.

### Task 2: Hook and truths step

**Files:** Modify `worldbible.ts`, `studio-steps.ts`, `studio-ai.ts`, `studio-prompts.ts`, `studio-inherited.ts`, `api/studio/route.ts`, `api.ts`, `StepList.tsx`, `SummaryStep.tsx`, `DraftPanel.tsx`, `studio/page.tsx`. Create `components/studio/pitch.ts`. Test `studio-steps`, `studio-ai`, `worldbible`, `inherit-world`, `api-studio`, new `pitch.test.ts`.

**Interfaces — Produces:**

```ts
// studio-steps.ts: { n: 10, id: 'truths', title: 'Hook and truths', kind: 'worldbible',
//   headings: ['Campaign Hook', 'Campaign Truths'] } between steps 8 and 9
export function stepNumber(n: number): number; // position on screen, from 1; 0 for step 0
// StepSummary (api.ts) and GET /api/studio steps gain: position: number
// worldbible.ts: WORLD_BIBLE_HEADINGS gains both headings after 'Setting'
export function removeSections(markdown: string, headings: string[]): string;
// pitch.ts
export function playersText(draft: string): string; // the hook, a blank line, the truths
```

- [ ] **Step 1: Failing tests:**
  - step ids are `[…, 'start', 'truths', 'summary']`; `stepNumber(8)`, `(10)`, `(9)` give 8, 9, 10; a saved `step-9.json` still loads as the Summary.
  - approving step 10 on a world bible without the sections adds both between `## Setting` and `## Tone and Atmosphere` and leaves the rest byte for byte.
  - `buildSystem(10)` contains `9 of 10`; its goal tells the AI that the players read this text.
  - approving step 10 with the fake model sends a check whose system contains `TRUTHS_COHERENCE`.
  - `copyWorld` leaves both sections out of the new campaign and the source unchanged.
  - `playersText('## Campaign Hook\nStop the baron.\n\n## Campaign Truths\n- a\n- b\n')` is `'Stop the baron.\n\n- a\n- b'`; placeholders in brackets are left out.
- [ ] **Step 2:** `pnpm test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `TRUTHS_COHERENCE` asks to report as a warning any truth that gives away a secret, with the file that holds it. Replace every displayed `n` with `position`, and `s.n < 9` in the Summary with `s.kind !== 'summary'`. **Copy for the players** is a button in `DraftPanel` for step 10, disabled while `playersText` is empty; a clipboard failure is shown.
- [ ] **Step 4:** `pnpm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: hook and truths step`.

### Task 3: Fronts step

**Files:** Modify `studio-steps.ts`, `studio-ai.ts`, `studio-prompts.ts`, `api/studio/steps/[n]/route.ts`, `api.ts`, `DraftPanel.tsx`, `studio/page.tsx`. Test `studio-steps`, `studio-ai`, `api-studio`, `ingest-agent`, `inherit-world`.

**Interfaces — Consumes:** Task 1's `EMPTY_FRONTS`, `keepFrontMarks`, `parseFronts`.
**Produces:**

```ts
// studio-steps.ts: { n: 11, id: 'fronts', title: 'Fronts', kind: 'fronts', file: FRONTS_FILE } before step 9
export const FRONTS_FILE = 'output/fronts.md'; // added to ALLOWED
export const keepsMarks = (kind: StepKind) => kind === 'session' || kind === 'fronts'; // these use draftBase
// studio-ai.ts
export function frontsContext(): string; // '' without fronts
```

- [ ] **Step 1: Failing tests:**
  - step 11 starts from `EMPTY_FRONTS`, may edit any section and writes only `output/fronts.md`; `stepNumber(9)` is now 11.
  - save a draft, tick a sign on disk, save the older draft with its `base`: the tick is kept.
  - `buildContext` for steps 10 and 11 and for prepare, interlude and session items contains the fronts and the rule "Ticked signs happened. The others are plans"; steps 1 to 8 don't contain them. With `replacing`, step 11 leaves out the old file.
  - neither the session ingest nor the design ingest request contains a front's name.
  - a campaign made from this world has no `output/fronts.md`.
- [ ] **Step 2:** `pnpm test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Replace the `kind === 'session'` tests that guard `draftBase` with `keepsMarks`; `DraftPanel` reloads text and base after saving whenever `step.draftBase` is set. The brief for step 11: about three fronts (villain, faction or disaster), a goal, three signs the characters could notice, in order; write the file's exact line format; keep existing marks; vague is fine. The session brief gains: the next sign of a front can become a clue or a scene.
- [ ] **Step 4:** `pnpm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: fronts step`.

### Task 4: The check and the answers

**Files:** Create `src/app/utils/fronts.ts`, both fronts routes. Modify `studio-ai.ts` (model), `studio-prompts.ts`, `brief.ts`, `tests/helpers.ts` (fake model). Test `tests/fronts.test.ts`, `tests/api-fronts.test.ts`.

**Interfaces — Consumes:** Task 1, `createItem`, `itemStatus`, `recapNumbers`, `readRecap`, `resolveInCampaign`, `getStudioModel('prep')`.
**Produces:**

```ts
export type MoveKind = 'off-screen' | 'in-play' | 'stopped';
export interface FrontMove { front: string; kind: MoveKind; reason: string; interlude: string } // interlude: '' unless off-screen
// StudioModel gains: checkFronts(system: string, prompt: string): Promise<FrontMove[]>
export interface Suggestion extends FrontMove { id: string; sign: string | null } // sign: the next one; null for 'stopped'
export interface FrontsView { fronts: Front[]; suggestions: Suggestion[]; reminders: { front: string; sign: string; item: number }[]; due: boolean; skipped: number }
export function frontsView(): FrontsView;
export function checkFronts(model: StudioModel): Promise<FrontsView>;
export function setSign(front: string, sign: string, done: boolean): void;
export function setFrontStopped(front: string, stopped: boolean): void;
export function acceptSuggestion(id: string, dateInWorld?: string): { item: number | null };
export function dismissSuggestion(id: string): void;
// Brief gains: fronts: FrontsView
```

`.dm-second-brain/studio/fronts.json` holds `{ checked, suggestions, reminders, skipped }`. `checked` starts at the latest recap (0 before play) when the file is first approved, or first seen. `due` means an active front and a recap after `checked`. `POST /api/studio/fronts` takes `{ action: 'mark', front, sign, done }`, `{ action: 'stop', front, stopped }`, `{ action: 'accept', id, dateInWorld? }` or `{ action: 'dismiss', id }`. It answers the new `FrontsView`, plus `item` for accept.

- [ ] **Step 1: Failing tests**, with fronts approved after session 13 and then a recap 14:
  - `due` is false before recap 14, true after; a file written by hand with 13 recaps is not due.
  - the check sends the fronts, the world bible, recap 14 and the interludes, not recap 13. With 7 unchecked recaps it sends the last 5 and `skipped` is 2.
  - after a check `due` is false and the suggestions survive a fresh read; an empty answer also counts as checked; a thrown error leaves `due` true.
  - two `checkFronts` calls at once call the model once.
  - unknown, stopped and complete fronts, and a second move for one front, are ignored.
  - a sign ticked, reworded or removed, or a front renamed or stopped, during the check or after it: the suggestion is gone and accepting it answers 404.
  - accepting `in-play` ticks the sign with the latest session; `stopped` adds the Stopped line; neither creates an item.
  - accepting `off-screen` without a date answers 400 and changes nothing. With a date it ticks the sign and creates an interlude titled with the sign, `after_session` the latest one, whose draft holds the frontmatter, the title and the move's `interlude` text.
  - the reminder lasts until that interlude is approved or the sign is unticked; the draft stays.
  - dismissing removes the suggestion; a check after the next recap may bring it back, and a pending one survives a check that says nothing about its front.
  - `briefText` has no suggestions in it.
  - routes: no AI credentials on check answers 503 and leaves `due`; bad input 400; unknown front or sign 404.
- [ ] **Step 2:** `pnpm vitest run tests/fronts.test.ts tests/api-fronts.test.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** Share one running check per campaign root. Re-read file and state after the model answers, and drop what no longer matches. Create the interlude before ticking, so a refused date changes nothing. The prompt asks for at most one move per active front, always the next unticked sign, a reason naming the session, the campaign's language, and an empty list when nothing clearly moves; `interlude` is two or three sentences ending with a line saying that the PCs don't know.
- [ ] **Step 4:** `pnpm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: the AI suggests how fronts move`.

### Task 5: Fronts in "Where we left off"

**Files:** Create `components/studio/FrontsGroup.tsx`. Modify `BriefPanel.tsx`, `DraftPanel.tsx`, `studio/page.tsx`, `api.ts`, `globals.css`.

**Interfaces — Consumes:** `FrontsView` and the two routes.
**Produces:** `FrontsGroup({ view, aiAvailable, onOpenItem }: { view: FrontsView; aiAvailable: boolean; onOpenItem: (n: number) => void })`.

- [ ] **Step 1: Build.** First group of the brief, open; hidden without fronts. Each front shows its goal, signs as checkboxes and **Stop** or **Resume**. When `due` and `aiAvailable`, it starts the check and shows "Checking the last sessions…"; an error shows with **Try again**; `skipped` shows how many recaps were left out. A suggestion shows its sign, reason, **Accept** and **Not yet**; Accept on off-screen opens a field for the in-world date. A reminder shows "Interlude still to write" and opens the item. A failed action shows its error and reloads the view.
- [ ] **Step 2: Try it in Chrome** on a scratch campaign with `VAULT_PATH`, on port 3217: both new steps, Copy for the players, each kind of answer, a reload during the check, no AI, and a 500px window. Then search the responses of `/`, `/table`, `/api/search` and `/api/entity` in player mode for a front's name. Expected: none, and no console errors.
- [ ] **Step 3:** `pnpm test`, `pnpm lint`, `npx tsc --noEmit`. Expected: green.
- [ ] **Step 4: Commit** `feat: fronts in Where we left off`.

### Task 6: Real model, docs and version

**Files:** Modify `README.md`, `AGENTS.md`, `CHANGELOG.md`, `package.json`.

- [ ] **Step 1: Real model** on the scratch campaign: two messages in the Fronts step; then a check over a recap where one front is ignored, one sign happens in play and one front is defeated. Expected: one move of each kind, in the campaign's language. Tune the prompt if not.
- [ ] **Step 2: Docs.** README: eleven steps, both new ones, the check and its cost (one call per new recap), the endpoints, badge and format table for 0.13.x, credit to *Dungeon World*. AGENTS: fronts are DM-only, their labels are a file format, and step ids never change. Changelog 0.13.0.
- [ ] **Step 3:** `pnpm test`, `pnpm lint`, `pnpm build`. Expected: green.
- [ ] **Step 4: Commit** `docs: truths and fronts (v0.13.0)`.
