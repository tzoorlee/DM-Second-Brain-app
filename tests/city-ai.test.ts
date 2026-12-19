import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { POST } from '../src/app/api/atlas/city/propose/route';
import { createMap } from '../src/app/utils/atlas';
import { defaultCity } from '../src/app/utils/city/check';
import { cityWarnings } from '../src/app/utils/city/draw';
import type { CityPlan } from '../src/app/utils/city/plan';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const note = { guess: true, reason: 'why' };
const CURRENT: CityPlan = { ...defaultCity(7), places: [{ page: 'piazza', x: 50, y: 50, landmark: 'none', guess: false, reason: '' }] };
const IDEA = {
  size: 'medium', walls: true, water: { kind: 'none', angle: 0, harbour: false },
  squares: [{ x: 52, y: 50, ...note }],
  districts: [{ name: 'La Pesa', kind: 'market', x: 52, y: 52, outside: false, known: false, ...note }],
  gates: [{ name: 'Porta della Via Bianca', x: 28, y: 52, road: 'via-bianca', known: false, ...note }],
  places: [{ page: 'piazza', x: 1, y: 1, landmark: 'none', ...note }, { page: 'shop', x: 60, y: 60, landmark: 'house', ...note }, { page: 'atlantis', x: 2, y: 2, landmark: 'palace', ...note }],
};

let root: string;
let prompts: string[];
let idea: unknown;
let online: boolean;
const post = async (body: object, type = 'application/json') => {
  const res = await POST(new Request('http://x/api/atlas/city/propose', { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify({ place: 'carda', current: null, request: null, ...body }) }));
  return { status: res.status, body: await res.json() };
};

describe('city proposals', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    fs.mkdirSync(path.join(root, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw/world-bible.md'), '# World\n\nSalt everywhere.');
    writePage(root, 'locations/regions/saline.md', { type: 'region' }, '# Saline');
    writePage(root, 'locations/cities/carda.md', { type: 'city', region: '"[[saline]]"' }, '# Carda\n\n4000 people.\n\n## Secrets (DM only)\n- A sunken gate');
    writePage(root, 'locations/places/piazza.md', { type: 'location', location: '"[[carda]]"' }, '# Piazza');
    writePage(root, 'locations/places/bottega.md', { type: 'location', location: '"[[piazza]]"', pg_known: false }, '# Bottega\n\nIn the square.');
    writePage(root, 'locations/places/shop.md', { type: 'location', location: '"[[carda]]"' }, '# Shop\n\n' + 'x'.repeat(9000));
    writePage(root, 'locations/places/via-bianca.md', { type: 'location', region: '"[[saline]]"' }, '# Via Bianca\n\nThe white road, from the west.');
    writePage(root, 'locations/cities/vetra.md', { type: 'city', region: '"[[saline]]"' }, '# Vetra\n\nGlass city.');
    writePage(root, 'locations/places/vetra-inn.md', { type: 'location', location: '"[[vetra]]"' }, '# Vetra inn\n\nAn inn of another city.');
    createMap('Hidden atlas name', null, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    prompts = [];
    online = true;
    idea = IDEA;
    setStudioModel({
      name: 'fake',
      available: async () => online,
      proposeCityPlan: async (system: string, prompt: string) => {
        prompts.push(system + prompt);
        return idea;
      },
    } as unknown as StudioModel);
  });
  afterEach(() => setStudioModel(null));

  it('proposes a city from the world bible, the city and the places inside it', async () => {
    const { status, body } = await post({});
    expect(status).toBe(200);
    expect(body.plan).toMatchObject({ size: 'medium', squares: [{ id: 's1' }], districts: [{ id: 'd1', name: 'La Pesa' }], gates: [{ id: 'g1', road: 'via-bianca' }] });
    expect(body.plan.places.map((p: { page: string }) => p.page)).toEqual(['piazza', 'shop']);
    expect(body.dropped).toEqual(['atlantis: not in the wiki']);
    for (const text of ['Salt everywhere.', '4000 people', 'A sunken gate', 'id="bottega" type="location" hidden="yes"', 'In the square.', 'id="via-bianca"', 'The white road']) expect(prompts[0]).toContain(text);
    expect(prompts[0]).not.toMatch(/An inn of another city|Hidden atlas name|x{4001}/);
  });

  describe('buildings the pages name, with no page', () => {
    const extra = (more: object) => ({ page: null, id: null, x: 45, y: 45, landmark: 'stable', ...note, ...more });
    const add = async (place: object, body: object) => {
      idea = { ...IDEA, places: [...IDEA.places, place] };
      return (await post(body)).body.plan.places.filter((p: { page: string | null }) => p.page === null);
    };
    beforeEach(() => writePage(root, 'locations/cities/carda.md', { type: 'city' }, '# Carda\n\nThe old **stables** lean on the wall.\n\n## Secrets (DM only)\nA chapel under the keep.'));

    it('are drawn in a castle, when players know of them', async () => {
      expect(await add(extra({ quote: 'The old stables lean' }), { castle: true })).toMatchObject([{ id: 'a1', landmark: 'stable' }]);
      expect(JSON.stringify(await add(extra({ quote: 'The old stables lean' }), { castle: true }))).not.toContain('quote');
      expect(prompts[0]).toContain('every building of the castle that its page names');
    });

    it('are refused when only the secrets name them, when not quoted, or with nothing to see', async () => {
      for (const more of [{ quote: 'A chapel under the keep' }, { quote: 'In the square.' }, { quote: null }, {}, { quote: 'The old stables lean', landmark: 'none' }]) expect(await add(extra(more), { castle: true })).toEqual([]);
    });

    it('are added to a city only when the DM asks for a change', async () => {
      const quote = 'The old stables lean';
      expect(await add(extra({ quote }), {})).toEqual([]);
      expect(await add(extra({ quote }), { current: CURRENT, request: 'the stables' })).toMatchObject([{ id: 'a1' }]);
      expect(await add(extra({ quote }), { current: CURRENT, request: null })).toEqual([]);
    });

    it('stand on the shore, not in the sea', async () => {
      const sea = { kind: 'coast' as const, angle: 270, harbour: true };
      idea = { ...IDEA, water: sea, places: [extra({ quote: 'The old stables lean', landmark: 'tower', x: 60, y: 92 })] };
      const { plan } = (await post({ current: { ...CURRENT, water: sea }, request: 'the lighthouse' })).body;
      expect(cityWarnings(plan).filter(w => w.problem === 'water')).toEqual([]);
      expect(plan.places[0].y).toBeGreaterThan(55);
    });

    it('never take the id of one on the map', async () => {
      const current = { ...CURRENT, places: [...CURRENT.places, { page: null, id: 'a1', x: 60, y: 40, landmark: 'inn', guess: false, reason: '' }] };
      idea = { ...IDEA, places: [extra({ quote: 'The old stables lean' }), current.places[1]] };
      const { body } = await post({ current, request: 'the stables' });
      expect(body.plan.places.map((p: { id: string }) => p.id)).toEqual(['a2', 'a1']);
    });
  });

  it('never decides by itself what players know', async () => {
    idea = { ...IDEA, districts: [{ ...IDEA.districts[0], known: true }, { ...IDEA.districts[0], name: 'Lo Staio', known: true }], gates: [{ ...IDEA.gates[0], known: true }] };
    expect((await post({})).body.plan.districts.map((d: { known: boolean }) => d.known)).toEqual([false, false]);
    const current = { ...CURRENT, districts: [{ ...CURRENT.districts[0], name: 'La Pesa', known: true }] };
    const { body } = await post({ current, request: 'More districts' });
    expect(body.plan.districts.map((d: { name: string; known: boolean }) => [d.name, d.known])).toEqual([['La Pesa', true], ['Lo Staio', false]]);
    expect(body.plan.gates[0].known).toBe(false);
  });

  it('places the land around, from pages around the city too', async () => {
    const land = (kind: string, page: string | null) => ({ kind, x: 50, y: 85, size: 'large', page, ...note });
    idea = { ...IDEA, size: 'village', surroundings: [land('salt-pans', 'via-bianca'), land('wood', 'atlantis'), land('fields', 'shop'), land('pasture', 'carda')] };
    const { body } = await post({});
    expect(body.plan.size).toBe('village');
    expect(body.plan.surroundings.map((l: { kind: string; page: string | null }) => [l.kind, l.page])).toEqual([['salt-pans', 'via-bianca'], ['wood', null], ['fields', 'shop'], ['pasture', null]]);
    expect(body.plan.places.map((p: { page: string }) => p.page)).toEqual(['piazza']);
    expect(prompts[0]).toMatch(/village up to about 500/);
    expect(prompts[0]).toMatch(/surroundings/);
    // A surrounding's page is on the map: nothing new to add
    const current = { ...CURRENT, places: [...CURRENT.places, { page: 'bottega', x: 40, y: 40, landmark: 'house', guess: false, reason: '' }], surroundings: [{ id: 'l1', kind: 'fields', x: 1, y: 1, size: 'small', page: 'shop', guess: false, reason: '' }] };
    expect((await post({ current })).status).toBe(409);
  });

  it('keeps the ids, and so the shapes, of the land the AI leaves as it was', async () => {
    const l = (id: string, kind: string, x: number, page: string | null = null) => ({ id, kind, x, y: 80, size: 'large', page, guess: false, reason: '' });
    const current = { ...CURRENT, surroundings: [l('l2', 'salt-pans', 30), l('l3', 'wood', 70)] };
    idea = { ...IDEA, surroundings: [l('x', 'salt-pans', 30), l('x', 'wood', 70), l('x', 'graveyard', 50)] };
    const { body } = await post({ current, request: 'A graveyard' });
    expect(body.plan.surroundings.map((s: { id: string; kind: string }) => [s.id, s.kind])).toEqual([['l2', 'salt-pans'], ['l3', 'wood'], ['l1', 'graveyard']]);
  });

  it('adds what is new and never moves the rest', async () => {
    const { body } = await post({ current: CURRENT });
    expect(body.plan).toEqual({ ...CURRENT, places: [...CURRENT.places, { page: 'shop', x: 60, y: 60, landmark: 'house', ...note }] });
    expect(prompts[0]).toContain('Not on the map: bottega, shop');
    const places = ['piazza', 'bottega', 'shop'].map(page => ({ ...CURRENT.places[0], page }));
    expect((await post({ current: { ...CURRENT, places } })).status).toBe(409);
    expect(prompts).toHaveLength(1);
  });

  it('changes what the DM asks for, keeping the seed', async () => {
    const { body } = await post({ current: CURRENT, request: 'A harbour to the east' });
    expect(body.plan).toMatchObject({ seed: 7, districts: [{ name: 'La Pesa' }] });
    expect(prompts[0]).toContain('A harbour to the east');
  });

  it('refuses an unusable answer, and asks nothing without the AI', async () => {
    for (const bad of [null, 'no']) {
      idea = bad;
      expect((await post({})).status).toBe(502);
    }
    expect((await post({ place: 'nowhere' })).status).toBe(404);
    expect((await post({}, 'text/plain')).status).toBe(415);
    expect((await post({ current: { seed: 1 } })).status).toBe(400);
    online = false;
    const before = prompts.length;
    expect((await post({})).status).toBe(503);
    expect(prompts).toHaveLength(before);
  });

  describe('castles', () => {
    const CASTLE_IDEA = { ...IDEA, size: 'castle', moat: true, districts: [], places: [{ page: 'mastio', x: 50, y: 40, landmark: 'keep', ...note }, { page: 'sala-del-mastio', x: 50, y: 40, landmark: 'hall', ...note }] };
    beforeEach(() => {
      writePage(root, 'locations/places/rocca.md', { type: 'location', location: '"[[carda]]"' }, '# La Rocca\n\nA castle over the salt.');
      writePage(root, 'locations/places/mastio.md', { type: 'location', location: '"[[rocca]]"' }, '# Il mastio\n\nThe keep.');
      writePage(root, 'locations/places/sala-del-mastio.md', { type: 'location', location: '"[[mastio]]"' }, '# La sala del mastio\n\nA room of the keep.');
      idea = CASTLE_IDEA;
    });

    it('draws a castle from its page and the buildings directly in it, with its moat', async () => {
      const { status, body } = await post({ place: 'rocca', castle: true });
      expect(status).toBe(200);
      expect(body.plan).toMatchObject({ size: 'castle', moat: true, districts: [] });
      expect(body.plan.places.map((p: { page: string }) => p.page)).toEqual(['mastio']);
      expect(body.dropped.some((d: string) => d.startsWith('sala-del-mastio:'))).toBe(true);
      expect(prompts[0]).toContain('Draw the castle "rocca"');
      expect(prompts[0]).toContain('The keep.');
      expect(prompts[0]).not.toContain('A room of the keep.');
    });

    it('keeps a castle a castle when the DM asks for a change', async () => {
      const current: CityPlan = { ...defaultCity(4, 'castle'), places: [{ page: 'mastio', x: 50, y: 40, landmark: 'keep', guess: false, reason: '' }] };
      idea = { ...CASTLE_IDEA, size: 'large', districts: IDEA.districts, moat: false };
      const { status, body } = await post({ place: 'rocca', current, request: 'stables by the gate' });
      expect(status).toBe(200);
      expect(body.plan).toMatchObject({ size: 'castle', districts: [] });
      expect(body.plan.moat).toBeUndefined();
      expect(prompts[0]).toContain('"moat":false');
    });
  });
});
