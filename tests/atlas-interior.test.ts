import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '../src/app/api/atlas/interior/route';
import { atlasView, createMap, mapFor, interiorKey, playersInterior, readInterior, removePlayersImage, saveInterior, setImage, updateMap } from '../src/app/utils/atlas';
import { defaultInterior } from '../src/app/utils/interior/check';
import { floorFrames, toPicture } from '../src/app/utils/interior/draw';
import type { InteriorPlan } from '../src/app/utils/interior/plan';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
const base = defaultInterior('tavern', 7);
// A chapel with its page, a hidden page's room, and the common room's name known
const PLAN: InteriorPlan = {
  ...base,
  floors: base.floors.map(f =>
    f.level !== 'ground'
      ? f
      : {
          ...f,
          rooms: f.rooms.map(r =>
            r.kind === 'common-room' ? { ...r, known: true, name: 'La sala' } : r.kind === 'kitchen' ? { ...r, page: 'cucina' } : { ...r, page: 'nascondiglio', name: 'Hideout' },
          ),
        },
  ),
};
const ground = PLAN.floors.find(f => f.level === 'ground')!;

let root: string;
const file = (name: string) => path.join(root, 'output/maps', name);
const page = (name: string, known = true) => writePage(root, `locations/places/${name}.md`, { type: 'location', pg_known: known }, `# ${name}`);
const input = (plan: InteriorPlan, id: string | null = null, replace = false) =>
  ({ id, name: 'Pesce', place: 'pesce', plan, image: PNG, playersImage: JPG, playersKey: interiorKey(playersInterior(plan)), replace });
const save = (plan = PLAN, id: string | null = null, replace = false) => saveInterior(input(plan, id, replace));
const only = (mode: 'dm' | 'player') => atlasView(mode).maps[0];
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { status?: number }).status;
  }
};
const post = async (body: unknown) => {
  const res = await POST(new Request('http://x/api/atlas/interior', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};

describe('interior maps in the atlas', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    page('pesce');
    page('cucina');
    page('nascondiglio', false);
  });

  it('saves both pictures, one pin a room page, and the plan, for the DM only', () => {
    const id = save();
    expect(only('dm')).toMatchObject({ id, name: 'Pesce', shown: false, hasPlayersImage: true, above: true, interior: { outdated: false, unplanned: [] } });
    const at = (r: string) => toPicture(PLAN, ground.id, [ground.rooms.find(q => q.id === r)!.x, ground.rooms.find(q => q.id === r)!.y]);
    const kitchen = ground.rooms.find(r => r.page === 'cucina')!;
    expect(only('dm').pins.map(p => [p.page, p.x, p.y])).toEqual([
      ['cucina', ...at(kitchen.id)],
      ['nascondiglio', ...at(ground.rooms.find(r => r.page === 'nascondiglio')!.id)],
    ]);
    expect(readInterior(id)).toEqual(PLAN);
    expect(fs.existsSync(file(`${id}-interior.json`))).toBe(true);
    expect(atlasView('player').maps).toEqual([]);
    updateMap(id, { shown: true });
    expect(JSON.stringify(only('player'))).not.toMatch(/nascondiglio|Hideout/);
    expect(only('player').pins.map(p => p.page)).toEqual(['cucina']);
  });

  it('names the floors for everybody, and the rooms players know', () => {
    const id = save();
    updateMap(id, { shown: true });
    const names = (mode: 'dm' | 'player') => only(mode).labels.map(l => [l.kind, l.name]);
    expect(names('dm')).toEqual(expect.arrayContaining([['floor', 'Cellar'], ['floor', 'Ground floor'], ['floor', 'Upper floor'], ['room', 'La sala'], ['room', 'Hideout']]));
    expect(names('player')).toEqual(expect.arrayContaining([['floor', 'Cellar'], ['floor', 'Ground floor'], ['room', 'La sala']]));
    expect(names('player')).not.toContainEqual(['room', 'Kitchen']);
  });

  it('moves pins to the players own floors when a floor is secret', () => {
    const secret: InteriorPlan = { ...PLAN, floors: PLAN.floors.map(f => (f.level === 'cellar' ? { ...f, secret: true } : f)) };
    const id = save(secret);
    updateMap(id, { shown: true });
    expect(only('player').labels.map(l => l.name)).not.toContain('Cellar');
    const kitchen = ground.rooms.find(r => r.page === 'cucina')!;
    const players = playersInterior(secret);
    expect(only('player').pins.map(p => [p.page, p.x, p.y])).toEqual([['cucina', ...toPicture(players, ground.id, [kitchen.x, kitchen.y])]]);
    expect(floorFrames(players)).toHaveLength(2);
  });

  it('never pins for players a page they know in a secret room or on a secret floor', () => {
    page('cripta');
    page('covo');
    const secret: InteriorPlan = {
      ...PLAN,
      floors: PLAN.floors.map(f =>
        f.level === 'cellar'
          ? { ...f, secret: true, rooms: f.rooms.map(r => ({ ...r, page: 'cripta' })) }
          : f.level === 'ground'
            ? { ...f, rooms: f.rooms.map(r => (r.page === 'nascondiglio' ? { ...r, page: 'covo', secret: true } : r)) }
            : f,
      ),
    };
    const id = save(secret);
    updateMap(id, { shown: true });
    expect(only('player').pins.map(p => p.page)).toEqual(['cucina']);
    expect(only('dm').pins.map(p => p.page).sort()).toEqual(['covo', 'cripta', 'cucina']);
    // Nor does a map of the crypt lead up to this building, nor its page to this map
    const crypt = createMap('Cripta', 'cripta', PNG);
    updateMap(crypt, { shown: true });
    expect(atlasView('player').maps.find(m => m.id === crypt)!.up).toBe(null);
    expect(atlasView('dm').maps.find(m => m.id === crypt)!.up).toBe(id);
    expect(mapFor('locations/places/covo.md', 'player')).toBe(null);
    expect(mapFor('locations/places/covo.md', 'dm')).toBe(id);
  });

  it('is out of date when players learn of a page, until it is drawn again', () => {
    const id = save();
    expect(only('dm').interior!.outdated).toBe(false);
    page('nascondiglio', true);
    expect(only('dm').interior!.outdated).toBe(true);
    save(PLAN, id);
    expect(only('dm').interior!.outdated).toBe(false);
  });

  it('asks before replacing a picture of its own, and keeps its other pins', () => {
    const id = createMap('Pesce', 'pesce', PNG);
    expect(status(() => save(PLAN, id))).toBe(409);
    save(PLAN, id, true);
    expect(readInterior(id)).toEqual(PLAN);
  });

  it('forgets the plan when the picture is replaced by hand, and drops the players one', () => {
    const id = save();
    removePlayersImage(id);
    expect(only('dm').interior!.outdated).toBe(true);
    setImage(id, 'dm', PNG);
    expect(only('dm').interior).toBeUndefined();
    expect(fs.existsSync(file(`${id}-interior.json`))).toBe(false);
  });

  it('serves the plan to the DM only, and checks what is sent', async () => {
    const id = save();
    const get = async (mode: string) => (await GET(new Request(`http://x/api/atlas/interior?id=${id}&mode=${mode}`))).status;
    expect(await get('dm')).toBe(200);
    expect(await get('player')).toBe(404);
    const players = await post({ action: 'players', plan: PLAN });
    expect(players.status).toBe(200);
    expect(players.body.key).toBe(interiorKey(playersInterior(PLAN)));
    expect((await post({ action: 'players', plan: { ...PLAN, kind: 'castle' } })).status).toBe(400);
  });
});
