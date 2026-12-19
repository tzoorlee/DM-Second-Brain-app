import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { CampaignError } from './campaign-error';
import { pageProblem } from './ingest-tools';
import { isReadable, playerView } from './player-view';
import { withClaudeConfig, WORLD_BIBLE, writeFileAtomic } from './studio-steps';
import { wikiFilesIn } from './wiki';
import { compareMaps, MapWhy, takeMap } from './world-maps';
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
  // The world's deviations from the published canon, to tell the campaign's own from them
  deviations: string[];
}

const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null);

function readGiven(campaign: string): Given {
  const text = read(path.join(campaign, LINK_FILE));
  if (text === null) return { version: 1, maps: {}, deviations: [] };
  try {
    const { maps, deviations } = JSON.parse(text);
    if (maps && typeof maps === 'object' && Array.isArray(deviations)) return { version: 1, maps, deviations: deviations.map(String) };
  } catch {
    // below
  }
  throw new CampaignError(`${LINK_FILE} can't be read: fix it to follow the world again.`, 500);
}

// ---- Pages

// What play writes on every page: the campaign's, and no change of the text
const PLAY_FIELDS = ['pg_known', 'canon_status', 'first_seen', 'last_updated'];
const FRONT = /^---\n([\s\S]*?)\n---[ \t]*(?=\n|$)/;
const lf = (text: string) => text.replace(/\r\n/g, '\n');
const fieldOf = (line: string) => PLAY_FIELDS.find(f => new RegExp(`^${f}[ \\t]*:`).test(line));

const keyOf = (text: string) =>
  lf(text).replace(FRONT, (_, yaml: string) => `---\n${yaml.split('\n').filter(l => !fieldOf(l)).join('\n')}\n---`).trimEnd();

// The text with these play fields, whatever it said of them, each where it was
function withFields(text: string, fields: Record<string, string>): string {
  const clean = lf(text);
  const yaml = FRONT.exec(clean)?.[1];
  const left = { ...fields };
  const lines = (yaml ?? '').split('\n').flatMap(line => {
    const field = fieldOf(line);
    if (!line || (field && field in fields && !(field in left))) return [];
    if (!field || !(field in left)) return [line];
    const mine = left[field];
    delete left[field];
    return [mine];
  });
  const front = `---\n${[...lines, ...Object.values(left)].join('\n')}\n---`;
  return yaml === undefined ? `${front}\n\n${clean}` : clean.replace(FRONT, () => front);
}

// A page that can't be read is shown to nobody, so it opens to nobody either
const isKnown = (path: string, text: string | null) => text !== null && isReadable(text) && playerView(path, text) !== null;

const arriving = (world: string) => withFields(world, { pg_known: 'pg_known: false' });

// The world's text on a page the campaign has: what play wrote on it stays
function onto(path: string, world: string, mine: string): string {
  const fields: Record<string, string> = { pg_known: `pg_known: ${isKnown(path, mine)}` };
  for (const line of (FRONT.exec(lf(mine))?.[1] ?? '').split('\n')) {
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
  world: string;
  base: string | null;
  mine: string | null;
  state: 'same' | 'settled' | 'new' | 'follows' | PageWhy;
}

function comparePages({ world, campaign }: WorldLink): PageState[] {
  return wikiFilesIn(world).map(f => {
    const rel = f.relativePath.split(path.sep).join('/');
    const theirs = fs.readFileSync(f.absolutePath, 'utf-8');
    const [base, mine] = [read(path.join(campaign, BASE, rel)), read(path.join(campaign, 'wiki', rel))];
    const key = keyOf(theirs);
    const state = (): PageState['state'] => {
      if (base !== null && keyOf(base) === key) return 'same';
      if (mine === null) return base === null ? 'new' : 'removed';
      if (keyOf(mine) === key) return 'settled';
      if (base === null || keyOf(mine) !== keyOf(base)) return 'changed';
      return isKnown(rel, mine) ? 'known' : 'follows';
    };
    return { path: rel, world: theirs, base, mine, state: state() };
  });
}

const titleOf = (p: PageState) => /^# (.+)$/m.exec(p.world)?.[1].trim() ?? path.basename(p.path, '.md');
const setBase = (l: WorldLink, p: PageState) => writeFileAtomic(path.join(l.campaign, BASE, p.path), p.world);

// The page first, then its base: stopped between the two, the next look finds them equal
function takePage(l: WorldLink, p: PageState): void {
  writeFileAtomic(path.join(l.campaign, 'wiki', p.path), p.mine === null || p.state === 'new' ? arriving(p.world) : onto(p.path, p.world, p.mine));
  setBase(l, p);
}

// ---- The index and the log, each vault's own

const lineFor = (slug: string) => new RegExp(`^.*\\[\\[(?:[^\\]|#]*/)?${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\.md)?[\\]|#].*$`, 'mi');

// The world's line for a page goes under the same heading here. One already here stays,
// unless `replace`.
function indexWith(mine: string, world: string, slug: string, replace: boolean): string {
  const line = lineFor(slug).exec(world)?.[0];
  if (!line) return mine;
  if (lineFor(slug).test(mine)) return replace ? mine.replace(lineFor(slug), () => line) : mine;
  const heading = world.slice(0, world.indexOf(line)).split('\n').reverse().find(l => l.startsWith('## ')) ?? '## World';
  const lines = mine.split('\n');
  const at = lines.findIndex(l => l.trim() === heading.trim());
  if (at === -1) return `${mine.trimEnd()}\n\n${heading}\n\n${line}\n`;
  let end = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  if (end === -1) end = lines.length;
  // "_(none yet)_" gives way to the first page
  const kept = lines.slice(at + 1, end).filter(l => l.trim() && !/^_\(.*\)_$/.test(l.trim()));
  return [...lines.slice(0, at + 1), '', ...kept, line, '', ...lines.slice(end)].join('\n').trimEnd() + '\n';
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

// Copies what differs. With `prune`, what is not in the world goes.
function mirror(from: string, to: string, prune: boolean): void {
  if (!fs.existsSync(from)) {
    if (prune) fs.rmSync(to, { recursive: true, force: true });
    return;
  }
  const files = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String) : []).filter(f => fs.statSync(path.join(dir, f), { throwIfNoEntry: false })?.isFile());
  const theirs = files(from);
  for (const f of theirs) {
    const bytes = fs.readFileSync(path.join(from, f));
    const target = path.join(to, f);
    if (!fs.existsSync(target) || !fs.readFileSync(target).equals(bytes)) writeFileAtomic(target, bytes);
  }
  if (prune) for (const f of files(to)) if (!theirs.includes(f)) fs.rmSync(path.join(to, f), { force: true });
}

// Where the world's design is in a campaign: reference, not design waiting to be ingested
export const WORLD_SETTING = 'raw/setting/world';

function followRaw(l: WorldLink, given: Given): Given {
  const file = path.join(l.campaign, WORLD_BIBLE);
  const [mine, world] = [read(file) ?? '# World Bible\n\n', read(path.join(l.world, WORLD_BIBLE)) ?? ''];
  const next = followBible(mine, world, given.deviations);
  const edition = (text: string) => getField(text, 'Campaign', 'Rules edition');
  // The files of another edition don't stay beside the new ones
  mirror(path.join(l.world, 'raw/srd'), path.join(l.campaign, 'raw/srd'), edition(mine) !== edition(next));
  mirror(path.join(l.world, 'raw/worldbuilding'), path.join(l.campaign, WORLD_SETTING, 'worldbuilding'), true);
  mirror(path.join(l.world, 'raw/setting'), path.join(l.campaign, WORLD_SETTING, 'setting'), true);
  if (next !== mine) writeFileAtomic(file, next);
  const claude = path.join(l.campaign, 'CLAUDE.md');
  const rules = read(claude);
  if (rules !== null && withClaudeConfig(rules, next) !== rules) writeFileAtomic(claude, withClaudeConfig(rules, next));
  return { ...given, deviations: listDeviations(world) };
}

// ---- What the app does with them

const saveGiven = (campaign: string, given: Given) => writeFileAtomic(path.join(campaign, LINK_FILE), JSON.stringify(given, null, 2) + '\n');

// Takes from the world all that asks nothing of the DM. `first`: a campaign being made, where
// the template's own pages give way.
export function followWorld(l: WorldLink, first = false): { pages: string[]; maps: string[] } {
  let given = followRaw(l, readGiven(l.campaign));
  const pages: string[] = [];
  for (const p of comparePages(l)) {
    if (p.state === 'settled') setBase(l, p);
    else if (first ? p.state !== 'same' : p.state === 'new' || p.state === 'follows') {
      takePage(l, first ? { ...p, mine: null } : p);
      pages.push(p.path);
    }
  }
  const maps: string[] = [];
  for (const m of compareMaps(l.world, l.campaign, given.maps).maps) {
    if (m.state === 'new' || m.state === 'follows') {
      takeMap(l.world, l.campaign, m.id, l.title, false);
      maps.push(m.name);
    } else if (m.state !== 'settled') continue;
    given = { ...given, maps: { ...given.maps, [m.id]: m.hash } };
  }
  const was = read(path.join(l.campaign, LINK_FILE));
  if (was !== JSON.stringify(given, null, 2) + '\n') saveGiven(l.campaign, given);
  if (first) {
    const index = read(path.join(l.world, 'wiki', 'index.md'));
    const own = /^# .*$/m.exec(read(path.join(l.campaign, 'wiki', 'index.md')) ?? '')?.[0];
    if (index !== null) writeFileAtomic(path.join(l.campaign, 'wiki', 'index.md'), own ? index.replace(/^# .*$/m, () => own) : index);
    log(l, `${pages.length} pages, ${maps.length} maps`);
  } else if (pages.length) {
    updateIndex(l, pages);
    log(l, pages.join(', '));
  }
  return { pages, maps };
}

// Something the world changed that only the DM can settle
export type WorldChange =
  | { kind: 'page'; id: string; title: string; why: PageWhy; stamp: string; known: boolean; base: string | null; mine: string | null; world: string }
  | { kind: 'map'; id: string; title: string; why: MapWhy; stamp: string };

const sha = (...texts: (string | null)[]) => crypto.createHash('sha256').update(JSON.stringify(texts)).digest('hex');
const isOpen = (state: string): state is PageWhy => ['known', 'changed', 'removed'].includes(state);

export function worldChanges(l: WorldLink): { changes: WorldChange[]; problems: string[] } {
  const pages = comparePages(l).flatMap((p): WorldChange[] => {
    if (!isOpen(p.state)) return [];
    // Shown as they would be here, so that what play wrote is no difference
    const here = (text: string) => (p.mine === null ? arriving(text) : onto(p.path, text, p.mine));
    return [{
      kind: 'page', id: p.path, title: titleOf(p), why: p.state, stamp: sha(p.world, p.mine), known: isKnown(p.path, p.mine),
      base: p.base === null ? null : here(p.base), mine: p.mine === null ? null : lf(p.mine), world: here(p.world),
    }];
  });
  const { maps, problems } = compareMaps(l.world, l.campaign, readGiven(l.campaign).maps);
  return { changes: [...pages, ...maps.flatMap(({ id, name, state, stamp }): WorldChange[] => (state === 'changed' || state === 'removed' ? [{ kind: 'map', id, title: name, why: state, stamp }] : []))], problems };
}

const GONE = () => new CampaignError('This changed meanwhile: look at it again.', 409);

// mine: what is here stays until the world's changes again. world: the world's takes its
// place. A page can also be written by hand, as `text`.
export function settlePage(l: WorldLink, id: string, stamp: string, choice: 'mine' | 'world' | { text: string }): void {
  const p = comparePages(l).find(x => x.path === id && isOpen(x.state));
  if (!p || sha(p.world, p.mine) !== stamp) throw GONE();
  if (choice === 'mine') return setBase(l, p);
  if (choice === 'world') takePage(l, p);
  else {
    const problem = choice.text.trim() ? pageProblem(p.path, choice.text) : 'The page is empty.';
    if (problem) throw new CampaignError(problem, 400);
    // Only true or false: the app would show players a page with any other value
    if (typeof matter(choice.text, {}).data.pg_known !== 'boolean') throw new CampaignError('Say pg_known: true or false at the top of the page.', 400);
    writeFileAtomic(path.join(l.campaign, 'wiki', p.path), choice.text.trimEnd() + '\n');
    setBase(l, p);
  }
  updateIndex(l, [p.path], choice === 'world');
  log(l, p.path);
}

export function settleMap(l: WorldLink, id: string, stamp: string, choice: 'mine' | 'world'): void {
  const given = readGiven(l.campaign);
  const m = compareMaps(l.world, l.campaign, given.maps).maps.find(x => x.id === id && (x.state === 'changed' || x.state === 'removed'));
  if (!m || m.stamp !== stamp) throw GONE();
  if (choice === 'world') takeMap(l.world, l.campaign, id, l.title, true);
  saveGiven(l.campaign, { ...given, maps: { ...given.maps, [id]: m.hash } });
}
