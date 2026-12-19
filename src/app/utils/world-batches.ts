import fs from 'fs';
import path from 'path';
import { CampaignError } from './campaign-error';
import { isSourceIngested, sourceFiles } from './ingest-sources';
import { writeFileAtomic } from './studio-steps';
import { getCampaignRoot, isValidCampaignId, WORLD_CAMPAIGNS } from './vault';
import { wikiFilesIn } from './wiki';
import { pageKey } from './world-link';
import { mapHash, readAtlasOf, takeMap } from './world-maps';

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
  return `---\ntype: world-facts\ncampaign: ${JSON.stringify(campaign)}\n---\n\n# Facts from ${title} (${n})\n\n${parts.join('\n\n')}\n`;
}

// The campaign a file came from, the ids of its facts and the maps that go with them
export function readFactsFile(text: string): { campaign: string; ids: string[]; maps: string[] } {
  return {
    campaign: /^campaign: "(.*)"$/m.exec(text)?.[1] ?? '',
    ids: [...text.matchAll(/^## (f-[0-9a-f]+)$/gm)].map(m => m[1]),
    maps: [...new Set([...text.matchAll(/^- \*\*Map\*\*: ([a-z0-9]+)$/gm)].map(m => m[1]))],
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

// What one file changed in the world. `key` and `hash` are of the world's side once it was in.
export interface Batch {
  id: string;
  campaign: string;
  pages: { path: string; key: string }[];
  maps: { id: string; hash: string | null }[];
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

function saveBatch(world: string, batch: Batch): void {
  const batches = [...readBatches(world).filter(b => b.id !== batch.id), batch];
  writeFileAtomic(path.join(world, RECORD), JSON.stringify({ version: 1, batches }, null, 2) + '\n');
}

const sourceOf = (world: string, id: string) => readFactsFile(fs.readFileSync(path.join(world, sourceFiles(id)[0]), 'utf-8'));

// Before the pages are written: no campaign may follow them in between
export function beforeFactsApplied(id: string, pages: { path: string; content: string }[]): void {
  const world = getCampaignRoot();
  const { campaign, maps } = sourceOf(world, id);
  saveBatch(world, {
    id, campaign,
    pages: pages.filter(p => p.path !== 'index.md' && p.path !== 'log.md').map(p => ({ path: p.path, key: pageKey(p.content) })),
    maps: maps.map(map => ({ id: map, hash: null })),
  });
}

// Once the pages are in, the maps that go with the facts. Returns what the DM should know.
export function afterFactsApplied(id: string): string[] {
  const world = getCampaignRoot();
  const batch = readBatches(world).find(b => b.id === id);
  if (!batch?.maps.length || !isValidCampaignId(batch.campaign)) return [];
  const from = path.join(path.dirname(world), WORLD_CAMPAIGNS, batch.campaign);
  const pages = new Set(wikiFilesIn(world).map(f => path.basename(f.relativePath, '.md')));
  const notes: string[] = [];
  const maps = batch.maps.map(({ id: map }) => {
    let name = map;
    try {
      const source = readAtlasOf(from).maps.find(m => m.id === map);
      if (!source) throw new Error('it is no longer in the campaign.');
      name = source.name;
      if (source.place !== null && !pages.has(source.place)) throw new Error('its place has no page in the world.');
      takeMap(from, world, map, { what: `From the campaign ${batch.campaign}`, before: 'Before the campaign’s', keepHistory: true, pages });
      notes.push(`The map "${name}" is now the world's, as a new version.`);
      return { id: map, hash: mapHash(world, map) };
    } catch (error) {
      notes.push(`The map "${name}" was not brought: ${(error as Error).message}`);
      return null;
    }
  });
  saveBatch(world, { ...batch, maps: maps.filter(m => m !== null) });
  return notes;
}
