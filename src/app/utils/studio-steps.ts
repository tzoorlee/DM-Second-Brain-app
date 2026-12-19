import fs from 'fs';
import path from 'path';
import { CALENDAR_FILE, CALENDAR_HEADINGS, EMPTY_CALENDAR, parseCalendar, withMonths, writeCalendar } from './calendar-format';
import { CampaignError } from './campaign-error';
import { EMPTY_FRONTS, keepFrontMarks } from './fronts-format';
import { isSourceIngested } from './ingest-sources';
import { hasMaps } from './map-steps';
import { emptyPlan, keepMarks, PLAN_HEADINGS } from './plan-format';
import { readRecap } from './recaps';
import { inheritedFrom } from './studio-inherited';
import { getCampaignRoot, isWorldOpen, worldOf } from './vault';
import { addDeviation, getField, getSections, listDeviations, replaceSections, setField } from './worldbible';

export type StepKind = 'worldbible' | 'file' | 'worldbuilding' | 'srd' | 'summary' | 'prepare' | 'interlude' | 'session' | 'inherited' | 'fronts' | 'calendar';

// Files whose checkboxes also change outside the draft: their state keeps the text the
// draft started from (draftBase), so an older draft doesn't undo them
export const keepsMarks = (kind: StepKind) => kind === 'session' || kind === 'fronts';

// The campaign's fronts: DM-only plans, so outside raw/ and wiki/, like session plans
export const FRONTS_FILE = 'output/fronts.md';

export interface StudioStep {
  n: number;
  id: string;
  title: string;
  kind: StepKind;
  headings?: string[];
  file?: string;
  // The session a 'session' item plans
  session?: number;
}

// What the DM tells the players before session zero. It belongs to one campaign, not to its world.
export const TRUTHS_HEADINGS = ['Campaign Hook', 'Campaign Truths'] as const;

export const WORLDBUILDING_TOPICS = ['Regions', 'Cities', 'Places', 'Dungeons', 'Factions', 'NPCs', 'Deities', 'Lore'] as const;

// In the order shown. `n` is the id of the saved draft and never changes: new steps get
// the next free number, whatever their place.
export const STUDIO_STEPS: StudioStep[] = [
  { n: 1, id: 'basics', title: 'Basics', kind: 'worldbible', headings: ['Campaign', 'Setting'] },
  {
    n: 2, id: 'tone', title: 'Tone and pillars', kind: 'worldbible',
    headings: ['Tone and Atmosphere', 'Lore Pillars (immutable truths)', 'Things that do NOT exist in this world', 'Style notes for the agent'],
  },
  { n: 3, id: 'world', title: 'Geography and cosmology', kind: 'worldbible', headings: ['Basic Geography', 'Cosmology'] },
  { n: 4, id: 'names', title: 'Naming conventions', kind: 'worldbible', headings: ['Naming Conventions'] },
  { n: 12, id: 'calendar', title: 'Calendar', kind: 'calendar', headings: [...CALENDAR_HEADINGS], file: CALENDAR_FILE },
  { n: 5, id: 'rules', title: 'House rules', kind: 'file', file: 'raw/house-rules.md' },
  { n: 6, id: 'srd', title: 'Rules reference (SRD)', kind: 'srd' },
  { n: 7, id: 'worldbuilding', title: 'Worldbuilding', kind: 'worldbuilding' },
  { n: 8, id: 'start', title: 'Starting point', kind: 'file', file: 'raw/worldbuilding/starting-point.md' },
  { n: 10, id: 'truths', title: 'Hook and truths', kind: 'worldbible', headings: [...TRUTHS_HEADINGS] },
  { n: 11, id: 'fronts', title: 'Fronts', kind: 'fronts', file: FRONTS_FILE },
  { n: 9, id: 'summary', title: 'Summary', kind: 'summary' },
];

// The steps of a world: what belongs to one campaign (house rules, starting point, hook,
// fronts) is left out
export const WORLD_STEPS = STUDIO_STEPS.filter(s => !['rules', 'start', 'truths', 'fronts'].includes(s.id));

// Only in a campaign set in a world: how it differs from the world's present
export const WHEN_STEP: StudioStep = { n: 13, id: 'when', title: 'When and what changed', kind: 'file', file: 'raw/worldbuilding/when.md' };
const EMPTY_WHEN = '# When and what changed\n\n## When\n- (when this campaign starts, compared with the world as its wiki tells it)\n\n## What changed\n- (what is different by then, or has not happened yet)\n';

// The steps of a campaign in a world. The rest is the world's, and is changed there.
const CAMPAIGN_STEPS: StudioStep[] = [
  { ...STUDIO_STEPS[0], headings: ['Campaign'] },
  WHEN_STEP,
  ...STUDIO_STEPS.filter(s => ['rules', 'start', 'truths', 'fronts', 'summary'].includes(s.id)),
];

// Asked of the DM when the world has other campaigns, or once they want it
export function hasWhenStep(): boolean {
  const root = getCampaignRoot();
  const siblings = fs.readdirSync(path.dirname(root)).filter(f => f !== path.basename(root) && fs.existsSync(path.join(path.dirname(root), f, 'wiki')));
  return siblings.length > 0 || [WHEN_STEP.file!, `.dm-second-brain/studio/step-${WHEN_STEP.n}.json`].some(f => fs.existsSync(path.join(root, f)));
}

const stepsHere = () => (isWorldOpen() ? WORLD_STEPS : !worldOf() ? STUDIO_STEPS : hasWhenStep() ? CAMPAIGN_STEPS : CAMPAIGN_STEPS.filter(s => s !== WHEN_STEP));
export const stepCount = () => stepsHere().length;

// The step's number on screen: its place in the list. 0 for the inherited step.
export const stepNumber = (n: number) => stepsHere().findIndex(s => s.n === n) + 1;

export const WORLD_BIBLE = 'raw/world-bible.md';

// Step 0, only in a campaign made from the world of another
export const INHERITED_STEP: StudioStep = {
  n: 0, id: 'inherited', title: 'Inherited world', kind: 'inherited', file: 'raw/worldbuilding/inherited-world.md',
};

export const studioSteps = (): StudioStep[] => (inheritedFrom() ? [INHERITED_STEP, ...stepsHere()] : stepsHere());

// Preparations and interludes made after play starts, and session plans. They are
// numbered from 101; studio-items.ts creates them.
export interface StudioItem {
  n: number;
  kind: 'prepare' | 'interlude' | 'session';
  title: string;
  file: string;
  dateInWorld?: string;
  afterSession?: string;
  session?: number;
}

export const ITEMS_FILE = '.dm-second-brain/studio/items.json';

export function readItems(): StudioItem[] {
  try {
    const items = JSON.parse(fs.readFileSync(path.join(getCampaignRoot(), ITEMS_FILE), 'utf-8'));
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export function getStep(n: number): StudioStep {
  const step = stepsHere().find(s => s.n === n);
  if (step) return step;
  if (n === WHEN_STEP.n && worldOf()) return WHEN_STEP;
  if (n === 0 && inheritedFrom()) return INHERITED_STEP;
  const item = n > 100 ? readItems().find(i => i.n === n) : undefined;
  if (!item) throw new Error(`There is no step ${n}.`);
  return {
    n: item.n, id: item.kind, title: item.title, kind: item.kind, file: item.file,
    ...(item.kind === 'session' ? { session: item.session, headings: [...PLAN_HEADINGS] } : {}),
  };
}

// The steps whose Map tab draws maps next to the draft (map-steps.ts)
export function stepHasMaps(n: number): boolean {
  try {
    const kind = n > 100 ? getStep(n).kind : undefined;
    return hasMaps(n, kind === 'prepare' || kind === 'interlude' || kind === 'session' ? kind : undefined);
  } catch {
    return false;
  }
}

// The agent's log names each source file it ingested (template 0.6.0)
export function isIngested(file: string): boolean {
  const log = path.join(getCampaignRoot(), 'wiki', 'log.md');
  return fs.existsSync(log) && fs.readFileSync(log, 'utf-8').includes(file);
}

// The only files the Studio and the Atlas may write, relative to the campaign root
const ALLOWED = [
  /^raw\/world-bible\.md$/,
  /^raw\/house-rules\.md$/,
  /^raw\/worldbuilding\/[a-z0-9-]+\.md$/,
  /^raw\/interludes\/[a-z0-9-]+\.md$/,
  /^output\/fronts\.md$/,
  /^output\/session-\d+-plan\.md$/,
  /^output\/maps\/(atlas\.json|[a-z0-9]+(@[1-9][0-9]*)?-(land|city|interior|dungeon)\.json|[a-z0-9]+-(play|check)\.json|[a-z0-9]+(@[1-9][0-9]*)?(-players)?\.(png|jpg|webp))$/,
  /^raw\/srd(\/[^/\\]+)+$/,
  /^\.dm-second-brain\/studio\/[a-z0-9-]+\.json$/,
  /^CLAUDE\.md$/,
  // Only its months, from the Calendar step
  /^wiki\/world\/calendar\.md$/,
];

export function resolveInCampaign(rel: string): string {
  const parts = rel.split('/');
  if (path.isAbsolute(rel) || rel.includes('\\') || parts.some(p => p === '..' || p === '.' || p === '') || !ALLOWED.some(r => r.test(rel))) {
    throw new Error(`The Studio may not write "${rel}".`);
  }
  return path.join(getCampaignRoot(), ...parts);
}

export function writeFileAtomic(abs: string, content: string | Uint8Array) {
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}-${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, abs);
}

const readRel = (rel: string) => {
  const abs = path.join(getCampaignRoot(), rel);
  return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf-8') : '';
};

export function campaignHasSessions(): boolean {
  const dir = path.join(getCampaignRoot(), 'raw', 'sessions');
  return fs.existsSync(dir) && fs.readdirSync(dir).some(f => /^session-.+\.md$/.test(f));
}

// `## Heading` blocks, separated by a blank line
function joinSections(blocks: [string, string][]): string {
  return blocks
    .map(([heading, body], i) => {
      const block = `## ${heading}\n${body}`;
      return i < blocks.length - 1 && !block.endsWith('\n\n') ? block + '\n' : block;
    })
    .join('');
}

const hasHeading = (draft: string, heading: string) => draft.split(/\r?\n/).some(l => l.trim() === `## ${heading}`);

const topicFile = (topic: string) => `raw/worldbuilding/${topic.toLowerCase()}.md`;

export function readStepContent(n: number): string {
  const step = getStep(n);
  if (step.kind === 'worldbible') {
    const sections = getSections(readRel(WORLD_BIBLE), step.headings!);
    return joinSections(step.headings!.map(h => [h, sections[h]]));
  }
  if (step.kind === 'file') return readRel(step.file!) || (n === WHEN_STEP.n ? EMPTY_WHEN : '');
  if (step.kind === 'fronts') return readRel(step.file!) || EMPTY_FRONTS;
  if (step.kind === 'calendar') return readRel(step.file!).replace(/^# .*\n+/, '') || writeCalendar(EMPTY_CALENDAR);
  if (step.kind === 'session') return readRel(step.file!) || emptyPlan(step.session!);
  if (step.kind === 'inherited') {
    return readRel(step.file!) || `# Inherited world\n\n## When\n- (when this campaign takes place, compared with "${inheritedFrom()?.title}")\n\n## What changed\n- (what is different now)\n`;
  }
  if (step.kind === 'prepare' || step.kind === 'interlude') {
    const existing = readRel(step.file!);
    if (existing) return existing;
    const item = readItems().find(i => i.n === n)!;
    const front = item.kind === 'interlude' ? `---\ndate_in_world: "${item.dateInWorld}"\nafter_session: ${item.afterSession}\n---\n\n` : '';
    return `${front}# ${item.title}\n\n`;
  }
  if (step.kind === 'worldbuilding') {
    return joinSections(
      WORLDBUILDING_TOPICS.map(topic => [topic, readRel(topicFile(topic)).replace(new RegExp(`^# ${topic}\\n\\n?`), '')]),
    );
  }
  return '';
}

// The calendar dates are checked against: the world's, for a campaign set in one
export const calendarText = () => readRel(worldOf() ? 'raw/setting/world/worldbuilding/calendar.md' : CALENDAR_FILE);

export const isPlaceholder = (value: string | null) => !value || value.startsWith('(');

// Step 1 owns ## Campaign and ## Setting, but step 6 writes "Rules edition" and
// "Keep as deviation" adds Deviations: a step-1 draft written before those must not undo them
function keepOtherStepsFields(before: string, after: string): string {
  let next = after;
  const edition = getField(before, 'Campaign', 'Rules edition');
  if (!isPlaceholder(edition)) next = setField(next, 'Campaign', 'Rules edition', edition!);
  const present = new Set(listDeviations(next));
  for (const d of listDeviations(before)) if (!present.has(d)) next = addDeviation(next, d);
  return next;
}

// CLAUDE.md's configuration block: "> - **Output language:** …" and "> - **Campaign name:** …"
export function withClaudeConfig(text: string, bible: string): string {
  let next = text;
  const lines: [string, string | null][] = [
    ['Output language', getField(bible, 'Campaign', 'Output language')],
    ['Campaign name', getField(bible, 'Campaign', 'Name')],
  ];
  for (const [label, value] of lines) {
    if (isPlaceholder(value)) continue;
    next = next.replace(new RegExp(`^> - \\*\\*${label}:\\*\\*.*$`, 'm'), () => `> - **${label}:** ${value}`);
  }
  return next;
}

function updateClaudeConfig(bible: string): boolean {
  const text = readRel('CLAUDE.md');
  const next = withClaudeConfig(text, bible);
  if (next === text) return false;
  writeFileAtomic(resolveInCampaign('CLAUDE.md'), next);
  return true;
}

// Whether a session plan's draft holds changes its file doesn't have. Ticks made at the
// table are in the file only, and don't count.
export function isPlanUnsaved(n: number, draft: string | null, base?: string): boolean {
  const step = getStep(n);
  if (step.kind !== 'session' || draft === null) return false;
  const onDisk = readRel(step.file!);
  return keepMarks(draft, onDisk, base) !== onDisk;
}

// In a world already in its wiki, Worldbuilding is history of how it was made: + Prepare adds to it
export const isWorldbuildingClosed = () => isWorldOpen() && isSourceIngested('design-initial');

// The months of the wiki's calendar follow the step once the design is in the wiki. Before,
// the design ingest writes them.
function writeWikiMonths(draft: string): string[] {
  const rel = 'wiki/world/calendar.md';
  const calendar = parseCalendar(draft);
  const page = readRel(rel);
  if (!page || !calendar.entries.length || !isSourceIngested('design-initial')) return [];
  const next = withMonths(page, calendar);
  if (next === page) return [];
  writeFileAtomic(resolveInCampaign(rel), next);
  return [rel];
}

// Writes an approved draft. Returns the campaign-relative paths written.
// `base` is for session plans and fronts: see keepMarks and keepFrontMarks.
export function writeStepContent(n: number, draft: string, base?: string): string[] {
  const step = getStep(n);
  if (step.kind === 'worldbible') {
    const owned = step.headings!.filter(h => hasHeading(draft, h));
    const sections = getSections(draft, owned);
    const current = readRel(WORLD_BIBLE) || '# World Bible\n\n';
    let bible = replaceSections(current, sections);
    if (n === 1) bible = keepOtherStepsFields(current, bible);
    // The world's, whatever an older draft says
    const language = n === 1 && worldOf() ? getField(current, 'Campaign', 'Output language') : null;
    if (language !== null) bible = setField(bible, 'Campaign', 'Output language', language);
    writeFileAtomic(resolveInCampaign(WORLD_BIBLE), bible);
    const written = [WORLD_BIBLE];
    if (n === 1 && updateClaudeConfig(bible)) written.push('CLAUDE.md');
    return written;
  }
  if (step.kind === 'session') {
    if (readRecap(step.session!) !== null) {
      throw new CampaignError(`Session ${step.session} has been played: its plan is read-only.`, 409);
    }
    writeFileAtomic(resolveInCampaign(step.file!), keepMarks(draft, readRel(step.file!), base));
    return [step.file!];
  }
  if (step.kind === 'fronts') {
    writeFileAtomic(resolveInCampaign(step.file!), keepFrontMarks(draft, readRel(step.file!), base));
    return [step.file!];
  }
  if (step.kind === 'file' || step.kind === 'prepare' || step.kind === 'interlude' || step.kind === 'inherited') {
    // Once the agent has ingested it, a new preparation or interlude is the way to add more
    if ((step.kind === 'prepare' || step.kind === 'interlude') && isIngested(step.file!)) {
      throw new CampaignError(`${step.file} was already ingested by the agent: start a new one to add more.`, 409);
    }
    writeFileAtomic(resolveInCampaign(step.file!), draft);
    return [step.file!];
  }
  if (step.kind === 'calendar') {
    writeFileAtomic(resolveInCampaign(step.file!), `# Calendar\n\n${draft.trim()}\n`);
    return [step.file!, ...writeWikiMonths(draft)];
  }
  if (step.kind === 'worldbuilding') {
    if (isWorldbuildingClosed()) throw new CampaignError('This world is already in its wiki: add to it with + Prepare.', 409);
    const sections = getSections(draft, [...WORLDBUILDING_TOPICS]);
    const written: string[] = [];
    for (const topic of WORLDBUILDING_TOPICS) {
      const body = sections[topic].trim();
      if (!body) continue;
      writeFileAtomic(resolveInCampaign(topicFile(topic)), `# ${topic}\n\n${body}\n`);
      written.push(topicFile(topic));
    }
    return written;
  }
  return [];
}
