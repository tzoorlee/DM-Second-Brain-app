import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  atlasView, cityKey, deleteMap, finishCorrection, lockMap, lockStudioMaps, refuseTie, updateMap, playersCity, playersRegion, readCity, regionKey, saveCity, saveRegion, saveVersion, unlockMap,
} from '../src/app/utils/atlas';
import { defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import type { Geography } from '../src/app/utils/region/geography';
import { dungeonKey, readDungeon, readPlay, saveDungeon, setPlayOf } from '../src/app/utils/atlas';
import { defaultDungeon, seenByPlayers } from '../src/app/utils/dungeon/check';
import { DungeonPlan, emptyPlay } from '../src/app/utils/dungeon/plan';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
const PLAN: CityPlan = { ...defaultCity(7), places: [] };
const LAND: Geography = { version: 1, seed: 7, km: 60, ground: 'dry', places: [], areas: [], lines: [] };

let root: string;
const file = () => path.join(root, 'output/maps/atlas.json');
const stored = (i = 0) => JSON.parse(fs.readFileSync(file(), 'utf-8')).maps[i];
const only = (mode: 'dm' | 'player') => atlasView(mode).maps[0];
const cityInput = (plan: CityPlan, id: string | null = null) =>
  ({ id, name: 'Ashford', place: null, plan, image: PNG, playersImage: JPG, playersKey: cityKey(playersCity(plan)), replace: false });
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { status?: number }).status;
  }
};
const session = (n: string) => {
  fs.mkdirSync(path.join(root, 'raw/sessions'), { recursive: true });
  fs.writeFileSync(path.join(root, `raw/sessions/session-${n}.md`), '# Session\n');
};
const MOVED: CityPlan = { ...PLAN, seed: PLAN.seed + 1 };
const note = { date: 'day 3', what: 'the fire' };
const regionInput = (geography: Geography, id: string | null = null) =>
  ({ id, name: 'The World', place: null, geography, image: PNG, playersImage: JPG, playersKey: regionKey(playersRegion(geography)) });

describe('maps made in the World Studio', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    writePage(root, 'locations/cities/carda.md', { type: 'city' }, '# Carda');
  });

  it('keeps atlas.json as it was for maps without studio fields', () => {
    saveCity(cityInput(PLAN));
    expect(Object.keys(stored())).not.toEqual(expect.arrayContaining(['studio']));
    expect(fs.readFileSync(file(), 'utf-8')).not.toMatch(/studio|world|notThisOne/);
    expect(only('dm')).not.toHaveProperty('studio');
  });

  it('records the step on a new map', () => {
    saveCity({ ...cityInput(PLAN), studio: 7 });
    expect(stored().studio).toBe(7);
    expect(stored().shown).toBe(false);
    expect(only('dm').studio).toBe(7);
    expect(only('player')).toBeUndefined();
  });

  it('gives players no studio field on a shown map', () => {
    saveCity({ ...cityInput(PLAN), studio: 7 });
    const json = JSON.parse(fs.readFileSync(file(), 'utf-8'));
    json.maps[0].shown = true;
    fs.writeFileSync(file(), JSON.stringify(json));
    expect(only('player')).not.toHaveProperty('studio');
  });

  it('records world only when asked', () => {
    saveRegion({ ...regionInput(LAND), studio: 3, world: true });
    expect(stored().world).toBe(true);
    expect(only('dm').world).toBe(true);
    saveRegion({ ...regionInput(LAND), studio: 3, world: false });
    expect(stored(1)).not.toHaveProperty('world');
  });

  it('ignores studio on an existing map', () => {
    const id = saveCity(cityInput(PLAN));
    saveCity({ ...cityInput(PLAN, id), studio: 7 });
    expect(stored()).not.toHaveProperty('studio');
  });

  it('keeps studio when a Studio map is saved again', () => {
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    saveCity(cityInput(PLAN, id));
    expect(stored().studio).toBe(7);
  });
});

describe('Studio maps locked on approval', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
  });

  it('locks a Studio map with the Studio note', () => {
    saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    expect(stored().locked).toBe(true);
    expect(stored().versions).toHaveLength(1);
    expect(stored().versions[0]).toMatchObject({ n: 1, date: '', what: 'Approved in the World Studio', before: null });
  });

  it('leaves maps of other steps and non-Studio maps alone', () => {
    saveCity({ ...cityInput(PLAN), studio: 8 });
    saveCity(cityInput(PLAN));
    lockStudioMaps(7);
    expect(stored(0)).not.toHaveProperty('locked');
    expect(stored(1)).not.toHaveProperty('locked');
  });

  it('does nothing to a map already locked', () => {
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    const before = fs.readFileSync(file(), 'utf-8');
    lockStudioMaps(7);
    expect(fs.readFileSync(file(), 'utf-8')).toBe(before);
    expect(atlasView('dm').maps.find(m => m.id === id)?.correctable).toBe(true);
  });

  it('rewrites version 1 when corrected before play', () => {
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    unlockMap(id);
    saveCity(cityInput(MOVED, id));
    finishCorrection(id);
    expect(stored().locked).toBe(true);
    expect(stored().versions).toHaveLength(1);
    expect(stored().versions[0]).toMatchObject({ n: 1, what: 'Approved in the World Studio', before: null });
    const copy = JSON.parse(fs.readFileSync(path.join(root, `output/maps/${id}@1-city.json`), 'utf-8'));
    expect(copy.seed).toBe(MOVED.seed);
    expect(readCity(id).seed).toBe(MOVED.seed);
  });

  it('locks a Studio dungeon on approval and corrects it before play, leaving the play alone', () => {
    const D: DungeonPlan = defaultDungeon('crypt', 5);
    const dungeonInput = (plan: DungeonPlan, id: string | null = null) =>
      ({ id, name: 'La Cripta', place: null, plan, image: PNG, playersImage: JPG, playersKey: dungeonKey(plan, seenByPlayers(plan, id ? readPlay(id) : emptyPlay())), replace: false });
    const id = saveDungeon({ ...dungeonInput(D), studio: 7 });
    lockStudioMaps(7);
    expect(stored().locked).toBe(true);
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    unlockMap(id);
    saveDungeon(dungeonInput({ ...D, seed: D.seed + 1 }, id));
    finishCorrection(id);
    expect(stored().versions).toHaveLength(1);
    expect(readDungeon(id).seed).toBe(D.seed + 1);
    expect(JSON.parse(fs.readFileSync(path.join(root, `output/maps/${id}@1-dungeon.json`), 'utf-8')).seed).toBe(D.seed + 1);
    expect(readPlay(id).explored).toEqual(['r1']);
  });

  it('also finishes a correction on approval', () => {
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    unlockMap(id);
    saveCity(cityInput(MOVED, id));
    lockStudioMaps(7);
    expect(stored().locked).toBe(true);
    expect(stored().versions).toHaveLength(1);
    expect(JSON.parse(fs.readFileSync(path.join(root, `output/maps/${id}@1-city.json`), 'utf-8')).seed).toBe(MOVED.seed);
  });

  it('refuses Save version while correctable, and allows it after a session', () => {
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    unlockMap(id);
    expect(atlasView('dm').maps[0].correctable).toBe(true);
    expect(status(() => saveVersion(id, note))).toBe(409);
    session('01');
    expect(atlasView('dm').maps[0].correctable).toBeUndefined();
    expect(status(() => finishCorrection(id))).toBe(409);
    saveVersion(id, note);
    expect(stored().versions).toHaveLength(2);
  });

  it('leaves an unlocked map alone on approval once a session was played', () => {
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    unlockMap(id);
    session('01');
    lockStudioMaps(7);
    expect(stored()).not.toHaveProperty('locked');
  });

  it('sets before when the Atlas locks a Studio map', () => {
    session('02');
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    lockMap(id, note);
    expect(stored().versions[0].before).toBe('session-02');
    const other = saveCity(cityInput(PLAN));
    lockMap(other, note);
    expect(stored(1).versions[0]).not.toHaveProperty('before');
  });

  it('is not correctable with more than one version', () => {
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    session('01');
    unlockMap(id);
    saveVersion(id, note);
    fs.rmSync(path.join(root, 'raw/sessions'), { recursive: true });
    expect(atlasView('dm').maps[0].correctable).toBeUndefined();
  });

  it('skips a map whose plan is missing and locks the rest', () => {
    const a = saveCity({ ...cityInput(PLAN), studio: 7 });
    saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    unlockMap(a);
    fs.rmSync(path.join(root, `output/maps/${a}-city.json`));
    // The correction can't be made: the map stays unlocked and version 1 keeps its plan copy
    expect(() => lockStudioMaps(7)).not.toThrow();
    expect(stored(0)).not.toHaveProperty('locked');
    expect(stored(0).versions[0].plan).toBe('city');
    expect(fs.existsSync(path.join(root, `output/maps/${a}@1-city.json`))).toBe(true);
    expect(stored(1).locked).toBe(true);
  });

  it('refuses to finish a correction from a plan that cannot be read', () => {
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    unlockMap(id);
    const good = fs.readFileSync(path.join(root, `output/maps/${id}@1-city.json`), 'utf-8');
    fs.writeFileSync(path.join(root, `output/maps/${id}-city.json`), '{ broken');
    expect(status(() => finishCorrection(id))).toBe(500);
    expect(fs.readFileSync(path.join(root, `output/maps/${id}@1-city.json`), 'utf-8')).toBe(good);
    expect(stored()).not.toHaveProperty('locked');
  });

  it('survives a map deleted in the Atlas', () => {
    const a = saveCity({ ...cityInput(PLAN), studio: 7 });
    deleteMap(a);
    expect(() => lockStudioMaps(7)).not.toThrow();
  });
});

describe('tying a Studio map to its page', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
  });
  const named = (name: string, extra: object = {}) => saveCity({ ...cityInput(PLAN), name, studio: 7, ...extra });
  const city = (file: string, title: string) => writePage(root, `locations/cities/${file}.md`, { type: 'city' }, `# ${title}`);

  it('offers to tie a Studio map to the page with its name', () => {
    city('città-alta'.normalize('NFD'), 'Città Alta');
    named('città alta');
    expect(only('dm').tie).toEqual({ page: 'città-alta', title: 'Città Alta' });
  });

  it('folds accents too', () => {
    city('città-alta', 'Città Alta');
    named('Citta Alta');
    expect(only('dm').tie).toEqual({ page: 'città-alta', title: 'Città Alta' });
  });

  it('matches the page name when the title differs', () => {
    city('ashford', 'The Port of Ashford');
    named('Ashford');
    expect(only('dm').tie).toEqual({ page: 'ashford', title: 'The Port of Ashford' });
  });

  it('offers nothing for whole-world, non-Studio or already tied maps', () => {
    city('ashford', 'Ashford');
    named('Ashford', { world: true });
    saveCity({ ...cityInput(PLAN), name: 'Ashford' });
    const tied = named('Ashford');
    updateMap(tied, { place: 'ashford' });
    expect(atlasView('dm').maps.map(m => m.tie)).toEqual([undefined, undefined, undefined]);
  });

  it('offers nothing after Not this one', () => {
    city('ashford', 'Ashford');
    const id = named('Ashford');
    refuseTie(id, 'ashford');
    expect(stored().notThisOne).toEqual(['ashford']);
    expect(only('dm').tie).toBeUndefined();
  });

  it('offers nothing to players', () => {
    city('ashford', 'Ashford');
    const id = named('Ashford');
    updateMap(id, { shown: true });
    expect(only('player')).not.toHaveProperty('tie');
  });

  it('offers nothing when two pages match', () => {
    city('ashford', 'Ashford');
    writePage(root, 'locations/places/ashford-keep.md', { type: 'location' }, '# Ashford');
    named('Ashford');
    expect(only('dm').tie).toBeUndefined();
  });

  it('offers nothing for a page that is not a place', () => {
    writePage(root, 'characters/ashford.md', { type: 'npc' }, '# Ashford');
    named('Ashford');
    expect(only('dm').tie).toBeUndefined();
  });

  it('refuses through the atlas route', async () => {
    const { POST } = await import('../src/app/api/atlas/route');
    city('ashford', 'Ashford');
    const id = named('Ashford');
    const res = await POST(new Request('http://x/api/atlas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'not-this-one', id, page: 'ashford' }) }));
    expect(res.status).toBe(200);
    expect((await res.json()).maps[0].tie).toBeUndefined();
  });
});

describe('the save routes', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
  });

  it('pass the Studio step and the whole world on', async () => {
    const { POST } = await import('../src/app/api/atlas/region/route');
    const body = {
      action: 'save', id: null, name: 'The World', place: null, geography: LAND,
      image: PNG.toString('base64'), playersImage: JPG.toString('base64'), playersKey: regionKey(playersRegion(LAND)), studio: 3, world: true,
    };
    const res = await POST(new Request('http://x/api/atlas/region', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    expect(res.status).toBe(200);
    expect(stored()).toMatchObject({ studio: 3, world: true });
  });

  it('finish a correction through the atlas route', async () => {
    const { POST } = await import('../src/app/api/atlas/route');
    const id = saveCity({ ...cityInput(PLAN), studio: 7 });
    lockStudioMaps(7);
    unlockMap(id);
    const act = (body: object) => POST(new Request('http://x/api/atlas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    const res = await act({ action: 'finish-correction', id });
    expect(res.status).toBe(200);
    expect((await res.json()).maps[0]).toMatchObject({ locked: true, correctable: true, history: [{ n: 1 }] });
    expect((await act({ action: 'finish-correction', id })).status).toBe(409);
  });
});
