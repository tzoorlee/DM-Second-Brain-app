import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { CampaignError } from './campaign-error';
import { getCampaignTitle } from './campaigns';
import { isSourceIngested } from './ingest-sources';
import { pageProblem } from './ingest-tools';
import { isReadable, playerView } from './player-view';
import { withClaudeConfig, WORLD_BIBLE, writeFileAtomic } from './studio-steps';
import { getCampaignRoot, worldOf } from './vault';
import { wikiFilesIn } from './wiki';
import { Batch, readBatches } from './world-batches';
import { compareMaps, drawingOf, MapWhy, takeMap } from './world-maps';
import { addDeviation, getField, getSections, listDeviations, removeSections, replaceSections, setField, WORLD_BIBLE_HEADINGS } from './worldbible';

// A campaign follows its world. For each page the campaign keeps, in BASE, the world's text it
// last took or answered: if the world's differs from it, the world changed; if the campaign's
// does, the campaign did. All is DM only. The world's folder is only read.

const DIR = '.dm-second-brain';
const BASE = `${DIR}/world/wiki`;
export const LINK_FILE = `${DIR}/world.json`;

export interface WorldLink {
  world: string;
  campaign: string;
  // The world's name
  title: string;
}

interface Given {
  version: 1;
  maps: Record<string, string>;
  // The drawing of each map as last taken from the world: another one was made here
  drawings: Record<string, string>;
  // The world's deviations from the published canon, to tell the campaign's own from them
  deviations: string[];
  // The files of raw/srd that came from the world: the campaign's own are never removed
  srd: string[];
  // The files of facts already in the pages here (world-batches.ts), by source id
  facts: string[];
  // The DM said, making the campaign, that nothing of it ever goes to the world
  alone?: boolean;
}

const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null);

export function readGiven(campaign: string): Given {
  const text = read(path.join(campaign, LINK_FILE));
  if (text === null) return { version: 1, maps: {}, drawings: {}, deviations: [], srd: [], facts: [] };
  try {
    const { maps, drawings, deviations, srd, facts, alone } = JSON.parse(text);
    if (maps && typeof maps === 'object' && Array.isArray(deviations)) {
      const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
      return { version: 1, maps, drawings: drawings && typeof drawings === 'object' ? drawings : {}, deviations: deviations.map(String), srd: list(srd), facts: list(facts), ...(alone ? { alone: true } : {}) };
    }
  } catch {
    // below
  }
  throw new CampaignError(`${LINK_FILE} can't be read: fix it to follow the world again.`, 500);
}

// The open campaign with its world, or null when it has none
export function openWorld(): { link: WorldLink; alone: boolean } | null {
  const campaign = getCampaignRoot();
  const world = worldOf();
  if (!world) return null;
  return { link: { world: world.root, campaign, title: getCampaignTitle(world.root, world.id) }, alone: readGiven(campaign).alone === true };
}

// Pages and maps another group's facts changed wait here for the DM's answer to them
function waitsFor(l: WorldLink, given: Given, batches: Batch[]): { pages: Set<string>; keys: Set<string>; maps: Set<string> } {
  const others = batches.filter(b => b.campaign !== path.basename(l.campaign) && !given.facts.includes(b.id));
  const pages = others.flatMap(b => b.pages);
  return {
    pages: new Set(pages.map(p => path.posix.basename(p.path))),
    // Renamed by hand in the world, a page is known by what it says
    keys: new Set(pages.map(p => p.key)),
    maps: new Set(others.flatMap(b => b.maps.map(m => m.id))),
  };
}

// Half a world (a folder renamed, or not synced yet) would empty the campaign's copy of it
export function checkWorld(l: WorldLink): void {
  if (!fs.existsSync(path.join(l.world, 'wiki')) || !read(path.join(l.world, WORLD_BIBLE))?.trim()) {
    throw new CampaignError(`the wiki or ${WORLD_BIBLE} of "${l.title}" is missing. This campaign stays as it is.`, 409);
  }
}

// ---- Pages

// What play writes on every page: the campaign's, and no change of the text
const PLAY_FIELDS = ['pg_known', 'canon_status', 'first_seen', 'last_updated'];
const FRONT = /^---[ \t]*\n((?:[\s\S]*?\n)?)---[ \t]*(?=\n|$)/;
const lf = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const fieldOf = (line: string) => PLAY_FIELDS.find(f => new RegExp(`^${f}[ \\t]*:`).test(line));

// The lines of the frontmatter, a field with the lines its value goes on to
function fieldsIn(yaml: string): string[] {
  const all: string[] = [];
  for (const line of yaml.replace(/\n$/, '').split('\n')) {
    if (all.length && fieldOf(all[all.length - 1]) && /^\s*(\s\S.*|#.*)?$/.test(line)) all[all.length - 1] += `\n${line}`;
    else all.push(line);
  }
  return all;
}

// What a page says, whatever play wrote on it. Frontmatter with nothing else is none.
const keyOf = (text: string): string => {
  const clean = lf(text);
  const yaml = FRONT.exec(clean)?.[1];
  if (yaml === undefined) return clean.trim();
  const body = clean.replace(FRONT, '').trim();
  const rest = fieldsIn(yaml).filter(f => f.trim() && !fieldOf(f));
  return rest.length ? `---\n${rest.join('\n')}\n---\n${body}` : body;
};

// The same for any two texts that differ only in what play writes
export const pageKey = (text: string) => sha(keyOf(text));

// The text with these play fields, whatever it said of them, each where it was
function withFields(text: string, fields: Record<string, string>): string {
  const clean = lf(text);
  const yaml = FRONT.exec(clean)?.[1];
  const left = { ...fields };
  const lines = (yaml ? fieldsIn(yaml) : []).flatMap(line => {
    const field = fieldOf(line);
    if (!field || !(field in fields)) return [line];
    if (!(field in left)) return [];
    const mine = left[field];
    delete left[field];
    return [mine];
  });
  const front = `---\n${[...lines, ...Object.values(left)].join('\n')}\n---`;
  return yaml === undefined ? `${front}\n\n${clean}` : clean.replace(FRONT, () => front);
}

// Whether the app reads the page as it was meant: the players see one whose pg_known is
// anything but false, and frontmatter can be written in more ways than withFields knows
function saysKnown(text: string, known: boolean): boolean {
  try {
    return matter(text, {}).data.pg_known === known;
  } catch {
    return false;
  }
}

// A page that can't be read is shown to nobody, so it opens to nobody either
const isKnown = (path: string, text: string | null) => text !== null && isReadable(text) && playerView(path, text) !== null;

const arriving = (world: string) => withFields(world, { pg_known: 'pg_known: false' });

// The world's text on a page the campaign has: what play wrote on it stays
function onto(path: string, world: string, mine: string): string {
  const fields: Record<string, string> = { pg_known: `pg_known: ${isKnown(path, mine)}` };
  for (const line of fieldsIn(FRONT.exec(lf(mine))?.[1] ?? '')) {
    const field = fieldOf(line);
    if (field && field !== 'pg_known') fields[field] = line;
  }
  return withFields(world, fields);
}

// known: the players read the page, which never changed here. changed: it did, in play or by
// hand. removed: it was deleted here.
export type PageWhy = 'known' | 'changed' | 'removed';

interface PageState {
  path: string;
  // Where the page is in the campaign: a page moved, here or in the world, is the same page,
  // as links and maps find it by its file name
  here: string;
  world: string;
  base: string | null;
  mine: string | null;
  // waits: another group's facts changed it. odd: what would arrive could not be trusted to be hidden, or can't be read
  state: 'same' | 'settled' | 'new' | 'follows' | 'odd' | 'waits' | PageWhy;
}

function comparePages(l: WorldLink, first = false): PageState[] {
  const { world, campaign } = l;
  const waits = first ? null : waitsFor(l, readGiven(campaign), readBatches(world));
  const pathsIn = (root: string) => wikiFilesIn(root).map(f => f.relativePath.split(path.sep).join('/'));
  const theirs = pathsIn(world);
  const own = first ? [] : pathsIn(campaign).filter(p => !theirs.includes(p));
  return theirs.map(rel => {
    const text = fs.readFileSync(path.join(world, 'wiki', rel), 'utf-8');
    const there = fs.existsSync(path.join(campaign, 'wiki', rel));
    const here = there ? rel : own.find(p => path.posix.basename(p) === path.posix.basename(rel)) ?? rel;
    const mine = first ? null : read(path.join(campaign, 'wiki', here));
    const base = first ? null : read(path.join(campaign, BASE, rel)) ?? read(path.join(campaign, BASE, here));
    const key = keyOf(text);
    const state = (): PageState['state'] => {
      if (base !== null && keyOf(base) === key) return 'same';
      if (mine !== null && keyOf(mine) === key) return 'settled';
      if (waits?.pages.has(path.posix.basename(rel)) || waits?.keys.has(pageKey(text))) return 'waits';
      if (!saysKnown(mine === null ? arriving(text) : onto(here, text, mine), mine !== null && isKnown(here, mine))) return 'odd';
      if (mine === null) return base === null ? 'new' : 'removed';
      if (base === null || keyOf(mine) !== keyOf(base)) return 'changed';
      return isKnown(here, mine) ? 'known' : 'follows';
    };
    return { path: rel, here, world: text, base, mine, state: state() };
  });
}

const titleOf = (p: PageState) => /^# (.+)$/m.exec(p.world)?.[1].trim() ?? path.basename(p.path, '.md');
const setBase = (l: WorldLink, p: PageState) => writeFileAtomic(path.join(l.campaign, BASE, p.path), p.world);

// The page first, then its base: stopped between the two, the next look finds them equal
function takePage(l: WorldLink, p: PageState): void {
  writeFileAtomic(path.join(l.campaign, 'wiki', p.here), p.mine === null ? arriving(p.world) : onto(p.here, p.world, p.mine));
  setBase(l, p);
}

// ---- The index and the log, each vault's own

// A page's own line is the one whose first link is the page: others may mention it
const ownLine = (lines: string[], slug: string) =>
  lines.findIndex(l => {
    const link = /\[\[([^\]|#]+)/.exec(l)?.[1].trim().replace(/\.md$/, '');
    return link !== undefined && path.posix.basename(link).toLowerCase() === slug.toLowerCase();
  });

// The world's line for a page goes under the same heading here. One already here stays,
// unless `replace`.
function indexWith(mine: string, world: string, slug: string, replace: boolean): string {
  const theirs = world.split('\n');
  const from = ownLine(theirs, slug);
  if (from === -1) return mine;
  const line = theirs[from];
  const lines = mine.split('\n');
  const old = ownLine(lines, slug);
  if (old !== -1) return replace ? lines.with(old, line).join('\n') : mine;
  const heading = theirs.slice(0, from).reverse().find(l => l.startsWith('## ')) ?? '## World';
  const at = lines.findIndex(l => l.trim() === heading.trim());
  if (at === -1) return `${mine.trimEnd()}\n\n${heading}\n\n${line}\n`;
  let end = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  if (end === -1) end = lines.length;
  const body = lines.slice(at + 1, end).join('\n').trimEnd();
  // "_(none yet)_" gives way to the first page
  const kept = /^\s*(_\(.*\)_)?$/.test(body) ? '' : body;
  return [...lines.slice(0, at + 1), kept, line, '', ...lines.slice(end)].join('\n').trimEnd() + '\n';
}

function updateIndex(l: WorldLink, paths: string[], replace = false): void {
  const file = path.join(l.campaign, 'wiki', 'index.md');
  const [mine, world] = [read(file), read(path.join(l.world, 'wiki', 'index.md'))];
  if (mine === null || world === null) return;
  const next = paths.reduce((text, p) => indexWith(text, lf(world), path.basename(p, '.md'), replace), lf(mine));
  if (next !== lf(mine)) writeFileAtomic(file, next);
}

function log(l: WorldLink, what: string): void {
  const file = path.join(l.campaign, 'wiki', 'log.md');
  writeFileAtomic(file, `${(read(file) ?? '# Log\n').replace(/\n*$/, '\n\n')}## [world] update — from the world "${l.title}": ${what}\n`);
}

// ---- The world bible, the SRD and the world's design

const OWN_SECTIONS: readonly string[] = ['Campaign', 'Campaign Hook', 'Campaign Truths'];

// The campaign's world bible with the world's sections, language and rules edition. The
// campaign's own deviations stay, after the world's.
export function followBible(mine: string, world: string, given: string[]): string {
  const headings = WORLD_BIBLE_HEADINGS.filter(h => !OWN_SECTIONS.includes(h));
  const present = headings.filter(h => new RegExp(`^## ${h.replace(/[()]/g, '\\$&')}[ \\t]*$`, 'm').test(lf(world)));
  const theirs = listDeviations(world);
  const own = listDeviations(mine).filter(d => !given.includes(d) && !theirs.includes(d));
  let next = replaceSections(removeSections(mine, headings.filter(h => !present.includes(h))), getSections(world, [...present]));
  for (const d of own) next = addDeviation(next, d);
  for (const label of ['Output language', 'Rules edition']) {
    const value = getField(world, 'Campaign', label);
    if (value !== null && getField(next, 'Campaign', label) !== value) next = setField(next, 'Campaign', label, value);
  }
  return next;
}

const filesIn = (dir: string) =>
  (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String) : []).filter(f => fs.statSync(path.join(dir, f), { throwIfNoEntry: false })?.isFile());

// Copies what differs, and removes those of `given` the world no longer has. Returns its files.
function mirror(from: string, to: string, given: string[]): string[] {
  const theirs = filesIn(from);
  for (const f of theirs) {
    const bytes = fs.readFileSync(path.join(from, f));
    const target = path.join(to, f);
    if (!fs.existsSync(target) || !fs.readFileSync(target).equals(bytes)) writeFileAtomic(target, bytes);
  }
  const here = filesIn(to);
  for (const f of given) if (here.includes(f) && !theirs.includes(f)) fs.rmSync(path.join(to, f), { force: true });
  return theirs;
}

// Where the world's design is in a campaign: reference, not design waiting to be ingested
export const WORLD_SETTING = 'raw/setting/world';

function followRaw(l: WorldLink, given: Given): Given {
  const file = path.join(l.campaign, WORLD_BIBLE);
  const [mine, world] = [read(file) ?? '# World Bible\n\n', read(path.join(l.world, WORLD_BIBLE)) ?? ''];
  const next = followBible(mine, world, given.deviations);
  const srd = mirror(path.join(l.world, 'raw/srd'), path.join(l.campaign, 'raw/srd'), given.srd);
  for (const [from, to] of [['raw/worldbuilding', 'worldbuilding'], ['raw/setting', 'setting']]) {
    const target = path.join(l.campaign, WORLD_SETTING, to);
    mirror(path.join(l.world, from), target, filesIn(target));
  }
  if (next !== mine) writeFileAtomic(file, next);
  const claude = path.join(l.campaign, 'CLAUDE.md');
  const rules = read(claude);
  if (rules !== null && withClaudeConfig(rules, next) !== rules) writeFileAtomic(claude, withClaudeConfig(rules, next));
  return { ...given, deviations: listDeviations(world), srd };
}

// ---- What the app does with them

const saveGiven = (campaign: string, given: Given) => writeFileAtomic(path.join(campaign, LINK_FILE), JSON.stringify(given, null, 2) + '\n');

// The facts this campaign brought are in its pages already: what the world wrote from them is
// no news here. A correction of the DM's, before or after, still is.
function settleOwn(l: WorldLink, given: Given, batches: Batch[]): Given {
  const own = batches.filter(b => b.campaign === path.basename(l.campaign) && !given.facts.includes(b.id) && isSourceIngested(b.id, l.world));
  if (!own.length) return given;
  for (const p of comparePages(l)) {
    if (!isOpen(p.state)) continue;
    // From what this campaign last took, through what each of its files changed
    let key = p.base === null ? null : pageKey(p.base);
    for (const x of own.flatMap(b => b.pages)) if (x.path === p.path && x.was === key) key = x.key;
    if (key === pageKey(p.world)) setBase(l, p);
  }
  const maps = { ...given.maps };
  const drawings = { ...given.drawings };
  for (const m of own.flatMap(b => b.maps)) {
    if (m.hash && (maps[m.id] ?? null) === m.was) maps[m.id] = m.hash;
    if (m.hash && m.drawing) drawings[m.id] = m.drawing;
  }
  return { ...given, maps, drawings, facts: [...given.facts, ...own.map(b => b.id)] };
}

// Nothing of this campaign ever goes to the world
export const standAlone = (campaign: string) => saveGiven(campaign, { ...readGiven(campaign), alone: true });

// Takes from the world all that asks nothing of the DM. `first`: a campaign being made, where
// the template's own pages give way.
export function followWorld(l: WorldLink, first = false): { pages: string[]; maps: string[] } {
  checkWorld(l);
  let given = followRaw(l, readGiven(l.campaign));
  const batches = readBatches(l.world);
  given = first ? { ...given, facts: batches.map(b => b.id) } : settleOwn(l, given, batches);
  const pages: string[] = [];
  try {
    for (const p of comparePages(l, first)) {
      if (p.state === 'settled') setBase(l, p);
      else if (p.state === 'new' || p.state === 'follows') {
        takePage(l, p);
        pages.push(p.here);
      }
    }
  } finally {
    // Pages taken count as the world's from now on: their lines are written even if one failed
    if (pages.length && !first) {
      updateIndex(l, pages);
      log(l, pages.join(', '));
    }
  }
  const maps: string[] = [];
  const taken = (id: string): Given['drawings'] => {
    const drawing = drawingOf(l.campaign, id);
    return drawing === null ? given.drawings : { ...given.drawings, [id]: drawing };
  };
  for (const m of compareMaps(l.world, l.campaign, given.maps, waitsFor(l, given, batches).maps).maps) {
    // Taken by a version that didn't note the drawing
    if (m.state === 'same' && !(m.id in given.drawings) && m.matches) given = { ...given, drawings: taken(m.id) };
    if (m.state === 'new' || m.state === 'follows') {
      takeMap(l.world, l.campaign, m.id, { what: `From the world ${l.title}`, before: '', keepHistory: false });
      maps.push(m.name);
    } else if (m.state !== 'settled') continue;
    given = { ...given, maps: { ...given.maps, [m.id]: m.hash }, drawings: taken(m.id) };
  }
  const was = read(path.join(l.campaign, LINK_FILE));
  if (was !== JSON.stringify(given, null, 2) + '\n') saveGiven(l.campaign, given);
  if (first) {
    const index = read(path.join(l.world, 'wiki', 'index.md'));
    const own = /^# .*$/m.exec(read(path.join(l.campaign, 'wiki', 'index.md')) ?? '')?.[0];
    if (index !== null) writeFileAtomic(path.join(l.campaign, 'wiki', 'index.md'), own ? index.replace(/^# .*$/m, () => own) : index);
    log(l, `${pages.length} pages, ${maps.length} maps`);
  }
  return { pages, maps };
}

// Something the world changed that only the DM can settle
export type WorldChange =
  | { kind: 'page'; id: string; title: string; why: PageWhy; stamp: string; known: boolean; base: string | null; mine: string | null; world: string }
  | { kind: 'map'; id: string; title: string; why: MapWhy; stamp: string };

const sha = (...texts: (string | null)[]) => crypto.createHash('sha256').update(JSON.stringify(texts)).digest('hex');
const isOpen = (state: string): state is PageWhy => ['known', 'changed', 'removed'].includes(state);

// `held`: pages and maps that wait for the facts of another group
export function worldChanges(l: WorldLink): { changes: WorldChange[]; problems: string[]; held: number } {
  checkWorld(l);
  const all = comparePages(l);
  const pages = all.flatMap((p): WorldChange[] => {
    if (!isOpen(p.state)) return [];
    // Shown as they would be here, so that what play wrote is no difference
    const here = (text: string) => (p.mine === null ? arriving(text) : onto(p.here, text, p.mine));
    return [{
      kind: 'page', id: p.path, title: titleOf(p), why: p.state, stamp: sha(p.world, p.mine), known: isKnown(p.here, p.mine),
      base: p.base === null ? null : here(p.base), mine: p.mine === null ? null : lf(p.mine), world: here(p.world),
    }];
  });
  const odd = all.filter(p => p.state === 'odd').map(p => `The top of the world's page ${p.path} can't be read safely, so it doesn't come here: correct its frontmatter in the world.`);
  const given = readGiven(l.campaign);
  const { maps, problems } = compareMaps(l.world, l.campaign, given.maps, waitsFor(l, given, readBatches(l.world)).maps);
  return { changes: [...pages, ...maps.flatMap(({ id, name, state, stamp }): WorldChange[] => (state === 'changed' || state === 'removed' ? [{ kind: 'map', id, title: name, why: state, stamp }] : []))], problems: [...odd, ...problems], held: [...all, ...maps].filter(x => x.state === 'waits').length };
}

const GONE = () => new CampaignError('This changed meanwhile: look at it again.', 409);

// mine: what is here stays until the world's changes again. world: the world's takes its
// place. A page can also be written by hand, as `text`.
export function settlePage(l: WorldLink, id: string, stamp: string, choice: 'mine' | 'world' | { text: string }): void {
  checkWorld(l);
  const p = comparePages(l).find(x => x.path === id && isOpen(x.state));
  if (!p || sha(p.world, p.mine) !== stamp) throw GONE();
  if (choice === 'mine') return setBase(l, p);
  if (choice === 'world') takePage(l, p);
  else {
    // The path is the page's own, whatever it is called
    const problem = choice.text.trim() ? pageProblem('lore/page.md', choice.text) : 'The page is empty.';
    if (problem) throw new CampaignError(problem, 400);
    // Only true or false: the app would show players a page with any other value
    if (typeof matter(choice.text, {}).data.pg_known !== 'boolean') throw new CampaignError('Say pg_known: true or false at the top of the page.', 400);
    writeFileAtomic(path.join(l.campaign, 'wiki', p.here), choice.text.trimEnd() + '\n');
    setBase(l, p);
  }
  updateIndex(l, [p.path], choice === 'world');
  log(l, p.here);
}

export function settleMap(l: WorldLink, id: string, stamp: string, choice: 'mine' | 'world'): void {
  const given = readGiven(l.campaign);
  const m = compareMaps(l.world, l.campaign, given.maps, waitsFor(l, given, readBatches(l.world)).maps).maps.find(x => x.id === id && (x.state === 'changed' || x.state === 'removed'));
  if (!m || m.stamp !== stamp) throw GONE();
  if (choice === 'world') takeMap(l.world, l.campaign, id, { what: `From the world ${l.title}`, before: 'Before taking the world’s', keepHistory: true });
  const drawing = choice === 'world' ? drawingOf(l.campaign, id) : null;
  saveGiven(l.campaign, { ...given, maps: { ...given.maps, [id]: m.hash }, drawings: drawing ? { ...given.drawings, [id]: drawing } : given.drawings });
}
