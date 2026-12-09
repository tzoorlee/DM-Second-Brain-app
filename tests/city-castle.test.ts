import { describe, expect, it } from 'vitest';
import { buildCity, dist, inside } from '../src/app/utils/city/build';
import { cityForPlayers, defaultCity } from '../src/app/utils/city/check';
import { drawCity } from '../src/app/utils/city/draw';
import { toSegment } from '../src/app/utils/city/geometry';
import type { CityPlace, CityPlan, Landmark } from '../src/app/utils/city/plan';

const place = (page: string, x: number, y: number, landmark: Landmark = 'house'): CityPlace => ({ page, x, y, landmark, guess: false, reason: '' });
const base = defaultCity(11, 'castle');
const CASTLE: CityPlan = { ...base, places: [place('mastio', 50, 38, 'keep'), place('stalle', 38, 56, 'stable'), place('cappella', 62, 55, 'chapel')] };
const toWall = (p: [number, number], wall: [number, number][]) => Math.min(...wall.map((a, i) => toSegment(p, a, wall[(i + 1) % wall.length])));

describe('castles laid out', () => {
  it('builds the same castle from the same plan', () => {
    expect(buildCity(CASTLE)).toEqual(buildCity(CASTLE));
  });

  it('rings every building with a wall of a few sides, a tower at each corner', () => {
    for (const plan of [CASTLE, { ...CASTLE, places: [...CASTLE.places, place('far-west', 5, 50, 'tower'), place('far-east', 95, 45, 'barracks')] }]) {
      for (let seed = 1; seed <= 20; seed++) {
        const city = buildCity({ ...plan, seed });
        const castle = city.castle!;
        expect(castle.wall.length).toBeGreaterThanOrEqual(4);
        expect(castle.wall.length).toBeLessThanOrEqual(7);
        expect(castle.towers).toHaveLength(castle.wall.length);
        for (const l of city.landmarks) expect(inside(l.at, castle.wall)).toBe(true);
        expect(city.houses.length).toBeGreaterThan(0);
      }
    }
  });

  it('has a gatehouse on the wall at each gate, and none without gates', () => {
    const two = { ...CASTLE, gates: [...CASTLE.gates, { ...CASTLE.gates[0], id: 'g2', x: 75, y: 45 }] };
    const city = buildCity(two);
    expect(city.castle!.gatehouses).toHaveLength(2);
    for (const g of city.castle!.gatehouses) expect(toWall(g.at, city.castle!.wall)).toBeLessThan(1);
    const shut = buildCity({ ...CASTLE, gates: [], moat: true });
    expect(shut.castle!.gatehouses).toEqual([]);
    expect(shut.roads).toEqual([]);
    expect(shut.bridges).toEqual([]);
  });

  it('has a moat outside the wall when asked, with a bridge at each gate', () => {
    expect(buildCity(CASTLE).castle!.moat).toBe(null);
    const city = buildCity({ ...CASTLE, moat: true });
    const { moat, wall } = city.castle!;
    expect(moat).not.toBe(null);
    for (const p of moat!) expect(inside(p, wall)).toBe(false);
    expect(city.bridges).toHaveLength(1);
  });

  it('draws a keep of its own when no building is the keep, away from the gate', () => {
    expect(buildCity(CASTLE).castle!.keep).toBe(null);
    const plan = { ...CASTLE, places: CASTLE.places.filter(p => p.landmark !== 'keep') };
    const city = buildCity(plan);
    const keep = city.castle!.keep!;
    expect(inside(keep.at, city.castle!.wall)).toBe(true);
    const gate = city.castle!.gatehouses[0].at;
    const centre = city.squares[0];
    expect(dist(keep.at, gate)).toBeGreaterThan(dist(centre, gate));
  });

  it('puts the outbuildings inside, clear of the buildings and of the way in', () => {
    const many = { ...CASTLE, places: Array.from({ length: 20 }, (_, i) => place(`p${i}`, 35 + (i % 5) * 7, 35 + Math.floor(i / 5) * 8, (['stable', 'barracks', 'hall', 'tower', 'house'] as const)[i % 5])) };
    for (const plan of [CASTLE, many]) {
      const city = buildCity(plan);
      const { wall, gatehouses } = city.castle!;
      const centre = city.squares[0];
      for (const h of city.houses) {
        for (const p of h.poly) expect(inside(p, wall)).toBe(true);
        const m: [number, number] = [h.poly.reduce((s, q) => s + q[0], 0) / h.poly.length, h.poly.reduce((s, q) => s + q[1], 0) / h.poly.length];
        for (const l of city.landmarks) expect(dist(m, l.at)).toBeGreaterThan(l.size);
        for (const g of gatehouses) expect(toSegment(m, g.at, centre)).toBeGreaterThan(25);
      }
    }
  });

  it('leaves a town as it was when switched to a castle and back', () => {
    const town = defaultCity(11);
    const back = { ...{ ...town, size: 'castle' as const }, size: town.size };
    expect(buildCity(back)).toEqual(buildCity(town));
    expect(buildCity(town).castle).toBe(null);
    expect(buildCity({ ...town, size: 'castle' }).castle).not.toBe(null);
  });
});

describe('castles drawn', () => {
  const named = { ...CASTLE, gates: [{ ...CASTLE.gates[0], name: 'Porta del Sale', known: true }] };

  it('draws the same picture twice, with no text of the plan', () => {
    const svg = drawCity(named);
    expect(drawCity(named)).toBe(svg);
    expect(svg).not.toMatch(/mastio|stalle|cappella|Porta del Sale|<text|NaN|undefined/);
    expect(svg).toContain('class="castle-wall"');
    expect(svg).toContain('class="castle-tower"');
    expect(svg).toContain('class="castle-gate"');
  });

  it('draws the moat only when there is one', () => {
    expect(drawCity(CASTLE)).not.toContain('class="castle-moat"');
    expect(drawCity({ ...CASTLE, moat: true })).toContain('class="castle-moat"');
  });

  it('shows players no keep where a hidden keep stands', () => {
    const players = cityForPlayers(CASTLE, page => page !== 'mastio');
    const keep = buildCity(CASTLE).landmarks.find(l => l.page === 'mastio')!;
    const theirs = buildCity(players);
    expect(theirs.landmarks.some(l => l.page === 'mastio')).toBe(false);
    // Their keep is the builder's own, never where the hidden one stands
    expect(dist(theirs.castle!.keep!.at, keep.at)).toBeGreaterThan(5);
    expect(drawCity(players)).not.toContain('mastio');
  });
});
