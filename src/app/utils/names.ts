import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { CampaignError } from './campaign-error';
import { addNames, cleanName, isNameKind, NAME_KINDS, NameGroup, nameKey, NameKind, parseNames } from './names-format';
import type { StudioModel } from './studio-ai';
import { NAMES_ASK_SYSTEM, NAMES_SYSTEM } from './studio-prompts';
import { writeFileAtomic } from './studio-steps';
import { getCampaignRoot, vaultId, worldOf } from './vault';
import { getAllEntities, wikiFilesIn } from './wiki';
import { getField, getSections } from './worldbible';

// The stock of names ready to use. It belongs to the world, or to a campaign with no world;
// what was used stays in the campaign, because playing never writes in the world. DM only: no
// ingest and no other AI conversation reads it.

export const NAMES_FILE = 'output/names.md';
const STATE = '.dm-second-brain/names.json';
export const MAX_TEXT = 200_000;
export const MAX_REQUEST = 500;
const ASKED = 3;

// used: the names taken from the stock here. rules: the naming conventions the AI last read,
// in the vault that owns the stock.
const StateSchema = z.object({ version: z.literal(1), used: z.array(z.string()), rules: z.string().nullable() });
type State = z.infer<typeof StateSchema>;

export interface NamesView {
  // The stock without the names already taken
  groups: NameGroup[];
  // The world that owns the stock; null when it is of the open vault, which can change it
  world: string | null;
  // The whole file, only where it can be changed
  text: string | null;
  // The naming conventions changed since the AI read them
  older: boolean;
  // The open vault, sent back with every change
  vault: string;
}

// Whose names these are. Taken once, when a request begins: another campaign may be opened
// while the AI writes, and nothing of it may come in.
export interface Place {
  campaign: string;
  owner: string;
  world: string | null;
  id: string;
}
// `id`: the campaign the page was showing
export function placeNow(id?: string): Place {
  const campaign = getCampaignRoot();
  const world = worldOf();
  const now = vaultId();
  if (id !== undefined && id !== now) throw new CampaignError('Another campaign was opened meanwhile.', 409);
  return { campaign, owner: world?.root ?? campaign, world: world?.id ?? null, id: now };
}
export const readIn = (root: string, rel: string) => {
  const abs = path.join(root, rel);
  return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf-8') : '';
};

function readState(root: string): State {
  const text = readIn(root, STATE);
  if (!text) return { version: 1, used: [], rules: null };
  try {
    return StateSchema.parse(JSON.parse(text));
  } catch {
    throw new CampaignError(`${STATE} can't be read: fix it, or move it away to start again.`, 500);
  }
}
const saveState = (root: string, state: State) => writeFileAtomic(path.join(root, STATE), JSON.stringify(state, null, 2) + '\n');

// A section of the world bible. The examples of the template are not rules.
export const rulesIn = (root: string, heading: string) =>
  getSections(readIn(root, 'raw/world-bible.md'), [heading])[heading]
    .split('\n').filter(l => !/^\s*-?\s*\(e\.g\./.test(l)).join('\n').trim();
export const conventions = (root: string) => rulesIn(root, 'Naming Conventions');
const rulesMark = (root: string) => crypto.createHash('sha256').update(conventions(root)).digest('hex').slice(0, 16);

// The names drawn on the maps: the maps themselves, their districts, gates and rooms. Read
// loosely, because a plan that can't be read must not take the names away.
function namesOnMaps(root: string): string[] {
  const dir = path.join(root, 'output/maps');
  if (!fs.existsSync(dir)) return [];
  const found: string[] = [];
  const collect = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') {
      const { name } = value as { name?: unknown };
      if (typeof name === 'string' && name) found.push(name);
      Object.values(value).forEach(collect);
    }
  };
  for (const file of fs.readdirSync(dir)) {
    if (file !== 'atlas.json' && !/^[a-z0-9]+-(city|interior|dungeon)\.json$/.test(file)) continue;
    try {
      collect(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8')));
    } catch {
      // not a plan the app can read
    }
  }
  return found;
}

// Every name that is already someone's or somewhere's, hidden pages included. It never leaves
// the server: not even the AI is told why a name was left out.
export function taken({ campaign, owner }: Place): Set<string> {
  const names = [...new Set([campaign, owner])].flatMap(r => [
    // The file's name too: a page may have no heading
    ...getAllEntities(wikiFilesIn(r)).flatMap(e => [e.title, path.basename(e.relativePath, '.md').replace(/-/g, ' ')]),
    ...namesOnMaps(r),
  ]);
  return new Set([...names, ...readState(campaign).used].map(nameKey));
}

export const namesView = () => viewOf(placeNow());

function viewOf(place: Place): NamesView {
  const root = place.owner;
  const text = readIn(root, NAMES_FILE);
  const gone = taken(place);
  const { rules } = readState(root);
  return {
    groups: parseNames(text).map(g => ({
      title: g.title,
      kinds: Object.fromEntries(Object.entries(g.kinds).map(([k, names]) => [k, names.filter(n => !gone.has(nameKey(n)))]).filter(([, names]) => names.length)),
    })),
    world: place.world,
    text: place.world === null ? text : null,
    older: rules !== null && rules !== rulesMark(root),
    vault: place.id,
  };
}

function requireOwner(vault?: string): Place {
  const place = placeNow(vault);
  if (place.world !== null) throw new CampaignError('These names are the world’s: open the world to change them.', 409);
  return place;
}

// `base` is the file as the DM opened it: names added meanwhile are never lost
export function saveNames(text: string, base: string, vault?: string): NamesView {
  const place = requireOwner(vault);
  const root = place.owner;
  if (text.length > MAX_TEXT) throw new CampaignError('The list of names is too long.', 400);
  if (readIn(root, NAMES_FILE) !== base) throw new CampaignError('The names changed meanwhile: reload the page.', 409);
  writeFileAtomic(path.join(root, NAMES_FILE), text);
  return viewOf(place);
}

// What the model answers: the kinds under shorter names
export interface NamesIdea {
  title: string;
  women: string[];
  men: string[];
  anyone: string[];
  places: string[];
  districts: string[];
  shops: string[];
}
const FIELDS: Record<NameKind, keyof Omit<NamesIdea, 'title'>> = { Women: 'women', Men: 'men', Anyone: 'anyone', Places: 'places', Districts: 'districts', 'Inns and shops': 'shops' };

export const languageOf = (root: string) => getField(readIn(root, 'raw/world-bible.md'), 'Campaign', 'Output language') || 'the language of the naming conventions';

type Filled = NamesView & { added: number };
const running = new Map<string, Promise<Filled>>();

async function runFill(model: StudioModel, place: Place): Promise<Filled> {
  const root = place.owner;
  const rules = conventions(root);
  if (!rules) throw new CampaignError('Write the naming conventions first, and approve the step.', 409);
  const mark = rulesMark(root);
  // A damaged file stops here, before the AI is paid
  readState(root);
  const geography = getSections(readIn(root, 'raw/world-bible.md'), ['Basic Geography'])['Basic Geography'].trim();
  const stock = parseNames(readIn(root, NAMES_FILE));
  const ideas = await model.proposeNames(NAMES_SYSTEM, [
    `# Output language\n${languageOf(root)}`,
    `# Naming conventions\n${rules}`,
    geography && `# Geography\n${geography}`,
    `# Groups already in the stock\n${stock.map(g => g.title).join('\n') || '(none)'}`,
    `# Names already in the stock: give others\n${stock.flatMap(g => Object.values(g.kinds).flat()).join('\n') || '(none)'}`,
  ].filter(Boolean).join('\n\n'), false);
  const gone = taken(place);
  const groups = ideas.map(idea => ({
    title: idea.title,
    kinds: Object.fromEntries(NAME_KINDS.map(k => [k, idea[FIELDS[k]].map(cleanName).filter(n => n && !gone.has(nameKey(n)))])),
  }));
  // Read again: the DM may have saved a correction while the AI was writing
  const { text, added } = addNames(readIn(root, NAMES_FILE), groups);
  if (!added) throw new CampaignError('The AI gave no new name: try again.', 502);
  writeFileAtomic(path.join(root, NAMES_FILE), text);
  saveState(root, { ...readState(root), rules: mark });
  return { ...viewOf(place), added };
}

// Saved at once, so that nothing paid for is lost. One at a time for a vault.
export function fillNames(model: StudioModel, vault?: string): Promise<Filled> {
  const place = requireOwner(vault);
  const fill = running.get(place.owner) ?? runFill(model, place).finally(() => running.delete(place.owner));
  running.set(place.owner, fill);
  return fill;
}

export function markUsed(name: string, vault?: string): void {
  const root = placeNow(vault).campaign;
  const state = readState(root);
  // As the DM wrote it, however long
  const clean = name.replace(/\s+/g, ' ').trim();
  if (!nameKey(clean) || clean.length > 1000) throw new CampaignError('Send the name to use.', 400);
  if (!state.used.some(n => nameKey(n) === nameKey(clean))) saveState(root, { ...state, used: [...state.used, clean] });
}

// Names made to measure, at the table. `before`: those it just gave.
export async function askNames(model: StudioModel, input: { request: string; group: string; kind: string; before: string[] }, vault?: string): Promise<string[]> {
  const request = input.request.trim().slice(0, MAX_REQUEST);
  if (!request) throw new CampaignError('Say who or what the name is for.', 400);
  const place = placeNow(vault);
  const root = place.owner;
  readState(place.campaign);
  const ideas = await model.proposeNames(NAMES_ASK_SYSTEM, [
    `# Output language\n${languageOf(root)}`,
    `# Naming conventions\n${conventions(root) || '(none: choose names that fit the request)'}`,
    input.group && `# Group chosen\n${input.group}`,
    isNameKind(input.kind) && `# Kind chosen\n${input.kind}`,
    input.before.length > 0 && `# Names already given: give others\n${input.before.slice(0, 60).join('\n')}`,
    `# The DM asks for\n${request}`,
  ].filter(Boolean).join('\n\n'), true);
  const gone = new Set([...taken(place), ...input.before.map(nameKey)]);
  const names: string[] = [];
  for (const name of ideas.flatMap(idea => NAME_KINDS.flatMap(k => idea[FIELDS[k]])).map(cleanName)) {
    const key = nameKey(name);
    if (!key || gone.has(key)) continue;
    gone.add(key);
    names.push(name);
  }
  if (!names.length) throw new CampaignError('The AI gave no new name: try again.', 502);
  return names.slice(0, ASKED);
}
