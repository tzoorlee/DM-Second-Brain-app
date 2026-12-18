import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET as getLines } from '../src/app/api/atlas/dungeon/lines/route';
import { POST as postPlay } from '../src/app/api/atlas/dungeon/play/route';
import { GET, POST } from '../src/app/api/atlas/dungeon/route';
import { atlasView, cancelUnlock, deleteMap, dungeonKey, lockMap, readDungeon, readPlay, restoreVersion, saveDungeon, savePlayersPicture, saveVersion, setPlayOf, unlockMap } from '../src/app/utils/atlas';
import { seenByPlayers } from '../src/app/utils/dungeon/check';
import { levelFrames, roomBoxes } from '../src/app/utils/dungeon/draw';
import { DungeonPlan, DungeonRoom, emptyPlay, Way } from '../src/app/utils/dungeon/plan';
import { resolveInCampaign } from '../src/app/utils/studio-steps';
import { isolateEnv, makeCampaign, makeTempDir, writePage } from './helpers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
const JPG2 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 2]);
const room = (id: string, x: number, y: number, extra: Partial<DungeonRoom> = {}): DungeonRoom => ({ id, kind: 'chamber', name: '', x, y, size: 'medium', secret: false, entrance: false, page: null, guess: false, reason: '', ...extra });
const way = (id: string, from: string, to: string, extra: Partial<Way> = {}): Way => ({ id, from, to, kind: 'corridor', secret: false, ...extra });

// The entrance, a hall, a tomb with its own page hidden from players, and a crypt below
const PLAN: DungeonPlan = {
  version: 1, seed: 9, style: 'built', theme: 'crypt', size: 'medium',
  levels: [
    { id: 'l1', secret: false, sections: [{ id: 's1', name: 'Ingresso', rooms: [room('r1', 10, 50, { kind: 'entrance', entrance: true, name: 'Atrio' }), room('r2', 45, 50, { kind: 'hall', name: 'Sala' }), room('r3', 80, 30, { kind: 'tomb', name: 'Tomba', page: 'tomba-del-priore' })] }] },
    { id: 'l2', secret: false, sections: [{ id: 's2', name: 'Cripte', rooms: [room('r4', 50, 50, { kind: 'crypt', name: 'Cripta' })] }] },
  ],
  ways: [way('w1', 'r1', 'r2'), way('w2', 'r2', 'r3', { kind: 'door' }), way('w3', 'r2', 'r4', { kind: 'stairs' })],
};

let root: string;
const file = (name: string) => path.join(root, 'output/maps', name);
const keyOf = (plan: DungeonPlan, id: string | null) => dungeonKey(plan, seenByPlayers(plan, id ? readPlay(id) : emptyPlay()));
const save = (plan = PLAN, id: string | null = null) => saveDungeon({ id, name: 'Cripta del Sale', place: 'cripta-del-sale', plan, image: PNG, playersImage: JPG, playersKey: keyOf(plan, id), replace: false });
const view = (mode: 'dm' | 'player') => atlasView(mode).maps[0];
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { status?: number }).status;
  }
};
const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
// A pin the DM put on the map by hand, outside the plan
const atlasViewPin = (id: string, page: string) => {
  const data = JSON.parse(fs.readFileSync(file('atlas.json'), 'utf-8'));
  data.maps.find((m: { id: string }) => m.id === id).pins.push({ page, x: 10, y: 10 });
  fs.writeFileSync(file('atlas.json'), JSON.stringify(data));
};
const show = (id: string) => savePlayersPicture(id, JPG2, keyOf(readDungeon(id), id), true);

describe('dungeon maps in the atlas', () => {
  isolateEnv();
  beforeEach(() => {
    root = makeCampaign(makeTempDir(), 'test');
    process.env.VAULT_PATH = root;
    writePage(root, 'locations/dungeons/cripta-del-sale.md', { type: 'dungeon', pg_known: true }, '# Cripta del Sale\n\n## Notable Features\n- L\'Atrio è pieno di sale.\n- La Sala ha colonne.\n\n## Secrets (DM only)\n- Nell\'Atrio c\'è una leva.\n');
    writePage(root, 'locations/dungeons/tomba-del-priore.md', { type: 'location', pg_known: false }, '# Tomba');
  });

  it('saves the plan and both pictures, with nothing explored', () => {
    const id = save();
    expect(readDungeon(id)).toEqual(PLAN);
    expect(readPlay(id)).toEqual(emptyPlay());
    expect(fs.existsSync(file(`${id}-dungeon.json`))).toBe(true);
    expect(fs.existsSync(file(`${id}-players.jpg`))).toBe(true);
    expect(view('dm').dungeon).toEqual({ outdated: false, explored: 0, rooms: 4, unplanned: [] });
    // One pin, the tomb's page
    expect(view('dm').pins.map(p => p.page)).toEqual(['tomba-del-priore']);
  });

  it('refuses a players picture drawn from another play', () => {
    const id = save();
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    expect(status(() => saveDungeon({ id, name: 'x', place: null, plan: PLAN, image: PNG, playersImage: JPG, playersKey: keyOf(PLAN, null), replace: false }))).toBe(409);
    expect(status(() => savePlayersPicture(id, JPG2, keyOf(PLAN, null), true))).toBe(409);
  });

  it('marks rooms explored on a locked map, and shows the new picture', () => {
    const id = save();
    lockMap(id, { date: '', what: 'Pronto' });
    const v1 = fs.readFileSync(file(`${id}@1.png`));
    const answer = setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    expect(answer.play.explored).toEqual(['r1']);
    expect(answer.outdated).toBe(true);
    expect(view('dm').dungeon!.outdated).toBe(true);
    show(id);
    expect(view('dm').shown).toBe(true);
    expect(view('dm').dungeon!.outdated).toBe(false);
    expect(fs.readFileSync(file(`${id}-players.jpg`))).toEqual(JPG2);
    // The version is as it was, with no players' picture
    expect(fs.readFileSync(file(`${id}@1.png`))).toEqual(v1);
    expect(fs.readdirSync(path.join(root, 'output/maps')).filter(f => f.startsWith(`${id}@`))).toEqual([`${id}@1-dungeon.json`, `${id}@1.png`]);
  });

  it('keeps the play when a version comes back, and hides the changed picture', () => {
    const id = save();
    lockMap(id, { date: '', what: 'v1' });
    unlockMap(id);
    const moved = { ...PLAN, levels: [{ ...PLAN.levels[0], sections: [{ ...PLAN.levels[0].sections[0], rooms: PLAN.levels[0].sections[0].rooms.map(r => (r.id === 'r2' ? { ...r, x: 55 } : r)) }] }, PLAN.levels[1]] };
    save(moved, id);
    saveVersion(id, { date: '', what: 'v2' });
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    show(id);
    restoreVersion(id, 1, { date: '', what: 'back' });
    expect(readPlay(id).explored).toEqual(['r1']);
    expect(readDungeon(id)).toEqual(PLAN);
    expect(view('dm').shown).toBe(false);
    expect(view('dm').dungeon!.outdated).toBe(true);
  });

  it('shows players what they explored: levels, known names, pins of seen rooms', () => {
    const id = save();
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    setPlayOf(id, { what: 'explored', id: 'r2', on: true });
    setPlayOf(id, { what: 'known', id: 'r2', on: true });
    show(id);
    const players = view('player');
    expect(players.labels.filter(l => l.kind === 'floor').map(l => l.name)).toEqual(['Level 1']);
    expect(players.labels.filter(l => l.kind === 'room').map(l => l.name)).toEqual(['Sala']);
    expect(players.pins).toEqual([]);
    const dm = view('dm');
    expect(dm.labels.filter(l => l.kind === 'floor').map(l => l.name)).toEqual(['Level 1', 'Level 2']);
    expect(dm.labels.filter(l => l.kind === 'room').map(l => [l.name, l.known])).toEqual([['Atrio', false], ['Sala', true], ['Tomba', false], ['Cripta', false]]);
    expect(dm.dungeon!.explored).toBe(2);
  });

  it('gives a room its page lines, to the DM only', async () => {
    const id = save();
    const res = await getLines(new Request(`http://x/api/atlas/dungeon/lines?id=${id}&room=r1&mode=dm`));
    const body = await res.json();
    expect(body.page).toBeNull();
    expect(body.lines.map((l: { text: string; secret: boolean }) => [l.text, l.secret])).toEqual([["- L'Atrio è pieno di sale.", false], ["- Nell'Atrio c'è una leva.", true]]);
    expect((await getLines(new Request(`http://x/api/atlas/dungeon/lines?id=${id}&room=r1&mode=player`))).status).toBe(404);
    const tomb = await (await getLines(new Request(`http://x/api/atlas/dungeon/lines?id=${id}&room=r3&mode=dm`))).json();
    expect(tomb.page).toBe('tomba-del-priore');
  });

  it('serves the plan and the play to the DM only, and changes the play', async () => {
    const id = save();
    expect((await GET(new Request(`http://x/api/atlas/dungeon?id=${id}&mode=player`))).status).toBe(404);
    const got = await (await GET(new Request(`http://x/api/atlas/dungeon?id=${id}&mode=dm`))).json();
    expect(got.play).toEqual(emptyPlay());
    const res = await postPlay(new Request('http://x/api/atlas/dungeon/play', json({ id, change: { what: 'explored', id: 'r2', on: true } })));
    expect((await res.json()).seen.rooms).toEqual(['r2']);
    const bad = await postPlay(new Request('http://x/api/atlas/dungeon/play', json({ id, change: { what: 'found', id: 'r2', on: true } })));
    expect(bad.status).toBe(400);
    const players = await (await POST(new Request('http://x/api/atlas/dungeon', json({ action: 'players', plan: PLAN, id })))).json();
    expect(players.seen.rooms).toEqual(['r2']);
    expect(players.key).toBe(keyOf(PLAN, id));
  });

  it('starts a new room unexplored, even with the id of one removed', () => {
    const id = save();
    setPlayOf(id, { what: 'explored', id: 'r3', on: true });
    setPlayOf(id, { what: 'known', id: 'r3', on: true });
    const l1 = PLAN.levels[0];
    const without = { ...PLAN, levels: [{ ...l1, sections: [{ ...l1.sections[0], rooms: l1.sections[0].rooms.filter(r => r.id !== 'r3') }] }, PLAN.levels[1]], ways: PLAN.ways.filter(w => w.id !== 'w2') };
    save(without, id);
    // A new room takes r3 again
    const again = { ...without, levels: [{ ...l1, sections: [{ ...l1.sections[0], rooms: [...without.levels[0].sections[0].rooms, room('r3', 80, 70, { name: 'Nuova' })] }] }, PLAN.levels[1]], ways: [...without.ways, way('w2', 'r2', 'r3')] };
    save(again, id);
    expect(readPlay(id).explored).toEqual([]);
    expect(readPlay(id).known).toEqual([]);
  });

  it('keeps what the party found in a room removed, for a version that brings it back', () => {
    const id = save();
    setPlayOf(id, { what: 'explored', id: 'r3', on: true });
    lockMap(id, { date: '', what: 'v1' });
    unlockMap(id);
    const l1 = PLAN.levels[0];
    save({ ...PLAN, levels: [{ ...l1, sections: [{ ...l1.sections[0], rooms: l1.sections[0].rooms.filter(r => r.id !== 'r3') }] }, PLAN.levels[1]], ways: PLAN.ways.filter(w => w.id !== 'w2') }, id);
    saveVersion(id, { date: '', what: 'v2' });
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    restoreVersion(id, 1, { date: '', what: 'back' });
    expect(readPlay(id).explored).toEqual(['r1', 'r3']);
  });

  it('shows players no pin when the dungeon can not be read, nor a pin outside its rooms', () => {
    writePage(root, 'locations/places/altrove.md', { type: 'location', pg_known: true }, '# Altrove');
    writePage(root, 'locations/dungeons/tomba-del-priore.md', { type: 'location', pg_known: true }, '# Tomba');
    const id = save();
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    show(id);
    atlasViewPin(id, 'altrove');
    expect(view('player').pins.map(p => p.page)).toEqual([]);
    fs.writeFileSync(file(`${id}-play.json`), '{ broken');
    expect(view('player')?.pins.map(p => p.page) ?? []).toEqual([]);
  });

  it('forgets what was found when a fresh dungeon takes the map', () => {
    const id = save();
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    fs.writeFileSync(file(`${id}-play.json`), JSON.stringify({ version: 1, explored: ['r1', 'r2'], known: [], found: [] }));
    deleteMap(id);
    const fresh = save();
    expect(readPlay(fresh).explored).toEqual([]);
    // A play left behind by a restore of another kind of map
    fs.writeFileSync(file(`${fresh}-play.json`), JSON.stringify({ version: 1, explored: ['r1', 'r2'], known: [], found: [] }));
    const data = JSON.parse(fs.readFileSync(file('atlas.json'), 'utf-8'));
    data.maps[0].dungeon = null;
    data.maps[0].interior = { pages: [], key: null };
    fs.writeFileSync(file('atlas.json'), JSON.stringify(data));
    saveDungeon({ id: fresh, name: 'x', place: null, plan: PLAN, image: PNG, playersImage: JPG, playersKey: dungeonKey(PLAN, seenByPlayers(PLAN, emptyPlay())), replace: true });
    expect(readPlay(fresh).explored).toEqual([]);
  });

  it('numbers for players only the levels they reached', () => {
    const l2 = PLAN.levels[1];
    const three = { ...PLAN, levels: [PLAN.levels[0], { ...l2, secret: true }, { id: 'l3', secret: false, sections: [{ id: 's3', name: '', rooms: [room('r5', 50, 50, { name: 'Fondo' })] }] }], ways: [...PLAN.ways.map(w => (w.id === 'w3' ? { ...w, secret: true } : w)), way('w4', 'r4', 'r5', { kind: 'ladder', secret: true })] };
    const id = save(three);
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    setPlayOf(id, { what: 'explored', id: 'r5', on: true });
    show(id);
    expect(view('player').labels.filter(l => l.kind === 'floor').map(l => l.name)).toEqual(['Level 1', 'Level 2']);
  });

  it('puts names and pins on the rooms as built', () => {
    const id = save();
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    setPlayOf(id, { what: 'explored', id: 'r2', on: true });
    setPlayOf(id, { what: 'known', id: 'r2', on: true });
    show(id);
    const boxes = roomBoxes(PLAN);
    for (const l of view('dm').labels.filter(l => l.kind === 'room')) {
      const b = boxes.get(l.id)!;
      expect(l).toMatchObject({ x: b.x, y: b.y, box: { w: b.w, h: b.h } });
    }
    const tomb = view('dm').pins.find(p => p.page === 'tomba-del-priore')!;
    expect([tomb.x, tomb.y]).toEqual([boxes.get('r3')!.x, boxes.get('r3')!.y]);
    // Players: their levels only, and no box but of rooms known
    const b = roomBoxes(PLAN, ['l1']).get('r2')!;
    expect(view('player').labels.filter(l => l.box)).toEqual([{ id: 'r2', name: 'Sala', kind: 'room', x: b.x, y: b.y, box: { w: b.w, h: b.h } }]);
  });

  it('names each level just above it, on the sheet, also on two rows', () => {
    const plan = { ...PLAN, levels: [...PLAN.levels, ...['l8', 'l9'].map((id, i) => ({ ...PLAN.levels[0], id, sections: [{ id: `s${80 + i}`, name: '', rooms: [{ ...PLAN.levels[0].sections[0].rooms[0], id: `r${80 + i}`, page: null }] }] }))] };
    save(plan);
    const frames = levelFrames(plan);
    const names = view('dm').labels.filter(l => l.kind === 'floor');
    expect(names).toHaveLength(frames.length);
    names.forEach((l, i) => {
      expect(l.y).toBeGreaterThan(2);
      expect(frames[i].y - l.y).toBeGreaterThan(1.5);
      expect(frames[i].y - l.y).toBeLessThan(3);
    });
  });

  // As 0.27.0 left it: no look, and a picture of the old drawing
  const makeOld = () => {
    const data = JSON.parse(fs.readFileSync(file('atlas.json'), 'utf-8'));
    for (const m of data.maps) {
      delete m.dungeon.look;
      for (const v of m.versions ?? []) delete v.dungeon.look;
    }
    fs.writeFileSync(file('atlas.json'), JSON.stringify(data));
  };

  it('leaves a dungeon drawn before as it is until it is redrawn', () => {
    const id = save();
    setPlayOf(id, { what: 'explored', id: 'r1', on: true });
    show(id);
    expect(view('dm').dungeon!.old).toBeUndefined();
    makeOld();
    expect(view('dm').dungeon!.old).toBe(true);
    expect(view('player').id).toBe(id);
    // Its names stay on the old picture's points, with no box
    const label = view('dm').labels.find(l => l.id === 'r2')!;
    expect(label.x).toBeCloseTo(23.733, 2);
    expect(label.y).toBeCloseTo(51.5, 2);
    expect(label.box).toBeUndefined();
    expect(status(() => setPlayOf(id, { what: 'explored', id: 'r2', on: true }))).toBe(409);
    expect(readPlay(id).explored).toEqual(['r1']);
    expect(status(() => show(id))).toBe(409);
    save(PLAN, id);
    expect(view('dm').dungeon!.old).toBeUndefined();
    expect(readPlay(id).explored).toEqual(['r1']);
    expect(status(() => setPlayOf(id, { what: 'explored', id: 'r2', on: true }))).toBeUndefined();
  });

  it('gives a locked dungeon redrawn a new version, and keeps the old one', () => {
    const id = save();
    lockMap(id, { date: '', what: 'Pronto' });
    makeOld();
    const v1 = fs.readFileSync(file(`${id}@1.png`));
    saveDungeon({ id, name: 'x', place: null, plan: PLAN, image: JPG, playersImage: JPG, playersKey: keyOf(PLAN, id), replace: false });
    expect(view('dm').history!.map(v => [v.n, v.what])).toEqual([[1, 'Pronto'], [2, 'New look']]);
    expect(view('dm').locked).toBe(true);
    expect(fs.readFileSync(file(`${id}@1.png`))).toEqual(v1);
    expect(fs.readFileSync(file(`${id}@2.jpg`))).toEqual(JPG);
    // Drawn again with the same look: the newest version, as before
    save(PLAN, id);
    expect(view('dm').history).toHaveLength(2);
    // The old version back is old again, and not on the players' screen
    show(id);
    restoreVersion(id, 1, { date: '', what: 'back' });
    expect(view('dm').dungeon!.old).toBe(true);
    expect(view('dm')).toMatchObject({ shown: false, hasPlayersImage: false });
  });

  it('does not call a map shown when cancelling a redraw leaves players no picture', () => {
    const id = save();
    show(id);
    lockMap(id, { date: '', what: 'Pronto' });
    makeOld();
    unlockMap(id);
    save(PLAN, id);
    cancelUnlock(id);
    expect(view('dm')).toMatchObject({ locked: true, shown: false, hasPlayersImage: false });
    expect(view('dm').dungeon!.old).toBe(true);
  });

  it('corrects an old Studio map in place, while it can be corrected', () => {
    const id = saveDungeon({ id: null, name: 'Cripta', place: null, studio: 7, plan: PLAN, image: PNG, playersImage: JPG, playersKey: keyOf(PLAN, null), replace: false });
    lockMap(id, { date: '', what: 'Approved' });
    makeOld();
    save(PLAN, id);
    expect(view('dm').history!.map(v => v.what)).toEqual(['Approved']);
    expect(view('dm').dungeon!.old).toBeUndefined();
  });

  it('keeps old atlases readable, and the play out of versions', () => {
    fs.mkdirSync(path.join(root, 'output/maps'), { recursive: true });
    fs.writeFileSync(file('atlas.json'), JSON.stringify({ version: 1, maps: [{ id: 'ab12', name: 'x', place: null, image: 'ab12.png', playersImage: null, shown: false, region: null, city: null, interior: null, pins: [] }], party: null }));
    fs.writeFileSync(file('ab12.png'), PNG);
    expect(atlasView('dm').maps).toHaveLength(1);
    expect(() => resolveInCampaign('output/maps/ab12-play.json')).not.toThrow();
    expect(() => resolveInCampaign('output/maps/ab12@2-dungeon.json')).not.toThrow();
    expect(() => resolveInCampaign('output/maps/ab12@2-play.json')).toThrow();
  });
});
