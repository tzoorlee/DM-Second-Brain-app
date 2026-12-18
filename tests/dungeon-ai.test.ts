import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { POST } from '../src/app/api/atlas/dungeon/propose/route';
import { roomsOf } from '../src/app/utils/dungeon/plan';
import type { StudioModel } from '../src/app/utils/studio-ai';
import { setStudioModel } from '../src/app/utils/studio-model';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const note = { guess: false, reason: 'the page says so' };
const room = (ref: string, kind: string, name: string, x: number, y: number, extra: object = {}) => ({ ref, kind, name, x, y, size: 'medium', secret: false, entrance: false, page: null, ...note, ...extra });
const IDEA = {
  notDungeon: null,
  theme: 'crypt',
  size: 'medium',
  levels: [
    { secret: false, sections: [{ name: 'Ingresso', rooms: [room('a', 'entrance', 'Atrio', 10, 50, { entrance: true }), room('b', 'hall', 'Sala delle colonne', 40, 50), room('c', 'tomb', 'Tomba del priore', 80, 20, { secret: true, page: 'tomba-del-priore' })] }] },
    { secret: false, sections: [{ name: 'Cripte', rooms: [room('d', 'crypt', 'Cripta allagata', 50, 50, { page: 'atlantis' })] }] },
  ],
  ways: [
    { from: 'a', to: 'b', kind: 'corridor', secret: false },
    { from: 'b', to: 'c', kind: 'door', secret: true },
    { from: 'b', to: 'd', kind: 'stairs', secret: false },
  ],
};

let prompts: string[];
let idea: unknown;
const post = async (body: object) => {
  const res = await POST(new Request('http://x/api/atlas/dungeon/propose', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ place: 'cripta-del-sale', current: null, request: null, ...body }) }));
  return { status: res.status, body: await res.json() };
};

describe('dungeon proposals', () => {
  isolateEnv();
  beforeEach(() => {
    const root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    fs.mkdirSync(path.join(root, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(root, 'raw/world-bible.md'), '# World\n\nSalt everywhere.');
    writePage(root, 'locations/dungeons/cripta-del-sale.md', { type: 'dungeon' }, '# La Cripta del Sale\n\n## Notable Features\n- L\'Atrio.\n- La Sala delle colonne.\n- La Cripta allagata.\n\n## Secrets (DM only)\n- La Tomba del priore, dietro un muro.');
    writePage(root, 'locations/dungeons/tomba-del-priore.md', { type: 'location', location: '"[[cripta-del-sale]]"', pg_known: false }, '# Tomba del priore\n\nOssa e oro.');
    writePage(root, 'locations/places/via-bianca.md', { type: 'location' }, '# La Via Bianca');
    prompts = [];
    idea = IDEA;
    setStudioModel({
      name: 'fake',
      available: async () => true,
      proposeDungeonPlan: async (system: string, prompt: string) => {
        prompts.push(system + prompt);
        return idea;
      },
    } as unknown as StudioModel);
  });
  afterEach(() => setStudioModel(null));

  it('proposes a dungeon from the world bible, its page and the places inside it', async () => {
    const { status, body } = await post({});
    expect(status).toBe(200);
    expect(body.notDungeon).toBeNull();
    const rooms = roomsOf(body.plan);
    expect(rooms.map(r => [r.id, r.name, r.page])).toEqual([['r1', 'Atrio', null], ['r2', 'Sala delle colonne', null], ['r3', 'Tomba del priore', 'tomba-del-priore'], ['r4', 'Cripta allagata', null]]);
    expect(body.plan.ways.map((w: { from: string; to: string; secret: boolean }) => [w.from, w.to, w.secret])).toEqual([['r1', 'r2', false], ['r2', 'r3', true], ['r2', 'r4', false]]);
    expect(body.dropped).toEqual(['atlantis: not in the wiki']);
    for (const text of ['Salt everywhere.', 'La Sala delle colonne', 'dietro un muro', 'id="tomba-del-priore" type="location" hidden="yes"', 'Ossa e oro.', 'as specifically as the page', 'no people']) expect(prompts[0]).toContain(text);
  });

  it('draws a cave when the page is one, with a theme of its own', async () => {
    idea = { ...IDEA, style: 'cave', theme: 'mine' };
    expect((await post({})).body.plan).toMatchObject({ style: 'cave', theme: 'mine' });
    idea = { ...IDEA, style: 'cave', theme: 'crypt' };
    const { plan } = (await post({})).body;
    expect(plan).toMatchObject({ style: 'cave', theme: 'natural' });
    expect(prompts[0]).toContain('narrows');
    // No style in the answer: built, or what the map is now
    idea = IDEA;
    expect((await post({})).body.plan).toMatchObject({ style: 'built', theme: 'crypt' });
    const changed = (await post({ current: plan, request: 'A bigger hall.' })).body.plan;
    expect(changed.style).toBe('cave');
    expect(roomsOf(changed).map(r => r.id)).toEqual(roomsOf(plan).map(r => r.id));
    expect(prompts.at(-1)).toContain('"style":"cave"');
  });

  it('keeps the style when it only matches the wiki, whatever the AI answers', async () => {
    idea = { ...IDEA, style: 'cave', theme: 'mine' };
    const { plan } = (await post({})).body;
    idea = { ...IDEA, style: 'built', theme: 'crypt' };
    expect((await post({ current: plan, match: true })).body.plan).toMatchObject({ style: 'cave', theme: 'mine' });
    // Asked in words, it may change
    expect((await post({ current: plan, request: 'Make it a crypt.' })).body.plan).toMatchObject({ style: 'built', theme: 'crypt' });
    idea = { ...IDEA, style: null, theme: null };
    expect((await post({ current: plan, request: 'A bigger hall.' })).body.plan).toMatchObject({ style: 'cave', theme: 'mine' });
  });

  it('says when the page is not a dungeon', async () => {
    idea = { ...IDEA, notDungeon: 'A road, not a dungeon.' };
    const { body } = await post({ place: 'via-bianca' });
    expect(body).toEqual({ plan: null, dropped: [], notDungeon: 'A road, not a dungeon.' });
  });

  it('keeps the ids of the rooms it gives back, so what was explored stays', async () => {
    const first = (await post({})).body.plan;
    // The same rooms in another order, the hall renamed and moved a little, a new room
    const again = {
      ...IDEA,
      levels: [
        { secret: false, sections: [{ name: 'Ingresso', rooms: [room('b', 'hall', 'Sala grande', 41, 50), room('a', 'entrance', 'Atrio', 10, 50, { entrance: true }), room('c', 'tomb', 'Tomba del priore', 80, 20, { secret: true, page: 'tomba-del-priore' }), room('e', 'cell', 'Cella', 20, 85)] }] },
        IDEA.levels[1],
      ],
      ways: [...IDEA.ways, { from: 'a', to: 'e', kind: 'door', secret: false }],
    };
    idea = again;
    const { body } = await post({ current: first, request: 'add a cell' });
    const ids = Object.fromEntries(roomsOf(body.plan).map(r => [r.name, r.id]));
    expect(ids).toEqual({ 'Sala grande': 'r2', Atrio: 'r1', 'Tomba del priore': 'r3', Cella: 'r5', 'Cripta allagata': 'r4' });
    expect(body.plan.ways.slice(0, 3).map((w: { id: string }) => w.id)).toEqual(['w1', 'w2', 'w3']);
    // The current plan goes to the AI with its ids as refs
    expect(prompts[1]).toContain('"ref":"r2"');
  });

  it('needs a map to fit it', async () => {
    expect((await post({ match: true })).status).toBe(400);
  });
});
