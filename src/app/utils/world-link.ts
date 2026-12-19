import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { CampaignError } from './campaign-error';
import { getCampaignTitle } from './campaigns';
import { pageProblem } from './ingest-tools';
import { isReadable, playerView } from './player-view';
import { withClaudeConfig, WORLD_BIBLE, writeFileAtomic } from './studio-steps';
import { getCampaignRoot, WORLD_CAMPAIGNS, worldOf } from './vault';
import { wikiFilesIn } from './wiki';
import { Batch, isBatchIn, liveBatches } from './world-batches';
import { factsIn, ingestedHere, mapMark, markWritten, newsView, pageMark, readAnswers, WorldNewsView } from './world-news';
import { compareMaps, drawingOf, mapHash, MapWhy, takeMap } from './world-maps';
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
  // Of the other files, the pages and maps done: "<file> <path>", "<file> map:<id>"
  settled: string[];
  // The DM said, making the campaign, that nothing of it ever goes to the world
  alone?: boolean;
}

const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null);

export function readGiven(campaign: string): Given {
  const text = read(path.join(campaign, LINK_FILE));
  if (text === null) return { version: 1, maps: {}, drawings: {}, deviations: [], srd: [], facts: [], settled: [] };
  try {
    const { maps, drawings, deviations, srd, facts, settled, alone } = JSON.parse(text);
    if (maps && typeof maps === 'object' && Array.isArray(deviations)) {
      const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
      return { version: 1, maps, drawings: drawings && typeof drawings === 'object' ? drawings : {}, deviations: deviations.map(String), srd: list(srd), facts: list(facts), settled: list(settled), ...(alone ? { alone: true } : {}) };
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

type BatchPage = Batch['pages'][number];
const nameOf = (p: string) => path.posix.basename(p);
// The page before the facts, when it can be compared with the campaign's: not when it changed name
const beforeOf = (p: BatchPage) => (typeof p.before === 'string' && (!p.from || nameOf(p.from) === nameOf(p.path)) ? p.before : null);
// The page of the world a change is about: where it was written, or moved since
const findPage = (theirs: string[], p: BatchPage) => (theirs.includes(p.path) ? p.path : theirs.find(t => nameOf(t) === nameOf(p.path)));

// What facts changed and this campaign has not gone through yet: each page with the first
// change that waits, and the maps
function waitsFor(given: Given, batches: Batch[], theirs: string[] = []): { pages: Map<string, BatchPage>; keys: Set<string>; maps: Set<string> } {
  const left = batches.filter(b => !given.facts.includes(b.id));
  const open = left.flatMap(b => b.pages.filter(p => !given.settled.includes(pageMark(b, p))));
  const pages = new Map<string, BatchPage>();
  for (const p of open) {
    const rel = findPage(theirs, p);
    if (rel && !pages.has(rel)) pages.set(rel, p);
  }
  return {
    pages,
    // Renamed by hand in the world, a page is known by what it says
    keys: new Set(open.map(p => p.key)),
    maps: new Set(left.flatMap(b => b.maps.filter(m => !given.settled.includes(mapMark(b, m.id))).map(m => m.id))),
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

const pathsIn = (root: string) => wikiFilesIn(root).map(f => f.relativePath.split(path.sep).join('/'));

// A page of the world, when its text is this one, beside the campaign's. `own`: the
// campaign's pages at a path the world doesn't have.
function pageState({ campaign }: WorldLink, rel: string, text: string, own: string[], first = false): PageState {
  const there = fs.existsSync(path.join(campaign, 'wiki', rel));
  const here = there ? rel : own.find(p => nameOf(p) === nameOf(rel)) ?? rel;
  const mine = first ? null : read(path.join(campaign, 'wiki', here));
  const base = first ? null : read(path.join(campaign, BASE, rel)) ?? read(path.join(campaign, BASE, here));
  const key = keyOf(text);
  const state = (): PageState['state'] => {
    if (base !== null && keyOf(base) === key) return 'same';
    if (mine !== null && keyOf(mine) === key) return 'settled';
    if (!saysKnown(mine === null ? arriving(text) : onto(here, text, mine), mine !== null && isKnown(here, mine))) return 'odd';
    if (mine === null) return base === null ? 'new' : 'removed';
    if (base === null || keyOf(mine) !== keyOf(base)) return 'changed';
    return isKnown(here, mine) ? 'known' : 'follows';
  };
  return { path: rel, here, world: text, base, mine, state: state() };
}

function comparePages(l: WorldLink, first = false): PageState[] {
  const theirs = pathsIn(l.world);
  const waits = first ? null : waitsFor(readGiven(l.campaign), liveBatches(l.world), theirs);
  const own = first ? [] : pathsIn(l.campaign).filter(p => !theirs.includes(p));
  return theirs.map(rel => {
    const text = fs.readFileSync(path.join(l.world, 'wiki', rel), 'utf-8');
    const wait = waits?.pages.get(rel);
    // Until its facts are answered, the world's page is the one before them
    const before = wait ? beforeOf(wait) : null;
    const then = pageState(l, rel, before ?? text, own, first);
    const quiet = then.state === 'same' || then.state === 'settled';
    const holds = wait ? before === null || quiet || then.state === 'odd' : waits?.keys.has(pageKey(text)) && !quiet;
    return holds ? { ...then, state: 'waits' } : then;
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
// `title`: the line has the page's title alone, since the world's may tell of facts not here.
function indexWith(mine: string, world: string, slug: string, replace: boolean, title: string | null): string {
  const theirs = world.split('\n');
  const from = ownLine(theirs, slug);
  if (from === -1) return mine;
  const line = title === null ? theirs[from] : `- [[${slug}|${title}]]`;
  const lines = mine.split('\n');
  const old = ownLine(lines, slug);
  if (old !== -1) return replace && title === null ? lines.with(old, line).join('\n') : mine;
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
  const theirs = pathsIn(l.world);
  const titleOnly = (p: string) => {
    const rel = theirs.includes(p) ? p : theirs.find(t => nameOf(t) === nameOf(p));
    const base = rel ? read(path.join(l.campaign, BASE, rel)) : null;
    return rel && base !== null && pageKey(base) !== pageKey(fs.readFileSync(path.join(l.world, 'wiki', rel), 'utf-8')) ? /^# (.+)$/m.exec(base)?.[1].trim() ?? path.basename(p, '.md') : null;
  };
  const next = paths.reduce((text, p) => indexWith(text, lf(world), path.basename(p, '.md'), replace, titleOnly(p)), lf(mine));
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

// Takes the campaign through what facts changed in the world, in the order they were brought.
// Returns the pages taken.
function goThroughFacts(l: WorldLink, start: Given, batches: Batch[], taken: string[]): Given {
  let given = start;
  const left = batches.filter(b => !given.facts.includes(b.id));
  if (!left.length) return given;
  const answers = readAnswers(l.campaign);
  const ingested = ingestedHere(l.campaign);
  const theirs = pathsIn(l.world);
  const own = pathsIn(l.campaign).filter(p => !theirs.includes(p));
  const take = (p: PageState) => {
    if (p.state === 'new' || p.state === 'follows') {
      takePage(l, p);
      taken.push(p.here);
    } else setBase(l, p);
  };
  // Nothing tells what is the DM's in the world's page: shown whole, for the DM to choose
  const askAbout = (p: PageState) => setBase(l, { ...p, world: '' });
  type Verdict = 'own' | 'ignored' | 'accepted' | 'mixed' | 'ask';
  const verdictOf = (b: Batch, some: { id: string }[]): Verdict => {
    if (!isBatchIn(l.world, b)) return 'ask';
    if (b.campaign === path.basename(l.campaign)) return 'own';
    if (given.alone) return 'ignored';
    const said = some.map(f => answers[f.id]?.answer);
    if (!said.length || said.some(a => a !== 'accept' && a !== 'ignore')) return 'ask';
    return said.every(a => a === 'accept') ? 'accepted' : said.every(a => a === 'ignore') ? 'ignored' : 'mixed';
  };
  const files = left.map(b => {
    const facts = factsIn(l.world, b);
    const accepted = facts.filter(f => answers[f.id]?.answer === 'accept').map(f => f.id);
    return { b, facts, accepted, verdict: verdictOf(b, facts), isWritten: accepted.every(id => ingested.has(id)) };
  });
  const quiet = (p: PageState) => ['same', 'settled', 'new', 'follows'].includes(p.state);

  // A page goes no further than the first file that waits
  const stopped = new Set<string>();
  files.forEach(({ b, verdict, accepted, isWritten }, at) => {
    const pageDone = (p: BatchPage): boolean => {
      const live = (t: string) => fs.readFileSync(path.join(l.world, 'wiki', t), 'utf-8');
      const found = findPage(theirs, p);
      const rel = found ?? theirs.find(t => pageKey(live(t)) === p.key);
      // Gone from the world since
      if (rel === undefined) return verdict !== 'ask';
      // 0.35.0 noted no text: the next file may say how this one left the page
      const later = files.slice(at + 1).flatMap(f => f.b.pages.filter(x => nameOf(x.path) === nameOf(p.path)).map(page => ({ page, verdict: f.verdict })));
      const after = p.after ?? (later[0] && beforeOf(later[0].page)) ?? null;
      const then = pageState(l, rel, after ?? live(rel), own);
      // Stopped, the last time, before noting it
      if (verdict !== 'ask' && after !== null && then.base !== null && pageKey(then.base) === pageKey(after)) return true;
      // First the world as it was before the facts: its corrections are asked about on their own
      const text = found === undefined ? null : beforeOf(p);
      if (text !== null) {
        const before = pageState(l, rel, text, own);
        // One that can't be read was corrected with the facts
        if (before.state !== 'odd') {
          if (!quiet(before)) return false;
          if (before.state !== 'same') take(before);
        }
      }
      if (verdict === 'ask') return false;
      const now = pageState(l, rel, after ?? live(rel), own);
      if (after === null) {
        if (later.some(x => x.verdict === 'ask')) return false;
        const isPure = verdict === 'own' || verdict === 'accepted' ? later.every(x => x.verdict === 'own' || x.verdict === 'accepted') : false;
        if (isPure && quiet(now)) {
          take(now);
          return true;
        }
        if (verdict !== 'own' && verdict !== 'ignored' && !isWritten) return false;
        // Only these facts were added to what this campaign last took, or the DM is asked
        const base = now.base === null ? null : pageKey(now.base);
        if (base === p.was && p.key === pageKey(now.world)) setBase(l, now);
        else if (now.state !== 'same') askAbout(now);
        return true;
      }
      if ((verdict === 'own' || verdict === 'accepted') && quiet(now)) take(now);
      else if (verdict === 'own' || verdict === 'ignored' || isWritten) setBase(l, now);
      else return false;
      return true;
    };
    for (const p of b.pages) {
      const [name, mark] = [nameOf(p.path), pageMark(b, p)];
      if (given.settled.includes(mark) || stopped.has(name)) continue;
      if (pageDone(p)) given = { ...given, settled: [...given.settled, mark] };
      else stopped.add(name);
    }
    if (accepted.length || verdict !== 'ask') saveGiven(l.campaign, given);
  });

  // A map comes whole, with all that was drawn on it: it waits for every fact that changed it
  const maps = files.flatMap(({ b, facts }) => b.maps.filter(m => !given.settled.includes(mapMark(b, m.id))).map(m => {
    const carriers = facts.filter(f => f.map === m.id);
    return { m, mark: mapMark(b, m.id), verdict: verdictOf(b, carriers.length ? carriers : facts) };
  }));
  for (const id of new Set(maps.map(x => x.m.id))) {
    const of = maps.filter(x => x.m.id === id);
    if (of.some(x => x.verdict === 'ask')) continue;
    let hash: string | null = given.maps[id] ?? null;
    let takes = false;
    let asks = false;
    for (const { m, verdict } of of) {
      if (verdict === 'own' && m.hash && m.drawing) given = { ...given, drawings: { ...given.drawings, [id]: m.drawing } };
      if (verdict === 'accepted') takes = true;
      else if (verdict === 'mixed') asks = true;
      else if (hash === m.was && !takes) hash = m.hash ?? (verdict === 'own' ? hash : mapHash(l.world, id));
      // Ignored, with a map accepted or corrected by the DM under it
      else if (verdict === 'ignored') asks = true;
    }
    // No map has an empty hash: the two are shown to the DM
    const next = asks ? '' : hash;
    given = { ...given, maps: next === null ? given.maps : { ...given.maps, [id]: next }, settled: [...given.settled, ...of.map(x => x.mark)] };
  }

  for (const { b, verdict, accepted, isWritten } of files) {
    const marks = [...b.pages.map(p => pageMark(b, p)), ...b.maps.map(m => mapMark(b, m.id))];
    // With no page in the world, an accepted fact is written here only by an ingest
    if (verdict === 'ask' || !marks.every(m => given.settled.includes(m)) || !(b.pages.length || verdict === 'own' || verdict === 'ignored' || isWritten)) continue;
    if (verdict !== 'own') markWritten(l.campaign, accepted);
    given = { ...given, facts: [...given.facts, b.id], settled: given.settled.filter(m => !marks.includes(m)) };
  }
  saveGiven(l.campaign, given);
  return given;
}

// Nothing of this campaign ever goes to the world
export const standAlone = (campaign: string) => saveGiven(campaign, { ...readGiven(campaign), alone: true });

// Takes from the world all that asks nothing of the DM. `first`: a campaign being made, where
// the template's own pages give way.
export function followWorld(l: WorldLink, first = false): { pages: string[]; maps: string[] } {
  checkWorld(l);
  let given = followRaw(l, readGiven(l.campaign));
  const batches = liveBatches(l.world);
  const pages: string[] = [];
  try {
    given = first ? { ...given, facts: batches.map(b => b.id) } : goThroughFacts(l, given, batches, pages);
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
      log(l, [...new Set(pages)].join(', '));
    }
  }
  const maps: string[] = [];
  const taken = (id: string): Given['drawings'] => {
    const drawing = drawingOf(l.campaign, id);
    return drawing === null ? given.drawings : { ...given.drawings, [id]: drawing };
  };
  for (const m of compareMaps(l.world, l.campaign, given.maps, waitsFor(given, batches).maps).maps) {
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
  return { pages: [...new Set(pages)], maps };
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
      base: p.base ? here(p.base) : null, mine: p.mine === null ? null : lf(p.mine), world: here(p.world),
    }];
  });
  const odd = all.filter(p => p.state === 'odd').map(p => `The top of the world's page ${p.path} can't be read safely, so it doesn't come here: correct its frontmatter in the world.`);
  const given = readGiven(l.campaign);
  const { maps, problems } = compareMaps(l.world, l.campaign, given.maps, waitsFor(given, liveBatches(l.world)).maps);
  return { changes: [...pages, ...maps.flatMap(({ id, name, state, stamp }): WorldChange[] => (state === 'changed' || state === 'removed' ? [{ kind: 'map', id, title: name, why: state, stamp }] : []))], problems: [...odd, ...problems], held: [...all, ...maps].filter(x => x.state === 'waits').length };
}

// The facts other groups brought, for a campaign that can have them
export const newsOf = (l: WorldLink): WorldNewsView => {
  const given = readGiven(l.campaign);
  if (given.alone) return { present: null, facts: [], writing: null };
  return newsView(l, { had: given.facts, settled: given.settled }, id => getCampaignTitle(path.join(path.dirname(l.world), WORLD_CAMPAIGNS, id), id));
};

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
  const m = compareMaps(l.world, l.campaign, given.maps, waitsFor(given, liveBatches(l.world)).maps).maps.find(x => x.id === id && (x.state === 'changed' || x.state === 'removed'));
  if (!m || m.stamp !== stamp) throw GONE();
  if (choice === 'world') takeMap(l.world, l.campaign, id, { what: `From the world ${l.title}`, before: 'Before taking the world’s', keepHistory: true });
  const drawing = choice === 'world' ? drawingOf(l.campaign, id) : null;
  saveGiven(l.campaign, { ...given, maps: { ...given.maps, [id]: m.hash }, drawings: drawing ? { ...given.drawings, [id]: drawing } : given.drawings });
}
