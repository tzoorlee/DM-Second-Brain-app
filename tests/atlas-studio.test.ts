import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { atlasView, cityKey, playersCity, playersRegion, regionKey, saveCity, saveRegion } from '../src/app/utils/atlas';
import { defaultCity } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';
import type { Geography } from '../src/app/utils/region/geography';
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
});
