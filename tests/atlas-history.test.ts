import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  atlasView, cityKey, createMap, deleteMap, lockMap, playersCity, saveCity, setImage, setPin, updateMap,
} from '../src/app/utils/atlas';
import { defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
const note = { guess: false, reason: 'why' };
const base = defaultCity(7);
const PLAN: CityPlan = {
  ...base,
  places: [{ page: 'palazzo', x: 50, y: 40, landmark: 'palace', ...note }, { page: 'lair', x: 60, y: 60, landmark: 'house', ...note }],
};

let root: string;
const dir = () => path.join(root, 'output/maps');
const file = () => path.join(dir(), 'atlas.json');
const files = () => fs.readdirSync(dir()).sort();
const only = (mode: 'dm' | 'player') => atlasView(mode).maps[0];
const page = (name: string, known = true) => writePage(root, `locations/places/${name}.md`, { type: 'location', pg_known: known }, `# ${name}`);
const cityInput = (plan: CityPlan, id: string | null = null) =>
  ({ id, name: 'Carda', place: 'carda', plan, image: PNG, playersImage: JPG, playersKey: cityKey(playersCity(plan)), replace: false });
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
});
