import { describe, expect, it } from 'vitest';
import { addLevel, addRoom, addSection, addWay, moveRoom, removeLevel, removeRoom, removeSection, removeWay, renameSection, setDungeon, setRoom, setStyle, setWay } from '../src/app/components/atlas/dungeon-edit';
import { DungeonPlanSchema } from '../src/app/utils/dungeon/check';
import { DungeonPlan, DungeonRoom, roomsOf, Way } from '../src/app/utils/dungeon/plan';

const room = (id: string, extra: Partial<DungeonRoom> = {}): DungeonRoom => ({ id, kind: 'chamber', name: '', x: 50, y: 50, size: 'medium', secret: false, entrance: false, page: null, guess: true, reason: '', ...extra });
const way = (id: string, from: string, to: string, extra: Partial<Way> = {}): Way => ({ id, from, to, kind: 'corridor', secret: false, ...extra });
const PLAN: DungeonPlan = {
  version: 1, seed: 3, style: 'built', theme: 'crypt', size: 'medium',
  levels: [
    { id: 'l1', secret: false, sections: [{ id: 's1', name: 'A', rooms: [room('r1', { entrance: true }), room('r2')] }, { id: 's2', name: 'B', rooms: [room('r3')] }] },
    { id: 'l2', secret: false, sections: [{ id: 's3', name: '', rooms: [room('r4')] }] },
  ],
  ways: [way('w1', 'r1', 'r2'), way('w2', 'r2', 'r3'), way('w3', 'r2', 'r4', { kind: 'stairs' })],
};
const valid = (p: DungeonPlan) => expect(DungeonPlanSchema.safeParse(p).success).toBe(true);

describe('dungeon editor', () => {
  it('moves and changes a room, which is no longer a guess', () => {
    const moved = moveRoom(PLAN, 'r2', [120, 33.33]);
    expect(roomsOf(moved).find(r => r.id === 'r2')).toMatchObject({ x: 100, y: 33.3, guess: false });
    const named = setRoom(PLAN, 'r2', { name: 'x'.repeat(80), kind: 'tomb' });
    expect(roomsOf(named).find(r => r.id === 'r2')).toMatchObject({ kind: 'tomb', guess: false });
    expect(roomsOf(named).find(r => r.id === 'r2')!.name).toHaveLength(60);
    valid(named);
  });

  it('turns a dungeon into a cave and back, its rooms and ways the same', () => {
    const cave = setStyle(PLAN, 'cave');
    expect(cave).toEqual({ ...PLAN, style: 'cave', theme: 'natural' });
    valid(cave);
    valid(setStyle(cave, 'built'));
    // A theme of both stays
    expect(setStyle({ ...PLAN, theme: 'lair' }, 'cave').theme).toBe('lair');
    expect(setStyle(PLAN, 'built')).toBe(PLAN);
  });

  it('makes the ways of a secret room secret', () => {
    const secret = setRoom(PLAN, 'r3', { secret: true });
    expect(secret.ways.find(w => w.id === 'w2')!.secret).toBe(true);
    valid(secret);
  });

  it('moves a room to another section of its level only', () => {
    const moved = setRoom(PLAN, 'r2', { section: 's2' });
    expect(moved.levels[0].sections[1].rooms.map(r => r.id)).toEqual(['r3', 'r2']);
    expect(setRoom(PLAN, 'r2', { section: 's3' })).toBe(PLAN);
    // A section left empty goes
    const emptied = setRoom(PLAN, 'r3', { section: 's1' });
    expect(emptied.levels[0].sections.map(s => s.id)).toEqual(['s1']);
    valid(emptied);
  });

  it('adds and removes rooms, never the last of a level', () => {
    const added = addRoom(PLAN, 's3', 'tomb');
    expect(added.levels[1].sections[0].rooms.at(-1)).toMatchObject({ id: 'r5', kind: 'tomb', x: 50, y: 50, size: 'medium', guess: false });
    valid(added);
    const gone = removeRoom(PLAN, 'r2');
    expect(gone.ways.map(w => w.id)).toEqual([]);
    expect(removeRoom(PLAN, 'r4')).toBe(PLAN);
  });

  it('adds ways of the right kind only', () => {
    const door = addWay(PLAN, 'r1', 'r3', 'door');
    expect(door.ways.at(-1)).toEqual({ id: 'w4', from: 'r1', to: 'r3', kind: 'door', secret: false });
    valid(door);
    expect(addWay(PLAN, 'r1', 'r4', 'corridor')).toBe(PLAN);
    expect(addWay(PLAN, 'r1', 'r2', 'ladder')).toBe(PLAN);
    expect(addWay(PLAN, 'r1', 'r1', 'door')).toBe(PLAN);
    const ladder = addWay(PLAN, 'r1', 'r4', 'ladder');
    valid(ladder);
    const intoSecret = addWay(setRoom(PLAN, 'r3', { secret: true }), 'r1', 'r3', 'door');
    expect(intoSecret.ways.at(-1)!.secret).toBe(true);
    expect(setWay(intoSecret, intoSecret.ways.at(-1)!.id, { secret: false }).ways.at(-1)!.secret).toBe(true);
    expect(setWay(PLAN, 'w1', { kind: 'door', secret: true }).ways[0]).toEqual(way('w1', 'r1', 'r2', { kind: 'door', secret: true }));
    expect(setWay(PLAN, 'w1', { kind: 'stairs' })).toBe(PLAN);
    expect(removeWay(PLAN, 'w2').ways.map(w => w.id)).toEqual(['w1', 'w3']);
  });

  it('adds sections and levels, removes them when it can', () => {
    const more = addSection(PLAN, 'l2');
    expect(more.levels[1].sections.map(s => s.id)).toEqual(['s3', 's4']);
    expect(more.levels[1].sections[1].rooms).toHaveLength(1);
    valid(more);
    expect(renameSection(PLAN, 's3', 'Cripte').levels[1].sections[0].name).toBe('Cripte');
    // A section's rooms go to the level's first other section; the only one stays
    expect(removeSection(PLAN, 's3')).toBe(PLAN);
    expect(removeSection(PLAN, 's2').levels[0].sections).toEqual([{ ...PLAN.levels[0].sections[0], rooms: [...PLAN.levels[0].sections[0].rooms, PLAN.levels[0].sections[1].rooms[0]] }]);
    const deeper = addLevel(PLAN);
    expect(deeper.levels.map(l => l.id)).toEqual(['l1', 'l2', 'l3']);
    expect(deeper.levels[2].sections[0].rooms[0].kind).toBe('chamber');
    expect(removeLevel(PLAN, 'l1')).toBe(PLAN);
    const shallow = removeLevel(PLAN, 'l2');
    expect(shallow.levels.map(l => l.id)).toEqual(['l1']);
    expect(shallow.ways.map(w => w.id)).toEqual(['w1', 'w2']);
    valid(shallow);
  });

  it('changes the theme, size and seed', () => {
    expect(setDungeon(PLAN, { theme: 'ruin', size: 'large', seed: 9 })).toMatchObject({ theme: 'ruin', size: 'large', seed: 9 });
  });
});
