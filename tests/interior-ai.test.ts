import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { POST } from '../src/app/api/atlas/interior/propose/route';
import { defaultInterior } from '../src/app/utils/interior/check';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const note = { guess: true, reason: 'why' };
const room = (kind: string, x: number, y: number, extra: object = {}) => ({ kind, name: kind, x, y, size: 'medium', known: false, secret: false, page: null, ...note, ...extra });
const IDEA = {
  notBuilding: null,
  kind: 'tavern',
  craft: null,
  size: 'medium',
  floors: [
    { level: 'cellar', secret: false, rooms: [room('cellar', 50, 50, { name: 'La cantina' })] },
    { level: 'ground', secret: false, rooms: [room('common-room', 40, 50, { name: 'La sala comune', known: true }), room('kitchen', 80, 30), room('chapel', 80, 80, { page: 'cappella' }), room('study', 10, 10, { page: 'atlantis' })] },
  ],
};

let prompts: string[];
let idea: unknown;
let online: boolean;
const post = async (body: object, type = 'application/json') => {
  const res = await POST(new Request('http://x/api/atlas/interior/propose', { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify({ place: 'pesce', current: null, request: null, ...body }) }));
  return { status: res.status, body: await res.json() };
};

describe('interior proposals', () => {
  isolateEnv();
  beforeEach(() => {
    const root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    fs.mkdirSync(path.join(root, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw/world-bible.md'), '# World\n\nSalt everywhere.');
    writePage(root, 'locations/cities/vetralba.md', { type: 'city' }, '# Vetralba');
    writePage(root, 'locations/places/pesce.md', { type: 'location', location: '"[[vetralba]]"' }, '# Il Pesce di Vetro\n\n## Notable Features\n- La sala comune.\n- La cantina.\n\n## People\n- Anna, the innkeeper.\n\n## Secrets (DM only)\n- A hidden door in the cellar');
    writePage(root, 'locations/places/cappella.md', { type: 'location', location: '"[[pesce]]"', pg_known: false }, '# La cappella\n\nBehind the kitchen.');
    writePage(root, 'locations/places/via-bianca.md', { type: 'location', location: '"[[vetralba]]"' }, '# La Via Bianca\n\nThe white road.');
    prompts = [];
    online = true;
    idea = IDEA;
    setStudioModel({
      name: 'fake',
      available: async () => online,
      proposeInteriorPlan: async (system: string, prompt: string) => {
        prompts.push(system + prompt);
        return idea;
      },
    } as unknown as StudioModel);
  });
  afterEach(() => setStudioModel(null));

  it('proposes a building from the world bible, its page and the places inside it', async () => {
    const { status, body } = await post({});
    expect(status).toBe(200);
    expect(body.notBuilding).toBe(null);
    expect(body.plan.kind).toBe('tavern');
    expect(body.plan.floors.map((f: { level: string }) => f.level)).toEqual(['cellar', 'ground']);
    const ground = body.plan.floors[1].rooms;
    expect(ground.map((r: { kind: string; page: string | null }) => [r.kind, r.page])).toEqual([['common-room', null], ['kitchen', null], ['chapel', 'cappella'], ['study', null]]);
    // Only the DM says what players know
    expect(ground[0].known).toBe(false);
    expect(body.dropped).toEqual(['atlantis: not in the wiki']);
    for (const text of ['Salt everywhere.', 'La sala comune', 'A hidden door in the cellar', 'id="cappella" type="location" hidden="yes"', 'Behind the kitchen.', 'no people', 'no room for them']) expect(prompts[0]).toContain(text);
    expect(prompts[0]).not.toContain('The white road');
  });

  it('says when the page is not a building', async () => {
    idea = { ...IDEA, notBuilding: 'A road, not a building.' };
    const { status, body } = await post({ place: 'via-bianca' });
    expect(status).toBe(200);
    expect(body).toEqual({ plan: null, dropped: [], notBuilding: 'A road, not a building.', castle: null });
  });

  it('says when the page is a castle, to draw from above', async () => {
    idea = { ...IDEA, castle: 'A castle with a courtyard and its keep.' };
    const { status, body } = await post({});
    expect(status).toBe(200);
    expect(body).toEqual({ plan: null, dropped: [], notBuilding: null, castle: 'A castle with a courtyard and its keep.' });
    for (const text of ['keep', 'tower', 'armoury', 'cell', 'barracks', 'castle:']) expect(prompts[0]).toContain(text);
  });

  it('changes what the DM asks, keeping the seed, the ids and what players know', async () => {
    const current = defaultInterior('tavern', 9);
    const ground = current.floors.find(f => f.level === 'ground')!;
    const common = { ...ground.rooms[0], known: true, name: 'La sala comune' };
    const withKnown = { ...current, floors: current.floors.map(f => (f === ground ? { ...f, rooms: [common, ...f.rooms.slice(1)] } : f)) };
    idea = {
      ...IDEA,
      floors: withKnown.floors.map(f => ({ level: f.level, secret: f.secret, rooms: [...f.rooms.map(r => ({ ...r, known: false })), ...(f.level === 'ground' ? [room('stable', 90, 90)] : [])] })),
    };
    const { body } = await post({ current: withKnown, request: 'A stable behind' });
    expect(body.plan.seed).toBe(9);
    const rooms = body.plan.floors.find((f: { level: string }) => f.level === 'ground').rooms;
    expect(rooms.map((r: { id: string }) => r.id)).toEqual([...ground.rooms.map(r => r.id), expect.stringMatching(/^r\d+$/)]);
    expect(new Set(body.plan.floors.flatMap((f: { rooms: { id: string }[] }) => f.rooms.map(r => r.id))).size).toBe(body.plan.floors.flatMap((f: { rooms: unknown[] }) => f.rooms).length);
    expect(rooms[0].known).toBe(true);
    expect(rooms.at(-1).kind).toBe('stable');
    expect(prompts[0]).toContain('A stable behind');
  });

  it('refuses an unusable answer, and asks nothing without the AI', async () => {
    for (const bad of [null, 'no', { kind: 'tavern' }]) {
      idea = bad;
      expect((await post({})).status).toBe(502);
    }
    expect((await post({ place: 'nowhere' })).status).toBe(404);
    expect((await post({}, 'text/plain')).status).toBe(415);
    expect((await post({ current: { seed: 1 } })).status).toBe(400);
    expect((await post({ current: defaultInterior('house', 1) })).status).toBe(400);
    online = false;
    const before = prompts.length;
    expect((await post({})).status).toBe(503);
    expect(prompts).toHaveLength(before);
  });
});
