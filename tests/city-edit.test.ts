import { describe, expect, it } from 'vitest';
import { addCityPlace, addDistrict, addGate, addSquare, addSurrounding, moveItem, removeItem, setCastle, setItem, setMoat } from '../src/app/components/atlas/city-edit';
import { change, start, undo } from '../src/app/components/atlas/region-edit';
import { defaultCity } from '../src/app/utils/city/check';
import { CityPlanSchema } from '../src/app/utils/city/check';
import type { CityPlan } from '../src/app/utils/city/plan';

const guess = { guess: true, reason: 'why' };
const PLAN: CityPlan = {
  ...defaultCity(7),
  districts: defaultCity(7).districts.map(d => ({ ...d, ...guess })),
  places: [{ page: 'palazzo', x: 50, y: 40, landmark: 'palace', ...guess }],
};

describe('city editing', () => {
  it('moves squares, districts, gates and places, which are then no guess', () => {
    const moved = ['s1', 'd2', 'g1', 'palazzo'].reduce((p, id) => moveItem(p, id, 10.04, 120), PLAN);
    expect([moved.squares[0], moved.districts[1], moved.gates[0], moved.places[0]].map(i => [i.x, i.y, i.guess])).toEqual(Array(4).fill([10, 100, false]));
    expect(moved.districts[0]).toEqual(PLAN.districts[0]);
    expect(moveItem(PLAN, 'nothing', 1, 1)).toBe(PLAN);
  });

  it('adds up to the limits, with free ids', () => {
    let p = removeItem(PLAN, 'd2');
    p = addDistrict(p);
    expect(p.districts.map(d => d.id)).toEqual(['d1', 'd3', 'd4', 'd2']);
    expect(p.districts[3]).toMatchObject({ kind: 'homes', known: false, guess: false, x: 50, y: 50 });
    expect(addGate(p).gates.at(-1)).toMatchObject({ id: 'g3', road: null, known: false });
    expect(addSquare(p).squares.map(s => s.id)).toEqual(['s1', 's2']);
    let full = p;
    for (let i = 0; i < 50; i++) full = addGate(addDistrict(addSquare(full)));
    expect([full.squares.length, full.districts.length, full.gates.length]).toEqual([4, 40, 8]);
    expect(CityPlanSchema.safeParse(full).success).toBe(true);
  });

  it('adds a place once, drawn as a house', () => {
    const p = addCityPlace(PLAN, 'inn', 'location');
    expect(p.places[1]).toEqual({ page: 'inn', x: 50, y: 50, landmark: 'house', guess: false, reason: '' });
    expect(addCityPlace(p, 'inn', 'location')).toBe(p);
  });

  it('changes names, kinds and what players know, and keeps the last square', () => {
    const p = setItem(setItem(PLAN, 'd1', { name: 'La Pesa', known: true }), 'palazzo', { landmark: 'temple' });
    expect(p.districts[0]).toMatchObject({ name: 'La Pesa', known: true, guess: false });
    expect(p.places[0]).toMatchObject({ landmark: 'temple', guess: false });
    expect(setItem(PLAN, 'd1', { name: 'x'.repeat(80) }).districts[0].name).toHaveLength(60);
    expect(removeItem(PLAN, 's1')).toBe(PLAN);
    expect(removeItem(PLAN, 'palazzo').places).toEqual([]);
  });

  it('undoes a city like a land', () => {
    const h = change(start(PLAN), moveItem(PLAN, 's1', 1, 1));
    expect(undo(h).now).toBe(PLAN);
  });

  it('adds, moves, changes and removes surroundings', () => {
    let plan = addSurrounding(addSurrounding(PLAN, 'salt-pans'), 'wood');
    expect(plan.surroundings.map(l => [l.id, l.kind, l.size, l.page])).toEqual([['l1', 'salt-pans', 'large', null], ['l2', 'wood', 'large', null]]);
    plan = setItem(moveItem(plan, 'l1', 40, 90), 'l1', { size: 'small', page: 'gli-specchi', kind: 'marsh' });
    expect(plan.surroundings[0]).toMatchObject({ x: 40, y: 90, size: 'small', page: 'gli-specchi', kind: 'marsh', guess: false });
    expect(removeItem(plan, 'l2').surroundings.map(l => l.id)).toEqual(['l1']);
    expect(CityPlanSchema.safeParse(plan).success).toBe(true);
    const full = Array.from({ length: 30 }).reduce<CityPlan>(p => addSurrounding(p, 'fields'), PLAN);
    expect(addSurrounding(full, 'fields')).toBe(full);
  });

  it('turns a town into a castle and back, keeping its districts', () => {
    const town = { ...defaultCity(5), walls: false };
    const castle = setCastle(town, true);
    expect(castle).toMatchObject({ size: 'castle', walls: true, districts: town.districts });
    const back = setCastle({ ...castle, moat: true }, false);
    expect(back.size).toBe('medium');
    expect('moat' in back).toBe(false);
    expect(back.districts).toEqual(town.districts);
    expect(setMoat(castle, true).moat).toBe(true);
    expect('moat' in setMoat({ ...castle, moat: true }, false)).toBe(false);
  });
});
