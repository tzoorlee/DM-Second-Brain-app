import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '../src/app/api/atlas/city/route';
import { atlasView, cityKey, createMap, playersCity, readCity, lockMap, readImage, removePlayersImage, restoreVersion, saveCity, setImage, setPin, updateMap } from '../src/app/utils/atlas';
import crypto from 'crypto';
import { CityPlanSchema, cityPicture, defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
const note = { guess: false, reason: 'why' };
const base = defaultCity(7);
const PLAN: CityPlan = {
  ...base,
  districts: base.districts.map((d, i) => ({ ...d, known: i === 0 })),
  places: [{ page: 'palazzo', x: 50, y: 40, landmark: 'palace', ...note }, { page: 'lair', x: 60, y: 60, landmark: 'house', ...note }],
};

let root: string;
const file = (name: string) => path.join(root, 'output/maps', name);
const page = (name: string, known = true) => writePage(root, `locations/places/${name}.md`, { type: 'location', pg_known: known }, `# ${name}`);
const input = (plan: CityPlan, id: string | null = null, replace = false) =>
  ({ id, name: 'Carda', place: 'carda', plan, image: PNG, playersImage: JPG, playersKey: cityKey(playersCity(plan)), replace });
const save = (plan = PLAN, id: string | null = null, replace = false) => saveCity(input(plan, id, replace));
const only = (mode: 'dm' | 'player') => atlasView(mode).maps[0];
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { status?: number }).status;
  }
};
const post = async (body: unknown, type = 'application/json') => {
  const res = await POST(new Request('http://x/api/atlas/city', { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};

describe('city maps in the atlas', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    page('carda');
    page('palazzo');
    page('lair', false);
  });

  it('saves both pictures, the pins and the plan, for the DM only', () => {
    const id = save();
    expect(only('dm')).toMatchObject({ id, name: 'Carda', shown: false, hasPlayersImage: true, above: true, city: { outdated: false, unplanned: [] } });
    expect(only('dm').pins.map(p => [p.page, p.x, p.y])).toEqual([['palazzo', 50, 40], ['lair', 60, 60]]);
    expect(atlasView('player').maps).toEqual([]);
    expect(readCity(id)).toEqual(PLAN);
    expect(fs.existsSync(file(`${id}-city.json`))).toBe(true);
    updateMap(id, { shown: true });
    expect(readImage(id, 'player', 'dm')?.bytes).toEqual(JPG);
    expect(JSON.stringify(atlasView('player'))).not.toMatch(/lair|Upper|city":\{/);
  });

  it('gives a place with no page no pin, and shows it to players', () => {
    const plan: CityPlan = { ...PLAN, places: [...PLAN.places, { page: null, id: 'a1', x: 30, y: 30, landmark: 'inn', ...note }] };
    const id = save(plan);
    expect(only('dm').pins.map(p => p.page)).toEqual(['palazzo', 'lair']);
    expect(JSON.parse(fs.readFileSync(file('atlas.json'), 'utf-8')).maps[0].city.pages).toEqual(['palazzo']);
    expect(readCity(id)).toEqual(plan);
    expect(playersCity(plan).places.map(p => p.page ?? p.id)).toEqual(['palazzo', 'a1']);
  });

  it('shows players only the names they know', () => {
    const id = save();
    updateMap(id, { shown: true });
    const names = (mode: 'dm' | 'player') => only(mode).labels.map(l => [l.name, l.known]);
    expect(names('dm')).toEqual([['Market', true], ['Upper town', false], ['Crafts', false], ['Homes', false], ['West gate', false], ['East gate', false]]);
    expect(names('player')).toEqual([['Market', undefined]]);
    const known = { ...PLAN, gates: PLAN.gates.map(g => ({ ...g, known: true })) };
    // Names are not in the picture: ticking one changes no picture
    expect(cityKey(playersCity(known))).toBe(cityKey(playersCity(PLAN)));
    save(known, id);
    updateMap(id, { shown: true });
    expect(names('player')).toEqual([['Market', undefined], ['West gate', undefined], ['East gate', undefined]]);
    save(PLAN, id);
    updateMap(id, { shown: true });
    expect(names('player')).toEqual([['Market', undefined]]);
  });

  it('stays shown when only names change', () => {
    const id = save();
    updateMap(id, { shown: true });
    save({ ...PLAN, gates: PLAN.gates.map(g => ({ ...g, known: true })) }, id);
    expect(only('dm').shown).toBe(true);
    save({ ...PLAN, seed: 9 }, id);
    expect(only('dm').shown).toBe(false);
  });

  it('replaces a picture by hand, keeping its pins, only when asked', () => {
    const id = createMap('Carda', 'carda', PNG);
    page('inn');
    setPin(id, 'palazzo', 10, 10);
    setPin(id, 'inn', 20, 20);
    expect(status(() => save(PLAN, id))).toBe(409);
    save(PLAN, id, true);
    expect(only('dm').pins.map(p => [p.page, p.x, p.y])).toEqual([['palazzo', 50, 40], ['lair', 60, 60], ['inn', 20, 20]]);
    expect(only('dm').city).toEqual({ outdated: false, unplanned: ['inn'] });
    expect(atlasView('dm').maps).toHaveLength(1);
  });

  it('hides the map from players when a drawn page becomes hidden, until drawn again', () => {
    const id = save();
    updateMap(id, { shown: true });
    expect(atlasView('player').maps).toHaveLength(1);
    page('palazzo', false);
    expect(atlasView('player').maps).toEqual([]);
    expect(only('dm').city?.outdated).toBe(true);
    save(readCity(id), id);
    updateMap(id, { shown: true });
    expect(atlasView('player').maps).toHaveLength(1);
  });

  it('is a picture again when one is put by hand, and its plan goes', () => {
    const id = save();
    setImage(id, 'dm', PNG);
    expect(only('dm')).toMatchObject({ hasPlayersImage: false, labels: [] });
    expect(only('dm').city).toBeUndefined();
    expect(fs.existsSync(file(`${id}-city.json`))).toBe(false);
    const other = save();
    removePlayersImage(other);
    updateMap(other, { shown: true });
    expect(atlasView('player').maps.map(m => m.id)).not.toContain(other);
  });

  it('refuses a players’ picture drawn before a page became hidden', () => {
    const late = input(PLAN);
    page('palazzo', false);
    expect(status(() => saveCity(late))).toBe(409);
    expect(fs.existsSync(file('atlas.json'))).toBe(false);
  });

  it('pins the surroundings of the wiki, and hides the map when one becomes hidden', () => {
    page('specchi');
    const plan: CityPlan = { ...PLAN, surroundings: [{ id: 'l1', kind: 'salt-pans', x: 50, y: 85, size: 'large', page: 'specchi', ...note }, { id: 'l2', kind: 'fields', x: 10, y: 10, size: 'small', page: null, ...note }] };
    const id = save(plan);
    expect(only('dm').pins.map(p => [p.page, p.x, p.y])).toEqual([['palazzo', 50, 40], ['lair', 60, 60], ['specchi', 50, 85]]);
    expect(only('dm').city).toEqual({ outdated: false, unplanned: [] });
    setPin(id, 'specchi', 40, 80);
    expect(readCity(id).surroundings[0]).toMatchObject({ x: 40, y: 80 });
    updateMap(id, { shown: true });
    expect(atlasView('player').maps).toHaveLength(1);
    page('specchi', false);
    expect(atlasView('player').maps).toEqual([]);
    expect(only('dm').city?.outdated).toBe(true);
    // Taken off the plan, its pin goes too
    save({ ...plan, surroundings: [plan.surroundings[1]] }, id);
    expect(only('dm').pins.map(p => p.page)).toEqual(['palazzo', 'lair']);
  });

  it('keeps the key of a city saved before surroundings', () => {
    const old: Partial<CityPlan> = CityPlanSchema.parse(cityPicture(playersCity(PLAN)));
    delete old.surroundings;
    expect(cityKey(playersCity(PLAN))).toBe(crypto.createHash('sha256').update(JSON.stringify(old)).digest('hex'));
  });

  it('answers the editor through its route', async () => {
    const id = save();
    const get = (mode: string) => GET(new Request(`http://x/api/atlas/city?id=${id}&mode=${mode}`));
    expect((await get('player')).status).toBe(404);
    expect(await (await get('dm')).json()).toEqual(PLAN);
    expect((await post({ action: 'players', plan: PLAN }, 'text/plain')).status).toBe(415);
    const players = await post({ action: 'players', plan: PLAN });
    expect(players.body.key).toBe(cityKey(playersCity(PLAN)));
    expect(JSON.stringify(players.body)).not.toMatch(/lair|Upper|why/);
    const saved = await post({ action: 'save', id: null, name: 'Again', place: 'carda', plan: PLAN, image: PNG.toString('base64'), playersImage: JPG.toString('base64'), playersKey: players.body.key, replace: false });
    expect(saved.status).toBe(200);
    expect((await post({ action: 'save', plan: 'no' })).status).toBe(400);
  });

  // As 0.29.0 left it: no look
  const makeOld = () => {
    const data = JSON.parse(fs.readFileSync(file('atlas.json'), 'utf-8'));
    for (const m of data.maps) for (const v of [m, ...(m.versions ?? [])]) delete v.city.look;
    fs.writeFileSync(file('atlas.json'), JSON.stringify(data));
  };

  it('leaves a city drawn before as it is until it is redrawn', () => {
    const id = save();
    updateMap(id, { shown: true });
    expect(only('dm').city!.old).toBeUndefined();
    const before = only('dm');
    makeOld();
    expect(only('dm').city).toMatchObject({ old: true, outdated: false });
    expect(only('dm').pins).toEqual(before.pins);
    expect(only('dm').labels).toEqual(before.labels);
    expect(readCity(id)).toEqual(PLAN);
    expect(JSON.stringify(atlasView('player'))).not.toContain('"old"');
    save(PLAN, id);
    expect(only('dm').city!.old).toBeUndefined();
    expect(only('dm').shown).toBe(true);
  });

  it('gives a locked city redrawn a new version, and keeps the old one', () => {
    const id = save();
    lockMap(id, { date: '', what: 'Ready' });
    makeOld();
    saveCity({ ...input(PLAN, id), image: JPG });
    expect(only('dm').history!.map(v => [v.n, v.what])).toEqual([[1, 'Ready'], [2, 'New look']]);
    expect(only('dm').locked).toBe(true);
    expect(fs.readFileSync(file(`${id}@1.png`))).toEqual(PNG);
    expect(fs.readFileSync(file(`${id}@2.jpg`))).toEqual(JPG);
    // Drawn again with the same look: the newest version, as before
    save(PLAN, id);
    expect(only('dm').history).toHaveLength(2);
    restoreVersion(id, 1, { date: '', what: 'back' });
    expect(only('dm').city!.old).toBe(true);
  });

  it('corrects an old Studio city in place, while it can be corrected', () => {
    const id = saveCity({ ...input(PLAN), studio: 7 });
    lockMap(id, { date: '', what: 'Approved' });
    makeOld();
    save(PLAN, id);
    expect(only('dm').history!.map(v => v.what)).toEqual(['Approved']);
    expect(only('dm').city!.old).toBeUndefined();
  });

  it('keeps its look when the players\' picture is replaced or removed by hand', () => {
    const id = save();
    for (const change of [() => setImage(id, 'players', JPG), () => removePlayersImage(id)]) {
      change();
      expect(only('dm').city!.old).toBeUndefined();
    }
  });
});
