import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { POST as cityPost } from '../src/app/api/atlas/city/propose/route';
import { POST as regionPost } from '../src/app/api/atlas/region/propose/route';
import { POST as interiorPost } from '../src/app/api/atlas/interior/propose/route';
import { generateBuilding } from '../src/app/utils/generate/building';
import { generateCity } from '../src/app/utils/generate/city';
import { MATCH_DRAFT_REQUEST } from '../src/app/utils/match-wiki';
import type { CityPlan } from '../src/app/utils/city/plan';
import type { Geography } from '../src/app/utils/region/geography';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { saveStep, loadStep } from '../src/app/utils/studio-state';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const plain = { guess: false, reason: '' };
const CITY: CityPlan = { ...generateCity({ what: 'city', size: 'town', water: 'none', walls: 'yes' }, 5), places: [{ page: null, id: 'a1', x: 50, y: 45, landmark: 'inn', ...plain }] };
const LAND: Geography = { version: 1, seed: 7, km: 60, ground: 'dry', places: [{ page: null, id: 'p1', x: 30, y: 50, mark: 'village', ...plain }], areas: [], lines: [] };
const DRAFT = '## Cities\n**Ashford**: a river port with two bridges. The fish market is called La Pesa.\n';

let prompts: string[];
let idea: unknown;
let online: boolean;
const call = async (post: (r: Request) => Promise<Response>, url: string, body: object) => {
  const res = await post(new Request(`http://x${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
const draft = (step = 7, name = 'Ashford') => ({ step, name });

describe('making a Studio map match the draft', () => {
  isolateEnv();
  beforeEach(() => {
    const root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    fs.mkdirSync(path.join(root, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw/world-bible.md'), '# World');
    writePage(root, 'locations/cities/carda.md', { type: 'city' }, '# Carda\n\nWIKI TEXT');
    saveStep({ ...loadStep(7), draft: DRAFT });
    prompts = [];
    online = true;
    const answer = async (system: string, prompt: string) => {
      prompts.push(system + prompt);
      return idea;
    };
    setStudioModel({ name: 'fake', available: async () => online, proposeCityPlan: answer, proposeGeography: answer, proposeInteriorPlan: answer } as unknown as StudioModel);
  });
  afterEach(() => setStudioModel(null));

  it('sends the draft and the plan, not the wiki', async () => {
    idea = CITY;
    const { status } = await call(cityPost, '/api/atlas/city/propose', { place: null, draft: draft(), current: CITY, request: null, match: true });
    expect(status).toBe(200);
    expect(prompts[0]).toContain(MATCH_DRAFT_REQUEST);
    expect(prompts[0]).toContain('two bridges');
    expect(prompts[0]).toContain('"Ashford"');
    expect(prompts[0]).toContain('<map>');
    expect(prompts[0]).not.toContain('<page ');
    expect(prompts[0]).not.toContain('WIKI TEXT');
  });

  it('drops names the draft does not have, and pages the AI makes up', async () => {
    idea = {
      ...CITY,
      districts: CITY.districts.map((d, i) => ({ ...d, name: i === 0 ? 'La Pesa' : 'Invented Quarter', known: false })),
      places: [{ ...CITY.places[0], page: 'carda' }],
    };
    const { body } = await call(cityPost, '/api/atlas/city/propose', { place: null, draft: draft(), current: CITY, request: null, match: true });
    const plan = body.plan as CityPlan;
    expect(plan.districts[0].name).toBe('La Pesa');
    expect(plan.districts.slice(1).every(d => d.name === '')).toBe(true);
    expect(plan.places.every(p => p.page === null)).toBe(true);
  });

  it('fits a region and a building too', async () => {
    idea = LAND;
    expect((await call(regionPost, '/api/atlas/region/propose', { place: null, draft: draft(3, 'The World'), current: LAND, request: null, match: true })).status).toBe(200);
    const house = generateBuilding({ what: 'building', kind: 'tavern', craft: null, size: 'small' }, 3);
    idea = house;
    expect((await call(interiorPost, '/api/atlas/interior/propose', { place: null, draft: draft(7, 'The Drowned Rat'), current: house, request: null, match: true })).status).toBe(200);
    expect(prompts.every(p => !p.includes('<page '))).toBe(true);
  });

  it('needs a map to fit', async () => {
    expect((await call(cityPost, '/api/atlas/city/propose', { place: null, draft: draft(), current: null, request: null, match: true })).status).toBe(400);
  });

  it('refuses a step without maps', async () => {
    expect((await call(cityPost, '/api/atlas/city/propose', { place: null, draft: draft(4), current: CITY, request: null, match: true })).status).toBe(400);
  });

  it('refuses place and draft together, and neither', async () => {
    expect((await call(cityPost, '/api/atlas/city/propose', { place: 'carda', draft: draft(), current: CITY, request: null, match: true })).status).toBe(400);
    expect((await call(cityPost, '/api/atlas/city/propose', { place: null, current: CITY, request: null, match: true })).status).toBe(400);
  });

  it('answers 503 without AI', async () => {
    online = false;
    expect((await call(cityPost, '/api/atlas/city/propose', { place: null, draft: draft(), current: CITY, request: null, match: true })).status).toBe(503);
  });
});
