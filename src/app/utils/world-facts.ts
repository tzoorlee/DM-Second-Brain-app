import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { z } from 'zod';
import { CampaignError } from './campaign-error';
import { campaignIdFromName, getCampaignTitle } from './campaigns';
import { isSourceIngested, listSources, openIngest } from './ingest-sources';
import type { StudioModel } from './studio-ai';
import { FACTS_SYSTEM } from './studio-prompts';
import { writeFileAtomic } from './studio-steps';
import { getCampaignRoot } from './vault';
import { wikiFilesIn } from './wiki';
import { factsFileOf, factsFilesOf, isFactsIdTaken, readBatches, SentFact, writeFactsFile } from './world-batches';
import { checkWorld, newsOf, openWorld, readGiven, WorldLink } from './world-link';
import { MapToBring, mapsToBring } from './world-maps';

// "Bring to the world": what was played becomes dated facts, of which the DM chooses the ones
// that go to the world. The recaps stay here: only the words of the chosen facts leave.

const STATE = '.dm-second-brain/world-facts.json';
// Sessions and interludes the AI reads at a time; the others stay to be looked at
const MAX_SOURCES = 5;
const MAX_PAGES_CHARS = 80_000;
const MAX_TEXT = 1000;

// The DM's answer: proposed, none yet; bring, the next time facts are sent; later, not now;
// here, never asked again
const ANSWERS = ['proposed', 'bring', 'later', 'here'] as const;
export type FactAnswer = (typeof ANSWERS)[number];

const FactSchema = z.object({
  id: z.string().regex(/^f-[0-9a-f]+$/),
  date: z.string(),
  text: z.string(),
  pages: z.array(z.string()),
  map: z.string().nullable(),
  answer: z.enum(ANSWERS),
});
type Fact = z.infer<typeof FactSchema>;
const StateSchema = z.object({ version: z.literal(1), checked: z.array(z.string()), facts: z.array(FactSchema) });
type State = z.infer<typeof StateSchema>;

export interface FactView extends Omit<Fact, 'answer'> {
  // sent: in the world, waiting for its ingest. brought: that ingest was applied.
  state: FactAnswer | 'sent' | 'brought';
  // A player character named in it: they stay in their campaign
  names: string[];
}

export interface FactsView {
  world: string | null;
  // The DM said, making the campaign, that it stands alone
  alone: boolean;
  // Ingested sessions and interludes the AI has not read for facts yet
  due: { id: string; title: string }[];
  facts: FactView[];
  // The file waiting for the world's ingest, by its source id there
  waiting: string | null;
  // Maps changed here that can go with a fact
  maps: MapToBring[];
}

const stateFile = (l: WorldLink) => path.join(l.campaign, STATE);

function readState(l: WorldLink): State {
  if (!fs.existsSync(stateFile(l))) return { version: 1, checked: [], facts: [] };
  try {
    return StateSchema.parse(JSON.parse(fs.readFileSync(stateFile(l), 'utf-8')));
  } catch {
    throw new CampaignError(`${STATE} can't be read: fix it, or move it away to start again.`, 500);
  }
}

const saveState = (l: WorldLink, state: State) => writeFileAtomic(stateFile(l), JSON.stringify(state, null, 2) + '\n');
const campaignOf = (l: WorldLink) => path.basename(l.campaign);

// The open campaign and its world, when what happens here can become part of it
function requireLink(): WorldLink {
  const open = openWorld();
  if (!open) throw new CampaignError('This campaign has no world.', 409);
  if (open.alone) throw new CampaignError('This campaign stands alone: what happens here never goes to the world.', 409);
  checkWorld(open.link);
  return open.link;
}

const dueIn = (state: State) =>
  listSources().filter(s => (s.kind === 'session' || s.kind === 'interlude') && s.status === 'ingested' && !state.checked.includes(s.id));

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

// The names of the player characters' pages, and their aliases
function playerCharacters(l: WorldLink): string[] {
  return wikiFilesIn(l.campaign).flatMap(f => {
    try {
      const { data, content } = matter(fs.readFileSync(f.absolutePath, 'utf-8'), {});
      if (String(data.type).toLowerCase() !== 'pc') return [];
      const title = /^#\s+(.+)$/m.exec(content)?.[1].trim();
      return [title, ...(Array.isArray(data.aliases) ? data.aliases.map(String) : [])].filter((n): n is string => !!n);
    } catch {
      return [];
    }
  });
}

const ARTICLES = ['the', 'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'una', 'el', 'los', 'las', 'les', 'der', 'die', 'das'];

// The whole name or its first word: "Kael" for "Kael Ombrascura"
function namedIn(text: string, pcs: string[]): string[] {
  const has = (word: string) => word.length > 2 && new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(text);
  const first = (name: string) => name.split(/\s+/).find(w => !ARTICLES.includes(w.toLowerCase())) ?? name;
  return pcs.filter(name => has(name) || has(first(name)));
}

export function factsView(): FactsView {
  const open = openWorld();
  if (!open || open.alone) return { world: open?.link.title ?? null, alone: open?.alone ?? false, due: [], facts: [], waiting: null, maps: [] };
  const l = requireLink();
  const state = readState(l);
  const files = factsFilesOf(l.world, campaignOf(l));
  // Brought even if their file was deleted since
  const brought = new Set(readBatches(l.world).filter(b => b.campaign === campaignOf(l) && isSourceIngested(b.id, l.world)).flatMap(b => b.facts));
  const pcs = playerCharacters(l);
  return {
    world: l.title, alone: false,
    due: dueIn(state).map(({ id, title }) => ({ id, title })),
    facts: state.facts.map(({ answer, ...f }) => {
      const file = files.find(x => x.facts.includes(f.id));
      return { ...f, state: brought.has(f.id) || file?.ingested ? 'brought' : file ? 'sent' : answer, names: namedIn(f.text, pcs) };
    }),
    waiting: files.find(f => !f.ingested)?.id ?? null,
    maps: mapsToBring(l.world, l.campaign, readGiven(l.campaign)),
  };
}

// For the dashboard: how many things wait for the DM here
export function factsToLook(): number {
  const v = factsView();
  return v.due.length + v.facts.filter(f => f.state === 'proposed' || f.state === 'bring').length + (v.waiting ? 1 : 0);
}

function notWhileIngesting(l: WorldLink): void {
  if (openIngest()) throw new CampaignError('An ingest is open here: finish or discard it first.', 409);
  if (openIngest(l.world)) throw new CampaignError(`An ingest is open in ${l.title}: finish or discard it first.`, 409);
}

const slugOf = (p: string) => path.basename(p.trim().replace(/^\[\[|(\|.*)?\]\]$/g, ''), '.md').toLowerCase();
const worldPages = (l: WorldLink) => new Set(wikiFilesIn(l.world).map(f => path.basename(f.relativePath, '.md')));

// The pages play wrote on, with the newest first: what the recaps changed
function playedPages(l: WorldLink, sources: string[]): string[] {
  const pages = wikiFilesIn(l.campaign).flatMap(f => {
    const text = fs.readFileSync(f.absolutePath, 'utf-8');
    try {
      const { data } = matter(text, {});
      const type = String(data.type).toLowerCase();
      if (['pc', 'session', 'quest', 'adventure'].includes(type)) return [];
      const touched = [String(data.last_updated ?? ''), String(data.first_seen ?? '')];
      if (!touched.some(t => /session/i.test(t))) return [];
      return [{ text: `### wiki/${f.relativePath}\n${text.trim()}`, now: touched.some(t => sources.includes(t)) }];
    } catch {
      return [];
    }
  });
  let left = MAX_PAGES_CHARS;
  return pages.sort((a, b) => Number(b.now) - Number(a.now)).map(p => p.text).filter(t => (left -= t.length) >= 0);
}

function lookPrompt(l: WorldLink, state: State, sources: ReturnType<typeof dueIn>): string {
  const read = (root: string, rel: string) => (fs.existsSync(path.join(root, rel)) ? fs.readFileSync(path.join(root, rel), 'utf-8').trim() : '');
  const ids = sources.map(s => s.id);
  const log = read(l.campaign, 'wiki/log.md').split('\n').filter(line => line.startsWith('## [') && ids.some(id => line.includes(id) || line.includes(id.replace('interlude-', ''))));
  const pcs = playerCharacters(l);
  return [
    `### The world's index (${l.title})\n${read(l.world, 'wiki/index.md')}`,
    `### The world's calendar\n${read(l.world, 'raw/worldbuilding/calendar.md') || '(none)'}`,
    `### Player characters, never to be named\n${pcs.length ? pcs.map(n => `- ${n}`).join('\n') : '(none)'}`,
    `### Facts the DM already has, not to be proposed again\n${[...state.facts, ...newsOf(l).facts].map(f => `- ${f.date}: ${f.text}`).join('\n') || '(none)'}`,
    `### The log, with the dates of these sessions\n${log.join('\n') || '(none)'}`,
    ...playedPages(l, ids),
    ...sources.map(s => `### NEW: ${s.title} (${s.files[0]})\n${read(l.campaign, s.files[0])}`),
  ].join('\n\n');
}

async function runLook(model: StudioModel, l: WorldLink): Promise<FactsView> {
  const before = readState(l);
  const sources = dueIn(before).slice(0, MAX_SOURCES);
  if (!sources.length) return factsView();
  const found = await model.findFacts(FACTS_SYSTEM, lookPrompt(l, before, sources));
  // The DM may have opened another campaign while the model answered
  if (getCampaignRoot() !== l.campaign) throw new CampaignError('Another campaign was opened meanwhile.', 409);
  const pages = worldPages(l);
  const facts = found.slice(0, 40).flatMap((f): Fact[] => {
    const text = oneLine(f.text).slice(0, MAX_TEXT);
    return text ? [{ id: newId(), date: oneLine(f.date), text, pages: [...new Set(f.pages.map(slugOf))].filter(p => pages.has(p)), map: null, answer: 'proposed' }] : [];
  });
  // Read again: the DM may have answered others meanwhile
  const state = readState(l);
  saveState(l, { ...state, checked: [...new Set([...state.checked, ...sources.map(s => s.id)])], facts: [...state.facts, ...facts] });
  return factsView();
}

const newId = () => `f-${crypto.randomBytes(4).toString('hex')}`;

// One running look per campaign: two open tabs share it instead of paying twice
const running = new Map<string, Promise<FactsView>>();

export async function lookForFacts(model: StudioModel): Promise<FactsView> {
  const l = requireLink();
  if (openIngest()) throw new CampaignError('An ingest is open here: finish or discard it first.', 409);
  const look = running.get(l.campaign) ?? runLook(model, l).finally(() => running.delete(l.campaign));
  running.set(l.campaign, look);
  return look;
}

export interface FactInput {
  text?: string;
  date?: string;
  map?: string | null;
  answer?: FactAnswer;
}

export const isAnswer = (value: unknown): value is FactAnswer => ANSWERS.includes(value as FactAnswer);

// `id` null: a fact the DM writes
export function setFact(id: string | null, input: FactInput): FactsView {
  const l = requireLink();
  const state = readState(l);
  const view = factsView();
  const old = id === null ? null : state.facts.find(f => f.id === id);
  if (old === undefined) throw new CampaignError('That fact is no longer there: reload the page.', 404);
  if (['sent', 'brought'].includes(view.facts.find(f => f.id === id)?.state ?? '')) throw new CampaignError('That fact is already in the world.', 409);
  if (input.map && !view.maps.some(m => m.id === input.map)) throw new CampaignError('That map has nothing new for the world.', 400);
  const next: Fact = { ...(old ?? { id: newId(), date: '', text: '', pages: [], map: null, answer: 'proposed' }) };
  if (input.text !== undefined) next.text = oneLine(input.text).slice(0, MAX_TEXT);
  if (input.date !== undefined) next.date = oneLine(input.date).slice(0, 80);
  if (input.map !== undefined) next.map = input.map;
  if (input.answer !== undefined) next.answer = input.answer;
  if (!next.text) throw new CampaignError('Write what happened.', 400);
  if (next.answer === 'bring' && !next.date) throw new CampaignError('A fact goes to the world with its date: write it first.', 400);
  saveState(l, { ...state, facts: old ? state.facts.map(f => (f === old ? next : f)) : [...state.facts, next] });
  return factsView();
}

// Writes the chosen facts in the world, for its ingest. Returns the source's id there.
export function sendFacts(): string {
  const l = requireLink();
  notWhileIngesting(l);
  const view = factsView();
  if (view.waiting) throw new CampaignError('Other facts of this campaign are still waiting for the world’s ingest.', 409);
  const chosen = view.facts.filter(f => f.state === 'bring');
  if (!chosen.length) throw new CampaignError('Choose at least one fact to bring.', 400);
  const maps = new Set(view.maps.map(m => m.id));
  const facts = chosen.map(({ id, date, text, pages, map }): SentFact => ({ id, date, text, pages, map: map && maps.has(map) ? map : null }));
  const campaign = campaignOf(l);
  // A folder made by hand can have any name: the number keeps two alike apart
  const slug = campaignIdFromName(campaign) || 'campaign';
  let n = (factsFilesOf(l.world, campaign).at(-1)?.n ?? 0) + 1;
  const idOf = () => `facts-${slug}-${String(n).padStart(2, '0')}`;
  while (isFactsIdTaken(l.world, idOf())) n++;
  writeFileAtomic(path.join(l.world, factsFileOf(idOf())), writeFactsFile(campaign, getCampaignTitle(l.campaign), n, facts));
  // Discarded there, they come back here to be answered again
  const state = readState(l);
  saveState(l, { ...state, facts: state.facts.map(f => (facts.some(x => x.id === f.id) ? { ...f, answer: 'proposed' as const } : f)) });
  return idOf();
}

// Before the world's ingest starts, the facts can come back
export function takeBackFacts(): FactsView {
  const l = requireLink();
  const { waiting } = factsView();
  if (!waiting) throw new CampaignError('No facts of this campaign are waiting in the world.', 409);
  if (openIngest(l.world) === waiting) throw new CampaignError(`Their ingest is open in ${l.title}: discard it there.`, 409);
  fs.rmSync(path.join(l.world, factsFileOf(waiting)), { force: true });
  return factsView();
}
