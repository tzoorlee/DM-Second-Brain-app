import { describe, expect, it } from 'vitest';
import { buildCity, CITY_HEIGHT, CITY_WIDTH, dist, inside } from '../src/app/utils/city/build';
import { MOAT_WIDTH } from '../src/app/utils/city/castle';
import { cityForPlayers, defaultCity } from '../src/app/utils/city/check';
import { cityWarnings, drawCity } from '../src/app/utils/city/draw';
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

  it('has a wall of a few sides with a tower at each corner, on the picture whatever the places', () => {
    const far = { ...CASTLE, moat: true as const, places: [...CASTLE.places, place('far-west', 5, 50, 'tower'), place('far-east', 95, 45, 'barracks'), place('corner', 66, 66, 'keep')] };
    for (const plan of [CASTLE, far]) {
      for (let seed = 1; seed <= 20; seed++) {
        const city = buildCity({ ...plan, seed });
        const castle = city.castle!;
        expect(castle.wall.length).toBeGreaterThanOrEqual(4);
        expect(castle.wall.length).toBeLessThanOrEqual(7);
        expect(castle.towers).toHaveLength(castle.wall.length);
        for (const [x, y] of [...castle.wall, ...(castle.moat ?? [])]) {
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThan(CITY_WIDTH);
          expect(y).toBeGreaterThan(0);
          expect(y).toBeLessThan(CITY_HEIGHT);
        }
        for (const l of city.landmarks.filter(q => q.page === 'mastio' || q.page === 'stalle' || q.page === 'cappella')) expect(inside(l.at, castle.wall)).toBe(true);
        expect(city.houses.length).toBeGreaterThan(0);
      }
    }
    // What stands beyond the wall is said
    const warned = cityWarnings(far).filter(w => w.problem === 'outside').map(w => w.id);
    expect(warned).toEqual(expect.arrayContaining(['far-west', 'far-east']));
  });

  it('keeps the same wall and gate for players when a building is hidden', () => {
    const plan = { ...CASTLE, places: [...CASTLE.places, place('torre-segreta', 68, 68, 'tower')] };
    for (let seed = 1; seed <= 10; seed++) {
      const dm = buildCity({ ...plan, seed }).castle!;
      const players = buildCity(cityForPlayers({ ...plan, seed }, page => page !== 'torre-segreta')).castle!;
      expect(players.wall).toEqual(dm.wall);
      expect(players.gatehouses).toEqual(dm.gatehouses);
    }
  });

  it('keeps the river and the sea outside the wall and the moat', () => {
    for (let seed = 1; seed <= 15; seed++)
      for (const kind of ['river', 'coast'] as const)
        for (const angle of [0, 90, 200, 270]) {
          const city = buildCity({ ...CASTLE, seed, moat: true, water: { kind, angle, harbour: false } });
          const ring = city.castle!.moat!;
          for (const p of ring) {
            if (city.sea) expect(inside(p, city.sea)).toBe(false);
            if (city.river) expect(Math.min(...city.river.slice(1).map((b, i) => toSegment(p, city.river![i], b)))).toBeGreaterThan(MOAT_WIDTH / 2 + 10);
          }
        }
  });

  it('draws no keep of its own over the well or a building when the courtyard is full', () => {
    const full = { ...CASTLE, places: Array.from({ length: 20 }, (_, i) => place(`p${i}`, 42 + (i % 5) * 4, 40 + Math.floor(i / 5) * 6, 'house')) };
    for (let seed = 1; seed <= 30; seed++) {
      const city = buildCity({ ...full, seed });
      const keep = city.castle!.keep;
      if (!keep) continue;
      expect(dist(keep.at, city.squares[0])).toBeGreaterThan(keep.size);
      for (const l of city.landmarks) expect(dist(keep.at, l.at)).toBeGreaterThan(l.size);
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
