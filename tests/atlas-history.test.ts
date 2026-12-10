import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  atlasView, cancelUnlock, cityKey, createMap, deleteMap, interiorKey, readImage, readVersionImage, restoreVersion, lockMap, playersCity, playersInterior, playersRegion, readCity, readInterior, readRegion,
  regionKey, removePin, removePlayersImage, saveCity, saveInterior, saveRegion, saveVersion, setImage, setParty, setPin, unlockMap, updateMap,
} from '../src/app/utils/atlas';
import { defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import { defaultInterior } from '../src/app/utils/interior/check';
import type { InteriorPlan } from '../src/app/utils/interior/plan';
import type { Geography } from '../src/app/utils/region/geography';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const PNG2 = Buffer.concat([PNG, Buffer.from('second')]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
const note = { guess: false, reason: 'why' };
const base = defaultCity(7);
const PLAN: CityPlan = {
  ...base,
  places: [{ page: 'palazzo', x: 50, y: 40, landmark: 'palace', ...note }, { page: 'lair', x: 60, y: 60, landmark: 'house', ...note }],
};
const LAND: Geography = {
  version: 1, seed: 7, km: 60, ground: 'dry',
  places: [{ page: 'carda', x: 80, y: 36, mark: 'city', ...note }, { page: 'lair', x: 20, y: 80, mark: 'cave', ...note }],
  areas: [],
  lines: [],
};
const inside = defaultInterior('tavern', 7);
const HOUSE: InteriorPlan = {
  ...inside,
  floors: inside.floors.map(f => (f.level !== 'ground' ? f : { ...f, rooms: f.rooms.map(r => (r.kind === 'kitchen' ? { ...r, page: 'palazzo' } : r)) })),
};

let root: string;
const dir = () => path.join(root, 'output/maps');
const file = () => path.join(dir(), 'atlas.json');
const files = () => fs.readdirSync(dir()).sort();
const only = (mode: 'dm' | 'player') => atlasView(mode).maps[0];
const page = (name: string, known = true) => writePage(root, `locations/places/${name}.md`, { type: 'location', pg_known: known }, `# ${name}`);
const cityInput = (plan: CityPlan, id: string | null = null) =>
  ({ id, name: 'Carda', place: 'carda', plan, image: PNG, playersImage: JPG, playersKey: cityKey(playersCity(plan)), replace: false });
const regionInput = (geography: Geography, id: string | null = null) =>
  ({ id, name: 'Saline', place: null, geography, image: PNG, playersImage: JPG, playersKey: regionKey(playersRegion(geography)) });
const houseInput = (plan: InteriorPlan, id: string | null = null) =>
  ({ id, name: 'Inn', place: null, plan, image: PNG, playersImage: JPG, playersKey: interiorKey(playersInterior(plan)), replace: false });
const stored = () => JSON.parse(fs.readFileSync(file(), 'utf-8')).maps[0];
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { status?: number }).status;
  }
};

describe('map history', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    writePage(root, 'locations/cities/carda.md', { type: 'city' }, '# Carda');
    page('palazzo');
    page('lair', false);
  });

  it('writes a never-locked map exactly as before', () => {
    const a = createMap('World', null, PNG);
    const b = createMap('Carda', 'carda', PNG);
    setPin(a, 'carda', 10, 20);
    const before = fs.readFileSync(file(), 'utf-8');
    updateMap(b, { name: 'Carda' });
    expect(fs.readFileSync(file(), 'utf-8')).toBe(before);
    expect(before).not.toMatch(/locked|versions|shownAtUnlock/);
  });

  it('locks a map as version 1, with a copy of its pictures', () => {
    const id = createMap('World', null, PNG);
    setImage(id, 'players', JPG);
    setPin(id, 'carda', 10, 20);
    lockMap(id, { date: ' 1492-Kythorn-02 ', what: 'Decided' });
    expect(files()).toEqual(['atlas.json', `${id}-players.jpg`, `${id}.png`, `${id}@1-players.jpg`, `${id}@1.png`].sort());
    expect(only('dm')).toMatchObject({ locked: true, history: [{ n: 1, date: '1492-Kythorn-02', what: 'Decided' }] });
    expect(only('dm').history![0].saved).toMatch(/^\d{4}-\d\d-\d\dT/);
    updateMap(id, { shown: true });
    expect(JSON.stringify(atlasView('player'))).not.toMatch(/locked|history|Kythorn/);
  });

  it('copies the plan of a drawn map into the version', () => {
    const id = saveCity(cityInput(PLAN));
    lockMap(id, { date: 'd', what: 'Decided' });
    expect(fs.readFileSync(path.join(dir(), `${id}@1-city.json`), 'utf-8')).toBe(fs.readFileSync(path.join(dir(), `${id}-city.json`), 'utf-8'));
    expect(fs.readFileSync(path.join(dir(), `${id}@1-players.jpg`))).toEqual(JPG);
  });

  it('checks the note', () => {
    const id = createMap('World', null, PNG);
    expect(status(() => lockMap(id, { date: 'x'.repeat(61), what: 'Decided' }))).toBe(400);
    expect(status(() => lockMap(id, { date: 'd', what: '  ' }))).toBe(400);
    expect(status(() => lockMap(id, { date: 'd', what: 'x'.repeat(301) }))).toBe(400);
    expect(files()).toEqual(['atlas.json', `${id}.png`].sort());
    expect(status(() => lockMap(id, { date: '', what: 'Decided' }))).toBeUndefined();
    expect(status(() => lockMap(id, { date: '', what: 'Decided' }))).toBe(409);
  });

  it('deletes a map with every version file', () => {
    const id = saveCity(cityInput(PLAN));
    lockMap(id, { date: 'd', what: 'Decided' });
    deleteMap(id);
    expect(files()).toEqual(['atlas.json']);
  });

  it('refuses a version picture name that leads elsewhere', () => {
    const id = createMap('World', null, PNG);
    lockMap(id, { date: 'd', what: 'Decided' });
    const atlas = JSON.parse(fs.readFileSync(file(), 'utf-8'));
    for (const name of ['../x.png', 'other@1.png', `${id}@2.png`]) {
      atlas.maps[0].versions[0].image = name;
      fs.writeFileSync(file(), JSON.stringify(atlas));
      expect(status(() => atlasView('dm'))).toBe(500);
    }
  });

  it('refuses every change to a locked drawing', () => {
    const id = createMap('World', null, PNG);
    setImage(id, 'players', JPG);
    lockMap(id, { date: 'd', what: 'Decided' });
    const before = [fs.readFileSync(file(), 'utf-8'), files()];
    expect(status(() => setImage(id, 'dm', PNG2))).toBe(409);
    expect(status(() => setImage(id, 'players', PNG2))).toBe(409);
    expect(status(() => removePlayersImage(id))).toBe(409);
    expect([fs.readFileSync(file(), 'utf-8'), files()]).toEqual(before);
  });

  it('refuses a changed plan on a locked city, and redraws the same one with no new version', () => {
    const id = saveCity(cityInput(PLAN));
    lockMap(id, { date: 'd', what: 'Decided' });
    const moved = { ...PLAN, places: PLAN.places.map((p, i) => (i ? p : { ...p, x: 20 })) };
    expect(status(() => saveCity(cityInput(moved, id)))).toBe(409);
    saveCity({ ...cityInput(readCity(id), id), image: PNG2 });
    expect(only('dm')).toMatchObject({ locked: true, history: [{ n: 1 }] });
    expect(fs.readFileSync(path.join(dir(), `${id}@1.png`))).toEqual(PNG2);
    expect(fs.readFileSync(path.join(dir(), `${id}.png`))).toEqual(PNG2);
  });

  it('refuses a changed land on a locked region, and redraws the same one', () => {
    const id = saveRegion(regionInput(LAND));
    lockMap(id, { date: 'd', what: 'Decided' });
    expect(status(() => saveRegion(regionInput({ ...LAND, seed: 8 }, id)))).toBe(409);
    saveRegion({ ...regionInput(readRegion(id), id), image: PNG2 });
    expect(only('dm')).toMatchObject({ locked: true, history: [{ n: 1 }] });
    expect(fs.readFileSync(path.join(dir(), `${id}@1.png`))).toEqual(PNG2);
  });

  it('refuses a changed plan on a locked building, and redraws the same one', () => {
    const id = saveInterior(houseInput(HOUSE));
    lockMap(id, { date: 'd', what: 'Decided' });
    expect(status(() => saveInterior(houseInput({ ...HOUSE, seed: HOUSE.seed + 1 }, id)))).toBe(409);
    saveInterior({ ...houseInput(readInterior(id), id), image: PNG2 });
    expect(only('dm')).toMatchObject({ locked: true, history: [{ n: 1 }] });
    expect(fs.readFileSync(path.join(dir(), `${id}@1.png`))).toEqual(PNG2);
  });

  it('updates the newest version when a redraw changes what players are drawn', () => {
    const id = saveCity(cityInput(PLAN));
    lockMap(id, { date: 'd', what: 'Decided' });
    page('lair', true);
    saveCity({ ...cityInput(readCity(id), id), playersImage: PNG2 });
    expect(stored().versions[0].city).toEqual(stored().city);
    expect(stored().versions[0].city.pages).toContain('lair');
    expect(stored().versions[0].playersImage).toBe(`${id}@1-players.png`);
    expect(files()).not.toContain(`${id}@1-players.jpg`);
    expect(fs.readFileSync(path.join(dir(), `${id}@1-players.png`))).toEqual(PNG2);
  });

  it('locks the pins the plan puts on a drawn map, and only those', () => {
    page('elsewhere');
    const id = saveCity(cityInput(PLAN));
    setPin(id, 'elsewhere', 5, 5);
    expect(only('dm').fixed).toBeUndefined();
    lockMap(id, { date: 'd', what: 'Decided' });
    expect(only('dm').fixed).toEqual(['palazzo', 'lair']);
    expect(status(() => setPin(id, 'palazzo', 1, 1))).toBe(409);
    expect(status(() => removePin(id, 'lair'))).toBe(409);
    setPin(id, 'elsewhere', 6, 6);
    setPin(id, 'carda', 7, 7);
    removePin(id, 'carda');
    expect(stored().versions[0].pins).toEqual(stored().pins);
  });

  it('keeps pins free on a locked picture map, and keeps them in the newest version', () => {
    const id = createMap('World', null, PNG);
    lockMap(id, { date: 'd', what: 'Decided' });
    setPin(id, 'carda', 10, 20);
    expect(only('dm').fixed).toBeUndefined();
    expect(stored().versions[0].pins).toEqual([{ page: 'carda', x: 10, y: 20 }]);
  });

  it('keeps free while locked: party, Show to players, name, page', () => {
    const id = createMap('World', null, PNG);
    lockMap(id, { date: 'd', what: 'Decided' });
    updateMap(id, { name: 'Mondo', place: 'carda', shown: true });
    setParty({ map: id, x: 1, y: 1 });
    expect(only('dm')).toMatchObject({ name: 'Mondo', shown: true, locked: true });
  });

  it('keeps the history when a drawn map is saved while unlocked', () => {
    const id = saveCity(cityInput(PLAN));
    lockMap(id, { date: 'd', what: 'Decided' });
    unlockMap(id);
    saveCity(cityInput({ ...PLAN, places: PLAN.places.slice(1) }, id));
    expect(stored()).toMatchObject({ versions: [{ n: 1 }], shownAtUnlock: false });
    expect(stored().locked).toBeUndefined();
  });

  it('unlocks, saves several edits as one version, and locks again', () => {
    const id = createMap('World', null, PNG);
    lockMap(id, { date: '1492-Kythorn-02', what: 'Decided' });
    unlockMap(id);
    expect(only('dm').locked).toBeUndefined();
    setImage(id, 'dm', JPG);
    setImage(id, 'players', PNG2);
    saveVersion(id, { date: '1492-Kythorn-14', what: 'Fire in the cellar' });
    expect(only('dm')).toMatchObject({ locked: true, history: [{ n: 1 }, { n: 2, date: '1492-Kythorn-14', what: 'Fire in the cellar' }] });
    expect(fs.readFileSync(path.join(dir(), `${id}@2.jpg`))).toEqual(JPG);
    expect(fs.readFileSync(path.join(dir(), `${id}@2-players.png`))).toEqual(PNG2);
    expect(fs.readFileSync(path.join(dir(), `${id}@1.png`))).toEqual(PNG);
    expect(stored().shownAtUnlock).toBeUndefined();
  });

  it('cancels to the last version exactly, across a change of picture type and plan', () => {
    const id = saveCity(cityInput(PLAN));
    setPin(id, 'carda', 3, 3);
    updateMap(id, { shown: true });
    lockMap(id, { date: 'd', what: 'Decided' });
    const snap = () => ({ atlas: fs.readFileSync(file(), 'utf-8'), files: files(), bytes: files().map(f => fs.readFileSync(path.join(dir(), f))) });
    const before = snap();
    unlockMap(id);
    setImage(id, 'dm', JPG);
    setPin(id, 'carda', 9, 9);
    cancelUnlock(id);
    expect(snap()).toEqual(before);
  });

  it('puts back Show to players as it was at Unlock', () => {
    const id = createMap('World', null, PNG);
    lockMap(id, { date: 'd', what: 'Decided' });
    unlockMap(id);
    updateMap(id, { shown: true });
    cancelUnlock(id);
    expect(only('dm').shown).toBe(false);
  });

  it('answers a stale tab with 409 and writes nothing', () => {
    const id = createMap('World', null, PNG);
    expect(status(() => unlockMap(id))).toBe(409);
    expect(status(() => saveVersion(id, { date: 'd', what: 'x' }))).toBe(409);
    expect(status(() => cancelUnlock(id))).toBe(409);
    lockMap(id, { date: 'd', what: 'Decided' });
    const before = [fs.readFileSync(file(), 'utf-8'), files()];
    expect(status(() => saveVersion(id, { date: 'd', what: 'x' }))).toBe(409);
    expect(status(() => cancelUnlock(id))).toBe(409);
    expect(status(() => lockMap(id, { date: 'd', what: 'x' }))).toBe(409);
    expect([fs.readFileSync(file(), 'utf-8'), files()]).toEqual(before);
    unlockMap(id);
    expect(status(() => lockMap(id, { date: 'd', what: 'x' }))).toBe(409);
    expect(status(() => saveVersion(id, { date: 'd', what: '' }))).toBe(400);
    expect(files()).toEqual(before[1]);
  });

  // v1: PNG with JPG for players, carda at 10,20; v2: PNG2 and no players' picture, carda at 50,50
  const twoVersions = () => {
    const id = createMap('World', null, PNG);
    setImage(id, 'players', JPG);
    setPin(id, 'carda', 10, 20);
    lockMap(id, { date: 'd1', what: 'Decided' });
    unlockMap(id);
    setImage(id, 'dm', PNG2);
    removePlayersImage(id);
    setPin(id, 'carda', 50, 50);
    saveVersion(id, { date: 'd2', what: 'Changed' });
    return id;
  };

  it('restores an old version as a new one, with its pictures and pins', () => {
    const id = twoVersions();
    restoreVersion(id, 1, { date: 'd3', what: 'Back to v1' });
    expect(only('dm')).toMatchObject({ locked: true, hasPlayersImage: true, history: [{ n: 1 }, { n: 2 }, { n: 3, date: 'd3', what: 'Back to v1' }] });
    expect(only('dm').pins.map(p => [p.page, p.x, p.y])).toEqual([['carda', 10, 20]]);
    expect(readImage(id, 'dm', 'dm')!.bytes).toEqual(PNG);
    expect(fs.readFileSync(path.join(dir(), `${id}@3-players.jpg`))).toEqual(JPG);
    expect(fs.readFileSync(path.join(dir(), `${id}@2.png`))).toEqual(PNG2);
  });

  it('restores a version without a players picture over one with it', () => {
    const id = twoVersions();
    restoreVersion(id, 1, { date: 'd3', what: 'Back to v1' });
    updateMap(id, { shown: true });
    restoreVersion(id, 2, { date: 'd4', what: 'Back to v2' });
    expect(only('dm')).toMatchObject({ hasPlayersImage: false, shown: false });
    expect(files().filter(f => f.startsWith(`${id}-players`))).toEqual([]);
  });

  it('keeps Show to players only when the players see the same picture', () => {
    const id = createMap('World', null, PNG);
    setImage(id, 'players', JPG);
    lockMap(id, { date: 'd1', what: 'Decided' });
    unlockMap(id);
    setImage(id, 'dm', PNG2);
    saveVersion(id, { date: 'd2', what: 'Only the DM picture' });
    updateMap(id, { shown: true });
    restoreVersion(id, 1, { date: 'd3', what: 'Back to v1' });
    expect(only('dm').shown).toBe(true);
    const other = twoVersions();
    updateMap(other, { shown: true });
    restoreVersion(other, 1, { date: 'd3', what: 'Back to v1' });
    expect(atlasView('dm').maps.find(m => m.id === other)!.shown).toBe(false);
  });

  it('restores only a locked map, and only a version that exists', () => {
    const id = twoVersions();
    expect(status(() => restoreVersion(id, 9, { date: 'd', what: 'x' }))).toBe(404);
    unlockMap(id);
    const before = [fs.readFileSync(file(), 'utf-8'), files()];
    expect(status(() => restoreVersion(id, 1, { date: 'd', what: 'x' }))).toBe(409);
    expect([fs.readFileSync(file(), 'utf-8'), files()]).toEqual(before);
  });

  it('gives old pictures to the DM only', () => {
    const id = twoVersions();
    updateMap(id, { shown: true });
    expect(readVersionImage(id, 1, 'dm')).toEqual({ bytes: PNG, ext: 'png' });
    expect(readVersionImage(id, 1, 'player')).toBeNull();
    expect(readVersionImage(id, 7, 'dm')).toBeNull();
    expect(readVersionImage('nothere', 1, 'dm')).toBeNull();
  });

  it('brings back nothing when a version lost its copies', () => {
    const id = saveCity(cityInput(PLAN));
    lockMap(id, { date: 'd', what: 'Decided' });
    unlockMap(id);
    setImage(id, 'players', PNG2);
    saveVersion(id, { date: 'd2', what: 'Changed' });
    updateMap(id, { shown: true });
    fs.rmSync(path.join(dir(), `${id}@1-city.json`));
    const snap = () => ({ atlas: fs.readFileSync(file(), 'utf-8'), files: files(), bytes: files().map(f => fs.readFileSync(path.join(dir(), f))) });
    const before = snap();
    expect(status(() => restoreVersion(id, 1, { date: 'd', what: 'Back to v1' }))).toBe(500);
    expect(snap()).toEqual(before);
  });

  it('hides the map from players before their picture changes', () => {
    const id = saveCity(cityInput(PLAN));
    lockMap(id, { date: 'd', what: 'Decided' });
    unlockMap(id);
    setImage(id, 'players', PNG2);
    saveVersion(id, { date: 'd2', what: 'Changed' });
    updateMap(id, { shown: true });
    // The plan copy can't be read once the pictures are copied
    fs.rmSync(path.join(dir(), `${id}@1-city.json`));
    fs.mkdirSync(path.join(dir(), `${id}@1-city.json`));
    expect(() => restoreVersion(id, 1, { date: 'd', what: 'Back to v1' })).toThrow();
    expect(stored().shown).toBe(false);
  });

  it('hides the map before Cancel puts back another players picture', () => {
    const id = createMap('World', null, PNG);
    setImage(id, 'players', JPG);
    lockMap(id, { date: 'd', what: 'Decided' });
    unlockMap(id);
    setImage(id, 'players', PNG2);
    updateMap(id, { shown: true });
    fs.rmSync(path.join(dir(), `${id}@1.png`));
    fs.mkdirSync(path.join(dir(), `${id}@1.png`));
    expect(() => cancelUnlock(id)).toThrow();
    expect(stored().shown).toBe(false);
  });
});
