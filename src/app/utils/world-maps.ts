import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Atlas, AtlasSchema, DIR, FILE, PLAN_FILES, PlanKind, planKind, playFile, StoredMap, StoredVersion, versionFiles, versionPlanFile, withoutNew } from './atlas';
import { CampaignError } from './campaign-error';
import { CityPlanSchema } from './city/check';
import { DungeonPlanSchema, DungeonPlaySchema } from './dungeon/check';
import { InteriorPlanSchema } from './interior/check';
import { GeographySchema } from './region/check';
import { writeFileAtomic } from './studio-steps';

// The maps a campaign gets from its world. They arrive as the DM's alone: not shown, without
// the players' picture of a plan, with no name marked known and nothing found. The world's are only read.

const PLANS = { land: GeographySchema, city: CityPlanSchema, interior: InteriorPlanSchema, dungeon: DungeonPlanSchema };

const sha = (data: string | Uint8Array) => crypto.createHash('sha256').update(data).digest('hex');
const inMaps = (root: string, name: string) => path.join(root, DIR, name);

export function readAtlasOf(root: string): Atlas {
  const file = path.join(root, FILE);
  if (!fs.existsSync(file)) return { version: 1, maps: [], party: null };
  try {
    return AtlasSchema.parse(JSON.parse(fs.readFileSync(file, 'utf-8')));
  } catch {
    throw new CampaignError(`${FILE} can't be read, here or in the world: fix it first.`, 500);
  }
}

const saveAtlas = (root: string, atlas: Atlas) => writeFileAtomic(path.join(root, FILE), JSON.stringify(atlas, null, 2) + '\n');

// A map's drawing, with the files it is in
interface Drawn {
  map: StoredMap;
  locked: boolean;
  image: string;
  // As JSON with no name marked known, or null for a picture with no plan
  plan: { kind: PlanKind; json: string; known: boolean } | null;
  // The version for players of a picture with no plan: the app can't make it again, and
  // without it players would see the DM's
  players: string | null;
  from: StoredMap | StoredVersion;
}

// A map being changed counts as it was last locked: what is half done is nobody else's
function drawnIn(root: string, map: StoredMap): Drawn {
  const last = map.versions && !map.locked ? map.versions[map.versions.length - 1] : null;
  const from = last ?? map;
  const kind = planKind(from);
  let plan: Drawn['plan'] = null;
  if (kind) {
    const text = fs.readFileSync(inMaps(root, last ? versionPlanFile(map.id, last.n, kind) : path.basename(PLAN_FILES[kind](map.id))), 'utf-8');
    const parsed = PLANS[kind].parse(JSON.parse(text));
    let known = false;
    const json = JSON.stringify(parsed, (key, value) => {
      if (key !== 'known' || typeof value !== 'boolean') return value;
      known ||= value;
      return false;
    }, 2);
    plan = { kind, json, known };
  }
  return { map, locked: map.versions !== undefined, image: from.image, plan, players: plan ? null : from.playersImage, from };
}

const looked = (from: StoredMap | StoredVersion) => from.region ?? from.city ?? from.interior ?? from.dungeon;

// What the world and the campaign are compared by: nothing that play changes
const hashOf = (root: string, d: Drawn) =>
  sha(JSON.stringify([
    d.map.name, d.map.place, d.map.world ?? false, d.locked, d.from.drawing, d.plan?.kind ?? null, looked(d.from)?.look ?? null,
    d.from.pins.map(p => [p.page, p.x, p.y]), d.plan?.json ?? null, sha(fs.readFileSync(inMaps(root, d.image))),
    ...(d.players ? [sha(fs.readFileSync(inMaps(root, d.players)))] : []),
  ]));

export type MapWhy = 'changed' | 'removed';

export interface MapState {
  id: string;
  name: string;
  // waits: the facts of another group changed it
  state: 'same' | 'settled' | 'new' | 'follows' | 'waits' | MapWhy;
  hash: string;
  // What is here is as the world's
  matches: boolean;
  // Of both sides: an answer about another version is refused
  stamp: string;
}

// The campaign's map is its own once it is drawn again, shown, locked or explored here
function isTouched(root: string, map: StoredMap, d: Drawn): boolean {
  return (
    map.shown || (map.seen ?? false) || (d.plan !== null && map.playersImage !== null) || (d.plan?.known ?? false) || fs.existsSync(path.join(root, playFile(map.id))) ||
    (map.versions !== undefined && (!map.locked || map.versions.length > 1))
  );
}

// `given`: the hash of each map as last taken from the world, or answered
export function compareMaps(world: string, campaign: string, given: Record<string, string>, waits: Set<string> = new Set()): { maps: MapState[]; problems: string[] } {
  const maps: MapState[] = [];
  const problems: string[] = [];
  let own: Map<string, StoredMap>;
  let theirs: StoredMap[];
  try {
    own = new Map(readAtlasOf(campaign).maps.map(m => [m.id, m]));
    theirs = readAtlasOf(world).maps;
  } catch (error) {
    return { maps, problems: [(error as Error).message] };
  }
  for (const map of theirs) {
    // Drawn in the Studio for a place that has no page yet: it waits in the world
    if (map.studio !== undefined && map.place === null && !map.world) continue;
    let hash: string;
    try {
      hash = hashOf(world, drawnIn(world, map));
    } catch {
      problems.push(`The world's map "${map.name}" can't be read, so it stays as it is here.`);
      continue;
    }
    const mine = own.get(map.id);
    let mineHash: string | null = null;
    let touched = true;
    if (mine) {
      try {
        const d = drawnIn(campaign, mine);
        mineHash = hashOf(campaign, d);
        touched = isTouched(campaign, mine, d);
      } catch {
        // One that can't be read here is never replaced by itself
      }
    }
    const was = given[map.id];
    const state = (): MapState['state'] => {
      if (was === hash) return 'same';
      if (waits.has(map.id) && mineHash !== hash) return 'waits';
      if (!mine) return was === undefined ? 'new' : 'removed';
      if (mineHash === hash) return 'settled';
      return touched || mineHash !== was ? 'changed' : 'follows';
    };
    maps.push({ id: map.id, name: map.name, state: state(), hash, matches: mineHash === hash, stamp: sha(`${hash} ${mineHash} ${JSON.stringify(mine ?? null)}`) });
  }
  return { maps, problems };
}

export function mapHash(root: string, id: string): string | null {
  const map = readAtlasOf(root).maps.find(m => m.id === id);
  return map ? hashOf(root, drawnIn(root, map)) : null;
}

// The drawing alone: a lock, a name or the pins make nothing new of it
export function drawingOf(root: string, id: string): string | null {
  const map = readAtlasOf(root).maps.find(m => m.id === id);
  const d = map && drawnIn(root, map);
  return d ? sha(d.plan?.json ?? fs.readFileSync(inMaps(root, d.image))) : null;
}

export interface MapToBring {
  id: string;
  name: string;
  // The DM drew it again in the world too, since it was taken here
  newer: boolean;
}

// The campaign's maps drawn otherwise than the world's, and than it gave them
export function mapsToBring(world: string, campaign: string, given: { maps: Record<string, string>; drawings: Record<string, string> }): MapToBring[] {
  const read = (of: (root: string, id: string) => string | null, root: string, id: string) => {
    try {
      return of(root, id);
    } catch {
      return null;
    }
  };
  let own: StoredMap[];
  try {
    own = readAtlasOf(campaign).maps;
  } catch {
    // The Atlas says so
    return [];
  }
  return own.flatMap(({ id, name }) => {
    const mine = read(drawingOf, campaign, id);
    const theirs = read(drawingOf, world, id);
    const taken = given.drawings[id];
    if (mine === null || mine === theirs || (taken ? mine === taken : read(mapHash, campaign, id) === given.maps[id])) return [];
    return [{ id, name, newer: taken !== undefined && theirs !== null && theirs !== taken }];
  });
}

export interface TakeOptions {
  // The new version's line in the history, and that of what was here
  what: string;
  before: string;
  // What was here stays among the map's versions
  keepHistory: boolean;
  // For a map that goes to the world, its pages: pins of others are left out, and so are the
  // plan's notes, written about the campaign. The world's own name, place and pins stay.
  pages?: Set<string>;
}

// A map of one vault in the place of the same map in another: the world's in a campaign, or a
// campaign's in the world, brought with a fact
export function takeMap(world: string, campaign: string, id: string, { what, before, keepHistory, pages }: TakeOptions): void {
  const source = readAtlasOf(world).maps.find(m => m.id === id);
  if (!source) throw new CampaignError('That map is no longer there: reload the page.', 404);
  const d = drawnIn(world, source);
  const image = fs.readFileSync(inMaps(world, d.image));
  // A page the world doesn't have stays in the plan: without it the place would show to players
  const planJson = d.plan && (pages ? JSON.stringify(JSON.parse(d.plan.json), (key, value) => (key === 'reason' && typeof value === 'string' ? '' : value), 2) : d.plan.json) + '\n';
  const players = d.players && fs.readFileSync(inMaps(world, d.players));
  const atlas = readAtlasOf(campaign);
  const old = atlas.maps.find(m => m.id === id);
  const saved = new Date().toISOString();
  const ext = path.extname(d.image);
  const write = (name: string, data: string | Uint8Array) => writeFileAtomic(inMaps(campaign, name), data);
  const oldFiles = new Set<string>();

  let versions: StoredVersion[] = [];
  if (old) {
    const kind = planKind(old);
    const planName = kind && path.basename(PLAN_FILES[kind](id));
    const hasPlan = planName !== null && fs.existsSync(inMaps(campaign, planName));
    for (const name of [old.image, old.playersImage, planName]) if (name) oldFiles.add(name);
    if (keepHistory) {
      versions = [...(old.versions ?? [])];
      // A map never locked, or being changed, is in no version yet
      if (!old.locked) {
        const n = (versions[versions.length - 1]?.n ?? 0) + 1;
        const v: StoredVersion = {
          n, date: '', what: before, saved,
          image: old.image.replace(`${id}.`, `${id}@${n}.`),
          playersImage: old.dungeon ? null : old.playersImage?.replace(`${id}-players.`, `${id}@${n}-players.`) ?? null,
          plan: hasPlan ? kind : null,
          drawing: old.drawing, region: old.region, city: old.city, interior: old.interior, dungeon: old.dungeon, pins: old.pins,
        };
        write(v.image, fs.readFileSync(inMaps(campaign, old.image)));
        if (v.playersImage) write(v.playersImage, fs.readFileSync(inMaps(campaign, old.playersImage!)));
        if (hasPlan) write(versionPlanFile(id, n, kind!), fs.readFileSync(inMaps(campaign, planName!)));
        versions.push(v);
      }
    } else {
      for (const v of old.versions ?? []) for (const name of versionFiles(id, v)) oldFiles.add(name);
    }
    // Hidden before its picture changes, with what was here already among its versions
    Object.assign(old, { shown: false, ...(versions.length ? { versions, locked: true } : {}) });
    saveAtlas(campaign, atlas);
  }

  const pins = d.from.pins.filter(p => !pages || pages.has(p.page));
  if (pages) pins.push(...(old?.pins ?? []).filter(p => !pins.some(x => x.page === p.page)));
  // As after Remove players' picture: the DM makes theirs when the map is shown
  const unseen = (l: StoredMap['region']) => (l ? { ...l, pages: [], key: null } : null);
  const drawing = {
    drawing: d.from.drawing, region: unseen(d.from.region), city: unseen(d.from.city), interior: unseen(d.from.interior), dungeon: unseen(d.from.dungeon),
    pins: pins.map(p => ({ ...p })),
  };
  const named = pages && old ? old : source;
  const map: StoredMap = { id, name: named.name, place: named.place, image: `${id}${ext}`, playersImage: d.players && `${id}-players${path.extname(d.players)}`, shown: false, ...drawing };
  if (named.world) map.world = true;
  if (old?.notThisOne) map.notThisOne = old.notThisOne;
  // In a world, the Studio step it was made in
  if (old?.studio !== undefined) map.studio = old.studio;

  const planName = d.plan && path.basename(PLAN_FILES[d.plan.kind](id));
  // A room new to the plan was never explored, even with the id of one that is gone
  const play = inMaps(campaign, path.basename(playFile(id)));
  if (old?.dungeon && d.plan?.kind === 'dungeon' && fs.existsSync(play)) {
    try {
      const before = DungeonPlanSchema.parse(JSON.parse(fs.readFileSync(inMaps(campaign, path.basename(PLAN_FILES.dungeon(id))), 'utf-8')));
      const kept = withoutNew(DungeonPlaySchema.parse(JSON.parse(fs.readFileSync(play, 'utf-8'))), before, DungeonPlanSchema.parse(JSON.parse(d.plan.json)));
      writeFileAtomic(play, JSON.stringify(kept, null, 2) + '\n');
    } catch {
      // What can't be read can't be matched with the new rooms
      fs.rmSync(play, { force: true });
    }
  } else fs.rmSync(play, { force: true });

  if (d.locked || versions.length) {
    const n = (versions[versions.length - 1]?.n ?? 0) + 1;
    const v: StoredVersion = { n, date: '', what: what.slice(0, 300), saved, image: `${id}@${n}${ext}`, playersImage: d.players && `${id}@${n}-players${path.extname(d.players)}`, plan: d.plan?.kind ?? null, ...drawing };
    write(v.image, image);
    if (players) write(v.playersImage!, players);
    if (d.plan) write(versionPlanFile(id, n, d.plan.kind), planJson!);
    map.versions = [...versions, v];
    map.locked = true;
  }
  // Last: stopped before here, the map is still the one there was
  write(map.image, image);
  if (players) write(map.playersImage!, players);
  if (planName) write(planName, planJson!);
  saveAtlas(campaign, { ...atlas, maps: old ? atlas.maps.map(m => (m === old ? map : m)) : [...atlas.maps, map] });
  const now = new Set([map.image, map.playersImage, planName, ...(map.versions ?? []).flatMap(v => versionFiles(id, v))]);
  for (const name of oldFiles) if (!now.has(name)) fs.rmSync(inMaps(campaign, name), { force: true });
}

// The world's picture of a map, for the DM to compare
export function worldImage(world: string, id: string): { bytes: Buffer<ArrayBuffer>; ext: 'png' | 'jpg' | 'webp' } | null {
  const map = readAtlasOf(world).maps.find(m => m.id === id);
  if (!map) return null;
  const { image } = map.versions && !map.locked ? map.versions[map.versions.length - 1] : map;
  const file = inMaps(world, image);
  return fs.existsSync(file) ? { bytes: fs.readFileSync(file), ext: path.extname(image).slice(1) as 'png' | 'jpg' | 'webp' } : null;
}
