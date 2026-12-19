import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '../src/app/api/atlas/region/route';
import { atlasView, createMap, deleteMap, lockMap, playersRegion, readImage, readRegion, regionKey, removePlayersImage, restoreVersion, saveRegion, setImage, setPin, updateMap } from '../src/app/utils/atlas';
import type { Geography } from '../src/app/utils/region/geography';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
const note = { guess: false, reason: 'why' };
const LAND: Geography = {
  version: 1, seed: 7, km: 60, ground: 'dry',
  places: [{ page: 'carda', x: 80, y: 36, mark: 'city', ...note }, { page: 'lair', x: 20, y: 80, mark: 'cave', ...note }],
  areas: [{ id: 'a1', kind: 'wood', page: null, points: [[0, 0], [9, 0], [0, 9]], ...note }],
  lines: [{ id: 'l1', kind: 'path', page: null, from: 'carda', to: 'lair', via: [], ...note }],
};

let root: string;
const file = (name: string) => path.join(root, 'output/maps', name);
const page = (name: string, known = true) => writePage(root, `locations/places/${name}.md`, { type: 'location', pg_known: known }, `# ${name}`);
const input = (geography: Geography, id: string | null = null) =>
  ({ id, name: 'Saline', place: null, geography, image: PNG, playersImage: JPG, playersKey: regionKey(playersRegion(geography)) });
const save = (geography = LAND, id: string | null = null) => saveRegion(input(geography, id));
const only = (mode: 'dm' | 'player') => atlasView(mode).maps[0];
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { status?: number }).status;
  }
};
const post = async (body: unknown, type = 'application/json') => {
  const res = await POST(new Request('http://x/api/atlas/region', { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};

describe('region maps in the atlas', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    page('carda');
    page('lair', false);
  });

  it('saves both pictures, the pins and the land, for the DM only', () => {
    const id = save();
    expect(only('dm')).toMatchObject({ id, name: 'Saline', shown: false, hasPlayersImage: true, region: { outdated: false } });
    expect(only('dm').pins.map(p => [p.page, p.x, p.y])).toEqual([['carda', 80, 36], ['lair', 20, 80]]);
    expect(atlasView('player').maps).toEqual([]);
    expect(readRegion(id)).toEqual(LAND);
    updateMap(id, { shown: true });
    expect(readImage(id, 'player', 'dm')?.bytes).toEqual(JPG);
    expect(JSON.stringify(atlasView('player'))).not.toMatch(/lair|region":\{/);
    expect(fs.existsSync(file(`${id}-land.json`))).toBe(true);
    deleteMap(id);
    expect(fs.readdirSync(file('.'))).toEqual(['atlas.json']);
  });

  it('gives a place with no page no pin, and shows it to players', () => {
    const land: Geography = { ...LAND, places: [...LAND.places, { page: null, id: 'p1', x: 40, y: 40, mark: 'inn', ...note }] };
    const id = save(land);
    expect(only('dm').pins.map(p => p.page)).toEqual(['carda', 'lair']);
    expect(readRegion(id)).toEqual(land);
    expect(playersRegion(land).places.map(p => p.page ?? p.id)).toEqual(['carda', 'p1']);
  });

  it('saves again: other pins stay, removed places go, the map is hidden', () => {
    const id = save();
    page('inn');
    setPin(id, 'inn', 1, 2);
    setPin(id, 'carda', 70, 30);
    updateMap(id, { shown: true, name: 'Renamed' });
    const current = readRegion(id);
    expect(current.places[0]).toMatchObject({ page: 'carda', x: 70, y: 30 });
    save({ ...current, places: [current.places[0]], lines: [] }, id);
    expect(atlasView('dm').maps).toHaveLength(1);
    expect(only('dm')).toMatchObject({ name: 'Renamed', shown: false });
    expect(only('dm').pins.map(p => [p.page, p.x])).toEqual([['carda', 70], ['inn', 1]]);
  });

  it('refuses a players’ picture drawn before a page became hidden, and changes nothing', () => {
    const id = save();
    updateMap(id, { shown: true });
    const late = input({ ...LAND, seed: 8 }, id);
    const before = fs.readdirSync(file('.')).map(f => fs.readFileSync(file(f), 'utf-8'));
    page('carda', false);
    expect(status(() => saveRegion(late))).toBe(409);
    expect(fs.readdirSync(file('.')).map(f => fs.readFileSync(file(f), 'utf-8'))).toEqual(before);
  });

  it('says when the players’ picture is out of date', () => {
    const id = save();
    updateMap(id, { shown: true });
    page('elsewhere', false);
    setPin(id, 'carda', 1, 1);
    expect(only('dm').region).toEqual({ outdated: false });
    page('lair');
    expect(only('dm').region).toEqual({ outdated: true });
    expect(atlasView('player').maps).toHaveLength(1);
    page('lair', false);
    // Their picture shows a place they should no longer know
    page('carda', false);
    expect(only('dm').region).toEqual({ outdated: true });
    expect(atlasView('player').maps).toEqual([]);
    expect(readImage(id, 'player', 'players')).toBeNull();
    save(LAND, id);
    updateMap(id, { shown: true });
    expect(atlasView('player').maps).toHaveLength(1);
  });

  it('gives way to pictures added by hand', () => {
    const id = save();
    setImage(id, 'players', PNG);
    page('carda', false);
    updateMap(id, { shown: true });
    expect(only('dm').region).toEqual({ outdated: false });
    expect(atlasView('player').maps).toHaveLength(1);
    removePlayersImage(id);
    expect(only('dm').region).toEqual({ outdated: true });
    // Never the DM's picture, with its hidden places
    updateMap(id, { shown: true });
    expect(atlasView('player').maps).toEqual([]);
    expect(readImage(id, 'player', 'dm')).toBeNull();
    setImage(id, 'dm', JPG);
    expect(only('dm').region).toBeUndefined();
    expect(fs.existsSync(file(`${id}-land.json`))).toBe(false);
    expect(status(() => readRegion(id))).toBe(404);
    expect(status(() => save(LAND, id))).toBe(409);
  });

  it('drops the drawn players’ picture with its land', () => {
    for (const bytes of [PNG, JPG]) {
      const id = save();
      updateMap(id, { shown: true });
      setImage(id, 'dm', bytes);
      expect(only('dm')).toMatchObject({ shown: false, hasPlayersImage: false });
      expect(fs.readdirSync(file('.'))).toHaveLength(2);
      deleteMap(id);
    }
  });

  it('saves a new land also when the page it is the map of is gone', () => {
    saveRegion({ ...input(LAND), place: 'renamed' });
    expect(only('dm').place).toBeNull();
  });

  it('keeps the atlas working when the land can’t be read', () => {
    const id = save();
    fs.writeFileSync(file(`${id}-land.json`), '{');
    expect(only('dm').pins).toHaveLength(2);
    expect(status(() => readRegion(id))).toBe(500);
  });

  it('answers the DM only, and JSON only', async () => {
    const id = save();
    const get = (params: Record<string, string>) => GET(new Request(`http://x/api/atlas/region?${new URLSearchParams(params)}`));
    expect((await get({ id })).status).toBe(404);
    expect((await get({ id: createMap('Other', null, PNG), mode: 'dm' })).status).toBe(404);
    expect(await (await get({ id, mode: 'dm' })).json()).toEqual(LAND);
    const players = await post({ action: 'players', geography: LAND });
    expect(players.body.geography.places).toHaveLength(1);
    expect((await post({ action: 'players', geography: LAND }, 'text/plain')).status).toBe(415);
    expect((await post({ action: 'players', geography: { ...LAND, km: 0 } })).status).toBe(400);
    const body = { action: 'save', id: null, name: 'New', place: null, geography: LAND, image: PNG.toString('base64'), playersImage: JPG.toString('base64'), playersKey: players.body.key };
    const made = await post(body);
    expect(readImage(made.body.id, 'dm', 'players')?.bytes).toEqual(JPG);
    expect((await post({ ...body, playersKey: 'old' })).status).toBe(409);
    expect((await post({ ...body, image: 'AAAA' })).status).toBe(400);
  });

  // As 0.30.0 left it: no look
  const makeOld = () => {
    const data = JSON.parse(fs.readFileSync(file('atlas.json'), 'utf-8'));
    for (const m of data.maps) for (const v of [m, ...(m.versions ?? [])]) delete v.region.look;
    fs.writeFileSync(file('atlas.json'), JSON.stringify(data));
  };

  it('leaves a region drawn before as it is until it is redrawn', () => {
    const id = save();
    updateMap(id, { shown: true });
    expect(only('dm').region!.old).toBeUndefined();
    const before = only('dm');
    makeOld();
    expect(only('dm').region).toEqual({ old: true, outdated: false });
    expect(only('dm').pins).toEqual(before.pins);
    expect(readRegion(id)).toEqual(LAND);
    expect(JSON.stringify(atlasView('player'))).not.toContain('"old"');
    save(LAND, id);
    expect(only('dm').region!.old).toBeUndefined();
    expect(only('dm').shown).toBe(true);
  });

  it('gives a locked region redrawn a new version, and keeps the old one', () => {
    const id = save();
    lockMap(id, { date: '', what: 'Ready' });
    makeOld();
    saveRegion({ ...input(LAND, id), image: JPG });
    expect(only('dm').history!.map(v => [v.n, v.what])).toEqual([[1, 'Ready'], [2, 'New look']]);
    expect(only('dm').locked).toBe(true);
    expect(fs.readFileSync(file(`${id}@1.png`))).toEqual(PNG);
    expect(fs.readFileSync(file(`${id}@2.jpg`))).toEqual(JPG);
    save(LAND, id);
    expect(only('dm').history).toHaveLength(2);
    restoreVersion(id, 1, { date: '', what: 'back' });
    expect(only('dm').region!.old).toBe(true);
  });

  it('corrects an old Studio region in place, while it can be corrected', () => {
    const id = saveRegion({ ...input(LAND), studio: 7 });
    lockMap(id, { date: '', what: 'Approved' });
    makeOld();
    save(LAND, id);
    expect(only('dm').history!.map(v => v.what)).toEqual(['Approved']);
    expect(only('dm').region!.old).toBeUndefined();
  });

  it('keeps its look when the players\' picture is replaced or removed by hand', () => {
    const id = save();
    for (const change of [() => setImage(id, 'players', JPG), () => removePlayersImage(id)]) {
      change();
      expect(only('dm').region!.old).toBeUndefined();
    }
  });
});
