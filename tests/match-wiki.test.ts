import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { POST as cityPost } from '../src/app/api/atlas/city/propose/route';
import { POST as regionPost } from '../src/app/api/atlas/region/propose/route';
import { POST as interiorPost } from '../src/app/api/atlas/interior/propose/route';
import { generateBuilding } from '../src/app/utils/generate/building';
import { generateCity } from '../src/app/utils/generate/city';
import { MATCH_REQUEST } from '../src/app/utils/match-wiki';
import type { CityPlan } from '../src/app/utils/city/plan';
import type { Geography } from '../src/app/utils/region/geography';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const plain = { guess: false, reason: '' };
const CITY: CityPlan = { ...generateCity({ what: 'city', size: 'town', water: 'none', walls: 'yes' }, 5), places: [{ page: null, id: 'a1', x: 50, y: 45, landmark: 'inn', ...plain }, { page: null, id: 'a2', x: 40, y: 60, landmark: 'temple', ...plain }] };
const LAND: Geography = {
  version: 1, seed: 7, km: 60, ground: 'dry',
  places: [{ page: 'carda', x: 80, y: 36, mark: 'city', ...plain }, { page: null, id: 'p1', x: 30, y: 50, mark: 'village', ...plain }],
  areas: [],
  lines: [{ id: 'l1', kind: 'road', page: null, from: 'p1', to: 'carda', via: [], ...plain }],
};

let prompts: string[];
let idea: unknown;
let online: boolean;
const call = async (post: (r: Request) => Promise<Response>, url: string, body: object) => {
  const res = await post(new Request(`http://x${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};

describe('making a map match the wiki', () => {
  isolateEnv();
  beforeEach(() => {
    const root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    fs.mkdirSync(path.join(root, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw/world-bible.md'), '# World');
    writePage(root, 'locations/regions/saline.md', { type: 'region' }, '# Saline');
    writePage(root, 'locations/cities/carda.md', { type: 'city', region: '"[[saline]]"' }, '# Carda\n\nThe market is La Pesa.');
    writePage(root, 'locations/places/locanda.md', { type: 'location', location: '"[[carda]]"' }, '# Locanda\n\nThe inn by the square.');
    writePage(root, 'locations/places/borgo.md', { type: 'location', region: '"[[saline]]"' }, '# Borgo\n\nA village west of Carda.');
    prompts = [];
    online = true;
    const answer = async (system: string, prompt: string) => {
      prompts.push(system + prompt);
      return idea;
    };
    setStudioModel({ name: 'fake', available: async () => online, proposeCityPlan: answer, proposeGeography: answer, proposeInteriorPlan: answer } as unknown as StudioModel);
  });
  afterEach(() => setStudioModel(null));

  it('sends a city its places with no page by id, gives one its page, and names nothing the text doesn’t', async () => {
    idea = {
      ...CITY,
      districts: CITY.districts.map((d, i) => ({ ...d, name: i === 0 ? 'La Pesa' : 'Borgo Invented', known: false })),
      places: [{ ...CITY.places[0], page: 'locanda' }, CITY.places[1]],
    };
    const { status, body } = await call(cityPost, '/api/atlas/city/propose', { place: 'carda', current: CITY, request: null, match: true });
    expect(status).toBe(200);
    expect(prompts[0]).toContain(MATCH_REQUEST);
    expect(prompts[0]).toContain('"page":null,"id":"a1"');
    expect(prompts[0]).not.toContain('Invent the others');
    expect(prompts[0]).toContain('Not on the map: locanda');
    expect(prompts[0]).toContain('never make up a page');
    const plan = body.plan as CityPlan;
    expect(plan.places).toEqual([{ page: 'locanda', x: 50, y: 45, landmark: 'inn', ...plain }, CITY.places[1]]);
    expect(plan.districts[0].name).toBe('La Pesa');
    expect(plan.districts.slice(1).every(d => d.name === '')).toBe(true);
    expect(plan.districts).toHaveLength(CITY.districts.length);
  });

  it('keeps districts and gates with no name when the AI changes a generated city', async () => {
    idea = CITY;
    const { body } = await call(cityPost, '/api/atlas/city/propose', { place: 'carda', current: CITY, request: 'a well in the square' });
    expect(body.plan.districts).toHaveLength(CITY.districts.length);
    expect(body.plan.gates).toHaveLength(CITY.gates.length);
    expect(body.plan.places).toEqual(CITY.places);
  });

  it('gives a region place its page, and its roads follow', async () => {
    idea = { ...LAND, places: [LAND.places[0], { ...LAND.places[1], page: 'borgo' }], lines: LAND.lines.map(l => ({ ...l, via: [] })) };
    const { status, body } = await call(regionPost, '/api/atlas/region/propose', { place: 'saline', current: LAND, request: null, match: true });
    expect(status).toBe(200);
    expect(prompts[0]).toContain(MATCH_REQUEST);
    expect(prompts[0]).toContain('"page":null,"id":"p1"');
    expect(prompts[0]).toContain('Not on the map: borgo');
    const g = body.geography as Geography;
    expect(g.places[1]).toEqual({ page: 'borgo', x: 30, y: 50, mark: 'village', ...plain });
    expect(g.lines[0]).toMatchObject({ from: 'borgo', to: 'carda' });
  });

  it('keeps a region place with no page that the AI leaves as it is', async () => {
    idea = { ...LAND, lines: LAND.lines.map(l => ({ ...l, via: [] })) };
    const { body } = await call(regionPost, '/api/atlas/region/propose', { place: 'saline', current: LAND, request: 'more woods' });
    expect(body.geography.places).toEqual(LAND.places);
    expect(body.geography.lines[0]).toMatchObject({ from: 'p1', to: 'carda' });
  });

  it('asks a building to match its page', async () => {
    const plan = generateBuilding({ what: 'building', kind: 'tavern', craft: null, size: 'medium' }, 3);
    idea = plan;
    const { status } = await call(interiorPost, '/api/atlas/interior/propose', { place: 'locanda', current: plan, request: null, match: true });
    expect(status).toBe(200);
    expect(prompts[0]).toContain(MATCH_REQUEST);
  });

  it('adds no place without a page the map didn’t have: players would see it', async () => {
    idea = { ...CITY, places: [...CITY.places, { page: null, id: null, x: 30, y: 30, landmark: 'temple', ...plain }, { page: null, id: 'a9', x: 70, y: 70, landmark: 'inn', ...plain }] };
    const { body } = await call(cityPost, '/api/atlas/city/propose', { place: 'carda', current: CITY, request: 'a shrine', match: false });
    expect(body.plan.places).toEqual(CITY.places);
    expect(body.dropped.join(' ')).toContain('without a page');
  });

  it('keeps a road on its place when the model adds a place with no id before it', async () => {
    idea = { ...LAND, places: [{ page: null, id: null, x: 10, y: 10, mark: 'inn', ...plain }, ...LAND.places.slice().reverse()], lines: LAND.lines.map(l => ({ ...l, via: [] })) };
    const { body } = await call(regionPost, '/api/atlas/region/propose', { place: 'saline', current: LAND, request: 'an inn' });
    const g = body.geography as Geography;
    expect(g.places.map(p => p.id ?? p.page)).toEqual(['p1', 'carda']);
    expect(g.places.find(p => p.id === 'p1')).toMatchObject({ x: 30, y: 50 });
    expect(g.lines[0]).toMatchObject({ from: 'p1', to: 'carda' });
  });

  it('changes nothing without the AI', async () => {
    online = false;
    const { status } = await call(cityPost, '/api/atlas/city/propose', { place: 'carda', current: CITY, request: null, match: true });
    expect(status).toBe(503);
    expect(prompts).toEqual([]);
  });
});
