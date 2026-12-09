import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { POST } from '../src/app/api/atlas/region/propose/route';
import { createMap } from '../src/app/utils/atlas';
import type { Geography } from '../src/app/utils/region/geography';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const note = { guess: false, reason: 'why' };
const CURRENT: Geography = { version: 1, seed: 7, km: 60, ground: 'dry', places: [{ page: 'carda', x: 80, y: 36, mark: 'city', ...note }], areas: [], lines: [] };
const IDEA = {
  km: 90, ground: 'temperate',
  places: [{ page: 'carda', x: 1, y: 1, mark: 'city', ...note }, { page: 'lair', x: 20, y: 80, mark: 'cave', ...note }, { page: 'atlantis', x: 2, y: 2, mark: 'city', ...note }],
  areas: [{ kind: 'wood', page: null, points: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 0, y: 9 }], ...note }],
  lines: [{ kind: 'path', page: null, from: 'carda', to: 'lair', via: [{ x: 5, y: 6 }], ...note }],
  skipped: [{ page: 'piazza', why: 'Inside Carda.' }],
};

let root: string;
let prompts: string[];
let idea: unknown;
let online: boolean;
const post = async (body: object, type = 'application/json') => {
  const res = await POST(new Request('http://x/api/atlas/region/propose', { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify({ place: null, current: null, request: null, ...body }) }));
  return { status: res.status, body: await res.json() };
};

describe('region proposals', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    fs.mkdirSync(path.join(root, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw/world-bible.md'), '# World\n\nThe tower is north.');
    writePage(root, 'locations/regions/saline.md', { type: 'region' }, '# Saline');
    writePage(root, 'locations/cities/carda.md', { type: 'city', region: '"[[saline]]"' }, '# Carda\n\nSalt market.\n\n## Secrets (DM only)\n- A sunken gate');
    writePage(root, 'locations/places/lair.md', { type: 'location', location: '"[[carda]]"', pg_known: false }, '# Lair\n\n' + 'x'.repeat(9000));
    writePage(root, 'locations/places/piazza.md', { type: 'location', location: '"[[carda]]"' }, '# Piazza');
    writePage(root, 'locations/places/faraway.md', { type: 'location' }, '# Faraway land');
    writePage(root, 'npcs/oste.md', { type: 'npc' }, '# The innkeeper');
    createMap('Hidden atlas name', null, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    prompts = [];
    online = true;
    idea = IDEA;
    setStudioModel({
      name: 'fake',
      available: async () => online,
      proposeGeography: async (system: string, prompt: string) => {
        prompts.push(system + prompt);
        return idea;
      },
    } as unknown as StudioModel);
  });
  afterEach(() => setStudioModel(null));

  it('proposes a land from the world bible and the places', async () => {
    const { status, body } = await post({});
    expect(status).toBe(200);
    expect(body.geography).toMatchObject({ km: 90, areas: [{ id: 'a1', points: [[0, 0], [9, 0], [0, 9]] }], lines: [{ id: 'l1', via: [[5, 6]] }] });
    expect(body.geography.places.map((p: { page: string }) => p.page)).toEqual(['carda', 'lair']);
    expect(body.dropped).toEqual(['atlantis: not in the wiki']);
    expect(body.skipped).toEqual(IDEA.skipped);
    for (const text of ['The tower is north.', 'A sunken gate', 'Faraway land', 'id="lair" type="location" hidden="yes"']) expect(prompts[0]).toContain(text);
    expect(prompts[0]).not.toMatch(/innkeeper|Hidden atlas name|x{4001}/);
  });

  it('keeps to the pages of a region, also those inside its cities', async () => {
    await post({ place: 'saline' });
    expect(prompts[0]).toContain('id="lair"');
    expect(prompts[0]).not.toContain('Faraway land');
    expect((await post({ place: 'nowhere' })).status).toBe(404);
  });

  it('adds what is new and never moves the rest', async () => {
    const { body } = await post({ current: CURRENT });
    expect(body.geography).toMatchObject({ ...CURRENT, places: [CURRENT.places[0], { page: 'lair' }], lines: [{ from: 'carda', to: 'lair' }] });
    expect(body.dropped).toEqual(['atlantis: not in the wiki']);
    // Nothing to add: nothing asked
    const places = ['saline', 'carda', 'lair', 'piazza', 'faraway'].map(page => ({ ...CURRENT.places[0], page }));
    expect((await post({ current: { ...CURRENT, places } })).status).toBe(409);
    expect(prompts).toHaveLength(1);
  });

  it('changes what the DM asks for', async () => {
    const { body } = await post({ current: CURRENT, request: 'Carda to the west' });
    expect(body.geography).toMatchObject({ seed: 7, km: 90, places: [{ page: 'carda', x: 1 }, { page: 'lair' }] });
    expect(prompts[0]).toContain('Carda to the west');
  });

  it('refuses an unusable answer, and asks nothing without the AI', async () => {
    for (const bad of [null, 'no', { ...IDEA, places: [], areas: [], lines: [] }]) {
      idea = bad;
      expect((await post({})).status).toBe(502);
    }
    expect((await post({}, 'text/plain')).status).toBe(415);
    expect((await post({ current: { km: 1 } })).status).toBe(400);
    online = false;
    const before = prompts.length;
    expect((await post({})).status).toBe(503);
    expect(prompts).toHaveLength(before);
  });
});
