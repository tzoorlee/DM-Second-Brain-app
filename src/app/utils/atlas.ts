import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { CampaignError } from './campaign-error';
import { ImageExt, imageType } from './image-type';
import { EntitySummary, searchEntities, SearchMode } from './search';
import { resolveInCampaign, writeFileAtomic } from './studio-steps';
import { getCampaignRoot } from './vault';
import { cleanChoices, Drawing, GENERATOR_IDS, MAX_PEOPLE, MAX_SEED } from './watabou';

// The campaign's maps: output/maps/atlas.json and the pictures next to it. This module
// alone decides what players see. The AI and the ingest never read these files.

export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;

const DIR = 'output/maps';
const FILE = `${DIR}/atlas.json`;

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

const MapSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+$/),
  name: z.string(),
  // The wiki page this is the map of, by file name without .md; null for the whole world
  place: slug.nullable(),
  image: imageName,
  // What players see instead of `image`
  playersImage: imageName.nullable(),
  shown: z.boolean(),
  // How `image` was drawn, to draw it again
  drawing: DrawingSchema.nullable().default(null).catch(null),
  pins: z.array(z.object({ page: slug, x: percent, y: percent })),
  // Two maps with one file would change each other's picture
}).refine(m => m.image.startsWith(`${m.id}.`) && (m.playersImage?.startsWith(`${m.id}-players.`) ?? true));

const AtlasSchema = z.object({
  version: z.literal(1),
  maps: z.array(MapSchema).refine(maps => new Set(maps.map(m => m.id)).size === maps.length),
  party: z.object({ map: z.string(), x: percent, y: percent }).nullable(),
});

type Atlas = z.infer<typeof AtlasSchema>;
type StoredMap = z.infer<typeof MapSchema>;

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
  // DM view only: players don't get this pin
  hidden?: boolean;
}

export interface MapView {
  id: string;
  name: string;
  place: { page: string; title: string; relativePath: string | null } | null;
  // Changes with the picture, so that a replaced one is loaded again
  v: number;
  // A map with a pin for this map's place
  up: string | null;
  pins: PinView[];
  // DM view only
  shown?: boolean;
  hasPlayersImage?: boolean;
  drawing?: Drawing;
}

export interface AtlasView {
  maps: MapView[];
  party: { map: string; x: number; y: number } | null;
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

const saveAtlas = (atlas: Atlas) => writeFileAtomic(resolveInCampaign(FILE), JSON.stringify(atlas, null, 2) + '\n');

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
    // A map of a page players can't see, or that is gone, stays hidden even if shown
    seesMap: (map: StoredMap) => mode === 'dm' || (map.shown && (map.place === null || isPublic(map.place))),
  };
}

const imageFor = (map: StoredMap, mode: SearchMode, version: ImageVersion = 'dm') =>
  mode === 'player' ? map.playersImage ?? map.image : version === 'players' ? map.playersImage : map.image;

const imagePath = (name: string) => path.join(getCampaignRoot(), DIR, name);

export function atlasView(mode: SearchMode): AtlasView {
  const atlas = readAtlas();
  const wiki = wikiFor(mode);
  const maps = atlas.maps.filter(wiki.seesMap);
  const page = (slug: string) => {
    const found = wiki.find(slug);
    return { page: slug, title: found?.title ?? slug, relativePath: found?.relativePath ?? null };
  };
  return {
    maps: maps.map(map => ({
      id: map.id,
      name: map.name,
      place: map.place === null ? null : page(map.place),
      v: fs.statSync(imagePath(imageFor(map, mode)!), { throwIfNoEntry: false })?.mtimeMs ?? 0,
      up: maps.find(m => m.id !== map.id && map.place !== null && m.pins.some(p => p.page === map.place))?.id ?? null,
      pins: map.pins.filter(p => wiki.seesPage(p.page)).map(p => ({
        ...page(p.page),
        x: p.x,
        y: p.y,
        type: wiki.find(p.page)?.frontmatter.type,
        map: maps.find(m => m.id !== map.id && m.place === p.page)?.id ?? null,
        ...(mode === 'dm' ? { hidden: !wiki.isPublic(p.page) } : {}),
      })),
      ...(mode === 'dm' ? { shown: map.shown, hasPlayersImage: map.playersImage !== null, drawing: map.drawing ?? undefined } : {}),
    })),
    party: maps.some(m => m.id === atlas.party?.map) ? atlas.party : null,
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
  return (visible.find(m => m.place === slug) ?? visible.find(m => m.pins.some(p => p.page === slug)))?.id ?? null;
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

export function createMap(name: string, place: string | null, bytes: Uint8Array, drawing: Drawing | null = null): string {
  const atlas = readAtlas();
  const ext = checkImage(bytes);
  const id = crypto.randomBytes(4).toString('hex');
  const map: StoredMap = {
    id, name: cleanName(name), place: place === null ? null : existingPage(place), image: `${id}.${ext}`, playersImage: null, shown: false, drawing, pins: [],
  };
  writeFileAtomic(resolveInCampaign(`${DIR}/${map.image}`), bytes);
  saveAtlas({ ...atlas, maps: [...atlas.maps, map] });
  return id;
}

// A new picture is never on the players' screen before the DM shows it again
export function setImage(id: string, version: ImageVersion, bytes: Uint8Array, drawing: Drawing | null = null): void {
  const { atlas, map } = open(id);
  const ext = checkImage(bytes);
  const key = version === 'players' ? 'playersImage' : 'image';
  const old = map[key];
  if (version === 'players' || !map.playersImage) map.shown = false;
  if (version === 'dm') map.drawing = drawing;
  const next = `${id}${version === 'players' ? '-players' : ''}.${ext}`;
  // With the same file name, the map must be hidden before the picture changes
  if (old === next) saveAtlas(atlas);
  writeFileAtomic(resolveInCampaign(`${DIR}/${next}`), bytes);
  if (old === next) return;
  map[key] = next;
  saveAtlas(atlas);
  removeImage(old);
}

// Without their version players would get the DM's picture
export function removePlayersImage(id: string): void {
  const { atlas, map } = open(id);
  const old = map.playersImage;
  if (!old) return;
  map.playersImage = null;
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

export function deleteMap(id: string): void {
  const { atlas, map } = open(id);
  saveAtlas({ ...atlas, maps: atlas.maps.filter(m => m !== map), party: atlas.party?.map === id ? null : atlas.party });
  removeImage(map.image);
  removeImage(map.playersImage);
}

// Adds the page's pin, or moves the one it has
export function setPin(id: string, page: string, x: number, y: number): void {
  const { atlas, map } = open(id);
  checkPosition(x, y);
  const pin = map.pins.find(p => p.page === toSlug(page));
  if (pin) Object.assign(pin, { x, y });
  else map.pins.push({ page: existingPage(page), x, y });
  saveAtlas(atlas);
}

export function removePin(id: string, page: string): void {
  const { atlas, map } = open(id);
  map.pins = map.pins.filter(p => p.page !== toSlug(page));
  saveAtlas(atlas);
}

// Where the characters are. Only the DM moves it.
export function setParty(party: AtlasView['party']): void {
  const atlas = party ? open(party.map).atlas : readAtlas();
  if (party) checkPosition(party.x, party.y);
  saveAtlas({ ...atlas, party });
}
