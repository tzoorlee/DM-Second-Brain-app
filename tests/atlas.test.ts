import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  atlasView, createMap, deleteMap, mapFor, readImage, removePin, removePlayersImage, setImage, setParty, setPin, updateMap,
} from '../src/app/utils/atlas';
import { imageType } from '../src/app/utils/image-type';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const PNG2 = Buffer.concat([PNG, Buffer.from('second')]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
const WEBP = Buffer.from('RIFF\x01\x01\x01\x01WEBPVP8 ', 'latin1');

let root: string;
const dir = () => path.join(root, 'output/maps');
const file = () => path.join(dir(), 'atlas.json');
const files = () => fs.readdirSync(dir()).sort();
const wiki = (rel: string) => path.join(root, 'wiki', rel);
const only = (mode: 'dm' | 'player') => atlasView(mode).maps[0];
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { status?: number }).status;
  }
};

describe('atlas', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    writePage(root, 'locations/cities/vetralba.md', { type: 'city' }, '# Vetralba');
    writePage(root, 'locations/cities/carda.md', { type: 'city' }, '# Carda');
    writePage(root, 'locations/places/vasca-vuota.md', { type: 'location', pg_known: false }, '# La Vasca Vuota');
  });

  it('starts empty, and a new map is for the DM only', () => {
    expect(atlasView('dm')).toEqual({ maps: [], party: null, language: 'en' });
    expect(fs.existsSync(dir())).toBe(false);
    const id = createMap('  Le  Saline ', null, PNG);
    expect(atlasView('dm').maps).toMatchObject([{ id, name: 'Le Saline', place: null, shown: false, hasPlayersImage: false, pins: [] }]);
    expect(atlasView('player')).toEqual({ maps: [], party: null });
    expect(readImage(id, 'dm', 'dm')).toEqual({ bytes: PNG, ext: 'png' });
    expect(readImage(id, 'player', 'dm')).toBeNull();
    expect(readImage(id, 'player', 'players')).toBeNull();
  });

  it('shows players a shown map, with visible pins only', () => {
    const id = createMap('World', null, PNG);
    setPin(id, 'carda', 10, 20);
    setPin(id, 'vasca-vuota', 30, 40);
    updateMap(id, { shown: true });
    expect(only('dm').pins.map(p => [p.page, p.hidden])).toEqual([['carda', false], ['vasca-vuota', true]]);
    expect(only('player').pins).toEqual([{ page: 'carda', x: 10, y: 20, title: 'Carda', relativePath: 'locations/cities/carda.md', type: 'city', map: null }]);
    expect(JSON.stringify(atlasView('player'))).not.toMatch(/vasca|shown|hidden|PlayersImage/i);
  });

  it('hides a shown map whose page is hidden, deleted or renamed', () => {
    const id = createMap('City', 'vetralba', PNG);
    updateMap(id, { shown: true });
    expect(only('player').place).toEqual({ page: 'vetralba', title: 'Vetralba', relativePath: 'locations/cities/vetralba.md' });
    writePage(root, 'locations/cities/vetralba.md', { type: 'city', pg_known: false }, '# Vetralba, hidden');
    expect(atlasView('player').maps).toEqual([]);
    expect(readImage(id, 'player', 'players')).toBeNull();
    fs.renameSync(wiki('locations/cities/vetralba.md'), wiki('locations/cities/alba.md'));
    expect(atlasView('player').maps).toEqual([]);
    expect(only('dm').place).toEqual({ page: 'vetralba', title: 'vetralba', relativePath: null });
  });

  it('gives players only their own image when there is one', () => {
    const id = createMap('World', null, PNG);
    setImage(id, 'players', JPG);
    expect(atlasView('player').maps).toEqual([]);
    updateMap(id, { shown: true });
    for (const version of ['dm', 'players'] as const) expect(readImage(id, 'player', version)).toEqual({ bytes: JPG, ext: 'jpg' });
    expect(readImage(id, 'dm', 'dm')!.bytes).toEqual(PNG);
    expect(readImage(id, 'dm', 'players')!.bytes).toEqual(JPG);
    expect(files()).toEqual([`${id}-players.jpg`, `${id}.png`, 'atlas.json'].sort());
  });

  it('goes back to DM only when the players image is removed', () => {
    const id = createMap('World', null, PNG);
    setImage(id, 'players', JPG);
    updateMap(id, { shown: true });
    removePlayersImage(id);
    expect(only('dm')).toMatchObject({ shown: false, hasPlayersImage: false });
    expect(readImage(id, 'player', 'players')).toBeNull();
    expect(files()).toEqual([`${id}.png`, 'atlas.json'].sort());
  });

  it('goes back to DM only when the image players see is replaced', () => {
    const id = createMap('World', null, PNG);
    updateMap(id, { shown: true });
    setImage(id, 'dm', PNG2);
    expect(only('dm').shown).toBe(false);
    setImage(id, 'players', JPG);
    updateMap(id, { shown: true });
    setImage(id, 'dm', PNG);
    expect(only('dm').shown).toBe(true);
    expect(readImage(id, 'player', 'dm')!.bytes).toEqual(JPG);
    setImage(id, 'players', PNG2);
    expect(only('dm').shown).toBe(false);
  });

  it('keeps pins when the image is replaced, and deletes the old file', () => {
    const id = createMap('World', null, PNG);
    setPin(id, 'carda', 10, 20);
    setImage(id, 'dm', WEBP);
    expect(only('dm').pins).toHaveLength(1);
    expect(files()).toEqual([`${id}.webp`, 'atlas.json'].sort());
  });

  it('reaches the map of a place with no pin from the place it is in', () => {
    writePage(root, 'locations/dungeons/cripte.md', { type: 'dungeon', pg_known: true, location: '[[carda]]' }, '# Cripte');
    const world = createMap('World', null, PNG);
    const crypt = createMap('Cripte', 'cripte', PNG);
    setPin(world, 'carda', 1, 1);
    const map = (mode: 'dm' | 'player', id: string) => atlasView(mode).maps.find(m => m.id === id)!;
    expect(map('dm', world).pins[0].inside).toEqual([{ id: crypt, name: 'Cripte' }]);
    expect(map('dm', crypt).up).toBe(world);
    // Players get it once both maps are shown, and never by a place they don't know
    updateMap(world, { shown: true });
    expect(map('player', world).pins[0].inside).toBeUndefined();
    updateMap(crypt, { shown: true });
    expect(map('player', world).pins[0].inside).toHaveLength(1);
    writePage(root, 'locations/cities/carda.md', { type: 'city', pg_known: false }, '# Carda');
    expect(map('player', world).pins).toEqual([]);
    expect(map('player', crypt).up).toBeNull();
    // Its own pin comes first
    setPin(world, 'cripte', 5, 5);
    expect(map('dm', world).pins.find(p => p.page === 'carda')!.inside).toBeUndefined();
  });

  it('reaches the map of a place with no pin from the map of its region', () => {
    writePage(root, 'locations/regions/valle.md', { type: 'region', pg_known: true }, '# Valle');
    writePage(root, 'locations/dungeons/cripte.md', { type: 'dungeon', pg_known: false, location: '[[valle]]' }, '# Cripte');
    const valley = createMap('Valle', 'valle', PNG);
    const crypt = createMap('Cripte', 'cripte', PNG);
    const map = (mode: 'dm' | 'player', id: string) => atlasView(mode).maps.find(m => m.id === id)!;
    expect(map('dm', crypt).up).toBe(valley);
    expect(map('dm', valley).inside).toEqual([{ id: crypt, name: 'Cripte' }]);
    // A dungeon players don't know is not named to them
    for (const id of [valley, crypt]) updateMap(id, { shown: true });
    expect(map('player', valley).inside).toBeUndefined();
    setPin(valley, 'cripte', 5, 5);
    expect(map('dm', valley).inside).toBeUndefined();
  });

  it('links a pin to the map of its place, and back up', () => {
    const world = createMap('World', null, PNG);
    const city = createMap('City', 'carda', PNG);
    setPin(world, 'carda', 1, 1);
    const view = atlasView('dm');
    expect(view.maps[0].pins[0].map).toBe(city);
    expect(view.maps.map(m => m.up)).toEqual([null, world]);
    expect(mapFor('locations/cities/carda.md', 'dm')).toBe(city);
    updateMap(world, { shown: true });
    expect(only('player').pins[0].map).toBeNull();
    expect(mapFor('locations/cities/carda.md', 'player')).toBe(world);
    updateMap(world, { shown: false });
    updateMap(city, { shown: true });
    expect(only('player').up).toBeNull();
    expect(mapFor('locations/cities/vetralba.md', 'dm')).toBeNull();
  });

  it('never tells players that a hidden page is on a map', () => {
    const id = createMap('World', null, PNG);
    setPin(id, 'vasca-vuota', 1, 1);
    updateMap(id, { shown: true });
    expect(mapFor('locations/places/vasca-vuota.md', 'dm')).toBe(id);
    expect(mapFor('locations/places/vasca-vuota.md', 'player')).toBeNull();
  });

  it('keeps a hidden place hidden when a public page has the same file name', () => {
    const world = createMap('World', null, PNG);
    const own = createMap('Lair', 'vasca-vuota', PNG);
    setPin(world, 'vasca-vuota', 1, 1);
    updateMap(world, { shown: true });
    updateMap(own, { shown: true });
    for (const title of ['A first', 'Z last']) {
      writePage(root, 'quests/vasca-vuota.md', { type: 'quest' }, `# ${title}`);
      expect(atlasView('player').maps).toMatchObject([{ id: world, pins: [] }]);
      expect(readImage(own, 'player', 'players')).toBeNull();
      expect(mapFor('quests/vasca-vuota.md', 'player')).toBeNull();
    }
  });

  it('finds accented file names in either Unicode form', () => {
    writePage(root, `locations/places/${'città'.normalize('NFD')}.md`, { type: 'location' }, '# C');
    const id = createMap('x', 'città'.normalize('NFC'), PNG);
    setPin(id, 'città'.normalize('NFD'), 1, 1);
    setPin(id, 'città'.normalize('NFC'), 2, 2);
    expect(only('dm').pins).toMatchObject([{ x: 2, title: 'C' }]);
  });

  it('reads pins written by hand with capitals', () => {
    const id = createMap('x', null, PNG);
    setPin(id, 'carda', 1, 1);
    fs.writeFileSync(file(), fs.readFileSync(file(), 'utf-8').replace('"carda"', '"Carda"'));
    setPin(id, 'carda', 2, 2);
    expect(only('dm').pins).toMatchObject([{ page: 'carda', x: 2, title: 'Carda' }]);
  });

  it('tells each mode when its own picture changed', () => {
    const id = createMap('x', null, PNG);
    setImage(id, 'players', JPG);
    updateMap(id, { shown: true });
    fs.utimesSync(path.join(dir(), `${id}-players.jpg`), 1000, 1000);
    expect(only('player').v).toBe(1000000);
    expect(only('dm').v).not.toBe(1000000);
  });

  it('remembers how a map was drawn, for the DM only', () => {
    const drawing = { generator: 'city' as const, name: 'Carda', people: 9000, choices: ['walls'], seed: 48151623 };
    const id = createMap('Carda', 'carda', PNG, drawing);
    setPin(id, 'vetralba', 1, 1);
    updateMap(id, { shown: true });
    expect(only('dm').drawing).toEqual(drawing);
    expect(atlasView('player').maps).toHaveLength(1);
    expect(JSON.stringify(atlasView('player'))).not.toMatch(/drawing|48151623/);
    setImage(id, 'players', JPG);
    expect(only('dm').drawing).toEqual(drawing);
    setImage(id, 'dm', PNG2, { ...drawing, seed: 2 });
    expect(only('dm')).toMatchObject({ drawing: { seed: 2 }, pins: [{ page: 'vetralba' }] });
    // Another picture, not drawn like that, even with the same file name
    setImage(id, 'dm', PNG);
    expect(only('dm').drawing).toBeUndefined();
    setImage(id, 'dm', JPG, drawing);
    expect(only('dm').drawing).toEqual(drawing);
  });

  it('opens a map whose drawing is missing or broken', () => {
    createMap('x', null, PNG);
    const good = JSON.parse(fs.readFileSync(file(), 'utf-8'));
    for (const drawing of [undefined, {}, { generator: 'spaceship' }, { generator: 'city', name: '', people: 1.5, choices: [], seed: 1 }]) {
      fs.writeFileSync(file(), JSON.stringify({ ...good, maps: [{ ...good.maps[0], drawing }] }));
      expect(only('dm').name).toBe('x');
      expect(only('dm').drawing).toBeUndefined();
    }
  });

  it('shows the party flag only on a map the mode can see', () => {
    const id = createMap('World', null, PNG);
    setParty({ map: id, x: 5, y: 6 });
    expect(atlasView('dm').party).toEqual({ map: id, x: 5, y: 6 });
    expect(atlasView('player').party).toBeNull();
    updateMap(id, { shown: true });
    expect(atlasView('player').party).toEqual({ map: id, x: 5, y: 6 });
    setParty(null);
    expect(atlasView('dm').party).toBeNull();
  });

  it('keeps a pin whose page is gone, for the DM only', () => {
    const id = createMap('World', null, PNG);
    setPin(id, 'carda', 1, 2);
    updateMap(id, { shown: true });
    fs.rmSync(wiki('locations/cities/carda.md'));
    expect(only('dm').pins).toMatchObject([{ page: 'carda', title: 'carda', relativePath: null, hidden: true }]);
    expect(only('player').pins).toEqual([]);
    setPin(id, 'carda', 3, 4);
    expect(only('dm').pins[0]).toMatchObject({ x: 3, y: 4 });
    removePin(id, 'carda');
    expect(only('dm').pins).toEqual([]);
  });

  it('adds a pin once and moves it the second time', () => {
    const id = createMap('World', null, PNG);
    setPin(id, 'carda', 1, 2);
    setPin(id, 'Carda', 3, 4);
    expect(only('dm').pins).toMatchObject([{ page: 'carda', x: 3, y: 4 }]);
  });

  it('refuses bad input', () => {
    expect(status(() => createMap(' ', null, PNG))).toBe(400);
    expect(status(() => createMap('x', null, Buffer.from('<svg/>')))).toBe(400);
    expect(status(() => createMap('x', 'nowhere', PNG))).toBe(404);
    expect(status(() => createMap('x', null, Buffer.concat([PNG, Buffer.alloc(30 * 1024 * 1024)])))).toBe(413);
    expect(fs.existsSync(dir())).toBe(false);
    const id = createMap('x', null, PNG);
    const before = fs.readFileSync(file(), 'utf-8');
    for (const [x, y] of [[-1, 0], [0, 101], [NaN, 0]]) {
      expect(status(() => setPin(id, 'carda', x, y))).toBe(400);
      expect(status(() => setParty({ map: id, x, y }))).toBe(400);
    }
    expect(status(() => setPin(id, 'nowhere', 1, 1))).toBe(404);
    expect(status(() => setPin('nope', 'carda', 1, 1))).toBe(404);
    expect(status(() => setParty({ map: 'nope', x: 1, y: 1 }))).toBe(404);
    expect(status(() => updateMap(id, { name: '' }))).toBe(400);
    expect(status(() => setImage(id, 'dm', Buffer.from('GIF89a')))).toBe(400);
    expect(status(() => deleteMap('../x'))).toBe(404);
    expect(fs.readFileSync(file(), 'utf-8')).toBe(before);
    expect(readImage('nope', 'dm', 'dm')).toBeNull();
  });

  it('never overwrites an atlas.json it cannot read', () => {
    const id = createMap('x', null, PNG);
    const good = fs.readFileSync(file(), 'utf-8');
    for (const bad of ['{ broken', '{"version":2}', good.replace(`${id}.png`, '../../.env.local'), good.replace(`"id": "${id}"`, '"id": "copy"'), JSON.stringify({ ...JSON.parse(good), maps: [...JSON.parse(good).maps, ...JSON.parse(good).maps] })]) {
      fs.writeFileSync(file(), bad);
      expect(() => atlasView('dm')).toThrow('output/maps/atlas.json');
      expect(status(() => atlasView('player'))).toBe(500);
      expect(status(() => readImage(id, 'dm', 'dm'))).toBe(500);
      expect(status(() => createMap('y', null, PNG))).toBe(500);
      expect(fs.readFileSync(file(), 'utf-8')).toBe(bad);
      expect(files()).toHaveLength(2);
    }
  });

  it('a map whose image file is missing can still be seen and repaired', () => {
    const id = createMap('x', null, PNG);
    fs.rmSync(path.join(dir(), `${id}.png`));
    expect(only('dm').v).toBe(0);
    expect(readImage(id, 'dm', 'dm')).toBeNull();
    setImage(id, 'dm', PNG2);
    expect(readImage(id, 'dm', 'dm')!.bytes).toEqual(PNG2);
  });

  it('deletes a map with its images, its party flag and nothing else', () => {
    const a = createMap('a', 'carda', PNG);
    const b = createMap('b', null, PNG);
    setImage(a, 'players', JPG);
    setParty({ map: a, x: 1, y: 1 });
    deleteMap(a);
    expect(atlasView('dm')).toMatchObject({ maps: [{ id: b }], party: null });
    expect(files()).toEqual([`${b}.png`, 'atlas.json'].sort());
    expect(fs.existsSync(wiki('locations/cities/carda.md'))).toBe(true);
  });

  it('knows images by their content', () => {
    expect([PNG, JPG, WEBP].map(imageType)).toEqual(['png', 'jpg', 'webp']);
    for (const other of ['<svg xmlns="http://www.w3.org/2000/svg"/>', 'GIF89a', '', 'RIFF1234WAVE']) expect(imageType(Buffer.from(other))).toBeNull();
  });
});
