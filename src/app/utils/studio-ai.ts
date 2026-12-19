import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { briefText, buildBrief } from './brief';
import { linkedPages, PLAN_TOOLS, runPlanTool } from './plan-tools';
import { DISTRICT_KINDS, LANDMARKS, SIZES, SURROUNDINGS, WATER } from './city/plan';
import { BUILDING_SIZES, BUILDINGS, CRAFTS, LEVELS, ROOM_KINDS, ROOM_SIZES } from './interior/plan';
import { DUNGEON_ROOMS, DUNGEON_SIZES, DUNGEON_STYLES, THEMES, WAY_KINDS } from './dungeon/plan';
import { AREA_KINDS, GROUNDS, LINE_KINDS, MARKS } from './region/geography';
import { lockStudioMaps } from './atlas';
import { getEntity, searchEntities } from './search';
import { readRecap, recapNumbers } from './session-plan';
import { briefFor, COHERENCE_SYSTEM, FRONTS_COHERENCE, FRONTS_RULE, IN_WORLD_RULE, KEPT_RULE, PLAN_COHERENCE, STUDIO_ROLE, TRUTHS_COHERENCE, WORLD_RULE } from './studio-prompts';
import { beforeFrontsSaved } from './fronts';
import { keepFrontMarks, parseFronts } from './fronts-format';
import type { NamesIdea } from './names';
import type { MonsterIdea } from './monsters';
import type { PeopleIdea, PersonIdea } from './people';
import { inheritedContext } from './studio-inherited';
import { Inconsistency, listSteps, loadStep, Proposal, saveStep, StepState } from './studio-state';
import { calendarText, campaignHasSessions, FRONTS_FILE, getStep, isWorldbuildingClosed, keepsMarks, readStepContent, stepCount, stepHasMaps, stepNumber, WORLD_BIBLE, WORLDBUILDING_TOPICS, writeStepContent } from './studio-steps';
import { getCampaignRoot, isWorldOpen, worldOf } from './vault';
import { getField, getSections, replaceSections } from './worldbible';

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type TextBlockParam = Anthropic.Beta.Messages.BetaTextBlockParam;
type Tool = Anthropic.Beta.Messages.BetaTool;
type ToolResult = Anthropic.Beta.Messages.BetaToolResultBlockParam;

export interface TurnParams {
  system: TextBlockParam[];
  messages: MessageParam[];
  tools: Tool[];
  // For the ingest agent's long tool loop: caches the growing history and clears old
  // tool results server-side (it reads many pages)
  contextEditing?: boolean;
}

// What report_inconsistency and the approval check return, before the app adds id and status
export interface IssueInput {
  file: string;
  quote: string;
  problem: string;
  proposed_fix: string;
  severity: 'error' | 'warning';
}

// How the AI thinks a front moved since the last check
export interface FrontMove {
  front: string;
  // off-screen: the next sign came true elsewhere; in-play: the recap shows it;
  // stopped: the party ended the front
  kind: 'off-screen' | 'in-play' | 'stopped';
  reason: string;
  // Title and text for the interlude; '' unless off-screen. Suggestions saved before
  // 0.15.2 have no title.
  title?: string;
  interlude: string;
}

// How the AI would draw a place's map (see watabou.ts)
export interface DrawingIdea {
  generator: string;
  people: number | null;
  choices: string[];
  reason: string;
}

// The model behind the Studio. The real one talks to Anthropic; tests use a fake.
export interface StudioModel {
  name: string;
  streamTurn(params: TurnParams, onText: (text: string) => void): Promise<BetaMessage>;
  checkCoherence(system: string, prompt: string): Promise<IssueInput[]>;
  checkFronts(system: string, prompt: string): Promise<FrontMove[]>;
  suggestDrawing(system: string, prompt: string): Promise<DrawingIdea>;
  // The land of a region, to be checked: see region-ai.ts
  proposeGeography(system: string, prompt: string): Promise<unknown>;
  // The plan of a city, to be checked: see city-ai.ts
  proposeCityPlan(system: string, prompt: string): Promise<unknown>;
  // The plan of a building, to be checked: see interior-ai.ts
  proposeInteriorPlan(system: string, prompt: string): Promise<unknown>;
  // The plan of a dungeon, to be checked: see dungeon-ai.ts
  proposeDungeonPlan(system: string, prompt: string): Promise<unknown>;
  // What a place's page names and its map lacks, to be checked: see map-check-ai.ts
  findMissing(system: string, prompt: string): Promise<{ name: string; quote: string; why: string }[]>;
  // What happened in play that can go to the world, to be checked: see world-facts.ts
  findFacts(system: string, prompt: string): Promise<{ date: string; text: string; pages: string[] }[]>;
  // Names for the stock, or for a request at the table (quick), to be cleaned: see names.ts
  proposeNames(system: string, prompt: string, quick: boolean): Promise<NamesIdea[]>;
  // People for the stock, and one made to measure at the table: see people.ts
  proposePeople(system: string, prompt: string): Promise<PeopleIdea[]>;
  proposePerson(system: string, prompt: string): Promise<PersonIdea & { names: string[] }>;
  // An SRD monster as it is in this world: see monsters.ts
  proposeMonster(system: string, prompt: string): Promise<MonsterIdea>;
  available(): Promise<boolean>;
}

export type StudioEvent =
  | { type: 'text'; text: string }
  // A page or recap the AI read while planning a session
  | { type: 'read'; label: string }
  | { type: 'proposal'; proposal: Proposal }
  | { type: 'inconsistency'; inconsistency: Inconsistency }
  | { type: 'done'; usage: StepState['usage'] }
  | { type: 'error'; message: string };

export const STUDIO_TOOLS: Tool[] = [
  {
    name: 'propose_edit',
    description: 'Propose the full new text of one section of the draft. The DM sees it highlighted and accepts or rejects it.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        section: { type: 'string', description: 'The section heading without "## ", exactly as it appears in the draft.' },
        new_text: { type: 'string', description: 'The complete new body of the section, without the heading line.' },
        reason: { type: 'string', description: 'One sentence on why, for the DM.' },
      },
      required: ['section', 'new_text', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'report_inconsistency',
    description: 'Report a contradiction between the draft or the conversation and an earlier step, the established wiki, or published lore.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'Campaign path it conflicts with, e.g. raw/world-bible.md, or "draft".' },
        quote: { type: 'string', description: 'A short exact quote of the conflicting text.' },
        problem: { type: 'string', description: 'The contradiction in one sentence.' },
        proposed_fix: { type: 'string', description: 'A fix the DM could accept.' },
        severity: { type: 'string', enum: ['error', 'warning'], description: '"error" when both cannot be true, "warning" for published lore and minor tensions.' },
      },
      required: ['file', 'quote', 'problem', 'proposed_fix', 'severity'],
      additionalProperties: false,
    },
  },
];

// Sections a step may change: its world-bible headings, the worldbuilding topics, or
// any section (null) for whole-file steps. Steps without a draft own nothing.
export function ownedSections(n: number): string[] | null {
  const step = getStep(n);
  if (step.kind === 'worldbible' || step.kind === 'session' || step.kind === 'calendar') return step.headings!;
  if (step.kind === 'worldbuilding') return [...WORLDBUILDING_TOPICS];
  if (step.kind === 'file' || step.kind === 'prepare' || step.kind === 'interlude' || step.kind === 'inherited' || step.kind === 'fronts') return null;
  return [];
}

export function applyProposal(draft: string, section: string, newText: string): string {
  return replaceSections(draft, { [section]: newText.endsWith('\n') ? newText + '\n' : newText + '\n\n' });
}

const readIfExists = (rel: string) => {
  const abs = path.join(getCampaignRoot(), rel);
  return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf-8') : '';
};

// The world bible, with the basics as the DM has them now: the next steps follow them (the
// language above all) even before step 1 is approved
function worldBible(): string {
  const bible = readIfExists(WORLD_BIBLE);
  const { draft } = loadStep(1);
  if (draft === null) return bible;
  const present = getStep(1).headings!.filter(h => getSections(draft, [h])[h].trim());
  return replaceSections(bible, getSections(draft, present));
}

const MAX_KEPT = 40;

// What the DM saw and chose to keep, in any step, so it is not reported again
function keptIssues(): string {
  const kept = listSteps().flatMap(s => s.inconsistencies.filter(i => i.status === 'kept')).slice(-MAX_KEPT);
  return kept.length ? `### ${KEPT_RULE}\n${kept.map(i => `- ${i.problem} (${i.file}: "${i.quote}")`).join('\n')}` : '';
}

function worldType(): 'homebrew' | 'published' {
  const world = getField(worldBible(), 'Setting', 'World') ?? '';
  return /^(Published|Mixed)/i.test(world) ? 'published' : 'homebrew';
}

const ITEM_NAMES = { prepare: 'Prepare', interlude: 'Interlude', session: 'Session plan' };

export function buildSystem(n: number): TextBlockParam[] {
  const step = getStep(n);
  const itemKind = step.kind === 'prepare' || step.kind === 'interlude' || step.kind === 'session' ? step.kind : null;
  const world = isWorldOpen();
  const brief = briefFor(n, itemKind, world, worldOf() !== null);
  const owned = ownedSections(n);
  const lines = [
    itemKind
      ? `Current task: ${ITEM_NAMES[itemKind]} — "${step.title}" (${step.file}).`
      : n === 0
        ? `Current step: Inherited world (before step 1) — ${step.file}.`
        : `Current step: ${stepNumber(n)} of ${stepCount()} — ${step.title}.`,
    ...(world ? [WORLD_RULE] : worldOf() ? [IN_WORLD_RULE] : []),
    `Goal: ${brief.goal}`,
    owned === null
      ? 'The draft is a whole file: you may propose any of its "## " sections.'
      : owned.length
        ? `The draft holds these sections, the only ones you may propose: ${owned.map(h => `"${h}"`).join(', ')}.`
        : 'This step has no draft: do not call propose_edit.',
  ];
  if (brief.questions.length) lines.push('Guiding questions:', ...brief.questions.map(q => `- ${q}`));
  if (brief.published && worldType() === 'published') lines.push(`Published setting: ${brief.published}`);
  return [
    { type: 'text', text: STUDIO_ROLE },
    { type: 'text', text: lines.join('\n'), cache_control: { type: 'ephemeral' } },
  ];
}

// The fronts, with the rule that the signs still open are only plans. '' without fronts.
export function frontsContext(): string {
  const text = readIfExists(FRONTS_FILE);
  return parseFronts(text).length ? `### ${FRONTS_FILE}\n${FRONTS_RULE}\n\n${text.trim()}` : '';
}

const MAX_PAGE_CHARS = 4000;

// The campaign files the model reasons with. Once play has started, the wiki pages
// that match the message join them: established pages are the strongest constraint.
// With `replacing`, the step's own world-bible sections are left out: the new draft
// replaces them, so comparing it with their old text would only find false contradictions.
export function buildContext(n: number, message: string, replacing = false): string {
  const parts: string[] = [];
  const add = (rel: string, text: string) => text.trim() && parts.push(`### ${rel}\n${text.trim()}`);
  const step = getStep(n);
  const own = ownedSections(n);
  const bible = worldBible();
  add(
    WORLD_BIBLE,
    replacing && own?.length && step.kind === 'worldbible'
      ? replaceSections(bible, Object.fromEntries(own.map(h => [h, '(replaced by the new draft)\n\n'])))
      : bible,
  );
  // Files the step itself rewrites, left out when checking its new draft
  const replaced = (rel: string) =>
    replacing &&
    (((step.kind === 'file' || step.kind === 'prepare' || step.kind === 'interlude' || step.kind === 'inherited' || step.kind === 'calendar') && rel === step.file) ||
      (step.kind === 'worldbuilding' && WORLDBUILDING_TOPICS.some(t => rel === `raw/worldbuilding/${t.toLowerCase()}.md`)));
  if (!replaced('raw/house-rules.md')) add('raw/house-rules.md', readIfExists('raw/house-rules.md'));
  const wb = path.join(getCampaignRoot(), 'raw', 'worldbuilding');
  if (fs.existsSync(wb)) {
    for (const f of fs.readdirSync(wb).filter(f => f.endsWith('.md') && f !== 'README.md').sort()) {
      if (!replaced(`raw/worldbuilding/${f}`)) add(`raw/worldbuilding/${f}`, readIfExists(`raw/worldbuilding/${f}`));
    }
  }
  if (worldOf()) add('raw/setting/world/worldbuilding/calendar.md (the world\'s)', calendarText());
  // Interludes are history the DM declared: as binding as sessions
  const interludes = path.join(getCampaignRoot(), 'raw', 'interludes');
  if (fs.existsSync(interludes)) {
    for (const f of fs.readdirSync(interludes).filter(f => f.endsWith('.md') && f !== 'README.md').sort()) {
      if (!replaced(`raw/interludes/${f}`)) add(`raw/interludes/${f}`, readIfExists(`raw/interludes/${f}`));
    }
  }
  // Only where the DM works with them: they must not leak into the world's own files
  const usesFronts = ['truths', 'fronts', 'prepare', 'interlude', 'session'].includes(step.id);
  if (usesFronts && !(replacing && step.kind === 'fronts')) {
    const fronts = frontsContext();
    if (fronts) parts.push(fronts);
  }
  // A world inherited from another campaign: its history binds this one too
  const inherited = inheritedContext(message);
  if (inherited) parts.push(inherited);
  const setting = path.join(getCampaignRoot(), 'raw', 'setting');
  if (fs.existsSync(setting)) {
    const files = fs.readdirSync(setting, { recursive: true }).map(String).filter(f => f.endsWith('.md') && f !== 'README.md');
    if (files.length) parts.push(`### raw/setting/ (reference files, ask the DM before using them)\n${files.map(f => `- ${f}`).join('\n')}`);
  }
  if (step.kind === 'session') {
    // The brief and the recaps stand in for the pages matched on words: the AI reads the rest itself
    parts.push(briefText(buildBrief(replacing ? message : loadStep(n).draft ?? readStepContent(n))));
    add('wiki/index.md', readIfExists('wiki/index.md'));
    for (const s of recapNumbers().slice(-2)) add(`Recap of session ${s}`, readRecap(s) ?? '');
  } else if (campaignHasSessions() || isWorldbuildingClosed() || worldOf()) {
    add('wiki/index.md', readIfExists('wiki/index.md'));
    let hits = searchEntities(message, 'dm');
    if (hits.length === 0) {
      const words = message.split(/\W+/).filter(w => w.length > 3).sort((a, b) => b.length - a.length).slice(0, 3);
      hits = words.flatMap(w => searchEntities(w, 'dm'));
    }
    const seen = new Set<string>();
    for (const hit of hits) {
      if (seen.size >= 5 || seen.has(hit.relativePath)) continue;
      seen.add(hit.relativePath);
      const page = getEntity(hit.relativePath, 'dm');
      if (page) add(`wiki/${hit.relativePath}`, page.body.slice(0, MAX_PAGE_CHARS));
    }
  }
  const kept = keptIssues();
  if (kept) parts.push(kept);
  return parts.join('\n\n') || '(the campaign files are still empty)';
}

// The model may speak, use a tool and speak again: a blank line keeps the two apart
export function spacedText(onText: (text: string) => void): { nextRound: () => void; onText: (text: string) => void } {
  let said = false;
  let gap = false;
  return {
    nextRound: () => {
      gap = said;
    },
    onText: text => {
      onText(gap ? `\n\n${text}` : text);
      said = true;
      gap = false;
    },
  };
}

const newId = () => crypto.randomBytes(4).toString('hex');

// The API ties a thinking block to the exact messages before it. The history is kept
// without the campaign files sent at the time, so thinking from earlier exchanges would be
// refused: it goes, and an answer that was nothing else goes with it.
const withoutThinking = (messages: MessageParam[]): MessageParam[] =>
  messages
    .map(m =>
      m.role === 'assistant' && Array.isArray(m.content)
        ? { ...m, content: m.content.filter(b => b.type !== 'thinking' && b.type !== 'redacted_thinking') }
        : m,
    )
    .filter(m => m.content.length > 0);

// One exchange of the chat: the DM's message, the model's answer and any tool calls.
// The state is saved only when the exchange completes, so a failure leaves the step as it was.
export async function runChatTurn(n: number, message: string, model: StudioModel, emit: (e: StudioEvent) => void): Promise<StepState> {
  const state = loadStep(n);
  const draft = asSaved(n, state.draft ?? readStepContent(n));
  const owned = ownedSections(n);
  const planning = getStep(n).kind === 'session';
  const tools = owned !== null && owned.length === 0 ? [] : planning ? [...STUDIO_TOOLS, ...PLAN_TOOLS] : STUDIO_TOOLS;
  const maxRounds = planning ? 16 : 8;
  const turn: MessageParam = {
    role: 'user',
    content: [
      { type: 'text', text: `<campaign_files>\n${buildContext(n, message)}\n</campaign_files>` },
      { type: 'text', text: `<current_draft step="${n}">\n${draft}\n</current_draft>` },
      { type: 'text', text: message },
    ],
  };
  // The context goes with this request only; the history keeps the DM's words
  const sent: MessageParam[] = [...withoutThinking(state.messages), turn];
  const saved: MessageParam[] = [...state.messages, { role: 'user', content: message }];
  const proposals: Proposal[] = [];
  const inconsistencies: Inconsistency[] = [];
  const usage = { ...state.usage };
  const speech = spacedText(text => emit({ type: 'text', text }));

  try {
    for (let round = 0; round < maxRounds; round++) {
      speech.nextRound();
      const reply = await model.streamTurn({ system: buildSystem(n), messages: sent, tools, ...(planning ? { contextEditing: true } : {}) }, speech.onText);
      usage.input += reply.usage.input_tokens;
      usage.output += reply.usage.output_tokens;
      usage.cacheRead += reply.usage.cache_read_input_tokens ?? 0;
      if (reply.stop_reason === 'refusal') {
        emit({ type: 'error', message: 'The model declined this request. Try rephrasing it.' });
        return state;
      }
      // A cut-off answer (token or context limit) could end in a tool call with no
      // result, which would break every later turn: report it and keep nothing
      if (reply.stop_reason !== 'end_turn' && reply.stop_reason !== 'tool_use' && reply.stop_reason !== 'stop_sequence') {
        emit({ type: 'error', message: `The answer was cut off (${reply.stop_reason}). Try a shorter request, or clear the conversation.` });
        return state;
      }
      const assistant: MessageParam = { role: 'assistant', content: reply.content as MessageParam['content'] };
      sent.push(assistant);
      saved.push(assistant);
      if (reply.stop_reason !== 'tool_use') break;

      const results: ToolResult[] = [];
      for (const block of reply.content) {
        if (block.type !== 'tool_use') continue;
        const input = block.input as Record<string, string>;
        const read = planning ? runPlanTool(block.name, input) : null;
        if (read) {
          if (read.label) emit({ type: 'read', label: read.label });
          results.push({ type: 'tool_result', tool_use_id: block.id, content: read.content, ...(read.isError ? { is_error: true } : {}) });
          continue;
        }
        if (block.name === 'propose_edit') {
          if (owned !== null && !owned.includes(input.section)) {
            results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true, content: `This step can only edit: ${owned.join(', ')}.` });
            continue;
          }
          const proposal: Proposal = { id: newId(), section: input.section, newText: input.new_text, reason: input.reason, status: 'pending' };
          proposals.push(proposal);
          emit({ type: 'proposal', proposal });
          results.push({ type: 'tool_result', tool_use_id: block.id, content: 'Shown to the DM as a pending proposal.' });
        } else if (block.name === 'report_inconsistency') {
          const inconsistency = toInconsistency(input as unknown as IssueInput);
          inconsistencies.push(inconsistency);
          emit({ type: 'inconsistency', inconsistency });
          results.push({ type: 'tool_result', tool_use_id: block.id, content: 'Shown to the DM.' });
        } else {
          results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true, content: `Unknown tool ${block.name}.` });
        }
      }
      const toolTurn: MessageParam = { role: 'user', content: results };
      sent.push(toolTurn);
      saved.push(toolTurn);
      if (round === maxRounds - 1) emit({ type: 'error', message: `Stopped after ${maxRounds} rounds. Send "continue" to go on.` });
    }
  } catch (error) {
    emit({ type: 'error', message: error instanceof Error ? error.message : 'The AI request failed.' });
    return state;
  }

  // Re-read: the DM may have edited the draft or decided on proposals while the
  // model was answering. Only this exchange's own results are merged in.
  const fresh = loadStep(n);
  const next: StepState = {
    ...fresh,
    status: fresh.status === 'todo' ? 'in-progress' : fresh.status,
    messages: saved,
    proposals: [...fresh.proposals, ...proposals],
    inconsistencies: [...fresh.inconsistencies, ...inconsistencies],
    usage: {
      input: fresh.usage.input + usage.input - state.usage.input,
      output: fresh.usage.output + usage.output - state.usage.output,
      cacheRead: fresh.usage.cacheRead + usage.cacheRead - state.usage.cacheRead,
    },
  };
  saveStep(next);
  emit({ type: 'done', usage });
  return next;
}

function toInconsistency(issue: IssueInput): Inconsistency {
  return {
    id: newId(),
    file: issue.file,
    quote: issue.quote,
    problem: issue.problem,
    proposedFix: issue.proposed_fix,
    severity: issue.severity === 'warning' ? 'warning' : 'error',
    status: 'open',
  };
}

// Fronts get the ticks and stops made meanwhile in + Session, as they will be saved
const asSaved = (n: number, draft: string) =>
  getStep(n).kind === 'fronts' ? keepFrontMarks(draft, readStepContent(n), loadStep(n).draftBase) : draft;

// Writes an approved draft. With a model, a coherence check runs first: errors are returned
// and nothing is written until the DM resolves them or skips the check. Warnings alone
// don't stop the save: they come back with it and stay open in the chat.
export async function approveStep(
  n: number,
  draft: string,
  model: StudioModel | null,
  skipCheck: boolean,
): Promise<{ written: string[]; issues?: Inconsistency[]; notice?: string } | { issues: Inconsistency[]; notice?: string }> {
  const step = getStep(n);
  let notice: { notice?: string } = {};
  let warnings: Inconsistency[] = [];
  const checking = model !== null && !skipCheck && step.kind !== 'srd';
  if (checking) {
    let prompt = `NEW DRAFT (${step.title})\n${asSaved(n, draft)}\n\nAPPROVED FILES AND ESTABLISHED WIKI\n${buildContext(n, draft, true)}`;
    let system = COHERENCE_SYSTEM;
    if (step.kind === 'session') {
      const linked = linkedPages(draft);
      prompt += `\n\n${linked.text}`;
      system += `\n\n${PLAN_COHERENCE}`;
      if (linked.cut) notice = { notice: 'The check read only part of the linked pages (up to 30, 4,000 characters each).' };
    }
    // The fronts themselves are left out of their own check, and the rule with them
    if (step.kind === 'fronts') system += `\n\nThe draft holds the campaign's fronts. ${FRONTS_RULE} ${FRONTS_COHERENCE}`;
    if (step.id === 'truths') system += `\n\n${TRUTHS_COHERENCE}`;
    const issues = (await model.checkCoherence(system, prompt)).map(toInconsistency);
    if (issues.some(i => i.severity === 'error')) {
      // Read after the check: the conversation may have moved on meanwhile
      const current = loadStep(n);
      const draftBase = current.draft === null && keepsMarks(step.kind) ? draft : current.draftBase;
      saveStep({ ...current, draft, draftBase, inconsistencies: [...current.inconsistencies.filter(i => i.status !== 'open'), ...issues] });
      return { issues, ...notice };
    }
    warnings = issues;
  }
  const state = loadStep(n);
  if (step.kind === 'fronts') beforeFrontsSaved();
  const written = writeStepContent(n, draft, state.draftBase);
  saveStep({
    ...state,
    status: 'approved',
    draft: null,
    draftBase: undefined,
    proposals: state.proposals.map(p => (p.status === 'pending' ? { ...p, status: 'rejected' } : p)),
    // Open before a check that no longer finds them: fixed. Without a check, the DM keeps them.
    inconsistencies: [...state.inconsistencies.map(i => (i.status === 'open' ? { ...i, status: checking ? ('fixed' as const) : ('kept' as const) } : i)), ...warnings],
  });
  // The maps drawn next to this draft are decided with it. The draft is approved even if the
  // atlas can't be read: the DM is told the maps are not locked.
  if (stepHasMaps(n)) {
    try {
      lockStudioMaps(n);
    } catch (error) {
      const unlocked = `The maps of this step were not locked: ${(error as Error).message}`;
      notice = { notice: notice.notice ? `${notice.notice} ${unlocked}` : unlocked };
    }
  }
  return { written, ...(warnings.length ? { issues: warnings } : {}), ...notice };
}

const IssueSchema = z.object({
  issues: z.array(
    z.object({
      file: z.string(),
      quote: z.string(),
      problem: z.string(),
      proposed_fix: z.string(),
      severity: z.enum(['error', 'warning']),
    }),
  ),
});

const MovesSchema = z.object({
  moves: z.array(
    z.object({
      front: z.string(),
      kind: z.enum(['off-screen', 'in-play', 'stopped']),
      reason: z.string(),
      title: z.string(),
      interlude: z.string(),
    }),
  ),
});

const DrawingSchema = z.object({ generator: z.string(), people: z.number().nullable(), choices: z.array(z.string()), reason: z.string() });

const MissingSchema = z.object({ missing: z.array(z.object({ name: z.string(), quote: z.string(), why: z.string() })) });

const namesList = z.array(z.string());
const NamesSchema = z.object({
  groups: z.array(z.object({ title: z.string(), women: namesList, men: namesList, anyone: namesList, places: namesList, districts: namesList, shops: namesList })),
});

const PersonSchema = z.object({ who: z.string(), looks: z.string(), manner: z.string(), wants: z.string() });
const PeopleSchema = z.object({
  groups: z.array(z.object({ title: z.string(), women: z.array(PersonSchema), men: z.array(PersonSchema), anyone: z.array(PersonSchema) })),
});
const PersonAskedSchema = PersonSchema.extend({ names: namesList });

const MonsterSchema = z.object({ names: namesList, looks: z.string(), behaviour: z.string(), trait: z.string() });

const FactsSchema = z.object({ facts: z.array(z.object({ date: z.string(), text: z.string(), pages: z.array(z.string()) })) });

const point = z.object({ x: z.number(), y: z.number() });
const why = { guess: z.boolean(), reason: z.string() };
const GeographyIdeaSchema = z.object({
  km: z.number(),
  ground: z.enum(GROUNDS),
  places: z.array(z.object({ page: z.string().nullable(), id: z.string().nullable(), ...point.shape, mark: z.enum(MARKS), ...why })),
  areas: z.array(z.object({ id: z.string(), kind: z.enum(AREA_KINDS), page: z.string().nullable(), points: z.array(point), ...why })),
  lines: z.array(z.object({ id: z.string(), kind: z.enum(LINE_KINDS), page: z.string().nullable(), from: z.string().nullable(), to: z.string().nullable(), via: z.array(point), ...why })),
  skipped: z.array(z.object({ page: z.string(), why: z.string() })),
});

const named = { name: z.string(), known: z.boolean() };
const CityIdeaSchema = z.object({
  size: z.enum(SIZES),
  walls: z.boolean(),
  water: z.object({ kind: z.enum(WATER), angle: z.number(), harbour: z.boolean(), river: z.boolean() }),
  squares: z.array(z.object({ ...point.shape, ...why })),
  districts: z.array(z.object({ ...named, kind: z.enum(DISTRICT_KINDS), ...point.shape, outside: z.boolean(), ...why })),
  gates: z.array(z.object({ ...named, ...point.shape, road: z.string().nullable(), ...why })),
  places: z.array(z.object({ page: z.string().nullable(), id: z.string().nullable(), ...point.shape, landmark: z.enum(LANDMARKS), quote: z.string().nullable(), ...why })),
  surroundings: z.array(z.object({ kind: z.enum(SURROUNDINGS), ...point.shape, size: z.enum(['small', 'large']), page: z.string().nullable(), ...why })),
  moat: z.boolean(),
});

const InteriorIdeaSchema = z.object({
  notBuilding: z.string().nullable(),
  castle: z.string().nullable(),
  kind: z.enum(BUILDINGS),
  craft: z.enum(CRAFTS).nullable(),
  size: z.enum(BUILDING_SIZES),
  floors: z.array(
    z.object({
      level: z.enum(LEVELS),
      secret: z.boolean(),
      rooms: z.array(z.object({ kind: z.enum(ROOM_KINDS), ...named, ...point.shape, size: z.enum(ROOM_SIZES), secret: z.boolean(), page: z.string().nullable(), ...why })),
    }),
  ),
});

const DungeonIdeaSchema = z.object({
  notDungeon: z.string().nullable(),
  style: z.enum(DUNGEON_STYLES),
  theme: z.enum(THEMES),
  size: z.enum(DUNGEON_SIZES),
  levels: z.array(
    z.object({
      secret: z.boolean(),
      sections: z.array(
        z.object({
          name: z.string(),
          rooms: z.array(z.object({ ref: z.string(), kind: z.enum(DUNGEON_ROOMS), name: z.string(), ...point.shape, size: z.enum(ROOM_SIZES), secret: z.boolean(), entrance: z.boolean(), page: z.string().nullable(), ...why })),
        }),
      ),
    }),
  ),
  ways: z.array(z.object({ from: z.string(), to: z.string(), kind: z.enum(WAY_KINDS), secret: z.boolean() })),
});

const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const CONTEXT_BETA = 'context-management-2025-06-27';

// 'setup' for the Studio's steps (one-off, quality first), 'prep' for preparations and
// interludes between sessions (frequent, speed first), 'ingest' for session ingests
export type StudioMode = 'setup' | 'prep' | 'ingest';

const MODEL_ENV: Record<StudioMode, [string, string]> = {
  setup: ['STUDIO_MODEL', 'claude-opus-5-5'],
  prep: ['STUDIO_PREP_MODEL', 'claude-sonnet-5-5'],
  ingest: ['INGEST_MODEL', 'claude-sonnet-5-5'],
};

export function createAnthropicModel(mode: StudioMode = 'setup'): StudioModel {
  // Created on first use and dropped when the credentials check fails, so a key added
  // to .env.local while the app runs is picked up without a restart
  let client: Anthropic | null = null;
  // User-level keys (sk-ant-usr…) aren't tied to a workspace: name it with ANTHROPIC_WORKSPACE_ID
  const api = () => {
    const workspace = process.env.ANTHROPIC_WORKSPACE_ID?.trim();
    return (client ??= new Anthropic(workspace ? { defaultHeaders: { 'anthropic-workspace-id': workspace } } : {}));
  };
  const [envName, fallback] = MODEL_ENV[mode];
  const name = process.env[envName]?.trim() || fallback;
  let checked: { at: number; ok: boolean } | null = null;

  return {
    name,
    async streamTurn({ system, messages, tools, contextEditing }, onText) {
      const stream = api().beta.messages.stream({
        model: name,
        max_tokens: 64000,
        betas: contextEditing ? [FALLBACK_BETA, CONTEXT_BETA] : [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        ...(contextEditing
          ? { context_management: { edits: [{ type: 'clear_tool_uses_20250919' as const }] }, cache_control: { type: 'ephemeral' as const } }
          : {}),
        system,
        tools,
        messages,
      });
      stream.on('text', onText);
      return stream.finalMessage();
    },
    async checkCoherence(system, prompt) {
      const response = await api().beta.messages.parse({
        model: name,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        system,
        messages: [{ role: 'user', content: prompt }],
        output_config: { format: betaZodOutputFormat(IssueSchema) },
      });
      if (response.stop_reason === 'refusal') throw new Error('The model declined to check this step.');
      return response.parsed_output?.issues ?? [];
    },
    async checkFronts(system, prompt) {
      const response = await api().beta.messages.parse({
        model: name,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        system,
        messages: [{ role: 'user', content: prompt }],
        output_config: { format: betaZodOutputFormat(MovesSchema) },
      });
      // Not an empty list: the recaps would count as checked
      if (!response.parsed_output) throw new Error(`The model gave no answer about the fronts (${response.stop_reason}).`);
      return response.parsed_output.moves;
    },
    async suggestDrawing(system, prompt) {
      const response = await api().beta.messages.parse({
        model: name,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        system,
        messages: [{ role: 'user', content: prompt }],
        output_config: { format: betaZodOutputFormat(DrawingSchema) },
      });
      if (!response.parsed_output) throw new Error(`The model gave no suggestion (${response.stop_reason}).`);
      return response.parsed_output;
    },
    async findMissing(system, prompt) {
      const response = await api().beta.messages.parse({
        model: name,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        system,
        messages: [{ role: 'user', content: prompt }],
        output_config: { format: betaZodOutputFormat(MissingSchema) },
      });
      // Not an empty list: the map would count as checked
      if (!response.parsed_output) throw new Error(`The model gave no answer about the map (${response.stop_reason}).`);
      return response.parsed_output.missing;
    },
    async findFacts(system, prompt) {
      const response = await api().beta.messages.parse({
        model: name,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        system,
        messages: [{ role: 'user', content: prompt }],
        output_config: { format: betaZodOutputFormat(FactsSchema) },
      });
      // Not an empty list: the sessions would count as read
      if (!response.parsed_output) throw new Error(`The model gave no answer about the facts (${response.stop_reason}).`);
      return response.parsed_output.facts;
    },
    async proposeNames(system, prompt, quick) {
      const response = await api().beta.messages.parse({
        model: name,
        // Over about 21000 the SDK wants a stream
        max_tokens: quick ? 4000 : 20000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        system,
        messages: [{ role: 'user', content: prompt }],
        // At the table the DM is waiting
        output_config: { format: betaZodOutputFormat(NamesSchema), ...(quick ? { effort: 'low' as const } : {}) },
      });
      if (!response.parsed_output) throw new Error(`The model gave no names (${response.stop_reason}).`);
      return response.parsed_output.groups;
    },
    async proposePeople(system, prompt) {
      // Streamed: people of every group are a long answer
      const response = await api()
        .beta.messages.stream({
          model: name,
          max_tokens: 64000,
          betas: [FALLBACK_BETA],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          system,
          messages: [{ role: 'user', content: prompt }],
          output_config: { format: betaZodOutputFormat(PeopleSchema) },
        })
        .finalMessage();
      if (!response.parsed_output) throw new Error(`The model gave no people (${response.stop_reason}).`);
      return response.parsed_output.groups;
    },
    async proposePerson(system, prompt) {
      const response = await api().beta.messages.parse({
        model: name,
        max_tokens: 4000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        system,
        messages: [{ role: 'user', content: prompt }],
        // At the table the DM is waiting
        output_config: { format: betaZodOutputFormat(PersonAskedSchema), effort: 'low' },
      });
      if (!response.parsed_output) throw new Error(`The model gave no people (${response.stop_reason}).`);
      return response.parsed_output;
    },
    async proposeMonster(system, prompt) {
      const response = await api().beta.messages.parse({
        model: name,
        max_tokens: 6000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        system,
        messages: [{ role: 'user', content: prompt }],
        // The DM is waiting, but the trait must hold in a fight
        output_config: { format: betaZodOutputFormat(MonsterSchema), effort: 'medium' },
      });
      if (!response.parsed_output) throw new Error(`The model gave no monster (${response.stop_reason}).`);
      return response.parsed_output;
    },
    async proposeGeography(system, prompt) {
      // Streamed: a whole region is a long answer
      const response = await api()
        .beta.messages.stream({
          model: name,
          max_tokens: 64000,
          betas: [FALLBACK_BETA],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          system,
          messages: [{ role: 'user', content: prompt }],
          output_config: { format: betaZodOutputFormat(GeographyIdeaSchema) },
        })
        .finalMessage();
      if (!response.parsed_output) throw new Error(`The model proposed no land (${response.stop_reason}).`);
      return response.parsed_output;
    },
    async proposeCityPlan(system, prompt) {
      const response = await api()
        .beta.messages.stream({
          model: name,
          max_tokens: 32000,
          betas: [FALLBACK_BETA],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          system,
          messages: [{ role: 'user', content: prompt }],
          output_config: { format: betaZodOutputFormat(CityIdeaSchema) },
        })
        .finalMessage();
      if (!response.parsed_output) throw new Error(`The model proposed no city (${response.stop_reason}).`);
      return response.parsed_output;
    },
    async proposeInteriorPlan(system, prompt) {
      const response = await api()
        .beta.messages.stream({
          model: name,
          max_tokens: 32000,
          betas: [FALLBACK_BETA],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          system,
          messages: [{ role: 'user', content: prompt }],
          output_config: { format: betaZodOutputFormat(InteriorIdeaSchema) },
        })
        .finalMessage();
      if (!response.parsed_output) throw new Error(`The model proposed no building (${response.stop_reason}).`);
      return response.parsed_output;
    },
    async proposeDungeonPlan(system, prompt) {
      const response = await api()
        .beta.messages.stream({
          model: name,
          max_tokens: 32000,
          betas: [FALLBACK_BETA],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          system,
          messages: [{ role: 'user', content: prompt }],
          output_config: { format: betaZodOutputFormat(DungeonIdeaSchema) },
        })
        .finalMessage();
      if (!response.parsed_output) throw new Error(`The model proposed no dungeon (${response.stop_reason}).`);
      return response.parsed_output;
    },
    async available() {
      // A success holds for 5 minutes, a failure for 30 seconds
      if (checked && Date.now() - checked.at < (checked.ok ? 5 * 60_000 : 30_000)) return checked.ok;
      try {
        await api().models.retrieve(name);
        checked = { at: Date.now(), ok: true };
      } catch {
        client = null;
        checked = { at: Date.now(), ok: false };
      }
      return checked.ok;
    },
  };
}
