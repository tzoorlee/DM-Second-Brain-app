import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { atlasView, checkFile, readCity, readDungeon, readInterior, readPlay, readRegion } from './atlas';
import { buildCity } from './city/build';
import { CampaignError } from './campaign-error';
import { cityItems, compare, dungeonItems, Finding, interiorItems, isQuoted, MapItem, missingKey, PageText, publicText, wholeText } from './map-check';
import { findMissing, MapKind } from './map-check-ai';
import { placesIn, placesInside, slugOf } from './places';
import type { Geography } from './region/geography';
import { getEntity, searchEntities } from './search';
import type { StudioModel } from './studio-ai';
import { resolveInCampaign, writeFileAtomic } from './studio-steps';
import { getCampaignRoot } from './vault';

// Map and page, for a map drawn by the app: what its plan and the pages of its place say
// differently. For the DM only.

const MissingSchema = z.object({ name: z.string(), quote: z.string(), why: z.string() });
const CheckSchema = z.object({
  version: z.literal(1),
  // Keys of what the DM chose to leave as it is
  ignored: z.array(z.string()),
  // What the AI found missing and the DM left out: not looked for again while the page says it
  leftOut: z.array(MissingSchema),
  missing: z.array(MissingSchema),
  // Of the map and the page when the AI looked; null before the first time
  looked: z.string().nullable(),
});
type Check = z.infer<typeof CheckSchema>;

export interface CheckView {
  findings: Finding[];
  // Whether the AI's entries are of the map and the page as they are now
  looked: 'never' | 'now' | 'before';
}

// What was ignored is worth less than the map: a file that can't be read starts again
function readCheck(id: string): Check {
  try {
    return CheckSchema.parse(JSON.parse(fs.readFileSync(path.join(getCampaignRoot(), checkFile(id)), 'utf-8')));
  } catch {
    return { version: 1, ignored: [], leftOut: [], missing: [], looked: null };
  }
}

const saveCheck = (id: string, check: Check) => writeFileAtomic(resolveInCampaign(checkFile(id)), JSON.stringify(check, null, 2) + '\n');

// Outlines say nothing to compare: a point for each is enough
const landForModel = ({ km, ground, places, areas, lines }: Geography) => ({
  km, ground, places, areas: areas.map(({ points, ...a }) => ({ ...a, at: points[0] })), lines: lines.map(({ via, ...l }) => ({ ...l, through: via })),
});

function planOf(id: string, map: ReturnType<typeof atlasView>['maps'][number]): { kind: MapKind; plan: object; items: MapItem[] } | null {
  if (map.region) return { kind: 'region', plan: landForModel(readRegion(id)), items: [] };
  if (map.city) {
    const plan = readCity(id);
    // The plan doesn't say where the streets cross the river: the drawing does
    return { kind: plan.size === 'castle' ? 'castle' : 'city', plan: { ...plan, bridgesDrawn: buildCity(plan).bridges.length }, items: cityItems(plan) };
  }
  if (map.interior) {
    const plan = readInterior(id);
    return { kind: 'building', plan, items: interiorItems(plan) };
  }
  if (map.dungeon) {
    const plan = readDungeon(id);
    return { kind: 'dungeon', plan, items: dungeonItems(plan, readPlay(id)) };
  }
  return null;
}

function open(id: string) {
  const map = atlasView('dm').maps.find(m => m.id === id);
  if (!map) throw new CampaignError('That map no longer exists: reload the page.', 404);
  const drawn = planOf(id, map);
  const page = map.place?.relativePath ? getEntity(map.place.relativePath, 'dm') : null;
  if (!drawn || !page) throw new CampaignError('Only a map drawn by the app, with a page, can be checked.', 409);
  const known = new Set(searchEntities('', 'player').map(e => e.relativePath));
  const text = (e: { title: string; relativePath: string; body: string }): PageText => ({ title: e.title, body: e.body, known: known.has(e.relativePath) });
  const all = searchEntities('', 'dm');
  const inside = placesInside(all, map.place!.page)
    .filter(e => slugOf(e.relativePath) !== map.place!.page)
    .flatMap(e => getEntity(e.relativePath, 'dm') ?? []);
  const own = text(page);
  const state = crypto.createHash('sha256').update(JSON.stringify([drawn.plan, own])).digest('hex');
  return { ...drawn, own, texts: [own, ...inside.map(text)], inside: inside.map(e => e.title), places: placesIn(all).map(e => e.title), state };
}

export function readMapCheck(id: string): CheckView {
  const { items, texts, own, places, state } = open(id);
  const check = readCheck(id);
  const all = wholeText([own]);
  const missing = check.missing
    .filter(m => isQuoted(all, m.quote))
    .map((m): Finding => ({ key: missingKey(m.name), kind: 'missing', item: null, name: m.name, quote: m.quote, why: m.why, guess: false, fix: true }));
  return {
    findings: [...compare(items, texts, places).filter(f => !check.ignored.includes(f.key)), ...missing],
    looked: check.looked === null ? 'never' : check.looked === state ? 'now' : 'before',
  };
}

export function ignoreFindings(id: string, keys: string[]): CheckView {
  open(id);
  const check = readCheck(id);
  const left = check.missing.filter(m => keys.includes(missingKey(m.name)));
  saveCheck(id, {
    ...check,
    ignored: [...new Set([...check.ignored, ...keys.filter(k => !k.startsWith('missing:'))])],
    leftOut: [...check.leftOut, ...left],
    missing: check.missing.filter(m => !left.includes(m)),
  });
  return readMapCheck(id);
}

// Asks the AI what the page names and the map lacks
export async function lookForMissing(id: string, model: StudioModel): Promise<CheckView> {
  const { kind, plan, own, inside, state } = open(id);
  const all = wholeText([own]);
  // Players see all of a city or a region: what only the secrets name is not missing there.
  // A building or a dungeon has secret rooms for it.
  const hides = kind === 'building' || kind === 'dungeon';
  const stillOut = (check: Check) => check.leftOut.filter(m => isQuoted(all, m.quote));
  const found = await findMissing(
    { kind, plan, title: own.title, body: own.body, inside, ignored: stillOut(readCheck(id)).map(m => `${m.name} ("${m.quote}")`), text: hides ? all : publicText([own]) },
    model,
  );
  // Read again: the DM may have ignored something meanwhile
  const check = readCheck(id);
  const leftOut = stillOut(check);
  const out = new Set(leftOut.map(m => missingKey(m.name)));
  saveCheck(id, { ...check, leftOut, missing: found.filter(m => !out.has(missingKey(m.name))), looked: state });
  return readMapCheck(id);
}
