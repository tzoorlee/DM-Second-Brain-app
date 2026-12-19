import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '../src/app/api/atlas/check/route';
import { atlasView, cityKey, createMap, deleteMap, interiorKey, lockMap, playersCity, playersInterior, saveCity, saveInterior, updateMap } from '../src/app/utils/atlas';
import { defaultCity } from '../src/app/utils/city/check';
import type { InteriorPlan } from '../src/app/utils/interior/plan';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const room = (id: string, name: string, secret = false) => ({ id, kind: 'hall' as const, name, x: 50, y: 50, size: 'medium' as const, known: false, secret, page: null, guess: false, reason: '' });
const INN: InteriorPlan = { version: 1, seed: 1, kind: 'tavern', craft: null, size: 'medium', floors: [{ id: 'f1', level: 'ground', secret: false, rooms: [room('r1', 'Cantina', true), room('r2', 'Torre'), room('r3', 'Sala')] }] };
const BODY = '# Il Gallo\n\nLa Sala è calda. La Cantina è piena. Sul tetto c’è un’altana di legno.\n\n## Secrets (DM only)\nDietro il camino c’è uno studiolo.';

let root: string;
let prompts: string[];
let answer: { name: string; quote: string; why: string }[];
let online: boolean;
const file = (name: string) => path.join(root, 'output/maps', name);
const page = (body: string) => writePage(root, 'locations/places/gallo.md', { type: 'location', pg_known: true }, body);
const saveInn = (plan = INN, id: string | null = null) => saveInterior({ id, name: 'Il Gallo', place: 'gallo', plan, image: PNG, playersImage: PNG, playersKey: interiorKey(playersInterior(plan)), replace: false });
const saveTown = () => {
  const plan = defaultCity(3);
  return saveCity({ id: null, name: 'Il Gallo', place: 'gallo', plan, image: PNG, playersImage: PNG, playersKey: cityKey(playersCity(plan)), replace: false });
};
const get = async (id: string, mode = 'dm') => {
  const res = await GET(new Request(`http://x/api/atlas/check?id=${id}&mode=${mode}`));
  return { status: res.status, body: await res.json() };
};
const post = async (body: object) => {
  const res = await POST(new Request('http://x/api/atlas/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
const seen = (body: { findings: { kind: string; name: string }[] }) => body.findings.map(f => `${f.kind} ${f.name}`);

describe('map and page', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    page(BODY);
    prompts = [];
    answer = [];
    online = true;
    setStudioModel({
      name: 'fake',
      available: async () => online,
      findMissing: async (system: string, prompt: string) => {
        prompts.push(system + prompt);
        return answer;
      },
    } as unknown as StudioModel);
  });
  afterEach(() => setStudioModel(null));

  it('lists what differs for the DM, with no AI, and nothing for anyone else', async () => {
    const id = saveInn();
    const { body } = await get(id);
    expect(seen(body)).toEqual(['told Cantina', 'absent Torre']);
    expect(body.looked).toBe('never');
    expect((await get(id, 'player')).status).toBe(404);
    expect(prompts).toEqual([]);
    expect(fs.existsSync(file(`${id}-check.json`))).toBe(false);
  });

  it('keeps what is ignored away until the page changes on that point', async () => {
    const id = saveInn();
    const keys = (await get(id)).body.findings.map((f: { key: string }) => f.key);
    expect((await post({ action: 'ignore', id, keys })).body.findings).toEqual([]);
    page(BODY + '\n\nAltro.');
    expect((await get(id)).body.findings).toEqual([]);
    page(BODY.replace('piena', 'vuota'));
    expect(seen((await get(id)).body)).toEqual(['told Cantina']);
  });

  it('asks the AI only from the button, and drops what the page doesn’t say', async () => {
    const id = saveInn();
    answer = [{ name: 'Altana', quote: 'Sul tetto c’è un’altana', why: 'Manca.' }, { name: 'Piscina', quote: 'Una piscina termale', why: '' }, { name: 'Studiolo', quote: 'Dietro il camino c’è uno studiolo', why: '' }];
    const { body } = await post({ action: 'look', id });
    expect(seen(body)).toEqual(['told Cantina', 'absent Torre', 'missing Altana', 'missing Studiolo']);
    expect(body.looked).toBe('now');
    expect(prompts[0]).toContain('Cantina');
    expect(seen((await get(id)).body)).toContain('missing Altana');
    saveInn({ ...INN, size: 'large' }, id);
    expect((await get(id)).body.looked).toBe('before');
    page(BODY.replace('un’altana di legno', 'niente'));
    expect(seen((await get(id)).body)).not.toContain('missing Altana');
  });

  it('reports nothing only the secrets name on a map players see whole', async () => {
    const id = saveTown();
    await post({ action: 'look', id });
    expect(prompts.pop()).toContain('"bridgesDrawn":0');
    answer = [{ name: 'Altana', quote: 'un’altana di legno', why: '' }, { name: 'Studiolo', quote: 'uno studiolo', why: '' }];
    expect(seen((await post({ action: 'look', id })).body).filter(s => s.startsWith('missing'))).toEqual(['missing Altana']);
  });

  it('doesn’t look again for what the DM left out', async () => {
    const id = saveInn();
    answer = [{ name: 'Altana', quote: 'un’altana di legno', why: '' }];
    const { body } = await post({ action: 'look', id });
    const { key } = body.findings.find((f: { kind: string }) => f.kind === 'missing');
    expect(seen((await post({ action: 'ignore', id, keys: [key] })).body)).not.toContain('missing Altana');
    expect(seen((await post({ action: 'look', id })).body)).not.toContain('missing Altana');
    expect(prompts[1].split('Left out by the DM:')[1]).toContain('Altana');
    page(BODY.replace('un’altana di legno', 'un’altana di pietra'));
    expect(seen((await post({ action: 'look', id })).body)).not.toContain('missing Altana');
    answer = [{ name: 'Altana', quote: 'un’altana di pietra', why: '' }];
    expect(seen((await post({ action: 'look', id })).body)).toContain('missing Altana');
  });

  it('works on a locked map, and goes with the map', async () => {
    const id = saveInn();
    lockMap(id, { date: '', what: 'x' });
    const { findings } = (await get(id)).body;
    expect((await post({ action: 'ignore', id, keys: [findings[0].key] })).body.findings).toHaveLength(1);
    expect(fs.existsSync(file(`${id}-check.json`))).toBe(true);
    deleteMap(id);
    expect(fs.existsSync(file(`${id}-check.json`))).toBe(false);
  });

  it('refuses a picture added by hand, a map with no page, and the AI when there is none', async () => {
    expect((await get(createMap('Foto', 'gallo', PNG))).status).toBe(409);
    const id = saveInn();
    online = false;
    expect((await post({ action: 'look', id })).status).toBe(503);
    updateMap(id, { place: null });
    expect((await get(id)).status).toBe(409);
    expect((await get('nope')).status).toBe(404);
  });

  it('starts again from a file it can’t read', async () => {
    const id = saveInn();
    fs.writeFileSync(file(`${id}-check.json`), '{');
    expect((await get(id)).body.findings).toHaveLength(2);
  });

  it('gives players the page’s title when a map’s name is only in the secrets', () => {
    writePage(root, 'locations/places/cerchio.md', { type: 'location', pg_known: true }, '# Il cerchio di pietre\n\nPietre in una radura.\n\n## Secrets (DM only)\nÈ il Cerchio dei Corvi.');
    const id = createMap('Cerchio dei Corvi', 'cerchio', PNG);
    updateMap(id, { shown: true });
    expect(atlasView('player').maps[0].name).toBe('Il cerchio di pietre');
    expect(atlasView('dm').maps[0].name).toBe('Cerchio dei Corvi');
    updateMap(id, { name: 'La radura' });
    expect(atlasView('player').maps[0].name).toBe('La radura');
  });
});
