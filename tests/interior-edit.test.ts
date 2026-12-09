import { describe, expect, it } from 'vitest';
import { addFloor, addRoom, floorAfter, moveRoom, removeFloor, removeRoom, setBuilding, setRoom } from '../src/app/components/atlas/interior-edit';
import { defaultInterior, InteriorPlanSchema } from '../src/app/utils/interior/check';

const plan = defaultInterior('tavern', 3);
const ground = plan.floors.find(f => f.level === 'ground')!;
const first = ground.rooms[0];
const room = (p: typeof plan, id: string) => p.floors.flatMap(f => f.rooms).find(r => r.id === id)!;

describe('the interior editor', () => {
  it('moves a room, inside its floor, and no longer calls it a guess', () => {
    const next = moveRoom(plan, first.id, [120.04, 33.33]);
    expect(room(next, first.id)).toMatchObject({ x: 100, y: 33.3, guess: false });
    expect(moveRoom(plan, 'r99', [1, 1])).toBe(plan);
  });

  it('changes a room, its name kept short', () => {
    const next = setRoom(plan, first.id, { name: 'x'.repeat(80), known: true, secret: true, page: 'cappella', kind: 'chapel', size: 'small' });
    expect(room(next, first.id)).toMatchObject({ name: 'x'.repeat(60), known: true, secret: true, page: 'cappella', kind: 'chapel', size: 'small', guess: false });
    expect(InteriorPlanSchema.safeParse(next).success).toBe(true);
  });

  it('adds a room in the middle of its floor, with a free id', () => {
    const next = addRoom(plan, ground.id, 'study');
    const added = next.floors.find(f => f.id === ground.id)!.rooms.at(-1)!;
    expect(added).toMatchObject({ kind: 'study', name: 'Study', x: 50, y: 50, size: 'medium', known: false, secret: false, page: null, guess: false });
    expect(plan.floors.flatMap(f => f.rooms).some(r => r.id === added.id)).toBe(false);
    expect(InteriorPlanSchema.safeParse(next).success).toBe(true);
  });

  it('never leaves a floor without rooms', () => {
    const one = { ...plan, floors: plan.floors.map(f => (f.level === 'cellar' ? f : f)) };
    const cellar = one.floors.find(f => f.level === 'cellar')!;
    expect(cellar.rooms).toHaveLength(1);
    expect(removeRoom(one, cellar.rooms[0].id)).toBe(one);
    const next = removeRoom(plan, first.id);
    expect(next.floors.find(f => f.id === ground.id)!.rooms.map(r => r.id)).not.toContain(first.id);
  });

  it('adds a floor in its place, with a room, once a level', () => {
    const house = defaultInterior('house', 1);
    const next = addFloor(house, 'cellar');
    expect(next.floors.map(f => f.level)).toEqual(['cellar', 'ground', 'upper']);
    expect(next.floors[0].rooms).toHaveLength(1);
    expect(next.floors[0].rooms[0].kind).toBe('cellar');
    expect(new Set(next.floors.map(f => f.id)).size).toBe(3);
    expect(InteriorPlanSchema.safeParse(next).success).toBe(true);
    expect(addFloor(next, 'cellar')).toBe(next);
    expect(addFloor(next, 'attic').floors.map(f => f.level)).toEqual(['cellar', 'ground', 'upper', 'attic']);
  });

  it('removes a floor, never the ground floor', () => {
    expect(removeFloor(plan, ground.id)).toBe(plan);
    const cellar = plan.floors.find(f => f.level === 'cellar')!;
    expect(removeFloor(plan, cellar.id).floors.map(f => f.level)).toEqual(['ground', 'upper']);
  });

  it('changes the building, a craft only for a workshop', () => {
    expect(setBuilding(plan, { kind: 'workshop' })).toMatchObject({ kind: 'workshop', craft: 'other' });
    expect(setBuilding(setBuilding(plan, { kind: 'workshop' }), { kind: 'house' })).toMatchObject({ kind: 'house', craft: null });
    expect(setBuilding(plan, { craft: 'smith' }).craft).toBe(null);
    expect(setBuilding(plan, { size: 'large', seed: 42 })).toMatchObject({ size: 'large', seed: 42 });
    expect(InteriorPlanSchema.safeParse(setBuilding(plan, { kind: 'workshop', craft: 'baker' })).success).toBe(true);
  });

  it('keeps the same level on screen when the AI answers, and the ground floor for a new building', () => {
    const house = defaultInterior('house', 1);
    const upper = house.floors.find(f => f.level === 'upper')!;
    const next = addFloor(house, 'cellar');
    expect(floorAfter(house, upper.id, next, false)).toBe(next.floors.find(f => f.level === 'upper')!.id);
    expect(floorAfter(house, upper.id, next, true)).toBe(next.floors.find(f => f.level === 'ground')!.id);
    expect(floorAfter(house, upper.id, defaultInterior('temple', 1), false)).toBe(defaultInterior('temple', 1).floors[0].id);
  });
});
