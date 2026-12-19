import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { CampaignError } from './campaign-error';
import { campaignLanguage, type CampaignLanguage } from './campaign-language';
import { ImageExt, imageType } from './image-type';
import { LOOK as CITY_LOOK } from './city/draw';
import { cityForPlayers, CityPlanSchema, cityPicture } from './city/check';
import type { CityPlan } from './city/plan';
import { interiorForPlayers, InteriorPlanSchema, interiorPicture } from './interior/check';
import { floorFrames, fromPicture, LOOK as INTERIOR_LOOK, roomBoxes as interiorBoxes, toPicture } from './interior/draw';
import { InteriorPlan, LEVEL_NAMES } from './interior/plan';
import { cleanPlay, DungeonPlanSchema, DungeonPlaySchema, dungeonPicture, Seen, seenByPlayers } from './dungeon/check';
import { BuiltLevel, buildDungeon } from './dungeon/build';
import { LOOK, roomBoxes, toPicture as dungeonPoint } from './dungeon/draw';
import { roomLines, PageLine } from './dungeon/lines';
import { DungeonPlan, DungeonPlay, emptyPlay, levelName, roomsOf } from './dungeon/plan';
import { PlayChange, setPlay } from './dungeon/play';
import { forPlayers, GeographySchema } from './region/check';
import { LOOK as REGION_LOOK } from './region/draw';
import type { Geography } from './region/geography';
import { EntitySummary, getEntity, searchEntities, SearchMode } from './search';
import { linksTo, placesIn } from './places';
import { latestSession } from './studio-items';
import { resolveInCampaign, writeFileAtomic } from './studio-steps';
import { getCampaignRoot } from './vault';
import { cleanChoices, Drawing, GENERATOR_IDS, MAX_PEOPLE, MAX_SEED } from './watabou';

// The campaign's maps: output/maps/atlas.json and the pictures next to it. This module
// alone decides what players see. The AI and the ingest never read these files; the land of
// a region map, and the plan of a city map, go to the AI only from their editor.

export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;

export const DIR = 'output/maps';
export const FILE = `${DIR}/atlas.json`;

export type ImageVersion = 'dm' | 'players';

// Accented file names come in two Unicode forms, depending on the disk
const toSlug = (name: string) => name.normalize('NFC').toLowerCase();

const percent = z.number().min(0).max(100);
// Checked when read too: the file can be edited by hand, and names become paths
const imageName = z.string().regex(/^[a-z0-9]+(-players)?\.(png|jpg|webp)$/);

const slug = z.string().transform(toSlug);

const DrawingSchema = z
  .object({
    generator: z.enum(GENERATOR_IDS),
    name: z.string().max(100),
    people: z.int().min(1).max(MAX_PEOPLE).nullable(),
    choices: z.array(z.string()),
    seed: z.int().min(1).max(MAX_SEED),
  })
  .transform(d => ({ ...d, choices: cleanChoices(d.generator, d.choices) }));

// What a drawn map was drawn from: the pages drawn in the players' picture, and the key of
// the land or plan it was drawn from (null for a picture added by hand)
// `look`: which look of the drawing the DM's picture has. None: the first, before 0.28.0 for
// dungeons, 0.29.0 for buildings, 0.30.0 for cities and 0.31.0 for regions.
const LookedSchema = z.object({ pages: z.array(slug), key: z.string().nullable(), look: z.int().min(1).optional() }).nullable().default(null);
const PinsSchema = z.array(z.object({ page: slug, x: percent, y: percent }));

// A version's own copies: <id>@<n>.<ext> and <id>@<n>-players.<ext>
const versionImage = z.string().regex(/^[a-z0-9]+@[1-9][0-9]*(-players)?\.(png|jpg|webp)$/);
export const PLAN_KINDS = ['land', 'city', 'interior', 'dungeon'] as const;
export type PlanKind = (typeof PLAN_KINDS)[number];

// A map as it was when the DM saved it, with the world date and what happened
const VersionSchema = z.object({
  n: z.int().min(1),
  date: z.string().max(60),
  what: z.string().min(1).max(300),
  // ISO time of the save
  saved: z.string(),
  image: versionImage,
  playersImage: versionImage.nullable(),
  // Which plan file it has a copy of: <id>@<n>-land.json, -city.json or -interior.json
  plan: z.enum(PLAN_KINDS).nullable(),
  drawing: DrawingSchema.nullable().default(null).catch(null),
  region: LookedSchema,
  city: LookedSchema,
  interior: LookedSchema,
  dungeon: LookedSchema,
  pins: PinsSchema,
  // On the first version of a Studio map: the latest session played when it was locked,
  // null before the first. While it is still the latest, version 1 can be corrected.
  before: z.string().nullable().optional(),
});

const MapSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+$/),
  name: z.string(),
  // The wiki page this is the map of, by file name without .md; null for the whole world
  place: slug.nullable(),
  image: imageName,
  // What players see instead of `image`
  playersImage: imageName.nullable(),
  shown: z.boolean(),
  // It was shown once, even if it is not now: a map from the world then changes only when
  // the DM says so
  seen: z.boolean().optional(),
  // How `image` was drawn, to draw it again
  drawing: DrawingSchema.nullable().default(null).catch(null),
  // For a map drawn from its land, <id>-land.json
  region: LookedSchema,
  // The same, for a city map drawn from its plan, <id>-city.json
  city: LookedSchema,
  // The same, for a building's interior drawn from its plan, <id>-interior.json
  interior: LookedSchema,
  // The same, for a dungeon, <id>-dungeon.json. What the party found is in <id>-play.json,
  // never in a version.
  dungeon: LookedSchema,
  pins: PinsSchema,
  // Absent on a map never locked, so that it is written as before. A locked map's drawing
  // changes only through a new version.
  locked: z.literal(true).optional(),
  // Oldest first. The newest is the map as it was last locked.
  versions: z.array(VersionSchema).min(1).optional(),
  // While unlocked: Show to players as it was at Unlock, for Cancel
  shownAtUnlock: z.boolean().optional(),
  // Made in the World Studio: the step or item it belongs to. Absent on every other map.
  studio: z.int().min(0).optional(),
  // A Studio map of the whole world. Else a Studio map with no place has no page yet.
  world: z.literal(true).optional(),
  // Pages the DM said this map is not the map of
  notThisOne: z.array(slug).optional(),
  // Two maps with one file would change each other's picture
}).refine(
  m =>
    m.image.startsWith(`${m.id}.`) &&
    (m.playersImage?.startsWith(`${m.id}-players.`) ?? true) &&
    (m.versions ?? []).every(
      (v, i, all) =>
        v.image.startsWith(`${m.id}@${v.n}.`) && (v.playersImage?.startsWith(`${m.id}@${v.n}-players.`) ?? true) && (i === 0 || all[i - 1].n < v.n),
    ),
);

export const AtlasSchema = z.object({
  version: z.literal(1),
  maps: z.array(MapSchema).refine(maps => new Set(maps.map(m => m.id)).size === maps.length),
  party: z.object({ map: z.string(), x: percent, y: percent }).nullable(),
});

export type Atlas = z.infer<typeof AtlasSchema>;
export type StoredMap = z.infer<typeof MapSchema>;
export type StoredVersion = z.infer<typeof VersionSchema>;

export interface VersionNote {
  date: string;
  what: string;
}

export interface VersionView {
  n: number;
  date: string;
  what: string;
  saved: string;
}

export interface PinView {
  page: string;
  x: number;
  y: number;
  title: string;
  // null when the page is no longer in the wiki
  relativePath: string | null;
  type?: string;
  // The map of this place, if there is one
  map: string | null;
  // Maps of places in this one that have no pin on any map: the crypt of an abbey
  inside?: { id: string; name: string }[];
  // DM view only: players don't get this pin
  hidden?: boolean;
}

export interface MapView {
  id: string;
  name: string;
  place: { page: string; title: string; relativePath: string | null } | null;
  // Changes with the picture, so that a replaced one is loaded again
  v: number;
  // A map with a pin for this map's place or for the place it is in, or the map of the latter
  up: string | null;
  // Maps of places in this map's own place that have no pin on any map
  inside?: { id: string; name: string }[];
  pins: PinView[];
  // The picture has a drawing at each pin, from the land: names go over it
  above: boolean;
  // DM view only
  shown?: boolean;
  hasPlayersImage?: boolean;
  drawing?: Drawing;
  // Drawn from its land. Outdated when players know more, or less, than their picture shows.
  // `old`: the DM's picture has an earlier look of the drawing
  region?: { outdated: boolean; old?: true };
  // Drawn from its plan. DM view only: unplanned are the pins of places not on the plan.
  // `old`: the DM's picture has an earlier look of the drawing
  city?: { outdated: boolean; unplanned: string[]; old?: true };
  // old: its picture has an earlier look, and waits to be redrawn
  interior?: { outdated: boolean; unplanned: string[]; old?: true };
  // explored: rooms the party has explored, of rooms
  dungeon?: { outdated: boolean; explored: number; rooms: number; unplanned: string[]; old?: true };
  // DM view only: present when locked
  locked?: boolean;
  // DM view only: made in this World Studio step, and whether it is the whole world
  studio?: number;
  world?: true;
  // DM view only: a Studio map whose version 1 can still be corrected, as no session was
  // played since it was locked
  correctable?: true;
  // DM view only: the one place page with this Studio map's name, while it has no page yet
  tie?: { page: string; title: string };
  // DM view only, oldest first: absent on a map never locked
  history?: VersionView[];
  // DM view only, while locked: the pages whose pin is where the plan or land puts it
  fixed?: string[];
  // Names of a city's districts and gates, or of a building's floors and rooms, over the
  // picture. Players get those they know.
  labels: LabelView[];
}

export interface LabelView {
  id: string;
  name: string;
  kind: 'district' | 'gate' | 'floor' | 'room';
  x: number;
  y: number;
  // A room of a dungeon: its size, in percent of the picture, with x and y its middle
  box?: { w: number; h: number };
  // DM view only
  known?: boolean;
}

export interface AtlasView {
  maps: MapView[];
  party: { map: string; x: number; y: number } | null;
  // DM only: the language of the campaign, for the names the editors give
  language?: CampaignLanguage;
}

function readAtlas(): Atlas {
  const abs = path.join(getCampaignRoot(), FILE);
  if (!fs.existsSync(abs)) return { version: 1, maps: [], party: null };
  try {
    return AtlasSchema.parse(JSON.parse(fs.readFileSync(abs, 'utf-8')));
  } catch {
    throw new CampaignError(`${FILE} can't be read: fix it, or move it away to start a new atlas.`, 500);
  }
}

function saveAtlas(atlas: Atlas): void {
  for (const map of atlas.maps) if (map.shown) map.seen = true;
  writeFileAtomic(resolveInCampaign(FILE), JSON.stringify(atlas, null, 2) + '\n');
}

const slugOf = (relativePath: string) => toSlug(path.basename(relativePath, '.md'));

// The wiki as one mode sees it. Pages are found by file name only: a title could lead to
// another page after a rename. If several pages share a name, one hidden hides them all.
function wikiFor(mode: SearchMode) {
  const bySlug = new Map<string, EntitySummary>(searchEntities('', 'dm').map(e => [slugOf(e.relativePath), e]));
  const known = new Set(searchEntities('', 'player').map(e => e.relativePath));
  const hidden = new Set(searchEntities('', 'dm').filter(e => !known.has(e.relativePath)).map(e => slugOf(e.relativePath)));
  const isPublic = (slug: string) => bySlug.has(slug) && !hidden.has(slug);
  return {
    find: (slug: string) => bySlug.get(slug),
    isPublic,
    seesPage: (slug: string) => mode === 'dm' || isPublic(slug),
    // A map of a page players can't see, or that is gone, stays hidden even if shown. So does
    // one whose players' picture has the mark of such a page, or its land or its road, and one
    // drawn from its land without that picture: the DM's has the hidden places.
    seesMap: (map: StoredMap) =>
      mode === 'dm' ||
      (map.shown && (map.place === null || isPublic(map.place)) && (drawnFrom(map) === null || (map.playersImage !== null && drawnFrom(map)!.pages.every(isPublic)))),
  };
}

// What a drawn map was drawn from
const drawnFrom = (map: StoredMap) => map.region ?? map.city ?? map.interior ?? map.dungeon;

const imageFor = (map: StoredMap, mode: SearchMode, version: ImageVersion = 'dm') =>
  mode === 'player' ? map.playersImage ?? map.image : version === 'players' ? map.playersImage : map.image;

const imagePath = (name: string) => path.join(getCampaignRoot(), DIR, name);

const landFile = (id: string) => `${DIR}/${id}-land.json`;
const planFile = (id: string) => `${DIR}/${id}-city.json`;

function readPlan(id: string): CityPlan {
  try {
    return CityPlanSchema.parse(JSON.parse(fs.readFileSync(path.join(getCampaignRoot(), planFile(id)), 'utf-8')));
  } catch {
    throw new CampaignError(`${planFile(id)} can't be read. The map still works, but the city can't be edited.`, 500);
  }
}

// Of what the players' picture of a city is drawn from: names are not in it
// (through the schema, so that the order of the fields doesn't count)
// A plan with no surroundings keeps the key it had before they existed (0.19.0)
export const cityKey = (players: CityPlan) => {
  const { surroundings, ...rest } = CityPlanSchema.parse(cityPicture(players));
  return crypto.createHash('sha256').update(JSON.stringify(surroundings.length ? { ...rest, surroundings } : rest)).digest('hex');
};

// The wiki pages a city's plan puts on the map, each with its pin
const planPins = (plan: CityPlan) => [
  ...plan.places.flatMap(({ page, x, y }) => (page ? [{ page, x, y }] : [])),
  ...plan.surroundings.flatMap(({ page, x, y }) => (page ? [{ page, x, y }] : [])),
];

const interiorFile = (id: string) => `${DIR}/${id}-interior.json`;

function readInteriorPlan(id: string): InteriorPlan {
  try {
    return InteriorPlanSchema.parse(JSON.parse(fs.readFileSync(path.join(getCampaignRoot(), interiorFile(id)), 'utf-8')));
  } catch {
    throw new CampaignError(`${interiorFile(id)} can't be read. The map still works, but the building can't be edited.`, 500);
  }
}

// Of what the players' picture of a building is drawn from: names are not in it
export const interiorKey = (players: InteriorPlan) => crypto.createHash('sha256').update(JSON.stringify(InteriorPlanSchema.parse(interiorPicture(players)))).digest('hex');

// The wiki pages a building's plan puts on the map, each with its pin in the picture
const interiorPins = (plan: InteriorPlan, look = INTERIOR_LOOK) =>
  plan.floors.flatMap(f => f.rooms.flatMap(r => (r.page ? [{ page: r.page, floor: f.id, ...((([x, y]) => ({ x, y }))(toPicture(plan, f.id, [r.x, r.y], look))) }] : [])));

const dungeonFile = (id: string) => `${DIR}/${id}-dungeon.json`;
export const playFile = (id: string) => `${DIR}/${id}-play.json`;
// What the DM chose about the map and its page (atlas-check.ts): DM only, never in a version
export const checkFile = (id: string) => `${DIR}/${id}-check.json`;

function readDungeonPlan(id: string): DungeonPlan {
  try {
    return DungeonPlanSchema.parse(JSON.parse(fs.readFileSync(path.join(getCampaignRoot(), dungeonFile(id)), 'utf-8')));
  } catch {
    throw new CampaignError(`${dungeonFile(id)} can't be read. The map still works, but the dungeon can't be edited.`, 500);
  }
}

// What the party found, as saved: rooms removed from the plan stay in it, for a version that
// brings them back. None before the first click.
function readRawPlay(id: string): DungeonPlay {
  const abs = path.join(getCampaignRoot(), playFile(id));
  if (!fs.existsSync(abs)) return emptyPlay();
  try {
    return DungeonPlaySchema.parse(JSON.parse(fs.readFileSync(abs, 'utf-8')));
  } catch {
    throw new CampaignError(`${playFile(id)} can't be read: fix it, or move it away to start the exploration again.`, 500);
  }
}

// What the party found, of rooms and ways in the plan
const readPlayOf = (id: string, plan: DungeonPlan): DungeonPlay => cleanPlay(readRawPlay(id), plan);

// The play once `plan` replaces `before`: a room or way new to the plan was never explored or
// found, even when it takes the id of one removed
export function withoutNew(play: DungeonPlay, before: DungeonPlan, plan: DungeonPlan): DungeonPlay {
  const was = new Set([...roomsOf(before).map(r => r.id), ...before.ways.map(w => w.id)]);
  const fresh = new Set([...roomsOf(plan).map(r => r.id), ...plan.ways.map(w => w.id)].filter(x => !was.has(x)));
  const keep = (ids: string[]) => ids.filter(x => !fresh.has(x));
  return { version: 1, explored: keep(play.explored), known: keep(play.known), found: keep(play.found) };
}

// Of what the players' picture of a dungeon is drawn from: the plan without names, and what
// they have seen
export const dungeonKey = (plan: DungeonPlan, seen: Seen) =>
  crypto.createHash('sha256').update(JSON.stringify({ plan: DungeonPlanSchema.parse(dungeonPicture(plan)), seen })).digest('hex');

const currentDungeonKey = (id: string) => {
  const plan = readDungeonPlan(id);
  return dungeonKey(plan, seenByPlayers(plan, readPlayOf(id, plan)));
};

// The wiki pages a dungeon's plan puts on the map, each with its pin in the DM's picture
const dungeonPins = (plan: DungeonPlan) => {
  const boxes = roomBoxes(plan, undefined, builtOf(plan));
  return roomsOf(plan).flatMap(r => {
    const at = boxes.get(r.id);
    return r.page && at ? [{ page: r.page, room: r.id, level: r.level, x: at.x, y: at.y }] : [];
  });
};

// The last dungeons built, as every look at the atlas needs where their rooms are
const lastBuilt = new Map<string, BuiltLevel[]>();

function builtOf(plan: DungeonPlan): BuiltLevel[] {
  const key = JSON.stringify(plan);
  const built = lastBuilt.get(key) ?? buildDungeon(plan);
  lastBuilt.delete(key);
  lastBuilt.set(key, built);
  if (lastBuilt.size > 20) lastBuilt.delete(lastBuilt.keys().next().value!);
  return built;
}

// Its picture was drawn with an earlier look: rooms would not stand where the app puts them
const isOld = (map: StoredMap) => (map.dungeon !== null && (map.dungeon.look ?? 1) !== LOOK) || (map.interior !== null && (map.interior.look ?? 1) !== INTERIOR_LOOK) || (map.city !== null && (map.city.look ?? 1) !== CITY_LOOK) || (map.region !== null && (map.region.look ?? 1) !== REGION_LOOK);

function assertNewLook(map: StoredMap): void {
  if (map.dungeon && isOld(map)) throw new CampaignError('This dungeon was drawn with an earlier look: redraw it first.', 409);
}

function readLand(id: string): Geography {
  try {
    return GeographySchema.parse(JSON.parse(fs.readFileSync(path.join(getCampaignRoot(), landFile(id)), 'utf-8')));
  } catch {
    throw new CampaignError(`${landFile(id)} can't be read. The map still works, but its land can't be edited.`, 500);
  }
}

export const regionKey = (players: Geography) => crypto.createHash('sha256').update(JSON.stringify(players)).digest('hex');

function isOutdated(map: StoredMap, isPublic: (page: string) => boolean): boolean {
  // Without their picture players would get the DM's
  if (!map.playersImage) return true;
  const drawn = drawnFrom(map);
  if (!drawn?.key) return false;
  try {
    const key = map.region
      ? regionKey(forPlayers(readLand(map.id), isPublic))
      : map.city
        ? cityKey(cityForPlayers(readPlan(map.id), isPublic))
        : map.interior
          ? interiorKey(interiorForPlayers(readInteriorPlan(map.id), isPublic))
          : currentDungeonKey(map.id);
    return key !== drawn.key;
  } catch {
    return !drawn.pages.every(isPublic);
  }
}

// The names over a city map, and the pins of places not on its plan
function cityParts(map: StoredMap, mode: SearchMode, isPublic: (page: string) => boolean): { labels: LabelView[]; unplanned: string[] } {
  if (!map.city) return { labels: [], unplanned: [] };
  let plan: CityPlan;
  try {
    plan = readPlan(map.id);
  } catch {
    return { labels: [], unplanned: [] };
  }
  const seen = mode === 'dm' ? plan : cityForPlayers(plan, isPublic);
  const label = (kind: LabelView['kind']) => (item: { id: string; name: string; x: number; y: number; known: boolean }): LabelView[] =>
    item.name ? [{ id: item.id, name: item.name, kind, x: item.x, y: item.y, ...(mode === 'dm' ? { known: item.known } : {}) }] : [];
  return {
    labels: [...seen.districts.flatMap(label('district')), ...seen.gates.flatMap(label('gate'))],
    unplanned: map.pins.filter(pin => !planPins(plan).some(p => p.page === pin.page)).map(pin => pin.page),
  };
}

// The names over a building, the pins of pages not on its plan, and where players see the
// others: their picture leaves out secret floors, so the floors move
function interiorParts(map: StoredMap, mode: SearchMode, isPublic: (page: string) => boolean) {
  const none = { labels: [] as LabelView[], unplanned: [] as string[], at: (pin: { page: string; x: number; y: number }) => ({ x: pin.x, y: pin.y }) };
  if (!map.interior) return none;
  let plan: InteriorPlan;
  try {
    plan = readInteriorPlan(map.id);
  } catch {
    return none;
  }
  const seen = mode === 'dm' ? plan : interiorForPlayers(plan, isPublic);
  // On an old picture, where that look put rooms: the plan's own points
  const look = map.interior.look ?? 1;
  const old = isOld(map);
  const frames = floorFrames(seen, look);
  const boxes = old ? null : interiorBoxes(seen);
  const labels: LabelView[] = [
    ...frames.map(f => ({ id: f.id, name: LEVEL_NAMES[f.level], kind: 'floor' as const, x: Math.round((f.x + f.w / 2) * 10) / 10, y: Math.max(1, Math.round((f.y - (old ? 4 : 5)) * 10) / 10) })),
    ...seen.floors.flatMap(f =>
      f.rooms.flatMap(r => {
        if (!r.name) return [];
        const b = boxes?.get(r.id);
        const [x, y] = b ? [b.x, b.y] : toPicture(seen, f.id, [r.x, r.y], look);
        return [{ id: r.id, name: r.name, kind: 'room' as const, x, y, ...(b ? { box: { w: b.w, h: b.h } } : {}), ...(mode === 'dm' ? { known: r.known } : {}) }];
      }),
    ),
  ];
  const pins = interiorPins(plan, look);
  return {
    labels,
    unplanned: map.pins.filter(pin => !pins.some(p => p.page === pin.page)).map(pin => pin.page),
    at: (pin: { page: string; x: number; y: number }) => {
      if (mode === 'dm') return { x: pin.x, y: pin.y };
      const own = pins.find(p => p.page === pin.page);
      if (!own) return { x: pin.x, y: pin.y };
      const [x, y] = toPicture(seen, own.floor, fromPicture(plan, own.floor, [pin.x, pin.y], look), look);
      return { x, y };
    },
  };
}

// The names over a dungeon, its pins, and where players see them: their picture has only
// the levels they reached, so the levels move
function dungeonParts(map: StoredMap, mode: SearchMode) {
  // When the dungeon can't be read, players get none of its pins
  const none = { labels: [] as LabelView[], unplanned: [] as string[], at: (pin: { page: string; x: number; y: number }) => ({ x: pin.x, y: pin.y }), unseen: new Set(map.pins.map(p => p.page)), explored: 0, rooms: 0 };
  if (!map.dungeon) return none;
  let plan: DungeonPlan;
  let play: DungeonPlay;
  try {
    plan = readDungeonPlan(map.id);
    play = readPlayOf(map.id, plan);
  } catch {
    return none;
  }
  const seen = seenByPlayers(plan, play);
  const levels = mode === 'dm' ? undefined : seen.levels;
  const known = new Set(play.known);
  const frames = plan.levels.map((l, i) => ({ id: l.id, i })).filter(l => !levels || levels.includes(l.id));
  const rooms = roomsOf(plan).filter(r => mode === 'dm' || (seen.rooms.includes(r.id) && known.has(r.id)));
  const pins = dungeonPins(plan);
  // On an old picture, where that look put rooms: the plan's own points
  const look = isOld(map) ? map.dungeon.look ?? 1 : LOOK;
  const boxes = isOld(map) ? null : roomBoxes(plan, levels, builtOf(plan));
  const place = (id: string): Pick<LabelView, 'x' | 'y' | 'box'> | null => {
    if (boxes) {
      const b = boxes.get(id);
      return b ? { x: b.x, y: b.y, box: { w: b.w, h: b.h } } : null;
    }
    const r = roomsOf(plan).find(q => q.id === id)!;
    const [x, y] = dungeonPoint(plan, r.level, [r.x, r.y], levels, look);
    return { x, y };
  };
  const labels: LabelView[] = [
    // Players count only the levels they reached: a secret one between leaves no gap
    ...frames.map(({ id, i }, k) => {
      const [x, y] = dungeonPoint(plan, id, [50, 0], levels, look);
      return { id, name: levelName(levels ? k : i), kind: 'floor' as const, x: Math.round(x * 10) / 10, y: Math.max(1, Math.round((y - (look === 1 ? 4 : 2.2)) * 10) / 10) };
    }),
    ...rooms.flatMap(r => {
      if (!r.name) return [];
      const at = place(r.id);
      if (!at) return [];
      return [{ id: r.id, name: r.name, kind: 'room' as const, ...at, ...(mode === 'dm' ? { known: known.has(r.id) } : {}) }];
    }),
  ];
  return {
    labels,
    unplanned: map.pins.filter(pin => !pins.some(p => p.page === pin.page)).map(pin => pin.page),
    // Pages of rooms players haven't seen, and pins in no room: no pin for them
    unseen: new Set([...pins.filter(p => !seen.rooms.includes(p.room)).map(p => p.page), ...map.pins.filter(pin => !pins.some(p => p.page === pin.page)).map(pin => pin.page)]),
    explored: play.explored.length,
    rooms: roomsOf(plan).length,
    at: (pin: { page: string; x: number; y: number }) => {
      const own = pins.find(p => p.page === pin.page);
      if (mode === 'dm' || !own) return { x: pin.x, y: pin.y };
      const { x, y } = place(own.room) ?? pin;
      return { x, y };
    },
  };
}

// The pages in a building's secret rooms and floors: players get no pin for them, even
// when they know the page
function secretPages(map: StoredMap): Set<string> {
  if (!map.interior) return new Set();
  try {
    const plan = readInteriorPlan(map.id);
    const open = new Set(interiorPins(interiorForPlayers(plan, () => true)).map(p => p.page));
    return new Set(interiorPins(plan).map(p => p.page).filter(page => !open.has(page)));
  } catch {
    return new Set();
  }
}

// The pins of a map someone sees
function pinsSeen(map: StoredMap, mode: SearchMode, wiki: ReturnType<typeof wikiFor>) {
  const secret = mode === 'dm' ? new Set<string>() : map.dungeon ? dungeonParts(map, mode).unseen : secretPages(map);
  return map.pins.filter(p => wiki.seesPage(p.page) && !secret.has(p.page));
}

// Names compared for the tie hint: case, accents, spaces and hyphens folded
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().replace(/[\s_-]+/g, ' ').trim();

// A Studio map with no page yet, and one place page with its name: the DM may tie them
function tieFor(map: StoredMap, places: EntitySummary[]): { page: string; title: string } | undefined {
  if (map.studio === undefined || map.place !== null || map.world) return undefined;
  const name = fold(map.name);
  const found = places.filter(e => fold(e.title) === name || fold(slugOf(e.relativePath)) === name);
  const slugs = [...new Set(found.map(e => slugOf(e.relativePath)))];
  if (slugs.length !== 1 || map.notThisOne?.includes(slugs[0])) return undefined;
  return { page: slugs[0], title: found[0].title };
}

export function atlasView(mode: SearchMode): AtlasView {
  const atlas = readAtlas();
  const wiki = wikiFor(mode);
  const places = mode === 'dm' && atlas.maps.some(m => m.studio !== undefined && m.place === null) ? placesIn(searchEntities('', 'dm')) : [];
  const maps = atlas.maps.filter(wiki.seesMap);
  const seen = new Map(maps.map(m => [m.id, pinsSeen(m, mode, wiki)]));
  const page = (slug: string) => {
    const found = wiki.find(slug);
    return { page: slug, title: found?.title ?? slug, relativePath: found?.relativePath ?? null };
  };
  const pinned = (map: StoredMap, on: (page: string) => boolean) => {
    for (const m of maps) {
      const pin = m.id === map.id ? undefined : seen.get(m.id)!.find(p => on(p.page));
      if (pin) return { map: m.id, page: pin.page };
    }
    return null;
  };
  const mapOf = (map: StoredMap, on: (page: string) => boolean) => {
    const own = maps.find(m => m.id !== map.id && m.place !== null && on(m.place));
    return own ? { map: own.id, page: own.place! } : null;
  };
  // Where each map is reached from: the pin of its place, else that of the place its page is in,
  // else the map of the latter.
  // Only pins this reader sees, so a hidden abbey stays hidden.
  const above = new Map(maps.map(map => {
    const place = map.place;
    if (place === null) return [map.id, null];
    const { location, region } = wiki.find(place)?.frontmatter ?? {};
    const holds = (value: unknown) => (p: string) => p !== place && linksTo(value, p);
    return [map.id, pinned(map, p => p === place) ?? pinned(map, holds(location)) ?? mapOf(map, holds(location)) ?? pinned(map, holds(region)) ?? mapOf(map, holds(region))];
  }));
  // A map named when only the DM knew the place's true name: players read the page's title
  const nameOf = (map: StoredMap) => {
    const own = mode === 'player' && map.place !== null ? wiki.find(map.place) : undefined;
    if (!own || fold(own.title) === fold(map.name)) return map.name;
    const lines = roomLines(getEntity(own.relativePath, 'dm')?.body ?? '', [{ id: map.id, name: map.name }], map.id);
    return lines.length && lines.every(l => l.secret) ? own.title : map.name;
  };
  const insideOf = (on: string, slug: string) =>
    maps.filter(m => m.place !== slug && above.get(m.id)?.map === on && above.get(m.id)?.page === slug).map(m => ({ id: m.id, name: nameOf(m) }));
  return {
    maps: maps.map(map => {
      const city = cityParts(map, mode, wiki.isPublic);
      const inside = interiorParts(map, mode, wiki.isPublic);
      const under = dungeonParts(map, mode);
      const at = map.dungeon ? under.at : inside.at;
      return {
      id: map.id,
      name: nameOf(map),
      place: map.place === null ? null : page(map.place),
      v: fs.statSync(imagePath(imageFor(map, mode)!), { throwIfNoEntry: false })?.mtimeMs ?? 0,
      above: drawnFrom(map) !== null,
      labels: [...city.labels, ...inside.labels, ...under.labels],
      up: above.get(map.id)?.map ?? null,
      ...((inside => (inside.length ? { inside } : {}))(map.place === null ? [] : insideOf(map.id, map.place))),
      pins: seen.get(map.id)!.map(p => ({
        ...page(p.page),
        ...at(p),
        type: wiki.find(p.page)?.frontmatter.type,
        map: maps.find(m => m.id !== map.id && m.place === p.page)?.id ?? null,
        ...((inside => (inside.length ? { inside } : {}))(insideOf(map.id, p.page))),
        ...(mode === 'dm' ? { hidden: !wiki.isPublic(p.page) } : {}),
      })),
      ...(mode === 'dm'
        ? {
            shown: map.shown, hasPlayersImage: map.playersImage !== null, drawing: map.drawing ?? undefined,
            ...(map.locked ? { locked: true } : {}),
            ...(map.studio !== undefined ? { studio: map.studio } : {}),
            ...(map.world ? { world: true as const } : {}),
            ...(isCorrectable(map) ? { correctable: true as const } : {}),
            ...((tie => (tie ? { tie } : {}))(tieFor(map, places))),
            ...(map.versions ? { history: map.versions.map(({ n, date, what, saved }) => ({ n, date, what, saved })) } : {}),
            ...(map.locked && drawnFrom(map) ? { fixed: map.pins.map(p => p.page).filter(p => plannedPages(map).has(p)) } : {}),
            ...(map.region ? { region: { outdated: isOutdated(map, wiki.isPublic), ...(isOld(map) ? { old: true as const } : {}) } } : {}),
            ...(map.city ? { city: { outdated: isOutdated(map, wiki.isPublic), unplanned: city.unplanned, ...(isOld(map) ? { old: true as const } : {}) } } : {}),
            ...(map.interior ? { interior: { outdated: isOutdated(map, wiki.isPublic), unplanned: inside.unplanned, ...(isOld(map) ? { old: true as const } : {}) } } : {}),
            ...(map.dungeon ? { dungeon: { outdated: isOutdated(map, wiki.isPublic), explored: under.explored, rooms: under.rooms, unplanned: under.unplanned, ...(isOld(map) ? { old: true as const } : {}) } } : {}),
          }
        : {}),
      };
    }),
    party: maps.some(m => m.id === atlas.party?.map) ? atlas.party : null,
    ...(mode === 'dm' ? { language: campaignLanguage() } : {}),
  };
}

// The map to open for a wiki page: its own, or the first with a pin for it
export function mapFor(relativePath: string, mode: SearchMode): string | null {
  const { maps } = readAtlas();
  if (!maps.length) return null;
  const slug = slugOf(relativePath);
  const wiki = wikiFor(mode);
  if (!wiki.seesPage(slug)) return null;
  const visible = maps.filter(wiki.seesMap);
  return (visible.find(m => m.place === slug) ?? visible.find(m => pinsSeen(m, mode, wiki).some(p => p.page === slug)))?.id ?? null;
}

// Players always get their own version, whatever they ask for. A hidden map answers like a
// missing one.
export function readImage(id: string, mode: SearchMode, version: ImageVersion): { bytes: Buffer<ArrayBuffer>; ext: ImageExt } | null {
  const map = readAtlas().maps.find(m => m.id === id);
  if (!map || !wikiFor(mode).seesMap(map)) return null;
  const name = imageFor(map, mode, version);
  if (!name || !fs.existsSync(imagePath(name))) return null;
  return { bytes: fs.readFileSync(imagePath(name)), ext: path.extname(name).slice(1) as ImageExt };
}

function checkImage(bytes: Uint8Array): ImageExt {
  if (bytes.length > MAX_IMAGE_BYTES) throw new CampaignError('The image is over 30 MB: export a smaller one.', 413);
  const ext = imageType(bytes);
  if (!ext) throw new CampaignError('Use a PNG, JPEG or WebP image.', 400);
  return ext;
}

export function parseDrawing(json: string): Drawing {
  try {
    return DrawingSchema.parse(JSON.parse(json));
  } catch {
    throw new CampaignError('Those drawing choices are not valid.', 400);
  }
}

function cleanName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!clean) throw new CampaignError('Give the map a name.', 400);
  return clean;
}

function existingPage(page: string): string {
  const slug = toSlug(page);
  if (!wikiFor('dm').find(slug)) throw new CampaignError('That page is not in the wiki.', 404);
  return slug;
}

const checkPosition = (x: number, y: number) => {
  if (!percent.safeParse(x).success || !percent.safeParse(y).success) throw new CampaignError('That point is outside the map.', 400);
};

function open(id: string): { atlas: Atlas; map: StoredMap } {
  const atlas = readAtlas();
  const map = atlas.maps.find(m => m.id === id);
  if (!map) throw new CampaignError('That map no longer exists: reload the page.', 404);
  return { atlas, map };
}

const removeImage = (name: string | null) => {
  if (name) fs.rmSync(resolveInCampaign(`${DIR}/${name}`), { force: true });
};

const removeLand = (id: string) => fs.rmSync(resolveInCampaign(landFile(id)), { force: true });
const removePlan = (id: string) => fs.rmSync(resolveInCampaign(planFile(id)), { force: true });
const removeInterior = (id: string) => fs.rmSync(resolveInCampaign(interiorFile(id)), { force: true });
// The plan and what the party found in it
const removeDungeon = (id: string) => {
  fs.rmSync(resolveInCampaign(dungeonFile(id)), { force: true });
  fs.rmSync(resolveInCampaign(playFile(id)), { force: true });
};

export function createMap(name: string, place: string | null, bytes: Uint8Array, drawing: Drawing | null = null): string {
  const atlas = readAtlas();
  const ext = checkImage(bytes);
  const id = crypto.randomBytes(4).toString('hex');
  const map: StoredMap = {
    id, name: cleanName(name), place: place === null ? null : existingPage(place), image: `${id}.${ext}`, playersImage: null, shown: false, drawing, region: null, city: null, interior: null, dungeon: null, pins: [],
  };
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.image}`), bytes);
  saveAtlas({ ...atlas, maps: [...atlas.maps, map] });
  return id;
}

// A new picture is never on the players' screen before the DM shows it again
export function setImage(id: string, version: ImageVersion, bytes: Uint8Array, drawing: Drawing | null = null): void {
  const { atlas, map } = open(id);
  assertUnlocked(map);
  const ext = checkImage(bytes);
  const key = version === 'players' ? 'playersImage' : 'image';
  const old = map[key];
  if (version === 'players' || !map.playersImage) map.shown = false;
  if (version === 'dm') map.drawing = drawing;
  // The land or plan no longer tells what is in this picture. The players' one drawn from it
  // goes too.
  const was = { region: map.region !== null, city: map.city !== null, interior: map.interior !== null, dungeon: map.dungeon !== null };
  const drawn = version === 'dm' && drawnFrom(map)?.key ? map.playersImage : null;
  if (drawn) Object.assign(map, { playersImage: null, shown: false });
  if (map.region) map.region = version === 'dm' ? null : { ...map.region, pages: [], key: null };
  if (map.city) map.city = version === 'dm' ? null : { ...map.city, pages: [], key: null };
  if (map.interior) map.interior = version === 'dm' ? null : { ...map.interior, pages: [], key: null };
  if (map.dungeon) map.dungeon = version === 'dm' ? null : { ...map.dungeon, pages: [], key: null };
  const next = `${id}${version === 'players' ? '-players' : ''}.${ext}`;
  // With the same file name, the map must be hidden before the picture changes
  if (old === next) saveAtlas(atlas);
  writeFileAtomic(resolveInCampaign(`${DIR}/${next}`), bytes);
  if (old !== next) {
    map[key] = next;
    saveAtlas(atlas);
    removeImage(old);
  }
  removeImage(drawn);
  if (was.region && !map.region) removeLand(id);
  if (was.city && !map.city) removePlan(id);
  if (was.interior && !map.interior) removeInterior(id);
  if (was.dungeon && !map.dungeon) removeDungeon(id);
}

// Without their version players would get the DM's picture
export function removePlayersImage(id: string): void {
  const { atlas, map } = open(id);
  assertUnlocked(map);
  const old = map.playersImage;
  if (!old) return;
  map.playersImage = null;
  if (map.region) map.region = { ...map.region, pages: [], key: null };
  if (map.city) map.city = { ...map.city, pages: [], key: null };
  if (map.interior) map.interior = { ...map.interior, pages: [], key: null };
  if (map.dungeon) map.dungeon = { ...map.dungeon, pages: [], key: null };
  map.shown = false;
  saveAtlas(atlas);
  removeImage(old);
}

export function updateMap(id: string, change: { name?: string; place?: string | null; shown?: boolean }): void {
  const { atlas, map } = open(id);
  if (change.name !== undefined) map.name = cleanName(change.name);
  if (change.place !== undefined) map.place = change.place === null ? null : existingPage(change.place);
  if (change.shown !== undefined) map.shown = change.shown;
  saveAtlas(atlas);
}

// Not this one: the hint to tie this map to that page stays away
export function refuseTie(id: string, page: string): void {
  const { atlas, map } = open(id);
  const slug = toSlug(page);
  if (!map.notThisOne?.includes(slug)) map.notThisOne = [...(map.notThisOne ?? []), slug];
  saveAtlas(atlas);
}

export function deleteMap(id: string): void {
  const { atlas, map } = open(id);
  saveAtlas({ ...atlas, maps: atlas.maps.filter(m => m !== map), party: atlas.party?.map === id ? null : atlas.party });
  removeImage(map.image);
  removeImage(map.playersImage);
  if (map.region) removeLand(id);
  if (map.city) removePlan(id);
  if (map.interior) removeInterior(id);
  if (map.dungeon) removeDungeon(id);
  fs.rmSync(resolveInCampaign(checkFile(id)), { force: true });
  for (const v of map.versions ?? []) for (const name of versionFiles(id, v)) fs.rmSync(resolveInCampaign(`${DIR}/${name}`), { force: true });
}

// Adds the page's pin, or moves the one it has
export function setPin(id: string, page: string, x: number, y: number): void {
  const { atlas, map } = open(id);
  checkPosition(x, y);
  assertFreePin(map, page);
  const pin = map.pins.find(p => p.page === toSlug(page));
  if (pin) Object.assign(pin, { x, y });
  else map.pins.push({ page: existingPage(page), x, y });
  pinsInVersion(map);
  saveAtlas(atlas);
}

export function removePin(id: string, page: string): void {
  const { atlas, map } = open(id);
  assertFreePin(map, page);
  map.pins = map.pins.filter(p => p.page !== toSlug(page));
  pinsInVersion(map);
  saveAtlas(atlas);
}

// Where the characters are. Only the DM moves it.
export function setParty(party: AtlasView['party']): void {
  const atlas = party ? open(party.map).atlas : readAtlas();
  if (party) checkPosition(party.x, party.y);
  saveAtlas({ ...atlas, party });
}

export function parseRegion(value: unknown): Geography {
  const parsed = GeographySchema.safeParse(value);
  if (!parsed.success) throw new CampaignError('That land is not valid.', 400);
  return parsed.data;
}

// The land of a region map, with each place where its pin is now
export function readRegion(id: string): Geography {
  const { map } = open(id);
  if (!map.region) throw new CampaignError('That map is not drawn from its land.', 404);
  const land = readLand(id);
  return {
    ...land,
    places: land.places.map(p => {
      const pin = map.pins.find(pin => pin.page === p.page);
      return pin ? { ...p, x: pin.x, y: pin.y } : p;
    }),
  };
}

// What may be drawn for players
export const playersRegion = (g: Geography) => forPlayers(g, wikiFor('player').isPublic);

export interface RegionInput {
  // A new map made in the World Studio: its step, and whether it is the whole world
  studio?: number;
  world?: boolean;
  // null for a new map. A map that exists keeps its name and place.
  id: string | null;
  name: string;
  place: string | null;
  geography: Geography;
  image: Uint8Array;
  playersImage: Uint8Array;
  // Of the land `playersImage` was drawn from
  playersKey: string;
}

// Both pictures, the land and its pins. As every new picture, for the DM only until shown.
export function saveRegion({ id, name, place, geography, image, playersImage, playersKey, studio, world }: RegionInput): string {
  const { atlas, map: old } = id === null ? { atlas: readAtlas(), map: null } : open(id);
  if (old && !old.region) throw new CampaignError('That map has a picture of its own now: save the land as a new map.', 409);
  checkRedraw(old, () => same(GeographySchema, geography, readRegion(old!.id)));
  const players = playersRegion(geography);
  const key = regionKey(players);
  if (key !== playersKey) throw new CampaignError('What players know has changed meanwhile: save again.', 409);
  const [ext, playersExt] = [checkImage(image), checkImage(playersImage)];
  const mapId = old?.id ?? crypto.randomBytes(4).toString('hex');
  let before: Geography | null = null;
  try {
    before = old && readLand(mapId);
  } catch {
    // Then the pins of removed places stay
  }
  const gone = (page: string) => before?.places.some(p => p.page === page) && !geography.places.some(p => p.page === page);
  const map: StoredMap = {
    id: mapId,
    name: old?.name ?? cleanName(name),
    // The page may have been renamed while the DM was drawing
    place: old ? old.place : place !== null && wikiFor('dm').find(toSlug(place)) ? toSlug(place) : null,
    image: `${mapId}.${ext}`,
    playersImage: `${mapId}-players.${playersExt}`,
    // The same players' picture needs no new showing
    shown: old?.region?.key === key ? old.shown : false,
    drawing: null,
    city: null,
    interior: null,
    dungeon: null,
    region: { pages: [...new Set([...players.places, ...players.areas, ...players.lines].flatMap(item => item.page ?? []))], key, look: REGION_LOOK },
    pins: [
      // A place with no page has no pin
      ...geography.places.flatMap(({ page, x, y }) => (page ? [{ page, x, y }] : [])),
      ...(old?.pins ?? []).filter(pin => !gone(pin.page) && !geography.places.some(p => p.page === pin.page)),
    ],
  };
  if (old?.shown && !map.shown) {
    old.shown = false;
    saveAtlas(atlas);
  }
  writeFileAtomic(resolveInCampaign(landFile(mapId)), JSON.stringify(geography, null, 2) + '\n');
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.image}`), image);
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.playersImage}`), playersImage);
  if (old) keepHistory(old, map);
  keepStudio(old, map, { studio, world });
  if (map.locked) keepRedraw(old!, map);
  saveAtlas({ ...atlas, maps: old ? atlas.maps.map(m => (m === old ? map : m)) : [...atlas.maps, map] });
  if (old && old.image !== map.image) removeImage(old.image);
  if (old && old.playersImage !== map.playersImage) removeImage(old.playersImage);
  if (old?.dungeon) removeDungeon(mapId);
  return mapId;
}

export function parseCity(value: unknown): CityPlan {
  const parsed = CityPlanSchema.safeParse(value);
  if (!parsed.success) throw new CampaignError('That city is not valid.', 400);
  return parsed.data;
}

// The plan of a city map, with each place where its pin is now
export function readCity(id: string): CityPlan {
  const { map } = open(id);
  if (!map.city) throw new CampaignError('That map is not drawn from its plan.', 404);
  const plan = readPlan(id);
  return {
    ...plan,
    places: plan.places.map(p => {
      const pin = map.pins.find(pin => pin.page === p.page);
      return pin ? { ...p, x: pin.x, y: pin.y } : p;
    }),
    surroundings: plan.surroundings.map(l => {
      const pin = l.page === null ? undefined : map.pins.find(pin => pin.page === l.page);
      return pin ? { ...l, x: pin.x, y: pin.y } : l;
    }),
  };
}

// What may be drawn, and named, for players
export const playersCity = (plan: CityPlan) => cityForPlayers(plan, wikiFor('player').isPublic);

export interface CityInput {
  // A new map made in the World Studio: its step, and whether it is the whole world
  studio?: number;
  world?: boolean;
  // null for a new map. A map that exists keeps its name and place.
  id: string | null;
  name: string;
  place: string | null;
  plan: CityPlan;
  image: Uint8Array;
  playersImage: Uint8Array;
  // Of the plan `playersImage` was drawn from
  playersKey: string;
  // The map has a picture of its own, and the DM said to replace it
  replace: boolean;
}

// Both pictures, the plan and its pins. As every new picture, for the DM only until shown.
// Pins of places not on the plan stay where they were.
export function saveCity({ id, name, place, plan, image, playersImage, playersKey, replace, studio, world }: CityInput): string {
  const { atlas, map: old } = id === null ? { atlas: readAtlas(), map: null } : open(id);
  if (old && !old.city && !replace) throw new CampaignError('That map has a picture of its own: replace it from the editor, or save the city as a new map.', 409);
  checkRedraw(old, () => old!.city !== null && same(CityPlanSchema, plan, readCity(old!.id)));
  const players = playersCity(plan);
  const key = cityKey(players);
  if (key !== playersKey) throw new CampaignError('What players know has changed meanwhile: save again.', 409);
  const [ext, playersExt] = [checkImage(image), checkImage(playersImage)];
  const mapId = old?.id ?? crypto.randomBytes(4).toString('hex');
  let before: CityPlan | null = null;
  try {
    before = old?.city ? readPlan(mapId) : null;
  } catch {
    // Then the pins of removed places stay
  }
  const pins = planPins(plan);
  const gone = (page: string) => before !== null && planPins(before).some(p => p.page === page) && !pins.some(p => p.page === page);
  const map: StoredMap = {
    id: mapId,
    name: old?.name ?? cleanName(name),
    place: old ? old.place : place !== null && wikiFor('dm').find(toSlug(place)) ? toSlug(place) : null,
    image: `${mapId}.${ext}`,
    playersImage: `${mapId}-players.${playersExt}`,
    // The same players' picture: a name marked known needs no new showing
    shown: old?.city?.key === key ? old.shown : false,
    drawing: null,
    region: null,
    interior: null,
    dungeon: null,
    city: { pages: planPins(players).map(p => p.page), key, look: CITY_LOOK },
    pins: [...pins, ...(old?.pins ?? []).filter(pin => !gone(pin.page) && !pins.some(p => p.page === pin.page))],
  };
  if (old?.shown && !map.shown) {
    old.shown = false;
    saveAtlas(atlas);
  }
  writeFileAtomic(resolveInCampaign(planFile(mapId)), JSON.stringify(plan, null, 2) + '\n');
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.image}`), image);
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.playersImage}`), playersImage);
  if (old) keepHistory(old, map);
  keepStudio(old, map, { studio, world });
  if (map.locked) keepRedraw(old!, map);
  saveAtlas({ ...atlas, maps: old ? atlas.maps.map(m => (m === old ? map : m)) : [...atlas.maps, map] });
  if (old && old.image !== map.image) removeImage(old.image);
  if (old && old.playersImage !== map.playersImage) removeImage(old.playersImage);
  if (old?.region) removeLand(mapId);
  if (old?.interior) removeInterior(mapId);
  if (old?.dungeon) removeDungeon(mapId);
  return mapId;
}

export function parseInterior(value: unknown): InteriorPlan {
  const parsed = InteriorPlanSchema.safeParse(value);
  if (!parsed.success) throw new CampaignError('That building is not valid.', 400);
  return parsed.data;
}

// The plan of a building, with each room of a page where its pin is now
export function readInterior(id: string): InteriorPlan {
  const { map } = open(id);
  if (!map.interior) throw new CampaignError('That map is not drawn from its plan.', 404);
  const plan = readInteriorPlan(id);
  // Pins stand where the look of its picture puts rooms
  const look = map.interior.look ?? 1;
  return {
    ...plan,
    floors: plan.floors.map(f => ({
      ...f,
      rooms: f.rooms.map(r => {
        const pin = r.page === null ? undefined : map.pins.find(p => p.page === r.page);
        if (!pin) return r;
        const [x, y] = fromPicture(plan, f.id, [pin.x, pin.y], look);
        // A pin that hasn't moved keeps the room's own point
        const [px, py] = toPicture(plan, f.id, [r.x, r.y], look);
        return Math.abs(px - pin.x) < 0.05 && Math.abs(py - pin.y) < 0.05 ? r : { ...r, x, y };
      }),
    })),
  };
}

// What may be drawn, and named, for players
export const playersInterior = (plan: InteriorPlan) => interiorForPlayers(plan, wikiFor('player').isPublic);

export interface InteriorInput {
  // A new map made in the World Studio: its step, and whether it is the whole world
  studio?: number;
  world?: boolean;
  // null for a new map. A map that exists keeps its name and place.
  id: string | null;
  name: string;
  place: string | null;
  plan: InteriorPlan;
  image: Uint8Array;
  playersImage: Uint8Array;
  // Of the plan `playersImage` was drawn from
  playersKey: string;
  // The map has a picture of its own, and the DM said to replace it
  replace: boolean;
}

// Both pictures, the plan and its pins, as for a city
export function saveInterior({ id, name, place, plan, image, playersImage, playersKey, replace, studio, world }: InteriorInput): string {
  const { atlas, map: old } = id === null ? { atlas: readAtlas(), map: null } : open(id);
  if (old && !old.interior && !replace) throw new CampaignError('That map has a picture of its own: replace it from the editor, or save the building as a new map.', 409);
  checkRedraw(old, () => old!.interior !== null && same(InteriorPlanSchema, plan, readInterior(old!.id)));
  const players = playersInterior(plan);
  const key = interiorKey(players);
  if (key !== playersKey) throw new CampaignError('What players know has changed meanwhile: save again.', 409);
  const [ext, playersExt] = [checkImage(image), checkImage(playersImage)];
  const mapId = old?.id ?? crypto.randomBytes(4).toString('hex');
  let before: InteriorPlan | null = null;
  try {
    before = old?.interior ? readInteriorPlan(mapId) : null;
  } catch {
    // Then the pins of removed rooms stay
  }
  const pins = interiorPins(plan).map(({ page, x, y }) => ({ page, x, y }));
  const gone = (page: string) => before !== null && interiorPins(before).some(p => p.page === page) && !pins.some(p => p.page === page);
  const map: StoredMap = {
    id: mapId,
    name: old?.name ?? cleanName(name),
    place: old ? old.place : place !== null && wikiFor('dm').find(toSlug(place)) ? toSlug(place) : null,
    image: `${mapId}.${ext}`,
    playersImage: `${mapId}-players.${playersExt}`,
    // The same players' picture: a name marked known needs no new showing
    shown: old?.interior?.key === key ? old.shown : false,
    drawing: null,
    region: null,
    city: null,
    interior: { pages: interiorPins(players).map(p => p.page), key, look: INTERIOR_LOOK },
    dungeon: null,
    pins: [...pins, ...(old?.pins ?? []).filter(pin => !gone(pin.page) && !pins.some(p => p.page === pin.page))],
  };
  if (old?.shown && !map.shown) {
    old.shown = false;
    saveAtlas(atlas);
  }
  writeFileAtomic(resolveInCampaign(interiorFile(mapId)), JSON.stringify(plan, null, 2) + '\n');
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.image}`), image);
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.playersImage}`), playersImage);
  if (old) keepHistory(old, map);
  keepStudio(old, map, { studio, world });
  if (map.locked) keepRedraw(old!, map);
  saveAtlas({ ...atlas, maps: old ? atlas.maps.map(m => (m === old ? map : m)) : [...atlas.maps, map] });
  if (old && old.image !== map.image) removeImage(old.image);
  if (old && old.playersImage !== map.playersImage) removeImage(old.playersImage);
  if (old?.region) removeLand(mapId);
  if (old?.city) removePlan(mapId);
  if (old?.dungeon) removeDungeon(mapId);
  return mapId;
}


export function parseDungeon(value: unknown): DungeonPlan {
  const parsed = DungeonPlanSchema.safeParse(value);
  if (!parsed.success) throw new CampaignError('That dungeon is not valid.', 400);
  return parsed.data;
}

function openDungeon(id: string) {
  const opened = open(id);
  if (!opened.map.dungeon) throw new CampaignError('That map is not a dungeon drawn from its plan.', 404);
  return opened;
}

// The plan of a dungeon. Its pins follow the plan: rooms move in the editor.
export function readDungeon(id: string): DungeonPlan {
  openDungeon(id);
  return readDungeonPlan(id);
}

// What the party found in a dungeon; nothing for a map not saved yet
export function readPlay(id: string | null): DungeonPlay {
  if (id === null) return emptyPlay();
  openDungeon(id);
  return readPlayOf(id, readDungeonPlan(id));
}

// What players may be shown of a plan, with what the party found in the saved map
export function playersDungeon(plan: DungeonPlan, id: string | null): { seen: Seen; key: string } {
  const saved = id === null ? null : readAtlas().maps.find(m => m.id === id);
  const play = saved?.dungeon ? cleanPlay(withoutNew(readRawPlay(id!), readDungeonPlan(id!), plan), plan) : emptyPlay();
  const seen = seenByPlayers(plan, play);
  return { seen, key: dungeonKey(plan, seen) };
}

// One click at the table. Never part of the drawing: a locked map takes it too.
export function setPlayOf(id: string, change: PlayChange): { play: DungeonPlay; seen: Seen; key: string; outdated: boolean } {
  const { map } = openDungeon(id);
  assertNewLook(map);
  const plan = readDungeonPlan(id);
  let raw: DungeonPlay;
  try {
    raw = setPlay(readRawPlay(id), plan, change);
  } catch (e) {
    throw new CampaignError((e as Error).message, 400);
  }
  writeFileAtomic(resolveInCampaign(playFile(id)), JSON.stringify(raw, null, 2) + '\n');
  const play = cleanPlay(raw, plan);
  const seen = seenByPlayers(plan, play);
  const key = dungeonKey(plan, seen);
  return { play, seen, key, outdated: !map.playersImage || map.dungeon!.key !== key };
}

// The players' picture of what the party found, drawn by the browser. Locked maps take it:
// it isn't the drawing, and versions keep none.
export function savePlayersPicture(id: string, playersImage: Uint8Array, playersKey: string, show: boolean): void {
  const { atlas, map } = openDungeon(id);
  assertNewLook(map);
  const key = currentDungeonKey(id);
  if (key !== playersKey) throw new CampaignError('What players know has changed meanwhile: draw it again.', 409);
  const ext = checkImage(playersImage);
  const same = map.playersImage !== null && map.dungeon!.key === key;
  const old = map.playersImage;
  const next = `${id}-players.${ext}`;
  // A new picture is never on the players' screen before the DM shows it
  if (!show && !same && map.shown) {
    map.shown = false;
    saveAtlas(atlas);
  }
  writeFileAtomic(resolveInCampaign(`${DIR}/${next}`), playersImage);
  map.playersImage = next;
  map.dungeon = { ...map.dungeon, pages: [], key };
  map.shown = show || (same && map.shown);
  saveAtlas(atlas);
  if (old && old !== next) removeImage(old);
}

// What the dungeon's page says about a room, for the DM at the table
export function dungeonRoomLines(id: string, roomId: string): { lines: PageLine[]; page: string | null } {
  const { map } = openDungeon(id);
  const rooms = roomsOf(readDungeonPlan(id));
  const own = rooms.find(r => r.id === roomId);
  if (!own) throw new CampaignError('That room is not in this dungeon.', 404);
  const found = map.place === null ? undefined : wikiFor('dm').find(map.place);
  const body = found ? getEntity(found.relativePath, 'dm')?.body ?? '' : '';
  return { lines: roomLines(body, rooms, roomId), page: own.page };
}

export interface DungeonInput {
  studio?: number;
  world?: boolean;
  id: string | null;
  name: string;
  place: string | null;
  plan: DungeonPlan;
  image: Uint8Array;
  playersImage: Uint8Array;
  // Of the plan and play `playersImage` was drawn from
  playersKey: string;
  replace: boolean;
}

// Both pictures, the plan and its pins, as for a building. The play stays.
export function saveDungeon({ id, name, place, plan, image, playersImage, playersKey, replace, studio, world }: DungeonInput): string {
  const { atlas, map: old } = id === null ? { atlas: readAtlas(), map: null } : open(id);
  if (old && !old.dungeon && !replace) throw new CampaignError('That map has a picture of its own: replace it from the editor, or save the dungeon as a new map.', 409);
  checkRedraw(old, () => old!.dungeon !== null && same(DungeonPlanSchema, plan, readDungeonPlan(old!.id)));
  const { key } = playersDungeon(plan, old?.dungeon ? old.id : null);
  if (key !== playersKey) throw new CampaignError('What players know has changed meanwhile: save again.', 409);
  const [ext, playersExt] = [checkImage(image), checkImage(playersImage)];
  const mapId = old?.id ?? crypto.randomBytes(4).toString('hex');
  let before: DungeonPlan | null = null;
  try {
    before = old?.dungeon ? readDungeonPlan(mapId) : null;
  } catch {
    // Then the pins of removed rooms stay
  }
  const pins = dungeonPins(plan).map(({ page, x, y }) => ({ page, x, y }));
  const gone = (page: string) => before !== null && dungeonPins(before).some(p => p.page === page) && !pins.some(p => p.page === page);
  const map: StoredMap = {
    id: mapId,
    name: old?.name ?? cleanName(name),
    place: old ? old.place : place !== null && wikiFor('dm').find(toSlug(place)) ? toSlug(place) : null,
    image: `${mapId}.${ext}`,
    playersImage: `${mapId}-players.${playersExt}`,
    shown: old?.dungeon?.key === key ? old.shown : false,
    drawing: null,
    region: null,
    city: null,
    interior: null,
    dungeon: { pages: [], key, look: LOOK },
    pins: [...pins, ...(old?.pins ?? []).filter(pin => !gone(pin.page) && !pins.some(p => p.page === pin.page))],
  };
  if (old?.shown && !map.shown) {
    old.shown = false;
    saveAtlas(atlas);
  }
  writeFileAtomic(resolveInCampaign(dungeonFile(mapId)), JSON.stringify(plan, null, 2) + '\n');
  // New rooms start unexplored; a new dungeon on the map starts with nothing found
  if (old?.dungeon && before) writeFileAtomic(resolveInCampaign(playFile(mapId)), JSON.stringify(withoutNew(readRawPlay(mapId), before, plan), null, 2) + '\n');
  else if (!old?.dungeon) fs.rmSync(resolveInCampaign(playFile(mapId)), { force: true });
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.image}`), image);
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.playersImage}`), playersImage);
  if (old) keepHistory(old, map);
  keepStudio(old, map, { studio, world });
  if (map.locked) keepRedraw(old!, map);
  saveAtlas({ ...atlas, maps: old ? atlas.maps.map(m => (m === old ? map : m)) : [...atlas.maps, map] });
  if (old && old.image !== map.image) removeImage(old.image);
  if (old && old.playersImage !== map.playersImage) removeImage(old.playersImage);
  if (old?.region) removeLand(mapId);
  if (old?.city) removePlan(mapId);
  if (old?.interior) removeInterior(mapId);
  return mapId;
}

// The plan file of a drawn map, by kind
export const PLAN_FILES: Record<PlanKind, (id: string) => string> = { land: landFile, city: planFile, interior: interiorFile, dungeon: dungeonFile };

export const planKind = (map: { region: unknown; city: unknown; interior: unknown; dungeon: unknown }): PlanKind | null =>
  map.region ? 'land' : map.city ? 'city' : map.interior ? 'interior' : map.dungeon ? 'dungeon' : null;

export const versionPlanFile = (id: string, n: number, kind: PlanKind) => `${id}@${n}-${kind}.json`;

// Every file of a version, by name in output/maps
export const versionFiles = (id: string, v: StoredVersion) => [v.image, ...(v.playersImage ? [v.playersImage] : []), ...(v.plan ? [versionPlanFile(id, v.n, v.plan)] : [])];

function cleanNote({ date, what }: VersionNote): VersionNote {
  const clean = { date: date.trim(), what: what.trim() };
  if (clean.date.length > 60) throw new CampaignError('Keep the date to 60 characters.', 400);
  if (!clean.what) throw new CampaignError('Say what happened.', 400);
  if (clean.what.length > 300) throw new CampaignError('Keep what happened to 300 characters.', 400);
  return clean;
}

const copyInMaps = (from: string, to: string) => {
  const target = resolveInCampaign(`${DIR}/${to}`);
  writeFileAtomic(target, fs.readFileSync(resolveInCampaign(`${DIR}/${from}`)));
};

// A copy of the map as it is now, as version n
function snapshot(map: StoredMap, n: number, note: VersionNote): StoredVersion {
  const kind = planKind(map);
  const v: StoredVersion = {
    n, ...note, saved: new Date().toISOString(),
    image: map.image.replace(`${map.id}.`, `${map.id}@${n}.`),
    // A dungeon's players' picture shows what the party found then: versions keep none
    playersImage: map.dungeon ? null : map.playersImage?.replace(`${map.id}-players.`, `${map.id}@${n}-players.`) ?? null,
    plan: kind && fs.existsSync(resolveInCampaign(PLAN_FILES[kind](map.id))) ? kind : null,
    drawing: map.drawing, region: map.region, city: map.city, interior: map.interior, dungeon: map.dungeon,
    pins: map.pins.map(p => ({ ...p })),
  };
  copyInMaps(map.image, v.image);
  if (v.playersImage) copyInMaps(map.playersImage!, v.playersImage);
  if (v.plan) copyInMaps(path.basename(PLAN_FILES[v.plan](map.id)), versionPlanFile(map.id, n, v.plan));
  return v;
}

// The first lock makes version 1 from the map as it is. A Studio map's records the latest
// session played, so that it can be corrected until the next one.
function firstLock(map: StoredMap, note: VersionNote): void {
  const v = snapshot(map, 1, cleanNote(note));
  if (map.studio !== undefined) v.before = latestSession();
  map.versions = [v];
  map.locked = true;
}

export function lockMap(id: string, note: VersionNote): void {
  const { atlas, map } = open(id);
  if (map.locked) throw new CampaignError('That map is already locked.', 409);
  if (map.versions) throw new CampaignError('Save a version, or cancel, to lock this map again.', 409);
  firstLock(map, note);
  saveAtlas(atlas);
}

// Before play, a change to a Studio map is a correction of version 1, not a new version
function isCorrectable(map: StoredMap): boolean {
  const v = map.versions;
  return map.studio !== undefined && v?.length === 1 && v[0].before !== undefined && v[0].before === latestSession();
}

// Version 1 becomes the map as it is now, keeping its note. A plan that can't be read would
// replace version 1's good copy: nothing is written then.
function correct(map: StoredMap): void {
  if (map.region) readLand(map.id);
  else if (map.city) readPlan(map.id);
  else if (map.interior) readInteriorPlan(map.id);
  else if (map.dungeon) readDungeonPlan(map.id);
  const old = map.versions![0];
  const v = snapshot(map, 1, { date: old.date, what: old.what });
  v.before = old.before;
  const kept = new Set(versionFiles(map.id, v));
  for (const name of versionFiles(map.id, old)) if (!kept.has(name)) removeImage(name);
  map.versions = [v];
  delete map.shownAtUnlock;
  map.locked = true;
}

export function finishCorrection(id: string): void {
  const { atlas, map } = open(id);
  if (map.locked || !isCorrectable(map)) throw new CampaignError('This map can\'t be corrected any more: save a version instead.', 409);
  correct(map);
  saveAtlas(atlas);
}

export const STUDIO_NOTE: VersionNote = { date: '', what: 'Approved in the World Studio' };

// A Studio step approved: its maps never locked are locked, and those being corrected get
// their new version 1. A map that can't be read is left as it is.
export function lockStudioMaps(n: number): void {
  const atlas = readAtlas();
  let changed = false;
  for (const map of atlas.maps) {
    if (map.studio !== n || map.locked) continue;
    try {
      if (!map.versions) firstLock(map, STUDIO_NOTE);
      else if (isCorrectable(map)) correct(map);
      else continue;
      changed = true;
    } catch {
      // The others still lock
    }
  }
  if (changed) saveAtlas(atlas);
}

// Every change to a locked map's drawing goes through here
function assertUnlocked(map: StoredMap): void {
  if (map.locked) throw new CampaignError('That map is locked: unlock it to change its drawing.', 409);
}

// The pages a drawn map's land or plan puts somewhere: their pins are part of the drawing
function plannedPages(map: StoredMap): Set<string> {
  try {
    if (map.region) return new Set(readLand(map.id).places.flatMap(p => (p.page ? [p.page] : [])));
    if (map.city) return new Set(planPins(readPlan(map.id)).map(p => p.page));
    if (map.interior) return new Set(interiorPins(readInteriorPlan(map.id)).map(p => p.page));
    if (map.dungeon) return new Set(roomsOf(readDungeonPlan(map.id)).flatMap(r => (r.page ? [r.page] : [])));
  } catch {
    // A plan that can't be read puts nothing anywhere
  }
  return new Set();
}

function assertFreePin(map: StoredMap, page: string): void {
  if (map.locked && plannedPages(map).has(toSlug(page))) throw new CampaignError('That pin is part of the locked drawing: unlock the map to move it.', 409);
}

// A locked map's free pins move in its newest version too, so that Cancel puts back what the
// DM saw before Unlock
function pinsInVersion(map: StoredMap): void {
  if (map.locked && map.versions) map.versions[map.versions.length - 1].pins = map.pins.map(p => ({ ...p }));
}

const same = <T>(schema: z.ZodType<T>, a: unknown, b: unknown) => JSON.stringify(schema.parse(a)) === JSON.stringify(schema.parse(b));

// A locked drawn map is saved again only with the same land or plan: Redraw it
function checkRedraw(old: StoredMap | null, unchanged: () => boolean): void {
  if (!old?.locked) return;
  let ok = false;
  try {
    ok = unchanged();
  } catch {
    // A plan that can't be read is not the same one
  }
  if (!ok) assertUnlocked(old);
}

// A saved drawn map keeps its lock and its versions
function keepHistory(old: StoredMap, map: StoredMap): void {
  if (old.locked) map.locked = true;
  if (old.versions) map.versions = old.versions;
  if (old.shownAtUnlock !== undefined) map.shownAtUnlock = old.shownAtUnlock;
}

// A map keeps the Studio step it was made in; only a new one takes the step asked for
function keepStudio(old: StoredMap | null, map: StoredMap, asked: { studio?: number; world?: boolean }): void {
  const from = old ?? { studio: asked.studio, world: asked.world && asked.studio !== undefined ? (true as const) : undefined, notThisOne: undefined };
  if (from.studio !== undefined) map.studio = from.studio;
  if (from.world) map.world = true;
  if (from.notThisOne) map.notThisOne = from.notThisOne;
}

// Redrawn while locked. With a new look it is a new version, and the old picture stays in the
// history; else the newest version gets the new pictures.
function keepRedraw(old: StoredMap, map: StoredMap): void {
  if (isOld(old) && !isCorrectable(map)) map.versions!.push(snapshot(map, map.versions![map.versions!.length - 1].n + 1, { date: '', what: 'New look' }));
  else redrawVersion(map);
}

// Redrawn while locked: the newest version gets the new pictures, as it is the map now
function redrawVersion(map: StoredMap): void {
  const v = map.versions![map.versions!.length - 1];
  const was = [v.image, v.playersImage];
  v.image = map.image.replace(`${map.id}.`, `${map.id}@${v.n}.`);
  v.playersImage = map.dungeon ? null : map.playersImage?.replace(`${map.id}-players.`, `${map.id}@${v.n}-players.`) ?? null;
  copyInMaps(map.image, v.image);
  if (v.playersImage) copyInMaps(map.playersImage!, v.playersImage);
  Object.assign(v, { region: map.region, city: map.city, interior: map.interior, dungeon: map.dungeon, pins: map.pins.map(p => ({ ...p })) });
  for (const name of was) if (name && name !== v.image && name !== v.playersImage) removeImage(name);
}

export function unlockMap(id: string): void {
  const { atlas, map } = open(id);
  if (!map.locked) throw new CampaignError('That map is not locked.', 409);
  delete map.locked;
  map.shownAtUnlock = map.shown;
  saveAtlas(atlas);
}

// An unlocked map with a history: what Save version and Cancel work on
function openUnlocked(id: string) {
  const opened = open(id);
  if (opened.map.locked) throw new CampaignError('That map is locked: unlock it first.', 409);
  if (!opened.map.versions) throw new CampaignError('Lock the map first.', 409);
  return { ...opened, versions: opened.map.versions };
}

// The map as it is now becomes a new version, and is locked again
export function saveVersion(id: string, note: VersionNote): void {
  const { atlas, map, versions } = openUnlocked(id);
  if (isCorrectable(map)) throw new CampaignError('Finish the correction instead: no session was played since this map was approved.', 409);
  const clean = cleanNote(note);
  versions.push(snapshot(map, versions[versions.length - 1].n + 1, clean));
  delete map.shownAtUnlock;
  map.locked = true;
  saveAtlas(atlas);
}

// As if the DM never unlocked: the last version comes back, and Show to players as it was
export function cancelUnlock(id: string): void {
  const { atlas, map, versions } = openUnlocked(id);
  const { done: clean } = bringBack(atlas, map, versions[versions.length - 1]);
  map.shown = map.shownAtUnlock ?? map.shown;
  // A dungeon redrawn with a new look meanwhile: its old picture for players is gone
  if (map.dungeon && !map.playersImage) map.shown = false;
  delete map.shownAtUnlock;
  map.locked = true;
  saveAtlas(atlas);
  clean();
}

// A version's copies become the current files, and its record the map's drawing. Nothing is
// written if a copy is gone; if players would see another picture, the map is hidden first.
// Answers whether it did, and how to remove, once the atlas is saved, the current files the
// version doesn't have.
function bringBack(atlas: Atlas, map: StoredMap, v: StoredVersion): { changed: boolean; done: () => void } {
  for (const name of versionFiles(map.id, v)) {
    if (!fs.existsSync(imagePath(name))) throw new CampaignError(`The copies of version ${v.n} of this map are missing from ${DIR}: it can't come back.`, 500);
  }
  if (v.dungeon) return bringBackDungeon(map, v);
  const changed = !playersBytes(map).equals(fs.readFileSync(imagePath(v.playersImage ?? v.image)));
  if (changed && map.shown) {
    map.shown = false;
    saveAtlas(atlas);
  }
  const was = { image: map.image, playersImage: map.playersImage, kind: planKind(map) };
  const image = v.image.replace(`${map.id}@${v.n}.`, `${map.id}.`);
  const playersImage = v.playersImage?.replace(`${map.id}@${v.n}-players.`, `${map.id}-players.`) ?? null;
  copyInMaps(v.image, image);
  if (v.playersImage) copyInMaps(v.playersImage, playersImage!);
  if (v.plan) copyInMaps(versionPlanFile(map.id, v.n, v.plan), path.basename(PLAN_FILES[v.plan](map.id)));
  Object.assign(map, { image, playersImage, drawing: v.drawing, region: v.region, city: v.city, interior: v.interior, dungeon: v.dungeon, pins: v.pins.map(p => ({ ...p })) });
  return { changed, done: () => {
    if (was.image !== image) removeImage(was.image);
    if (was.playersImage !== playersImage) removeImage(was.playersImage);
    if (was.kind && was.kind !== v.plan) fs.rmSync(resolveInCampaign(PLAN_FILES[was.kind](map.id)), { force: true });
  } };
}

// A dungeon's version has no players' picture: players keep theirs, of what the party found,
// and the map is hidden when it no longer matches the plan that comes back. The play stays.
function bringBackDungeon(map: StoredMap, v: StoredVersion): { changed: boolean; done: () => void } {
  const was = { image: map.image, kind: planKind(map) };
  const kept = map.dungeon?.key ?? null;
  // Names would not stand on a players' picture of another look: it goes
  const gone = (map.dungeon?.look ?? 1) === (v.dungeon?.look ?? 1) ? null : map.playersImage;
  if (gone) map.playersImage = null;
  const image = v.image.replace(`${map.id}@${v.n}.`, `${map.id}.`);
  copyInMaps(v.image, image);
  if (v.plan) copyInMaps(versionPlanFile(map.id, v.n, v.plan), path.basename(PLAN_FILES[v.plan](map.id)));
  Object.assign(map, { image, drawing: v.drawing, region: null, city: null, interior: null, dungeon: { ...v.dungeon, pages: [], key: gone ? null : kept }, pins: v.pins.map(p => ({ ...p })) });
  let fresh: string | null = null;
  try {
    fresh = currentDungeonKey(map.id);
  } catch {
    // A plan that can't be read matches nothing
  }
  const changed = !map.playersImage || fresh !== kept;
  if (changed) map.shown = false;
  return { changed, done: () => {
    removeImage(gone);
    if (was.image !== image) removeImage(was.image);
    if (was.kind && was.kind !== v.plan) fs.rmSync(resolveInCampaign(PLAN_FILES[was.kind](map.id)), { force: true });
  } };
}

// What players would see of a map: their picture, or the DM's
const playersBytes = (map: StoredMap) => fs.readFileSync(imagePath(map.playersImage ?? map.image));

// An old version becomes the map again, as a new version. Players keep seeing the map only
// if their picture is the same.
export function restoreVersion(id: string, n: number, note: VersionNote): void {
  const { atlas, map } = open(id);
  if (!map.locked || !map.versions) throw new CampaignError('Lock the map again before restoring a version.', 409);
  const v = map.versions.find(v => v.n === n);
  if (!v) throw new CampaignError('That version no longer exists: reload the page.', 404);
  const clean = cleanNote(note);
  const { changed, done } = bringBack(atlas, map, v);
  if (changed) map.shown = false;
  map.versions.push(snapshot(map, map.versions[map.versions.length - 1].n + 1, clean));
  saveAtlas(atlas);
  done();
}

// The DM's picture of an old version. Players never get one.
export function readVersionImage(id: string, n: number, mode: SearchMode): { bytes: Buffer<ArrayBuffer>; ext: ImageExt } | null {
  if (mode !== 'dm') return null;
  const v = readAtlas().maps.find(m => m.id === id)?.versions?.find(v => v.n === n);
  if (!v || !fs.existsSync(imagePath(v.image))) return null;
  return { bytes: fs.readFileSync(imagePath(v.image)), ext: path.extname(v.image).slice(1) as ImageExt };
}
