# Session plan and table view Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add **+ Session** to the Studio (a code-compiled brief, an AI-assisted plan) and `/table`, the DM's laptop screen during play.

**Architecture:** A plan is a markdown file in `output/`, parsed by a pure module shared by server and browser. The Studio gets a third item kind, `session`, on the existing item, chat and approval code. The dashboard's notes and entity sheet become shared components, which `/table` reuses.

**Tech Stack:** Next.js 16.2.9, React 19.2.4, TypeScript, zod 4, MiniSearch, Vitest 5 (node environment, no DOM), pnpm.

**Spec:** `docs/superpowers/specs/2026-12-08-session-plan-design.md`

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (`AGENTS.md`).
- No new dependencies. Vault format stays 1; `TEMPLATE_RELEASE` stays v0.6.0.
- App UI text is in English. Plan headings are fixed English; the AI writes content in the campaign's output language.
- The only files this feature writes in a campaign: `output/session-\d+-plan.md` and the Studio's own JSON.
- No endpoint takes a file path from the browser.
- No text, tables or maps copied from the book: the repository is public.
- Pure modules used by the browser (`plan-format.ts`, `session-notes.ts`) must not import `fs`.
- Work on branch `session-plan`. Before every commit: `pnpm test && pnpm lint`, both clean.
- End every commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A clue written by hand as `- text`, `1. text`, `* [X] text` or with CRLF line endings still shows at the table and can be ticked (Task 1).
2. A campaign in Italian has translated headings on PC pages (`## Stato attuale`): the brief still shows the PC's content (Task 3).
3. A DM-mode response that arrives after the switch to Player Safe is discarded, never shown (Task 7).
4. A clue ticked at the table while an older draft is open in the Studio keeps its tick when that draft is saved (Task 2).
5. A DM who rewords a `- Revealed:` line and then unticks the clue keeps the reworded line (Task 6).

## Files

| File | Responsibility |
|---|---|
| `src/app/utils/plan-format.ts` (new) | Pure: headings, parsing, marks, leftovers, what ingest may see |
| `src/app/utils/session-plan.ts` (new) | Plan files on disk: paths, read, save, mark |
| `src/app/utils/brief.ts` (new) | Compiles and renders "Where we left off" |
| `src/app/utils/plan-tools.ts` (new) | The AI's read-only tools |
| `src/app/api/plan/route.ts`, `src/app/api/plan/clue/route.ts`, `src/app/api/studio/brief/route.ts` (new) | API |
| `src/app/utils/session-notes.ts` (new) | Pure: add and remove "Revealed" lines, read a saved draft |
| `src/app/components/useSessionNotes.ts`, `NotesPanel.tsx`, `EntitySheet.tsx`, `secrets-mode.ts`, `latest-request.ts` (new) | Shared by dashboard and `/table` |
| `src/app/components/studio/BriefPanel.tsx` (new) | The brief above the draft |
| `src/app/table/page.tsx`, `src/app/components/table/PlanView.tsx` (new) | The table screen |
| `studio-steps.ts`, `studio-items.ts`, `studio-ai.ts`, `studio-prompts.ts`, `studio-model.ts`, `ingest-prompts.ts`, `ingest-agent.ts` in `src/app/utils/` | Extended |

---

### Task 1: Plan format

**Files:** Create `src/app/utils/plan-format.ts`. Test `tests/plan-format.test.ts`.

**Interfaces — Produces:**

```ts
export const PLAN_HEADINGS = ['Characters', 'Strong start', 'Scenes', 'Secrets and clues', 'Locations', 'NPCs', 'Monsters', 'Rewards'] as const;
export type PlanHeading = (typeof PLAN_HEADINGS)[number];
export type ClueMark = 'open' | 'revealed' | 'discarded';
export interface Clue { text: string; mark: ClueMark }
export interface ParsedPlan { sections: Record<PlanHeading, string>; clues: Clue[] }
export function emptyPlan(session: number): string;               // "# Session 15 plan", then the 8 empty headings
export function parsePlan(markdown: string): ParsedPlan;
export function setClueMark(markdown: string, text: string, mark: ClueMark): string | null; // null: no such clue
export function keepMarks(draft: string, onDisk: string): string;
export function addClue(markdown: string, text: string): string;  // no-op when the text is already a clue
export function leftoverClues(plans: { session: number; markdown: string }[], draft?: string): { session: number; text: string }[];
export function planForIngest(markdown: string): string | null;
```

- [ ] **Step 1: Write the failing tests**

```ts
const plan = (clues: string) => `# Session 15 plan\n\n## Strong start\nThe bell rings.\n\n## Secrets and clues\n${clues}\n\n## Locations\n- [[faro|Il Faro]]: dark\n`;

it('reads checkbox clues and their marks', () => {
  expect(parsePlan(plan('- [ ] a\n- [x] b\n- [-] c')).clues).toEqual([
    { text: 'a', mark: 'open' }, { text: 'b', mark: 'revealed' }, { text: 'c', mark: 'discarded' }]);
});
it('reads clues written by hand', () => {
  expect(parsePlan(plan('- [[ilda|Ilda]] lied\n1. two\n* [X] three').replace(/\n/g, '\r\n')).clues).toEqual([
    { text: '[[ilda|Ilda]] lied', mark: 'open' }, { text: 'two', mark: 'open' }, { text: 'three', mark: 'revealed' }]);
});
it('marks a clue by its exact text, giving a plain bullet its checkbox', () => {
  expect(setClueMark(plan('- a\n- [ ] b'), 'a', 'revealed')).toBe(plan('- [x] a\n- [ ] b'));
  expect(setClueMark(plan('- [x] a'), 'a', 'open')).toBe(plan('- [ ] a'));
  expect(setClueMark(plan('- a'), 'A', 'revealed')).toBeNull();
  expect(setClueMark(plan('- a'), 'dark', 'revealed')).toBeNull();
});
it('keeps the marks on disk for clues whose text did not change', () => {
  expect(keepMarks(plan('- [ ] a\n- [ ] new'), plan('- [x] a\n- [x] old'))).toBe(plan('- [x] a\n- [ ] new'));
});
it('adds a clue once, creating the section when missing', () => {
  expect(parsePlan(addClue(emptyPlan(15), 'a')).clues).toEqual([{ text: 'a', mark: 'open' }]);
  expect(addClue(plan('- [x] a'), 'a')).toBe(plan('- [x] a'));
  expect(parsePlan(addClue('# Plan\n', 'a')).clues).toHaveLength(1);
});
it('lists leftover clues: the latest plan wins, and the draft is excluded', () => {
  const plans = [
    { session: 13, markdown: plan('- [ ] a\n- [ ] b\n- [ ] c') },
    { session: 14, markdown: plan('- [-] a\n- [ ] b') },
  ];
  expect(leftoverClues(plans)).toEqual([{ session: 14, text: 'b' }, { session: 13, text: 'c' }]);
  expect(leftoverClues(plans, plan('- [ ] c'))).toEqual([{ session: 14, text: 'b' }]);
});
it('gives ingest only revealed clues and the four reference sections', () => {
  const md = emptyPlan(15).replace('## Scenes\n', '## Scenes\n- SCENE\n').replace('## Strong start\n', '## Strong start\nSTART\n')
    .replace('## Characters\n', '## Characters\n- PC\n').replace('## Secrets and clues\n', '## Secrets and clues\n- [x] OUT\n- [ ] HIDDEN\n- [-] DROPPED\n')
    .replace('## NPCs\n', '## NPCs\n- Berto\n');
  const text = planForIngest(md)!;
  expect(text).toContain('OUT');
  expect(text).toContain('Berto');
  for (const no of ['SCENE', 'START', '- PC', 'HIDDEN', 'DROPPED']) expect(text).not.toContain(no);
  expect(planForIngest(emptyPlan(15))).toBeNull();
});
```

- [ ] **Step 2:** Run `pnpm vitest run tests/plan-format.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Reuse `getSections` and `replaceSections` from `worldbible.ts` (no `fs` there). Work line by line inside `## Secrets and clues` only. A clue line matches `^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX-])\]\s+)?(.+?)\s*$`. Marking rewrites the line as `- [mark] text` and marks every line with that text. Disk marks win in `keepMarks`, `open` included. Leftovers are ordered by session, newest first.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: session plan format`.

### Task 2: Plan files and the `session` item

**Files:** Create `src/app/utils/session-plan.ts`. Modify `studio-steps.ts`, `studio-items.ts`, `studio-model.ts`, `studio-ai.ts` (`ownedSections`), `src/app/api/studio/items/route.ts`, `src/app/api/studio/route.ts`, `src/app/components/studio/api.ts`. Test `tests/session-plan.test.ts`.

**Interfaces**
- Consumes: Task 1.
- Produces, in `session-plan.ts`:

```ts
export function recapNumbers(): number[];                       // ascending; session-N.md, any case
export function nextSessionNumber(): number;                    // highest recap + 1, else 1
export function readRecap(session: number): string | null;      // finds session-2.md and session-02.md
export const planFile = (session: number): string;              // "output/session-02-plan.md"
export function readPlan(session: number): string | null;
export function earlierPlans(before: number): { session: number; markdown: string }[];
export function markClue(session: number, text: string, mark: ClueMark): void; // CampaignError 404 when plan or clue is missing
```

- Produces, in `studio-items.ts`: `openSessionPlan(): StudioItem`. `ItemStatus` gains `'played'`.
- `StudioItem.kind` and `StepKind` gain `'session'`; `StudioItem` gains `session?: number`.
- `ItemSummary.ingestCommand` becomes `string | null`, null for `session`.

- [ ] **Step 1: Write the failing tests** (setup as in `tests/studio-items.test.ts`; `recap(n)` writes `raw/sessions/session-NN.md`)

```ts
it('plans session 1 before play and reopens the same item', () => {
  const item = openSessionPlan();
  expect(item).toMatchObject({ n: 101, kind: 'session', title: 'Session 1', session: 1, file: 'output/session-01-plan.md' });
  expect(openSessionPlan().n).toBe(101);
  expect(readStepContent(101)).toBe(emptyPlan(1));
  expect(ownedSections(101)).toEqual([...PLAN_HEADINGS]);
});
it('starts a new item once the recap exists, and the old plan is read-only', () => {
  const first = openSessionPlan();
  writeStepContent(first.n, emptyPlan(1));
  expect(itemStatus(first)).toBe('written');
  recap(1);
  expect(itemStatus(first)).toBe('played');
  expect(() => writeStepContent(first.n, 'x')).toThrow(CampaignError);
  expect(openSessionPlan()).toMatchObject({ n: 102, session: 2 });
});
it('keeps ticks made at the table when an older draft is saved', () => {
  const { n } = openSessionPlan();
  writeStepContent(n, addClue(emptyPlan(1), 'a'));
  markClue(1, 'a', 'revealed');
  writeStepContent(n, addClue(emptyPlan(1), 'a'));
  expect(parsePlan(readPlan(1)!).clues).toEqual([{ text: 'a', mark: 'revealed' }]);
});
it('can still discard a clue of a played plan', () => {
  writeStepContent(openSessionPlan().n, addClue(emptyPlan(1), 'a'));
  recap(1);
  markClue(1, 'a', 'discarded');
  expect(leftoverClues(earlierPlans(2))).toEqual([]);
  expect(() => markClue(1, 'nope', 'open')).toThrow(CampaignError);
  expect(() => markClue(9, 'a', 'open')).toThrow(CampaignError);
});
it('may write only plan files in output/', () => {
  expect(() => resolveInCampaign('output/session-15-plan.md')).not.toThrow();
  for (const no of ['output/recap.md', 'output/x/session-15-plan.md', 'output/session-a-plan.md']) expect(() => resolveInCampaign(no)).toThrow();
});
```

Add to `tests/api-studio.test.ts`: `POST /api/studio/items` with `{ kind: 'session' }` and no sessions answers 201 with `{ n: 101 }`, and the overview lists it with `ingestCommand: null`.

- [ ] **Step 2:** Run `pnpm vitest run tests/session-plan.test.ts tests/api-studio.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add `/^output\/session-\d+-plan\.md$/` to `ALLOWED`. In `writeStepContent`, a `session` step refuses with 409 when its recap exists, otherwise writes `keepMarks(draft, readPlan(session) ?? '')`. `markClue` writes with `writeFileAtomic(resolveInCampaign(...))`. `itemStatus` never calls `isIngested` for this kind. `modelForStep` uses `prep`. To avoid an import cycle, `session-plan.ts` may import `studio-steps.ts`, so the recap and plan reads that `studio-steps.ts` itself needs use its own `readRel`.
- [ ] **Step 4:** Run `pnpm test`. Expected: all pass.
- [ ] **Step 5:** Commit: `feat: session plan files and Studio item`.

### Task 3: The brief

**Files:** Create `src/app/utils/brief.ts`, `src/app/api/studio/brief/route.ts`. Test `tests/brief.test.ts`.

**Interfaces**
- Consumes: Tasks 1 and 2.
- Produces:

```ts
export interface BriefPage { title: string; path: string; type: string; summary: string } // summary: up to 300 characters
export interface Brief {
  session: number;                                   // the one being planned
  lastRecap: { session: number; title: string; text: string } | null;
  startingPoint: string | null;                      // raw/worldbuilding/starting-point.md, only before session 1
  pcs: { title: string; path: string; state: string; relationships: string }[];
  quests: (BriefPage & { status: string; lastSession: number | null; stalled: boolean })[];
  secrets: BriefPage[];
  neverPlayed: BriefPage[];
  leftovers: { session: number; text: string }[];
  warnings: { text: string; ingestId?: string; command?: string }[];
}
export function buildBrief(draft?: string): Brief;
export function briefText(brief: Brief): string;     // markdown for the AI
```

- [ ] **Step 1: Write the failing tests** (pages with `writePage`). One test per group:

  - **PCs:** `alive` and `missing` are listed, `dead` and `retired` are not; `state` holds the `## Current State` body.
  - **Translated PC page:** a body `# Nerea\n\n## Stato attuale\n- Cerca Ilda\n\n## Secrets (DM only)\n- X` gives a `state` that contains `Cerca Ilda` and not `X`.
  - **Quests:** with recaps up to 14, `active` at `session-11` is `stalled: true`, at `session-12` false, at `design` is `lastSession: null, stalled: false`; `completed` is absent.
  - **Secrets:** `hidden`, `partly-revealed` and a secret with no status are listed, `revealed` is not.
  - **Never played:** a `prepared` npc is listed; `established` pages and `prepared` pages of type `secret`, `quest`, `pc`, `event` or `*-history` are not (PCs already have their own group).
  - **Leftovers:** match `leftoverClues(earlierPlans(next), draft)`.
  - **Warnings:** a recap missing from `wiki/log.md` gives `ingestId: 'session-14'`; an interlude not named in the log gives a `command` containing `interlude ingest of raw/interludes/`; nothing once logged.
  - **Before session 1:** `session` is 1, `lastRecap` null, `startingPoint` the file's text.
  - **`briefText`:** contains the leftover clue, the stalled quest's title and the word `stalled`.

- [ ] **Step 2:** Run `pnpm vitest run tests/brief.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** from `getAllEntities()`, skipping file names that start with `_`. Use `listSources()` for recap and design warnings (every status except `ingested`; no `ingestId` for `invalid-name`) and `isIngested` for interludes. When a PC page has no `## Current State`, `state` is its public body (`splitDmSecrets`) without the H1, cut at 1,500 characters. Page paths use `/`.
- [ ] **Step 4:** Add `GET /api/studio/brief`: `buildBrief` with the current session item's draft if there is one; errors through `studioError`. Test: 200 with `session: 1` on an empty campaign.
- [ ] **Step 5:** Run `pnpm test`. Expected: all pass. Commit: `feat: "Where we left off" brief`.

### Task 4: The AI's context, tools and check

**Files:** Create `src/app/utils/plan-tools.ts`. Modify `studio-ai.ts`, `studio-prompts.ts`, `src/app/api/studio/steps/[n]/approve/route.ts` only if its types need it. Test `tests/plan-ai.test.ts` (reuse the `FakeModel` pattern of `tests/studio-ai.test.ts`).

**Interfaces**
- Consumes: `buildBrief`, `briefText`, `readRecap`, `recapNumbers`.
- Produces:

```ts
// plan-tools.ts
export const PLAN_TOOLS: Anthropic.Beta.Messages.BetaTool[]; // search_wiki(query), read_page(path), read_recap(session), all strict, string inputs
export function runPlanTool(name: string, input: Record<string, string>): { content: string; isError?: boolean; label?: string } | null; // null: not one of ours
export function linkedPages(draft: string): { text: string; cut: boolean };
// studio-ai.ts
StudioEvent gains { type: 'read'; label: string }
approveStep returns { written: string[]; notice?: string } | { issues: Inconsistency[]; notice?: string }
```

- [ ] **Step 1: Write the failing tests**

  - The first call for a session item has tools `propose_edit, report_inconsistency, search_wiki, read_page, read_recap` and `contextEditing: true`; a `prepare` item still gets only the first two.
  - With recaps 12, 13 and 14, the context contains the full text of 13 and 14, not 12, plus the brief and `wiki/index.md`.
  - A scripted `read_page` call for `characters/npcs/berto.md` emits `{ type: 'read', label: 'Berto Scaglia' }` and returns the page with its secrets.
  - `read_page` refuses `../raw/world-bible.md`, `log.md` and an unknown path with `isError`; `read_recap` refuses `99` and `../x`.
  - A model that always calls a tool stops after 16 calls for a session item and 8 for a step, and emits a text event containing `Send "continue"`.
  - `propose_edit` for a section outside `PLAN_HEADINGS` is refused.
  - The coherence prompt contains a page linked as `[[berto|Berto]]`, and not the plan's old text on disk.
  - `linkedPages` with 31 linked pages, or one page of 4,001 characters, gives `cut: true`; `approveStep` then returns the notice `The check read only part of the linked pages (up to 30, 4,000 characters each).`

- [ ] **Step 2:** Run `pnpm vitest run tests/plan-ai.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the tools.** `read_page` goes through `getEntity(path, 'dm')`; `search_wiki` returns up to 20 lines `path — title (type, canon_status)`. `linkedPages` resolves links with `WIKILINK` from `links.ts`, by file name or title, each page once.
- [ ] **Step 4: Extend `buildContext`.** For `session`: keep world bible, house rules, worldbuilding, interludes, inherited and setting; replace the keyword-matched pages with the brief, the index and the last two recaps. With `replacing`, append `linkedPages(message)`, since `approveStep` passes the draft as `message`.
- [ ] **Step 5: Write `ITEM_BRIEFS.session`.** It must say: start from the PCs; offer three strong starts; use the per-section amounts in the spec's section 1 table for a 3-hour session; clues are one line each, as `- [ ] text`, not tied to who or where reveals them; prefer prepared pages and leftover clues to new inventions; read a page before relying on it; link wiki entities as `[[slug|Name]]`; report contradictions with established pages; say when a fight looks deadly for the party's level and size, as an estimate. Add to the coherence prompt, for this kind only: `This is a session plan. Unrevealed clues may be surprising or new, but may not contradict what was played.`
- [ ] **Step 6:** Run `pnpm test`. Expected: all pass. Commit: `feat: AI partner for session plans`.

### Task 5: Plan API and ingest reference

**Files:** Create `src/app/api/plan/route.ts`, `src/app/api/plan/clue/route.ts`. Modify `ingest-prompts.ts`, `ingest-agent.ts` (`startIngest`). Test `tests/api-plan.test.ts`, `tests/ingest-agent.test.ts`.

**Interfaces**
- Produces: `GET /api/plan?mode=dm` → `{ session: number; plan: string | null }`; `POST /api/plan/clue` `{ session, text, mark }` → `{ ok: true }`; `startMessage(source: SourceInfo, plan?: string | null): string`.

- [ ] **Step 1: Write the failing tests**

  - `GET` with `mode=player`, `mode=DM` or no mode answers 404, and the body does not contain the plan's text; with `mode=dm` it returns the next session's plan, or `plan: null`.
  - `POST` marks the clue on disk; unknown text or plan answers 404; `session: "../1"`, `session: 1.5`, `session: "1"` or `mark: "x"` answers 400.
  - The first message of a session ingest contains a revealed clue and `not canon`, and neither the unrevealed clue nor the scene; with no plan file it equals `startMessage(source)`; design ingests never include a plan.

- [ ] **Step 2:** Run `pnpm vitest run tests/api-plan.test.ts tests/ingest-agent.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `startMessage` appends this before `<session_plan>` + `planForIngest(...)` + `</session_plan>`:

```
The DM's plan for this session follows, as reference. It is not canon. Use its details only for people, places, monsters, rewards and clues that the recap says appeared or came out; ignore everything else in it. Where the two differ, the recap wins.
```

- [ ] **Step 4:** Run `pnpm test`. Expected: all pass. Commit: `feat: plan API and plan reference for session ingest`.

### Task 6: Shared notes

**Files:** Create `src/app/utils/session-notes.ts`, `src/app/components/useSessionNotes.ts`, `src/app/components/NotesPanel.tsx`. Modify `src/app/page.tsx` (notes state, handlers and the notes section at lines 622–736). Test `tests/session-notes.test.ts`.

**Interfaces — Produces:**

```ts
// session-notes.ts
export const DRAFT_KEY = 'dm-second-brain:session-draft';
export function addRevealed(notes: string, text: string): string;
export function removeRevealed(notes: string, text: string): string;
export function readDraft(json: string | null): { title: string; notes: string }; // '' for anything unreadable
// useSessionNotes.ts
export function useSessionNotes(ready: boolean, onSaved?: () => void): {
  title: string; setTitle(v: string): void; notes: string; setNotes: React.Dispatch<React.SetStateAction<string>>;
  sessionNum: number; saving: boolean; saved: boolean; status: { type: 'success' | 'error' | null; message: string }; save(): Promise<void>;
};
// NotesPanel.tsx
export default function NotesPanel(props: { notes: ReturnType<typeof useSessionNotes>; entities: EntitySummary[] }): React.ReactNode;
```

- [ ] **Step 1: Write the failing tests**

```ts
expect(addRevealed('', 'a')).toBe('- Revealed: a\n');
expect(addRevealed('At dawn', 'a')).toBe('At dawn\n- Revealed: a\n');
expect(addRevealed('- Revealed: a\n', 'a')).toBe('- Revealed: a\n');
expect(removeRevealed('x\n- Revealed: a\ny', 'a')).toBe('x\ny');
expect(removeRevealed('- Revealed: a, from Berto\n', 'a')).toBe('- Revealed: a, from Berto\n');
expect(readDraft('{bad')).toEqual({ title: '', notes: '' });
```

- [ ] **Step 2:** Run `pnpm vitest run tests/session-notes.test.ts`. Expected: FAIL. Implement the three functions. Expected: PASS.
- [ ] **Step 3: Move the dashboard's notes code** into the hook and the panel with no change in behaviour: draft, `[[` autocomplete, Ctrl/Cmd+S, word count, "Ingest it now →". The hook also listens to `storage` events for `DRAFT_KEY`: it takes the other tab's title and notes and, when the draft was removed, clears the notes and reloads the session number.
- [ ] **Step 4: Verify in the browser** with `pnpm dev` and a scratch campaign outside the repo (`VAULT_PATH`): type a note, reload, and it is still there; autocomplete inserts a link; typing in one tab shows in a second; saving in one clears both and creates `session-NN.md`.
- [ ] **Step 5:** Run `pnpm test && pnpm lint && pnpm build`. Expected: clean. Commit: `refactor: shared session notes, synced between tabs`.

### Task 7: Shared entity sheet and a lasting Player Safe

**Files:** Create `src/app/components/EntitySheet.tsx`, `src/app/components/secrets-mode.ts`, `src/app/components/latest-request.ts`. Modify `src/app/page.tsx` (sheet section, lines 528–619; `dmMode` state; the fetches). Test `tests/secrets-mode.test.ts`.

**Interfaces — Produces:**

```ts
// secrets-mode.ts
export type SecretsMode = 'dm' | 'player';
export const MODE_KEY = 'dm-second-brain:mode';
export function parseMode(stored: string | null): SecretsMode;  // null → 'dm', 'dm' → 'dm', anything else → 'player'
export function useSecretsMode(): [SecretsMode, (mode: SecretsMode) => void];
// latest-request.ts
export function latestRequest(): { next(): () => boolean };      // the returned function says whether that request is still the latest
// EntitySheet.tsx
export default function EntitySheet(props: { entity: Entity; mode: SecretsMode; entities: EntitySummary[]; onOpenLink(path: string): void }): React.ReactNode;
```

- [ ] **Step 1: Write the failing tests**

```ts
expect([null, 'dm', 'player', 'junk'].map(parseMode)).toEqual(['dm', 'dm', 'player', 'player']);
const requests = latestRequest();
const first = requests.next();
const second = requests.next();
expect([first(), second()]).toEqual([false, true]);
```

- [ ] **Step 2:** Run `pnpm vitest run tests/secrets-mode.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `useSecretsMode` uses `useSyncExternalStore` over `sessionStorage`, with `'player'` as the server snapshot and an in-memory value when storage is unavailable. Export `Entity` and `EntitySummary` from `EntitySheet.tsx`; `NotesPanel` and `page.tsx` import them. Every fetch that depends on the mode (page list, search, entity) runs from the current mode and drops its answer unless it is still the latest; changing mode calls `next()` on all of them.
- [ ] **Step 4: Verify in the browser:** in Player Safe, reload the dashboard: the banner is there from the first paint, and no request in the network log has `mode=dm`. With network throttling, open a page with secrets and switch to Player Safe before it loads: no secret appears. Wikilinks, Back and filters work as before.
- [ ] **Step 5:** Run `pnpm test && pnpm lint && pnpm build`. Expected: clean. Commit: `feat: Player Safe survives a reload; shared entity sheet`.

### Task 8: + Session in the Studio

**Files:** Create `src/app/components/studio/BriefPanel.tsx`. Modify `StepList.tsx`, `DraftPanel.tsx`, `StudioChat.tsx`, `api.ts` in `src/app/components/studio/`, `src/app/studio/page.tsx`, `src/app/globals.css`.

**Interfaces**
- Consumes: `Brief`, `addClue`, `parsePlan`, `EntitySheet`, `GET /api/studio/brief`, `POST /api/plan/clue`, the `read` event.
- Produces: `studioApi.openSessionPlan(): Promise<{ n: number }>`, `studioApi.brief(): Promise<Brief>`, `studioApi.markClue(session, text, mark)`; `BriefPanel({ draft, onReuse(text), readOnly })`. `/studio?session=next` opens the next plan.

- [ ] **Step 1: StepList.** `+ Session` comes first, is always enabled and has no form: it calls `openSessionPlan()` and selects the item. "Available after your first session." now refers to + Prepare and + Interlude by name. Session items show `Session plan · draft | ready | played`.
- [ ] **Step 2: BriefPanel**, above the draft for session items that are not played. Title "Where we left off"; one `<details>` per non-empty group with its count; warnings first and always visible. Page titles open `EntitySheet` in a `<dialog>`. Leftovers have **Reuse** (`onReuse`, which edits the draft with `addClue`) and **Discard** (`markClue`, then reload the brief); leftovers already in the draft text are hidden.
- [ ] **Step 3: DraftPanel** for session items: the button says **Save plan** / **Save again**, the result shows `notice` when present, and a saved plan shows "Open at the table →" linking to `/table`. A played plan is read-only, and the chat column says "This session has been played, so its plan is read-only."
- [ ] **Step 4: StudioChat** shows `Read: <label>` lines while the answer streams. Handle `?session=next` in `studio/page.tsx`.
- [ ] **Step 5: Verify in the browser**, without credentials and then with them if available: + Session on a campaign with no recaps; Reuse adds one line; Discard survives a reload; Save plan writes `output/session-NN-plan.md`; + Prepare and + Interlude still work.
- [ ] **Step 6:** Run `pnpm test && pnpm lint && pnpm build`. Expected: clean. Commit: `feat: + Session in the Studio`.

### Task 9: The table screen

**Files:** Create `src/app/table/page.tsx`, `src/app/components/table/PlanView.tsx`. Modify `CampaignMenu.tsx`, `src/app/page.tsx` (link in the notes header), `src/app/globals.css`.

**Interfaces**
- Consumes: `useSecretsMode`, `latestRequest`, `useSessionNotes`, `NotesPanel`, `EntitySheet`, `parsePlan`, `addRevealed`, `removeRevealed`, `GET /api/plan`, `POST /api/plan/clue`, `/api/search`, `/api/entity`.
- Produces: `PlanView({ plan: ParsedPlan, pending: string | null, locked: boolean, onTick(text, revealed), resolveLink, onOpenLink, titleFor })`.

- [ ] **Step 1: PlanView.** Strong start on top with a gold left border, then two CSS columns (`break-inside: avoid`) in this order: clues with `revealed/total`, Scenes, Locations, NPCs, Monsters, Rewards, Characters. Discarded clues and empty sections are hidden. Section text renders with `WikiMarkdown`, so links open the sheet.
- [ ] **Step 2: The page.** Grid `minmax(0, 1fr) 360px`. Header: "Session 15", the search field, the DM / Player Safe switch, a link to the dashboard. `/` focuses the search unless an input, textarea or editable element has focus. Results drop down under the field (up to 8, arrows and Enter work). The sheet covers the plan column only, so notes stay usable; Esc closes the results first, then the sheet.
- [ ] **Step 3: Ticking.** Tick at once and lock that clue while the POST runs. On success, update the notes with `addRevealed` or `removeRevealed`. On failure, revert the tick, leave the notes alone and show the error. Once the recap is saved, the plan stays on screen with its checkboxes locked: a later tick would land in the next session's notes.
- [ ] **Step 4: States.** Player Safe: drop the plan from state and show "Player Safe is on: the plan is hidden." No plan: "No plan for session 15 yet." with a link to `/studio?session=next`. A campaign that can't be opened: the same `VaultSetup` screen as the dashboard. At 1024px and below: Plan and Notes tabs.
- [ ] **Step 5: Links.** "At the table" in both variants of `CampaignMenu` and in the dashboard's notes header.
- [ ] **Step 6: Verify in the browser** at 1440×900 and 1280×720 with a 10-clue plan:
  - tick and untick a clue, and check both the file and the notes;
  - make `output/` read-only, tick, and see it revert with an error;
  - switch to Player Safe: the plan is gone from the page and the DOM, and still hidden after a reload;
  - `/`, arrows, Enter and Esc work, and typing `/` in the notes writes a slash;
  - save the recap: the plan stays, locked; after a reload the page offers the next session.
- [ ] **Step 7:** Run `pnpm test && pnpm lint && pnpm build`. Expected: clean. Commit: `feat: table screen`.

### Task 10: Docs and version

**Files:** Modify `README.md`, `CHANGELOG.md`, `package.json`.

- [ ] **Step 1: README.** Describe + Session, the plan file and `/table`; add the new endpoints to the API list; credit the method to Michael E. Shea's *Return of the Lazy Dungeon Master*; set the badge to 0.12.0 and add 0.10.x, 0.11.x and 0.12.x (format 1) to the vault format table.
- [ ] **Step 2:** Set `package.json` to 0.12.0 and add a dated `## [0.12.0]` changelog entry: Added (+ Session, brief, table screen, plan reference in session ingest), Changed (Player Safe lasts for the browser tab; notes sync between tabs).
- [ ] **Step 3:** Run `pnpm test && pnpm lint && pnpm build`. Expected: clean. Commit: `docs: session plan and table screen (v0.12.0)`.
