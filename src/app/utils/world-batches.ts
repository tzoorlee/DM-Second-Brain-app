import fs from 'fs';
import path from 'path';
import { CampaignError } from './campaign-error';
import { INGEST_DIR, isSourceIngested, openIngest, sourceFiles } from './ingest-sources';
import { writeFileAtomic } from './studio-steps';
import { getCampaignRoot, isValidCampaignId, WORLD_CAMPAIGNS } from './vault';
import { wikiFilesIn } from './wiki';
import { pageKey } from './world-link';
import { drawingOf, mapHash, readAtlasOf, takeMap } from './world-maps';

// The facts campaigns brought to a world: raw/facts/<campaign>-NN.md, one file each time, and
// what each file changed once ingested. The file's English labels are a format.

export const FACTS_DIR = 'raw/facts';
const RECORD = '.dm-second-brain/facts.json';

export interface SentFact {
  id: string;
  date: string;
  text: string;
  // World pages it is about, by file name
  pages: string[];
  // A map of the campaign that goes with it, whole
  map: string | null;
}

export function writeFactsFile(campaign: string, title: string, n: number, facts: SentFact[]): string {
  const parts = facts.map(f => [
    `## ${f.id}`,
    `- **Date**: ${f.date}`,
    ...(f.pages.length ? [`- **Pages**: ${f.pages.map(p => `[[${p}]]`).join(', ')}`] : []),
    ...(f.map ? [`- **Map**: ${f.map}`] : []),
    '',
    f.text,
  ].join('\n'));
  return `---\ntype: world-facts\ncampaign: ${JSON.stringify(campaign)}\n---\n\n# ${campaign === 'world' ? 'News' : 'Facts'} from ${title} (${n})\n\n${parts.join('\n\n')}\n`;
}

// The campaign a file came from, the ids of its facts and the maps that go with them
export function readFactsFile(text: string): { campaign: string; ids: string[]; maps: string[]; facts: SentFact[] } {
  const clean = text.replace(/\r\n/g, '\n');
  const facts = clean.split(/^(?=## f-[0-9a-f]+[ \t]*$)/m).slice(1).map((part): SentFact => {
    const [head, ...lines] = part.split('\n');
    const label = (name: string) => new RegExp(`^- \\*\\*${name}\\*\\*:[ \\t]*(.*)$`, 'm').exec(part)?.[1].trim() ?? '';
    return {
      id: head.slice(3).trim(), date: label('Date'), map: label('Map') || null,
      pages: [...label('Pages').matchAll(/\[\[([^\]|]+)/g)].map(m => m[1].trim()),
      text: lines.filter(l => !/^- \*\*(Date|Pages|Map)\*\*:/.test(l)).join('\n').trim(),
    };
  });
  return {
    facts,
    campaign: /^campaign: "(.*)"$/m.exec(text)?.[1] ?? '',
    ids: facts.map(f => f.id),
    maps: [...new Set(facts.flatMap(f => (f.map ? [f.map] : [])))],
  };
}

export interface FactsFile {
  // The source's id in the world's ingest
  id: string;
  n: number;
  ingested: boolean;
  facts: string[];
}

export const factsFileOf = (id: string) => `${FACTS_DIR}/${id.slice('facts-'.length)}.md`;

// The files a campaign sent, oldest first
export function factsFilesOf(world: string, campaign: string): FactsFile[] {
  const dir = path.join(world, FACTS_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).flatMap((name): FactsFile[] => {
    const m = /^[a-z0-9-]+-(\d{2,})\.md$/.exec(name);
    if (!m) return [];
    const file = readFactsFile(fs.readFileSync(path.join(dir, name), 'utf-8'));
    if (file.campaign !== campaign) return [];
    const id = `facts-${name.slice(0, -'.md'.length)}`;
    return [{ id, n: Number(m[1]), ingested: isSourceIngested(id, world), facts: file.ids }];
  }).sort((a, b) => a.n - b.n);
}

// A number is never used twice: what the world knows of the first would be taken for the second's
export const isFactsIdTaken = (world: string, id: string): boolean =>
  [factsFileOf(id), path.join(INGEST_DIR, id)].some(p => fs.existsSync(path.join(world, p))) || isSourceIngested(id, world) || readBatches(world).some(b => b.id === id);

// What one file changed in the world. `key` and `hash` are of the world's side once it was in,
// `was` of what it was before (null: nothing).
export interface Batch {
  id: string;
  campaign: string;
  // The facts in it, known even if the file is deleted
  facts: string[];
  // As they were when it was applied. Missing, as before and after, in what 0.35.0 wrote.
  sent?: SentFact[];
  // All of it is in the world
  done?: boolean;
  // before and after: the page's text. from: where the page was, when it moved.
  pages: { path: string; key: string; was: string | null; from?: string; before?: string | null; after?: string }[];
  // index.md, to put it back
  index?: { before: string; after: string };
  // hash: null until the map is in, or when it stopped half way. drawing: the campaign's.
  maps: { id: string; hash: string | null; was: string | null; drawing: string | null }[];
}

export function readBatches(world: string): Batch[] {
  const file = path.join(world, RECORD);
  if (!fs.existsSync(file)) return [];
  try {
    const { batches } = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (Array.isArray(batches)) return batches;
  } catch {
    // below
  }
  // Read as nothing, pages would reach campaigns before their time
  throw new CampaignError(`${RECORD} in the world can't be read: fix it to follow the world again.`, 500);
}

// Whether a file's facts are in the world. While its ingest is open they are not: an apply
// that stopped half way may have written any part of it.
export const isBatchIn = (world: string, b: Batch): boolean => openIngest(world) !== b.id && (b.done === true || isSourceIngested(b.id, world));

// Those that count: what a discarded ingest left behind is the DM's own text by now
export const liveBatches = (world: string): Batch[] => readBatches(world).filter(b => openIngest(world) === b.id || isBatchIn(world, b));

const saveBatches = (world: string, batches: Batch[]) => writeFileAtomic(path.join(world, RECORD), JSON.stringify({ version: 1, batches }, null, 2) + '\n');
const saveBatch = (world: string, batch: Batch) => saveBatches(world, [...readBatches(world).filter(b => b.id !== batch.id), batch]);

const textAt = (world: string, page: string): string | null => {
  const file = path.join(world, 'wiki', page);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null;
};
const keyOrNull = (text: string | null) => (text === null ? null : pageKey(text));

const quietly = <T>(read: () => T): T | null => {
  try {
    return read();
  } catch {
    return null;
  }
};

const sourceOf = (world: string, id: string) => readFactsFile(fs.readFileSync(path.join(world, sourceFiles(id)[0]), 'utf-8'));

// Before the pages are written: no campaign may follow them in between. After an apply that
// stopped half way, what it had already written stays in the record.
export function beforeFactsApplied(id: string, pages: { path: string; from?: string; content: string }[]): void {
  const world = getCampaignRoot();
  const { campaign, ids, maps, facts } = sourceOf(world, id);
  const old = readBatches(world).find(b => b.id === id);
  const now = pages.filter(p => p.path !== 'index.md' && p.path !== 'log.md').map(p => {
    const first = old?.pages.find(x => x.path === p.path);
    const before = first ? first.before : textAt(world, p.from ?? p.path);
    const from = first?.from ?? p.from;
    return { path: p.path, key: pageKey(p.content), was: first ? first.was : keyOrNull(before ?? null), ...(from ? { from } : {}), before, after: p.content };
  });
  const index = pages.find(p => p.path === 'index.md');
  saveBatch(world, {
    id, campaign, facts: ids, sent: facts,
    index: index ? { before: old?.index?.before ?? textAt(world, 'index.md') ?? '', after: index.content } : old?.index,
    pages: [...(old?.pages ?? []).filter(p => !now.some(x => x.path === p.path)), ...now],
    maps: maps.map(map => ({ id: map, hash: null, was: quietly(() => mapHash(world, map)), drawing: null })),
  });
}

// Pages the world is about to move: under their new name they still wait in the campaigns
export function movePages(moves: { from: string; to: string }[]): void {
  const world = getCampaignRoot();
  if (!moves.length || !fs.existsSync(path.join(world, RECORD))) return;
  saveBatches(world, readBatches(world).map(b => ({
    ...b,
    pages: [...b.pages, ...moves.flatMap(m => b.pages.filter(p => p.path === m.from && !b.pages.some(x => x.path === m.to)).map(p => ({ ...p, path: m.to, from: m.from })))],
  })));
}

// A discarded ingest leaves the world as it was: what an apply that stopped half way had
// written goes back, unless the DM changed it since. Then it is the DM's text. Returns false,
// and does nothing, when the file had been applied whole before.
export function factsDiscarded(id: string): boolean {
  const world = getCampaignRoot();
  const batch = readBatches(world).find(b => b.id === id);
  if (batch?.done) return false;
  const wiki = (p: string) => path.join(world, 'wiki', p);
  for (const p of batch?.pages ?? []) {
    if (p.before === undefined || p.after === undefined || textAt(world, p.path) !== p.after) continue;
    const home = p.from ?? p.path;
    if (p.before !== null && (home === p.path || textAt(world, home) === null)) writeFileAtomic(wiki(home), p.before);
    if (p.before === null || home !== p.path) fs.rmSync(wiki(p.path), { force: true });
  }
  if (batch?.index && textAt(world, 'index.md') === batch.index.after) writeFileAtomic(wiki('index.md'), batch.index.before);
  const log = textAt(world, 'log.md');
  const file = factsFileOf(id);
  if (log?.includes(file)) writeFileAtomic(wiki('log.md'), log.split('\n').filter(l => !l.includes(file)).join('\n'));
  if (batch) saveBatches(world, readBatches(world).filter(b => b.id !== id));
  return true;
}

// Once the pages are in, the maps that go with the facts. Returns what the DM should know.
export function afterFactsApplied(id: string): string[] {
  const world = getCampaignRoot();
  const batch = readBatches(world).find(b => b.id === id);
  if (!batch) return [];
  saveBatch(world, { ...batch, done: true });
  if (!batch.maps.length || !isValidCampaignId(batch.campaign)) return [];
  const from = path.join(path.dirname(world), WORLD_CAMPAIGNS, batch.campaign);
  const pages = new Set(wikiFilesIn(world).map(f => path.basename(f.relativePath, '.md')));
  const notes: string[] = [];
  const maps = batch.maps.map((m): Batch['maps'][number] | null => {
    const map = m.id;
    let name = map;
    const before = quietly(() => mapHash(world, map));
    try {
      const source = readAtlasOf(from).maps.find(m => m.id === map);
      if (!source) throw new Error('it is no longer in the campaign.');
      name = source.name;
      if (source.place !== null && !pages.has(source.place) && !readAtlasOf(world).maps.some(x => x.id === map)) throw new Error('its place has no page in the world.');
      const drawing = drawingOf(from, map);
      takeMap(from, world, map, { what: `From the campaign ${batch.campaign}`, before: 'Before the campaign’s', keepHistory: true, pages });
      notes.push(`The map "${name}" is now the world's, as a new version.`);
      return { ...m, hash: mapHash(world, map), drawing };
    } catch (error) {
      notes.push(`The map "${name}" was not brought: ${(error as Error).message}`);
      // Stopped half way, its picture may be the campaign's already: it waits in the others
      return quietly(() => mapHash(world, map)) === before ? null : m;
    }
  });
  saveBatch(world, { ...batch, done: true, maps: maps.filter(m => m !== null) });
  return notes;
}
